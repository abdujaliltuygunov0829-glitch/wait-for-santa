// Shared Mixamo FBX & GLB Asset Loader + Normalization Helpers
// Two-stage loading for fast mobile cold-start:
//   - Stage A (before ENTER): Thief rig + stalk/hit/death clips (~2.8 MB)
//   - Stage B (background during Acts 1-2, or awaited on ?t=85 / key 9): Santa rig + 4 clips + axe.glb (~7.7 MB)

import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const BASE = import.meta.env.BASE_URL || './';
const fbxLoader = new FBXLoader();
const gltfLoader = new GLTFLoader();

export function modelUrl(filename) {
  return `${BASE}models/${filename}`;
}

// =========================================================================
// FLEXIBLE BONE LOOKUP (handles mixamorig:RightHand, mixamorigRightHand, etc.)
// =========================================================================
function normalizeBoneKey(name) {
  return String(name || '')
    .replace(/^.*\|/, '')
    .replace(/^mixamorig[\d]*:?/i, '')
    .replace(/[^a-zA-Z0-9_]/g, '')
    .toLowerCase();
}

export function findBone(root, suffix) {
  const target = normalizeBoneKey(suffix);
  let exact = null;
  let endsWithMatch = null;

  root.traverse((obj) => {
    if (!obj.isBone) return;
    const key = normalizeBoneKey(obj.name);
    if (key === target) {
      exact = obj;
    } else if (!endsWithMatch && key.endsWith(target)) {
      endsWithMatch = obj;
    }
  });
  return exact || endsWithMatch;
}

const STANDARD_BONE_KEYS = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'HeadTop_End',
  'RightHand',
  'LeftHand',
  'RightShoulder',
  'LeftShoulder'
];

export function resolveStandardBones(root, label = 'Rig') {
  const bones = {};
  const summary = {};
  for (const key of STANDARD_BONE_KEYS) {
    const b = findBone(root, key);
    bones[key] = b || null;
    if (b) summary[key] = b.name;
  }
  console.info(`[wait-for-santa] Resolved ${label} bones:`, summary);
  return bones;
}

// =========================================================================
// MATERIAL POLISH (Matte Horror PBR — No Plastic Phong Sheen!)
// =========================================================================
function polishCharacterMaterial(mat, opts = {}) {
  if (!mat) return mat;
  const { roughness = 0.85, metalness = 0.04, side = THREE.FrontSide } = opts;

  const map = mat.map || null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    map.needsUpdate = true;
  }
  const normalMap = mat.normalMap || null;
  const aoMap = mat.aoMap || null;

  const std = new THREE.MeshStandardMaterial({
    name: mat.name || 'CharacterMat',
    color: new THREE.Color('#ffffff'),
    map,
    normalMap,
    aoMap,
    roughness,
    metalness,
    side
  });

  if (mat.transparent) {
    std.transparent = true;
    std.opacity = mat.opacity;
  }
  if (mat.alphaTest > 0) {
    std.alphaTest = mat.alphaTest;
  }

  return std;
}

// =========================================================================
// AUTO-SCALE RIG BY REAL BOX3 BOUNDS + GROUND BOOTS STRICTLY AT Y = 0.00
// =========================================================================
export function normalizeMixamoRig(fbxGroup, targetHeightMeters, opts = {}) {
  const { label = 'Rig', roughness = 0.85, metalness = 0.04 } = opts;

  fbxGroup.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(fbxGroup);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  const safeHeight = Math.max(0.001, rawSize.y);
  const uniformScale = targetHeightMeters / safeHeight;
  fbxGroup.scale.multiplyScalar(uniformScale);
  fbxGroup.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(fbxGroup);
  // Ground boot bottoms strictly at local y = 0.00 and center X/Z gently around 0
  fbxGroup.position.y -= scaledBox.min.y;
  fbxGroup.position.x -= (scaledBox.min.x + scaledBox.max.x) * 0.5;
  fbxGroup.position.z -= (scaledBox.min.z + scaledBox.max.z) * 0.5;
  fbxGroup.updateMatrixWorld(true);

  const meshes = [];
  fbxGroup.traverse((obj) => {
    if (obj.isMesh || obj.isSkinnedMesh) {
      obj.frustumCulled = false; // Prevent disappearing close-up skinned characters!
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => polishCharacterMaterial(m, { roughness, metalness }));
      } else if (obj.material) {
        obj.material = polishCharacterMaterial(obj.material, { roughness, metalness });
      }
      meshes.push(obj);
    }
  });

  const rigRoot = new THREE.Group();
  rigRoot.name = `${label}NormalizedRoot`;
  rigRoot.add(fbxGroup);
  rigRoot.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(rigRoot);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);
  console.info(
    `[wait-for-santa] Normalized ${label}: rawH=${rawSize.y.toFixed(3)} -> scale=${uniformScale.toFixed(4)} -> finalH=${finalSize.y.toFixed(3)}m, minY=${finalBox.min.y.toFixed(4)}`
  );

  return {
    rigRoot,
    fbxGroup,
    meshes,
    uniformScale,
    finalHeight: finalSize.y
  };
}

