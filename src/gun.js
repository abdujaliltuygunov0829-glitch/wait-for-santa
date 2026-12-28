// First-person Snowball Blaster (Phase 1 Tactile & Projectile Hardened)
// - Visible flying packed-snowball projectile from exact barrel nozzle to reticle (~135ms arc + flake trail)
// - Triggers frost_burst.png + reactive surface impact at arrival
// - Animated 5-snowball chamber indicators + 1.2s pump-dip/slide reload + fire input buffering

export function checkSpriteAlpha(img, filename) {
  try {
    const c = document.createElement('canvas');
    c.width = Math.min(64, img.naturalWidth || 64);
    c.height = Math.min(64, img.naturalHeight || 64);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let hasTransparency = false;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] < 250) {
        hasTransparency = true;
        break;
      }
    }
    if (!hasTransparency) {
      console.warn(`[wait-for-santa] Sprite "${filename}" has NO alpha transparency.`);
    }
  } catch (_) {}
}

export function createGun() {
  const gunImg = new Image();
  const frostImg = new Image();
  let gunReady = false;
  let frostReady = false;

  const preloadPromise = Promise.all([
    new Promise((resolve) => {
      gunImg.onload = () => {
        gunReady = true;
        checkSpriteAlpha(gunImg, 'public/assets/sprites/toy_gun_fp.png');
        resolve();
      };
      gunImg.onerror = resolve;
      gunImg.src = './assets/sprites/toy_gun_fp.png';
    }),
    new Promise((resolve) => {
      frostImg.onload = () => {
        frostReady = true;
        checkSpriteAlpha(frostImg, 'public/assets/sprites/frost_burst.png');
        resolve();
      };
      frostImg.onerror = resolve;
      frostImg.src = './assets/sprites/frost_burst.png';
    })
  ]);

  const ammoDotsContainer = document.getElementById('ammo-dots');
  const ammoDotEls = ammoDotsContainer ? Array.from(ammoDotsContainer.querySelectorAll('.ammo-dot')) : [];

  const MAX_AMMO = 5;
  const RELOAD_DURATION = 1.2;
  let ammo = MAX_AMMO;
  let reloading = false;
  let reloadTimer = 0;
  let fireCooldown = 0;
  let bufferedFireUntil = 0; // Input buffer timestamp (ms)

  let recoilAmt = 0;
  let muzzleGlowTimer = 0;
  const MUZZLE_GLOW_DURATION = 0.085;

  // Track exact rendered barrel nozzle coordinate in CSS pixels
  const lastNozzlePos = { x: window.innerWidth * 0.65, y: window.innerHeight * 0.72 };

  // Active flying snowball projectiles & powdery trail flakes
  const projectiles = [];
  const trailFlakes = [];
  const frostBursts = [];

  function syncAmmoDots(kickedIdx = -1) {
    if (!ammoDotsContainer) return;
    ammoDotEls.forEach((el, idx) => {
      el.classList.toggle('spent', idx >= ammo);
      if (idx === kickedIdx) {
        el.classList.add('kicked');
        setTimeout(() => el.classList.remove('kicked'), 140);
      }
    });
    ammoDotsContainer.classList.toggle('empty', ammo === 0 || reloading);
  }

  function setHudVisible(visible) {
    if (ammoDotsContainer) ammoDotsContainer.classList.toggle('hidden', !visible);
  }

  function canFire() {
    return !reloading && fireCooldown <= 0 && ammo > 0;
  }

  function queueFireBuffer(nowMs) {
    // Buffer fire input if pressed slightly before reload/cooldown completes
    if ((reloading && reloadTimer <= 0.30) || (fireCooldown > 0 && ammo > 0)) {
      bufferedFireUntil = nowMs + 320;
    }
  }

  function consumeBufferedFire(nowMs) {
    if (bufferedFireUntil > 0 && nowMs <= bufferedFireUntil && canFire()) {
      bufferedFireUntil = 0;
      return true;
    }
    if (nowMs > bufferedFireUntil) bufferedFireUntil = 0;
    return false;
  }

  function triggerReload(onReloadStart) {
    if (reloading || ammo >= MAX_AMMO) return false;
    reloading = true;
    reloadTimer = RELOAD_DURATION;
    syncAmmoDots();
    if (onReloadStart) onReloadStart();
    return true;
  }

  // Launches a visible glowing packed-snowball projectile from nozzle to exact reticle target (~135ms)
  function fire(impactScreenX, impactScreenY, targetNorm, isHit, onAutoReloadStart, onArrive) {
    if (!canFire()) return false;
    const kickedIdx = ammo - 1;
    ammo -= 1;
    fireCooldown = 0.20;
    recoilAmt = 1.0;
    muzzleGlowTimer = MUZZLE_GLOW_DURATION;

    const startX = lastNozzlePos.x;
    const startY = lastNozzlePos.y;
    const dist = Math.hypot(impactScreenX - startX, impactScreenY - startY);
    const duration = Math.max(0.115, Math.min(0.16, 0.11 + (dist / 1600) * 0.05));

    projectiles.push({
      sx: startX,
      sy: startY,
      tx: impactScreenX,
      ty: impactScreenY,
      targetNorm: { x: targetNorm.x, y: targetNorm.y },
      isHit,
      t: 0,
      duration,
      onArrive
    });

    syncAmmoDots(kickedIdx);

    if (ammo === 0) {
      reloading = true;
      reloadTimer = RELOAD_DURATION;
      syncAmmoDots();
      if (onAutoReloadStart) onAutoReloadStart();
    }
    return true;
  }

  function spawnFrostBurst(x, y, isHit) {
    frostBursts.push({
      x,
      y,
      life: 0,
      maxLife: 0.24,
      baseSize: isHit ? 148 : 112,
      rot: Math.random() * Math.PI * 2
    });
  }

  function update(dt) {
    if (fireCooldown > 0) fireCooldown -= dt;
    if (muzzleGlowTimer > 0) muzzleGlowTimer = Math.max(0, muzzleGlowTimer - dt);
    recoilAmt *= Math.exp(-16 * dt);

    if (reloading) {
      reloadTimer -= dt;
      if (reloadTimer <= 0) {
        reloading = false;
        ammo = MAX_AMMO;
        syncAmmoDots();
      }
    }

    // Update flying snowballs & emit powdery flake trail
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.t += dt / p.duration;
      const u = Math.min(1, p.t);
      const cx = p.sx + (p.tx - p.sx) * u;
      const arc = Math.sin(u * Math.PI) * 34; // slight upward parabolic arc
      const cy = p.sy + (p.ty - p.sy) * u - arc;

      // Powdery flake trail
      for (let f = 0; f < 2; f++) {
        trailFlakes.push({
          x: cx + (Math.random() - 0.5) * 6,
          y: cy + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 28,
          vy: 14 + Math.random() * 24,
          r: 1.4 + Math.random() * 2.0,
          life: 0,
          maxLife: 0.18 + Math.random() * 0.14
        });
      }

      if (p.t >= 1) {
        spawnFrostBurst(p.tx, p.ty, p.isHit);
        if (p.onArrive) p.onArrive(p.targetNorm, p.isHit);
        projectiles.splice(i, 1);
      }
    }

    for (let i = trailFlakes.length - 1; i >= 0; i--) {
      const f = trailFlakes[i];
      f.life += dt;
      if (f.life >= f.maxLife) {
        trailFlakes.splice(i, 1);
      } else {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
      }
    }

    for (let i = frostBursts.length - 1; i >= 0; i--) {
      frostBursts[i].life += dt;
      if (frostBursts[i].life >= frostBursts[i].maxLife) {
        frostBursts.splice(i, 1);
      }
    }
  }

  function renderProjectilesAndBursts(ctx) {
    // 1. Powdery snowball trail flakes
    if (trailFlakes.length > 0) {
      ctx.save();
      for (let i = 0; i < trailFlakes.length; i++) {
        const f = trailFlakes[i];
        const a = Math.max(0, 1 - f.life / f.maxLife) * 0.72;
        ctx.fillStyle = `rgba(220, 244, 255, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Flying glowing packed-snowball projectiles (depth shrink for perspective)
    if (projectiles.length > 0) {
      ctx.save();
      for (let i = 0; i < projectiles.length; i++) {
        const p = projectiles[i];
        const u = Math.min(1, p.t);
        const cx = p.sx + (p.tx - p.sx) * u;
        const arc = Math.sin(u * Math.PI) * 34;
        const cy = p.sy + (p.ty - p.sy) * u - arc;
        const r = 11.5 - u * 6.2; // shrinks as it travels deeper into room

        // Subtle icy outer halo
        const halo = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r * 2.1);
        halo.addColorStop(0, 'rgba(240, 252, 255, 0.96)');
        halo.addColorStop(0.5, 'rgba(170, 224, 255, 0.52)');
        halo.addColorStop(1, 'rgba(130, 200, 255, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
        ctx.fill();

        // Crisp packed snow core
        ctx.fillStyle = '#f2faff';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Frost impact bursts at arrival
    if (frostReady && frostBursts.length > 0) {
      for (let i = 0; i < frostBursts.length; i++) {
        const b = frostBursts[i];
        const u = b.life / b.maxLife;
        const scale = 0.65 + u * 0.62;
        const alpha = u < 0.25 ? 0.95 : Math.max(0, 1 - (u - 0.25) / 0.75);
        const size = b.baseSize * scale;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot + u * 0.22);
        ctx.drawImage(frostImg, -size * 0.5, -size * 0.5, size, size);
        ctx.restore();
      }
    }
  }

  function renderGun(ctx, viewW, viewH, elapsed, swayX, swayY, panX, isAct1) {
    if (!gunReady) return;

    const gunW = Math.min(viewW * 0.50, Math.max(270, viewH * 0.60));
    const gunH = gunW * (gunImg.naturalHeight / Math.max(1, gunImg.naturalWidth));

    const breathX = Math.sin(elapsed * 1.55) * 4;
    const breathY = Math.cos(elapsed * 3.1) * 3.5;

    let reloadDrop = 0;
    let reloadTilt = 0;
    let pumpKick = 0;
    if (reloading) {
      const p = 1 - Math.max(0, reloadTimer) / RELOAD_DURATION;
      reloadDrop = Math.sin(p * Math.PI) * (gunH * 0.19);
      reloadTilt = Math.sin(p * Math.PI) * 0.095;
      const jerk1 = Math.exp(-Math.pow((p - 0.34) / 0.07, 2));
      const jerk2 = Math.exp(-Math.pow((p - 0.66) / 0.07, 2));
      pumpKick = (jerk1 - jerk2 * 0.85) * 20;
    }

    const recoilX = recoilAmt * 22;
    const recoilY = recoilAmt * 18;
    const recoilRot = recoilAmt * 0.068;

    const aimShiftX = panX * 26;
    const aimTilt = panX * 0.045;

    const baseX = viewW - gunW * 0.88 + breathX - swayX * 1.3 + aimShiftX + recoilX + pumpKick;
    const baseY = viewH - gunH * 0.86 + breathY - swayY * 1.0 + recoilY + reloadDrop;

    // Cache exact red-orange nozzle tip world screen coordinates for flying snowball launches
    lastNozzlePos.x = baseX + gunW * 0.285;
    lastNozzlePos.y = baseY + gunH * 0.395;

    ctx.save();
    ctx.translate(baseX + gunW * 0.65, baseY + gunH * 0.75);
    ctx.rotate(recoilRot + reloadTilt + aimTilt);
    ctx.translate(-(baseX + gunW * 0.65), -(baseY + gunH * 0.75));

    ctx.globalAlpha = isAct1 ? 0.98 : 0.84;
    ctx.drawImage(gunImg, baseX, baseY, gunW, gunH);
    ctx.globalAlpha = 1;

    // Tight ~85ms cyan-white radial muzzle glow right at red-orange nozzle tip
    if (muzzleGlowTimer > 0) {
      const f = muzzleGlowTimer / MUZZLE_GLOW_DURATION;
      const nozX = baseX + gunW * 0.285;
      const nozY = baseY + gunH * 0.395;
      const r = gunW * 0.095 * (0.75 + 0.35 * f);
      ctx.globalCompositeOperation = 'screen';
      const grad = ctx.createRadialGradient(nozX, nozY, 1, nozX, nozY, r);
      grad.addColorStop(0.0, `rgba(235, 252, 255, ${(0.95 * f).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(130, 224, 255, ${(0.62 * f).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(100, 195, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(nozX, nozY, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function reset() {
    ammo = MAX_AMMO;
    reloading = false;
    reloadTimer = 0;
    fireCooldown = 0;
    bufferedFireUntil = 0;
    recoilAmt = 0;
    muzzleGlowTimer = 0;
    projectiles.length = 0;
    trailFlakes.length = 0;
    frostBursts.length = 0;
    syncAmmoDots();
  }

  return {
    preloadPromise,
    canFire,
    queueFireBuffer,
    consumeBufferedFire,
    fire,
    triggerReload,
    isReloading: () => reloading,
    setHudVisible,
    update,
    renderProjectilesAndBursts,
    renderGun,
    reset
  };
}
