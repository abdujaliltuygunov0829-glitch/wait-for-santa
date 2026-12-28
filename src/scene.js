// 2.5D Photorealistic Interactive Room Compositor (Phase 1 Reactive Room)
// - Christmas Tree hit: damped horizontal shake/jiggle, falling pine needles, dimmed/shattered bulbs, snow-dust patches
// - Wrapped Gift hits: physical micro-hop/tilt recoil wiggle + melting white snow splat (~10s)
// - Wall/Floor/Window hits: persistent fading snow splat decals (~8s) + window frost cracks

export const LANDMARKS = {
  lamp: { x: 0.015, y: 0.56, r: 0.14 },
  fireplace: { x: 0.165, y: 0.54, w: 0.145, h: 0.22 },
  leftWindow: { x: 0.348, y: 0.275, w: 0.088, h: 0.285 },
  rightWindow: { x: 0.576, y: 0.275, w: 0.078, h: 0.285 },
  tree: { x: 0.39, y: 0.20, w: 0.21, h: 0.52 },
  snowGlobe: { x: 0.500, y: 0.525, r: 0.026 },
  door: { x: 0.748, y: 0.295, w: 0.146, h: 0.515 },
  transom: { x: 0.762, y: 0.222, w: 0.125, h: 0.058 },
  gifts: [
    { x: 0.382, y: 0.715, w: 0.068, h: 0.082 },
    { x: 0.425, y: 0.755, w: 0.072, h: 0.078 },
    { x: 0.503, y: 0.745, w: 0.076, h: 0.092 },
    { x: 0.565, y: 0.705, w: 0.056, h: 0.095 }
  ]
};

const TREE_BULBS = [
  { x: 0.495, y: 0.275, col: 'rgba(255, 210, 110, ' },
  { x: 0.474, y: 0.335, col: 'rgba(255, 85, 70, ' },
  { x: 0.520, y: 0.348, col: 'rgba(90, 180, 255, ' },
  { x: 0.456, y: 0.415, col: 'rgba(95, 240, 130, ' },
  { x: 0.538, y: 0.425, col: 'rgba(255, 190, 80, ' },
  { x: 0.442, y: 0.495, col: 'rgba(255, 90, 80, ' },
  { x: 0.552, y: 0.510, col: 'rgba(95, 185, 255, ' },
  { x: 0.435, y: 0.585, col: 'rgba(255, 210, 115, ' },
  { x: 0.500, y: 0.615, col: 'rgba(95, 240, 135, ' },
  { x: 0.562, y: 0.595, col: 'rgba(255, 85, 75, ' },
  { x: 0.458, y: 0.655, col: 'rgba(95, 185, 255, ' },
  { x: 0.535, y: 0.660, col: 'rgba(255, 195, 85, ' }
];

function createFeatheredShaftCanvas() {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');

  const vGrad = g.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0.0, 'rgba(148, 192, 238, 0.0)');
  vGrad.addColorStop(0.14, 'rgba(148, 192, 238, 0.42)');
  vGrad.addColorStop(0.45, 'rgba(143, 184, 230, 0.30)');
  vGrad.addColorStop(0.78, 'rgba(138, 178, 224, 0.14)');
  vGrad.addColorStop(1.0, 'rgba(138, 178, 224, 0.0)');
  g.fillStyle = vGrad;
  g.fillRect(0, 0, w, h);

  g.globalCompositeOperation = 'destination-in';
  const hGrad = g.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  hGrad.addColorStop(0.22, 'rgba(255, 255, 255, 0.48)');
  hGrad.addColorStop(0.50, 'rgba(255, 255, 255, 1.0)');
  hGrad.addColorStop(0.78, 'rgba(255, 255, 255, 0.48)');
  hGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  g.fillStyle = hGrad;
  g.fillRect(0, 0, w, h);

  return c;
}

