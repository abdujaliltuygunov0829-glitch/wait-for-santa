import * as THREE from 'three';
import { createPhysicsWorld } from './physics/world.js';
import { createRoom } from './scene/room.js';
import { createProps } from './scene/props.js';
import { createLighting } from './scene/lighting.js';
import { createParticles } from './scene/particles.js';
import { createPlayerCamera } from './player/camera.js';
import { createSnowSniper } from './player/gun.js';
import { createChimneyThief } from './entities/thief.js';
import { createSantaClimax } from './entities/santa.js';
import { getLoadStatus } from './entities/modelLoader.js';
import { createAudioEngine } from './audio/audio.js';
import { createOverlay } from './ui/overlay.js';

// =========================================================================
// LIGHTWEIGHT 60 FPS WEBGL RENDERER (ACESFilmicToneMapping + FogExp2 + 1 Shadow Caster)
// =========================================================================
const canvas = document.getElementById('game-canvas');
const vignetteEl = document.getElementById('vignette');

const isCoarseTouch =
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(pointer: coarse) and (hover: none)').matches;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !isCoarseTouch,
  powerPreference: 'high-performance'
});
// Cap pixelRatio cleanly (1.25 desktop/laptop, 1.5 high-DPI mobile) + dynamic scale safeguard for steady FPS
let activePixelRatio = Math.min(window.devicePixelRatio || 1, isCoarseTouch ? 1.5 : 1.25);
renderer.setPixelRatio(activePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // Faster 1024x1024 single-caster PCF shadow map
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#04070c');
scene.fog = new THREE.FogExp2('#070d16', 0.052);

const urlParams = new URLSearchParams(window.location.search);
const tParam = parseFloat(urlParams.get('t'));
const urlStartTime = Number.isFinite(tParam) ? Math.max(0, Math.min(89.5, tParam)) : 0;

// =========================================================================
// WALL-CLOCK TIMELINE STATE
// =========================================================================
let gameState = 'start'; // 'start' | 'playing' | 'climax' | 'ended'
let assetsReady = false;
let runStartMs = 0;
let pausedAtMs = null;
let gameTime = 0;
let hitStopUntilMs = 0;

let blackoutTriggered = false;
let sootBurstTriggered = false;
let stageBKickedOff = false;
let stageBWarmedUp = false;
let climaxTriggered = false;
// Shipping default: debug wireframes & telemetry HUD strictly OFF on load (toggled via 'D' key only)
let debugEnabled = false;

// =========================================================================
// MODULES
// =========================================================================
const audio = createAudioEngine();
const physics = createPhysicsWorld(scene);
const roomRefs = createRoom(scene);
const particles = createParticles(scene);
const propsRefs = createProps(scene, roomRefs, physics, particles);
const lighting = createLighting(scene, roomRefs, propsRefs);

const playerCam = createPlayerCamera(canvas, vignetteEl, {
  onFire: handlePlayerFire,
  onReload: handleManualReload,
  onUserGesture: () => audio.unlock()
});
scene.add(playerCam.camera);

const gun = createSnowSniper(playerCam.camera);

const thief = createChimneyThief(scene, propsRefs, physics, particles, {
  onTelegraph: (pan, vol = 0.92) => audio.playFloorCreak(pan, vol),
  onHit: (pan, hitZone = 'torso') => {
    const isCrit = hitZone === 'head';
    const isGlancing = hitZone === 'limb';
    overlay.showHitmarker(isCrit);
    audio.playHitThwack(pan, isCrit);
    if (!isGlancing) audio.playThiefHiss(pan);
    playerCam.addShake(isCrit ? 0.13 : isGlancing ? 0.045 : 0.085);
    hitStopUntilMs = performance.now() + (isCrit ? 42 : isGlancing ? 18 : 32);
  },
  onGiftStolen: (pan) => {
    audio.playPaperRip(pan);
    playerCam.addShake(0.085);
    playerCam.addMissTension(0.22);
  },
  onGlobeStolen: () => triggerFailureEnding()
});

const santa = createSantaClimax(scene, {
  onDoorSmash: () => {
    // Beat 1 (0.0s): Kill clock_tick & all Act 2 audio -> blast front door open with wood splinters!
    audio.playDoorSmashAndKillClock();
    propsRefs.smashDoor();
    playerCam.addShake(0.22);
  },
  onThiefSpawnBehindTree: () => {
    // Beat 1 (0.65s): Spawn Thief behind Christmas tree shadow while player looks at right doorway (no pop-in!)
    thief.spawnAct3BehindTree();
  },
  onThiefShowcase: () => {
    // Beat 2 (2.2s): Thief naturally emerges around front of tree toward center rug in doorway light
    thief.startAct3Showcase();
  },
  onThiefStartle: (santaPos) => {
    // Beat 2/3 (3.70s): Santa steps off threshold -> Thief panics, pivots toward Santa & stumbles onto rug mark!
    thief.triggerAct3Startle(santaPos);
  },
  onAxeChop: () => {
    // Beat 3 (~5.11s): THE DECAPITATION! Physically sever real sculpted Thief head into live cannon-es body!
    audio.playAxeThudAndSilence();
    thief.triggerDecapitation();
    playerCam.addShake(0.24);
    hitStopUntilMs = performance.now() + 45;
  },
  onSilenceStart: () => {
    // Beat 4 (6.2s - 8.2s): 2.0s dead-silent relief pause (already silenced on axe chop)
  },
  onBoneCrack: () => {
    // Beat 5 (8.2s): Faint dry bone_crack -> slow 180° tilted Kira-style head turn
    audio.playBoneCrack();
    playerCam.addShake(0.06);
  },
  onEvilLaughStart: () => {
    // Beat 5 (8.58s - 11.80s): Trimmed evil-laugh.mp3 with live AnalyserNode bone shudder sync!
    audio.playEvilLaugh();
  },
  onZombieSnapAndLunge: () => {
    // Beat 6 (11.8s): Laugh cuts mid-breath -> snap upright + zombie_roar + santa_lunge sprint!
    audio.playZombieRoar();
    playerCam.addShake(0.22);
  },
  onCutToBlack: () => {
    // Beat 7 (13.6s): Hard slam to #000000 cutting roar abruptly -> 1.2s dead silence
    audio.cutRoarAndAllSound();
    overlay.setHardBlackout(true);
    gun.setVisible(false);
    playerCam.setEnabled(false);
  },
  onShowTrueEnding: () => {
    gameState = 'ended';
    overlay.showTrueEnding();
  }
});

const overlay = createOverlay(startGame, replayGame);

function kickOffStageBAndWarmShaders() {
  if (stageBKickedOff) return;
  stageBKickedOff = true;
  santa
    .ensureLoaded()
    .then(() => {
      // Pre-warm Santa + axe.glb shaders off-screen during quiet Act 2 so Act 3 triggers with zero hitch!
      if (!stageBWarmedUp && gameState === 'playing') {
        stageBWarmedUp = true;
        const prevPos = santa.root.position.clone();
        const prevVis = santa.root.visible;
        santa.root.position.set(0, -20, 0);
        santa.root.visible = true;
        renderer.compile(scene, playerCam.camera);
        santa.root.position.copy(prevPos);
        santa.root.visible = prevVis;
      }
    })
    .catch(() => {});
}

// Stage A (required before ENTER): All 15 SFX + real 3D Thief FBX rig & 3 clips (~2.8 MB)
// Stage B is deferred until after the 0:04.0 blackout (t >= 5.2s) EXCEPT when jumping straight to ?t=85!
if (urlStartTime >= 75) {
  kickOffStageBAndWarmShaders();
}
Promise.all([audio.prefetchAll(), thief.preloadPromise]).then(() => {
  // Pre-warm room + Thief skinned shaders once before ENTER unlocks so first spawn has zero stutter!
  const prevVis = thief.root.visible;
  const prevPos = thief.root.position.clone();
  thief.root.position.set(0, -18, 0);
  thief.root.visible = true;
  renderer.compile(scene, playerCam.camera);
  thief.root.position.copy(prevPos);
  thief.root.visible = prevVis;

  assetsReady = true;
  overlay.setEnterReady();
});

// =========================================================================
// REAL 3D PHYSICS SNOWBALL SHOOTING & RAYCAST TARGETING
// =========================================================================
const raycaster = new THREE.Raycaster();
const centerNDC = new THREE.Vector2(0, 0);
const activeSnowballs = [];

function handleManualReload() {
  if (gameState !== 'playing') return;
  gun.triggerReload(() => audio.playGunPump());
}

function handlePlayerFire() {
  if (gameState !== 'playing') return;

  if (!gun.canFire()) {
    gun.queueFireBuffer(performance.now());
    return;
  }

  const fired = gun.fire(() => audio.playGunPump());
  if (!fired) return;

  overlay.pulseReticleFire();
  audio.playSnowShot();
  playerCam.addShake(0.032);

  // Compute aimed 3D ray with hip-fire cone spread (~3.2 deg half-angle) vs pinpoint 0 deg ADS scoped accuracy!
  raycaster.setFromCamera(centerNDC, playerCam.camera);
  const scopeBlend = playerCam.getScopeBlend ? playerCam.getScopeBlend() : 0;
  const spreadFactor = Math.max(0, 1 - scopeBlend / 0.82); // 1.0 hip-fire -> 0.0 when ADS scoped
  if (spreadFactor > 0.01) {
    const maxAngleRad = THREE.MathUtils.degToRad(3.2) * spreadFactor;
    const rAngle = Math.sqrt(Math.random()) * maxAngleRad;
    const phi = Math.random() * Math.PI * 2;
    const baseDir = raycaster.ray.direction;
    const upRef = Math.abs(baseDir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const ortho1 = new THREE.Vector3().crossVectors(baseDir, upRef).normalize();
    const ortho2 = new THREE.Vector3().crossVectors(baseDir, ortho1).normalize();
    baseDir
      .addScaledVector(ortho1, Math.sin(rAngle) * Math.cos(phi))
      .addScaledVector(ortho2, Math.sin(rAngle) * Math.sin(phi))
      .normalize();
  }
  const shotDir = raycaster.ray.direction.clone().normalize();
  const muzzlePos = gun.getMuzzleWorldPos();

  let targetPt = new THREE.Vector3();
  raycaster.ray.at(9.0, targetPt);

  let hitType = 'miss';
  let hitObject = null;

  // 1. Check tight bone-driven Chimney Thief hit spheres/capsules (head=0.14m, torso=0.19m, limbs=0.10-0.12m)
  if (thief.isShootable()) {
    const thiefHit = thief.raycastHit(raycaster.ray);
    if (thiefHit) {
      hitType = 'thief';
      targetPt.copy(thiefHit.point);
      thief.onShotHit(shotDir, targetPt, thiefHit.zone);
    }
  }

  // 2. Check 6 rigid-body wrapped gifts, pivoted Christmas tree branches & breakable baubles, or room walls
  if (hitType === 'miss') {
    const giftHits = raycaster.intersectObjects(propsRefs.giftMeshes, false);
    const treeHits = raycaster.intersectObjects(propsRefs.treeHitTargets, false);
    const roomHits = raycaster.intersectObject(roomRefs.roomGroup, true);

    const closest = [];
    if (giftHits.length > 0) closest.push({ dist: giftHits[0].distance, type: 'gift', hit: giftHits[0] });
    if (treeHits.length > 0) closest.push({ dist: treeHits[0].distance, type: 'tree', hit: treeHits[0] });
    if (roomHits.length > 0) closest.push({ dist: roomHits[0].distance, type: 'wall', hit: roomHits[0] });
    closest.sort((a, b) => a.dist - b.dist);

    if (closest.length > 0) {
      hitType = closest[0].type;
      hitObject = closest[0].hit.object;
      targetPt.copy(closest[0].hit.point);
    }
  }

  // Launch real 3D cannon-es snowball projectile from world-space sniper barrel tip!
  const flightDir = new THREE.Vector3().subVectors(targetPt, muzzlePos);
  const dist = Math.max(0.5, flightDir.length());
  const speed = 26.0;
  const flightTime = dist / speed;
  // Slight gravity compensation so scoped shots land right on reticle!
  const launchVel = flightDir.clone().normalize().multiplyScalar(speed);
  launchVel.y += 0.5 * 9.82 * flightTime * 0.72;

  const sbEntry = physics.spawnSnowball(muzzlePos, launchVel, (ev, entry) => {
    if (entry.hitProcessed) return;
    entry.hitProcessed = true;
    const hitPos = new THREE.Vector3(entry.body.position.x, entry.body.position.y, entry.body.position.z);
    particles.spawnFrostBurst(hitPos, hitType === 'thief');
    entry.life = entry.maxLife;
  });

  activeSnowballs.push({
    entry: sbEntry,
    eta: flightTime,
    elapsed: 0,
    resolved: false,
    hitType,
    hitObject,
    targetPt: targetPt.clone(),
    shotDir: shotDir.clone()
  });

  if (hitType !== 'thief' && gameTime >= 4.0) {
    playerCam.addMissTension(0.12);
  }
}

// =========================================================================
// LIFECYCLE & DEV SHORTCUTS (8, 9 / ?t=85, R, D)
// =========================================================================
function setWallClockTo(targetSec) {
  const clamped = Math.max(0, Math.min(89.5, targetSec));
  runStartMs = performance.now() - clamped * 1000;
  gameTime = clamped;
  blackoutTriggered = clamped >= 4.0;
  sootBurstTriggered = clamped >= 5.5;
  playerCam.setPhase3Tension(clamped >= 70 ? (clamped - 70) / 20 : 0);
}

function startGame(opts = {}) {
  if (!assetsReady) return;
  audio.unlock();
  overlay.hideStart();
  overlay.hideEnding();
  // Stage B is deferred until after 0:04.0 blackout (t >= 5.2s) so ENTER stays buttery smooth!
  if (urlStartTime >= 75) {
    kickOffStageBAndWarmShaders();
  }
  beginRun(urlStartTime, !opts.isTouch);
}

function replayGame(opts = {}) {
  audio.unlock();
  overlay.hideEnding();
  beginRun(0, !opts.isTouch);
}

function beginRun(startAtSec = 0, tryPointerLock = true) {
  gameState = 'playing';
  pausedAtMs = null;
  hitStopUntilMs = 0;
  climaxTriggered = false;
  activeSnowballs.length = 0;

  physics.clearTransientBodies();
  roomRefs.setFortStandClearance(0);
  propsRefs.reset();
  lighting.reset();
  particles.reset();
  playerCam.reset();
  gun.reset();
  thief.reset();
  santa.reset();
  audio.reset();

  setWallClockTo(startAtSec);

  overlay.setStageBSpinner(false);
  overlay.setThreatHud(false);
  overlay.setReticleVisible(true);
  overlay.setReticleOnTarget(false);
  gun.setHudVisible(true);
  playerCam.setEnabled(true);
  if (tryPointerLock) {
    playerCam.requestLock();
  }
}

function triggerFailureEnding() {
  if (gameState === 'ended') return;
  gameState = 'ended';
  playerCam.setEnabled(false);
  gun.setHudVisible(false);
  overlay.setThreatHud(false);
  audio.cutRoarAndAllSound();
  overlay.showFailedEnding();
}

async function triggerClimax() {
  if (climaxTriggered) return;
  climaxTriggered = true;
  gameState = 'climax';

  overlay.setReticleVisible(false);
  overlay.setThreatHud(false);
  gun.setHudVisible(false);
  playerCam.setEnabled(false); // keeps camera updating via cinematic look-at without combat inputs

  // If player jumped straight to ?t=85 / key 9 before Stage B finished, show subtle spinner until ready
  if (!santa.isLoaded()) {
    overlay.setStageBSpinner(true);
    try {
      await santa.ensureLoaded();
    } finally {
      overlay.setStageBSpinner(false);
    }
    if (gameState !== 'climax') return; // in case user reset mid-wait
  }

  santa.start();
}

document.addEventListener('visibilitychange', () => {
  if (gameState !== 'playing') return;
  if (document.hidden) pausedAtMs = performance.now();
  else if (pausedAtMs !== null) {
    runStartMs += performance.now() - pausedAtMs;
    pausedAtMs = null;
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === '9') {
    kickOffStageBAndWarmShaders();
    if (gameState === 'start' && assetsReady) {
      startGame();
      setWallClockTo(85.0);
    } else if (gameState === 'playing') {
      setWallClockTo(85.0);
    }
  } else if (e.key === '8') {
    if (gameState === 'start' && assetsReady) {
      startGame();
      setWallClockTo(3.5);
    } else if (gameState === 'playing') {
      setWallClockTo(3.5);
    }
  } else if (e.key === 'd' || e.key === 'D') {
    debugEnabled = !debugEnabled;
    physics.setDebugVisible(debugEnabled);
    if (!debugEnabled) overlay.setDebugHud(false);
  } else if ((e.key === 'r' || e.key === 'R') && gameState === 'playing') {
    handleManualReload();
  }
});

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  playerCam.handleResize();
});

