import { createCamera } from './camera.js';
import { createScene } from './scene.js';
import { createGun } from './gun.js';
import { createThief } from './thief.js';
import { createAudioEngine } from './audio.js';
import { createClimax } from './climax.js';
import { createOverlay } from './overlay.js';

// =========================================================================
// HIGH-DPI UNIFIED 2.5D CANVAS (capped DPR <= 2 for rock-solid 60 fps)
// =========================================================================
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const vignetteEl = document.getElementById('vignette');

let dpr = Math.min(window.devicePixelRatio || 1, 2);

function resizeCanvas() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resizeCanvas();

const urlParams = new URLSearchParams(window.location.search);
const tParam = parseFloat(urlParams.get('t'));
const urlStartTime = Number.isFinite(tParam) ? Math.max(0, Math.min(89.5, tParam)) : 0;

// =========================================================================
// WALL-CLOCK TIMELINE STATE (Single clean RAF loop, zero duplicate loops)
// =========================================================================
let gameState = 'start'; // 'start' | 'playing' | 'climax' | 'ended'
let assetsReady = false;
let runStartMs = 0;
let pausedAtMs = null;
let gameTime = 0;
let hitStopUntilMs = 0;

let blackoutTriggered = false;
let sootBurstTriggered = false;
let climaxTriggered = false;

// =========================================================================
// MODULES
// =========================================================================
const audio = createAudioEngine();

const camera = createCamera(canvas, vignetteEl, {
  onFire: handlePlayerFire,
  onReload: handleManualReload,
  onUserGesture: () => {
    audio.unlock();
  },
  onClickDebug: (normPt) => {
    if (sceneApi.isDebug()) {
      console.log(`[debug coord] x: ${normPt.x.toFixed(3)}, y: ${normPt.y.toFixed(3)}`);
    }
  }
});

const sceneApi = createScene((aspect) => {
  camera.setPlateAspect(aspect);
});

const gun = createGun();

const thief = createThief(sceneApi, {
  onTelegraph: (pan) => {
    audio.playFloorCreak(pan);
  },
  onHit: (pan) => {
    overlay.showHitmarker();
    audio.playHitThwack(pan);
    audio.playThiefHiss(pan);
    camera.addShake(11);
    hitStopUntilMs = performance.now() + 35;
  },
  onGiftStolen: (pan) => {
    audio.playPaperRip(pan);
    camera.addShake(9);
    camera.addMissTension(0.18);
  },
  onGlobeStolen: () => {
    triggerFailureEnding();
  }
});

const climax = createClimax({
  onDoorSmash: () => {
    audio.playDoorSmashAndKillClock();
  },
  onAxeImpact: () => {
    audio.playAxeThudAndSilence();
  },
  onBoneCrack: () => {
    audio.playBoneCrack();
  },
  onZombieRoar: () => {
    audio.playZombieRoar();
  },
  onCutToBlack: () => {
    audio.cutRoarAndAllSound();
  },
  onShowTrueEnding: () => {
    gameState = 'ended';
    overlay.showTrueEnding();
  }
});

const overlay = createOverlay(startGame, replayGame);

// Preload all room plates, sprites, ending plates, and 14 SFX ArrayBuffers before ENTER unlocks
Promise.all([
  sceneApi.preloadPromise,
  gun.preloadPromise,
  thief.preloadPromise,
  climax.preloadPromise,
  audio.prefetchAll()
]).then(() => {
  assetsReady = true;
  overlay.setEnterReady();
});

// =========================================================================
// SHOOTING, INPUT BUFFERING & REACTIVE WORLD IMPACTS
// =========================================================================
function handleManualReload() {
  if (gameState !== 'playing') return;
  gun.triggerReload(() => audio.playGunPump());
}

function handlePlayerFire(screenX, screenY, aimNorm) {
  if (gameState !== 'playing') return;

  if (!gun.canFire()) {
    gun.queueFireBuffer(performance.now());
    return;
  }

  // Register generous instant hit confirmation on the thief so fast shots never feel robbed
  const isHit = thief.isShootable() ? thief.tryHit(aimNorm.x, aimNorm.y) : false;

  const fired = gun.fire(
    screenX,
    screenY,
    aimNorm,
    isHit,
    () => audio.playGunPump(),
    (landedNorm, wasThiefHit) => {
      // Trigger persistent surface reaction when flying snowball reaches the room geometry
      if (!wasThiefHit) {
        const res = sceneApi.registerSurfaceHit(landedNorm.x, landedNorm.y);
        audio.playSurfaceImpact(res.surface, res.pan);
      }
    }
  );
  if (!fired) return;

  overlay.pulseReticleFire();
  audio.playSnowShot();
  camera.addShake(isHit ? 6 : 4);

  if (!isHit && gameTime >= 4.0) {
    camera.addMissTension(0.14);
  }
}

// =========================================================================
// LIFECYCLE & DEV SHORTCUTS (8, 9, D, R, ?t=85)
// =========================================================================
function setWallClockTo(targetSec) {
  const clamped = Math.max(0, Math.min(89.5, targetSec));
  runStartMs = performance.now() - clamped * 1000;
  gameTime = clamped;
  blackoutTriggered = clamped >= 4.0;
  sootBurstTriggered = clamped >= 5.5;
  camera.setPhase3Tension(clamped >= 70 ? (clamped - 70) / 20 : 0);
}

