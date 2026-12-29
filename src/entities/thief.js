// Real 3D Rigged Mixamo Chimney Thief + Tight Bone-Driven Hitboxes + 1-Hit Retreat + True Mesh Decapitation
// Strictly ZERO 2D sprite cutouts, ZERO primitive body shapes, ZERO inflated AABB hitboxes!
// - Tight bone-driven raycast hit zones synced every frame (zero per-frame Vector3 allocations):
//     Head/hood sphere (r=0.14m): CRITICAL HIT -> 0.35s recoil, 4-5 coal, +2.0s breather bonus
//     Torso spheres (r=0.18-0.19m on Spine2/Spine1/Hips): STANDARD HIT -> 0.42s recoil, 2-3 coal, standard breather
//     Limb capsules (r=0.10-0.12m on arms/legs): GLANCING HIT -> 0.50s stagger, 1-2 coal, shorter breather
//   ALL zones trigger immediate 1-hit retreat with isRetreating lock (zero duplicate triggers or mid-recoil steals).
// - Natural Act 3 arrival: spawns behind Christmas tree shadow right after door smash, scurries velocity-aligned
//   around front of tree with speed-matched footsteps, then startles/pivots/stumbles backward when Santa steps in!

import * as THREE from 'three';
import {
  findBone,
  loadStageA,
  normalizeMixamoRig,
  resolveStandardBones,
  sanitizeClipForRig
} from './modelLoader.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _parentWorldQ = new THREE.Quaternion();
const _localAxis = new THREE.Vector3();
const _deltaQ = new THREE.Quaternion();

function applyWorldAxisTwist(bone, worldAxis, angleRad) {
  if (!bone || !bone.parent || Math.abs(angleRad) < 1e-5) return;
  bone.parent.updateMatrixWorld(true);
  bone.parent.getWorldQuaternion(_parentWorldQ);
  _localAxis.copy(worldAxis).applyQuaternion(_parentWorldQ.invert()).normalize();
  _deltaQ.setFromAxisAngle(_localAxis, angleRad);
  bone.quaternion.premultiply(_deltaQ);
  bone.updateMatrixWorld(true);
}

function wrapAnglePi(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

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

// Analytical ray-vs-sphere distance (zero allocations)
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

// Analytical ray-vs-capsule distance (zero allocations)
const _capU = new THREE.Vector3();
const _capW0 = new THREE.Vector3();
const _capClosest = new THREE.Vector3();
function intersectRayCapsule(ray, a, b, radius) {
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
    t = THREE.MathUtils.clamp((eDot + s * bDot) / segLenSq, 0, 1);
  }

  _capClosest.copy(a).addScaledVector(_capU, t);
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

  // Pre-allocate the severed Thief head BufferGeometry + Mesh + neck cap AT LOAD TIME
  // so axe_thud decapitation writes into existing buffers with ZERO material/shader compilation!
  const headVertexCount = split.headIndices.length;
  const severedPosArr = new Float32Array(headVertexCount * 3);
  const severedNormArr = new Float32Array(headVertexCount * 3);
  const severedUvArr = new Float32Array(headVertexCount * 2);
  const uvAttr = geo.attributes.uv;
  if (uvAttr) {
    for (let i = 0; i < headVertexCount; i++) {
      const vi = split.headIndices[i];
      severedUvArr[i * 2] = uvAttr.getX(vi);
      severedUvArr[i * 2 + 1] = uvAttr.getY(vi);
    }
  }
  const severedGeo = new THREE.BufferGeometry();
  severedGeo.setAttribute('position', new THREE.BufferAttribute(severedPosArr, 3));
  severedGeo.setAttribute('normal', new THREE.BufferAttribute(severedNormArr, 3));
  severedGeo.setAttribute('uv', new THREE.BufferAttribute(severedUvArr, 2));

  const severedHeadMesh = new THREE.Mesh(severedGeo, sharedMat);
  severedHeadMesh.frustumCulled = false;
  severedHeadMesh.castShadow = true;
  severedHeadMesh.receiveShadow = true;

  const severedNeckCap = new THREE.Mesh(new THREE.CircleGeometry(0.072, 12), stumpMat);
  severedNeckCap.rotation.x = Math.PI / 2;

  const severedHeadGroup = new THREE.Group();
  severedHeadGroup.name = 'SeveredThiefHead3D';
  severedHeadGroup.add(severedHeadMesh, severedNeckCap);
  severedHeadGroup.visible = false;

  return {
    thiefBodyMesh,
    thiefHeadAttached,
    headIndices: split.headIndices,
    headTris,
    bodyTris,
    sharedMat,
    stumpMat,
    neckStumpCap,
    severedHeadGroup,
    severedHeadMesh,
    severedNeckCap
  };
}

