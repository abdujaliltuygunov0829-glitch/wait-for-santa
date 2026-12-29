// Detailed 3D Scoped Snow-Sniper Blaster (v2-3d)
// Extended white/icy-blue molded rifle barrel, orange-red muzzle brake, top rail sniper scope
// & flip magnifier, translucent 5-snowball chamber with sliding snowballs, underbarrel pump/bolt,
// tight ~0.10s cyan-white muzzle flash, ADS optical lens interpolation, and 300ms fire input buffering.

import * as THREE from 'three';

export function createSnowSniper(camera) {
  const gunRoot = new THREE.Group();
  gunRoot.name = 'SnowSniperBlaster';

  const hipOffset = new THREE.Vector3(0.24, -0.22, -0.46);
  const adsOffset = new THREE.Vector3(0.0, -0.155, -0.34);
  gunRoot.position.copy(hipOffset);

  const whiteMat = new THREE.MeshStandardMaterial({ color: '#d4dee6', roughness: 0.46, metalness: 0.08 });
  const blueMat = new THREE.MeshStandardMaterial({ color: '#4d7ea6', roughness: 0.42, metalness: 0.12 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: '#d24d2c', roughness: 0.40, metalness: 0.08 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#202832', roughness: 0.45, metalness: 0.55 });
  const lensMat = new THREE.MeshStandardMaterial({
    color: '#6bb8f0',
    emissive: new THREE.Color('#1d4b72'),
    emissiveIntensity: 0.5,
    roughness: 0.12,
    metalness: 0.85
  });
  // Clear glossy chamber tube without expensive full-scene transmission FBO double-render pass!
  const chamberMat = new THREE.MeshPhysicalMaterial({
    color: '#d8eefc',
    roughness: 0.10,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.28,
    depthWrite: false
  });
  const snowballMat = new THREE.MeshStandardMaterial({
    color: '#eef6ff',
    emissive: '#3e6280',
    emissiveIntensity: 0.25,
    roughness: 0.85
  });

  // Main molded receiver & buttstock
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.074, 0.36), whiteMat);
  receiver.position.set(0, -0.02, -0.04);
  gunRoot.add(receiver);

  const rearBlue = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.12, 0.12), blueMat);
  rearBlue.position.set(0, 0.02, 0.11);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.088, 0.14), whiteMat);
  stock.position.set(0, 0.01, 0.22);
  gunRoot.add(rearBlue, stock);

  // Extended snow-sniper molded barrel + icy-blue shroud + red-orange muzzle brake
  const barrelShroud = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.068, 0.28), blueMat);
  barrelShroud.position.set(0, 0.02, -0.34);
  const longBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.44, 10), whiteMat);
  longBarrel.rotation.x = Math.PI / 2;
  longBarrel.position.set(0, 0.035, -0.44);
  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.085, 10), orangeMat);
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.set(0, 0.035, -0.68);
  gunRoot.add(barrelShroud, longBarrel, muzzleBrake);

  // Top rail-mounted Sniper Scope & Flip Magnifier!
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.016, 0.28), darkMetal);
  rail.position.set(0, 0.086, -0.06);
  gunRoot.add(rail);

  const scopeMountF = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.036, 0.02), darkMetal);
  scopeMountF.position.set(0, 0.106, -0.14);
  const scopeMountR = scopeMountF.clone();
  scopeMountR.position.z = 0.01;
  gunRoot.add(scopeMountF, scopeMountR);

  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 12), darkMetal);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.132, -0.08);
  const scopeBellFront = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.07, 12), darkMetal);
  scopeBellFront.rotation.x = Math.PI / 2;
  scopeBellFront.position.set(0, 0.132, -0.22);
  const scopeEyePiece = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.05, 12), darkMetal);
  scopeEyePiece.rotation.x = Math.PI / 2;
  scopeEyePiece.position.set(0, 0.132, 0.065);
  const rearLens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 12), lensMat);
  rearLens.position.set(0, 0.132, 0.091);
  // Flip-to-side magnifier collar accent
  const magRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 6, 12), orangeMat);
  magRing.position.set(0, 0.132, -0.01);
  gunRoot.add(scopeTube, scopeBellFront, scopeEyePiece, rearLens, magRing);

  // Translucent cylindrical chamber holding 5 visible 3D snowballs
  const chamber = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.040, 0.245, 14, 1, true), chamberMat);
  chamber.rotation.x = Math.PI / 2;
  chamber.position.set(0, 0.036, -0.08);
  gunRoot.add(chamber);

  const MAX_AMMO = 5;
  const chamberBalls = [];
  for (let i = 0; i < MAX_AMMO; i++) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.030, 8, 8), snowballMat);
    ball.position.set(0, 0.036, 0.02 - i * 0.048);
    gunRoot.add(ball);
    chamberBalls.push(ball);
  }

  // Animated underbarrel pump + side bolt handle
  const pumpGroup = new THREE.Group();
  const pumpBody = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.052, 0.15), blueMat);
  const boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6), orangeMat);
  boltHandle.rotation.z = Math.PI / 2;
  boltHandle.position.set(0.055, 0.065, 0.12);
  pumpGroup.add(pumpBody, boltHandle);
  const pumpHomeZ = -0.22;
  pumpGroup.position.set(0, -0.05, pumpHomeZ);
  gunRoot.add(pumpGroup);

  // Pistol grip & orange trigger
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.125, 0.06), blueMat);
  grip.position.set(0, -0.105, 0.095);
  grip.rotation.x = 0.24;
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.034, 0.02), orangeMat);
  trigger.position.set(0, -0.064, 0.022);
  gunRoot.add(grip, trigger);

  // Tight ~0.10s cyan-white muzzle flash PointLight (never blinds the whole screen!)
  const muzzleLight = new THREE.PointLight(0xc2f0ff, 0, 4.2, 1.8);
  muzzleLight.position.set(0, 0.035, -0.74);
  gunRoot.add(muzzleLight);

  // Exact world-space barrel nozzle anchor for launching physics snowballs
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.035, -0.72);
  gunRoot.add(muzzleAnchor);

  camera.add(gunRoot);

  const ammoDotsContainer = document.getElementById('ammo-dots');
  const ammoDotEls = ammoDotsContainer ? Array.from(ammoDotsContainer.querySelectorAll('.ammo-dot')) : [];
  const scopeOverlay = document.getElementById('scope-overlay');

  let ammo = MAX_AMMO;
  let reloading = false;
  let reloadTimer = 0;
  const RELOAD_DURATION = 1.2;
  let fireCooldown = 0;
  let bufferedFireUntil = 0;
  let recoilZ = 0;
  let recoilPitch = 0;
  let flashTimer = 0;
  const FLASH_DUR = 0.10;
  let loweredProgress = 0; // lowers gently out of combat pose during Act 3 stand-up

  function syncAmmoVisuals(kickedIdx = -1) {
    // Remaining snowballs slide forward toward barrel!
    for (let i = 0; i < MAX_AMMO; i++) {
      const visible = i < ammo;
      chamberBalls[i].visible = visible;
      if (visible) {
        const slotFromFront = ammo - 1 - i;
        chamberBalls[i].position.z = -0.17 + slotFromFront * 0.048;
      }
    }
    if (ammoDotsContainer) {
      ammoDotEls.forEach((el, idx) => {
        el.classList.toggle('spent', idx >= ammo);
        if (idx === kickedIdx) {
          el.classList.add('kicked');
          setTimeout(() => el.classList.remove('kicked'), 140);
        }
      });
      ammoDotsContainer.classList.toggle('empty', ammo === 0 || reloading);
    }
  }

  function setHudVisible(v) {
    if (ammoDotsContainer) ammoDotsContainer.classList.toggle('hidden', !v);
    if (!v && scopeOverlay) scopeOverlay.style.opacity = '0';
  }

  function canFire() {
    return !reloading && fireCooldown <= 0 && ammo > 0;
  }

  function queueFireBuffer(nowMs) {
    if ((reloading && reloadTimer <= 0.30) || (fireCooldown > 0 && ammo > 0)) {
      bufferedFireUntil = nowMs + 310;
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
    syncAmmoVisuals();
    if (onReloadStart) onReloadStart();
    return true;
  }

  function fire(onAutoReloadStart) {
    if (!canFire()) return false;
    const kickedIdx = ammo - 1;
    ammo -= 1;
    fireCooldown = 0.24;
    recoilZ = 0.095;
    recoilPitch = 0.21;
    flashTimer = FLASH_DUR;
    muzzleLight.intensity = 7.5;
    syncAmmoVisuals(kickedIdx);

    if (ammo === 0) {
      reloading = true;
      reloadTimer = RELOAD_DURATION;
      syncAmmoVisuals();
      if (onAutoReloadStart) onAutoReloadStart();
    }
    return true;
  }

  function getMuzzleWorldPos(out = new THREE.Vector3()) {
    muzzleAnchor.getWorldPosition(out);
    return out;
  }

  function setLoweredProgress(u) {
    loweredProgress = Math.max(0, Math.min(1, u));
  }

  function setVisible(v) {
    gunRoot.visible = v;
  }

  const tmpGunPos = new THREE.Vector3();

  function update(dt, elapsed, sway = { swayX: 0, swayY: 0, scopeBlend: 0 }) {
    if (fireCooldown > 0) fireCooldown -= dt;

    if (flashTimer > 0) {
      flashTimer = Math.max(0, flashTimer - dt);
      const f = flashTimer / FLASH_DUR;
      muzzleLight.intensity = 7.5 * f * f;
    } else {
      muzzleLight.intensity = 0;
    }

    recoilZ *= Math.exp(-15 * dt);
    recoilPitch *= Math.exp(-13 * dt);

    let reloadTilt = 0;
    let reloadDrop = 0;
    let pumpOffset = 0;

    if (reloading) {
      reloadTimer -= dt;
      const p = 1 - Math.max(0, reloadTimer) / RELOAD_DURATION;
      reloadTilt = Math.sin(p * Math.PI) * 0.24;
      reloadDrop = Math.sin(p * Math.PI) * 0.05;
      if (p > 0.22 && p < 0.78) {
        pumpOffset = Math.sin(((p - 0.22) / 0.56) * Math.PI) * 0.085;
      }
      const filled = Math.min(MAX_AMMO, Math.floor(p * (MAX_AMMO + 1)));
      for (let i = 0; i < MAX_AMMO; i++) chamberBalls[i].visible = i < Math.max(ammo, filled);
      if (reloadTimer <= 0) {
        reloading = false;
        ammo = MAX_AMMO;
        syncAmmoVisuals();
      }
    }
    pumpGroup.position.z = pumpHomeZ + pumpOffset;

    // Interpolate between hip-fire and ADS scope eye position (zero per-frame Vector3 allocation)
    const sb = reloading ? 0 : sway.scopeBlend || 0;
    tmpGunPos.lerpVectors(hipOffset, adsOffset, sb);

    // Optical lens overlay fades in crisply when zoomed in (> 0.45)
    if (scopeOverlay) {
      const lensAlpha = Math.max(0, Math.min(1, (sb - 0.42) / 0.45));
      scopeOverlay.style.opacity = lensAlpha.toFixed(3);
      // Hide 3D gun mesh once fully inside the optical lens so barrel never clips reticle
      gunRoot.visible = loweredProgress < 0.99 && lensAlpha < 0.88;
    }

    const bobX = Math.sin(elapsed * 1.6) * 0.0035 * (1 - sb * 0.7);
    const bobY = Math.cos(elapsed * 3.2) * 0.0028 * (1 - sb * 0.7);
    const lowerDrop = loweredProgress * 0.34;

    gunRoot.position.set(
      tmpGunPos.x + bobX - sway.swayX * 0.28,
      tmpGunPos.y + bobY - reloadDrop - lowerDrop + sway.swayY * 0.28,
      tmpGunPos.z + recoilZ
    );
    gunRoot.rotation.set(
      0.03 + recoilPitch * (1 - sb * 0.5) - reloadTilt * 0.4 - loweredProgress * 0.55,
      0.06 * (1 - sb) - sway.swayX * 0.6 + reloadTilt * 0.45,
      -0.02 * (1 - sb) + reloadTilt * 0.75
    );
  }

  function reset() {
    ammo = MAX_AMMO;
    reloading = false;
    reloadTimer = 0;
    fireCooldown = 0;
    bufferedFireUntil = 0;
    recoilZ = 0;
    recoilPitch = 0;
    flashTimer = 0;
    loweredProgress = 0;
    muzzleLight.intensity = 0;
    gunRoot.visible = true;
    if (scopeOverlay) scopeOverlay.style.opacity = '0';
    syncAmmoVisuals();
  }

  return {
    gunRoot,
    canFire,
    queueFireBuffer,
    consumeBufferedFire,
    fire,
    triggerReload,
    getMuzzleWorldPos,
    setLoweredProgress,
    setHudVisible,
    setVisible,
    isReloading: () => reloading,
    update,
    reset
  };
}
