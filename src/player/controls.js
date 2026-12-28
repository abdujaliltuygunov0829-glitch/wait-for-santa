// Dedicated Two-Way Dynamic Desktop + Mobile Controls Module (v2-3d Pass 2)
// - Never disables mouse input on touchscreen laptops (Pointer Lock, LMB shoot, RMB ADS scope, R reload always active)
// - Mobile joystick/HUD shown ONLY when matchMedia('(pointer: coarse) and (hover: none)').matches by default
// - Switches dynamically on PointerEvent.pointerType: touch shows mobile UI; mouse or active Pointer Lock hides it

export function createControls(canvas, callbacks = {}) {
  let isTouchUI =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(pointer: coarse) and (hover: none)').matches;

  let enabled = false;
  let pointerLocked = false;
  let isMouseDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let escGraceUntil = 0;
  let lastTouchEventMs = -9999;

  let scopeActive = false;

  const touchControlsEl = document.getElementById('touch-controls');
  const joyBase = document.getElementById('mobile-joystick');
  const joyThumb = document.getElementById('joystick-thumb');
  const fireBtn = document.getElementById('mobile-fire-btn');
  const scopeBtn = document.getElementById('mobile-scope-btn');
  const reloadBtn = document.getElementById('mobile-reload-btn');

  let joyPointerId = null;
  let joyVecX = 0;
  let joyVecY = 0;
  let joyThumbX = 0;
  let joyThumbY = 0;
  const JOY_MAX_RADIUS = 38;
  const JOY_DEADZONE = 0.14;

  let dragPointerId = null;
  let dragLastX = 0;
  let dragLastY = 0;

  function applyTouchMode(on) {
    isTouchUI = on;
    document.body.classList.toggle('is-touch-device', on);
  }
  applyTouchMode(isTouchUI);

  function requestLock() {
    if (!enabled) return;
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
    const was = pointerLocked;
    pointerLocked = document.pointerLockElement === canvas;
    if (pointerLocked) {
      applyTouchMode(false);
    } else if (was) {
      escGraceUntil = performance.now() + 600;
    }
  });

  // Two-way dynamic switching via PointerEvent.pointerType
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') {
        lastTouchEventMs = performance.now();
        if (!pointerLocked && !isTouchUI) applyTouchMode(true);
      } else if (e.pointerType === 'mouse') {
        if (isTouchUI) applyTouchMode(false);
      }
    },
    { passive: true, capture: true }
  );

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // =========================================================================
  // DESKTOP MOUSE & KEYBOARD (Always active regardless of maxTouchPoints!)
  // =========================================================================
  window.addEventListener('mousemove', (e) => {
    if (!enabled) return;
    if (pointerLocked) {
      if (callbacks.onLookDelta) callbacks.onLookDelta(e.movementX || 0, e.movementY || 0, 1.0);
    } else if (isMouseDragging) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      if (callbacks.onLookDelta) callbacks.onLookDelta(dx, dy, 1.45);
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    if (!enabled) return;
    if (performance.now() - lastTouchEventMs < 450) return;
    if (isTouchUI) applyTouchMode(false);
    if (callbacks.onUserGesture) callbacks.onUserGesture();

    if (e.button === 2) {
      e.preventDefault();
      scopeActive = true;
      if (scopeBtn) scopeBtn.classList.add('active');
      return;
    }
    if (e.button === 0) {
      if (!pointerLocked) {
        isMouseDragging = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        requestLock();
      }
      if (callbacks.onFire) callbacks.onFire();
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) isMouseDragging = false;
    if (e.button === 2) {
      scopeActive = false;
      if (scopeBtn) scopeBtn.classList.remove('active');
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!enabled) return;
    if (e.key === 'Shift') scopeActive = true;
    else if (e.key === 'q' || e.key === 'Q') scopeActive = !scopeActive;
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'Shift') scopeActive = false;
  });

  // =========================================================================
  // MULTI-TOUCH MOBILE CONTROLS (pointerId-tracked Joystick + FIRE / SCOPE / R)
  // =========================================================================
  function updateJoystick(clientX, clientY) {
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
      try { joyBase.setPointerCapture(e.pointerId); } catch (_) {}
      updateJoystick(e.clientX, e.clientY);
      if (callbacks.onUserGesture) callbacks.onUserGesture();
    });

    joyBase.addEventListener('pointermove', (e) => {
      if (!enabled || e.pointerId !== joyPointerId) return;
      e.preventDefault();
      updateJoystick(e.clientX, e.clientY);
    });

    const onEnd = (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      releaseJoystick();
    };
    joyBase.addEventListener('pointerup', onEnd);
    joyBase.addEventListener('pointercancel', onEnd);
  }

  if (fireBtn) {
    fireBtn.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      fireBtn.classList.add('pressed');
      if (callbacks.onUserGesture) callbacks.onUserGesture();
      if (callbacks.onFire) callbacks.onFire();
    });
    const endFire = () => fireBtn.classList.remove('pressed');
    fireBtn.addEventListener('pointerup', endFire);
    fireBtn.addEventListener('pointercancel', endFire);
    fireBtn.addEventListener('pointerleave', endFire);
  }

  if (scopeBtn) {
    scopeBtn.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      scopeActive = !scopeActive;
      scopeBtn.classList.toggle('active', scopeActive);
      if (callbacks.onUserGesture) callbacks.onUserGesture();
    });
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
    const endRel = () => reloadBtn.classList.remove('pressed');
    reloadBtn.addEventListener('pointerup', endRel);
    reloadBtn.addEventListener('pointercancel', endRel);
    reloadBtn.addEventListener('pointerleave', endRel);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled || e.pointerType !== 'touch') return;
    if (e.pointerId === joyPointerId || dragPointerId !== null) return;
    e.preventDefault();
    dragPointerId = e.pointerId;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!enabled || e.pointerId !== dragPointerId) return;
    e.preventDefault();
    const dx = e.clientX - dragLastX;
    const dy = e.clientY - dragLastY;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    if (callbacks.onLookDelta) callbacks.onLookDelta(dx, dy, 1.85);
  });

  const endDrag = (e) => {
    if (e.pointerId === dragPointerId) dragPointerId = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  function setEnabled(val) {
    enabled = val;
    if (touchControlsEl) touchControlsEl.classList.toggle('hidden', !val);
    if (!val) {
      isMouseDragging = false;
      dragPointerId = null;
      scopeActive = false;
      if (scopeBtn) scopeBtn.classList.remove('active');
      releaseJoystick();
      exitLock();
    }
  }

  function updateVisuals(dt) {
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
    return { joyVecX, joyVecY, scopeActive };
  }

  function reset() {
    scopeActive = false;
    isMouseDragging = false;
    dragPointerId = null;
    if (scopeBtn) scopeBtn.classList.remove('active');
    releaseJoystick();
    joyThumbX = joyThumbY = 0;
    if (joyThumb) joyThumb.style.transform = 'translate3d(0, 0, 0)';
  }

  return {
    isTouchUI: () => isTouchUI,
    requestLock,
    exitLock,
    setEnabled,
    updateVisuals,
    reset
  };
}
