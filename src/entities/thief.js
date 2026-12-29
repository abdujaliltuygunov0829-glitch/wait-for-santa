// Real 3D Rigged Mixamo Chimney Thief + True In-Engine Geometry-Split Decapitation
// Strictly ZERO 2D sprite cutouts and ZERO primitive body shapes!
// - Uses thief.fbx + thief_stalk.fbx, thief_hit.fbx, thief_death.fbx via shared modelLoader
// - Splits the real SkinnedMesh triangles at load time into thiefBodyMesh + thiefHeadAttached
// - On Santa's axe impact, bakes the exact posed world-space head+hood vertices into a static mesh
//   driven by a live cannon-es rolling rigid body while thiefBodyMesh plays thief_death.fbx!

import * as THREE from 'three';
import {
  loadStageA,
  normalizeMixamoRig,
  resolveStandardBones,
  sanitizeClipForRig
} from './modelLoader.js';

function createGroundContactShadow() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const mat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c),
    transparent: true,
    opacity: 0.75,
    depthWrite: false
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(0, 0.01, 0);
  return { plane, mat };
}

function splitThiefHeadAndBody(rigRoot, skinnedMesh, bones, rigHeight) {
  const geo = skinnedMesh.geometry;
  const posAttr = geo.attributes.position;
  const skinIdxAttr = geo.attributes.skinIndex;
  const skinWAttr = geo.attributes.skinWeight;
  const idxAttr = geo.index;
  const skeleton = skinnedMesh.skeleton;

  rigRoot.updateMatrixWorld(true);
  const skelBones = skeleton.bones;

  const headBoneSet = new Set();
  let neckBoneIdx = -1;
  let headBoneIdx = -1;

  skelBones.forEach((b, i) => {
    const clean = b.name.replace(/^.*\|/, '').replace(/^mixamorig[\d]*:?/i, '');
    if (/^Head$/i.test(clean)) {
      headBoneSet.add(i);
      headBoneIdx = i;
    } else if (/^HeadTop_End$/i.test(clean)) {
      headBoneSet.add(i);
    } else if (/^Neck$/i.test(clean)) {
      neckBoneIdx = i;
    }
  });

  const invRig = new THREE.Matrix4().copy(rigRoot.matrixWorld).invert();
  const meshToRig = new THREE.Matrix4().multiplyMatrices(invRig, skinnedMesh.matrixWorld);

  const neckPos = new THREE.Vector3(0, rigHeight * 0.78, 0);
  const headPos = new THREE.Vector3(0, rigHeight * 0.82, 0);
  if (bones.Neck) {
    bones.Neck.getWorldPosition(neckPos).applyMatrix4(invRig);
  }
  if (bones.Head) {
    bones.Head.getWorldPosition(headPos).applyMatrix4(invRig);
  }

  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
  const vTmp = new THREE.Vector3();

  function classify(strictMode) {
    const headIndices = [];
    const bodyIndices = [];
    const yMargin = strictMode ? 0.015 * rigHeight : -0.04 * rigHeight;
    const horizMax = strictMode ? 0.22 * rigHeight : 0.28 * rigHeight;

    for (let t = 0; t < triCount; t++) {
      const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

      let hw = 0;
      let nw = 0;
      let cx = 0;
      let cy = 0;
      let cz = 0;

      for (const vi of [i0, i1, i2]) {
        vTmp.fromBufferAttribute(posAttr, vi).applyMatrix4(meshToRig);
        cx += vTmp.x / 3;
        cy += vTmp.y / 3;
        cz += vTmp.z / 3;

        for (let k = 0; k < 4; k++) {
          const bi = skinIdxAttr.getComponent(vi, k);
          const bw = skinWAttr.getComponent(vi, k);
          if (headBoneSet.has(bi)) hw += bw;
          if (bi === neckBoneIdx) nw += bw;
        }
      }
      hw /= 3;
      nw /= 3;

      const horiz = Math.hypot(cx - headPos.x, cz - headPos.z);
      const isHead =
        hw >= 0.35 ||
        (hw + nw >= 0.48 && cy >= neckPos.y - 0.02 * rigHeight) ||
        (cy >= neckPos.y + yMargin && horiz <= horizMax);

      if (isHead) {
        headIndices.push(i0, i1, i2);
      } else {
        bodyIndices.push(i0, i1, i2);
      }
    }
    return { headIndices, bodyIndices };
  }

  let split = classify(true);
  if (split.headIndices.length / 3 <= 300) {
    split = classify(false);
  }

  const headTris = split.headIndices.length / 3;
  const bodyTris = split.bodyIndices.length / 3;
  console.info(
    `[wait-for-santa] Thief mesh decapitation split: headTris=${headTris}, bodyTris=${bodyTris}, headBoneIdx=${headBoneIdx}, neckBoneIdx=${neckBoneIdx}`
  );

  // Use DoubleSide material so split neck/hood seam never renders hollow from inside
  const baseMat = Array.isArray(skinnedMesh.material) ? skinnedMesh.material[0] : skinnedMesh.material;
  const sharedMat = baseMat.clone();
  sharedMat.side = THREE.DoubleSide;

  // Build two indexed BufferGeometries sharing the original vertex attribute buffers
  function makeSubGeometry(indices) {
    const subGeo = new THREE.BufferGeometry();
    for (const [key, attr] of Object.entries(geo.attributes)) {
      subGeo.setAttribute(key, attr);
    }
    subGeo.setIndex(indices);
    subGeo.computeBoundingSphere();
    return subGeo;
  }

  const bodyGeo = makeSubGeometry(split.bodyIndices);
  const headGeo = makeSubGeometry(split.headIndices);

  const thiefBodyMesh = new THREE.SkinnedMesh(bodyGeo, sharedMat);
  thiefBodyMesh.name = 'ThiefBodySkinned';
  thiefBodyMesh.position.copy(skinnedMesh.position);
  thiefBodyMesh.quaternion.copy(skinnedMesh.quaternion);
  thiefBodyMesh.scale.copy(skinnedMesh.scale);
  thiefBodyMesh.frustumCulled = false;
  thiefBodyMesh.castShadow = true;
  thiefBodyMesh.receiveShadow = true;
  thiefBodyMesh.bind(skeleton, skinnedMesh.bindMatrix.clone());

  const thiefHeadAttached = new THREE.SkinnedMesh(headGeo, sharedMat);
  thiefHeadAttached.name = 'ThiefHeadSkinned';
  thiefHeadAttached.position.copy(skinnedMesh.position);
  thiefHeadAttached.quaternion.copy(skinnedMesh.quaternion);
  thiefHeadAttached.scale.copy(skinnedMesh.scale);
  thiefHeadAttached.frustumCulled = false;
  thiefHeadAttached.castShadow = true;
  thiefHeadAttached.receiveShadow = true;
  thiefHeadAttached.bind(skeleton, skinnedMesh.bindMatrix.clone());

  // Replace original mesh with seamless split pair sharing exact same parent & skeleton
  const parent = skinnedMesh.parent;
  skinnedMesh.visible = false;
  parent.add(thiefBodyMesh);
  parent.add(thiefHeadAttached);

  // Dark charred crimson/black neck-stump cap parented to Neck bone (hidden until decapitation)
  const stumpMat = new THREE.MeshStandardMaterial({
    color: '#2a090c',
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide
  });
  const neckScale = new THREE.Vector3(1, 1, 1);
  if (bones.Neck) bones.Neck.getWorldScale(neckScale);
  const invNeckScale = 1 / Math.max(0.001, neckScale.y);
  const neckStumpCap = new THREE.Mesh(
    new THREE.CircleGeometry(0.068 * invNeckScale, 12),
    stumpMat
  );
  neckStumpCap.rotation.x = -Math.PI / 2;
  neckStumpCap.position.set(0, 0.015 * invNeckScale, 0);
  neckStumpCap.visible = false;
  if (bones.Neck) {
    bones.Neck.add(neckStumpCap);
  }

  return {
    thiefBodyMesh,
    thiefHeadAttached,
    headIndices: split.headIndices,
    headTris,
    bodyTris,
    sharedMat,
    stumpMat,
    neckStumpCap
  };
}

