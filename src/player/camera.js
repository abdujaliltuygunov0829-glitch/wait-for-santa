// 3D Pillow-Castle Player Camera & Desktop/Mobile Controller (v2-3d)
// - Prone inside pillow castle (y = 0.58m) -> stands up smoothly in Act 3 (y = 1.58m)
// - Fixes touchscreen-laptop bug: shows mobile touch HUD ONLY when (pointer: coarse) and (hover: none),
//   or if a real touchstart fires without desktop mouse lock.
// - Wide horizontal ±110° look (left fireplace -> center tree -> right front door) + smooth ADS FOV (64° -> 28°)

import * as THREE from 'three';

export function createPlayerCamera(canvas, vignetteEl, callbacks = {}) {
  const BASE_FOV = 64;
  const SCOPE_FOV = 28;
  const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.05, 45);
  camera.rotation.order = 'YXZ';

  const pronePos = new THREE.Vector3(0.0, 0.58, 2.35);
  const standPos = new THREE.Vector3(0.0, 1.58, 1.85);
  camera.position.copy(pronePos);

  // Default touch-UI visibility strictly to primary touch-only devices; switches two-way via PointerEvent.pointerType
  let isTouchUI =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(pointer: coarse) and (hover: none)').matches;
  let lastTouchEventMs = -9999;

  function applyTouchMode(on) {
    isTouchUI = on;
    document.body.classList.toggle('is-touch-device', on);
  }
  applyTouchMode(isTouchUI);

  // Wide horizontal ±110° look covering left fireplace -> center tree -> right front door
  const YAW_LIMIT = THREE.MathUtils.degToRad(110);
  const PITCH_MIN = -0.46;
  const PITCH_MAX = 0.72;

  let yaw = 0;
  let pitch = 0.08; // gently pitched up from prone inside pillow fort toward tree/globe
  let targetYaw = yaw;
  let targetPitch = pitch;
  let standUpProgress = 0; // 0 = prone in fort, 1 = standing upright in Act 3

  let enabled = false;
  let pointerLocked = false;
  let isMouseDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let escGraceUntil = 0;

  let scopeActive = false;
  let scopeBlend = 0;
  let shakeAmt = 0;
  let missTension = 0;
  let phase3Tension = 0;
  let act1Mode = true;
  let cinematicOverride = null; // { targetPos: Vector3, speed: number }
  let lookDeltaX = 0;
  let lookDeltaY = 0;

  // Multi-touch controls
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

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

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
      // Active Pointer Lock always hides mobile touch controls
      applyTouchMode(false);
    } else if (was) {
      escGraceUntil = performance.now() + 600;
    }
  });

  // Two-way dynamic input mode via PointerEvent.pointerType (touch shows mobile UI; mouse hides it again!)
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

  // Prevent context menu on right-click so Right-Click scopes cleanly on all devices
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // =========================================================================
  // DESKTOP CONTROLS (Always active regardless of navigator.maxTouchPoints!)
  // =========================================================================
  window.addEventListener('mousemove', (e) => {
    if (!enabled || cinematicOverride) return;
    const sensScale = 1 - scopeBlend * 0.58; // finer precision when zoomed into sniper scope

    if (pointerLocked) {
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      targetYaw = clamp(targetYaw - dx * 0.0022 * sensScale, -YAW_LIMIT, YAW_LIMIT);
      targetPitch = clamp(targetPitch - dy * 0.0019 * sensScale, PITCH_MIN, PITCH_MAX);
      lookDeltaX += dx * 0.0005;
      lookDeltaY += dy * 0.0005;
    } else if (isMouseDragging) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      targetYaw = clamp(targetYaw - dx * 0.0032 * sensScale, -YAW_LIMIT, YAW_LIMIT);
      targetPitch = clamp(targetPitch - dy * 0.0026 * sensScale, PITCH_MIN, PITCH_MAX);
      lookDeltaX += dx * 0.0006;
      lookDeltaY += dy * 0.0006;
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    if (!enabled || cinematicOverride) return;
    // Ignore synthetic compat mousedown fired right after a real touch tap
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

  // Keyboard ADS support (Shift hold or Q toggle)
  window.addEventListener('keydown', (e) => {
    if (!enabled || cinematicOverride) return;
    if (e.key === 'Shift') {
      scopeActive = true;
    } else if (e.key === 'q' || e.key === 'Q') {
      scopeActive = !scopeActive;
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'Shift') scopeActive = false;
  });

  // =========================================================================
  // MULTI-TOUCH MOBILE CONTROLS (pointerId-tracked Joystick + FIRE / SCOPE / R)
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
      if (!enabled || cinematicOverride || joyPointerId !== null) return;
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

    const onJoyEnd = (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      releaseJoystick();
    };
    joyBase.addEventListener('pointerup', onJoyEnd);
    joyBase.addEventListener('pointercancel', onJoyEnd);
  }

  if (fireBtn) {
    fireBtn.addEventListener('pointerdown', (e) => {
      if (!enabled || cinematicOverride) return;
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
      if (!enabled || cinematicOverride) return;
      e.preventDefault();
      e.stopPropagation();
      scopeActive = !scopeActive;
      scopeBtn.classList.toggle('active', scopeActive);
      if (callbacks.onUserGesture) callbacks.onUserGesture();
    });
  }

  if (reloadBtn) {
    reloadBtn.addEventListener('pointerdown', (e) => {
      if (!enabled || cinematicOverride) return;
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

  // Optional direct canvas touch-drag
  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled || cinematicOverride || e.pointerType !== 'touch') return;
    if (e.pointerId === joyPointerId || dragPointerId !== null) return;
    e.preventDefault();
    dragPointerId = e.pointerId;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!enabled || e.pointerId !== dragPointerId) return;
    e.preventDefault();
    const sensScale = 1 - scopeBlend * 0.55;
    const dx = e.clientX - dragLastX;
    const dy = e.clientY - dragLastY;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    targetYaw = clamp(targetYaw - dx * 0.0044 * sensScale, -YAW_LIMIT, YAW_LIMIT);
    targetPitch = clamp(targetPitch - dy * 0.0034 * sensScale, PITCH_MIN, PITCH_MAX);
  });

  const endDrag = (e) => {
    if (e.pointerId === dragPointerId) dragPointerId = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  function setEnabled(val) {
    enabled = val;
    if (touchControlsEl) {
      touchControlsEl.classList.toggle('hidden', !val);
    }
    if (!val) {
      isMouseDragging = false;
      dragPointerId = null;
      scopeActive = false;
      if (scopeBtn) scopeBtn.classList.remove('active');
      releaseJoystick();
      exitLock();
    }
  }

  function addShake(amount) {
    shakeAmt = Math.min(0.24, shakeAmt + amount);
  }

  function addMissTension(amount = 0.14) {
    missTension = Math.min(0.75, missTension + amount);
  }

  function setPhase3Tension(val) {
    phase3Tension = clamp(val, 0, 1);
  }

  function setAct1Mode(v) {
    act1Mode = v;
  }

  function setStandUpProgress(u) {
    standUpProgress = clamp(u, 0, 1);
  }

  function setCinematicLookAt(targetPos, speed = 4.5) {
    cinematicOverride = targetPos ? { targetPos: targetPos.clone(), speed } : null;
  }

  const tmpMat = new THREE.Matrix4();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  function update(dt, elapsed) {
    // Smooth stand-up interpolation out of the pillow castle (0.58m -> 1.58m)
    const easeStand = standUpProgress * standUpProgress * (3 - 2 * standUpProgress);
    const basePosX = THREE.MathUtils.lerp(pronePos.x, standPos.x, easeStand);
    const basePosY = THREE.MathUtils.lerp(pronePos.y, standPos.y, easeStand);
    const basePosZ = THREE.MathUtils.lerp(pronePos.z, standPos.z, easeStand);

    // Smooth optical scope FOV interpolation (64° -> 28°)
    const targetScope = enabled && !cinematicOverride && scopeActive ? 1 : 0;
    scopeBlend += (targetScope - scopeBlend) * Math.min(1, dt * 13);
    const newFov = THREE.MathUtils.lerp(BASE_FOV, SCOPE_FOV, scopeBlend);
    if (Math.abs(camera.fov - newFov) > 0.02) {
      camera.fov = newFov;
      camera.updateProjectionMatrix();
    }

    // Joystick velocity look
    if (enabled && !cinematicOverride && (joyVecX !== 0 || joyVecY !== 0)) {
      const sensScale = 1 - scopeBlend * 0.58;
      targetYaw = clamp(targetYaw - joyVecX * 2.2 * sensScale * dt, -YAW_LIMIT, YAW_LIMIT);
      targetPitch = clamp(targetPitch - joyVecY * 1.45 * sensScale * dt, PITCH_MIN, PITCH_MAX);
      lookDeltaX += joyVecX * 0.015 * dt;
      lookDeltaY += joyVecY * 0.015 * dt;
    }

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

    if (cinematicOverride) {
      tmpMat.lookAt(camera.position, cinematicOverride.targetPos, camera.up);
      tmpEuler.setFromRotationMatrix(tmpMat, 'YXZ');
      let diffYaw = tmpEuler.y - yaw;
      while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
      while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
      const alpha = Math.min(1, dt * cinematicOverride.speed);
      yaw += diffYaw * alpha;
      pitch += (tmpEuler.x - pitch) * alpha;
      targetYaw = yaw;
      targetPitch = pitch;
    } else {
      const smooth = Math.min(1, dt * 22);
      yaw += (targetYaw - yaw) * smooth;
      pitch += (targetPitch - pitch) * smooth;
    }

    // Delicate breathing sway (slightly calmer & steadier inside scope optics)
    const breathRate = 1.4 + phase3Tension * 1.4;
    const scopeSwayScale = 1 - scopeBlend * 0.45;
    const breathY = Math.sin(elapsed * breathRate) * (0.010 + phase3Tension * 0.006) * scopeSwayScale;
    const breathPitch = Math.sin(elapsed * breathRate * 0.6) * 0.0045 * scopeSwayScale;
    const breathYaw = Math.cos(elapsed * breathRate * 0.45) * 0.0038 * scopeBlend;

    shakeAmt *= Math.exp(-10 * dt);
    const sx = (Math.random() - 0.5) * shakeAmt;
    const sy = (Math.random() - 0.5) * shakeAmt;

    camera.position.set(basePosX + sx * 0.28, basePosY + breathY + sy * 0.28, basePosZ);
    camera.rotation.set(pitch + breathPitch + sy * 0.42, yaw + breathYaw + sx * 0.42, sx * 0.2, 'YXZ');

    missTension = Math.max(0, missTension - dt * 0.14);
    if (vignetteEl) {
      if (act1Mode) {
        vignetteEl.style.setProperty('--vignette-strength', '0.18');
        vignetteEl.style.setProperty('--vignette-red', '0');
      } else {
        const s = clamp(0.40 + missTension * 0.42 + phase3Tension * 0.42, 0, 1);
        const red = phase3Tension > 0.15 ? Math.max(0, Math.sin(elapsed * 2.0) - 0.5) * 1.4 * phase3Tension : 0;
        vignetteEl.style.setProperty('--vignette-strength', s.toFixed(3));
        vignetteEl.style.setProperty('--vignette-red', clamp(red, 0, 0.7).toFixed(3));
      }
    }

    const swayX = lookDeltaX;
    const swayY = lookDeltaY;
    lookDeltaX *= Math.exp(-12 * dt);
    lookDeltaY *= Math.exp(-12 * dt);

    return { swayX, swayY, scopeBlend };
  }

  function reset() {
    yaw = 0;
    pitch = 0.08;
    targetYaw = yaw;
    targetPitch = pitch;
    standUpProgress = 0;
    scopeActive = false;
    scopeBlend = 0;
    shakeAmt = 0;
    missTension = 0;
    phase3Tension = 0;
    act1Mode = true;
    cinematicOverride = null;
    camera.fov = BASE_FOV;
    camera.updateProjectionMatrix();
    camera.position.copy(pronePos);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    if (scopeBtn) scopeBtn.classList.remove('active');
    releaseJoystick();
  }

  function handleResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }

  return {
    camera,
    isTouchMode: () => isTouchUI,
    requestLock,
    exitLock,
    setEnabled,
    addShake,
    addMissTension,
    setPhase3Tension,
    setAct1Mode,
    setStandUpProgress,
    setCinematicLookAt,
    getScopeBlend: () => scopeBlend,
    handleResize,
    update,
    reset
  };
}
