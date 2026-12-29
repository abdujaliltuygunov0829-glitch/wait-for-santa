// Real 3D Rigged Mixamo Zombie Santa + Attached Bloody Axe (axe.glb) + 15-Second Cinematic Climax
// Strictly ZERO 2D cutout planes and ZERO primitive body shapes!
// - Loads santa.fbx + santa_idle/walk/chop/lunge.fbx + axe.glb via Stage B background preload
// - Auto-scales Santa to 1.88m with boots grounded at y = 0.00
// - Attaches axe.glb to Santa's RightHand bone using verified handle grip (-0.83, -3.89, -0.38)
//   and world-scale compensated 0.92m total length
// - Runs the exact ~14.8s real-time 3D sequence: Heroic Door Smash -> Thief Showcase ->
//   Stride & Axe Decapitation -> 2.0s Dead Silence -> Slow 180° Kira Head-Turn & Evil Laugh
//   (with AnalyserNode bone shudder!) -> Snap Upright & Sprint Lunge -> Blackout -> True Ending.

import * as THREE from 'three';
import {
  loadStageB,
  normalizeMixamoRig,
  resolveStandardBones,
  sanitizeClipForRig
} from './modelLoader.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _parentWorldQ = new THREE.Quaternion();
const _localAxis = new THREE.Vector3();
const _deltaQ = new THREE.Quaternion();
const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpV3 = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpQ1 = new THREE.Quaternion();

// Rotates a bone around a world-space axis cleanly on top of AnimationMixer output (gimbal-free!)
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

function attachAxeToRightHand(axeGltf, rightHandBone) {
  if (!axeGltf || !rightHandBone) return null;

  const axeScene = axeGltf.scene;
  axeScene.traverse((obj) => {
    if (obj.isMesh) {
      obj.frustumCulled = false;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
        // Preserve embedded baseColor, normal, ao, metallicRoughness maps with crisp steel catchlight
        if (typeof m.metalness === 'number') m.metalness = Math.min(0.85, Math.max(m.metalness, 0.25));
        if (typeof m.roughness === 'number') m.roughness = Math.min(0.72, m.roughness);
        m.needsUpdate = true;
      });
    }
  });

  // Verified axe.glb geometry (after Node[0] -90deg X rotation):
  //   handle along +Y, length = 17.09 raw units, cutting edge along +X, flat faces along +-Z,
  //   lower-third clenched fist grip centered at (-0.83, -3.89, -0.38).
  const axePivot = new THREE.Group();
  axePivot.name = 'BloodyAxeHandPivot';
  axeScene.position.set(0.83, 3.89, 0.38);
  axePivot.add(axeScene);

  // Compute exact scale so total axe length = ~0.92m in world space regardless of rig scale!
  rightHandBone.updateMatrixWorld(true);
  const rhWorldScale = new THREE.Vector3(1, 1, 1);
  rightHandBone.getWorldScale(rhWorldScale);
  const parentScale = Math.max(0.001, (rhWorldScale.x + rhWorldScale.y + rhWorldScale.z) / 3);
  const TARGET_AXE_METERS = 0.92;
  const RAW_AXE_LENGTH = 17.09;
  const axeScale = TARGET_AXE_METERS / (RAW_AXE_LENGTH * parentScale);
  axePivot.scale.setScalar(axeScale);

  // Orient axe in RightHand local frame with +32 deg diagonal forward-upward pitch:
  //   - Eliminates horizontal baton carry across hip in Breathing Idle (handle pitches diagonally up-forward!)
  //   - Keeps upright menacing carry in Iv Pole Walk
  //   - Sweeps blade cleanly through crouched Thief neck/shoulder height (~0.98m) at ~39% of Chop!
  const pitchRad = THREE.MathUtils.degToRad(32);
  const xAxe = new THREE.Vector3(Math.sin(pitchRad), Math.cos(pitchRad), 0).normalize();
  const yAxe = new THREE.Vector3(Math.cos(pitchRad), -Math.sin(pitchRad), 0).normalize();
  const zAxe = new THREE.Vector3().crossVectors(xAxe, yAxe).normalize(); // (0, 0, -1), det = +1
  const handBasis = new THREE.Matrix4().makeBasis(xAxe, yAxe, zAxe);
  axePivot.quaternion.setFromRotationMatrix(handBasis);

  // Seat wooden handle squarely inside clenched palm between Thumb1 & Middle1 (zero wrist gap!)
  axePivot.position.set(0.014, 0.046, 0.003);

  rightHandBone.add(axePivot);
  rightHandBone.updateMatrixWorld(true);
  const axeWorldQ = new THREE.Quaternion();
  axePivot.getWorldQuaternion(axeWorldQ);
  const handleWorld = new THREE.Vector3(0, 1, 0).applyQuaternion(axeWorldQ);
  const bladeWorld = new THREE.Vector3(1, 0, 0).applyQuaternion(axeWorldQ);
  console.info(
    `[wait-for-santa] Attached axe.glb to ${rightHandBone.name}: parentScale=${parentScale.toFixed(4)}, axeScale=${axeScale.toFixed(5)} (~${TARGET_AXE_METERS}m), handleWorld=[${handleWorld.toArray().map((n) => n.toFixed(2)).join(',')}], bladeWorld=[${bladeWorld.toArray().map((n) => n.toFixed(2)).join(',')}]`
  );
  return axePivot;
}

