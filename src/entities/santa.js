// Real-Time 3D Santa Entity & Full Act 3 -> Act 4 Climax Choreography (NO Slideshow, NO Video!)
// - Clean /models/santa.glb loader hook with broad-shouldered articulated winter coat fallback rig
// - Separate rotatable headPivot with terrifying face texture cropped directly from santa_zombie.jpg
// - Exact timeline: Door Smash -> Auto Stand Up from Pillow Castle -> Axe Head Chop (live rolling physics head!)
//   -> 2.0s Dead-Silent Relief Beat -> 180° Neck Snap -> Cold Under-Light Zombie Reveal & Sprint Lunge -> Black

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export async function loadSantaModel() {
  try {
    const res = await fetch('./models/santa.glb', { method: 'HEAD' });
    if (!res.ok) return null;
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('./models/santa.glb');
    return gltf.scene;
  } catch (_) {
    return null;
  }
}

// Crops the horrifying Zombie Santa face directly from /public/assets/refs/santa_zombie.jpg
// with soft radial alpha edge blending so it sits seamlessly inside his hood & matted beard!
function buildCroppedZombieFaceMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: '#d4ded8',
    roughness: 0.72,
    metalness: 0.04,
    transparent: true,
    alphaTest: 0.05
  });

  const img = new Image();
  img.onload = () => {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');

    // Crop around Zombie Santa's eyes/nose/snarling mouth/beard in santa_zombie.jpg
    const sx = img.naturalWidth * 0.30;
    const sy = img.naturalHeight * 0.16;
    const sw = img.naturalWidth * 0.27;
    const sh = img.naturalHeight * 0.44;
    g.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);

    // Soft oval feather mask so edges blend seamlessly into fur hood & dark shadow
    g.globalCompositeOperation = 'destination-in';
    const mask = g.createRadialGradient(size * 0.5, size * 0.48, size * 0.24, size * 0.5, size * 0.5, size * 0.49);
    mask.addColorStop(0.0, 'rgba(255,255,255,1)');
    mask.addColorStop(0.72, 'rgba(255,255,255,0.92)');
    mask.addColorStop(1.0, 'rgba(255,255,255,0)');
    g.fillStyle = mask;
    g.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    mat.map = tex;
    mat.needsUpdate = true;
  };
  img.src = './assets/refs/santa_zombie.jpg';
  return mat;
}