// Bakes the EXACT current posed world-space vertices of thiefHeadAttached into a static BufferGeometry
// recentered cleanly around its bounding center, plus a dark sealed bottom neck cap!
function bakePosedSeveredHead(thiefHeadAttached, headIndices, sharedMat, stumpMat) {
  thiefHeadAttached.updateMatrixWorld(true);
  thiefHeadAttached.skeleton.update();

  const geo = thiefHeadAttached.geometry;
  const posAttr = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  const idxCount = headIndices.length;

  const worldPositions = new Float32Array(idxCount * 3);
  const uvs = uvAttr ? new Float32Array(idxCount * 2) : null;

  const vTmp = new THREE.Vector3();
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);

  for (let i = 0; i < idxCount; i++) {
    const vi = headIndices[i];
    vTmp.fromBufferAttribute(posAttr, vi);
    thiefHeadAttached.applyBoneTransform(vi, vTmp);
    vTmp.applyMatrix4(thiefHeadAttached.matrixWorld);

    worldPositions[i * 3] = vTmp.x;
    worldPositions[i * 3 + 1] = vTmp.y;
    worldPositions[i * 3 + 2] = vTmp.z;

    min.min(vTmp);
    max.max(vTmp);

    if (uvs && uvAttr) {
      uvs[i * 2] = uvAttr.getX(vi);
      uvs[i * 2 + 1] = uvAttr.getY(vi);
    }
  }

  const center = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
  const size = new THREE.Vector3().subVectors(max, min);

  // Recenter vertices around (0, 0, 0) so physics Sphere collider matches visual mass center
  for (let i = 0; i < idxCount; i++) {
    worldPositions[i * 3] -= center.x;
    worldPositions[i * 3 + 1] -= center.y;
    worldPositions[i * 3 + 2] -= center.z;
  }

  const bakedGeo = new THREE.BufferGeometry();
  bakedGeo.setAttribute('position', new THREE.BufferAttribute(worldPositions, 3));
  if (uvs) bakedGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  bakedGeo.computeVertexNormals();
  bakedGeo.computeBoundingSphere();

  const headMesh = new THREE.Mesh(bakedGeo, sharedMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;

  // Dark flat cap sealing the bottom neck opening on the severed head
  const capRadius = Math.max(0.055, Math.min(0.09, Math.min(size.x, size.z) * 0.24));
  const neckCap = new THREE.Mesh(new THREE.CircleGeometry(capRadius, 12), stumpMat);
  neckCap.rotation.x = Math.PI / 2;
  neckCap.position.set(0, min.y - center.y + 0.025, 0);

  const headGroup = new THREE.Group();
  headGroup.name = 'SeveredThiefHead3D';
  headGroup.add(headMesh, neckCap);

  // Effective collision sphere radius matching real sculpted head+hood
  const colliderRadius = Math.max(0.13, Math.min(0.19, (size.x + size.y + size.z) / 6.2));
  return { headGroup, center, colliderRadius };
}