function startGame() {
  if (!assetsReady) return;
  // Synchronous iOS/Android audio unlock BEFORE any async work
  audio.unlock();
  overlay.hideStart();
  overlay.hideEnding();
  beginRun(urlStartTime);
}

function replayGame() {
  audio.unlock();
  overlay.hideEnding();
  beginRun(0);
}

function beginRun(startAtSec = 0) {
  gameState = 'playing';
  pausedAtMs = null;
  hitStopUntilMs = 0;
  climaxTriggered = false;

  sceneApi.reset();
  camera.reset();
  gun.reset();
  thief.reset();
  climax.reset();
  audio.reset();

  setWallClockTo(startAtSec);

  overlay.setReticleVisible(true);
  overlay.setReticleOnTarget(false);
  gun.setHudVisible(true);
  camera.setEnabled(true);
  camera.requestLock();
}

function triggerFailureEnding() {
  if (gameState === 'ended') return;
  gameState = 'ended';
  camera.setEnabled(false);
  gun.setHudVisible(false);
  audio.cutRoarAndAllSound();
  overlay.showFailedEnding();
}

function triggerClimax(nowMs) {
  if (climaxTriggered) return;
  climaxTriggered = true;
  gameState = 'climax';

  camera.setEnabled(false);
  overlay.setReticleVisible(false);
  gun.setHudVisible(false);
  climax.start(nowMs);
}

document.addEventListener('visibilitychange', () => {
  if (gameState !== 'playing') return;
  if (document.hidden) {
    pausedAtMs = performance.now();
  } else if (pausedAtMs !== null) {
    runStartMs += performance.now() - pausedAtMs;
    pausedAtMs = null;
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
    const on = sceneApi.toggleDebug();
    console.log(`[wait-for-santa] Calibration overlay: ${on ? 'ON' : 'OFF'}`);
  } else if ((e.key === 'r' || e.key === 'R') && gameState === 'playing') {
    handleManualReload();
  }
});

window.addEventListener('resize', resizeCanvas);

// =========================================================================
// SINGLE FIXED-CLAMPED MAIN RENDER & WALL-CLOCK LOOP
// =========================================================================
let lastFrameMs = performance.now();

function frame(nowMs) {
  requestAnimationFrame(frame);

  // Clean fixed-timestep clamp so tab switches or frame hiccups never cause jumps
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;
  const elapsedSec = nowMs / 1000;
  const viewW = window.innerWidth;
  const viewH = window.innerHeight;

  if (gameState === 'climax' || (gameState === 'ended' && climax.isActive())) {
    climax.updateAndRender(ctx, nowMs, viewW, viewH, camera, sceneApi, vignetteEl);
    return;
  }

  if (gameState === 'playing' && pausedAtMs === null) {
    gameTime = (nowMs - runStartMs) / 1000;

    if (!blackoutTriggered && gameTime >= 4.0) {
      blackoutTriggered = true;
      audio.playPowerOut();
      camera.addShake(15);
    }

    if (!sootBurstTriggered && gameTime >= 5.5) {
      sootBurstTriggered = true;
      sceneApi.spawnChimneyBurst();
    }

    if (gameTime >= 90.0) {
      triggerClimax(nowMs);
      climax.updateAndRender(ctx, nowMs, viewW, viewH, camera, sceneApi, vignetteEl);
      return;
    }
  }

  if (nowMs < hitStopUntilMs) {
    return;
  }

  const isAct1 = gameState === 'start' || (gameState === 'playing' && gameTime < 4.0);
  const isBlackoutFlicker = gameState === 'playing' && gameTime >= 4.0 && gameTime < 4.25;
  const isAct2 = gameState === 'playing' && gameTime >= 4.25 && gameTime < 90.0;
  const isPhase2 = isAct2 && gameTime >= 40.0 && gameTime < 70.0;
  const isPhase3 = isAct2 && gameTime >= 70.0;

  const phaseInfo = {
    isAct1,
    isBlackoutFlicker,
    isAct2,
    isPhase2,
    isPhase3
  };

  camera.setAct1Mode(isAct1);
  if (isPhase3) {
    camera.setPhase3Tension(0.35 + ((gameTime - 70.0) / 20.0) * 0.65);
  } else {
    camera.setPhase3Tension(0);
  }

  const camState = camera.update(dt, elapsedSec);
  sceneApi.update(dt, phaseInfo);
  thief.update(dt, gameTime, isAct2);

  if (gameState === 'playing') {
    gun.update(dt);
    // Execute buffered fire input seamlessly the instant reload/cooldown finishes
    if (gun.consumeBufferedFire(nowMs)) {
      handlePlayerFire(viewW * 0.5, viewH * 0.5, camState.reticleNorm);
    }
    overlay.setReticleReloading(gun.isReloading());
    overlay.setReticleOnTarget(thief.isAimOverTarget(camState.reticleNorm.x, camState.reticleNorm.y));
    audio.update(dt, gameTime, phaseInfo);
  }

  ctx.clearRect(0, 0, viewW, viewH);
  sceneApi.renderBackground(ctx, camState.plateRect, elapsedSec, gameTime, phaseInfo);
  thief.render(ctx, camState.plateRect, sceneApi.isDebug());
  sceneApi.renderAtmosphereForeground(ctx, camState.plateRect, elapsedSec, phaseInfo);
  gun.renderProjectilesAndBursts(ctx);

  if (gameState === 'playing') {
    gun.renderGun(ctx, viewW, viewH, elapsedSec, camState.swayX, camState.swayY, camState.panX, isAct1);
  }
}

requestAnimationFrame(frame);
