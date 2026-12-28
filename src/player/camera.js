// 3D Pillow-Castle Player Camera (v2-3d Pass 2)
// Pulled back ~1.45m inside the authentic cushion fort (z = 3.80m, y = 0.58m) for wide room sightlines,
// supports smooth stand-up (y: 0.58 -> 1.58m), cinematic FOV dolly (62° -> 48° -> 30°), and ADS zoom (64° -> 28°).

import * as THREE from 'three';
import { createControls } from './controls.js';

export function createPlayerCamera(canvas, vignetteEl, callbacks = {}) {
  const BASE_FOV = 64;
  const SCOPE_FOV = 28;
  const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.05, 50);
  camera.rotation.order = 'YXZ';

  // Pulled back ~1.45m into the rebuilt Pillow Castle for wide sightlines (fireplace -> tree -> door)
  const pronePos = new THREE.Vector3(0.0, 0.58, 3.80);
  const standPos = new THREE.Vector3(0.0, 1.58, 3.05);
  camera.position.copy(pronePos);

  const YAW_LIMIT = THREE.MathUtils.degToRad(110);
  const PITCH_MIN = -0.45;
  const PITCH_MAX = 0.72;

  let yaw = 0;
  let pitch = 0.06;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let standUpProgress = 0;
  let dollyForward = 0; // smooth Act 3/4 dolly-in distance toward Santa's grin

  let scopeBlend = 0;
  let cinematicFov = null; // when non-null, overrides FOV smoothly during 15s climax
  let shakeAmt = 0;
  let missTension = 0;
  let phase3Tension = 0;
  let act1Mode = true;
  let cinematicOverride = null;
  let lookDeltaX = 0;
  let lookDeltaY = 0;

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  const controls = createControls(canvas, {
    onFire: callbacks.onFire,
    onReload: callbacks.onReload,
    onUserGesture: callbacks.onUserGesture,
    onLookDelta: (dx, dy, scale) => {
      if (cinematicOverride) return;
      const sensScale = (1 - scopeBlend * 0.58) * scale;
      targetYaw = clamp(targetYaw - dx * 0.0022 * sensScale, -YAW_LIMIT, YAW_LIMIT);
      targetPitch = clamp(targetPitch - dy * 0.0019 * sensScale, PITCH_MIN, PITCH_MAX);
      lookDeltaX += dx * 0.0005;
      lookDeltaY += dy * 0.0005;
    }
  });

  function setEnabled(val) {
    controls.setEnabled(val);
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

  function setDollyForward(meters) {
    dollyForward = clamp(meters, 0, 1.8);
  }

  function setCinematicFov(fov) {
    cinematicFov = fov;
  }

  function setCinematicLookAt(targetPos, speed = 4.5) {
    cinematicOverride = targetPos ? { targetPos: targetPos.clone(), speed } : null;
  }

  const tmpMat = new THREE.Matrix4();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  function update(dt, elapsed) {
    const ctrlState = controls.updateVisuals(dt);

    // Smooth stand-up out of the pillow fort + optional cinematic dolly forward
    const easeStand = standUpProgress * standUpProgress * (3 - 2 * standUpProgress);
    const basePosX = THREE.MathUtils.lerp(pronePos.x, standPos.x, easeStand);
    const basePosY = THREE.MathUtils.lerp(pronePos.y, standPos.y, easeStand);
    const basePosZ = THREE.MathUtils.lerp(pronePos.z, standPos.z, easeStand) - dollyForward;

    // FOV interpolation: ADS sniper scope during gameplay OR smooth dolly zoom during 15s climax
    const targetScope = !cinematicOverride && ctrlState.scopeActive ? 1 : 0;
    scopeBlend += (targetScope - scopeBlend) * Math.min(1, dt * 13);
    const desiredFov = cinematicFov !== null
      ? cinematicFov
      : THREE.MathUtils.lerp(BASE_FOV, SCOPE_FOV, scopeBlend);
    if (Math.abs(camera.fov - desiredFov) > 0.02) {
      camera.fov += (desiredFov - camera.fov) * Math.min(1, dt * (cinematicFov !== null ? 4.5 : 18));
      camera.updateProjectionMatrix();
    }

    if (!cinematicOverride && (ctrlState.joyVecX !== 0 || ctrlState.joyVecY !== 0)) {
      const sensScale = 1 - scopeBlend * 0.58;
      targetYaw = clamp(targetYaw - ctrlState.joyVecX * 2.2 * sensScale * dt, -YAW_LIMIT, YAW_LIMIT);
      targetPitch = clamp(targetPitch - ctrlState.joyVecY * 1.45 * sensScale * dt, PITCH_MIN, PITCH_MAX);
      lookDeltaX += ctrlState.joyVecX * 0.015 * dt;
      lookDeltaY += ctrlState.joyVecY * 0.015 * dt;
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
    pitch = 0.06;
    targetYaw = yaw;
    targetPitch = pitch;
    standUpProgress = 0;
    dollyForward = 0;
    scopeBlend = 0;
    cinematicFov = null;
    shakeAmt = 0;
    missTension = 0;
    phase3Tension = 0;
    act1Mode = true;
    cinematicOverride = null;
    camera.fov = BASE_FOV;
    camera.updateProjectionMatrix();
    camera.position.copy(pronePos);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    controls.reset();
  }

  function handleResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }

  return {
    camera,
    isTouchMode: controls.isTouchUI,
    requestLock: controls.requestLock,
    exitLock: controls.exitLock,
    setEnabled,
    addShake,
    addMissTension,
    setPhase3Tension,
    setAct1Mode,
    setStandUpProgress,
    setDollyForward,
    setCinematicFov,
    setCinematicLookAt,
    getScopeBlend: () => scopeBlend,
    handleResize,
    update,
    reset
  };
}
