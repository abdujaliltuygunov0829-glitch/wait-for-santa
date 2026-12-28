// 2.5D Inertial Camera & Multi-Touch Dual-Thumb Controller (Phase 1 Hardened)
// - PointerId-tracked bottom-left Virtual Joystick + bottom-right FIRE & R combat cluster
//   so aiming and shooting work simultaneously on touch devices (desktop stays clutter-free).
// - Full-bounds PC look range (±100% of overscan margin) with Pointer Lock + Esc-safe drag fallback.

export function createCamera(canvas, vignetteEl, callbacks = {}) {
  const OVERSCALE = 1.28;

  // Clean touch device detection
  const isTouchDevice =
    (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  if (isTouchDevice) {
    document.body.classList.add('is-touch-device');
  }

  // Normalized pan [-1 .. +1] across 100% of available overscan margin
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
  let escGraceUntil = 0;

  // PointerId-tracked Virtual Joystick state
  const joyBase = document.getElementById('mobile-joystick');
  const joyThumb = document.getElementById('joystick-thumb');
  const fireBtn = document.getElementById('mobile-fire-btn');
  const reloadBtn = document.getElementById('mobile-reload-btn');
  const touchControlsEl = document.getElementById('touch-controls');

  let joyPointerId = null;
  let joyVecX = 0; // -1..+1 after deadzone
  let joyVecY = 0;
  let joyThumbX = 0; // rendered px offset for spring-back
  let joyThumbY = 0;
  const JOY_MAX_RADIUS = 38;
  const JOY_DEADZONE = 0.14;

  // Direct canvas touch drag (secondary touch aiming outside joystick)
  let dragPointerId = null;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragStartTime = 0;
  let dragMovedDist = 0;

  // Shake & vignette tension
  let shakePx = 0;
  let missTension = 0;
  let phase3Tension = 0;
  let act1Mode = true;

  const plateRect = { x: 0, y: 0, w: 1920, h: 1080 };
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let plateAspect = 16 / 9;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function requestLock() {
    if (!enabled || isTouchDevice) return;
    if (performance.now() < escGraceUntil) return;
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
    const wasLocked = pointerLocked;
    pointerLocked = document.pointerLockElement === canvas;
    if (wasLocked && !pointerLocked) {
      // Esc-safe grace period so user can move cursor freely without immediately re-trapping
      escGraceUntil = performance.now() + 600;
    }
  });

  function fireAtReticle() {
    if (callbacks.onUserGesture) callbacks.onUserGesture();
    const aimX = viewW * 0.5;
    const aimY = viewH * 0.5;
    if (callbacks.onFire) {
      callbacks.onFire(aimX, aimY, screenToNorm(aimX, aimY));
    }
  }

  // =========================================================================
  // VIRTUAL JOYSTICK (PointerId-tracked, simultaneous with FIRE / R)
  // =========================================================================
  function updateJoystickFromPoint(clientX, clientY) {
    if (!joyBase) return;
    const rect = joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > JOY_MAX_RADIUS) {
      dx = (dx / dist) * JOY_MAX_RADIUS;
      dy = (dy / dist) * JOY_MAX_RADIUS;
    }
    joyThumbX = dx;
    joyThumbY = dy;

    const normMag = Math.min(1, dist / JOY_MAX_RADIUS);
    if (normMag < JOY_DEADZONE) {
      joyVecX = 0;
      joyVecY = 0;
    } else {
      const scaled = (normMag - JOY_DEADZONE) / (1 - JOY_DEADZONE);
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : 0;
      // Slight quadratic curve for fine center aim + fast edge sweeps
      const curve = scaled * (0.45 + 0.55 * scaled);
      joyVecX = nx * curve;
      joyVecY = ny * curve;
    }
  }

  function releaseJoystick() {
    joyPointerId = null;
    joyVecX = 0;
    joyVecY = 0;
    if (joyBase) joyBase.classList.remove('active');
  }

  if (joyBase) {
    joyBase.addEventListener('pointerdown', (e) => {
      if (!enabled || joyPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      joyPointerId = e.pointerId;
      joyBase.classList.add('active');
      try {
        joyBase.setPointerCapture(e.pointerId);
      } catch (_) {}
      updateJoystickFromPoint(e.clientX, e.clientY);
      if (callbacks.onUserGesture) callbacks.onUserGesture();
    });

    joyBase.addEventListener('pointermove', (e) => {
      if (!enabled || e.pointerId !== joyPointerId) return;
      e.preventDefault();
      updateJoystickFromPoint(e.clientX, e.clientY);
    });

    const onJoyUp = (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      releaseJoystick();
    };
    joyBase.addEventListener('pointerup', onJoyUp);
    joyBase.addEventListener('pointercancel', onJoyUp);
  }

  // =========================================================================
  // BOTTOM-RIGHT COMBAT CLUSTER (Zero-lag pointerdown FIRE + R reload)
  // =========================================================================
  if (fireBtn) {
    fireBtn.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      fireBtn.classList.add('pressed');
      fireAtReticle();
    });
    const clearFire = () => fireBtn.classList.remove('pressed');
    fireBtn.addEventListener('pointerup', clearFire);
    fireBtn.addEventListener('pointercancel', clearFire);
    fireBtn.addEventListener('pointerleave', clearFire);
  }

  if (reloadBtn) {
    reloadBtn.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      reloadBtn.classList.add('pressed');
      if (callbacks.onUserGesture) callbacks.onUserGesture();
      if (callbacks.onReload) callbacks.onReload();
    });
    const clearReload = () => reloadBtn.classList.remove('pressed');
    reloadBtn.addEventListener('pointerup', clearReload);
    reloadBtn.addEventListener('pointercancel', clearReload);
    reloadBtn.addEventListener('pointerleave', clearReload);
  }

  // =========================================================================
  // DESKTOP MOUSE-LOOK (Pointer Lock + Full-Bounds Parallax / Drag Fallback)
  // =========================================================================
  window.addEventListener('mousemove', (e) => {
    if (!enabled || isTouchDevice) return;

    if (pointerLocked) {
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      targetPanX = clamp(targetPanX + dx * 0.0024, -1, 1);
      targetPanY = clamp(targetPanY + dy * 0.0020, -1, 1);
      velX += dx * 0.011;
      velY += dy * 0.011;
    } else if (isMouseDragging) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      targetPanX = clamp(targetPanX - dx * 0.0034, -1, 1);
      targetPanY = clamp(targetPanY - dy * 0.0028, -1, 1);
      velX -= dx * 0.011;
      velY -= dy * 0.011;
    } else {
      // Smooth full-bounds cursor parallax (±100% of available overscan margin)
      const nx = (e.clientX / Math.max(1, viewW)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, viewH)) * 2 - 1;
      const prevTX = targetPanX;
      const prevTY = targetPanY;
      targetPanX = clamp(nx * 1.04, -1, 1);
      targetPanY = clamp(ny * 0.96, -1, 1);
      velX += (targetPanX - prevTX) * 14;
      velY += (targetPanY - prevTY) * 14;
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    if (!enabled || isTouchDevice || e.button !== 0) return;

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

  // Optional direct canvas touch-drag + quick tap fallback outside joystick
  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled || e.pointerType !== 'touch') return;
    if (e.pointerId === joyPointerId || dragPointerId !== null) return;
    e.preventDefault();
    dragPointerId = e.pointerId;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    dragStartTime = performance.now();
    dragMovedDist = 0;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!enabled || e.pointerId !== dragPointerId) return;
    e.preventDefault();
    const dx = e.clientX - dragLastX;
    const dy = e.clientY - dragLastY;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    dragMovedDist += Math.hypot(dx, dy);

    targetPanX = clamp(targetPanX - dx * 0.0052, -1, 1);
    targetPanY = clamp(targetPanY - dy * 0.0040, -1, 1);
    velX -= dx * 0.014;
    velY -= dy * 0.014;
  });

  const endCanvasDrag = (e) => {
    if (e.pointerId !== dragPointerId) return;
    const elapsed = performance.now() - dragStartTime;
    if (enabled && elapsed < 240 && dragMovedDist <= 10) {
      fireAtReticle();
    }
    dragPointerId = null;
  };
  canvas.addEventListener('pointerup', endCanvasDrag);
  canvas.addEventListener('pointercancel', endCanvasDrag);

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
    if (touchControlsEl) {
      touchControlsEl.classList.toggle('hidden', !val);
    }
    if (!val) {
      isMouseDragging = false;
      dragPointerId = null;
      releaseJoystick();
      exitLock();
    }
  }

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

    // Continuous velocity pan from Virtual Joystick
    if (enabled && (joyVecX !== 0 || joyVecY !== 0)) {
      const panSpeedX = 2.15;
      const panSpeedY = 1.65;
      targetPanX = clamp(targetPanX + joyVecX * panSpeedX * dt, -1, 1);
      targetPanY = clamp(targetPanY + joyVecY * panSpeedY * dt, -1, 1);
      velX += joyVecX * 14 * dt;
      velY += joyVecY * 14 * dt;
    }

    // Spring-back joystick thumb visual smoothly to center when released
    if (joyPointerId === null) {
      const spring = Math.exp(-18 * dt);
      joyThumbX *= spring;
      joyThumbY *= spring;
      if (Math.abs(joyThumbX) < 0.2) joyThumbX = 0;
      if (Math.abs(joyThumbY) < 0.2) joyThumbY = 0;
    }
    if (joyThumb) {
      joyThumb.style.transform = `translate3d(${joyThumbX.toFixed(1)}px, ${joyThumbY.toFixed(1)}px, 0)`;
    }

    const follow = Math.min(1, dt * 13);
    panX += (targetPanX - panX) * follow;
    panY += (targetPanY - panY) * follow;

    velX *= Math.exp(-10 * dt);
    velY *= Math.exp(-10 * dt);

    const breathRate = 1.35 + phase3Tension * 1.4;
    const breathX = Math.cos(elapsedSec * breathRate * 0.5) * 3.8;
    const breathY = Math.sin(elapsedSec * breathRate) * (4.8 + phase3Tension * 2.8);

    shakePx *= Math.exp(-13 * dt);
    const sx = (Math.random() - 0.5) * 2 * shakePx;
    const sy = (Math.random() - 0.5) * 2 * shakePx;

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
    releaseJoystick();
    joyThumbX = 0;
    joyThumbY = 0;
    if (joyThumb) joyThumb.style.transform = 'translate3d(0, 0, 0)';
  }

  return {
    isTouchDevice,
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
