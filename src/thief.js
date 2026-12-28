// The Chimney Thief — 2.5D Photorealistic Sprite AI (v4)
// Balanced spawns across all 4 angles, feet strictly grounded on floor plane Y (0.80 - 0.84),
// fair ~1.4s telegraph + ~2.6-3.2s approach window, 2.4s Snow Globe grab, zero range cap.

import { LANDMARKS } from './scene.js';
import { checkSpriteAlpha } from './gun.js';

export function createThief(sceneApi, callbacks = {}) {
  const sprites = {
    stalk: new Image(),
    lunge: new Image(),
    recoil: new Image()
  };
  const ready = { stalk: false, lunge: false, recoil: false };

  const preloadPromise = Promise.all(
    Object.entries({
      stalk: './assets/sprites/thief_stalk.png',
      lunge: './assets/sprites/thief_lunge.png',
      recoil: './assets/sprites/thief_recoil.png'
    }).map(
      ([key, src]) =>
        new Promise((resolve) => {
          sprites[key].onload = () => {
            ready[key] = true;
            checkSpriteAlpha(sprites[key], src);
            resolve();
          };
          sprites[key].onerror = resolve;
          sprites[key].src = src;
        })
    )
  );

  // States: 'dormant' | 'cooldown' | 'telegraph' | 'stalking' | 'grabbing_globe' | 'recoiling'
  let state = 'dormant';
  let timer = 0;

  // Foot anchor in normalized plate coordinates (strictly on floor plane Y: 0.80..0.84)
  let x = 0.21;
  let y = 0.82;
  let facingRight = true;
  let scaleFactor = 0.34;
  let attackType = 'gift'; // 'gift' | 'globe'
  let targetGiftIdx = -1;
  let waypoint = null;
  let targetX = 0.5;
  let targetY = 0.82;
  let speed = 0.12;
  let recoilDirX = -1;
  let stridePhase = 0;
  let spawnX = 0.21;
  let spawnY = 0.82;
  let lastSpawnIdx = -1;

  // 4 balanced floor-grounded spawn angles (door-right lowered +6% so bare feet sit firmly on oak floorboards)
  const SPAWN_POINTS = [
    { name: 'fireplace', x: 0.21, y: 0.83, pan: -0.88 },       // Left fireplace hearth floor
    { name: 'tree_left', x: 0.34, y: 0.81, pan: -0.46 },       // Center-left tree flank
    { name: 'win_right', x: 0.66, y: 0.81, pan: 0.48 },        // Center-right window edge
    { name: 'door_right', x: 0.80, y: 0.89, pan: 0.88 }        // Right front-door oak floorboards
  ];

  function getPanFromNormX(nx) {
    return Math.max(-0.95, Math.min(0.95, (nx - 0.5) * 2.1));
  }

  function pickBalancedSpawn() {
    // Non-repeating shuffled pick across all 4 spawn angles
    const candidates = [];
    for (let i = 0; i < SPAWN_POINTS.length; i++) {
      if (i !== lastSpawnIdx) candidates.push(i);
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastSpawnIdx = chosen;
    return SPAWN_POINTS[chosen];
  }

  function scheduleNextAttack(gameTime, extraGrace = 0) {
    state = 'cooldown';
    if (gameTime < 40) {
      timer = 5.6 + Math.random() * 2.0 + extraGrace;
    } else if (gameTime < 70) {
      timer = 3.2 + Math.random() * 1.6 + extraGrace;
    } else {
      timer = 2.4 + Math.random() * 1.2 + extraGrace;
    }
  }

  function startTelegraph(gameTime) {
    const remainingGifts = sceneApi.getRemainingGiftIndices();
    const isPhase2 = gameTime >= 40 && gameTime < 70;
    const isPhase3 = gameTime >= 70;

    const targetGlobe = remainingGifts.length === 0 || (isPhase3 && Math.random() < 0.68);
    const sp = pickBalancedSpawn();
    spawnX = sp.x;
    spawnY = sp.y;

    let totalPathDist = 0.28;

    if (targetGlobe) {
      attackType = 'globe';
      targetGiftIdx = -1;
      targetX = LANDMARKS.snowGlobe.x + (spawnX < 0.5 ? -0.035 : 0.035);
      targetY = 0.82; // grounded on floor below Snow Globe
      waypoint = null;
      totalPathDist = Math.max(0.18, Math.hypot(targetX - spawnX, targetY - spawnY));
    } else {
      attackType = 'gift';
      targetGiftIdx = remainingGifts[Math.floor(Math.random() * remainingGifts.length)];
      const g = LANDMARKS.gifts[targetGiftIdx];
      targetX = g.x + g.w * 0.5;
      // Ground feet cleanly on the floor plane right at the gift base (0.80 - 0.84)
      targetY = Math.max(0.80, Math.min(0.84, g.y + g.h * 0.95));

      if (isPhase2) {
        waypoint = { x: spawnX < 0.5 ? 0.60 : 0.40, y: 0.82 };
        totalPathDist =
          Math.hypot(waypoint.x - spawnX, waypoint.y - spawnY) +
          Math.hypot(targetX - waypoint.x, targetY - waypoint.y);
      } else {
        waypoint = null;
        totalPathDist = Math.max(0.18, Math.hypot(targetX - spawnX, targetY - spawnY));
      }
    }

    // Fair ~2.6 - 3.2s visible approach window before a gift can be stolen!
    const approachSeconds = isPhase3 ? 2.4 : isPhase2 ? 2.65 : 3.05;
    speed = totalPathDist / approachSeconds;

    state = 'telegraph';
    timer = 1.4; // Fair ~1.4s stereo floor_creak + localized dust telegraph

    sceneApi.spawnSootPuff(spawnX, spawnY - 0.06, 12, 0.04);
    if (callbacks.onTelegraph) {
      callbacks.onTelegraph(sp.pan);
    }
  }

  function breakCover() {
    state = 'stalking';
    x = spawnX;
    y = spawnY;
    facingRight = (waypoint ? waypoint.x : targetX) >= x;
    scaleFactor = computeDepthScale(y, false);
  }

  // Smaller when further back behind gifts (~0.31), larger when foreground/lunging (~0.42)
  function computeDepthScale(footY, isLunging) {
    const depthU = Math.max(0, Math.min(1, (footY - 0.79) / 0.06));
    return (isLunging ? 0.37 : 0.31) + depthU * 0.06;
  }

  // Generous 1.4x visual width hitbox in normalized plate coordinates — zero range/distance cap!
  function getHitboxNorm() {
    const spriteH = scaleFactor;
    const spriteW = spriteH * 0.72;
    const hitW = spriteW * 1.42;
    const hitH = spriteH * 1.08;
    return {
      left: x - hitW * 0.5,
      right: x + hitW * 0.5,
      top: y - hitH,
      bottom: y + 0.025
    };
  }

  function isShootable() {
    return state === 'stalking' || state === 'grabbing_globe';
  }

  function isAimOverTarget(aimNormX, aimNormY) {
    if (!isShootable()) return false;
    const hb = getHitboxNorm();
    return aimNormX >= hb.left && aimNormX <= hb.right && aimNormY >= hb.top && aimNormY <= hb.bottom;
  }

  function tryHit(aimNormX, aimNormY) {
    if (!isAimOverTarget(aimNormX, aimNormY)) return false;

    state = 'recoiling';
    timer = 0.32;
    recoilDirX = aimNormX <= x ? 1 : -1;
    sceneApi.setGlobeThreatPulse(0);
    // Crisp scattering ash/snow flecks (no dark circular soot oval behind him!)
    sceneApi.spawnHitFlecks(x, y - scaleFactor * 0.48, 9);

    if (callbacks.onHit) {
      callbacks.onHit(getPanFromNormX(x));
    }
    return true;
  }

  function update(dt, gameTime, isPlayingAct2) {
    if (!isPlayingAct2) {
      sceneApi.setGlobeThreatPulse(0);
      return;
    }

    if (state === 'dormant') {
      if (gameTime >= 8.2) {
        state = 'cooldown';
        timer = 1.0;
      }
      return;
    }

    if (state === 'cooldown') {
      timer -= dt;
      if (timer <= 0) startTelegraph(gameTime);
      return;
    }

    if (state === 'telegraph') {
      timer -= dt;
      if (timer <= 0) breakCover();
      return;
    }

    if (state === 'stalking') {
      const destX = waypoint ? waypoint.x : targetX;
      const destY = waypoint ? waypoint.y : targetY;
      const dx = destX - x;
      const dy = destY - y;
      const dist = Math.hypot(dx, dy);

      if (dist > 0.014) {
        const step = Math.min(dist, speed * dt);
        x += (dx / dist) * step;
        y += (dy / dist) * step;
        facingRight = dx >= 0;
        stridePhase += dt * (speed * 44);
        scaleFactor = computeDepthScale(y, false);
      } else if (waypoint) {
        waypoint = null;
      } else {
        if (attackType === 'gift' && targetGiftIdx >= 0) {
          sceneApi.markGiftStolen(targetGiftIdx);
          sceneApi.spawnHitFlecks(x, y - 0.08, 7);
          if (callbacks.onGiftStolen) {
            callbacks.onGiftStolen(getPanFromNormX(x));
          }
          scheduleNextAttack(gameTime, 1.4);
        } else {
          // Fair 2.4s Snow Globe grab window
          state = 'grabbing_globe';
          timer = 2.4;
          sceneApi.setGlobeThreatPulse(1.0);
        }
      }
      return;
    }

    if (state === 'grabbing_globe') {
      timer -= dt;
      const u = 1 - Math.max(0, timer) / 2.4;
      scaleFactor = 0.37 + u * 0.06;
      sceneApi.setGlobeThreatPulse(0.6 + u * 0.4);

      if (timer <= 0) {
        state = 'dormant';
        sceneApi.setGlobeThreatPulse(0);
        if (callbacks.onGlobeStolen) callbacks.onGlobeStolen();
      }
      return;
    }

    if (state === 'recoiling') {
      timer -= dt;
      x += recoilDirX * 0.26 * dt;
      if (timer <= 0) {
        scheduleNextAttack(gameTime, 0.8);
      }
    }
  }

  function render(ctx, rect, debugOverlay = false) {
    if (state !== 'stalking' && state !== 'grabbing_globe' && state !== 'recoiling') return;

    let key = 'stalk';
    if (state === 'recoiling') key = 'recoil';
    else if (state === 'grabbing_globe' || attackType === 'globe') key = 'lunge';

    if (!ready[key]) return;
    const img = sprites[key];

    // Feet anchored strictly to floor plane Y (bottom center)
    const footX = rect.x + x * rect.w;
    const bobY = state === 'stalking' ? Math.abs(Math.sin(stridePhase)) * 5 : 0;
    const footY = rect.y + y * rect.h - bobY;

    const drawH = scaleFactor * rect.h;
    const drawW = drawH * (img.naturalWidth / Math.max(1, img.naturalHeight));
    const alpha = state === 'recoiling' ? Math.max(0.12, timer / 0.32) : 0.94;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Grounded elliptical contact shadow directly under his feet
    const shGrad = ctx.createRadialGradient(footX, footY, drawW * 0.05, footX, footY, drawW * 0.42);
    shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.74)');
    shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.ellipse(footX, footY, drawW * 0.42, drawH * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw sprite with bottom-center origin (zero expensive ctx.filter repaints)
    ctx.translate(footX, footY);
    if (key === 'stalk' && !facingRight) {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
    ctx.restore();

    if (debugOverlay) {
      const hb = getHitboxNorm();
      ctx.save();
      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        rect.x + hb.left * rect.w,
        rect.y + hb.top * rect.h,
        (hb.right - hb.left) * rect.w,
        (hb.bottom - hb.top) * rect.h
      );
      ctx.restore();
    }
  }

  function reset() {
    state = 'dormant';
    timer = 0;
    waypoint = null;
    lastSpawnIdx = -1;
    sceneApi.setGlobeThreatPulse(0);
  }

  return {
    preloadPromise,
    isAimOverTarget,
    tryHit,
    isShootable,
    update,
    render,
    reset
  };
}
