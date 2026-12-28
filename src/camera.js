// 2.5D Inertial Camera & Pan Controller (v4)
// Generous horizontal pan range bringing both far-left fireplace/gift AND far-right door
// comfortably toward center screen on desktop & mobile, with >10px drag-vs-tap guard and whip-pan support.

export function createCamera(canvas, vignetteEl, callbacks = {}) {
  const OVERSCALE = 1.24;

  // Normalized pan [-1 .. +1]: -1 = fireplace left, 0 = tree/globe center, +1 = front door right
  let panX = 0;
  let panY = 0;
  let targetPanX = 0;
  let targetPanY = 0;
  let velX = 0;
  let velY = 0;

  let enabled = false;
  let pointerLocked = false;
  let isMouseDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  // Touch state
  let activeTouchId = null;
  let touchLastX = 0;
  let touchLastY = 0;
  let touchStartTime = 0;
  let touchMovedDist = 0;

  // Shake & vignette tension
  let shakePx = 0;
  let missTension = 0;
  let phase3Tension = 0;
  let act1Mode = true;

  // Latest computed plate draw rectangle in CSS pixels
  const plateRect = { x: 0, y: 0, w: 1920, h: 1080 };
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let plateAspect = 16 / 9;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function requestLock() {
    if (!enabled) return;
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try {
        const p = canvas.requestPointerLock();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
  }

  function exitLock() {
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch (_) {}
    }
  }

  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === canvas;
  });

  function fireAtReticle() {
    const aimX = viewW * 0.5;
    const aimY = viewH * 0.5;
    if (callbacks.onFire) {
      callbacks.onFire(aimX, aimY, screenToNorm(aimX, aimY));
    }
  }

  // Mobile corner thumb FIRE button
  const mobileFireBtn = document.getElementById('mobile-fire-btn');
  if (mobileFireBtn) {
    mobileFireBtn.addEventListener(
      'touchstart',
      (e) => {
        if (!enabled) return;
        e.preventDefault();
        e.stopPropagation();
        fireAtReticle();
      },
      { passive: false }
    );
    mobileFireBtn.addEventListener('mousedown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      fireAtReticle();
    });
  }

  // Desktop mouse-look (Pointer Lock primary + drag & smooth cursor-parallax fallback)
  window.addEventListener('mousemove', (e) => {
    if (!enabled) return;

    if (pointerLocked) {
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      targetPanX = clamp(targetPanX + dx * 0.0028, -1, 1);
      targetPanY = clamp(targetPanY + dy * 0.0022, -1, 1);
      velX += dx * 0.012;
      velY += dy * 0.012;
    } else if (isMouseDragging) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      targetPanX = clamp(targetPanX - dx * 0.0036, -1, 1);
      targetPanY = clamp(targetPanY - dy * 0.003, -1, 1);
      velX -= dx * 0.012;
      velY -= dy * 0.012;
    } else {
      const nx = (e.clientX / Math.max(1, viewW)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, viewH)) * 2 - 1;
      const prevTX = targetPanX;
      const prevTY = targetPanY;
      targetPanX = clamp(nx * 1.0, -1, 1);
      targetPanY = clamp(ny * 0.85, -1, 1);
      velX += (targetPanX - prevTX) * 14;
      velY += (targetPanY - prevTY) * 14;
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    if (!enabled || e.button !== 0) return;

    if (!pointerLocked) {
      isMouseDragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      requestLock();
    }

    if (callbacks.onClickDebug) {
      callbacks.onClickDebug(screenToNorm(e.clientX, e.clientY));
    }
    fireAtReticle();
  });

  window.addEventListener('mouseup', () => {
    isMouseDragging = false;
  });

  // Mobile 1-finger drag-to-aim + clean tap-to-shoot (> 10px drag never wastes snowballs)
  canvas.addEventListener(
    'touchstart',
    (e) => {
      if (!enabled) return;
      e.preventDefault();
      if (activeTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        activeTouchId = t.identifier;
        touchLastX = t.clientX;
        touchLastY = t.clientY;
        touchStartTime = performance.now();
        touchMovedDist = 0;
      }
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchmove',
    (e) => {
      if (!enabled || activeTouchId === null) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === activeTouchId) {
          const dx = t.clientX - touchLastX;
          const dy = t.clientY - touchLastY;
          touchLastX = t.clientX;
          touchLastY = t.clientY;
          touchMovedDist += Math.hypot(dx, dy);

          targetPanX = clamp(targetPanX - dx * 0.0056, -1, 1);
          targetPanY = clamp(targetPanY - dy * 0.0042, -1, 1);
          velX -= dx * 0.015;
          velY -= dy * 0.015;
          break;
        }
      }
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchend',
    (e) => {
      if (!enabled || activeTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === activeTouchId) {
          const elapsed = performance.now() - touchStartTime;
          // Strict <= 10px drag guard so panning never accidentally fires
          if (elapsed < 240 && touchMovedDist <= 10) {
            fireAtReticle();
          }
          activeTouchId = null;
          break;
        }
      }
    },
    { passive: true }
  );

  canvas.addEventListener('touchcancel', () => {
    activeTouchId = null;
  });

  function setPlateAspect(aspect) {
    if (aspect > 0) plateAspect = aspect;
  }

  function addShake(px) {
    shakePx = Math.min(34, shakePx + px);
  }

  function addMissTension(amount = 0.14) {
    missTension = Math.min(0.75, missTension + amount);
  }

  function setPhase3Tension(val) {
    phase3Tension = clamp(val, 0, 1);
  }

  function setAct1Mode(isAct1) {
    act1Mode = isAct1;
  }

  function setEnabled(val) {
    enabled = val;
    if (!val) {
      isMouseDragging = false;
      activeTouchId = null;
      exitLock();
    }
  }

  // Smoothly whip-pan right toward the front door during the 0.00s - 0.40s climax opening
  function forceWhipPanToDoor(u) {
    const ease = 1 - Math.pow(1 - clamp(u, 0, 1), 3);
    targetPanX = panX + (1.0 - panX) * ease;
    targetPanY = panY + (-0.08 - panY) * ease;
    panX = targetPanX;
    panY = targetPanY;
  }

  function update(dt, elapsedSec) {
    viewW = window.innerWidth;
    viewH = window.innerHeight;

    const follow = Math.min(1, dt * 12);
    panX += (targetPanX - panX) * follow;
    panY += (targetPanY - panY) * follow;

    velX *= Math.exp(-10 * dt);
    velY *= Math.exp(-10 * dt);

    const breathRate = 1.35 + phase3Tension * 1.4;
    const breathX = Math.cos(elapsedSec * breathRate * 0.5) * 4.0;
    const breathY = Math.sin(elapsedSec * breathRate) * (5.0 + phase3Tension * 3.0);

    shakePx *= Math.exp(-13 * dt);
    const sx = (Math.random() - 0.5) * 2 * shakePx;
    const sy = (Math.random() - 0.5) * 2 * shakePx;

    // Cover-fit plate dimensions * OVERSCALE (~1.24x) for comfortable reach to both fireplace & front door
    const viewAspect = viewW / Math.max(1, viewH);
    let drawW;
    let drawH;
    if (viewAspect > plateAspect) {
      drawW = viewW * OVERSCALE;
      drawH = drawW / plateAspect;
    } else {
      drawH = viewH * OVERSCALE;
      drawW = drawH * plateAspect;
    }

    const maxPanX = Math.max(0, (drawW - viewW) * 0.5);
    const maxPanY = Math.max(0, (drawH - viewH) * 0.5);

    plateRect.w = drawW;
    plateRect.h = drawH;
    plateRect.x = (viewW - drawW) * 0.5 - panX * maxPanX + breathX + sx;
    plateRect.y = (viewH - drawH) * 0.5 - panY * maxPanY + breathY + sy;

    missTension = Math.max(0, missTension - dt * 0.14);
    if (vignetteEl) {
      if (act1Mode) {
        vignetteEl.style.setProperty('--vignette-strength', '0.14');
        vignetteEl.style.setProperty('--vignette-red', '0');
      } else {
        const strength = clamp(0.44 + missTension * 0.40 + phase3Tension * 0.44, 0, 1);
        const red = phase3Tension > 0.15
          ? Math.max(0, Math.sin(elapsedSec * 1.9) - 0.55) * 1.6 * phase3Tension
          : 0;
        vignetteEl.style.setProperty('--vignette-strength', strength.toFixed(3));
        vignetteEl.style.setProperty('--vignette-red', clamp(red, 0, 0.72).toFixed(3));
      }
    }

    return {
      plateRect,
      panX,
      panY,
      swayX: clamp(velX, -18, 18),
      swayY: clamp(velY, -18, 18),
      viewW,
      viewH,
      reticleNorm: screenToNorm(viewW * 0.5, viewH * 0.5)
    };
  }

  function normToScreen(nx, ny) {
    return {
      x: plateRect.x + nx * plateRect.w,
      y: plateRect.y + ny * plateRect.h
    };
  }

  function screenToNorm(sx, sy) {
    return {
      x: (sx - plateRect.x) / Math.max(1, plateRect.w),
      y: (sy - plateRect.y) / Math.max(1, plateRect.h)
    };
  }

  function reset() {
    panX = 0;
    panY = 0;
    targetPanX = 0;
    targetPanY = 0;
    velX = 0;
    velY = 0;
    shakePx = 0;
    missTension = 0;
    phase3Tension = 0;
    act1Mode = true;
  }

  return {
    setPlateAspect,
    requestLock,
    exitLock,
    setEnabled,
    addShake,
    addMissTension,
    setPhase3Tension,
    setAct1Mode,
    forceWhipPanToDoor,
    normToScreen,
    screenToNorm,
    getPlateRect: () => plateRect,
    getPanX: () => panX,
    update,
    reset
  };
}
