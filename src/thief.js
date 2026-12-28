// The Chimney Thief — Lively Procedural-Motion Predator AI (Phase 1 Hardened)
// - Multi-axis scurry gait: rhythmic vertical hop/bob, directional lean, speed-synced squash/stretch
// - Idle breathing & anticipation micro-jitter shiver right before lunging/grabbing
// - Dynamic hop-reactive ground contact shadow + drifting foot/sack ash & dust trail
// - Directional knockback impulse + tilted tumble spin + cold impact flash rim on hit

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

  let x = 0.21;
  let y = 0.83;
  let facingRight = true;
  let scaleFactor = 0.34;
  let attackType = 'gift';
  let targetGiftIdx = -1;
  let waypoint = null;
  let targetX = 0.5;
  let targetY = 0.82;
  let speed = 0.12;
  let recoilDirX = -1;
  let recoilSpin = 0;
  let hitRimTimer = 0;

  let stridePhase = 0;
  let breathPhase = 0;
  let dustEmitTimer = 0;
  let spawnX = 0.21;
  let spawnY = 0.83;
  let lastSpawnIdx = -1;

  const SPAWN_POINTS = [
    { name: 'fireplace', x: 0.21, y: 0.83, pan: -0.88 },
    { name: 'tree_left', x: 0.34, y: 0.81, pan: -0.46 },
    { name: 'win_right', x: 0.66, y: 0.81, pan: 0.48 },
    { name: 'door_right', x: 0.80, y: 0.89, pan: 0.88 }
  ];

  function getPanFromNormX(nx) {
    return Math.max(-0.95, Math.min(0.95, (nx - 0.5) * 2.1));
  }

  function pickBalancedSpawn() {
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
      targetY = 0.82;
      waypoint = null;
      totalPathDist = Math.max(0.18, Math.hypot(targetX - spawnX, targetY - spawnY));
    } else {
      attackType = 'gift';
      targetGiftIdx = remainingGifts[Math.floor(Math.random() * remainingGifts.length)];
      const g = LANDMARKS.gifts[targetGiftIdx];
      targetX = g.x + g.w * 0.5;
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

    const approachSeconds = isPhase3 ? 2.4 : isPhase2 ? 2.65 : 3.05;
    speed = totalPathDist / approachSeconds;

    state = 'telegraph';
    timer = 1.4;

    sceneApi.spawnSootPuff(spawnX, spawnY - 0.06, 10, 0.04);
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
    stridePhase = 0;
  }

  function computeDepthScale(footY, isLunging) {
    const depthU = Math.max(0, Math.min(1, (footY - 0.79) / 0.08));
    return (isLunging ? 0.37 : 0.31) + depthU * 0.065;
  }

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
    timer = 0.36;
    recoilDirX = aimNormX <= x ? 1 : -1;
    recoilSpin = 0;
    hitRimTimer = 0.16;
    sceneApi.setGlobeThreatPulse(0);
    sceneApi.spawnHitFlecks(x, y - scaleFactor * 0.48, 12);

    if (callbacks.onHit) {
      callbacks.onHit(getPanFromNormX(x));
    }
    return true;
  }

  function update(dt, gameTime, isPlayingAct2) {
    breathPhase += dt * 4.2;
    if (hitRimTimer > 0) hitRimTimer = Math.max(0, hitRimTimer - dt);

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

      // Emit drifting soot flakes & floorboard dust from feet/sack as he scurries
      dustEmitTimer -= dt;
      if (dustEmitTimer <= 0) {
        sceneApi.spawnScurryDust(x, y);
        dustEmitTimer = 0.11;
      }

      if (dist > 0.014) {
        const step = Math.min(dist, speed * dt);
        x += (dx / dist) * step;
        y += (dy / dist) * step;
        facingRight = dx >= 0;
        stridePhase += dt * Math.max(7.5, speed * 62);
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
      scaleFactor = 0.37 + u * 0.065;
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
      const u = 1 - Math.max(0, timer) / 0.36;
      // Directional knockback impulse + tilted tumble spin
      x += recoilDirX * (0.34 * (1 - u * 0.55)) * dt;
      recoilSpin = recoilDirX * u * 0.42;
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

    const baseFootX = rect.x + x * rect.w;
    const baseFootY = rect.y + y * rect.h;

    const drawH = scaleFactor * rect.h;
    const drawW = drawH * (img.naturalWidth / Math.max(1, img.naturalHeight));

    // Procedural predator motion: rhythmic hop/bob, lean, squash/stretch, breathing & anticipation shiver
    let hopPx = 0;
    let leanRad = 0;
    let sx = 1.0;
    let sy = 1.0;
    let jitterX = 0;
    let jitterY = 0;

    if (state === 'stalking') {
      const hopWave = Math.abs(Math.sin(stridePhase));
      hopPx = hopWave * 11;
      // Squash slightly on footplant, stretch vertically at apex of scurry hop
      sx = 1.0 + (0.5 - hopWave) * 0.09;
      sy = 1.0 + (hopWave - 0.5) * 0.08 + Math.sin(breathPhase) * 0.015;
      leanRad = (facingRight ? 1 : -1) * (0.065 + hopWave * 0.035);
    } else if (state === 'grabbing_globe') {
      // Anticipation micro-jitter shiver + deep predatory breathing pulse
      const u = 1 - Math.max(0, timer) / 2.4;
      const shiver = 1.5 + u * 4.2;
      jitterX = (Math.random() - 0.5) * shiver;
      jitterY = (Math.random() - 0.5) * shiver * 0.7;
      sy = 1.0 + Math.sin(breathPhase * 2.2) * 0.035;
      sx = 1.0 - Math.sin(breathPhase * 2.2) * 0.025;
      leanRad = Math.sin(breathPhase * 3.5) * 0.035;
    } else if (state === 'recoiling') {
      const u = 1 - Math.max(0, timer) / 0.36;
      hopPx = Math.sin(u * Math.PI) * 18;
      leanRad = recoilSpin;
      sx = 1.05 - u * 0.1;
      sy = 0.94 + u * 0.06;
    }

    const alpha = state === 'recoiling' ? Math.max(0.12, timer / 0.36) : 0.95;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Dynamic ground contact shadow: scales/shifts with hop height & darkens closer to foreground moonlight
    const hopFactor = Math.max(0.68, 1 - hopPx / 34);
    const depthDarkness = 0.62 + Math.max(0, Math.min(0.24, (y - 0.80) * 3.0));
    const shW = drawW * 0.44 * hopFactor;
    const shH = drawH * 0.058 * hopFactor;
    const shGrad = ctx.createRadialGradient(baseFootX, baseFootY, shW * 0.1, baseFootX, baseFootY, shW);
    shGrad.addColorStop(0, `rgba(0, 0, 0, ${(depthDarkness * hopFactor).toFixed(3)})`);
    shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.ellipse(baseFootX, baseFootY, shW, shH, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw lively sprite anchored at bare feet (bottom center)
    ctx.translate(baseFootX + jitterX, baseFootY - hopPx + jitterY);
    ctx.rotate(leanRad);
    const flipX = key === 'stalk' && !facingRight ? -1 : 1;
    ctx.scale(flipX * sx, sy);
    ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);

    // Brief icy-cyan cold impact rim flash on hit
    if (hitRimTimer > 0) {
      const rf = hitRimTimer / 0.16;
      ctx.globalCompositeOperation = 'screen';
      const rGrad = ctx.createRadialGradient(0, -drawH * 0.55, drawW * 0.05, 0, -drawH * 0.55, drawW * 0.55);
      rGrad.addColorStop(0, `rgba(210, 246, 255, ${(0.55 * rf).toFixed(3)})`);
      rGrad.addColorStop(1, 'rgba(130, 210, 255, 0)');
      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.arc(0, -drawH * 0.55, drawW * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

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
    hitRimTimer = 0;
    recoilSpin = 0;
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