export function createSantaClimax(scene, callbacks = {}) {
  const root = new THREE.Group();
  root.name = 'ZombieSanta3DRig';
  root.visible = false;
  scene.add(root);

  let rigRoot = null;
  let bones = {};
  let mixer = null;
  let actions = {};
  let activeAction = null;
  let axePivot = null;
  let rigReady = false;
  let stageBPromise = null;

  function ensureLoaded() {
    if (stageBPromise) return stageBPromise;
    stageBPromise = loadStageB().then(({ santaFbx, clips, axeGltf }) => {
      const norm = normalizeMixamoRig(santaFbx, 1.88, {
        label: 'ZombieSanta',
        roughness: 0.84,
        metalness: 0.04
      });
      rigRoot = norm.rigRoot;
      root.add(rigRoot);

      bones = resolveStandardBones(rigRoot, 'ZombieSanta');
      if (bones.RightHand) {
        axePivot = attachAxeToRightHand(axeGltf, bones.RightHand);
      }

      mixer = new THREE.AnimationMixer(rigRoot);
      const idleClip = sanitizeClipForRig(clips.idle, rigRoot, 'santa_idle', { lockRootXZ: true });
      const walkClip = sanitizeClipForRig(clips.walk, rigRoot, 'santa_walk', { lockRootXZ: true });
      const chopClip = sanitizeClipForRig(clips.chop, rigRoot, 'santa_chop', { lockRootXZ: true });
      const lungeClip = sanitizeClipForRig(clips.lunge, rigRoot, 'santa_lunge', { lockRootXZ: true });

      if (idleClip) {
        actions.idle = mixer.clipAction(idleClip);
        actions.idle.setLoop(THREE.LoopRepeat, Infinity);
      }
      if (walkClip) {
        actions.walk = mixer.clipAction(walkClip);
        actions.walk.setLoop(THREE.LoopRepeat, Infinity);
        actions.walk.timeScale = 1.32;
      }
      if (chopClip) {
        actions.chop = mixer.clipAction(chopClip);
        actions.chop.setLoop(THREE.LoopOnce, 1);
        actions.chop.clampWhenFinished = true;
        actions.chop.timeScale = 1.48; // 40% strike peak (~0.91s raw) hits ~0.61s after chop start!
      }
      if (lungeClip) {
        actions.lunge = mixer.clipAction(lungeClip);
        actions.lunge.setLoop(THREE.LoopRepeat, Infinity);
        actions.lunge.timeScale = 1.25;
      }

      rigReady = true;
      playAction('idle', 0, true);
      return true;
    });
    return stageBPromise;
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
  // ~14.8-SECOND REAL-TIME 3D CINEMATIC TIMELINE
  // =========================================================================
  let active = false;
  let seqTime = 0;

  let fDoorSmash = false;
  let fThiefBehindTree = false;
  let fThiefShowcase = false;
  let fThiefStartle = false;
  let fWalkStarted = false;
  let fChopStarted = false;
  let fAxeChop = false;
  let fSilence = false;
  let fBoneCrack = false;
  let fEvilLaugh = false;
  let fZombieSnap = false;
  let fCutBlack = false;
  let fTrueEnding = false;

  let underLightStrength = 0;
  let strobeLightMultiplier = 1.0;
  let blackoutCutAt = -1;

  // Spatial staging coordinates:
  //   Right doorway at (4.4, 0, -1.05), Thief on rug at (1.05, 0, -1.05).
  //   Santa stops ~0.28m closer & slightly side-on at (1.62, 0, -1.18) so swinging blade arc crosses neck/shoulders!
  const thresholdPos = new THREE.Vector3(4.32, 0, -1.05);
  const chopStandPos = new THREE.Vector3(1.62, 0, -1.18);
  const lungeStartPos = new THREE.Vector3();
  const faceWorldPos = new THREE.Vector3();

  // Facing angles (Mixamo rig faces local +Z):
  const YAW_INTO_ROOM = -Math.PI * 0.5;
  const YAW_CHOP_SIDEON = Math.atan2(1.05 - 1.62, -1.05 - -1.18); // ~-1.35 rad facing Thief neck cleanly!
  const YAW_SILENCE_AWAY = -2.92;

  function start() {
    active = true;
    seqTime = 0;
    fDoorSmash = false;
    fThiefBehindTree = false;
    fThiefShowcase = false;
    fThiefStartle = false;
    fWalkStarted = false;
    fChopStarted = false;
    fAxeChop = false;
    fSilence = false;
    fBoneCrack = false;
    fEvilLaugh = false;
    fZombieSnap = false;
    fCutBlack = false;
    fTrueEnding = false;

    underLightStrength = 0;
    strobeLightMultiplier = 1.0;
    blackoutCutAt = -1;

    root.visible = true;
    root.position.copy(thresholdPos);
    root.rotation.set(0, YAW_INTO_ROOM, 0);

    if (mixer) {
      mixer.stopAllAction();
      activeAction = null;
      playAction('idle', 0, true);
    }

    document.body.classList.add('hide-cursor');
  }

  function getFaceWorldPos() {
    if (bones.Head) {
      bones.Head.getWorldPosition(faceWorldPos);
      // Slight lift to nose/eyes level above Head joint
      faceWorldPos.y += 0.08;
      return faceWorldPos;
    }
    faceWorldPos.set(root.position.x, 1.66, root.position.z);
    return faceWorldPos;
  }

  function getSubPhase() {
    if (!active) return 'idle';
    if (fCutBlack) return 'blackout';
    if (seqTime < 6.2) return 'heroic';
    if (seqTime < 8.2) return 'silence';
    if (seqTime < 11.8) return 'grin';
    if (seqTime < 13.6) return 'zombie';
    return 'blackout';
  }

  function getDiagnostics() {
    return {
      ready: rigReady,
      rightHand: bones.RightHand ? bones.RightHand.name : 'pending',
      head: bones.Head ? bones.Head.name : 'pending',
      neck: bones.Neck ? bones.Neck.name : 'pending',
      hasAxe: !!axePivot
    };
  }

  function update(dt, playerCam, gun, thief, getLaughEnergy, onStandProgress) {
    if (!active) return;
    seqTime += dt;

    // 1. CRITICAL: Update AnimationMixer FIRST every frame before applying procedural bone twists!
    if (mixer && rigReady) {
      mixer.update(dt);
    }

    const camPos = playerCam.camera.position;

    // =====================================================================
    // BEAT 1 (0.00 - 2.20s): HEROIC DOOR SMASH & STAND UP FROM PILLOW FORT
    // =====================================================================
    if (seqTime < 2.20) {
      if (!fDoorSmash) {
        fDoorSmash = true;
        if (callbacks.onDoorSmash) callbacks.onDoorSmash();
      }
      // Spawn Thief behind the Christmas tree shadow while player rises & looks toward right doorway (zero pop-in!)
      if (seqTime >= 0.65 && !fThiefBehindTree) {
        fThiefBehindTree = true;
        if (callbacks.onThiefSpawnBehindTree) callbacks.onThiefSpawnBehindTree();
      }
      root.visible = true;
      root.position.copy(thresholdPos);
      root.rotation.y = YAW_INTO_ROOM;
      playAction('idle', 0.15);

      const standU = Math.max(0, Math.min(1, (seqTime - 0.25) / 1.55));
      playerCam.setStandUpProgress(standU);
      gun.setLoweredProgress(standU * 0.85);
      if (onStandProgress) onStandProgress(standU);
      playerCam.setCinematicFov(62);
      // Frame the blazing backlit doorway with Santa's towering silhouette pausing in the threshold
      _tmpLook.set(4.15, 1.32, -1.05);
      playerCam.setCinematicLookAt(_tmpLook, 3.8);
      return;
    }

    // =====================================================================
    // BEAT 2 (2.20 - 4.20s): CLEAR LOOK AT THE REAL 3D CHIMNEY THIEF
    // =====================================================================
    if (seqTime < 4.20) {
      playerCam.setStandUpProgress(1.0);
      gun.setLoweredProgress(1.0);
      if (onStandProgress) onStandProgress(1.0);

      if (!fThiefShowcase) {
        fThiefShowcase = true;
        if (callbacks.onThiefShowcase) callbacks.onThiefShowcase();
      }

      // Begin Santa's heavy stride out of the threshold at 3.70s -> startle Thief into turning & stumbling!
      if (seqTime >= 3.70) {
        if (!fWalkStarted) {
          fWalkStarted = true;
          playAction('walk', 0.18);
        }
        if (!fThiefStartle) {
          fThiefStartle = true;
          if (callbacks.onThiefStartle) callbacks.onThiefStartle(root.position);
        }
        const walkU = Math.min(1, (seqTime - 3.70) / 0.88);
        root.position.lerpVectors(thresholdPos, chopStandPos, walkU);
        root.position.y = 0;
        root.rotation.y = YAW_INTO_ROOM;
      }

      const u = (seqTime - 2.20) / 2.00;
      playerCam.setCinematicFov(62 - u * 14); // 62° -> 48° gentle push
      playerCam.setCinematicLookAt(thief.getShowcaseFocusPos(), 4.5);
      return;
    }

    // =====================================================================
    // BEAT 3 (4.20 - 6.20s): HEAVY STRIDE & REAL AXE DECAPITATION
    // =====================================================================
    if (seqTime < 6.20) {
      if (!fWalkStarted) {
        fWalkStarted = true;
        playAction('walk', 0.18);
      }

      const walkU = Math.min(1, (seqTime - 3.70) / 0.88);
      root.position.lerpVectors(thresholdPos, chopStandPos, walkU);
      root.position.y = 0;
      root.rotation.y = THREE.MathUtils.lerp(YAW_INTO_ROOM, YAW_CHOP_SIDEON, walkU);

      // Plant feet right beside Thief at 4.50s -> crossfade cleanly into Standing Melee Attack Downward!
      if (seqTime >= 4.50 && !fChopStarted) {
        fChopStarted = true;
        playAction('chop', 0.14, true);
      }

      // Blade-crossing strike frame (~39% of 2.267s clip at 1.48x = ~0.59s -> seqTime ~ 5.09s)
      if (seqTime >= 5.09 && !fAxeChop) {
        fAxeChop = true;
        if (callbacks.onAxeChop) callbacks.onAxeChop();
      }

      playerCam.setCinematicFov(48);
      if (fAxeChop) {
        // Track camera smoothly down onto the real severed hooded head tumbling past gifts onto foreground rug!
        const headTrack = thief.getSeveredHeadPos();
        headTrack.y = Math.max(0.22, Math.min(0.85, headTrack.y + 0.10));
        playerCam.setCinematicLookAt(headTrack, 4.8);
      } else {
        // Frame Santa swinging the bloody axe squarely across Thief's neck/shoulder line
        _tmpLook.set(1.36, 1.15, -1.10);
        playerCam.setCinematicLookAt(_tmpLook, 5.2);
      }
      return;
    }

    // =====================================================================
    // BEAT 4 (6.20 - 8.20s): 2.0s DEAD-SILENT RELIEF PAUSE
    // =====================================================================
    if (seqTime < 8.20) {
      if (!fSilence) {
        fSilence = true;
        playAction('idle', 0.26);
        if (callbacks.onSilenceStart) callbacks.onSilenceStart();
      }

      // Turn Santa's body slightly away/side-on toward the fallen Thief so player sees broad backlit shoulders
      const settleU = Math.min(1, (seqTime - 6.20) / 1.15);
      const easeSettle = settleU * settleU * (3 - 2 * settleU);
      root.position.copy(chopStandPos);
      root.rotation.y = THREE.MathUtils.lerp(YAW_CHOP_SIDEON, YAW_SILENCE_AWAY, easeSettle);

      playerCam.setCinematicFov(48);
      // Glide smoothly up onto Santa's massive backlit shoulders heaving slowly in dead silence
      _tmpLook.set(root.position.x, 1.54, root.position.z);
      playerCam.setCinematicLookAt(_tmpLook, 3.0);
      return;
    }

    // =====================================================================
    // BEAT 5 (8.20 - 11.80s): SLOW 180° TWIST, KIRA HEAD TILT & EVIL LAUGH
    // =====================================================================
    if (seqTime < 11.80) {
      if (!fBoneCrack) {
        fBoneCrack = true;
        if (callbacks.onBoneCrack) callbacks.onBoneCrack();
      }
      if (seqTime >= 8.58 && !fEvilLaugh) {
        fEvilLaugh = true;
        if (callbacks.onEvilLaughStart) callbacks.onEvilLaughStart();
      }

      const local = seqTime - 8.20; // 0.0 .. 3.60s
      root.position.copy(chopStandPos);
      // Keep shoulders mostly turned away toward the fallen body for maximum anatomical discomfort!
      root.rotation.y = YAW_SILENCE_AWAY;
      root.updateMatrixWorld(true);

      // Slow eerie ~0.92s twist ease
      const twistT = Math.min(1, local / 0.92);
      const twistEase = twistT * twistT * (3 - 2 * twistT);

      // Live AnalyserNode RMS amplitude from evil-laugh.mp3 drives trembling bone shudders!
      const laughEnergy = getLaughEnergy ? getLaughEnergy() : 0;

      if (bones.Head) {
        // Compute exact world yaw needed so Santa's Head +Z face normal points straight at camera.position!
        bones.Head.getWorldPosition(_tmpV1);
        const desiredYaw = Math.atan2(camPos.x - _tmpV1.x, camPos.z - _tmpV1.z);

        bones.Head.getWorldQuaternion(_tmpQ1);
        _tmpV2.set(0, 0, 1).applyQuaternion(_tmpQ1);
        const currentHeadYaw = Math.atan2(_tmpV2.x, _tmpV2.z);

        const totalNeededYaw = wrapAnglePi(desiredYaw - currentHeadYaw);
        const appliedTotalYaw = totalNeededYaw * twistEase;

        // Distribute twist across Spine2 (~14%), Neck (~28%), and Head (~58%) + laugh shudder impulses
        const shudderSpine = Math.sin(seqTime * 29) * laughEnergy * 0.045;
        const shudderNeck = Math.cos(seqTime * 34) * laughEnergy * 0.065;
        const shudderHeadYaw = Math.sin(seqTime * 38) * laughEnergy * 0.075;
        const shudderHeadRoll = Math.cos(seqTime * 31) * laughEnergy * 0.11;
        const shudderHeadPitch = Math.sin(seqTime * 42) * laughEnergy * 0.06;

        if (bones.Spine2) {
          applyWorldAxisTwist(bones.Spine2, WORLD_UP, appliedTotalYaw * 0.14 + shudderSpine);
        }
        if (bones.Neck) {
          applyWorldAxisTwist(bones.Neck, WORLD_UP, appliedTotalYaw * 0.28 + shudderNeck);
        }

        // Apply remaining exact yaw on Head so face points dead-on at the player's camera!
        bones.Head.getWorldQuaternion(_tmpQ1);
        _tmpV2.set(0, 0, 1).applyQuaternion(_tmpQ1);
        const afterNeckYaw = Math.atan2(_tmpV2.x, _tmpV2.z);
        const headRemainingYaw = wrapAnglePi(desiredYaw - afterNeckYaw) * twistEase;
        applyWorldAxisTwist(bones.Head, WORLD_UP, headRemainingYaw + shudderHeadYaw);

        // Apply ~16° Kira-style unhinged sideways head roll around face-to-camera axis + laugh pitch shudder
        bones.Head.getWorldPosition(_tmpV1);
        const toCamDir = _tmpV2.subVectors(camPos, _tmpV1).normalize();
        const kiraRollRad = THREE.MathUtils.degToRad(16) * twistEase + shudderHeadRoll;
        applyWorldAxisTwist(bones.Head, toCamDir, kiraRollRad);

        // Subtle upward/downward manic pitch shudder perpendicular to camera vector
        _tmpV3.crossVectors(WORLD_UP, toCamDir).normalize();
        applyWorldAxisTwist(bones.Head, _tmpV3, -0.05 * twistEase + shudderHeadPitch);
      }

      // Fade ON moody icy slate-blue upward under-light illuminating dark eye sockets, bloody mouth & crimson coat
      underLightStrength = Math.min(1.0, local / 1.05) * (0.94 + laughEnergy * 0.18);

      // Tighter (~15% closer) Kira close-up zoom onto Santa's real 3D face (FOV 48° -> 20.5° + forward dolly)
      const dollyU = Math.min(1, local / 3.35);
      const dollyEase = 1 - Math.pow(1 - dollyU, 2.2);
      playerCam.setDollyForward(dollyEase * 1.32);
      playerCam.setCinematicFov(48 - dollyEase * 27.5);
      playerCam.setCinematicLookAt(getFaceWorldPos(), 9.5);
      return;
    }

    // =====================================================================
    // BEAT 6 (11.80 - 13.60s): SNAP UPRIGHT & VIOLENT SPRINT LUNGE (ZERO NEAR-PLANE CLIP!)
    // =====================================================================
    if (!fCutBlack && seqTime < 13.60) {
      if (!fZombieSnap) {
        fZombieSnap = true;
        lungeStartPos.copy(root.position);
        root.rotation.y = Math.atan2(camPos.x - root.position.x, camPos.z - root.position.z);
        playAction('lunge', 0.10, true);
        if (callbacks.onZombieSnapAndLunge) callbacks.onZombieSnapAndLunge();
      }

      const local = seqTime - 11.80; // 0.0 .. 1.80s
      const sprintU = local < 0.14 ? 0 : Math.min(1, (local - 0.14) / 1.48);
      const ease = sprintU * sprintU * (0.35 + 0.65 * sprintU);

      // Accelerate directly toward camera, stopping strictly before near-plane clip!
      const dirToCam = _tmpV1.set(camPos.x - lungeStartPos.x, 0, camPos.z - lungeStartPos.z);
      const totalDist = Math.max(0.5, dirToCam.length());
      dirToCam.normalize();
      const CUT_DISTANCE = 1.22; // Hard cut to #000000 strictly at 1.15-1.30m before mesh hits camera near plane!
      const travelDist = Math.max(0, totalDist - (CUT_DISTANCE - 0.06));
      root.position.set(
        lungeStartPos.x + dirToCam.x * travelDist * ease,
        0,
        lungeStartPos.z + dirToCam.z * travelDist * ease
      );
      root.rotation.y = Math.atan2(camPos.x - root.position.x, camPos.z - root.position.z);

      const curDistToCam = Math.hypot(camPos.x - root.position.x, camPos.z - root.position.z);

      // Trigger hard cut to #000000 IMMEDIATELY once distance reaches ~1.22m so zero inside-out clipping can ever occur!
      if (curDistToCam <= CUT_DISTANCE) {
        fCutBlack = true;
        blackoutCutAt = seqTime;
        root.visible = false;
        underLightStrength = 0;
        if (callbacks.onCutToBlack) callbacks.onCutToBlack();
        return;
      }

      // Head snapped dead straight upright (0° roll), subtle roaring jitter
      if (bones.Head) {
        const roarShake = Math.sin(local * 56) * 0.05;
        applyWorldAxisTwist(bones.Head, WORLD_UP, roarShake);
      }

      // Moody cold strobe flicker (controlled peak so face stays textured, never pure white)
      strobeLightMultiplier = Math.sin(local * 72) > -0.22 ? 1.25 : 0.40;
      underLightStrength = strobeLightMultiplier;

      // Lock camera pitch straight on Santa's upper chest/head height (1.48 - 1.55m) — NEVER dips to floor rug!
      const faceP = getFaceWorldPos();
      _tmpLook.set(
        root.position.x,
        THREE.MathUtils.clamp(faceP.y, 1.48, 1.55),
        root.position.z
      );
      playerCam.setCinematicFov(22 + sprintU * 26);
      playerCam.setCinematicLookAt(_tmpLook, 16.0);
      playerCam.addShake(0.05 + sprintU * 0.14);
      return;
    }

    // =====================================================================
    // BEAT 7 (BLACKOUT -> 1.2s DEAD SILENCE -> TRUE ENDING CARD)
    // =====================================================================
    if (!fCutBlack) {
      fCutBlack = true;
      blackoutCutAt = seqTime;
      root.visible = false;
      underLightStrength = 0;
      if (callbacks.onCutToBlack) callbacks.onCutToBlack();
    }

    if (blackoutCutAt >= 0 && seqTime >= blackoutCutAt + 1.20 && !fTrueEnding) {
      fTrueEnding = true;
      document.body.classList.remove('hide-cursor');
      if (callbacks.onShowTrueEnding) callbacks.onShowTrueEnding();
    }
  }

  function reset() {
    active = false;
    seqTime = 0;
    underLightStrength = 0;
    strobeLightMultiplier = 1.0;
    blackoutCutAt = -1;
    root.visible = false;
    root.position.copy(thresholdPos);
    root.rotation.set(0, YAW_INTO_ROOM, 0);

    if (mixer) {
      mixer.stopAllAction();
      activeAction = null;
      if (actions.idle) playAction('idle', 0, true);
    }
    document.body.classList.remove('hide-cursor');
  }

  return {
    ensureLoaded,
    isLoaded: () => rigReady,
    root,
    start,
    getSubPhase,
    getFaceWorldPos,
    getUnderLightStrength: () => underLightStrength,
    getDiagnostics,
    isActive: () => active,
    update,
    reset
  };
}