export function createSantaClimax(scene, callbacks = {}) {
  const root = new THREE.Group();
  root.name = 'Santa3D';
  root.visible = false;
  scene.add(root);

  const coatMat = new THREE.MeshStandardMaterial({ color: '#331515', roughness: 0.9 });
  const furMat = new THREE.MeshStandardMaterial({ color: '#8d969c', roughness: 0.96 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#181b1e', roughness: 0.82 });
  const beltMat = new THREE.MeshStandardMaterial({ color: '#161413', roughness: 0.72 });
  const buckleMat = new THREE.MeshStandardMaterial({ color: '#8a6f3a', roughness: 0.42, metalness: 0.78 });
  const darkHoodMat = new THREE.MeshStandardMaterial({ color: '#08090b', roughness: 0.96 });
  const zombieFaceMat = buildCroppedZombieFaceMaterial();

  // Articulated legs
  const buildLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.22, 0.92, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.58, 6, 10), coatMat);
    leg.position.y = -0.34;
    leg.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.34), bootMat);
    boot.position.set(0, -0.78, 0.05);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.11, 10), furMat);
    cuff.position.y = -0.60;
    hip.add(leg, boot, cuff);
    return hip;
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);
  root.add(legL, legR);

  // Imposing broad-shouldered torso (heaves visibly during 2.0s relief beat!)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.36, 0);
  root.add(torsoGroup);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.44, 0.96, 12), coatMat);
  chest.castShadow = true;
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.46, 0.11, 12), furMat);
  hem.position.y = -0.45;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.09, 8, 14), furMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.44, 0.02);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.425, 0.435, 0.12, 12), beltMat);
  belt.position.y = -0.18;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.15, 0.05), buckleMat);
  buckle.position.set(0, -0.18, 0.42);
  torsoGroup.add(chest, hem, collar, belt, buckle);

  // Left arm
  const armL = new THREE.Group();
  armL.position.set(-0.48, 0.34, 0);
  const aLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.56, 6, 10), coatMat);
  aLMesh.position.set(-0.04, -0.32, 0.04);
  aLMesh.rotation.z = -0.14;
  const cuffL = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.09, 10), furMat);
  cuffL.position.set(-0.08, -0.58, 0.05);
  const gloveL = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 8), bootMat);
  gloveL.position.set(-0.09, -0.68, 0.06);
  armL.add(aLMesh, cuffL, gloveL);
  torsoGroup.add(armL);

  // Right arm holding heavy steel chopping axe
  const armR = new THREE.Group();
  armR.position.set(0.48, 0.34, 0);
  const aRMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.56, 6, 10), coatMat);
  aRMesh.position.set(0.04, -0.32, 0.04);
  aRMesh.rotation.z = 0.14;
  const cuffR = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.09, 10), furMat);
  cuffR.position.set(0.08, -0.58, 0.05);
  const gloveR = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 8), bootMat);
  gloveR.position.set(0.09, -0.68, 0.06);
  armR.add(aRMesh, cuffR, gloveR);

  const axeGroup = new THREE.Group();
  axeGroup.position.set(0.10, -0.68, 0.10);
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.032, 1.02, 8),
    new THREE.MeshStandardMaterial({ color: '#4d331d', roughness: 0.85 })
  );
  handle.rotation.x = Math.PI / 2 - 0.3;
  handle.position.set(0, -0.05, 0.28);
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.26, 0.24),
    new THREE.MeshStandardMaterial({ color: '#8a98a2', roughness: 0.34, metalness: 0.85 })
  );
  blade.position.set(0, -0.18, 0.68);
  blade.rotation.x = -0.3;
  axeGroup.add(handle, blade);
  armR.add(axeGroup);
  torsoGroup.add(armR);

  // SEPARATE rotatable headPivot: starts turned 180° (shadowed silhouette), snaps 180° at bone_crack!
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.62, 0.02);
  torsoGroup.add(headPivot);

  const headBack = new THREE.Mesh(new THREE.SphereGeometry(0.215, 16, 14), darkHoodMat);
  headBack.scale.set(0.95, 1.12, 0.98);
  headPivot.add(headBack);

  // Contoured curved front face plane mapped cleanly with cropped santa_zombie.jpg!
  const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.56, 8, 8), zombieFaceMat);
  // Gently curve the plane around the skull so it looks dimensional from all angles
  const posAttr = facePlane.geometry.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const zCurve = -0.22 * (px * px + py * py * 0.4);
    posAttr.setZ(i, zCurve);
  }
  facePlane.geometry.computeVertexNormals();
  facePlane.position.set(0, -0.04, 0.22);
  headPivot.add(facePlane);

  // Santa hat & fur trim sitting atop headPivot
  const hatFur = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.058, 8, 16), furMat);
  hatFur.rotation.x = Math.PI / 2 + 0.15;
  hatFur.position.set(0, 0.15, 0.01);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.58, 10), coatMat);
  hatCone.position.set(-0.08, 0.38, -0.05);
  hatCone.rotation.set(-0.22, 0, 0.52);
  const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.074, 8, 8), furMat);
  hatPom.position.set(-0.27, 0.15, -0.08);
  headPivot.add(hatFur, hatCone, hatPom);

  // Optional external GLB hook
  loadSantaModel().then((glb) => {
    if (glb) {
      root.add(glb);
    }
  });

  // =========================================================================
  // REAL-TIME 3D CLIMAX STATE MACHINE (0.0s -> 7.1s after t = 90.0s)
  // =========================================================================
  // 0.00 - 0.80s: Door Smash (door blasts open, warm tree/hearth flicker back on)
  // 0.80 - 2.10s: Auto Stand Up from Pillow Castle (y: 0.58 -> 1.58m), Santa strides into room
  // 2.10 - 3.00s: THE HEAD CHOP (Thief stumbles in -> Santa swings axe -> decapitation at 2.65s!)
  // 3.00 - 5.00s: 2.0s Dead-Silent Relief Beat (backlit chest heaving, warm lights gutter dim)
  // 5.00 - 5.25s: 180° Neck Snap (bone_crack -> headPivot snaps PI -> 0 in 0.16s!)
  // 5.25 - 6.40s: Zombie Santa Reveal & Full-Body Sprint Lunge into standing camera -> Slam to #000
  // 6.40 - 7.10s: Pure Black Dead Silence -> True Ending card
  let active = false;
  let seqTime = 0;

  let fDoorSmash = false;
  let fThiefRush = false;
  let fAxeChop = false;
  let fSilence = false;
  let fNeckSnap = false;
  let fZombieLunge = false;
  let fCutBlack = false;
  let fTrueEnding = false;

  const entryStart = new THREE.Vector3(5.05, 0, -1.05);
  const strideStop = new THREE.Vector3(2.25, 0, -1.05);
  const chopPos = new THREE.Vector3(1.88, 0, -1.05);
  const lungeStart = new THREE.Vector3();
  const faceWorld = new THREE.Vector3();

  function start() {
    active = true;
    seqTime = 0;
    fDoorSmash = fThiefRush = fAxeChop = fSilence = fNeckSnap = fZombieLunge = fCutBlack = fTrueEnding = false;

    root.visible = true;
    root.position.copy(entryStart);
    root.rotation.set(0, -Math.PI * 0.5, 0); // facing -X into the living room
    headPivot.rotation.set(0.14, Math.PI, 0); // head turned 180° away (backlit shadow silhouette)
    armR.rotation.set(-0.2, 0, 0);
    armL.rotation.set(0.1, 0, 0);
    legL.rotation.set(0, 0, 0);
    legR.rotation.set(0, 0, 0);
    document.body.classList.add('hide-cursor');
  }

  function getFaceWorldPos() {
    headPivot.getWorldPosition(faceWorld);
    return faceWorld;
  }

  function getSubPhase() {
    if (!active) return 'idle';
    if (seqTime < 3.0) return 'heroic';
    if (seqTime < 5.0) return 'silence';
    if (seqTime < 6.4) return 'zombie';
    return 'blackout';
  }

  function update(dt, playerCam, gun) {
    if (!active) return;
    seqTime += dt;

    // 1. 0.00 - 0.80s: HEROIC DOOR SMASH
    if (seqTime < 0.80) {
      if (!fDoorSmash) {
        fDoorSmash = true;
        if (callbacks.onDoorSmash) callbacks.onDoorSmash();
      }
      playerCam.setCinematicLookAt(new THREE.Vector3(4.2, 1.35, -1.05), 4.6);
      return;
    }

    // 2. 0.80 - 2.10s: AUTO STAND UP FROM PILLOW CASTLE + SANTA STRIDES POWERFULLY INTO ROOM
    if (seqTime < 2.10) {
      const u = (seqTime - 0.80) / 1.30;
      playerCam.setStandUpProgress(u);
      gun.setLoweredProgress(u);
      playerCam.setCinematicLookAt(new THREE.Vector3(2.4, 1.38, -1.05), 4.2);

      // Powerful walking stride inward from doorway
      root.position.lerpVectors(entryStart, strideStop, u);
      const stepPhase = u * Math.PI * 4.0;
      legL.rotation.x = Math.sin(stepPhase) * 0.45;
      legR.rotation.x = -Math.sin(stepPhase) * 0.45;
      armL.rotation.x = -Math.sin(stepPhase) * 0.35;
      root.position.y = Math.abs(Math.sin(stepPhase)) * 0.06;
      return;
    }

    // 3. 2.10 - 3.00s: THE HEAD CHOP!
    if (seqTime < 3.00) {
      playerCam.setStandUpProgress(1.0);
      gun.setLoweredProgress(1.0);

      if (!fThiefRush) {
        fThiefRush = true;
        if (callbacks.onThiefRush) callbacks.onThiefRush();
      }

      const local = seqTime - 2.10; // 0..0.90s
      const stepU = Math.min(1, local / 0.45);
      root.position.lerpVectors(strideStop, chopPos, stepU);
      root.position.y = 0;
      legL.rotation.x *= Math.exp(-8 * dt);
      legR.rotation.x *= Math.exp(-8 * dt);

      // Raise heavy axe high (0..0.38s) then weighty downward swing (0.38..0.55s -> impact at 2.65s!)
      if (local < 0.38) {
        armR.rotation.x = -2.25 * (local / 0.38);
      } else if (local < 0.56) {
        const sw = (local - 0.38) / 0.18;
        armR.rotation.x = -2.25 + sw * 2.85;
      } else {
        armR.rotation.x += (0.35 - armR.rotation.x) * Math.min(1, dt * 7);
      }

      if (seqTime >= 2.65 && !fAxeChop) {
        fAxeChop = true;
        if (callbacks.onAxeChop) callbacks.onAxeChop();
      }

      // Track slightly down toward the chop & rolling head on the rug!
      const lookY = fAxeChop ? 0.65 : 1.15;
      playerCam.setCinematicLookAt(new THREE.Vector3(1.55, lookY, -1.0), 5.0);
      return;
    }

    // 4. 3.00 - 5.00s: EXACT 2.0s DEAD-SILENT RELIEF BEAT
    if (seqTime < 5.00) {
      if (!fSilence) {
        fSilence = true;
        if (callbacks.onSilenceStart) callbacks.onSilenceStart();
      }
      // Santa's massive backlit chest heaves slowly; player looks up at him in relief
      const heave = Math.sin((seqTime - 3.0) * 2.4) * 0.025;
      torsoGroup.position.y = 1.36 + heave;
      armR.rotation.x += (0.22 - armR.rotation.x) * Math.min(1, dt * 4);
      // Turn torso slightly angled away so the 180° head snap is shocking
      root.rotation.y = -Math.PI * 0.55;
      playerCam.setCinematicLookAt(new THREE.Vector3(root.position.x, 1.65, root.position.z), 2.5);
      return;
    }

    // 5. 5.00 - 5.25s: VIOLENT 180° NECK SNAP (bone_crack!)
    if (seqTime < 5.25) {
      if (!fNeckSnap) {
        fNeckSnap = true;
        if (callbacks.onNeckSnap) callbacks.onNeckSnap();
      }
      const u = Math.min(1, (seqTime - 5.00) / 0.16);
      // Snaps headPivot 180° toward standing player camera
      root.lookAt(playerCam.camera.position.x, 0, playerCam.camera.position.z);
      headPivot.rotation.set(-0.05, Math.PI * (1 - u), Math.sin(u * Math.PI) * 0.28);
      playerCam.setCinematicLookAt(getFaceWorldPos(), 14.0);
      return;
    }

    // 6. 5.25 - 6.40s: ZOMBIE SANTA REVEAL & FULL-BODY SPRINT LUNGE INTO CAMERA!
    if (seqTime < 6.40) {
      if (!fZombieLunge) {
        fZombieLunge = true;
        lungeStart.copy(root.position);
        if (callbacks.onZombieLunge) callbacks.onZombieLunge();
      }
      const local = seqTime - 5.25; // 0..1.15s
      // 0.25s horrifying cold under-lit stare, then explosive full-body sprint into lens!
      const sprintU = local < 0.24 ? 0 : Math.min(1, (local - 0.24) / 0.86);
      const ease = sprintU * sprintU;

      const camPos = playerCam.camera.position;
      const stopPt = new THREE.Vector3(camPos.x, 0, camPos.z - 0.52);
      root.position.lerpVectors(lungeStart, stopPt, ease);
      root.lookAt(camPos.x, 0, camPos.z);

      // Violent sprinting limb pump & raised chopping axe
      if (sprintU > 0) {
        const runPhase = local * 22;
        legL.rotation.x = Math.sin(runPhase) * 0.85;
        legR.rotation.x = -Math.sin(runPhase) * 0.85;
        root.position.y = Math.abs(Math.sin(runPhase)) * 0.11;
      }
      armR.rotation.x = -1.75;
      armL.rotation.x = -1.15;
      headPivot.rotation.set(-0.04, 0, Math.sin(local * 44) * 0.12);
      playerCam.setCinematicLookAt(getFaceWorldPos(), 18.0);
      playerCam.addShake(0.05 + sprintU * 0.14);
      return;
    }

    // 7. 6.40 - 7.10s: HARD SLAM TO PURE #000000 -> 0.7s DEAD SILENCE -> TRUE ENDING
    if (!fCutBlack) {
      fCutBlack = true;
      if (callbacks.onCutToBlack) callbacks.onCutToBlack();
    }

    if (seqTime >= 7.10 && !fTrueEnding) {
      fTrueEnding = true;
      document.body.classList.remove('hide-cursor');
      if (callbacks.onShowTrueEnding) callbacks.onShowTrueEnding();
    }
  }

  function reset() {
    active = false;
    seqTime = 0;
    root.visible = false;
    document.body.classList.remove('hide-cursor');
  }

  return {
    root,
    start,
    getSubPhase,
    getFaceWorldPos,
    isActive: () => active,
    update,
    reset
  };
}
