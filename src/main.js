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
import { getLoadStatus, setModelLoadProgressListener } from './entities/modelLoader.js';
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
let isPausedByVisibility = false;
let gameTime = 0;
let hitStopUntilMs = 0;
let wakeLockSentinel = null;

let blackoutTriggered = false;
let sootBurstTriggered = false;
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
    releaseWakeLock();
    overlay.showTrueEnding();
  }
});

const overlay = createOverlay(startGame, replayGame, resumeFromVisibilityPause);

// =========================================================================
// SCREEN WAKE LOCK (Prevents mobile auto-dimming during quiet 90s waits!)
// =========================================================================
async function requestWakeLock() {
  if (typeof navigator === 'undefined' || !navigator.wakeLock || wakeLockSentinel) return;
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
    });
  } catch (_) {}
}

function releaseWakeLock() {
  if (!wakeLockSentinel) return;
  try {
    wakeLockSentinel.release().catch(() => {});
  } catch (_) {}
  wakeLockSentinel = null;
}

window.addEventListener('pagehide', releaseWakeLock);
window.addEventListener('beforeunload', releaseWakeLock);

// =========================================================================
// UPFRONT FULL PRELOAD (SFX + Stage A + Stage B) & SINGLE WARMUP RENDER BEHIND ENTER
// Eliminates ALL mid-game parsing stalls and ALL t=90.0s / decapitation shader compiles!
// =========================================================================
let sfxDone = false;
let modelFilesDone = 0;
const MODEL_FILES_TOTAL = 10;

function updateLoadingBar() {
  // 15% audio prefetch + 77% 10 model/clip files + 8% upfront shader warmup
  const pct = (sfxDone ? 15 : 4) + (modelFilesDone / MODEL_FILES_TOTAL) * 77;
  overlay.setLoadProgress(pct, `Loading assets... ${Math.round(pct)}%`);
}

setModelLoadProgressListener((done) => {
  modelFilesDone = done;
  updateLoadingBar();
});

updateLoadingBar();

const sfxPromise = audio.prefetchAll().then(() => {
  sfxDone = true;
  updateLoadingBar();
});

