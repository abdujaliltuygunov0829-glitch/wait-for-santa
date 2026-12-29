// Real 3D Rigged Mixamo Chimney Thief + Tight Bone-Driven Hitboxes + True Mesh Decapitation
// Strictly ZERO 2D sprite cutouts, ZERO primitive body shapes, ZERO inflated AABB hitboxes!
// - Uses thief.fbx + thief_stalk.fbx, thief_hit.fbx, thief_death.fbx via shared modelLoader
// - Tight bone-driven raycast hit zones synced every frame:
//     Head/hood sphere (r=0.14m): CRITICAL HIT (stronger knockback, longer retreat, extra coal)
//     Torso spheres (r=0.19m on Spine2/Spine1/Hips): STANDARD HIT
//     Limb capsules (r=0.10-0.12m on arms/legs): GLANCING FLINCH (brief stagger, resumes sooner)
// - True in-engine SkinnedMesh triangle split (head+hood vs body) with baked cannon-es rolling head!

import * as THREE from 'three';
import {
  findBone,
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

// Analytical ray-vs-sphere distance (returns distance t >= 0 along unit ray, or -1 if miss)
const _r2s = new THREE.Vector3();
function intersectRaySphere(ray, center, radius) {
  _r2s.subVectors(center, ray.origin);
  const tca = _r2s.dot(ray.direction);
  if (tca < 0) return -1;
  const d2 = _r2s.dot(_r2s) - tca * tca;
  const r2 = radius * radius;
  if (d2 > r2) return -1;
  const thc = Math.sqrt(r2 - d2);
  const t = tca - thc;
  return t >= 0 ? t : tca + thc;
}

// Analytical ray-vs-capsule (line segment A->B with radius r) returning closest ray t >= 0 or -1
const _capU = new THREE.Vector3();
const _capW0 = new THREE.Vector3();
const _capClosest = new THREE.Vector3();
function intersectRayCapsule(ray, a, b, radius) {
  // Closest point between infinite ray (origin + s*dir, s >= 0) and segment (a + t*(b-a), t in [0,1])
  _capU.subVectors(b, a);
  const segLenSq = _capU.lengthSq();
  if (segLenSq < 1e-6) return intersectRaySphere(ray, a, radius);

  _capW0.subVectors(ray.origin, a);
  const dir = ray.direction;
  const bDot = dir.dot(_capU);
  const dDot = dir.dot(_capW0);
  const eDot = _capU.dot(_capW0);
  const denom = segLenSq - bDot * bDot;

  let s = 0;
  let t = 0;
  if (denom < 1e-6) {
    t = THREE.MathUtils.clamp(eDot / segLenSq, 0, 1);
    s = Math.max(0, -dDot + bDot * t);
  } else {
    t = THREE.MathUtils.clamp((eDot - bDot * dDot) / denom, 0, 1);
    s = Math.max(0, bDot * t - dDot);
    // Re-clamp t for s >= 0
    t = THREE.MathUtils.clamp((eDot + s * bDot) / segLenSq, 0, 1);
  }

  _capClosest.copy(a).addScaledVector(_capU, t);
  // Test ray against sphere placed at closest segment point for accurate entry hit distance
  return intersectRaySphere(ray, _capClosest, radius);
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
  if (bones.Neck) bones.Neck.getWorldPosition(neckPos).applyMatrix4(invRig);
  if (bones.Head) bones.Head.getWorldPosition(headPos).applyMatrix4(invRig);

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

      if (isHead) headIndices.push(i0, i1, i2);
      else bodyIndices.push(i0, i1, i2);
    }
    return { headIndices, bodyIndices };
  }

  let split = classify(true);
  if (split.headIndices.length / 3 <= 300) split = classify(false);

  const headTris = split.headIndices.length / 3;
  const bodyTris = split.bodyIndices.length / 3;
  console.info(
    `[wait-for-santa] Thief mesh decapitation split: headTris=${headTris}, bodyTris=${bodyTris}, headBoneIdx=${headBoneIdx}, neckBoneIdx=${neckBoneIdx}`
  );

  const baseMat = Array.isArray(skinnedMesh.material) ? skinnedMesh.material[0] : skinnedMesh.material;
  const sharedMat = baseMat.clone();
  sharedMat.side = THREE.DoubleSide;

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
  const neckStumpCap = new THREE.Mesh(new THREE.CircleGeometry(0.068 * invNeckScale, 12), stumpMat);
  neckStumpCap.rotation.x = -Math.PI / 2;
  neckStumpCap.position.set(0, 0.015 * invNeckScale, 0);
  neckStumpCap.visible = false;
  if (bones.Neck) bones.Neck.add(neckStumpCap);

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

  const capRadius = Math.max(0.055, Math.min(0.09, Math.min(size.x, size.z) * 0.24));
  const neckCap = new THREE.Mesh(new THREE.CircleGeometry(capRadius, 12), stumpMat);
  neckCap.rotation.x = Math.PI / 2;
  neckCap.position.set(0, min.y - center.y + 0.025, 0);

  const headGroup = new THREE.Group();
  headGroup.name = 'SeveredThiefHead3D';
  headGroup.add(headMesh, neckCap);

  const colliderRadius = Math.max(0.13, Math.min(0.19, (size.x + size.y + size.z) / 6.2));
  return { headGroup, center, colliderRadius };
}