// Writes the EXACT current posed world-space vertices into the PRE-ALLOCATED severedHeadGroup buffers
// (strictly ONCE on decapitation — ZERO new geometries, materials, or shader compiles mid-play!)
const _bakeV = new THREE.Vector3();
const _bakeMin = new THREE.Vector3();
const _bakeMax = new THREE.Vector3();
const _bakeCenter = new THREE.Vector3();
const _bakeSize = new THREE.Vector3();

function updatePreallocatedSeveredHead(splitData) {
  const { thiefHeadAttached, headIndices, severedHeadGroup, severedHeadMesh, severedNeckCap } = splitData;
  thiefHeadAttached.updateMatrixWorld(true);
  thiefHeadAttached.skeleton.update();

  const srcPosAttr = thiefHeadAttached.geometry.attributes.position;
  const dstPosAttr = severedHeadMesh.geometry.attributes.position;
  const dstArr = dstPosAttr.array;
  const idxCount = headIndices.length;

  _bakeMin.set(Infinity, Infinity, Infinity);
  _bakeMax.set(-Infinity, -Infinity, -Infinity);

  for (let i = 0; i < idxCount; i++) {
    const vi = headIndices[i];
    _bakeV.fromBufferAttribute(srcPosAttr, vi);
    thiefHeadAttached.applyBoneTransform(vi, _bakeV);
    _bakeV.applyMatrix4(thiefHeadAttached.matrixWorld);

    dstArr[i * 3] = _bakeV.x;
    dstArr[i * 3 + 1] = _bakeV.y;
    dstArr[i * 3 + 2] = _bakeV.z;

    _bakeMin.min(_bakeV);
    _bakeMax.max(_bakeV);
  }

  _bakeCenter.addVectors(_bakeMin, _bakeMax).multiplyScalar(0.5);
  _bakeSize.subVectors(_bakeMax, _bakeMin);

  for (let i = 0; i < idxCount; i++) {
    dstArr[i * 3] -= _bakeCenter.x;
    dstArr[i * 3 + 1] -= _bakeCenter.y;
    dstArr[i * 3 + 2] -= _bakeCenter.z;
  }

  dstPosAttr.needsUpdate = true;
  severedHeadMesh.geometry.computeVertexNormals();
  severedHeadMesh.geometry.computeBoundingSphere();

  const capScale = Math.max(0.75, Math.min(1.25, Math.min(_bakeSize.x, _bakeSize.z) * 0.24 / 0.072));
  severedNeckCap.scale.setScalar(capScale);
  severedNeckCap.position.set(0, _bakeMin.y - _bakeCenter.y + 0.025, 0);
  severedHeadGroup.visible = true;

  const colliderRadius = Math.max(0.13, Math.min(0.19, (_bakeSize.x + _bakeSize.y + _bakeSize.z) / 6.2));
  return { headGroup: severedHeadGroup, center: _bakeCenter.clone(), colliderRadius };
}