export function createScene(onPlateLoaded) {
  const warmImg = new Image();
  const blackoutImg = new Image();
  let warmReady = false;
  let blackoutReady = false;

  const preloadPromise = Promise.all([
    new Promise((resolve) => {
      warmImg.onload = () => {
        warmReady = true;
        if (onPlateLoaded && warmImg.naturalWidth > 0) {
          onPlateLoaded(warmImg.naturalWidth / warmImg.naturalHeight);
        }
        resolve();
      };
      warmImg.onerror = resolve;
      warmImg.src = './assets/refs/room_warm.jpg';
    }),
    new Promise((resolve) => {
      blackoutImg.onload = () => {
        blackoutReady = true;
        resolve();
      };
      blackoutImg.onerror = resolve;
      blackoutImg.src = './assets/refs/room_blackout.jpg';
    })
  ]);

  const featheredShaftCanvas = createFeatheredShaftCanvas();

  const windowFlakes = Array.from({ length: 64 }, (_, i) => ({
    win: i % 2,
    u: Math.random(),
    v: Math.random(),
    r: 1.0 + Math.random() * 1.8,
    vy: 0.14 + Math.random() * 0.22,
    vx: -0.04 - Math.random() * 0.05,
    alpha: 0.35 + Math.random() * 0.5
  }));

  const dustMotes = Array.from({ length: 44 }, (_, i) => ({
    shaft: i % 2,
    t: Math.random(),
    spread: (Math.random() - 0.5) * 0.06,
    r: 0.9 + Math.random() * 1.5,
    phase: Math.random() * Math.PI * 2,
    speed: 0.3 + Math.random() * 0.5
  }));

  const sootPuffs = [];
  const hitFlecks = [];
  const pineNeedles = []; // Falling pine needles & ornament glass shards
  const snowSplats = [];  // Persistent melting snow splats & window frost cracks

  const stolenGifts = [false, false, false, false];
  const giftRecoilTimers = [0, 0, 0, 0]; // Physical recoil wiggle timers per gift
  const brokenBulbs = new Set();
  let treeShakeTimer = 0;

  const stolenDebris = LANDMARKS.gifts.map((g) =>
    Array.from({ length: 7 }, (_, j) => ({
      x: g.x + g.w * (0.15 + Math.random() * 0.7),
      y: g.y + g.h * (0.55 + Math.random() * 0.42),
      len: 3 + Math.random() * 5,
      ang: Math.random() * Math.PI,
      isRibbon: j % 3 === 0
    }))
  );

  let globeThreatPulse = 0;
  let debugOverlay = new URLSearchParams(window.location.search).get('debug') === '1';

  function spawnSootPuff(normX, normY, count = 14, spread = 0.045) {
    if (sootPuffs.length > 70) sootPuffs.splice(0, count);
    for (let i = 0; i < count; i++) {
      sootPuffs.push({
        x: normX + (Math.random() - 0.5) * spread * 0.6,
        y: normY + (Math.random() - 0.5) * spread * 0.6,
        vx: (Math.random() - 0.35) * spread * 1.8,
        vy: -0.015 - Math.random() * 0.045,
        r: 18 + Math.random() * 32,
        life: 0,
        maxLife: 0.9 + Math.random() * 0.85,
        alpha: 0.40 + Math.random() * 0.30
      });
    }
  }

  function spawnScurryDust(normX, normY) {
    // Tiny subtle floorboard dust & soot flakes emitted by scurrying thief feet/sack
    if (hitFlecks.length > 85) hitFlecks.splice(0, 3);
    for (let i = 0; i < 2; i++) {
      hitFlecks.push({
        x: normX + (Math.random() - 0.5) * 0.025,
        y: normY - Math.random() * 0.025,
        vx: (Math.random() - 0.5) * 0.035,
        vy: -0.02 - Math.random() * 0.03,
        size: 1.5 + Math.random() * 2.0,
        life: 0,
        maxLife: 0.38 + Math.random() * 0.32,
        isSnow: false
      });
    }
  }

  function spawnHitFlecks(normX, normY, count = 10) {
    if (hitFlecks.length > 90) hitFlecks.splice(0, count);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.06 + Math.random() * 0.13;
      hitFlecks.push({
        x: normX + (Math.random() - 0.5) * 0.035,
        y: normY + (Math.random() - 0.5) * 0.06,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.04,
        size: 2.0 + Math.random() * 2.8,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.36,
        isSnow: i % 2 === 0
      });
    }
  }

  function addSnowSplat(normX, normY, opts = {}) {
    if (snowSplats.length > 26) snowSplats.shift();
    snowSplats.push({
      x: normX,
      y: normY,
      r: opts.r ?? (0.011 + Math.random() * 0.008),
      life: 0,
      maxLife: opts.maxLife ?? 8.0,
      type: opts.type ?? 'wall', // 'wall' | 'gift' | 'tree' | 'window'
      seed: Math.random() * Math.PI * 2
    });
  }

  // Interactive room hit detection when a snowball lands on the environment
  function registerSurfaceHit(normX, normY) {
    const pan = Math.max(-0.95, Math.min(0.95, (normX - 0.5) * 2.1));

    // 1. Check Wrapped Gift Boxes
    for (let i = 0; i < LANDMARKS.gifts.length; i++) {
      if (stolenGifts[i]) continue;
      const g = LANDMARKS.gifts[i];
      if (normX >= g.x && normX <= g.x + g.w && normY >= g.y && normY <= g.y + g.h) {
        giftRecoilTimers[i] = 0.36; // physical micro-hop/tilt wiggle!
        addSnowSplat(normX, normY, { r: 0.013, maxLife: 10.0, type: 'gift' });
        spawnHitFlecks(normX, normY, 6);
        return { surface: 'gift', pan };
      }
    }

    // 2. Check Christmas Tree triangular silhouette
    const t = LANDMARKS.tree;
    if (normX >= t.x && normX <= t.x + t.w && normY >= t.y && normY <= t.y + t.h) {
      const relY = (normY - t.y) / t.h; // 0 top .. 1 bottom
      const halfWidthAtY = (0.025 + relY * 0.095);
      if (Math.abs(normX - 0.495) <= halfWidthAtY) {
        treeShakeTimer = 0.42;
        addSnowSplat(normX, normY, { r: 0.015, maxLife: 11.0, type: 'tree' });

        // Dim/shatter 1-2 nearest RGB ornaments
        let shattered = 0;
        for (let b = 0; b < TREE_BULBS.length && shattered < 2; b++) {
          if (brokenBulbs.has(b)) continue;
          const bulb = TREE_BULBS[b];
          if (Math.hypot(bulb.x - normX, bulb.y - normY) < 0.085) {
            brokenBulbs.add(b);
            shattered++;
          }
        }

        // Falling pine-needle flecks & ornament shards
        for (let n = 0; n < 12; n++) {
          pineNeedles.push({
            x: normX + (Math.random() - 0.5) * 0.055,
            y: normY + (Math.random() - 0.5) * 0.04,
            vx: (Math.random() - 0.5) * 0.05,
            vy: -0.02 + Math.random() * 0.04,
            rot: Math.random() * Math.PI,
            vRot: (Math.random() - 0.5) * 8,
            life: 0,
            maxLife: 0.8 + Math.random() * 0.65,
            isShard: n < 2
          });
        }
        return { surface: 'tree', pan };
      }
    }

    // 3. Check Twin Windows
    const inWin = (w) => normX >= w.x && normX <= w.x + w.w && normY >= w.y && normY <= w.y + w.h;
    if (inWin(LANDMARKS.leftWindow) || inWin(LANDMARKS.rightWindow)) {
      addSnowSplat(normX, normY, { r: 0.014, maxLife: 8.5, type: 'window' });
      spawnHitFlecks(normX, normY, 7);
      return { surface: 'window', pan };
    }

    // 4. Default Wall / Floor / Door splat
    addSnowSplat(normX, normY, { r: 0.012, maxLife: 8.0, type: 'wall' });
    spawnHitFlecks(normX, normY, 5);
    return { surface: 'wall', pan };
  }

  function spawnChimneyBurst() {
    spawnSootPuff(LANDMARKS.fireplace.x + 0.09, LANDMARKS.fireplace.y + 0.13, 24, 0.07);
  }

  function markGiftStolen(index) {
    if (index >= 0 && index < stolenGifts.length) {
      stolenGifts[index] = true;
    }
  }

  function getRemainingGiftIndices() {
    const out = [];
    for (let i = 0; i < stolenGifts.length; i++) {
      if (!stolenGifts[i]) out.push(i);
    }
    return out;
  }

  function setGlobeThreatPulse(strength) {
    globeThreatPulse = strength;
  }

  function toggleDebug() {
    debugOverlay = !debugOverlay;
    return debugOverlay;
  }

  function update(dt, phaseInfo) {
    const snowSpeed = phaseInfo.isPhase3 ? 2.1 : phaseInfo.isPhase2 ? 1.55 : 1.0;

    if (treeShakeTimer > 0) treeShakeTimer = Math.max(0, treeShakeTimer - dt);
    for (let i = 0; i < giftRecoilTimers.length; i++) {
      if (giftRecoilTimers[i] > 0) giftRecoilTimers[i] = Math.max(0, giftRecoilTimers[i] - dt);
    }

    for (let i = 0; i < windowFlakes.length; i++) {
      const f = windowFlakes[i];
      f.u += f.vx * snowSpeed * dt;
      f.v += f.vy * snowSpeed * dt;
      if (f.v > 1.04) {
        f.v = -0.04;
        f.u = Math.random();
      }
      if (f.u < -0.04) f.u = 1.04;
    }

    for (let i = sootPuffs.length - 1; i >= 0; i--) {
      const p = sootPuffs[i];
      p.life += dt;
      if (p.life >= p.maxLife) sootPuffs.splice(i, 1);
      else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.r += dt * 20;
      }
    }

    for (let i = hitFlecks.length - 1; i >= 0; i--) {
      const f = hitFlecks[i];
      f.life += dt;
      if (f.life >= f.maxLife) hitFlecks.splice(i, 1);
      else {
        f.vy += 0.18 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
      }
    }

    for (let i = pineNeedles.length - 1; i >= 0; i--) {
      const n = pineNeedles[i];
      n.life += dt;
      if (n.life >= n.maxLife) pineNeedles.splice(i, 1);
      else {
        n.vy += 0.22 * dt;
        n.x += n.vx * dt;
        n.y += n.vy * dt;
        n.rot += n.vRot * dt;
      }
    }

    for (let i = snowSplats.length - 1; i >= 0; i--) {
      snowSplats[i].life += dt;
      if (snowSplats[i].life >= snowSplats[i].maxLife) {
        snowSplats.splice(i, 1);
      }
    }
  }

  function drawMaskedWindowSnow(ctx, rect, winNorm, opacityMul) {
    const x = rect.x + winNorm.x * rect.w;
    const y = rect.y + winNorm.y * rect.h;
    const w = winNorm.w * rect.w;
    const h = winNorm.h * rect.h;
    if (x + w < 0 || x > window.innerWidth) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    const winIndex = winNorm === LANDMARKS.leftWindow ? 0 : 1;
    for (let i = 0; i < windowFlakes.length; i++) {
      const f = windowFlakes[i];
      if (f.win !== winIndex) continue;
      const fx = x + f.u * w;
      const fy = y + f.v * h;
      ctx.fillStyle = `rgba(215, 236, 255, ${(f.alpha * opacityMul).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawDiagonalMoonShafts(ctx, rect, elapsed, phaseInfo) {
    const surge = phaseInfo.isPhase3 ? 1.18 + Math.sin(elapsed * 1.8) * 0.14 : 1.0;

    const shafts = [
      {
        originX: LANDMARKS.leftWindow.x + LANDMARKS.leftWindow.w * 0.55,
        originY: LANDMARKS.leftWindow.y + 0.02,
        angle: -0.24,
        w: 0.18,
        len: 0.72
      },
      {
        originX: LANDMARKS.rightWindow.x + LANDMARKS.rightWindow.w * 0.45,
        originY: LANDMARKS.rightWindow.y + 0.02,
        angle: -0.19,
        w: 0.19,
        len: 0.74
      }
    ];

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < shafts.length; i++) {
      const s = shafts[i];
      const ox = rect.x + s.originX * rect.w;
      const oy = rect.y + s.originY * rect.h;
      const bw = s.w * rect.w;
      const bh = s.len * rect.h;

      ctx.save();
      ctx.globalAlpha = Math.min(0.42, 0.24 * surge);
      ctx.translate(ox, oy);
      ctx.rotate(s.angle);
      ctx.drawImage(featheredShaftCanvas, -bw * 0.5, 0, bw, bh);
      ctx.restore();
    }

    for (let i = 0; i < dustMotes.length; i++) {
      const m = dustMotes[i];
      const s = shafts[m.shaft];
      const dx = -Math.sin(s.angle) * (s.len * m.t);
      const dy = Math.cos(s.angle) * (s.len * m.t);
      const nx = s.originX + dx + m.spread + Math.sin(elapsed * m.speed + m.phase) * 0.008;
      const ny = s.originY + dy + Math.cos(elapsed * m.speed * 0.8 + m.phase) * 0.006;
      const mx = rect.x + nx * rect.w;
      const my = rect.y + ny * rect.h;
      if (mx < -10 || mx > window.innerWidth + 10) continue;

      const alpha = (0.14 + 0.14 * Math.sin(elapsed * 1.4 + m.phase)) * surge;
      ctx.fillStyle = `rgba(176, 212, 248, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawPersistentSplats(ctx, rect) {
    if (snowSplats.length === 0) return;
    ctx.save();
    for (let i = 0; i < snowSplats.length; i++) {
      const s = snowSplats[i];
      const sx = rect.x + s.x * rect.w;
      const sy = rect.y + s.y * rect.h;
      const sr = s.r * rect.w;
      if (sx + sr * 2 < 0 || sx - sr * 2 > window.innerWidth) continue;

      // Smooth melt fade over final 40% of lifetime
      const u = s.life / s.maxLife;
      const fade = u < 0.6 ? 1.0 : Math.max(0, 1 - (u - 0.6) / 0.4);

      // Soft irregular snow splat patch
      const baseAlpha = s.type === 'tree' ? 0.36 : s.type === 'gift' ? 0.56 : 0.46;
      const grad = ctx.createRadialGradient(sx, sy, sr * 0.15, sx, sy, sr);
      grad.addColorStop(0.0, `rgba(225, 242, 255, ${(baseAlpha * fade).toFixed(3)})`);
      grad.addColorStop(0.6, `rgba(182, 218, 246, ${(baseAlpha * 0.55 * fade).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(182, 218, 246, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(sx, sy, sr * 1.12, sr * 0.88, s.seed, 0, Math.PI * 2);
      ctx.fill();

      // Window hits also etch crisp delicate frost crack spokes
      if (s.type === 'window') {
        ctx.strokeStyle = `rgba(224, 246, 255, ${(0.52 * fade).toFixed(3)})`;
        ctx.lineWidth = 1.1;
        for (let k = 0; k < 5; k++) {
          const a = s.seed + (k / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + Math.cos(a) * sr * 1.35, sy + Math.sin(a) * sr * 1.35);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  function renderBackground(ctx, rect, elapsed, gameTime, phaseInfo) {
    let useWarm = phaseInfo.isAct1;
    let blackoutFlashDark = false;

    if (phaseInfo.isBlackoutFlicker) {
      const ft = gameTime - 4.0;
      if (ft < 0.06) useWarm = false;
      else if (ft < 0.12) useWarm = true;
      else if (ft < 0.17) {
        useWarm = false;
        blackoutFlashDark = true;
      } else if (ft < 0.21) useWarm = true;
      else useWarm = false;
    }

    const plate = useWarm ? warmImg : blackoutImg;
    const ready = useWarm ? warmReady : blackoutReady;

    if (ready) {
      ctx.drawImage(plate, rect.x, rect.y, rect.w, rect.h);

      // Reactive Christmas Tree damped horizontal jiggle slice when hit!
      if (treeShakeTimer > 0) {
        const t = LANDMARKS.tree;
        const jiggleX = Math.sin(treeShakeTimer * 52) * (treeShakeTimer / 0.42) * 8.5;
        const sx = t.x * plate.naturalWidth;
        const sy = t.y * plate.naturalHeight;
        const sw = t.w * plate.naturalWidth;
        const sh = t.h * plate.naturalHeight;
        ctx.save();
        ctx.drawImage(
          plate,
          sx, sy, sw, sh,
          rect.x + t.x * rect.w + jiggleX,
          rect.y + t.y * rect.h,
          t.w * rect.w,
          t.h * rect.h
        );
        ctx.restore();
      }

      // Reactive Wrapped Gift physical micro-hop & tilt recoil slice when hit!
      for (let i = 0; i < LANDMARKS.gifts.length; i++) {
        const rt = giftRecoilTimers[i];
        if (rt <= 0 || stolenGifts[i]) continue;
        const g = LANDMARKS.gifts[i];
        const u = rt / 0.36;
        const hopY = -Math.sin(u * Math.PI) * 7.5;
        const tilt = Math.sin(rt * 42) * u * 0.085;
        const dx = rect.x + g.x * rect.w;
        const dy = rect.y + g.y * rect.h;
        const dw = g.w * rect.w;
        const dh = g.h * rect.h;

        ctx.save();
        ctx.translate(dx + dw * 0.5, dy + dh * 0.5 + hopY);
        ctx.rotate(tilt);
        ctx.drawImage(
          plate,
          g.x * plate.naturalWidth,
          g.y * plate.naturalHeight,
          g.w * plate.naturalWidth,
          g.h * plate.naturalHeight,
          -dw * 0.5,
          -dh * 0.5,
          dw,
          dh
        );
        ctx.restore();
      }
    } else {
      ctx.fillStyle = '#05080d';
      ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
    }

    if (blackoutFlashDark) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }

    const snowOpacity = useWarm ? 0.45 : phaseInfo.isPhase2 || phaseInfo.isPhase3 ? 0.85 : 0.62;
    drawMaskedWindowSnow(ctx, rect, LANDMARKS.leftWindow, snowOpacity);
    drawMaskedWindowSnow(ctx, rect, LANDMARKS.rightWindow, snowOpacity);

    // Persistent snow splat decals & window frost cracks
    drawPersistentSplats(ctx, rect);

    if (useWarm) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      const lx = rect.x + LANDMARKS.lamp.x * rect.w;
      const ly = rect.y + LANDMARKS.lamp.y * rect.h;
      const lr = LANDMARKS.lamp.r * rect.w;
      const flick = 0.14 + Math.sin(elapsed * 7.5) * 0.025;
      const lGrad = ctx.createRadialGradient(lx, ly, 4, lx, ly, lr);
      lGrad.addColorStop(0, `rgba(255, 196, 115, ${flick.toFixed(3)})`);
      lGrad.addColorStop(1, 'rgba(255, 160, 70, 0)');
      ctx.fillStyle = lGrad;
      ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);

      for (let i = 0; i < TREE_BULBS.length; i++) {
        if (brokenBulbs.has(i)) continue;
        const b = TREE_BULBS[i];
        const bx = rect.x + b.x * rect.w;
        const by = rect.y + b.y * rect.h;
        const tw = 0.12 + 0.16 * (0.5 + 0.5 * Math.sin(elapsed * 3.8 + i * 1.7));
        const br = rect.w * 0.015;
        const bg = ctx.createRadialGradient(bx, by, 1, bx, by, br);
        bg.addColorStop(0, `${b.col}${(tw * 1.4).toFixed(3)})`);
        bg.addColorStop(1, `${b.col}0)`);
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // ACT 2: Soft radial-feathered multiply shadow over stolen gifts
    for (let i = 0; i < stolenGifts.length; i++) {
      if (!stolenGifts[i]) continue;
      const g = LANDMARKS.gifts[i];
      const gx = rect.x + (g.x + g.w * 0.5) * rect.w;
      const gy = rect.y + (g.y + g.h * 0.54) * rect.h;
      const rx = g.w * rect.w * 0.82;
      const ry = g.h * rect.h * 0.78;

      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.translate(gx, gy);
      ctx.scale(1, ry / Math.max(1, rx));
      const mulGrad = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      mulGrad.addColorStop(0.0, 'rgba(14, 18, 26, 0.96)');
      mulGrad.addColorStop(0.48, 'rgba(20, 26, 36, 0.88)');
      mulGrad.addColorStop(0.76, 'rgba(60, 70, 84, 0.45)');
      mulGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = mulGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      const flecks = stolenDebris[i];
      for (let j = 0; j < flecks.length; j++) {
        const f = flecks[j];
        const fx = rect.x + f.x * rect.w;
        const fy = rect.y + f.y * rect.h;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(f.ang);
        ctx.fillStyle = f.isRibbon ? 'rgba(98, 42, 42, 0.48)' : 'rgba(18, 22, 28, 0.55)';
        ctx.fillRect(-f.len * 0.5, -1, f.len, 2);
        ctx.restore();
      }
      ctx.restore();
    }

    // Subtle delicate cold glass rim glint on Snow Globe
    const sgx = rect.x + LANDMARKS.snowGlobe.x * rect.w;
    const sgy = rect.y + LANDMARKS.snowGlobe.y * rect.h;
    const sgr = LANDMARKS.snowGlobe.r * rect.w;
    const baseSparkle = 0.14 + 0.08 * Math.sin(elapsed * 2.1);
    const threatBoost = globeThreatPulse > 0 ? globeThreatPulse * (0.22 + 0.14 * Math.sin(elapsed * 16)) : 0;
    const glintAlpha = Math.min(0.50, baseSparkle + threatBoost);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = `rgba(186, 224, 255, ${glintAlpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, rect.w * 0.0014);
    ctx.beginPath();
    ctx.arc(sgx, sgy, sgr * 0.86, -Math.PI * 0.36, Math.PI * 0.08);
    ctx.stroke();

    const spX = sgx + sgr * 0.45;
    const spY = sgy - sgr * 0.42;
    const spR = sgr * (0.34 + threatBoost * 0.38);
    const spGrad = ctx.createRadialGradient(spX, spY, 0.5, spX, spY, spR);
    spGrad.addColorStop(0, `rgba(220, 242, 255, ${(glintAlpha * 1.05).toFixed(3)})`);
    spGrad.addColorStop(1, 'rgba(143, 184, 230, 0)');
    ctx.fillStyle = spGrad;
    ctx.beginPath();
    ctx.arc(spX, spY, spR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderAtmosphereForeground(ctx, rect, elapsed, phaseInfo) {
    if (!phaseInfo.isAct1) {
      drawDiagonalMoonShafts(ctx, rect, elapsed, phaseInfo);
    }

    if (sootPuffs.length > 0) {
      ctx.save();
      for (let i = 0; i < sootPuffs.length; i++) {
        const p = sootPuffs[i];
        const px = rect.x + p.x * rect.w;
        const py = rect.y + p.y * rect.h;
        if (px + p.r < 0 || px - p.r > window.innerWidth) continue;

        const fade = 1 - p.life / p.maxLife;
        const grad = ctx.createRadialGradient(px, py, p.r * 0.15, px, py, p.r);
        grad.addColorStop(0, `rgba(8, 10, 14, ${(p.alpha * fade).toFixed(3)})`);
        grad.addColorStop(0.6, `rgba(14, 18, 24, ${(p.alpha * 0.45 * fade).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(14, 18, 24, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (hitFlecks.length > 0) {
      ctx.save();
      for (let i = 0; i < hitFlecks.length; i++) {
        const f = hitFlecks[i];
        const fx = rect.x + f.x * rect.w;
        const fy = rect.y + f.y * rect.h;
        const fade = Math.max(0, 1 - f.life / f.maxLife);
        ctx.fillStyle = f.isSnow
          ? `rgba(215, 240, 255, ${(0.84 * fade).toFixed(3)})`
          : `rgba(22, 26, 32, ${(0.76 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, f.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (pineNeedles.length > 0) {
      ctx.save();
      for (let i = 0; i < pineNeedles.length; i++) {
        const n = pineNeedles[i];
        const nx = rect.x + n.x * rect.w;
        const ny = rect.y + n.y * rect.h;
        const fade = Math.max(0, 1 - n.life / n.maxLife);
        ctx.save();
        ctx.translate(nx, ny);
        ctx.rotate(n.rot);
        ctx.fillStyle = n.isShard
          ? `rgba(210, 236, 255, ${(0.88 * fade).toFixed(3)})`
          : `rgba(38, 68, 44, ${(0.88 * fade).toFixed(3)})`;
        ctx.fillRect(-3.5, -1, 7, 2);
        ctx.restore();
      }
      ctx.restore();
    }

    if (debugOverlay) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      ctx.font = '11px monospace';

      const drawBox = (box, label, color) => {
        const x = rect.x + box.x * rect.w;
        const y = rect.y + box.y * rect.h;
        const w = box.w * rect.w;
        const h = box.h * rect.h;
        ctx.strokeStyle = color;
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = color;
        ctx.fillText(label, x + 3, y - 4);
      };

      drawBox(LANDMARKS.fireplace, 'fireplace', '#ff9d5c');
      drawBox(LANDMARKS.leftWindow, 'leftWin', '#7fc8ff');
      drawBox(LANDMARKS.rightWindow, 'rightWin', '#7fc8ff');
      drawBox(LANDMARKS.tree, 'tree', '#4ee87a');
      drawBox(LANDMARKS.door, 'door', '#d9a46c');
      drawBox(LANDMARKS.transom, 'transom', '#9ed4ff');
      LANDMARKS.gifts.forEach((g, idx) => drawBox(g, `gift[${idx}]`, '#7dff9e'));

      const gx = rect.x + LANDMARKS.snowGlobe.x * rect.w;
      const gy = rect.y + LANDMARKS.snowGlobe.y * rect.h;
      const gr = LANDMARKS.snowGlobe.r * rect.w;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillText('snowGlobe', gx - 24, gy - gr - 4);
      ctx.restore();
    }
  }

  function reset() {
    for (let i = 0; i < stolenGifts.length; i++) {
      stolenGifts[i] = false;
      giftRecoilTimers[i] = 0;
    }
    brokenBulbs.clear();
    treeShakeTimer = 0;
    sootPuffs.length = 0;
    hitFlecks.length = 0;
    pineNeedles.length = 0;
    snowSplats.length = 0;
    globeThreatPulse = 0;
  }

  return {
    LANDMARKS,
    preloadPromise,
    spawnSootPuff,
    spawnScurryDust,
    spawnHitFlecks,
    spawnChimneyBurst,
    registerSurfaceHit,
    markGiftStolen,
    getRemainingGiftIndices,
    setGlobeThreatPulse,
    toggleDebug,
    isDebug: () => debugOverlay,
    update,
    renderBackground,
    renderAtmosphereForeground,
    reset
  };
}