export function createChimneyThief(scene, propsRefs, physics, particles, callbacks = {}) {
  const root = new THREE.Group();
  root.name = 'ChimneyThief3DRig';
  root.visible = false;
  scene.add(root);

  // Subtle toned-down cool pale-blue rim light (~38% dimmer so players scan silhouettes & listen for creaks!)
  const ACT2_RIM_INTENSITY = 1.05;
  const rimLight = new THREE.PointLight(0x8fb8e6, ACT2_RIM_INTENSITY, 2.6, 1.6);
  rimLight.position.set(0, 1.42, -0.45);
  root.add(rimLight);

  const { plane: shadowPlane, mat: shadowMat } = createGroundContactShadow();
  root.add(shadowPlane);

  let rigRoot = null;
  let bones = {};
  let limbBones = {};
  let mixer = null;
  let actions = {};
  let activeAction = null;
  let splitData = null;
  let rigReady = false;

  // Bone-driven hit volumes synced every frame (zero inflated AABB!)
  const hitSpheres = {
    head: { pos: new THREE.Vector3(), r: 0.14, zone: 'head' },
    spine2: { pos: new THREE.Vector3(), r: 0.19, zone: 'torso' },
    spine1: { pos: new THREE.Vector3(), r: 0.18, zone: 'torso' },
    hips: { pos: new THREE.Vector3(), r: 0.19, zone: 'torso' }
  };
  const hitCapsules = [
    { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.10, zone: 'limb', keyA: 'LeftArm', keyB: 'LeftForeArm' },
    { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.10, zone: 'limb', keyA: 'LeftForeArm', keyB: 'LeftHand' },
    { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.10, zone: 'limb', keyA: 'RightArm', keyB: 'RightForeArm' },
    { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.10, zone: 'limb', keyA: 'RightForeArm', keyB: 'RightHand' },
    { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.12, zone: 'limb', keyA: 'LeftUpLeg', keyB: 'LeftLeg' },
    { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.11, zone: 'limb', keyA: 'LeftLeg', keyB: 'LeftFoot' },
    { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.12, zone: 'limb', keyA: 'RightUpLeg', keyB: 'RightLeg' },
    { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.11, zone: 'limb', keyA: 'RightLeg', keyB: 'RightFoot' }
  ];

  let severedHeadEntry = null;
  let mistBurstTimer = 0;
  const mistOrigin = new THREE.Vector3();

  const preloadPromise = loadStageA().then(({ thiefFbx, clips }) => {
    const norm = normalizeMixamoRig(thiefFbx, 1.62, {
      label: 'ChimneyThief',
      roughness: 0.86,
      metalness: 0.04
    });
    rigRoot = norm.rigRoot;
    root.add(rigRoot);

    bones = resolveStandardBones(rigRoot, 'ChimneyThief');
    for (const k of [
      'LeftArm', 'LeftForeArm', 'LeftHand',
      'RightArm', 'RightForeArm', 'RightHand',
      'LeftUpLeg', 'LeftLeg', 'LeftFoot',
      'RightUpLeg', 'RightLeg', 'RightFoot'
    ]) {
      limbBones[k] = findBone(rigRoot, k);
    }

    const skinned = norm.meshes.find((m) => m.isSkinnedMesh) || null;
    if (skinned) {
      splitData = splitThiefHeadAndBody(rigRoot, skinned, bones, norm.finalHeight);
    }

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

  function syncBoneHitZones() {
    if (!rigReady || !root.visible) return;
    root.updateMatrixWorld(true);
    if (bones.Head) {
      bones.Head.getWorldPosition(hitSpheres.head.pos);
      hitSpheres.head.pos.y += 0.04; // center inside sculpted face + hood
    }
    if (bones.Spine2) bones.Spine2.getWorldPosition(hitSpheres.spine2.pos);
    if (bones.Spine1) bones.Spine1.getWorldPosition(hitSpheres.spine1.pos);
    if (bones.Hips) bones.Hips.getWorldPosition(hitSpheres.hips.pos);

    for (let i = 0; i < hitCapsules.length; i++) {
      const c = hitCapsules[i];
      const bA = limbBones[c.keyA];
      const bB = limbBones[c.keyB];
      if (bA && bB) {
        bA.getWorldPosition(c.a);
        bB.getWorldPosition(c.b);
      }
    }
  }

  // Tight raycast against live animated bone spheres & limb capsules
  function raycastHit(ray) {
    if (!rigReady || !root.visible || (state !== 'stalking' && state !== 'grabbing_globe')) return null;

    let bestDist = Infinity;
    let bestZone = null;

    // 1. Head/hood sphere (r = 0.14m) & Torso spheres (r = 0.18-0.19m)
    for (const key of ['head', 'spine2', 'spine1', 'hips']) {
      const s = hitSpheres[key];
      const t = intersectRaySphere(ray, s.pos, s.r);
      if (t >= 0 && t < bestDist) {
        bestDist = t;
        bestZone = s.zone;
      }
    }

    // 2. Tight arm/leg capsules (r = 0.10-0.12m)
    for (let i = 0; i < hitCapsules.length; i++) {
      const c = hitCapsules[i];
      const t = intersectRayCapsule(ray, c.a, c.b, c.r);
      if (t >= 0 && t < bestDist) {
        bestDist = t;
        bestZone = c.zone;
      }
    }

    if (!bestZone) return null;
    const point = new THREE.Vector3();
    ray.at(bestDist, point);
    return { zone: bestZone, distance: bestDist, point };
  }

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
  // ACT 2 STALKING AI & ACT 3 DECAPITATION STATE
  // =========================================================================
  let state = 'dormant';
  let timer = 0;
  let attackType = 'gift';
  let targetGiftIdx = -1;
  let waypoint = null;
  const spawnPos = new THREE.Vector3();
  const targetPos = new THREE.Vector3();
  const recoilDir = new THREE.Vector3();
  let recoilPushSpeed = 3.2;
  let recoilDuration = 0.70;
  let recoilIsGlancing = false;
  let limbHitsThisApproach = 0;
  let moveSpeed = 1.55;
  let lastSpawnIdx = -1;
  let prevSpawnIdx = -1;
  let lastCreakMs = -9999;
  let ambientCreakTimer = 4.2;
  let globeGrabProgress = 0;
  let decapitated = false;
  let currentYaw = 0;

  // 5 varied spawn & approach entry corridors across the entire room!
  const SPAWN_SPOTS = [
    new THREE.Vector3(-3.35, 0, -1.10), // 0: Fireplace shadow (far left)
    new THREE.Vector3(-2.45, 0, -2.55), // 1: Left frosted window
    new THREE.Vector3(0.05, 0, -2.95),  // 2: Behind Christmas tree trunk
    new THREE.Vector3(2.45, 0, -2.55),  // 3: Right frosted window
    new THREE.Vector3(3.40, 0, -0.75)   // 4: Right doorway shadow edge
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
    limbHitsThisApproach = 0;
    globeGrabProgress = 0;
    if (gameTime < 40) timer = 4.8 + Math.random() * 2.4 + extraGrace;
    else if (gameTime < 70) timer = 2.8 + Math.random() * 1.8 + extraGrace;
    else timer = 2.0 + Math.random() * 1.3 + extraGrace;
    ambientCreakTimer = 1.4 + Math.random() * 2.2;
  }

  function startTelegraph(gameTime) {
    const remaining = propsRefs.getRemainingGifts();
    const isPhase2 = gameTime >= 40 && gameTime < 70;
    const isPhase3 = gameTime >= 70;

    // Exclude both of the last 2 spawns so Thief never camps the same side repeatedly!
    const choices = [];
    for (let i = 0; i < SPAWN_SPOTS.length; i++) {
      if (i !== lastSpawnIdx && i !== prevSpawnIdx) choices.push(i);
    }
    const chosenIdx = choices[Math.floor(Math.random() * choices.length)];
    prevSpawnIdx = lastSpawnIdx;
    lastSpawnIdx = chosenIdx;
    spawnPos.copy(SPAWN_SPOTS[chosenIdx]);
    limbHitsThisApproach = 0;

    const goGlobe = remaining.length === 0 || (isPhase3 && Math.random() < 0.65) || (isPhase2 && Math.random() < 0.25);
    if (goGlobe) {
      attackType = 'globe';
      targetGiftIdx = -1;
      targetPos.set((Math.random() - 0.5) * 0.45, 0, -1.22);
      // Varied flanking arc toward Snow Globe (never straight down one lane)
      if (chosenIdx === 2) {
        waypoint = new THREE.Vector3(Math.random() < 0.5 ? -1.15 : 1.15, 0, -1.85);
      } else if (isPhase2 || isPhase3) {
        waypoint = new THREE.Vector3(spawnPos.x < 0 ? -0.95 : 0.95, 0, -0.35 + Math.random() * 0.4);
      } else {
        waypoint = null;
      }
      moveSpeed = isPhase3 ? 1.95 : 1.72;
    } else {
      attackType = 'gift';
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      targetGiftIdx = pick.index;
      targetPos.set(pick.group.position.x, 0, pick.group.position.z + 0.36);

      if (chosenIdx === 2) {
        // Emerging from behind the tree -> peel around either side
        waypoint = new THREE.Vector3(pick.group.position.x >= 0 ? 1.15 : -1.15, 0, -2.15);
        moveSpeed = isPhase2 || isPhase3 ? 1.95 : 1.60;
      } else if (isPhase2 || isPhase3 || Math.random() < 0.45) {
        // Cross-room feint waypoint so approach angle varies unpredictably!
        const crossX = spawnPos.x < 0 ? 0.55 + Math.random() * 0.8 : -0.55 - Math.random() * 0.8;
        waypoint = new THREE.Vector3(crossX, 0, -0.45 - Math.random() * 0.55);
        moveSpeed = isPhase3 ? 2.15 : isPhase2 ? 1.98 : 1.62;
      } else {
        waypoint = null;
        moveSpeed = 1.55;
      }
    }

    state = 'telegraph';
    timer = 1.25;
    if (particles) particles.spawnSootBurst(spawnPos.clone().add(new THREE.Vector3(0, 0.45, 0)), 10);

    const nowMs = performance.now();
    if (nowMs - lastCreakMs >= 3800 && callbacks.onTelegraph) {
      lastCreakMs = nowMs;
      callbacks.onTelegraph(getStereoPan(spawnPos.x), 0.92);
    }
  }

  function beginStalk() {
    state = 'stalking';
    root.position.copy(spawnPos);
    const firstDest = waypoint || targetPos;
    currentYaw = Math.atan2(firstDest.x - spawnPos.x, firstDest.z - spawnPos.z);
    root.rotation.y = currentYaw;
    root.visible = true;
    rimLight.intensity = ACT2_RIM_INTENSITY;
    if (actions.stalk) actions.stalk.timeScale = attackType === 'globe' ? 1.45 : 1.25;
    playAction('stalk', 0.12, true);
    syncBoneHitZones();
  }

  function onShotHit(shotDir, hitPoint, hitZone = 'torso') {
    if (state !== 'stalking' && state !== 'grabbing_globe') return false;
    recoilDir.set(shotDir.x, 0, shotDir.z).normalize();
    propsRefs.setGlobeThreatPulse(0);
    globeGrabProgress = 0;

    const spillOrigin = new THREE.Vector3(root.position.x, 0.85, root.position.z);
    if (bones.Hips) bones.Hips.getWorldPosition(spillOrigin);

    if (hitZone === 'head') {
      // CRITICAL HEADSHOT: heavy knockback, long stun, extra coal spill!
      state = 'recoiling';
      recoilIsGlancing = false;
      recoilDuration = 0.92;
      timer = recoilDuration;
      recoilPushSpeed = 4.6;
      if (actions.hit) actions.hit.timeScale = 1.25;
      playAction('hit', 0.06, true);
      physics.spawnSpilledCoal(spillOrigin, 5 + Math.floor(Math.random() * 2));
    } else if (hitZone === 'limb' && limbHitsThisApproach < 1) {
      // GLANCING LIMB HIT: brief flinch, then Thief keeps stalking!
      limbHitsThisApproach++;
      state = 'recoiling';
      recoilIsGlancing = true;
      recoilDuration = 0.32;
      timer = recoilDuration;
      recoilPushSpeed = 1.85;
      if (actions.hit) actions.hit.timeScale = 2.0;
      playAction('hit', 0.06, true);
      physics.spawnSpilledCoal(spillOrigin, 1 + Math.floor(Math.random() * 2));
    } else {
      // STANDARD TORSO HIT (or 2nd limb hit): solid stagger & full retreat
      state = 'recoiling';
      recoilIsGlancing = false;
      recoilDuration = 0.72;
      timer = recoilDuration;
      recoilPushSpeed = 3.25;
      if (actions.hit) actions.hit.timeScale = 1.55;
      playAction('hit', 0.08, true);
      physics.spawnSpilledCoal(spillOrigin, 3 + Math.floor(Math.random() * 2));
    }

    if (particles) particles.spawnFrostBurst(hitPoint, true);
    if (callbacks.onHit) callbacks.onHit(getStereoPan(root.position.x), hitZone, hitPoint);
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
    rimLight.intensity = 1.85;
    shadowMat.opacity = 0.75;
    if (actions.stalk) actions.stalk.timeScale = 1.15;
    playAction('stalk', 0.10, true);
  }

  // Act 3 Beat 3 (Axe Impact): True Geometry-Split Decapitation!
  function triggerDecapitation() {
    if (decapitated) return;
    decapitated = true;
    state = 'collapsed';

    let neckWorld = root.position.clone().add(new THREE.Vector3(0, 1.0, 0));
    if (bones.Neck) bones.Neck.getWorldPosition(neckWorld);

    if (splitData) {
      const { headGroup, center, colliderRadius } = bakePosedSeveredHead(
        splitData.thiefHeadAttached,
        splitData.headIndices,
        splitData.sharedMat,
        splitData.stumpMat
      );

      splitData.thiefHeadAttached.visible = false;
      splitData.neckStumpCap.visible = true;

      // Grounded horizontal-emphasized launch (lower vy so head tumbles cleanly past gifts onto foreground rug
      // without popping high up into the Christmas tree ornaments!)
      const launchVel = new THREE.Vector3(-1.95, 1.38, 3.15);
      severedHeadEntry = physics.spawnSeveredHead(headGroup, center, launchVel, colliderRadius);
    }

    mistOrigin.copy(neckWorld);
    mistBurstTimer = 0.42;
    if (particles && particles.spawnDecapitationMist) {
      particles.spawnDecapitationMist(neckWorld, 18);
    } else if (particles) {
      particles.spawnSootBurst(neckWorld, 18);
    }
    physics.spawnSpilledCoal(root.position.clone().add(new THREE.Vector3(0, 0.72, 0)), 5);

    rimLight.intensity = 0.9;
    playAction('death', 0.08, true);
  }

  function getShowcaseFocusPos() {
    if (bones.Head) {
      const hp = new THREE.Vector3();
      bones.Head.getWorldPosition(hp);
      return hp.setY(Math.max(0.88, hp.y - 0.08));
    }
    return root.position.clone().add(new THREE.Vector3(0, 1.05, 0));
  }

  function getSeveredHeadPos() {
    if (severedHeadEntry && severedHeadEntry.mesh) {
      return severedHeadEntry.mesh.position.clone();
    }
    return root.position.clone().add(new THREE.Vector3(-0.6, 0.22, 0.75));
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
      syncBoneHitZones();
    }

    if (root.visible && cameraPos) {
      const dx = root.position.x - cameraPos.x;
      const dz = root.position.z - cameraPos.z;
      const len = Math.hypot(dx, dz) || 1;
      const worldOffset = new THREE.Vector3((dx / len) * 0.52, 1.42, (dz / len) * 0.52);
      worldOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), -root.rotation.y);
      rimLight.position.copy(worldOffset);
    }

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
        faceTowards(to.x * 0.45 - 0.15, to.z * 0.45 + 0.85, dt, 6.5);
      } else {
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
      globeGrabProgress = 0;
      propsRefs.setGlobeThreatPulse(0);
      return;
    }

    if (state === 'dormant') {
      if (gameTime >= 8.2) {
        state = 'cooldown';
        timer = 1.1;
      }
      return;
    }

    if (state === 'cooldown') {
      timer -= dt;
      // Blend occasional quiet floorboards creak between attacks so Act 2 stays eerie & varied
      ambientCreakTimer -= dt;
      if (ambientCreakTimer <= 0 && timer > 0.9) {
        ambientCreakTimer = 2.6 + Math.random() * 3.0;
        if (callbacks.onTelegraph && Math.random() < 0.65) {
          callbacks.onTelegraph((Math.random() - 0.5) * 1.6, 0.36 + Math.random() * 0.18);
        }
      }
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
        moveSpeed = Math.min(2.25, moveSpeed + 0.18);
      } else {
        if (attackType === 'gift' && targetGiftIdx >= 0) {
          propsRefs.stealGift(targetGiftIdx);
          propsRefs.joltGlobe(0.22);
          if (propsRefs.rattleTreeNearGlobe) propsRefs.rattleTreeNearGlobe(0.95);
          if (callbacks.onGiftStolen) callbacks.onGiftStolen(getStereoPan(root.position.x));
          root.visible = false;
          scheduleNextAttack(gameTime, 1.1);
        } else {
          state = 'grabbing_globe';
          timer = 2.6;
          globeGrabProgress = 0;
          if (actions.stalk) actions.stalk.timeScale = 0.65;
          propsRefs.setGlobeThreatPulse(1.0);
          propsRefs.joltGlobe(0.28);
          if (propsRefs.rattleTreeNearGlobe) propsRefs.rattleTreeNearGlobe(1.2);
        }
      }
      return;
    }

    if (state === 'grabbing_globe') {
      timer -= dt;
      globeGrabProgress = 1 - Math.max(0, timer) / 2.6;
      faceTowards(0 - root.position.x, -1.62 - root.position.z, dt, 8);
      if (Math.random() < dt * 3.0) {
        propsRefs.joltGlobe(0.14);
        if (propsRefs.rattleTreeNearGlobe) propsRefs.rattleTreeNearGlobe(0.55);
      }
      if (timer <= 0) {
        state = 'dormant';
        globeGrabProgress = 0;
        root.visible = false;
        propsRefs.setGlobeThreatPulse(0);
        if (callbacks.onGlobeStolen) callbacks.onGlobeStolen();
      }
      return;
    }

    if (state === 'recoiling') {
      timer -= dt;
      const u = 1 - Math.max(0, timer) / Math.max(0.05, recoilDuration);
      const push = recoilPushSpeed * Math.max(0, 1 - u * 1.25);
      root.position.x = THREE.MathUtils.clamp(root.position.x + recoilDir.x * push * dt, -3.75, 3.75);
      root.position.z = THREE.MathUtils.clamp(root.position.z + recoilDir.z * push * dt, -2.85, 1.95);
      if (timer <= 0) {
        if (recoilIsGlancing) {
          // Brief limb flinch done -> Thief snarls right back into stalking!
          recoilIsGlancing = false;
          state = 'stalking';
          if (actions.stalk) actions.stalk.timeScale = 1.38;
          playAction('stalk', 0.14, false);
        } else {
          root.visible = false;
          if (actions.stalk) actions.stalk.timeScale = 1.25;
          const extraGrace = recoilDuration > 0.85 ? 1.4 : 0.65;
          scheduleNextAttack(gameTime, extraGrace);
        }
      }
    }
  }

  function reset() {
    state = 'dormant';
    timer = 0;
    waypoint = null;
    lastSpawnIdx = -1;
    prevSpawnIdx = -1;
    lastCreakMs = -9999;
    ambientCreakTimer = 4.2;
    limbHitsThisApproach = 0;
    recoilIsGlancing = false;
    globeGrabProgress = 0;
    decapitated = false;
    severedHeadEntry = null;
    mistBurstTimer = 0;
    currentYaw = 0;

    root.visible = false;
    root.rotation.set(0, 0, 0);
    rimLight.intensity = ACT2_RIM_INTENSITY;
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
    raycastHit,
    onShotHit,
    startAct3Showcase,
    triggerDecapitation,
    getShowcaseFocusPos,
    getSeveredHeadPos,
    getGlobeThreatProgress: () => (state === 'grabbing_globe' ? globeGrabProgress : 0),
    getDiagnostics,
    isShootable: () => rigReady && (state === 'stalking' || state === 'grabbing_globe'),
    update,
    reset
  };
}