// Load Stage A (Thief) + Stage B (Santa + clips + axe.glb) completely behind ENTER before unlocking!
Promise.all([sfxPromise, thief.preloadPromise, santa.ensureLoaded()]).then(() => {
  overlay.setLoadProgress(94, 'Warming shaders...');

  // Place Santa (+ axe.glb), Thief (split body/head + pre-allocated severedHeadGroup + stump),
  // and pooled physics meshes (snowball, coal, wood splinters) cleanly inside the camera frustum
  // with active non-zero light intensities for ONE compile + ONE warmup render!
  const prevSantaPos = santa.root.position.clone();
  const prevSantaVis = santa.root.visible;
  const prevThiefPos = thief.root.position.clone();

  lighting.setWarmupIntensities();
  santa.root.position.set(-0.55, 0, -1.65);
  santa.root.visible = true;
  thief.root.position.set(0.55, 0, -1.65);
  thief.setWarmupVisible(true);
  physics.setWarmupVisible(true);

  renderer.compile(scene, playerCam.camera);
  renderer.render(scene, playerCam.camera);

  // Immediately restore normal initial hidden state before ENTER unlocks
  santa.root.position.copy(prevSantaPos);
  santa.root.visible = prevSantaVis;
  thief.root.position.copy(prevThiefPos);
  thief.setWarmupVisible(false);
  physics.setWarmupVisible(false);
  lighting.reset();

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
  audio.resumeFromBackground();
  requestWakeLock();
  overlay.hideStart();
  overlay.hideEnding();
  beginRun(urlStartTime, !opts.isTouch);
}

function replayGame(opts = {}) {
  audio.unlock();
  audio.resumeFromBackground();
  requestWakeLock();
  overlay.hideEnding();
  beginRun(0, !opts.isTouch);
}

function resumeFromVisibilityPause() {
  if (!isPausedByVisibility) return;
  isPausedByVisibility = false;
  if (pausedAtMs !== null) {
    runStartMs += performance.now() - pausedAtMs;
    pausedAtMs = null;
  }
  lastFrameMs = performance.now();
  overlay.hidePauseOverlay();
  audio.unlock();
  audio.resumeFromBackground();
  requestWakeLock();
  if (gameState === 'playing') {
    playerCam.setEnabled(true);
    overlay.setGameplayFullscreenPrompt(true);
  }
}

function beginRun(startAtSec = 0, tryPointerLock = true) {
  gameState = 'playing';
  pausedAtMs = null;
  isPausedByVisibility = false;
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
  overlay.setGameplayFullscreenPrompt(true);
  gun.setHudVisible(true);
  playerCam.setEnabled(true);
  if (tryPointerLock) {
    playerCam.requestLock();
  }
}

function triggerFailureEnding() {
  if (gameState === 'ended') return;
  gameState = 'ended';
  isPausedByVisibility = false;
  pausedAtMs = null;
  releaseWakeLock();
  playerCam.setEnabled(false);
  gun.setHudVisible(false);
  overlay.setThreatHud(false);
  overlay.setGameplayFullscreenPrompt(false);
  audio.cutRoarAndAllSound();
  overlay.showFailedEnding();
}

async function triggerClimax() {
  if (climaxTriggered) return;
  climaxTriggered = true;
  gameState = 'climax';

  overlay.setReticleVisible(false);
  overlay.setThreatHud(false);
  overlay.setGameplayFullscreenPrompt(false);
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

// Safe pause on app switch / incoming call (visibilitychange only — never distracting desktop blur!)
document.addEventListener('visibilitychange', () => {
  if (gameState !== 'playing' && gameState !== 'climax') return;
  if (document.hidden) {
    if (!isPausedByVisibility) {
      isPausedByVisibility = true;
      pausedAtMs = performance.now();
      audio.suspendForBackground();
      if (gameState === 'playing') playerCam.setEnabled(false);
    }
  } else if (isPausedByVisibility) {
    overlay.showPauseOverlay();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === '9') {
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

// Dynamic toolbar & orientation viewport sync (resize + orientationchange + visualViewport.resize)
function handleViewportResize() {
  const vw = Math.max(1, Math.round(window.visualViewport ? window.visualViewport.width : window.innerWidth));
  const vh = Math.max(1, Math.round(window.visualViewport ? window.visualViewport.height : window.innerHeight));
  renderer.setSize(vw, vh, false);
  playerCam.camera.aspect = vw / vh;
  playerCam.camera.updateProjectionMatrix();
  overlay.syncOrientationNudge();
  overlay.syncFullscreenButton();
}

window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => {
  handleViewportResize();
  setTimeout(handleViewportResize, 180);
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleViewportResize);
}
handleViewportResize();

// =========================================================================
// MAIN 3D ANIMATION, PHYSICS LOOP & BUILT-IN HITCH PROFILER (D KEY ONLY)
// =========================================================================
let lastFrameMs = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
let currentFps = 60;
let lowFpsStreak = 0;

// Lightweight rolling 3s hitch profiler (zero overhead when D HUD is hidden, logs >60ms hitches)
const frameHistory = []; // ring of { tMs, frameMs }
let lastHitchLogMs = -9999;
let avgPhysMs = 0;
let avgAnimMs = 0;
let avgFxMs = 0;
let avgRenderMs = 0;

function animate(nowMs) {
  requestAnimationFrame(animate);

  // Freeze simulation cleanly while paused via visibilitychange (app switch / incoming call)
  if (isPausedByVisibility) {
    lastFrameMs = nowMs;
    renderer.render(scene, playerCam.camera);
    return;
  }

  const frameStartMs = performance.now();
  const rawFrameMs = Math.max(0.1, nowMs - lastFrameMs);
  const dt = Math.min(0.05, Math.max(0.001, rawFrameMs / 1000));
  lastFrameMs = nowMs;
  const elapsedSec = nowMs / 1000;

  if (gameState === 'playing' && pausedAtMs === null) {
    gameTime = (nowMs - runStartMs) / 1000;

    if (!blackoutTriggered && gameTime >= 4.0) {
      blackoutTriggered = true;
      audio.playPowerOut();
      playerCam.addShake(0.14);
    }

    if (!sootBurstTriggered && gameTime >= 5.5) {
      sootBurstTriggered = true;
      particles.spawnSootBurst(roomRefs.chimneyMouthPos, 24);
    }

    if (gameTime >= 90.0) {
      triggerClimax();
    }
  }

  // Hitstop freeze frame (~30-45ms on snowball thief hit or axe decapitation)
  if (nowMs < hitStopUntilMs) {
    renderer.render(scene, playerCam.camera);
    return;
  }

  // 1. Physics subsystem timing
  const tPhys0 = performance.now();
  physics.step(dt);
  const physMs = performance.now() - tPhys0;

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

  // 2. Animation & entity subsystem timing (camera, gun, mixers, bone sync, props)
  const tAnim0 = performance.now();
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

    let aimingAtThief = false;
    if (thief.isShootable()) {
      raycaster.setFromCamera(centerNDC, playerCam.camera);
      aimingAtThief = thief.raycastHit(raycaster.ray) !== null;
    }
    overlay.setReticleOnTarget(aimingAtThief);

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
  thief.update(dt, gameTime, isAct2, playerCam.camera.position, santa.root.position);
  const animMs = performance.now() - tAnim0;

  // 3. FX & lighting subsystem timing (snow, particles, lighting)
  const tFx0 = performance.now();
  lighting.update(gameTime, dt, phaseInfo);
  particles.update(dt, playerCam.camera.quaternion, phaseInfo);
  if (gameState === 'playing' || gameState === 'climax') {
    audio.update(dt, gameTime, phaseInfo);
  }
  const fxMs = performance.now() - tFx0;

  // 4. WebGL render subsystem timing
  const tRnd0 = performance.now();
  renderer.render(scene, playerCam.camera);
  const renderMs = performance.now() - tRnd0;

  // Exponential smoothing for readable HUD subsystem readouts
  avgPhysMs = avgPhysMs * 0.88 + physMs * 0.12;
  avgAnimMs = avgAnimMs * 0.88 + animMs * 0.12;
  avgFxMs = avgFxMs * 0.88 + fxMs * 0.12;
  avgRenderMs = avgRenderMs * 0.88 + renderMs * 0.12;

  const totalCpuMs = performance.now() - frameStartMs;
  const reportedFrameMs = Math.max(rawFrameMs, totalCpuMs);

  // Rolling 3-second worst-frame ring buffer
  frameHistory.push({ tMs: nowMs, frameMs: reportedFrameMs });
  while (frameHistory.length > 0 && nowMs - frameHistory[0].tMs > 3000) {
    frameHistory.shift();
  }

  // Throttled console.warn('[HITCH]', ...) whenever any live frame exceeds 60ms (max 1 per 0.5s)
  if ((gameState === 'playing' || gameState === 'climax') && reportedFrameMs > 60 && nowMs - lastHitchLogMs >= 500) {
    lastHitchLogMs = nowMs;
    const rInfo = renderer.info.render;
    console.warn(
      `[HITCH] t=${gameTime.toFixed(2)}s (${gameState}/${santaPhase}) frame=${reportedFrameMs.toFixed(1)}ms | phys=${physMs.toFixed(1)}ms anim=${animMs.toFixed(1)}ms fx=${fxMs.toFixed(1)}ms rnd=${renderMs.toFixed(1)}ms | calls=${rInfo.calls} tris=${(rInfo.triangles / 1000).toFixed(1)}k bodies=${physics.getBodyCount()}`
    );
  }

  // Rolling FPS tracker + lightweight dynamic pixelRatio safeguard + D-key telemetry HUD
  fpsAccum += rawFrameMs / 1000;
  fpsFrames++;
  if (fpsAccum >= 0.5) {
    currentFps = Math.round(fpsFrames / fpsAccum);
    fpsAccum = 0;
    fpsFrames = 0;

    const lowThreshold = isCoarseTouch ? 28 : 30;
    const minDpr = isCoarseTouch ? 1.0 : 0.85;
    if (gameState === 'playing' && gameTime > 5.0 && currentFps < lowThreshold && activePixelRatio > minDpr) {
      lowFpsStreak++;
      if (lowFpsStreak >= 4) {
        lowFpsStreak = 0;
        activePixelRatio = Math.max(minDpr, +(activePixelRatio - 0.15).toFixed(2));
        renderer.setPixelRatio(activePixelRatio);
        handleViewportResize();
      }
    } else {
      lowFpsStreak = 0;
    }

    if (debugEnabled) {
      let worstMs = 0;
      for (let i = 0; i < frameHistory.length; i++) {
        if (frameHistory[i].frameMs > worstMs) worstMs = frameHistory[i].frameMs;
      }
      const rInfo = renderer.info.render;
      const st = getLoadStatus();
      const td = thief.getDiagnostics();
      const sd = santa.getDiagnostics();
      overlay.setDebugHud(
        true,
        `FPS: ${currentFps} | worst: ${Math.round(worstMs)}ms | phys ${avgPhysMs.toFixed(1)} | anim ${avgAnimMs.toFixed(1)} | fx ${avgFxMs.toFixed(1)} | rnd ${avgRenderMs.toFixed(1)} | calls: ${rInfo.calls} | tris: ${(rInfo.triangles / 1000).toFixed(1)}k\n` +
        `Bodies: ${physics.getBodyCount()} | dpr: ${activePixelRatio} | t: ${gameTime.toFixed(1)}s | StageA: ${st.stageA} StageB: ${st.stageB}\n` +
        `Thief split: ${td.headTris}/${td.bodyTris} tris | Santa: RH=${sd.rightHand} Head=${sd.head} Neck=${sd.neck}`
      );
    }
  }
}

requestAnimationFrame(animate);