// =========================================================================
// CLEAN ANIMATION CLIP SANITIZER (prefix matching + zero horizontal Hips drift)
// =========================================================================
export function sanitizeClipForRig(rawClip, rigRoot, clipName, opts = {}) {
  const { lockRootXZ = true } = opts;
  if (!rawClip) return null;

  // Build normalized-key -> actual bone name lookup on the target rig
  const boneNameByKey = new Map();
  rigRoot.traverse((obj) => {
    if (obj.isBone) {
      boneNameByKey.set(normalizeBoneKey(obj.name), obj.name);
    }
  });

  const cleanTracks = [];
  for (const track of rawClip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;
    const rawNode = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);

    // Drop noisy .scale tracks (Mixamo scale keys can distort attached props)
    if (prop === 'scale') continue;

    const normKey = normalizeBoneKey(rawNode);
    const resolvedBoneName = boneNameByKey.get(normKey);
    if (!resolvedBoneName) continue;

    const cloned = track.clone();
    cloned.name = `${resolvedBoneName}.${prop}`;

    // Lock horizontal X/Z drift on Hips.position while preserving Y vertical bounce/drop!
    if (prop === 'position' && normKey === 'hips' && lockRootXZ) {
      const vals = cloned.values;
      for (let i = 0; i < vals.length; i += 3) {
        vals[i] = 0;     // Zero X horizontal drift
        // vals[i + 1] preserved (vertical bob / crouch / death collapse drop!)
        vals[i + 2] = 0; // Zero Z horizontal drift
      }
    }

    cleanTracks.push(cloned);
  }

  return new THREE.AnimationClip(clipName || rawClip.name, rawClip.duration, cleanTracks);
}

// =========================================================================
// TWO-STAGE ASSET LOADING (Stage A: Thief | Stage B: Santa + Axe)
// =========================================================================
const loadStatus = {
  stageA: 'pending',
  stageB: 'pending'
};

let stageAPromise = null;
let stageBPromise = null;
let stageAData = null;
let stageBData = null;

const TOTAL_MODEL_FILES = 10; // 4 Stage A (Thief) + 6 Stage B (Santa + axe)
let loadedModelFiles = 0;
let progressListener = null;

export function setModelLoadProgressListener(fn) {
  progressListener = fn;
}

function notifyFileLoaded() {
  loadedModelFiles = Math.min(TOTAL_MODEL_FILES, loadedModelFiles + 1);
  if (progressListener) progressListener(loadedModelFiles, TOTAL_MODEL_FILES);
}

async function loadFBXFile(filename) {
  const res = await fbxLoader.loadAsync(modelUrl(filename));
  notifyFileLoaded();
  return res;
}

async function loadGLBFile(filename) {
  const res = await gltfLoader.loadAsync(modelUrl(filename));
  notifyFileLoaded();
  return res;
}

export function loadStageA() {
  if (stageAPromise) return stageAPromise;
  loadStatus.stageA = 'loading';
  stageAPromise = Promise.all([
    loadFBXFile('thief.fbx'),
    loadFBXFile('thief_stalk.fbx'),
    loadFBXFile('thief_hit.fbx'),
    loadFBXFile('thief_death.fbx')
  ])
    .then(([thiefFbx, stalkFbx, hitFbx, deathFbx]) => {
      stageAData = {
        thiefFbx,
        clips: {
          stalk: stalkFbx.animations?.[0] || null,
          hit: hitFbx.animations?.[0] || null,
          death: deathFbx.animations?.[0] || null
        }
      };
      loadStatus.stageA = 'ready';
      console.info('[wait-for-santa] Stage A ready (Thief rig + 3 animations)');
      return stageAData;
    })
    .catch((err) => {
      loadStatus.stageA = 'error';
      console.error('[wait-for-santa] Stage A load failed:', err);
      throw err;
    });
  return stageAPromise;
}

// Yield cleanly to the browser between heavy FBX/GLB parses so main thread never stutters during gameplay
function yieldToFrame() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export function loadStageB() {
  if (stageBPromise) return stageBPromise;
  loadStatus.stageB = 'loading';
  stageBPromise = (async () => {
    try {
      // Load & parse Stage B assets SEQUENTIALLY with idle yields between files (zero burst hitch!)
      const santaFbx = await loadFBXFile('santa.fbx');
      await yieldToFrame();
      const idleFbx = await loadFBXFile('santa_idle.fbx');
      await yieldToFrame();
      const walkFbx = await loadFBXFile('santa_walk.fbx');
      await yieldToFrame();
      const chopFbx = await loadFBXFile('santa_chop.fbx');
      await yieldToFrame();
      const lungeFbx = await loadFBXFile('santa_lunge.fbx');
      await yieldToFrame();
      const axeGltf = await loadGLBFile('axe.glb');
      await yieldToFrame();

      stageBData = {
        santaFbx,
        clips: {
          idle: idleFbx.animations?.[0] || null,
          walk: walkFbx.animations?.[0] || null,
          chop: chopFbx.animations?.[0] || null,
          lunge: lungeFbx.animations?.[0] || null
        },
        axeGltf
      };
      loadStatus.stageB = 'ready';
      console.info('[wait-for-santa] Stage B ready (sequential load: Santa rig + 4 animations + axe.glb)');
      return stageBData;
    } catch (err) {
      loadStatus.stageB = 'error';
      console.error('[wait-for-santa] Stage B load failed:', err);
      throw err;
    }
  })();
  return stageBPromise;
}

export function getStageAData() {
  return stageAData;
}

export function getStageBData() {
  return stageBData;
}

export function getLoadStatus() {
  return { ...loadStatus };
}
