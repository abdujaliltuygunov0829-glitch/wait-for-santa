// Unified Live-Canvas Climax Engine (v5)
// Dramatic handheld camera motion, layered midground + foreground blowing snow,
// sweeping cold doorway mist on chimney_thief_revealed, exact 0.20s pitch-black bone_crack snap,
// and aggressive 1.00 -> 2.05 Zombie Santa lunge.

import { LANDMARKS } from './scene.js';

export function createClimax(callbacks = {}) {
  const images = {
    heroic: new Image(),
    revealed: new Image(),
    zombie: new Image()
  };
  const ready = { heroic: false, revealed: false, zombie: false };

  const preloadPromise = Promise.all(
    Object.entries({
      heroic: './assets/refs/santa_heroic.jpg',
      revealed: './assets/refs/chimney_thief_revealed.jpg',
      zombie: './assets/refs/santa_zombie.jpg'
    }).map(
      ([key, src]) =>
        new Promise((resolve) => {
          images[key].onload = () => {
            ready[key] = true;
            resolve();
          };
          images[key].onerror = resolve;
          images[key].src = src;
        })
    )
  );

  // Layered midground (smaller, slower) + foreground (larger, faster) live snow particles
  const FLAKES = 180;
  const flakes = Array.from({ length: FLAKES }, (_, i) => {
    const fg = i >= 120;
    return {
      fg,
      x: Math.random(),
      y: Math.random(),
      r: fg ? 1.8 + Math.random() * 2.8 : 0.9 + Math.random() * 1.5,
      vx: fg ? -0.36 - Math.random() * 0.42 : -0.18 - Math.random() * 0.22,
      vy: fg ? 0.20 + Math.random() * 0.34 : 0.10 + Math.random() * 0.20,
      alpha: fg ? 0.42 + Math.random() * 0.48 : 0.22 + Math.random() * 0.38,
      streak: fg ? 7 + Math.random() * 12 : 3 + Math.random() * 6
    };
  });

  // Sweeping cold doorway mist wisps for chimney_thief_revealed
  const mistWisps = Array.from({ length: 6 }, (_, i) => ({
    x: (i / 6) * 1.2 - 0.1,
    y: 0.48 + (i % 3) * 0.16,
    rx: 0.26 + (i % 2) * 0.12,
    ry: 0.11 + (i % 3) * 0.04,
    vx: 0.055 + (i % 3) * 0.022,
    alpha: 0.07 + (i % 2) * 0.04
  }));

  let active = false;
  let startMs = 0;
  let lastMs = 0;

  let fDoorSmash = false;
  let fAxeImpact = false;
  let fBoneCrack = false;
  let fZombieRoar = false;
  let fCutBlack = false;
  let fEndCard = false;

  function drawCoverCropped(ctx, img, viewW, viewH, scale, anchorX, anchorY, offsetX = 0, offsetY = 0, rotRad = 0) {
    if (!img || !img.naturalWidth) return;
    const imgAspect = img.naturalWidth / img.naturalHeight;
    const viewAspect = viewW / Math.max(1, viewH);

    let baseW;
    let baseH;
    if (viewAspect > imgAspect) {
      baseW = viewW;
      baseH = viewW / imgAspect;
    } else {
      baseH = viewH;
      baseW = viewH * imgAspect;
    }

    const drawW = baseW * scale;
    const drawH = baseH * scale;
    const drawX = viewW * anchorX - drawW * anchorX + offsetX;
    const drawY = viewH * anchorY - drawH * anchorY + offsetY;

    ctx.save();
    if (Math.abs(rotRad) > 0.0005) {
      ctx.translate(viewW * 0.5, viewH * 0.5);
      ctx.rotate(rotRad);
      ctx.translate(-viewW * 0.5, -viewH * 0.5);
    }
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    ctx.restore();
  }

  function updateAndDrawSnow(ctx, viewW, viewH, dt, speedMul, opacityMul, drawStreaks = false, layerFilter = 'all') {
    if (opacityMul <= 0.01) return;
    ctx.save();
    for (let i = 0; i < FLAKES; i++) {
      const f = flakes[i];
      if (layerFilter === 'mid' && f.fg) continue;
      if (layerFilter === 'fg' && !f.fg) continue;

      f.x += f.vx * speedMul * dt;
      f.y += f.vy * speedMul * dt;
      if (f.y > 1.05) {
        f.y = -0.05;
        f.x = Math.random() * 1.25;
      }
      if (f.x < -0.06) f.x = 1.06;

      const px = f.x * viewW;
      const py = f.y * viewH;
      const a = (f.alpha * opacityMul).toFixed(3);

      if (drawStreaks) {
        ctx.strokeStyle = `rgba(220, 240, 255, ${a})`;
        ctx.lineWidth = Math.max(1, f.r * 0.72);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - f.vx * f.streak * 3.0, py - f.vy * f.streak * 3.0);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(216, 238, 255, ${a})`;
        ctx.beginPath();
        ctx.arc(px, py, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function updateAndDrawMist(ctx, viewW, viewH, dt, intensity = 1.0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < mistWisps.length; i++) {
      const w = mistWisps[i];
      w.x += w.vx * dt;
      if (w.x > 1.35) w.x = -0.35;

      const cx = w.x * viewW;
      const cy = w.y * viewH;
      const rx = w.rx * viewW;
      const ry = w.ry * viewH;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / Math.max(1, rx));
      const grad = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      grad.addColorStop(0.0, `rgba(182, 218, 248, ${(w.alpha * intensity).toFixed(3)})`);
      grad.addColorStop(0.6, `rgba(148, 192, 232, ${(w.alpha * 0.45 * intensity).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(148, 192, 232, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function start(nowMs) {
    active = true;
    startMs = nowMs;
    lastMs = nowMs;

    fDoorSmash = false;
    fAxeImpact = false;
    fBoneCrack = false;
    fZombieRoar = false;
    fCutBlack = false;
    fEndCard = false;

    document.body.classList.add('hide-cursor');
  }

  // Unified live-canvas choreography:
  // 0.00 - 0.40s: Live whip-pan onto door + motion streaks + door_smash (all gameplay SFX & clock killed)
  // 0.40 - 2.25s: santa_heroic live drift + push-in (1.48 -> 1.72, anchor 50% 18% hiding downed body) + sway ±10/±6px + mid/fg snow
  // 2.25 - 2.40s: Downward chop jerk + tilt + axe_thud + 0.15s black blink + instant silence (0.0001)
  // 2.40 - 4.00s: 1.6s silent dramatic creep (chimney_thief_revealed 1.02 -> 1.24 + downward tilt pan + sweeping cold mist)
  // 4.00 - 4.20s: Clean 0.20s pitch-black snap beat + bone_crack inside the darkness
  // 4.20 - 5.15s: Violent santa_zombie lunge (1.00 -> 2.05) + zombie_roar + hard shake + icy strobe
  // 5.15 - 5.85s: Hard slam to pure #000000 cutting roar abruptly -> 0.7s dead silence
  // 5.85s+      : Restore cursor & fade in SURVIVED 90s — TRUE ENDING
  function updateAndRender(ctx, nowMs, viewW, viewH, camera, sceneApi, vignetteEl) {
    if (!active) return;

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
    lastMs = nowMs;
    const t = (nowMs - startMs) / 1000;

    // 1. 0.00s - 0.40s: LIVE WHIP-PAN TO DOOR
    if (t < 0.40) {
      if (!fDoorSmash) {
        fDoorSmash = true;
        if (callbacks.onDoorSmash) callbacks.onDoorSmash();
      }
      const u = t / 0.40;
      camera.forceWhipPanToDoor(u);
      camera.addShake(4.8 * (1 - u * 0.45));
      const camState = camera.update(dt, nowMs / 1000);
      const rect = camState.plateRect;

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, viewW, viewH);

      sceneApi.renderBackground(ctx, rect, nowMs / 1000, 90.0, {
        isAct1: false,
        isBlackoutFlicker: false,
        isAct2: true,
        isPhase2: false,
        isPhase3: true
      });

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const blurAlpha = Math.sin(u * Math.PI) * 0.22;
      ctx.fillStyle = `rgba(170, 212, 248, ${blurAlpha.toFixed(3)})`;
      for (let i = 0; i < 12; i++) {
        const sy = (i / 12) * viewH + ((nowMs * 0.4 + i * 73) % 45);
        ctx.fillRect(0, sy, viewW, 2 + (i % 3));
      }

      const doorCx = rect.x + (LANDMARKS.door.x + LANDMARKS.door.w * 0.45) * rect.w;
      const doorCy = rect.y + (LANDMARKS.door.y + LANDMARKS.door.h * 0.48) * rect.h;
      const bloomR = Math.max(viewW, viewH) * (0.18 + u * 0.72);
      const dGrad = ctx.createRadialGradient(doorCx, doorCy, 12, doorCx, doorCy, bloomR);
      dGrad.addColorStop(0.0, `rgba(222, 242, 255, ${(0.45 + u * 0.52).toFixed(3)})`);
      dGrad.addColorStop(0.42, `rgba(162, 210, 248, ${(0.25 + u * 0.45).toFixed(3)})`);
      dGrad.addColorStop(1.0, 'rgba(120, 178, 232, 0.0)');
      ctx.fillStyle = dGrad;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();

      updateAndDrawSnow(ctx, viewW, viewH, dt, 2.2, 0.45 + u * 0.45, true, 'all');
      return;
    }

    // 2. 0.40s - 2.25s: HEROIC SILHOUETTE (live push-in 1.48 -> 1.72, handheld sway ±10/±6px, layered mid+fg snow)
    if (t < 2.25) {
      const u = (t - 0.40) / 1.85;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, viewW, viewH);

      const scale = 1.48 + u * 0.24; // unmistakably alive push-in (1.48 -> 1.72)
      const swayX = Math.sin(t * 2.15) * 10;
      const swayY = Math.cos(t * 3.05) * 6;
      const swayRot = Math.sin(t * 1.45) * 0.014;

      // Midground snow behind/around doorway silhouette
      updateAndDrawSnow(ctx, viewW, viewH, dt, 1.9, 0.55, true, 'mid');

      if (ready.heroic) {
        drawCoverCropped(ctx, images.heroic, viewW, viewH, scale, 0.50, 0.18, swayX, swayY, swayRot);
      }

      // Subtle warm-to-cold backlight flicker synced to door_smash rumble
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const entryFlash = Math.max(0, 1 - u * 4.8);
      if (entryFlash > 0.01) {
        ctx.fillStyle = `rgba(205, 232, 255, ${(entryFlash * 0.54).toFixed(3)})`;
        ctx.fillRect(0, 0, viewW, viewH);
      }
      const warmFade = Math.max(0, 1 - u * 1.25) * (0.10 + 0.06 * Math.sin(t * 22));
      if (warmFade > 0.01) {
        const wGrad = ctx.createRadialGradient(viewW * 0.22, viewH * 0.42, 10, viewW * 0.22, viewH * 0.42, viewW * 0.55);
        wGrad.addColorStop(0, `rgba(255, 188, 110, ${warmFade.toFixed(3)})`);
        wGrad.addColorStop(1, 'rgba(255, 160, 80, 0)');
        ctx.fillStyle = wGrad;
        ctx.fillRect(0, 0, viewW, viewH);
      }
      const coldPulse = 0.06 + 0.04 * Math.sin(t * 11);
      const cGrad = ctx.createRadialGradient(viewW * 0.5, viewH * 0.26, 20, viewW * 0.5, viewH * 0.35, viewW * 0.52);
      cGrad.addColorStop(0, `rgba(180, 224, 255, ${coldPulse.toFixed(3)})`);
      cGrad.addColorStop(1, 'rgba(130, 185, 235, 0)');
      ctx.fillStyle = cGrad;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();

      // Foreground blowing blizzard streaks
      updateAndDrawSnow(ctx, viewW, viewH, dt, 2.5, 0.88, true, 'fg');

      if (vignetteEl) {
        vignetteEl.style.setProperty('--vignette-strength', '0.52');
        vignetteEl.style.setProperty('--vignette-red', '0');
      }
      return;
    }

    // 3. 2.25s - 2.40s: AXE STRIKE DOWNWARD CHOP JERK + 0.15s BLACK BLINK + SILENCE
    if (t < 2.40) {
      if (!fAxeImpact) {
        fAxeImpact = true;
        if (callbacks.onAxeImpact) callbacks.onAxeImpact();
      }
      const u = (t - 2.25) / 0.15;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, viewW, viewH);

      if (u < 0.30 && ready.heroic) {
        const jerk = u / 0.30;
        drawCoverCropped(ctx, images.heroic, viewW, viewH, 1.74, 0.50, 0.18, -16 * jerk, 48 * jerk, -0.07 * jerk);
        ctx.fillStyle = `rgba(0, 0, 0, ${(jerk * 0.86).toFixed(3)})`;
        ctx.fillRect(0, 0, viewW, viewH);
      }
      return;
    }

    // 4. 2.40s - 4.00s: 1.6s DEAD-SILENT DRAMATIC CREEP (1.02 -> 1.24 + downward tilt pan + cold doorway mist)
    if (t < 4.00) {
      const u = (t - 2.40) / 1.60;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, viewW, viewH);

      // Noticeably dramatic slow handheld creep & downward pan toward spilled coal & green face
      const scale = 1.02 + u * 0.22; // 1.02 -> 1.24
      const driftX = Math.sin(t * 1.25) * 9 - u * 16;
      const panDownY = Math.max(0, 1 - u * 10) * 16 - u * 34 + Math.cos(t * 1.65) * 4;
      const tiltRot = -0.012 + u * 0.028 + Math.sin(t * 0.95) * 0.006;

      if (ready.revealed) {
        drawCoverCropped(ctx, images.revealed, viewW, viewH, scale, 0.54, 0.62, driftX, panDownY, tiltRot);
      }

      // Cold doorway mist sweeping slowly across the floor & body
      updateAndDrawMist(ctx, viewW, viewH, dt, 1.0);
      updateAndDrawSnow(ctx, viewW, viewH, dt, 0.34, 0.38, false, 'all');

      if (vignetteEl) {
        const vPulse = 0.56 + Math.sin(t * 2.4) * 0.08;
        vignetteEl.style.setProperty('--vignette-strength', vPulse.toFixed(3));
        vignetteEl.style.setProperty('--vignette-red', '0');
      }
      return;
    }

    // 5. 4.00s - 4.20s: EXACT 0.20s PITCH-BLACK SNAP BEAT + bone_crack INSIDE DARKNESS
    if (t < 4.20) {
      if (!fBoneCrack) {
        fBoneCrack = true;
        if (callbacks.onBoneCrack) callbacks.onBoneCrack();
      }
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, viewW, viewH);
      return;
    }

    // 6. 4.20s - 5.15s: VIOLENT ZOMBIE SANTA LUNGE (1.00 -> 2.05) + HARD SHAKE + ICY STROBE
    if (t < 5.15) {
      if (!fZombieRoar) {
        fZombieRoar = true;
        if (callbacks.onZombieRoar) callbacks.onZombieRoar();
      }
      const u = (t - 4.20) / 0.95;
      const expZoom = Math.pow(u, 1.95);

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, viewW, viewH);

      const scale = 1.00 + expZoom * 1.05; // 1.00 -> 2.05 straight into the lens!
      const shakeAmp = 16 + u * 38;
      const sx = (Math.random() - 0.5) * 2 * shakeAmp;
      const sy = (Math.random() - 0.5) * 2 * shakeAmp;
      const rot = (Math.random() - 0.5) * (0.07 + u * 0.10);

      if (ready.zombie) {
        drawCoverCropped(ctx, images.zombie, viewW, viewH, scale, 0.50, 0.34, sx, sy, rot);
      }

      // Cold pale-blue/white under-light strobe flicker (zero red/cyan aberration)
      if (Math.sin(t * 76) > -0.15) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const sGrad = ctx.createRadialGradient(
          viewW * 0.5,
          viewH * 0.64,
          12,
          viewW * 0.5,
          viewH * 0.55,
          Math.max(viewW, viewH) * 0.58
        );
        sGrad.addColorStop(0.0, 'rgba(222, 242, 255, 0.44)');
        sGrad.addColorStop(0.45, 'rgba(150, 200, 238, 0.18)');
        sGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = sGrad;
        ctx.fillRect(0, 0, viewW, viewH);
        ctx.restore();
      }

      // Radial edge darkening simulating tackle into camera
      ctx.save();
      const tackleR = Math.max(viewW, viewH) * (0.68 - expZoom * 0.44);
      const tGrad = ctx.createRadialGradient(
        viewW * 0.5,
        viewH * 0.46,
        Math.max(10, tackleR * 0.22),
        viewW * 0.5,
        viewH * 0.46,
        Math.max(40, tackleR)
      );
      tGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0)');
      tGrad.addColorStop(1.0, `rgba(0, 0, 0, ${(0.55 + expZoom * 0.44).toFixed(3)})`);
      ctx.fillStyle = tGrad;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();

      updateAndDrawSnow(ctx, viewW, viewH, dt, 2.7, 0.34, true, 'fg');
      return;
    }

    // 7. 5.15s - 5.85s: HARD SLAM TO PURE #000000 (cut roar abruptly -> 0.7s dead silence)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, viewW, viewH);

    if (!fCutBlack) {
      fCutBlack = true;
      if (callbacks.onCutToBlack) callbacks.onCutToBlack();
    }

    // 8. 5.85s+: RESTORE CURSOR & FADE IN TRUE ENDING CARD
    if (t >= 5.85 && !fEndCard) {
      fEndCard = true;
      document.body.classList.remove('hide-cursor');
      if (callbacks.onShowTrueEnding) callbacks.onShowTrueEnding();
    }
  }

  function reset() {
    active = false;
    document.body.classList.remove('hide-cursor');
  }

  return {
    preloadPromise,
    start,
    updateAndRender,
    reset,
    isActive: () => active
  };
}
