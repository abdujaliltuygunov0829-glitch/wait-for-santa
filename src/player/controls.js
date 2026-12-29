// Dedicated Two-Way Dynamic Desktop + Mobile Controls Module
// - Preserves desktop Pointer Lock, LMB shoot, RMB/Shift/Q ADS scope, R reload, and two-way pointerType switching
// - Bulletproof iOS Safari anti-zoom guards: blocks dblclick, contextmenu, gesturestart/change/end,
//   touchmove rubber-banding, and rapid <350ms touchend zoom without blocking single taps on ENTER/PLAY AGAIN
// - True independent pointerId tracking across joystick, aim-drag, FIRE, SCOPE, and RELOAD for simultaneous multi-touch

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

  const appEl = document.getElementById('app') || document.body;
  const touchControlsEl = document.getElementById('touch-controls');
  const joyBase = document.getElementById('mobile-joystick');
  const joyThumb = document.getElementById('joystick-thumb');
  const fireBtn = document.getElementById('mobile-fire-btn');
  const scopeBtn = document.getElementById('mobile-scope-btn');
  const reloadBtn = document.getElementById('mobile-reload-btn');

  // Independent pointerId slots so left-thumb aim + right-thumb rapid FIRE/SCOPE/R never cancel each other
  let joyPointerId = null;
  let dragPointerId = null;
  let firePointerId = null;
  let scopePointerId = null;
  let reloadPointerId = null;

  let joyVecX = 0;
  let joyVecY = 0;
  let joyThumbX = 0;
  let joyThumbY = 0;
  const JOY_MAX_RADIUS = 38;
  const JOY_DEADZONE = 0.14;

  let dragLastX = 0;
  let dragLastY = 0;

  function applyTouchMode(on) {
    isTouchUI = on;
    document.body.classList.toggle('is-touch-device', on);
  }
  applyTouchMode(isTouchUI);

  // =========================================================================
  // iOS SAFARI / WEBKIT ANTI-ZOOM & ANTI-SCROLL GESTURE GUARDS ({ passive: false })
  // =========================================================================
  let lastTouchEndMs = 0;

  const preventDefaultEvent = (e) => {
    if (e.cancelable) e.preventDefault();
  };

  // Block native dblclick zoom & long-press context menu across app shell
  appEl.addEventListener('dblclick', preventDefaultEvent, { passive: false });
  appEl.addEventListener('contextmenu', preventDefaultEvent, { passive: false });

  // Block iOS Safari pinch-zoom gesture events (rapid thumb aim + FIRE taps can trigger accidental pinch!)
  document.addEventListener('gesturestart', preventDefaultEvent, { passive: false });
  document.addEventListener('gesturechange', preventDefaultEvent, { passive: false });
  document.addEventListener('gestureend', preventDefaultEvent, { passive: false });

  // Block Safari scrolling / rubber-banding during active touch aim or HUD button holds
  const preventTouchScroll = (e) => {
    if (enabled && e.cancelable) e.preventDefault();
  };
  canvas.addEventListener('touchstart', preventTouchScroll, { passive: false });
  canvas.addEventListener('touchmove', preventTouchScroll, { passive: false });
  canvas.addEventListener('touchend', preventTouchScroll, { passive: false });

  if (touchControlsEl) {
    touchControlsEl.addEventListener('touchstart', preventTouchScroll, { passive: false });
    touchControlsEl.addEventListener('touchmove', preventTouchScroll, { passive: false });
    touchControlsEl.addEventListener('touchend', preventTouchScroll, { passive: false });
  }

  // Global rapid-tap (< 350ms) touchend guard on app shell so rapid taps NEVER trigger iOS Safari double-tap zoom
  // Single taps on ENTER / PLAY AGAIN / Resume / dismiss buttons pass through untouched!
  appEl.addEventListener(
    'touchend',
    (e) => {
      const now = performance.now();
      const target = e.target;
      const isGameplayControl =
        target === canvas || (touchControlsEl && touchControlsEl.contains(target));

      if (isGameplayControl || now - lastTouchEndMs <= 350) {
        if (e.cancelable) e.preventDefault();
      }
      lastTouchEndMs = now;
    },
    { passive: false }
  );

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
    if (performance.now() - lastTouchEventMs < 600) return;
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
  // MULTI-TOUCH MOBILE CONTROLS (Independent pointerId tracking per control!)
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

    const onJoyEnd = (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      releaseJoystick();
    };
    joyBase.addEventListener('pointerup', onJoyEnd);
    joyBase.addEventListener('pointercancel', onJoyEnd);
    joyBase.addEventListener('lostpointercapture', onJoyEnd);
  }

  if (fireBtn) {
    // Strictly one crisp shot per pointerdown; NEVER toggles ADS/scope, blocks synthetic click & dblclick zoom
    fireBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    fireBtn.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      lastTouchEventMs = performance.now();
      firePointerId = e.pointerId;
      fireBtn.classList.add('pressed');
      try { fireBtn.setPointerCapture(e.pointerId); } catch (_) {}
      if (callbacks.onUserGesture) callbacks.onUserGesture();
      if (callbacks.onFire) callbacks.onFire();
    });
    const endFire = (e) => {
      if (e && e.pointerId !== firePointerId) return;
      firePointerId = null;
      fireBtn.classList.remove('pressed');
    };
    fireBtn.addEventListener('pointerup', endFire);
    fireBtn.addEventListener('pointercancel', endFire);
    fireBtn.addEventListener('lostpointercapture', endFire);
  }

  if (scopeBtn) {
    scopeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    scopeBtn.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      lastTouchEventMs = performance.now();
      scopePointerId = e.pointerId;
      scopeActive = !scopeActive;
      scopeBtn.classList.toggle('active', scopeActive);
      if (callbacks.onUserGesture) callbacks.onUserGesture();
    });
    const endScope = (e) => {
      if (e && e.pointerId !== scopePointerId) return;
      scopePointerId = null;
    };
    scopeBtn.addEventListener('pointerup', endScope);
    scopeBtn.addEventListener('pointercancel', endScope);
  }

  if (reloadBtn) {
    reloadBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    reloadBtn.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      lastTouchEventMs = performance.now();
      reloadPointerId = e.pointerId;
      reloadBtn.classList.add('pressed');
      try { reloadBtn.setPointerCapture(e.pointerId); } catch (_) {}
      if (callbacks.onUserGesture) callbacks.onUserGesture();
      if (callbacks.onReload) callbacks.onReload();
    });
    const endRel = (e) => {
      if (e && e.pointerId !== reloadPointerId) return;
      reloadPointerId = null;
      reloadBtn.classList.remove('pressed');
    };
    reloadBtn.addEventListener('pointerup', endRel);
    reloadBtn.addEventListener('pointercancel', endRel);
    reloadBtn.addEventListener('lostpointercapture', endRel);
  }

  // Direct canvas touch-drag aim (padded 20px off extreme left/right OS back-swipe edges!)
  const EDGE_GUARD_PX = 20;
  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled || e.pointerType !== 'touch') return;
    if (
      e.pointerId === joyPointerId ||
      e.pointerId === firePointerId ||
      e.pointerId === scopePointerId ||
      e.pointerId === reloadPointerId ||
      dragPointerId !== null
    ) {
      return;
    }
    if (e.clientX < EDGE_GUARD_PX || e.clientX > window.innerWidth - EDGE_GUARD_PX) return;
    e.preventDefault();
    dragPointerId = e.pointerId;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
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
  canvas.addEventListener('lostpointercapture', endDrag);

  function setEnabled(val) {
    enabled = val;
    if (touchControlsEl) touchControlsEl.classList.toggle('hidden', !val);
    if (!val) {
      isMouseDragging = false;
      dragPointerId = null;
      firePointerId = null;
      scopePointerId = null;
      reloadPointerId = null;
      scopeActive = false;
      if (scopeBtn) scopeBtn.classList.remove('active');
      if (fireBtn) fireBtn.classList.remove('pressed');
      if (reloadBtn) reloadBtn.classList.remove('pressed');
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
    firePointerId = null;
    scopePointerId = null;
    reloadPointerId = null;
    if (scopeBtn) scopeBtn.classList.remove('active');
    if (fireBtn) fireBtn.classList.remove('pressed');
    if (reloadBtn) reloadBtn.classList.remove('pressed');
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
