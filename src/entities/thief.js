// The Chimney Thief — Enlarged Articulated 3D Predator Rig + Moonlight Rim + Live Decapitation (v2-3d Pass 2)
// IP-safe original creature: enlarged ~1.15x, curved hunched spine, elongated clawed arms,
// pale-blue moonlight rim light so his silhouette, burlap sack & mottled olive-green skin stay readable.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

function createMottledOliveTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#53643f';
  g.fillRect(0, 0, 256, 256);
  const tones = ['#39462a', '#68794d', '#283020', '#5b6844'];
  for (let i = 0; i < 380; i++) {
    g.fillStyle = tones[i % tones.length];
    g.globalAlpha = 0.24;
    g.beginPath();
    g.arc(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 18, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.fillStyle = '#14180f';
  g.beginPath();
  g.ellipse(92, 110, 20, 13, 0.1, 0, Math.PI * 2);
  g.ellipse(164, 110, 20, 13, -0.1, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function loadThiefModel() {
  try {
    const res = await fetch('./models/thief.glb', { method: 'HEAD' });
    if (!res.ok) return null;
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('./models/thief.glb');
    return gltf.scene;
  } catch (_) {
    return null;
  }
}

export function createChimneyThief(scene, propsRefs, physics, particles, callbacks = {}) {
  const root = new THREE.Group();
  root.name = 'ChimneyThief3D';
  root.scale.setScalar(1.15); // Enlarged ~1.15x for crisp visibility from pulled-back pillow fort
  root.visible = false;
  scene.add(root);

  const shadowCoatMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#13171b'),
    roughness: 0.9,
    metalness: 0.05
  });
  const oliveTex = createMottledOliveTexture();
  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4a583b'), // Creepy muted olive readable in moonlight -> brightens in Act 3 doorway!
    map: oliveTex,
    roughness: 0.78
  });
  const sackMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4c3e2c'),
    roughness: 0.94
  });
  const furMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c3238'),
    roughness: 0.95
  });

  // Subtle pale-blue moonlight rim light attached to Thief so his silhouette, sack & olive skin are ALWAYS readable
  const moonRimLight = new THREE.PointLight(0x8bc2f5, 1.45, 2.8, 1.6);
  moonRimLight.position.set(0, 1.38, -0.32);
  root.add(moonRimLight);

  // Curved hunched spine
  const spineGroup = new THREE.Group();
  spineGroup.position.set(0, 0.56, 0);
  root.add(spineGroup);

  const lowerTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 6, 10), shadowCoatMat);
  lowerTorso.position.set(0, 0.12, 0.02);
  lowerTorso.rotation.x = 0.44;
  lowerTorso.castShadow = true;
  spineGroup.add(lowerTorso);

  const upperTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.20, 0.38, 6, 10), shadowCoatMat);
  upperTorso.position.set(0, 0.39, 0.17);
  upperTorso.rotation.x = 0.68;
  upperTorso.castShadow = true;
  spineGroup.add(upperTorso);

  // Heavy bulging burlap coal sack slung across back
  const coalSack = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35, 1), sackMat);
  coalSack.scale.set(0.96, 1.15, 0.90);
  coalSack.position.set(-0.15, 0.48, -0.24);
  coalSack.rotation.set(0.25, 0.15, 0.2);
  coalSack.castShadow = true;
  spineGroup.add(coalSack);

  // SEPARATE headPivot + headGroup (physically severed into cannon-es rolling rigid body at 5.4s!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.65, 0.36);
  spineGroup.add(headPivot);

  function buildHeadAssembly() {
    const hg = new THREE.Group();
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), skinMat);
    cranium.scale.set(0.92, 1.08, 0.98);
    hg.add(cranium);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.13, 5), skinMat);
      ear.position.set(s * 0.16, 0.04, -0.02);
      ear.rotation.z = -s * 1.15;
      hg.add(ear);
    }

    const hatCuff = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.042, 6, 12), furMat);
    hatCuff.rotation.x = Math.PI / 2 + 0.18;
    hatCuff.position.set(0, 0.11, 0.01);
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.44, 8), shadowCoatMat);
    hatCone.position.set(0.05, 0.29, -0.06);
    hatCone.rotation.set(-0.42, 0, -0.45);
    hg.add(hatCuff, hatCone);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0.16, 0.39, -0.14);
    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.32, 6), shadowCoatMat);
    tailCone.position.set(0.08, -0.15, -0.02);
    tailCone.rotation.z = -2.45;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.054, 7, 7), furMat);
    pom.position.set(0.14, -0.29, -0.04);
    tailPivot.add(tailCone, pom);
    hg.add(tailPivot);

    return { hg, tailPivot };
  }

  const headRig = buildHeadAssembly();
  const headGroup = headRig.hg;
  const hatTailPivot = headRig.tailPivot;
  headPivot.add(headGroup);

  // Elongated articulated clawed arms
  const buildArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.25, 0.45, 0.19);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.36, 5, 8), shadowCoatMat);
    upper.position.set(side * 0.05, -0.18, 0.09);
    upper.rotation.set(0.45, 0, -side * 0.2);
    const elbow = new THREE.Group();
    elbow.position.set(side * 0.09, -0.36, 0.20);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.35, 5, 8), skinMat);
    fore.position.set(0, -0.16, 0.09);
    fore.rotation.x = 0.35;
    elbow.add(fore);
    for (let c = -1; c <= 1; c++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.14, 5), skinMat);
      claw.position.set(c * 0.027, -0.35, 0.16);
      claw.rotation.x = Math.PI + 0.35;
      elbow.add(claw);
    }
    shoulder.add(upper, elbow);
    return { shoulder, elbow };
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);
  spineGroup.add(armL.shoulder, armR.shoulder);

  // Bent scurry legs
  const buildLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.16, 0.56, -0.02);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 5, 8), shadowCoatMat);
    thigh.position.set(0, -0.12, 0.08);
    thigh.rotation.x = -0.58;
    const knee = new THREE.Group();
    knee.position.set(0, -0.24, 0.16);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.30, 5, 8), skinMat);
    shin.position.set(0, -0.15, -0.04);
    shin.rotation.x = 0.24;
    knee.add(shin);
    hip.add(thigh, knee);
    return { hip, knee };
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);
  root.add(legL.hip, legR.hip);

  // Generous 1.5x invisible raycast hitbox
  const hitboxMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 1.75, 1.45),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitboxMesh.position.set(0, 0.88, 0.08);
  hitboxMesh.userData.isThiefHitbox = true;
  root.add(hitboxMesh);

  loadThiefModel().then((glb) => {
    if (glb) root.add(glb);
  });

  // =========================================================================
  // AI & ACT 3 DECAPITATION STATE
  // =========================================================================
  let state = 'dormant';
  let timer = 0;
  let attackType = 'gift';
  let targetGiftIdx = -1;
  let waypoint = null;
  const spawnPos = new THREE.Vector3();
  const targetPos = new THREE.Vector3();
  const recoilDir = new THREE.Vector3();
  let moveSpeed = 1.6;
  let stridePhase = 0;
  let lastSpawnIdx = -1;
  let lastCreakMs = -9999;
  let collapseProgress = 0;
  let headless = false;

  const SPAWN_SPOTS = [
    new THREE.Vector3(-3.35, 0, -1.10),
    new THREE.Vector3(-2.45, 0, -2.55),
    new THREE.Vector3(2.45, 0, -2.55),
    new THREE.Vector3(3.45, 0, -1.05)
  ];

  function getStereoPan(worldX) {
    return Math.max(-0.95, Math.min(0.95, worldX / 3.8));
  }

  function setOliveReveal(amount) {
    // Smoothly brightens olive skin & burlap sack under Act 3 doorway light
    const c = new THREE.Color('#4a583b').lerp(new THREE.Color('#c2d6a4'), amount);
    skinMat.color.copy(c);
    shadowCoatMat.color.copy(new THREE.Color('#13171b').lerp(new THREE.Color('#2d3330'), amount));
    sackMat.color.copy(new THREE.Color('#4c3e2c').lerp(new THREE.Color('#8c785c'), amount));
    moonRimLight.intensity = amount > 0.5 ? 2.2 : 1.45;
  }

  function scheduleNextAttack(gameTime, extraGrace = 0) {
    state = 'cooldown';
    if (gameTime < 40) timer = 5.5 + Math.random() * 2.0 + extraGrace;
    else if (gameTime < 70) timer = 3.2 + Math.random() * 1.6 + extraGrace;
    else timer = 2.4 + Math.random() * 1.2 + extraGrace;
  }

  function startTelegraph(gameTime) {
    const remaining = propsRefs.getRemainingGifts();
    const isPhase2 = gameTime >= 40 && gameTime < 70;
    const isPhase3 = gameTime >= 70;

    const choices = [];
    for (let i = 0; i < SPAWN_SPOTS.length; i++) if (i !== lastSpawnIdx) choices.push(i);
    lastSpawnIdx = choices[Math.floor(Math.random() * choices.length)];
    spawnPos.copy(SPAWN_SPOTS[lastSpawnIdx]);

    const goGlobe = remaining.length === 0 || (isPhase3 && Math.random() < 0.68);
    if (goGlobe) {
      attackType = 'globe';
      targetGiftIdx = -1;
      targetPos.set(0, 0, -1.25);
      waypoint = null;
      moveSpeed = 1.85;
    } else {
      attackType = 'gift';
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      targetGiftIdx = pick.index;
      targetPos.set(pick.group.position.x, 0, pick.group.position.z + 0.35);
      if (isPhase2) {
        waypoint = new THREE.Vector3(spawnPos.x < 0 ? 0.95 : -0.95, 0, -0.55);
        moveSpeed = 2.05;
      } else {
        waypoint = null;
        moveSpeed = 1.55;
      }
    }

    state = 'telegraph';
    timer = 1.35;
    if (particles) particles.spawnSootBurst(spawnPos.clone().add(new THREE.Vector3(0, 0.4, 0)), 10);

    // Directional floor_creak with 4.5s cooldown so it never spams
    const nowMs = performance.now();
    if (nowMs - lastCreakMs >= 4500 && callbacks.onTelegraph) {
      lastCreakMs = nowMs;
      callbacks.onTelegraph(getStereoPan(spawnPos.x));
    }
  }

  function beginStalk() {
    state = 'stalking';
    root.position.copy(spawnPos);
    root.visible = true;
    spineGroup.rotation.set(0, 0, 0);
  }

  function onShotHit(shotDir, hitPoint) {
    if (state !== 'stalking' && state !== 'grabbing_globe') return false;
    state = 'recoiling';
    timer = 0.42;
    recoilDir.set(shotDir.x, 0, shotDir.z).normalize();
    propsRefs.setGlobeThreatPulse(0);

    const sackWorld = new THREE.Vector3();
    coalSack.getWorldPosition(sackWorld);
    physics.spawnSpilledCoal(sackWorld, 3 + Math.floor(Math.random() * 3));
    if (particles) particles.spawnFrostBurst(hitPoint, true);

    if (callbacks.onHit) callbacks.onHit(getStereoPan(root.position.x), hitPoint);
    return true;
  }

  // Act 3 Beat 2 (2.2s - 4.2s): Thief scurries into bright doorway light on center rug trying to grab Snow Globe!
  function startAct3Showcase() {
    state = 'act3_rush';
    headless = false;
    collapseProgress = 0;
    headGroup.visible = true;
    root.visible = true;
    root.position.set(-0.55, 0, -1.60);
    spineGroup.position.set(0, 0.56, 0);
    spineGroup.rotation.set(0, 0, 0);
    legL.hip.rotation.set(0, 0, 0);
    legR.hip.rotation.set(0, 0, 0);
    setOliveReveal(1.0);
  }

  // Act 3 Beat 3 (at ~5.42s): Physically sever head into live cannon-es rolling rigid body!
  function triggerDecapitation() {
    if (headless) return;
    headless = true;
    state = 'collapsed';
    collapseProgress = 0;

    const headWorld = new THREE.Vector3();
    headGroup.getWorldPosition(headWorld);
    headGroup.visible = false;

    const detached = buildHeadAssembly().hg;
    detached.scale.setScalar(1.15);
    detached.quaternion.copy(root.quaternion);
    // Launch spinning, bouncing, and rolling dramatically across the floorboards toward the standing player!
    const launchVel = new THREE.Vector3(-2.35, 2.55, 3.35);
    physics.spawnSeveredHead(detached, headWorld, launchVel);

    const sackWorld = new THREE.Vector3();
    coalSack.getWorldPosition(sackWorld);
    physics.spawnSpilledCoal(sackWorld, 8);
  }

  function getShowcaseFocusPos() {
    return root.position.clone().add(new THREE.Vector3(0, 1.02, 0));
  }

  function update(dt, gameTime, isPlayingAct2) {
    hatTailPivot.rotation.z = Math.sin(gameTime * 7.5) * 0.16;

    if (state === 'act3_rush') {
      // Scurry into the bright doorway light near center-right rug (x = 1.25, z = -1.05), reaching greedily
      const dest = new THREE.Vector3(1.25, 0, -1.05);
      const to = new THREE.Vector3().subVectors(dest, root.position);
      to.y = 0;
      if (to.length() > 0.12) {
        to.normalize();
        root.position.addScaledVector(to, 1.35 * dt);
        root.lookAt(dest.x, 0, dest.z);
        stridePhase += dt * 11;
        root.position.y = Math.abs(Math.sin(stridePhase)) * 0.09;
        legL.hip.rotation.x = Math.sin(stridePhase) * 0.6;
        legR.hip.rotation.x = -Math.sin(stridePhase) * 0.6;
        armL.shoulder.rotation.x = -Math.sin(stridePhase) * 0.5;
        armR.shoulder.rotation.x = Math.sin(stridePhase) * 0.5;
      } else {
        // Reaching anxiously toward the Snow Globe / recoiling as Santa strides up!
        root.lookAt(2.8, 0, -1.05);
        root.position.y = 0;
        armL.shoulder.rotation.x = -1.25 + Math.sin(gameTime * 16) * 0.14;
        armR.shoulder.rotation.x = -1.25 - Math.sin(gameTime * 16) * 0.14;
      }
      return;
    }

    if (state === 'collapsed') {
      collapseProgress = Math.min(1, collapseProgress + dt * 3.6);
      const ease = 1 - Math.pow(1 - collapseProgress, 3);
      root.position.y = 0.08 * (1 - ease);
      spineGroup.rotation.z = ease * 1.48;
      spineGroup.position.y = 0.56 - ease * 0.38;
      legL.hip.rotation.z = ease * 1.3;
      legR.hip.rotation.z = ease * 1.1;
      return;
    }

    if (!isPlayingAct2) {
      root.visible = false;
      propsRefs.setGlobeThreatPulse(0);
      return;
    }

    if (state === 'dormant') {
      if (gameTime >= 8.4) {
        state = 'cooldown';
        timer = 1.2;
      }
      return;
    }

    if (state === 'cooldown') {
      timer -= dt;
      if (timer <= 0) startTelegraph(gameTime);
      return;
    }

    if (state === 'telegraph') {
      timer -= dt;
      if (timer <= 0) beginStalk();
      return;
    }

    if (state === 'stalking') {
      const dest = waypoint || targetPos;
      const to = new THREE.Vector3().subVectors(dest, root.position);
      to.y = 0;
      const dist = to.length();

      if (dist > 0.18) {
        to.normalize();
        root.position.addScaledVector(to, moveSpeed * dt);
        root.lookAt(dest.x, 0, dest.z);
        stridePhase += dt * (moveSpeed * 6.5);
        root.position.y = Math.abs(Math.sin(stridePhase)) * 0.10;
        spineGroup.rotation.z = Math.sin(stridePhase * 0.5) * 0.08;
        legL.hip.rotation.x = Math.sin(stridePhase) * 0.65;
        legR.hip.rotation.x = -Math.sin(stridePhase) * 0.65;
        armL.shoulder.rotation.x = -Math.sin(stridePhase) * 0.55;
        armR.shoulder.rotation.x = Math.sin(stridePhase) * 0.55;
      } else if (waypoint) {
        waypoint = null;
        moveSpeed = 2.15;
      } else {
        if (attackType === 'gift' && targetGiftIdx >= 0) {
          propsRefs.stealGift(targetGiftIdx);
          propsRefs.joltGlobe(0.16);
          if (callbacks.onGiftStolen) callbacks.onGiftStolen(getStereoPan(root.position.x));
          root.visible = false;
          scheduleNextAttack(gameTime, 1.4);
        } else {
          state = 'grabbing_globe';
          timer = 2.4;
          propsRefs.setGlobeThreatPulse(1.0);
        }
      }
      return;
    }

    if (state === 'grabbing_globe') {
      timer -= dt;
      root.lookAt(0, 0, -1.62);
      armL.shoulder.rotation.x = -1.6 + Math.sin(gameTime * 22) * 0.08;
      armR.shoulder.rotation.x = -1.6 - Math.sin(gameTime * 22) * 0.08;
      spineGroup.rotation.z = Math.sin(gameTime * 28) * 0.05;
      if (timer <= 0) {
        state = 'dormant';
        root.visible = false;
        propsRefs.setGlobeThreatPulse(0);
        if (callbacks.onGlobeStolen) callbacks.onGlobeStolen();
      }
      return;
    }

    if (state === 'recoiling') {
      timer -= dt;
      const u = 1 - Math.max(0, timer) / 0.42;
      root.position.addScaledVector(recoilDir, 4.6 * (1 - u * 0.5) * dt);
      spineGroup.rotation.x = -0.65 * Math.sin(u * Math.PI);
      spineGroup.rotation.z = 0.55 * u;
      if (timer <= 0) {
        root.visible = false;
        spineGroup.rotation.set(0, 0, 0);
        scheduleNextAttack(gameTime, 0.8);
      }
    }
  }

  function reset() {
    state = 'dormant';
    timer = 0;
    waypoint = null;
    lastSpawnIdx = -1;
    lastCreakMs = -9999;
    headless = false;
    collapseProgress = 0;
    headGroup.visible = true;
    spineGroup.position.set(0, 0.56, 0);
    spineGroup.rotation.set(0, 0, 0);
    legL.hip.rotation.set(0, 0, 0);
    legR.hip.rotation.set(0, 0, 0);
    root.visible = false;
    setOliveReveal(0);
    propsRefs.setGlobeThreatPulse(0);
  }

  return {
    root,
    hitboxMesh,
    onShotHit,
    startAct3Showcase,
    triggerDecapitation,
    getShowcaseFocusPos,
    isShootable: () => state === 'stalking' || state === 'grabbing_globe',
    update,
    reset
  };
}