export function createChimneyThief(scene, propsRefs, physics, particles, callbacks = {}) {
  const root = new THREE.Group();
  root.name = 'ChimneyThief3DRig';
  root.visible = false;
  scene.add(root);

  // Subtle cool pale-blue rim PointLight tracking slightly behind/above the Thief during active stalks
  const rimLight = new THREE.PointLight(0x8fb8e6, 1.75, 3.2, 1.5);
  rimLight.position.set(0, 1.48, -0.45);
  root.add(rimLight);

  // Soft grounded contact shadow beneath boots
  const { plane: shadowPlane, mat: shadowMat } = createGroundContactShadow();
  root.add(shadowPlane);

  // Generous raycast hitbox wrapping the animated Thief rig cleanly
  const hitboxMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 1.72, 1.05),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitboxMesh.position.set(0, 0.86, 0);
  hitboxMesh.userData.isThiefHitbox = true;
  root.add(hitboxMesh);

  let rigRoot = null;
  let bones = {};
  let mixer = null;
  let actions = {};
  let activeAction = null;
  let splitData = null;
  let rigReady = false;

  // Live reference to the severed rolling head rigid body for Act 3 camera tracking
  let severedHeadEntry = null;
  let mistBurstTimer = 0;
  const mistOrigin = new THREE.Vector3();

  // Stage A preload: thief.fbx + 3 animation clips
  const preloadPromise = loadStageA().then(({ thiefFbx, clips }) => {
    const norm = normalizeMixamoRig(thiefFbx, 1.62, {
      label: 'ChimneyThief',
      roughness: 0.86,
      metalness: 0.04
    });
    rigRoot = norm.rigRoot;
    root.add(rigRoot);

    bones = resolveStandardBones(rigRoot, 'ChimneyThief');

    // Find primary SkinnedMesh and split head+hood vs body cleanly at load time!
    const skinned = norm.meshes.find((m) => m.isSkinnedMesh) || null;
    if (skinned) {
      splitData = splitThiefHeadAndBody(rigRoot, skinned, bones, norm.finalHeight);
    }

    // Bind sanitized animation clips
    mixer = new THREE.AnimationMixer(rigRoot);
    const stalkClip = sanitizeClipForRig(clips.stalk, rigRoot, 'thief_stalk', { lockRootXZ: true });
    const hitClip = sanitizeClipForRig(clips.hit, rigRoot, 'thief_hit', { lockRootXZ: true });
    const deathClip = sanitizeClipForRig(clips.death, rigRoot, 'thief_death', { lockRootXZ: true });

    if (stalkClip) {
      actions.stalk = mixer.clipAction(stalkClip);
      actions.stalk.setLoop(THREE.LoopRepeat, Infinity);
      actions.stalk.timeScale = 1.28;
    }
    if (hitClip) {
      actions.hit = mixer.clipAction(hitClip);
      actions.hit.setLoop(THREE.LoopOnce, 1);
      actions.hit.clampWhenFinished = true;
      actions.hit.timeScale = 1.55;
    }
    if (deathClip) {
      actions.death = mixer.clipAction(deathClip);
      actions.death.setLoop(THREE.LoopOnce, 1);
      actions.death.clampWhenFinished = true;
      actions.death.timeScale = 1.05;
    }

    rigReady = true;
    playAction('stalk', 0);
  });

  function playAction(name, fadeSec = 0.20, forceRestart = false) {
    const next = actions[name];
    if (!next) return;
    if (activeAction === next && !forceRestart) return;

    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();

    if (activeAction && activeAction !== next && fadeSec > 0) {
      activeAction.crossFadeTo(next, fadeSec, false);
    } else if (activeAction && activeAction !== next) {
      activeAction.stop();
    }
    activeAction = next;
  }

  // =========================================================================
  // AI & ACT 3 SHOWCASE / DECAPITATION STATE
  // =========================================================================
  let state = 'dormant';
  let timer = 0;
  let attackType = 'gift';
  let targetGiftIdx = -1;
  let waypoint = null;
  const spawnPos = new THREE.Vector3();
  const targetPos = new THREE.Vector3();
  const recoilDir = new THREE.Vector3();
  let moveSpeed = 1.55;
  let lastSpawnIdx = -1;
  let lastCreakMs = -9999;
  let decapitated = false;
  let currentYaw = 0;

  // Varied stalk spawn points: fireplace, left window, right window, doorway shadow
  const SPAWN_SPOTS = [
    new THREE.Vector3(-3.30, 0, -1.10), // Fireplace shadow
    new THREE.Vector3(-2.35, 0, -2.55), // Left frosted window
    new THREE.Vector3(2.35, 0, -2.55),  // Right frosted window
    new THREE.Vector3(3.40, 0, -1.05)   // Right doorway shadow
  ];

  function getStereoPan(worldX) {
    return Math.max(-0.95, Math.min(0.95, worldX / 3.8));
  }

  function faceTowards(dx, dz, dt, turnRate = 10) {
    if (dx * dx + dz * dz < 1e-6) return;
    const desired = Math.atan2(dx, dz);
    let diff = desired - currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    currentYaw += diff * Math.min(1, dt * turnRate);
    root.rotation.y = currentYaw;
  }

  function scheduleNextAttack(gameTime, extraGrace = 0) {
    state = 'cooldown';
    if (gameTime < 40) timer = 5.4 + Math.random() * 2.0 + extraGrace;
    else if (gameTime < 70) timer = 3.1 + Math.random() * 1.5 + extraGrace;
    else timer = 2.3 + Math.random() * 1.2 + extraGrace;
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
      moveSpeed = 1.75;
    } else {
      attackType = 'gift';
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      targetGiftIdx = pick.index;
      targetPos.set(pick.group.position.x, 0, pick.group.position.z + 0.35);
      if (isPhase2) {
        waypoint = new THREE.Vector3(spawnPos.x < 0 ? 0.95 : -0.95, 0, -0.55);
        moveSpeed = 1.95;
      } else {
        waypoint = null;
        moveSpeed = 1.50;
      }
    }

    state = 'telegraph';
    timer = 1.35;
    if (particles) particles.spawnSootBurst(spawnPos.clone().add(new THREE.Vector3(0, 0.45, 0)), 10);

    const nowMs = performance.now();
    if (nowMs - lastCreakMs >= 4500 && callbacks.onTelegraph) {
      lastCreakMs = nowMs;
      callbacks.onTelegraph(getStereoPan(spawnPos.x));
    }
  }

  function beginStalk() {
    state = 'stalking';
    root.position.copy(spawnPos);
    const firstDest = waypoint || targetPos;
    currentYaw = Math.atan2(firstDest.x - spawnPos.x, firstDest.z - spawnPos.z);
    root.rotation.y = currentYaw;
    root.visible = true;
    rimLight.intensity = 1.75;
    if (actions.stalk) actions.stalk.timeScale = attackType === 'globe' ? 1.48 : 1.25;
    playAction('stalk', 0.12, true);
  }

  function onShotHit(shotDir, hitPoint) {
    if (state !== 'stalking' && state !== 'grabbing_globe') return false;
    state = 'recoiling';
    timer = 0.72;
    recoilDir.set(shotDir.x, 0, shotDir.z).normalize();
    propsRefs.setGlobeThreatPulse(0);

    // Crossfade sharply into real rigged Zombie Reaction Hit clip!
    playAction('hit', 0.08, true);

    // Spill 3-5 physical cannon-es coal lumps tumbling from his hip/back onto the floorboards!
    const spillOrigin = new THREE.Vector3(root.position.x, 0.85, root.position.z);
    if (bones.Hips) {
      bones.Hips.getWorldPosition(spillOrigin);
    }
    physics.spawnSpilledCoal(spillOrigin, 3 + Math.floor(Math.random() * 3));
    if (particles) particles.spawnFrostBurst(hitPoint, true);

    if (callbacks.onHit) callbacks.onHit(getStereoPan(root.position.x), hitPoint);
    return true;
  }

  // Act 3 Beat 2 (2.2s - 4.2s): Thief stumbles into bright doorway light on center rug!
  function startAct3Showcase() {
    state = 'act3_rush';
    decapitated = false;
    severedHeadEntry = null;
    mistBurstTimer = 0;

    if (splitData) {
      splitData.thiefHeadAttached.visible = true;
      splitData.neckStumpCap.visible = false;
    }

    root.visible = true;
    root.position.set(-0.35, 0, -1.55);
    currentYaw = Math.atan2(1.05 - -0.35, -1.05 - -1.55);
    root.rotation.y = currentYaw;
    rimLight.intensity = 2.4;
    shadowMat.opacity = 0.75;
    if (actions.stalk) actions.stalk.timeScale = 1.15;
    playAction('stalk', 0.10, true);
  }

  // Act 3 Beat 3 (Axe Impact): True Geometry-Split Decapitation!
  function triggerDecapitation() {
    if (decapitated) return;
    decapitated = true;
    state = 'collapsed';

    let neckWorld = root.position.clone().add(new THREE.Vector3(0, 1.24, 0));
    if (bones.Neck) {
      bones.Neck.getWorldPosition(neckWorld);
    }

    // 1. Hide attached sculpted head+hood, show dark charred neck stump cap on body
    if (splitData) {
      const { headGroup, center, colliderRadius } = bakePosedSeveredHead(
        splitData.thiefHeadAttached,
        splitData.headIndices,
        splitData.sharedMat,
        splitData.stumpMat
      );

      splitData.thiefHeadAttached.visible = false;
      splitData.neckStumpCap.visible = true;

      // 2. Launch real baked 3D hooded goblin head in live cannon-es physics across the floorboards!
      const launchVel = new THREE.Vector3(-1.85, 2.35, 3.25);
      severedHeadEntry = physics.spawnSeveredHead(headGroup, center, launchVel, colliderRadius);
    }

    // 3. Tight ~0.4s crimson-black mist & ash burst from neck seam + spilled coal
    mistOrigin.copy(neckWorld);
    mistBurstTimer = 0.42;
    if (particles && particles.spawnDecapitationMist) {
      particles.spawnDecapitationMist(neckWorld, 18);
    } else if (particles) {
      particles.spawnSootBurst(neckWorld, 18);
    }
    physics.spawnSpilledCoal(root.position.clone().add(new THREE.Vector3(0, 0.78, 0)), 6);

    // 4. Headless rigged body plays Falling Forward Death cleanly onto center rug!
    rimLight.intensity = 1.1;
    playAction('death', 0.08, true);
  }

  function getShowcaseFocusPos() {
    if (bones.Head) {
      const hp = new THREE.Vector3();
      bones.Head.getWorldPosition(hp);
      return hp.setY(Math.max(0.95, hp.y - 0.12));
    }
    return root.position.clone().add(new THREE.Vector3(0, 1.15, 0));
  }

  function getSeveredHeadPos() {
    if (severedHeadEntry && severedHeadEntry.mesh) {
      return severedHeadEntry.mesh.position.clone();
    }
    return root.position.clone().add(new THREE.Vector3(-0.6, 0.22, 0.75));
  }

  function getWorldPos() {
    return root.position.clone();
  }

  function getDiagnostics() {
    return {
      ready: rigReady,
      headTris: splitData ? splitData.headTris : 0,
      bodyTris: splitData ? splitData.bodyTris : 0,
      neckBone: bones.Neck ? bones.Neck.name : 'none',
      headBone: bones.Head ? bones.Head.name : 'none'
    };
  }

  function update(dt, gameTime, isPlayingAct2, cameraPos) {
    if (mixer && root.visible) {
      mixer.update(dt);
    }

    // Keep subtle rim light positioned slightly behind/above the Thief relative to player camera
    if (root.visible && cameraPos) {
      const dx = root.position.x - cameraPos.x;
      const dz = root.position.z - cameraPos.z;
      const len = Math.hypot(dx, dz) || 1;
      // Convert world back-offset into root local space
      const worldOffset = new THREE.Vector3((dx / len) * 0.55, 1.48, (dz / len) * 0.55);
      worldOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), -root.rotation.y);
      rimLight.position.copy(worldOffset);
    }

    // Grounded crimson-black neck mist emitter for ~0.4s after decapitation
    if (mistBurstTimer > 0) {
      mistBurstTimer = Math.max(0, mistBurstTimer - dt);
      if (bones.Neck) bones.Neck.getWorldPosition(mistOrigin);
      if (particles && particles.spawnDecapitationMist && Math.random() < dt * 28) {
        particles.spawnDecapitationMist(mistOrigin, 4);
      }
    }

    if (state === 'act3_rush') {
      const dest = new THREE.Vector3(1.05, 0, -1.05);
      const to = new THREE.Vector3().subVectors(dest, root.position);
      to.y = 0;
      if (to.length() > 0.14) {
        to.normalize();
        root.position.addScaledVector(to, 1.05 * dt);
        // Angle slightly toward player & Snow Globe so player gets a clear look at his face!
        faceTowards(to.x * 0.45 - 0.15, to.z * 0.45 + 0.85, dt, 6.5);
      } else {
        // Freeze hunched in the doorway glare, glancing toward the Snow Globe / camera
        if (actions.stalk) actions.stalk.timeScale = 0.35;
        faceTowards(-0.45, 0.88, dt, 4.5);
      }
      return;
    }

    if (state === 'collapsed') {
      shadowMat.opacity = Math.max(0.28, shadowMat.opacity - dt * 0.4);
      return;
    }

    if (!isPlayingAct2 || !rigReady) {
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

      if (dist > 0.20) {
        to.normalize();
        root.position.addScaledVector(to, moveSpeed * dt);
        faceTowards(to.x, to.z, dt, 10);
      } else if (waypoint) {
        waypoint = null;
        moveSpeed = 2.05;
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
          if (actions.stalk) actions.stalk.timeScale = 0.65;
          propsRefs.setGlobeThreatPulse(1.0);
        }
      }
      return;
    }

    if (state === 'grabbing_globe') {
      timer -= dt;
      // Face the Hero Snow Globe while clawing at it
      faceTowards(0 - root.position.x, -1.62 - root.position.z, dt, 8);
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
      const u = 1 - Math.max(0, timer) / 0.72;
      // Crisp initial knockback slide tapering down cleanly inside the room bounds
      const push = 3.2 * Math.max(0, 1 - u * 1.25);
      root.position.x = THREE.MathUtils.clamp(root.position.x + recoilDir.x * push * dt, -3.75, 3.75);
      root.position.z = THREE.MathUtils.clamp(root.position.z + recoilDir.z * push * dt, -2.85, 1.95);
      if (timer <= 0) {
        root.visible = false;
        if (actions.stalk) actions.stalk.timeScale = 1.25;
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
    decapitated = false;
    severedHeadEntry = null;
    mistBurstTimer = 0;
    currentYaw = 0;

    root.visible = false;
    root.rotation.set(0, 0, 0);
    rimLight.intensity = 1.75;
    shadowMat.opacity = 0.75;

    if (splitData) {
      splitData.thiefHeadAttached.visible = true;
      splitData.neckStumpCap.visible = false;
    }
    if (mixer) {
      mixer.stopAllAction();
      activeAction = null;
      if (actions.stalk) {
        actions.stalk.timeScale = 1.25;
        playAction('stalk', 0, true);
      }
    }
    propsRefs.setGlobeThreatPulse(0);
  }

  return {
    preloadPromise,
    root,
    hitboxMesh,
    onShotHit,
    startAct3Showcase,
    triggerDecapitation,
    getShowcaseFocusPos,
    getSeveredHeadPos,
    getWorldPos,
    getDiagnostics,
    isShootable: () => rigReady && (state === 'stalking' || state === 'grabbing_globe'),
    update,
    reset
  };
}
