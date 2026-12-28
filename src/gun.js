// First-person Snowball Blaster (toy_gun_fp.png) & Frost Impact Burst (frost_burst.png) (v4)
// Strictly preserves PNG alpha, zero range cap, subtle horizontal barrel aim-follow, no heavy ctx.filter repaints.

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
  const mobileFireBtn = document.getElementById('mobile-fire-btn');

  const MAX_AMMO = 5;
  const RELOAD_DURATION = 1.2;
  let ammo = MAX_AMMO;
  let reloading = false;
  let reloadTimer = 0;
  let fireCooldown = 0;

  let recoilAmt = 0;
  let muzzleGlowTimer = 0;
  const MUZZLE_GLOW_DURATION = 0.08;

  const frostBursts = [];

  function syncAmmoDots() {
    if (!ammoDotsContainer) return;
    ammoDotEls.forEach((el, idx) => {
      el.classList.toggle('spent', idx >= ammo);
    });
    ammoDotsContainer.classList.toggle('empty', ammo === 0 || reloading);
  }

  function setHudVisible(visible) {
    if (ammoDotsContainer) ammoDotsContainer.classList.toggle('hidden', !visible);
    if (mobileFireBtn) mobileFireBtn.classList.toggle('hidden', !visible);
  }

  function canFire() {
    return !reloading && fireCooldown <= 0 && ammo > 0;
  }

  function triggerReload(onReloadStart) {
    if (reloading || ammo >= MAX_AMMO) return false;
    reloading = true;
    reloadTimer = RELOAD_DURATION;
    syncAmmoDots();
    if (onReloadStart) onReloadStart();
    return true;
  }

  // Zero range cap: frost burst spawns right at exact reticle/aim coordinates anywhere in viewport
  function fire(impactScreenX, impactScreenY, isHit, onAutoReloadStart) {
    if (!canFire()) return false;
    ammo -= 1;
    fireCooldown = 0.20;
    recoilAmt = 1.0;
    muzzleGlowTimer = MUZZLE_GLOW_DURATION;

    frostBursts.push({
      x: impactScreenX,
      y: impactScreenY,
      life: 0,
      maxLife: 0.24,
      baseSize: isHit ? 142 : 114,
      rot: Math.random() * Math.PI * 2
    });

    syncAmmoDots();

    if (ammo === 0) {
      reloading = true;
      reloadTimer = RELOAD_DURATION;
      syncAmmoDots();
      if (onAutoReloadStart) onAutoReloadStart();
    }
    return true;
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

    for (let i = frostBursts.length - 1; i >= 0; i--) {
      frostBursts[i].life += dt;
      if (frostBursts[i].life >= frostBursts[i].maxLife) {
        frostBursts.splice(i, 1);
      }
    }
  }

  function renderFrostBursts(ctx) {
    if (!frostReady || frostBursts.length === 0) return;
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

  function renderGun(ctx, viewW, viewH, elapsed, swayX, swayY, panX, isAct1) {
    if (!gunReady) return;

    const gunW = Math.min(viewW * 0.50, Math.max(280, viewH * 0.62));
    const gunH = gunW * (gunImg.naturalHeight / Math.max(1, gunImg.naturalWidth));

    const breathX = Math.sin(elapsed * 1.55) * 4;
    const breathY = Math.cos(elapsed * 3.1) * 3.5;

    let reloadDrop = 0;
    let reloadTilt = 0;
    let pumpKick = 0;
    if (reloading) {
      const p = 1 - Math.max(0, reloadTimer) / RELOAD_DURATION;
      reloadDrop = Math.sin(p * Math.PI) * (gunH * 0.17);
      reloadTilt = Math.sin(p * Math.PI) * 0.08;
      const jerk1 = Math.exp(-Math.pow((p - 0.34) / 0.07, 2));
      const jerk2 = Math.exp(-Math.pow((p - 0.66) / 0.07, 2));
      pumpKick = (jerk1 - jerk2 * 0.85) * 18;
    }

    const recoilX = recoilAmt * 20;
    const recoilY = recoilAmt * 17;
    const recoilRot = recoilAmt * 0.062;

    // Subtle horizontal aim follow & tilt when aiming left vs right so barrel aligns naturally with reticle
    const aimShiftX = panX * 26;
    const aimTilt = panX * 0.045;

    const baseX = viewW - gunW * 0.88 + breathX - swayX * 1.3 + aimShiftX + recoilX + pumpKick;
    const baseY = viewH - gunH * 0.86 + breathY - swayY * 1.0 + recoilY + reloadDrop;

    ctx.save();
    ctx.translate(baseX + gunW * 0.65, baseY + gunH * 0.75);
    ctx.rotate(recoilRot + reloadTilt + aimTilt);
    ctx.translate(-(baseX + gunW * 0.65), -(baseY + gunH * 0.75));

    // Fast GPU-friendly compositing (no expensive per-frame CSS/canvas filter repaints)
    ctx.globalAlpha = isAct1 ? 0.98 : 0.82;
    ctx.drawImage(gunImg, baseX, baseY, gunW, gunH);
    ctx.globalAlpha = 1;

    // Tight ~80ms cyan-white radial muzzle glow right at red-orange nozzle tip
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
    recoilAmt = 0;
    muzzleGlowTimer = 0;
    frostBursts.length = 0;
    syncAmmoDots();
  }

  return {
    preloadPromise,
    canFire,
    fire,
    triggerReload,
    isReloading: () => reloading,
    setHudVisible,
    update,
    renderFrostBursts,
    renderGun,
    reset
  };
}