export function createChimneyThief(scene, propsRefs, physics, particles, callbacks = {}) {
  const root = new THREE.Group();
  root.name = 'ChimneyThief3DRig';
  root.visible = false;
  scene.add(root);

  // Toned-down cool pale-blue rim light — ALWAYS visible = true (toggled strictly via intensity = 0 so ZERO shader recompiles!)
  const ACT2_RIM_INTENSITY = 1.05;
  const rimLight = new THREE.PointLight(0x8fb8e6, 0, 2.6, 1.6);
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

  // Tight bone-driven hit volumes (synced in-place every frame with zero per-frame allocations)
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

  // Reusable scratch vectors (zero per-frame GC churn!)
  const _tmpTo = new THREE.Vector3();
  const _tmpRimOffset = new THREE.Vector3();
  const _tmpSpill = new THREE.Vector3();
  const _tmpFocus = new THREE.Vector3();
  const _tmpHeadPos = new THREE.Vector3();
  const _tmpHeadQuat = new THREE.Quaternion();
  const _tmpFwd = new THREE.Vector3();
  const _hitPointOut = new THREE.Vector3();
  const _hitResult = { zone: 'torso', distance: 0, point: _hitPointOut };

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
      // Keep pre-allocated severedHeadGroup attached to scene (hidden until decapitation) for upfront shader warmup!
      scene.add(splitData.severedHeadGroup);
    }

    mixer = new THREE.AnimationMixer(rigRoot);
    const stalkClip = sanitizeClipForRig(clips.stalk, rigRoot, 'thief_stalk', { lockRootXZ: true });
    const hitClip = sanitizeClipForRig(clips.hit, rigRoot, 'thief_hit', { lockRootXZ: true });
    const deathClip = sanitizeClipForRig(clips.death, rigRoot, 'thief_death', { lockRootXZ: true });

    if (stalkClip) {
      actions.stalk = mixer.clipAction(stalkClip);
      actions.stalk.setLoop(THREE.LoopRepeat, Infinity);
      actions.stalk.timeScale = 1.25;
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
      hitSpheres.head.pos.y += 0.04;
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

  function isShootableState() {
    return (
      rigReady &&
      root.visible &&
      !isRetreating &&
      (state === 'stalking' || state === 'grabbing_gift' || state === 'grabbing_globe')
    );
  }

  function raycastHit(ray) {
    if (!isShootableState()) return null;

    let bestDist = Infinity;
    let bestZone = null;

    for (const key of ['head', 'spine2', 'spine1', 'hips']) {
      const s = hitSpheres[key];
      const t = intersectRaySphere(ray, s.pos, s.r);
      if (t >= 0 && t < bestDist) {
        bestDist = t;
        bestZone = s.zone;
      }
    }

    for (let i = 0; i < hitCapsules.length; i++) {
      const c = hitCapsules[i];
      const t = intersectRayCapsule(ray, c.a, c.b, c.r);
      if (t >= 0 && t < bestDist) {
        bestDist = t;
        bestZone = c.zone;
      }
    }

    if (!bestZone) return null;
    ray.at(bestDist, _hitPointOut);
    _hitResult.zone = bestZone;
    _hitResult.distance = bestDist;
    return _hitResult;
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
  // ACT 2 STALKING AI & ACT 3 NATURAL EMERGE / STARTLE / DECAPITATION STATE
  // =========================================================================
  let state = 'dormant';
  let timer = 0;
  let isRetreating = false;
  let pendingBreatherBonus = 0;
  let attackType = 'gift';
  let targetGiftIdx = -1;
  let waypoint = null;
  const spawnPos = new THREE.Vector3();
  const targetPos = new THREE.Vector3();
  const recoilDir = new THREE.Vector3();
  let recoilPushSpeed = 3.2;
  let recoilDuration = 0.42;
  let moveSpeed = 1.55;
  let lastSpawnIdx = -1;
  let prevSpawnIdx = -1;
  let lastCreakMs = -9999;
  let ambientCreakTimer = 4.2;
  let globeGrabProgress = 0;
  let decapitated = false;
  let currentYaw = 0;

  // Act 3 continuous path & panicked startle state (no mid-room teleport or crab-walking!)
  const ACT3_PATH = [
    new THREE.Vector3(-0.72, 0, -1.85), // emerge past left-front pine boughs
    new THREE.Vector3(0.24, 0, -1.32),  // creep past center gifts onto lit rug
    new THREE.Vector3(0.86, 0, -1.10)   // approach rug center right before Santa steps in
  ];
  const ACT3_DECAP_MARK = new THREE.Vector3(1.05, 0, -1.05);
  let act3WaypointIdx = 0;
  let act3StartleTime = 0;
  const act3StartleStart = new THREE.Vector3();
  const act3SantaPos = new THREE.Vector3(4.32, 0, -1.05);

  // 5 varied spawn & approach entry corridors across the entire room
  const SPAWN_SPOTS = [
    new THREE.Vector3(-3.35, 0, -1.10), // 0: Fireplace shadow (far left)
    new THREE.Vector3(-2.45, 0, -2.55), // 1: Left frosted window
    new THREE.Vector3(0.05, 0, -2.95),  // 2: Behind Christmas tree trunk
    new THREE.Vector3(2.45, 0, -2.55),  // 3: Right frosted window
    new THREE.Vector3(3.40, 0, -0.75)   // 4: Right doorway shadow edge
  ];

  const BASE_WALK_SPEED = 1.15; // speed where thief_stalk timeScale = 1.0 matches boot steps

  function getStereoPan(worldX) {
    return Math.max(-0.95, Math.min(0.95, worldX / 3.8));
  }

  function faceTowards(dx, dz, dt, turnRate = 10) {
    if (dx * dx + dz * dz < 1e-6) return;
    const desired = Math.atan2(dx, dz);
    const diff = wrapAnglePi(desired - currentYaw);
    currentYaw += diff * Math.min(1, dt * turnRate);
    root.rotation.y = currentYaw;
  }

  function scheduleNextAttack(gameTime, breatherAdjust = 0) {
    state = 'cooldown';
    isRetreating = false;
    globeGrabProgress = 0;
    let base;
    if (gameTime < 40) base = 5.0 + Math.random() * 2.2;
    else if (gameTime < 70) base = 3.2 + Math.random() * 1.6;
    else base = 2.4 + Math.random() * 1.2;
    timer = Math.max(1.5, base + breatherAdjust);
    ambientCreakTimer = 1.4 + Math.random() * 2.0;
  }

  function startTelegraph(gameTime) {
    const remaining = propsRefs.getRemainingGifts();
    const isPhase2 = gameTime >= 40 && gameTime < 70;
    const isPhase3 = gameTime >= 70;

    const choices = [];
    for (let i = 0; i < SPAWN_SPOTS.length; i++) {
      if (i !== lastSpawnIdx && i !== prevSpawnIdx) choices.push(i);
    }
    const chosenIdx = choices[Math.floor(Math.random() * choices.length)];
    prevSpawnIdx = lastSpawnIdx;
    lastSpawnIdx = chosenIdx;
    spawnPos.copy(SPAWN_SPOTS[chosenIdx]);

    const goGlobe = remaining.length === 0 || (isPhase3 && Math.random() < 0.65) || (isPhase2 && Math.random() < 0.25);
    if (goGlobe) {
      attackType = 'globe';
      targetGiftIdx = -1;
      targetPos.set((Math.random() - 0.5) * 0.45, 0, -1.22);
      if (chosenIdx === 2) {
        waypoint = new THREE.Vector3(Math.random() < 0.5 ? -1.15 : 1.15, 0, -1.85);
      } else if (isPhase2 || isPhase3) {
        waypoint = new THREE.Vector3(spawnPos.x < 0 ? -0.95 : 0.95, 0, -0.35 + Math.random() * 0.4);
      } else {
        waypoint = null;
      }
      moveSpeed = isPhase3 ? 1.85 : 1.62;
    } else {
      attackType = 'gift';
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      targetGiftIdx = pick.index;
      targetPos.set(pick.group.position.x, 0, pick.group.position.z + 0.36);

      if (chosenIdx === 2) {
        waypoint = new THREE.Vector3(pick.group.position.x >= 0 ? 1.15 : -1.15, 0, -2.15);
        moveSpeed = isPhase2 || isPhase3 ? 1.85 : 1.52;
      } else if (isPhase2 || isPhase3 || Math.random() < 0.45) {
        const crossX = spawnPos.x < 0 ? 0.55 + Math.random() * 0.8 : -0.55 - Math.random() * 0.8;
        waypoint = new THREE.Vector3(crossX, 0, -0.45 - Math.random() * 0.55);
        moveSpeed = isPhase3 ? 2.02 : isPhase2 ? 1.86 : 1.55;
      } else {
        waypoint = null;
        moveSpeed = 1.48;
      }
    }

    state = 'telegraph';
    isRetreating = false;
    timer = 1.25;
    if (particles) {
      _tmpSpill.copy(spawnPos).setY(0.45);
      particles.spawnSootBurst(_tmpSpill, 10);
    }

    const nowMs = performance.now();
    if (nowMs - lastCreakMs >= 3800 && callbacks.onTelegraph) {
      lastCreakMs = nowMs;
      callbacks.onTelegraph(getStereoPan(spawnPos.x), 0.92);
    }
  }

  function beginStalk() {
    state = 'stalking';
    isRetreating = false;
    root.position.copy(spawnPos);
    const firstDest = waypoint || targetPos;
    currentYaw = Math.atan2(firstDest.x - spawnPos.x, firstDest.z - spawnPos.z);
    root.rotation.y = currentYaw;
    root.visible = true;
    rimLight.intensity = ACT2_RIM_INTENSITY;
    if (actions.stalk) actions.stalk.timeScale = THREE.MathUtils.clamp(moveSpeed / BASE_WALK_SPEED, 0.9, 1.75);
    playAction('stalk', 0.12, true);
    syncBoneHitZones();
  }

  // ONE CLEAN HIT = IMMEDIATE RETREAT across ALL hit zones (with strict isRetreating lock!)
  function onShotHit(shotDir, hitPoint, hitZone = 'torso') {
    if (!isShootableState()) return false;

    // Immediately lock retreating state so zero duplicate hits or gift/globe steals can occur during recoil!
    isRetreating = true;
    state = 'recoiling';
    recoilDir.set(shotDir.x, 0, shotDir.z).normalize();
    propsRefs.setGlobeThreatPulse(0);
    globeGrabProgress = 0;

    _tmpSpill.set(root.position.x, 0.85, root.position.z);
    if (bones.Hips) bones.Hips.getWorldPosition(_tmpSpill);

    if (hitZone === 'head') {
      // HEAD / HOOD (Critical): 0.35s snappy retreat, 4-5 coal, +2.0s breather bonus
      recoilDuration = 0.35;
      recoilPushSpeed = 5.0;
      pendingBreatherBonus = 2.0;
      if (actions.hit) actions.hit.timeScale = 1.85;
      physics.spawnSpilledCoal(_tmpSpill, 4 + Math.floor(Math.random() * 2));
    } else if (hitZone === 'limb') {
      // LIMBS (Arm/Leg): 0.50s stagger & retreat, 1-2 coal, shorter breather (-0.8s)
      recoilDuration = 0.50;
      recoilPushSpeed = 2.8;
      pendingBreatherBonus = -0.8;
      if (actions.hit) actions.hit.timeScale = 1.45;
      physics.spawnSpilledCoal(_tmpSpill, 1 + Math.floor(Math.random() * 2));
    } else {
      // TORSO / CHEST: 0.42s recoil & retreat, 2-3 coal, standard breather (+0.4s)
      recoilDuration = 0.42;
      recoilPushSpeed = 3.8;
      pendingBreatherBonus = 0.4;
      if (actions.hit) actions.hit.timeScale = 1.65;
      physics.spawnSpilledCoal(_tmpSpill, 2 + Math.floor(Math.random() * 2));
    }

    timer = recoilDuration;
    playAction('hit', 0.06, true);
    if (particles) particles.spawnFrostBurst(hitPoint, true);
    if (callbacks.onHit) callbacks.onHit(getStereoPan(root.position.x), hitZone, hitPoint);
    return true;
  }

  // =========================================================================
  // ACT 3 NATURAL CONTINUOUS SEQUENCE (NO POP-IN, NO CRAB-WALK, STARTLED TURN)
  // =========================================================================

  // Called ~0.65s after door smash: spawns hidden behind Christmas tree shadow (out of doorway view!)
  function spawnAct3BehindTree() {
    state = 'act3_emerge';
    isRetreating = false;
    decapitated = false;
    severedHeadEntry = null;
    mistBurstTimer = 0;
    act3WaypointIdx = 0;

    if (splitData) {
      splitData.thiefHeadAttached.visible = true;
      splitData.neckStumpCap.visible = false;
    }

    root.visible = true;
    rimLight.intensity = 0; // Intensity 0 in Act 3/4 (NEVER toggle light.visible!)
    shadowMat.opacity = 0.75;
    root.position.set(-0.88, 0, -2.72); // behind Christmas tree trunk / fireplace shadow
    const firstPt = ACT3_PATH[0];
    currentYaw = Math.atan2(firstPt.x - root.position.x, firstPt.z - root.position.z);
    root.rotation.y = currentYaw;
    if (actions.stalk) actions.stalk.timeScale = 0.85;
    playAction('stalk', 0.08, true);
  }

  // Called at Beat 2 (2.20s): continue smoothly from his current position around front of tree (ZERO teleport!)
  function startAct3Showcase() {
    if (state !== 'act3_emerge' && state !== 'act3_rush') {
      spawnAct3BehindTree();
    }
    state = 'act3_rush';
  }

  // Called at ~3.75s as Santa takes his first heavy step off threshold:
  // Thief halts, whips around startled toward Santa, and stumbles backward onto the decapitation rug mark!
  function triggerAct3Startle(santaWorldPos) {
    if (state === 'collapsed' || state === 'act3_startled') return;
    state = 'act3_startled';
    act3StartleTime = 0;
    act3StartleStart.copy(root.position);
    if (santaWorldPos) act3SantaPos.copy(santaWorldPos);

    if (actions.hit) actions.hit.timeScale = 0.78;
    playAction('hit', 0.08, true);
  }

  // Called at Beat 3 (~5.09s): True Geometry-Split Decapitation!
  function triggerDecapitation() {
    if (decapitated) return;
    decapitated = true;
    state = 'collapsed';

    _tmpSpill.set(root.position.x, 1.0, root.position.z);
    if (bones.Neck) bones.Neck.getWorldPosition(_tmpSpill);

    if (splitData) {
      const { headGroup, center, colliderRadius } = updatePreallocatedSeveredHead(splitData);

      splitData.thiefHeadAttached.visible = false;
      splitData.neckStumpCap.visible = true;

      const launchVel = new THREE.Vector3(-1.95, 1.38, 3.15);
      severedHeadEntry = physics.spawnSeveredHead(headGroup, center, launchVel, colliderRadius);
    }

    mistOrigin.copy(_tmpSpill);
    mistBurstTimer = 0.42;
    if (particles && particles.spawnDecapitationMist) {
      particles.spawnDecapitationMist(_tmpSpill, 18);
    } else if (particles) {
      particles.spawnSootBurst(_tmpSpill, 18);
    }
    _tmpSpill.set(root.position.x, 0.72, root.position.z);
    physics.spawnSpilledCoal(_tmpSpill, 5);

    playAction('death', 0.08, true);
  }

  function getShowcaseFocusPos() {
    if (bones.Head) {
      bones.Head.getWorldPosition(_tmpFocus);
      _tmpFocus.y = Math.max(0.88, _tmpFocus.y - 0.06);
      return _tmpFocus.clone();
    }
    return _tmpFocus.set(root.position.x, 1.05, root.position.z).clone();
  }

  function getSeveredHeadPos() {
    if (severedHeadEntry && severedHeadEntry.mesh) {
      return severedHeadEntry.mesh.position.clone();
    }
    return new THREE.Vector3(root.position.x - 0.6, 0.22, root.position.z + 0.75);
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

  function update(dt, gameTime, isPlayingAct2, cameraPos, santaWorldPos = null) {
    if (mixer && root.visible) {
      mixer.update(dt);
      if (isPlayingAct2) {
        syncBoneHitZones();
      }
    }

    // Track Act 2 rim light strictly via intensity (NEVER toggle light.visible — prevents shader recompilation!)
    const rimActive = isPlayingAct2 && root.visible;
    rimLight.intensity = rimActive ? ACT2_RIM_INTENSITY : 0;
    if (rimActive && cameraPos) {
      const dx = root.position.x - cameraPos.x;
      const dz = root.position.z - cameraPos.z;
      const len = Math.hypot(dx, dz) || 1;
      _tmpRimOffset.set((dx / len) * 0.52, 1.42, (dz / len) * 0.52);
      _tmpRimOffset.applyAxisAngle(WORLD_UP, -root.rotation.y);
      rimLight.position.copy(_tmpRimOffset);
    }

    if (mistBurstTimer > 0) {
      mistBurstTimer = Math.max(0, mistBurstTimer - dt);
      if (bones.Neck) bones.Neck.getWorldPosition(mistOrigin);
      if (particles && particles.spawnDecapitationMist && Math.random() < dt * 28) {
        particles.spawnDecapitationMist(mistOrigin, 4);
      }
    }

    // ACT 3: Continuous emergence behind tree -> curved velocity-aligned scurry to rug (zero crab-walking!)
    if (state === 'act3_emerge' || state === 'act3_rush') {
      const targetPt = ACT3_PATH[Math.min(act3WaypointIdx, ACT3_PATH.length - 1)];
      _tmpTo.subVectors(targetPt, root.position);
      _tmpTo.y = 0;
      const dist = _tmpTo.length();
      const speed = state === 'act3_emerge' ? 0.68 : 1.08;

      if (dist > 0.12) {
        _tmpTo.multiplyScalar(1 / dist);
        const step = Math.min(dist, speed * dt);
        root.position.x += _tmpTo.x * step;
        root.position.z += _tmpTo.z * step;
        // Strictly align facing to actual velocity vector (Math.atan2(vx, vz)) — ZERO sideways sliding!
        faceTowards(_tmpTo.x, _tmpTo.z, dt, 8.5);
        if (actions.stalk) {
          actions.stalk.timeScale = THREE.MathUtils.clamp((step / Math.max(dt, 1e-4)) / 0.92, 0.55, 1.45);
        }
      } else if (act3WaypointIdx < ACT3_PATH.length - 1) {
        act3WaypointIdx++;
      } else {
        // Reached rug edge just before Santa steps in: slow nervous crouch glance toward Snow Globe
        if (actions.stalk) actions.stalk.timeScale = 0.45;
        faceTowards(-0.15 - root.position.x, -1.55 - root.position.z, dt, 4.5);
      }
      return;
    }

    // ACT 3: Panicked startled turn & backward stumble toward decapitation mark as Santa strides in!
    if (state === 'act3_startled') {
      act3StartleTime += dt;
      if (santaWorldPos) act3SantaPos.copy(santaWorldPos);

      // Stumble backward smoothly onto ACT3_DECAP_MARK (1.05, 0, -1.05) over ~0.65s
      const u = Math.min(1, act3StartleTime / 0.65);
      const ease = 1 - Math.pow(1 - u, 2.2);
      root.position.lerpVectors(act3StartleStart, ACT3_DECAP_MARK, ease);
      root.position.y = 0;

      // Whip whole body sharply toward Santa's incoming stride so he clearly reacts in terror!
      const toSantaX = act3SantaPos.x - root.position.x;
      const toSantaZ = act3SantaPos.z - root.position.z;
      faceTowards(toSantaX, toSantaZ, dt, 10.5);

      // Add panicked upper-spine/head look-track straight at Santa's looming torso/axe!
      if (bones.Head) {
        root.updateMatrixWorld(true);
        bones.Head.getWorldPosition(_tmpHeadPos);
        const wantYaw = Math.atan2(act3SantaPos.x - _tmpHeadPos.x, act3SantaPos.z - _tmpHeadPos.z);
        bones.Head.getWorldQuaternion(_tmpHeadQuat);
        _tmpFwd.set(0, 0, 1).applyQuaternion(_tmpHeadQuat);
        const diff = wrapAnglePi(wantYaw - Math.atan2(_tmpFwd.x, _tmpFwd.z));
        if (bones.Spine2) applyWorldAxisTwist(bones.Spine2, WORLD_UP, diff * 0.25);
        if (bones.Neck) applyWorldAxisTwist(bones.Neck, WORLD_UP, diff * 0.35);
        applyWorldAxisTwist(bones.Head, WORLD_UP, diff * 0.40);
      }
      return;
    }

    if (state === 'collapsed') {
      shadowMat.opacity = Math.max(0.28, shadowMat.opacity - dt * 0.4);
      return;
    }

    if (!isPlayingAct2 || !rigReady) {
      root.visible = false;
      rimLight.intensity = 0;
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
      ambientCreakTimer -= dt;
      if (ambientCreakTimer <= 0 && timer > 0.9) {
        ambientCreakTimer = 2.6 + Math.random() * 3.0;
        if (callbacks.onTelegraph && Math.random() < 0.65) {
          callbacks.onTelegraph((Math.random() - 0.5) * 1.6, 0.34 + Math.random() * 0.18);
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
      _tmpTo.subVectors(dest, root.position);
      _tmpTo.y = 0;
      const dist = _tmpTo.length();

      if (dist > 0.20) {
        _tmpTo.multiplyScalar(1 / dist);
        root.position.x += _tmpTo.x * moveSpeed * dt;
        root.position.z += _tmpTo.z * moveSpeed * dt;
        faceTowards(_tmpTo.x, _tmpTo.z, dt, 10);
        if (actions.stalk) {
          actions.stalk.timeScale = THREE.MathUtils.clamp(moveSpeed / BASE_WALK_SPEED, 0.9, 1.75);
        }
      } else if (waypoint) {
        waypoint = null;
        moveSpeed = Math.min(2.15, moveSpeed + 0.16);
      } else {
        if (attackType === 'gift' && targetGiftIdx >= 0) {
          // Brief 0.95s gift-grab crouch telegraph so reloading players can still stop him!
          state = 'grabbing_gift';
          timer = 0.95;
          if (actions.stalk) actions.stalk.timeScale = 0.55;
          propsRefs.joltGlobe(0.12);
          if (propsRefs.rattleTreeNearGlobe) propsRefs.rattleTreeNearGlobe(0.65);
        } else {
          state = 'grabbing_globe';
          timer = 3.2;
          globeGrabProgress = 0;
          if (actions.stalk) actions.stalk.timeScale = 0.60;
          propsRefs.setGlobeThreatPulse(1.0);
          propsRefs.joltGlobe(0.24);
          if (propsRefs.rattleTreeNearGlobe) propsRefs.rattleTreeNearGlobe(1.0);
        }
      }
      return;
    }

    if (state === 'grabbing_gift') {
      timer -= dt;
      faceTowards(targetPos.x - root.position.x, targetPos.z - root.position.z, dt, 8);
      if (timer <= 0) {
        propsRefs.stealGift(targetGiftIdx);
        propsRefs.joltGlobe(0.22);
        if (propsRefs.rattleTreeNearGlobe) propsRefs.rattleTreeNearGlobe(0.95);
        if (callbacks.onGiftStolen) callbacks.onGiftStolen(getStereoPan(root.position.x));
        root.visible = false;
        rimLight.intensity = 0;
        scheduleNextAttack(gameTime, 1.2);
      }
      return;
    }

    if (state === 'grabbing_globe') {
      timer -= dt;
      globeGrabProgress = 1 - Math.max(0, timer) / 3.2;
      faceTowards(0 - root.position.x, -1.62 - root.position.z, dt, 8);
      if (Math.random() < dt * 2.5) {
        propsRefs.joltGlobe(0.12);
        if (propsRefs.rattleTreeNearGlobe) propsRefs.rattleTreeNearGlobe(0.5);
      }
      if (timer <= 0) {
        state = 'dormant';
        globeGrabProgress = 0;
        root.visible = false;
        rimLight.intensity = 0;
        propsRefs.setGlobeThreatPulse(0);
        if (callbacks.onGlobeStolen) callbacks.onGlobeStolen();
      }
      return;
    }

    if (state === 'recoiling') {
      timer -= dt;
      const u = 1 - Math.max(0, timer) / Math.max(0.05, recoilDuration);
      const push = recoilPushSpeed * Math.max(0, 1 - u * 1.15);
      root.position.x = THREE.MathUtils.clamp(root.position.x + recoilDir.x * push * dt, -3.75, 3.75);
      root.position.z = THREE.MathUtils.clamp(root.position.z + recoilDir.z * push * dt, -2.85, 1.95);
      if (timer <= 0) {
        // Immediate 1-hit dismissal into shadow!
        root.visible = false;
        rimLight.intensity = 0;
        if (actions.stalk) actions.stalk.timeScale = 1.25;
        scheduleNextAttack(gameTime, pendingBreatherBonus);
      }
    }
  }

  function reset() {
    state = 'dormant';
    timer = 0;
    isRetreating = false;
    pendingBreatherBonus = 0;
    waypoint = null;
    lastSpawnIdx = -1;
    prevSpawnIdx = -1;
    lastCreakMs = -9999;
    ambientCreakTimer = 4.2;
    globeGrabProgress = 0;
    decapitated = false;
    severedHeadEntry = null;
    mistBurstTimer = 0;
    currentYaw = 0;
    act3WaypointIdx = 0;
    act3StartleTime = 0;

    root.visible = false;
    rimLight.intensity = 0;
    root.rotation.set(0, 0, 0);
    shadowMat.opacity = 0.75;

    if (splitData) {
      splitData.thiefHeadAttached.visible = true;
      splitData.neckStumpCap.visible = false;
      splitData.severedHeadGroup.visible = false;
      if (!splitData.severedHeadGroup.parent) scene.add(splitData.severedHeadGroup);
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

  // Expose pre-allocated decapitation meshes for upfront behind-ENTER shader warmup
  function setWarmupVisible(on) {
    root.visible = on;
    rimLight.intensity = on ? ACT2_RIM_INTENSITY : 0;
    if (splitData) {
      splitData.thiefHeadAttached.visible = true;
      splitData.neckStumpCap.visible = on;
      splitData.severedHeadGroup.visible = on;
      if (on) {
        splitData.severedHeadGroup.position.set(0.35, 1.0, -1.6);
      }
    }
  }

  return {
    preloadPromise,
    root,
    setWarmupVisible,
    raycastHit,
    onShotHit,
    spawnAct3BehindTree,
    startAct3Showcase,
    triggerAct3Startle,
    triggerDecapitation,
    getShowcaseFocusPos,
    getSeveredHeadPos,
    getGlobeThreatProgress: () => (state === 'grabbing_globe' ? globeGrabProgress : 0),
    getDiagnostics,
    isShootable: isShootableState,
    update,
    reset
  };
}