// =========================================================================
// MAIN 3D ANIMATION & PHYSICS LOOP
// =========================================================================
let lastFrameMs = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
let currentFps = 60;
let lowFpsStreak = 0;

function animate(nowMs) {
  requestAnimationFrame(animate);

  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;
  const elapsedSec = nowMs / 1000;

  // Rolling FPS tracker + lightweight dynamic pixelRatio safeguard if sustained < 30 FPS
  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum >= 0.5) {
    currentFps = Math.round(fpsFrames / fpsAccum);
    fpsAccum = 0;
    fpsFrames = 0;

    if (gameState === 'playing' && gameTime > 5.0 && currentFps < 30 && activePixelRatio > 0.85) {
      lowFpsStreak++;
      if (lowFpsStreak >= 4) {
        lowFpsStreak = 0;
        activePixelRatio = Math.max(0.85, +(activePixelRatio - 0.15).toFixed(2));
        renderer.setPixelRatio(activePixelRatio);
        renderer.setSize(window.innerWidth, window.innerHeight);
      }
    } else {
      lowFpsStreak = 0;
    }

    if (debugEnabled) {
      const st = getLoadStatus();
      const td = thief.getDiagnostics();
      const sd = santa.getDiagnostics();
      overlay.setDebugHud(
        true,
        `FPS: ${currentFps} (dpr ${activePixelRatio}) | Bodies: ${physics.getBodyCount()} | t: ${gameTime.toFixed(1)}s\n` +
        `StageA: ${st.stageA} | StageB: ${st.stageB} | Thief split: ${td.headTris}/${td.bodyTris} tris\n` +
        `Santa bones: RH=${sd.rightHand} | Head=${sd.head} | Neck=${sd.neck}`
      );
    }
  }

  if (gameState === 'playing' && pausedAtMs === null) {
    gameTime = (nowMs - runStartMs) / 1000;

    if (!blackoutTriggered && gameTime >= 4.0) {
      blackoutTriggered = true;
      audio.playPowerOut();
      playerCam.addShake(0.14);
    }

    // Defer Stage B sequential preload until after the 0:04.0 blackout finishes (zero startup stutter!)
    if (!stageBKickedOff && gameTime >= 5.2) {
      kickOffStageBAndWarmShaders();
    }

    if (!sootBurstTriggered && gameTime >= 5.5) {
      sootBurstTriggered = true;
      particles.spawnSootBurst(roomRefs.chimneyMouthPos, 24);
    }

    if (gameTime >= 90.0) {
      triggerClimax();
    }
  }

  // Hitstop freeze frame (~30-40ms on snowball thief hit or axe decapitation)
  if (nowMs < hitStopUntilMs) {
    renderer.render(scene, playerCam.camera);
    return;
  }

  // Step real cannon-es physics world!
  physics.step(dt);

  // Update flying snowball trails & arrival reactions on gifts/branches/baubles
  for (let i = activeSnowballs.length - 1; i >= 0; i--) {
    const sb = activeSnowballs[i];
    sb.elapsed += dt;
    if (sb.entry.mesh && sb.entry.life < sb.entry.maxLife) {
      particles.spawnTrailFlake(sb.entry.mesh.position);
    }
    if (!sb.resolved && sb.elapsed >= sb.eta) {
      sb.resolved = true;
      const pan = Math.max(-0.95, Math.min(0.95, sb.targetPt.x / 3.8));
      if (sb.hitType === 'gift' && sb.hitObject) {
        propsRefs.hitGift(sb.hitObject.userData.giftIndex, sb.targetPt, sb.shotDir);
        audio.playSurfaceImpact('gift', pan);
        particles.spawnFrostBurst(sb.targetPt, false);
      } else if (sb.hitType === 'tree' && sb.hitObject) {
        const res = propsRefs.hitTreeObject(sb.hitObject, sb.targetPt, sb.shotDir, () => {
          audio.playSurfaceImpact('bauble', pan);
        });
        if (res) audio.playSurfaceImpact(res, pan);
        particles.spawnFrostBurst(sb.targetPt, false);
      } else if (sb.hitType === 'wall') {
        particles.spawnFrostBurst(sb.targetPt, false);
      }
      sb.entry.life = sb.entry.maxLife;
    }
    if (sb.resolved) activeSnowballs.splice(i, 1);
  }

  const santaPhase = santa.getSubPhase();
  const isAct1 = gameState === 'start' || (gameState === 'playing' && gameTime < 4.0);
  const isBlackoutFlicker = gameState === 'playing' && gameTime >= 4.0 && gameTime < 4.25;
  const isAct2 = gameState === 'playing' && gameTime >= 4.25 && gameTime < 90.0;
  const isPhase2 = isAct2 && gameTime >= 40.0 && gameTime < 70.0;
  const isPhase3 = isAct2 && gameTime >= 70.0;
  const isAct3Heroic = gameState === 'climax' && santaPhase === 'heroic';
  const isAct3Silence = gameState === 'climax' && santaPhase === 'silence';
  const isAct4 = gameState === 'climax' && (santaPhase === 'grin' || santaPhase === 'zombie' || santaPhase === 'blackout');

  const phaseInfo = {
    isAct1,
    isBlackoutFlicker,
    isAct2,
    isPhase2,
    isPhase3,
    isAct3Heroic,
    isAct3Silence,
    isAct4,
    zombieFacePos: isAct4 ? santa.getFaceWorldPos() : null,
    cameraPos: playerCam.camera.position,
    underLightStrength: isAct4 ? santa.getUnderLightStrength() : 0
  };

  playerCam.setAct1Mode(isAct1);
  if (isPhase3) {
    playerCam.setPhase3Tension(0.35 + ((gameTime - 70.0) / 20.0) * 0.65);
  } else if (gameState === 'playing') {
    playerCam.setPhase3Tension(0);
  }

  const sway = playerCam.update(dt, elapsedSec);

  if (gameState === 'playing') {
    gun.update(dt, elapsedSec, sway);
    if (gun.consumeBufferedFire(nowMs)) {
      handlePlayerFire();
    }
    overlay.setReticleReloading(gun.isReloading());

    // Brighten reticle ONLY when centered tightly on Thief's bone-driven hit capsules/spheres
    let aimingAtThief = false;
    if (thief.isShootable()) {
      raycaster.setFromCamera(centerNDC, playerCam.camera);
      aimingAtThief = thief.raycastHit(raycaster.ray) !== null;
    }
    overlay.setReticleOnTarget(aimingAtThief);

    // Update minimal Act 2 gift counter & pulsing Snow Globe threat warning
    const remGifts = propsRefs.getRemainingGifts().length;
    const globeThreat = thief.getGlobeThreatProgress ? thief.getGlobeThreatProgress() : 0;
    overlay.setThreatHud(isAct2, remGifts, propsRefs.gifts.length, globeThreat);
  } else if (gameState === 'climax') {
    gun.update(dt, elapsedSec, sway);
    santa.update(dt, playerCam, gun, thief, audio.getLaughEnergy, (u) => {
      roomRefs.setFortStandClearance(u);
    });
  }

  propsRefs.update(dt, elapsedSec);
  lighting.update(gameTime, dt, phaseInfo);
  particles.update(dt, playerCam.camera.quaternion, phaseInfo);
  thief.update(dt, gameTime, isAct2, playerCam.camera.position, santa.root.position);

  if (gameState === 'playing' || gameState === 'climax') {
    audio.update(dt, gameTime, phaseInfo);
  }

  renderer.render(scene, playerCam.camera);
}

requestAnimationFrame(animate);
