// Real-Time 3D Santa Entity & Deliberate ~15-Second Cinematic Ending (v2-3d Pass 2)
// - Preloads BOTH santa_grin.jpeg & santa_zombie.jpg before ENTER unlocks
// - Thick winter boots grounded strictly at y = 0, recessed shadowed hood cavity holding contoured face plane
// - Full 7-beat ~14.8s timeline with live AnalyserNode RMS shudder synced to trimmed evil-laugh.mp3!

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

// Crops a contoured oval face texture from a reference plate with soft edge feathering into hood/beard
function loadCroppedFaceTexture(src, cropRect) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 512;
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const g = c.getContext('2d');

      const sx = img.naturalWidth * cropRect.x;
      const sy = img.naturalHeight * cropRect.y;
      const sw = img.naturalWidth * cropRect.w;
      const sh = img.naturalHeight * cropRect.h;
      g.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);

      g.globalCompositeOperation = 'destination-in';
      const mask = g.createRadialGradient(size * 0.5, size * 0.48, size * 0.25, size * 0.5, size * 0.5, size * 0.49);
      mask.addColorStop(0.0, 'rgba(255,255,255,1)');
      mask.addColorStop(0.72, 'rgba(255,255,255,0.94)');
      mask.addColorStop(1.0, 'rgba(255,255,255,0)');
      g.fillStyle = mask;
      g.fillRect(0, 0, size, size);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      resolve(tex);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function createSantaClimax(scene, callbacks = {}) {
  const root = new THREE.Group();
  root.name = 'Santa3D';
  root.visible = false;
  scene.add(root);

  const coatMat = new THREE.MeshStandardMaterial({ color: '#3a1414', roughness: 0.9 });
  const furMat = new THREE.MeshStandardMaterial({ color: '#949ea4', roughness: 0.96 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#16191c', roughness: 0.82 });
  const beltMat = new THREE.MeshStandardMaterial({ color: '#161413', roughness: 0.72 });
  const buckleMat = new THREE.MeshStandardMaterial({ color: '#94783e', roughness: 0.40, metalness: 0.8 });
  const hoodCavityMat = new THREE.MeshStandardMaterial({ color: '#060709', roughness: 0.98 });

  // Face material dynamically swaps between santa_grin.jpeg (Beat 5) and santa_zombie.jpg (Beat 6)
  const faceMat = new THREE.MeshStandardMaterial({
    color: '#dce4df',
    roughness: 0.70,
    metalness: 0.04,
    transparent: true,
    alphaTest: 0.04
  });

  let grinTex = null;
  let zombieTex = null;

  // Preload BOTH santa_grin.jpeg AND santa_zombie.jpg before ENTER becomes clickable!
  const preloadPromise = Promise.all([
    loadCroppedFaceTexture('./assets/refs/santa_grin.jpeg', { x: 0.19, y: 0.22, w: 0.62, h: 0.66 }).then((t) => {
      grinTex = t;
      if (t) {
        faceMat.map = t;
        faceMat.needsUpdate = true;
      }
    }),
    loadCroppedFaceTexture('./assets/refs/santa_zombie.jpg', { x: 0.30, y: 0.16, w: 0.27, h: 0.44 }).then((t) => {
      zombieTex = t;
    })
  ]);

  // Thick winter boots strictly grounded at y = 0 (hip at y=0.92, boot center at -0.78 with height 0.28 -> bottom === 0.00!)
  const buildLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.23, 0.92, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.56, 6, 10), coatMat);
    leg.position.y = -0.34;
    leg.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.36), bootMat);
    boot.position.set(0, -0.78, 0.05);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.11, 10), furMat);
    cuff.position.y = -0.59;
    hip.add(leg, boot, cuff);
    return hip;
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);
  root.add(legL, legR);

  // Broad-shouldered winter coat torso
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.36, 0);
  root.add(torsoGroup);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.96, 12), coatMat);
  chest.castShadow = true;
  const shoulderPad = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.26, 0.46), coatMat);
  shoulderPad.position.set(0, 0.34, 0);
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.48, 0.11, 12), furMat);
  hem.position.y = -0.45;
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.92, 0.06), furMat);
  placket.position.set(0, -0.02, 0.43);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.095, 8, 14), furMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.44, 0.02);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.445, 0.455, 0.12, 12), beltMat);
  belt.position.y = -0.18;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.15, 0.05), buckleMat);
  buckle.position.set(0, -0.18, 0.44);
  torsoGroup.add(chest, shoulderPad, hem, placket, collar, belt, buckle);

  // Left arm
  const armL = new THREE.Group();
  armL.position.set(-0.52, 0.34, 0);
  const aLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.56, 6, 10), coatMat);
  aLMesh.position.set(-0.04, -0.32, 0.04);
  aLMesh.rotation.z = -0.14;
  const cuffL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.095, 10), furMat);
  cuffL.position.set(-0.08, -0.58, 0.05);
  const gloveL = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 8), bootMat);
  gloveL.position.set(-0.09, -0.68, 0.06);
  armL.add(aLMesh, cuffL, gloveL);
  torsoGroup.add(armL);

  // Right arm holding heavy steel chopping axe
  const armR = new THREE.Group();
  armR.position.set(0.52, 0.34, 0);
  const aRMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.56, 6, 10), coatMat);
  aRMesh.position.set(0.04, -0.32, 0.04);
  aRMesh.rotation.z = 0.14;
  const cuffR = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.095, 10), furMat);
  cuffR.position.set(0.08, -0.58, 0.05);
  const gloveR = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 8), bootMat);
  gloveR.position.set(0.09, -0.68, 0.06);
  armR.add(aRMesh, cuffR, gloveR);

  const axeGroup = new THREE.Group();
  axeGroup.position.set(0.10, -0.68, 0.10);
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.032, 1.04, 8),
    new THREE.MeshStandardMaterial({ color: '#4d331d', roughness: 0.85 })
  );
  handle.rotation.x = Math.PI / 2 - 0.3;
  handle.position.set(0, -0.05, 0.28);
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.27, 0.25),
    new THREE.MeshStandardMaterial({ color: '#8d9ba5', roughness: 0.32, metalness: 0.86 })
  );
  blade.position.set(0, -0.18, 0.69);
  blade.rotation.x = -0.3;
  axeGroup.add(handle, blade);
  armR.add(axeGroup);
  torsoGroup.add(armR);

  // Recessed, shadowed hood cavity on rotatable headPivot holding dedicated 3D contoured face plane
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.64, 0.02);
  torsoGroup.add(headPivot);

  const hoodShell = new THREE.Mesh(new THREE.SphereGeometry(0.245, 16, 14), hoodCavityMat);
  hoodShell.scale.set(0.98, 1.12, 1.05);
  headPivot.add(hoodShell);

  // Recessed fur hood rim framing the face cavity
  const hoodRim = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.052, 8, 16), furMat);
  hoodRim.position.set(0, -0.02, 0.16);
  headPivot.add(hoodRim);

  // Dedicated contoured 3D face plane tucked cleanly inside the shadowed hood cavity
  const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.52, 8, 8), faceMat);
  const fPos = facePlane.geometry.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const px = fPos.getX(i);
    const py = fPos.getY(i);
    fPos.setZ(i, -0.20 * (px * px + py * py * 0.42));
  }
  facePlane.geometry.computeVertexNormals();
  facePlane.position.set(0, -0.03, 0.22);
  headPivot.add(facePlane);

  // Santa hat atop hood
  const hatFur = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.058, 8, 16), furMat);
  hatFur.rotation.x = Math.PI / 2 + 0.15;
  hatFur.position.set(0, 0.16, 0.01);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.60, 10), coatMat);
  hatCone.position.set(-0.08, 0.40, -0.05);
  hatCone.rotation.set(-0.22, 0, 0.52);
  const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), furMat);
  hatPom.position.set(-0.28, 0.16, -0.08);
  headPivot.add(hatFur, hatCone, hatPom);

  loadSantaModel().then((glb) => {
    if (glb) root.add(glb);
  });

  // =========================================================================
  // RE-TIMED ~14.8-SECOND DELIBERATE CINEMATIC ENDING TIMELINE
  // =========================================================================
  // Beat 1:  0.00 -  2.20s : Door Smash + Stand Up from Pillow Castle (y: 0.58 -> 1.58m), hold snowy doorway
  // Beat 2:  2.20 -  4.20s : Close Look at Monster (Thief scurries into doorway light, FOV 64 -> 48°)
  // Beat 3:  4.20 -  6.20s : Santa strides in (boot Y===0), axe chop at 5.42s -> live rolling physics head!
  // Beat 4:  6.20 -  8.20s : Exact 2.0s Dead-Silent Relief Pause (backlit chest slowly heaving)
  // Beat 5:  8.20 - 11.80s : bone_crack -> Slow 180° turn (0.9s) stopping tilted ~16° + FOV 48->30°
  //                          + cold under-light fades ON revealing santa_grin.jpeg + evil-laugh.mp3 (3.20s synced!)
  // Beat 6: 11.80 - 13.60s : Laugh cuts mid-breath -> snap upright to santa_zombie.jpg + zombie_roar + sprint lunge
  // Beat 7: 13.60 - 14.80s : 1.2s pure #000000 dead silence -> SURVIVED 90s — TRUE ENDING
  let active = false;
  let seqTime = 0;

  let fDoorSmash = false;
  let fThiefShowcase = false;
  let fAxeChop = false;
  let fSilence = false;
  let fBoneCrack = false;
  let fEvilLaugh = false;
  let fZombieSnap = false;
  let fCutBlack = false;
  let fTrueEnding = false;

  let underLightStrength = 0;
  let strobeActive = false;

  const entryStart = new THREE.Vector3(5.2, 0, -1.05);
  const chopPos = new THREE.Vector3(1.88, 0, -1.05);
  const lungeStart = new THREE.Vector3();
  const faceWorld = new THREE.Vector3();

  function start() {
    active = true;
    seqTime = 0;
    fDoorSmash = fThiefShowcase = fAxeChop = fSilence = fBoneCrack = fEvilLaugh = fZombieSnap = fCutBlack = fTrueEnding = false;
    underLightStrength = 0;
    strobeActive = false;

    if (grinTex) {
      faceMat.map = grinTex;
      faceMat.needsUpdate = true;
    }

    root.visible = false; // stays hidden outside doorway until Beat 3 stride-in!
    root.position.copy(entryStart);
    root.rotation.set(0, -Math.PI * 0.5, 0);
    torsoGroup.position.set(0, 1.36, 0);
    torsoGroup.rotation.set(0, 0, 0);
    headPivot.rotation.set(0.12, Math.PI, 0); // turned 180° away until Beat 5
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
    if (seqTime < 6.2) return 'heroic';
    if (seqTime < 8.2) return 'silence';
    if (seqTime < 11.8) return 'grin';
    if (seqTime < 13.6) return 'zombie';
    return 'blackout';
  }

  function update(dt, playerCam, gun, thief, getLaughEnergy) {
    if (!active) return;
    seqTime += dt;

    // =========================================================================
    // BEAT 1 (0.00 - 2.20s): DOOR SMASH & STANDING UP FROM PILLOW CASTLE
    // =========================================================================
    if (seqTime < 2.20) {
      if (!fDoorSmash) {
        fDoorSmash = true;
        if (callbacks.onDoorSmash) callbacks.onDoorSmash();
      }
      const standU = Math.max(0, Math.min(1, (seqTime - 0.35) / 1.55));
      playerCam.setStandUpProgress(standU);
      gun.setLoweredProgress(standU * 0.85);
      playerCam.setCinematicFov(62);
      playerCam.setCinematicLookAt(new THREE.Vector3(4.3, 1.38, -1.05), 3.8);
      return;
    }

    // =========================================================================
    // BEAT 2 (2.20 - 4.20s): CLOSE LOOK AT THE MONSTER IN DOORWAY LIGHT
    // =========================================================================
    if (seqTime < 4.20) {
      playerCam.setStandUpProgress(1.0);
      gun.setLoweredProgress(1.0);
      if (!fThiefShowcase) {
        fThiefShowcase = true;
        if (callbacks.onThiefShowcase) callbacks.onThiefShowcase();
      }
      const u = (seqTime - 2.20) / 2.00;
      playerCam.setCinematicFov(62 - u * 14); // smooth push-in 62° -> 48°
      playerCam.setCinematicLookAt(thief.getShowcaseFocusPos(), 4.5);
      return;
    }

    // =========================================================================
    // BEAT 3 (4.20 - 6.20s): SANTA STRIDES IN & DECAPITATES THE CHIMNEY THIEF
    // =========================================================================
    if (seqTime < 6.20) {
      root.visible = true;
      const local = seqTime - 4.20; // 0..2.0s

      // Stride powerfully from right doorway (5.2 -> 1.88) keeping boots grounded at Y = 0
      const walkU = Math.min(1, local / 0.95);
      root.position.lerpVectors(entryStart, chopPos, walkU);
      root.position.y = 0; // strict boot Y === 0 grounding!
      if (walkU < 1) {
        const step = walkU * Math.PI * 3.0;
        legL.rotation.x = Math.sin(step) * 0.45;
        legR.rotation.x = -Math.sin(step) * 0.45;
        armL.rotation.x = -Math.sin(step) * 0.32;
      } else {
        legL.rotation.x *= Math.exp(-8 * dt);
        legR.rotation.x *= Math.exp(-8 * dt);
      }

      // Wind up heavy axe (0.65..1.05s) -> weighty downward chop (1.05..1.25s -> impact at 5.42s!)
      if (local >= 0.65 && local < 1.05) {
        const w = (local - 0.65) / 0.40;
        armR.rotation.x = -2.35 * w;
      } else if (local >= 1.05 && local < 1.26) {
        const sw = (local - 1.05) / 0.21;
        armR.rotation.x = -2.35 + sw * 2.95;
      } else if (local >= 1.26) {
        armR.rotation.x += (0.30 - armR.rotation.x) * Math.min(1, dt * 6);
      }

      if (seqTime >= 5.42 && !fAxeChop) {
        fAxeChop = true;
        if (callbacks.onAxeChop) callbacks.onAxeChop();
      }

      playerCam.setCinematicFov(48);
      // Glance down slightly at the chop & rolling head on floorboards
      const lookTarget = fAxeChop
        ? new THREE.Vector3(1.15, 0.58, -0.35)
        : new THREE.Vector3(1.8, 1.15, -1.05);
      playerCam.setCinematicLookAt(lookTarget, 4.5);
      return;
    }

    // =========================================================================
    // BEAT 4 (6.20 - 8.20s): EXACT 2.0s DEAD-SILENT RELIEF PAUSE
    // =========================================================================
    if (seqTime < 8.20) {
      if (!fSilence) {
        fSilence = true;
        if (callbacks.onSilenceStart) callbacks.onSilenceStart();
      }
      // Santa's huge backlit chest slowly heaves; standing player looks up in relief
      const heave = Math.sin((seqTime - 6.20) * 2.3) * 0.028;
      torsoGroup.position.y = 1.36 + heave;
      armR.rotation.x += (0.20 - armR.rotation.x) * Math.min(1, dt * 4);
      // Angled slightly away so the upcoming 180° turn hits hard
      root.rotation.y = -Math.PI * 0.62;
      playerCam.setCinematicFov(48);
      playerCam.setCinematicLookAt(new THREE.Vector3(root.position.x, 1.66, root.position.z), 2.6);
      return;
    }

    // =========================================================================
    // BEAT 5 (8.20 - 11.80s): SLOW 180° TURN + TILTED KIRA-STYLE EVIL LAUGH!
    // =========================================================================
    if (seqTime < 11.80) {
      if (!fBoneCrack) {
        fBoneCrack = true;
        if (callbacks.onBoneCrack) callbacks.onBoneCrack();
      }

      const local = seqTime - 8.20; // 0..3.60s

      // Trigger trimmed 3.20s evil-laugh.mp3 right at 8.60s so its cackle climax peaks right at 11.80s!
      if (seqTime >= 8.60 && !fEvilLaugh) {
        fEvilLaugh = true;
        if (callbacks.onEvilLaughStart) callbacks.onEvilLaughStart();
      }

      // Slowly rotate headPivot 180° over ~0.9s (Math.PI -> 0 toward player), stopping tilted ~16° (0.28 rad) sideways!
      const turnU = Math.min(1, local / 0.90);
      const easeTurn = turnU * turnU * (3 - 2 * turnU);
      root.lookAt(playerCam.camera.position.x, 0, playerCam.camera.position.z);

      // Live AnalyserNode RMS from evil-laugh.mp3 drives physical head/shoulder laughter shudders!
      const laughEnergy = getLaughEnergy ? getLaughEnergy() : 0;
      const laughJitter = laughEnergy * 0.14;
      const shoulderPump = laughEnergy * 0.055;

      const tiltTarget = 0.28; // ~16° unhinged sideways head tilt!
      headPivot.rotation.set(
        -0.06 + Math.sin(seqTime * 34) * laughJitter * 0.7,
        Math.PI * (1 - easeTurn),
        easeTurn * tiltTarget + Math.cos(seqTime * 29) * laughJitter
      );

      // Quivering shoulders synced to each laugh burst
      torsoGroup.position.y = 1.36 + shoulderPump + Math.sin(seqTime * 24) * 0.008;
      torsoGroup.rotation.z = Math.sin(seqTime * 18) * (0.012 + laughEnergy * 0.045);

      // Camera slowly dollies & zooms tight onto his grinning head (FOV 48° -> 30°), cold under-light fades ON!
      const dollyU = Math.min(1, local / 3.4);
      underLightStrength = Math.min(1, local / 1.4);
      playerCam.setDollyForward(dollyU * 0.85);
      playerCam.setCinematicFov(48 - dollyU * 18);
      playerCam.setCinematicLookAt(getFaceWorldPos(), 7.5);
      return;
    }

    // =========================================================================
    // BEAT 6 (11.80 - 13.60s): EXPRESSION SNAP TO santa_zombie.jpg & SPRINT LUNGE!
    // =========================================================================
    if (seqTime < 13.60) {
      if (!fZombieSnap) {
        fZombieSnap = true;
        lungeStart.copy(root.position);
        if (zombieTex) {
          faceMat.map = zombieTex;
          faceMat.needsUpdate = true;
        }
        strobeActive = true;
        if (callbacks.onZombieSnapAndLunge) callbacks.onZombieSnapAndLunge();
      }

      const local = seqTime - 11.80; // 0..1.80s
      // Snap head dead upright immediately into hollowed zombie stare, then violent full-body sprint lunge!
      const sprintU = local < 0.22 ? 0 : Math.min(1, (local - 0.22) / 1.45);
      const ease = sprintU * sprintU * (0.35 + 0.65 * sprintU);

      const camPos = playerCam.camera.position;
      const stopPt = new THREE.Vector3(camPos.x, 0, camPos.z - 0.48);
      root.position.lerpVectors(lungeStart, stopPt, ease);
      root.lookAt(camPos.x, 0, camPos.z);

      if (sprintU > 0) {
        const runPhase = local * 22;
        legL.rotation.x = Math.sin(runPhase) * 0.85;
        legR.rotation.x = -Math.sin(runPhase) * 0.85;
        root.position.y = Math.abs(Math.sin(runPhase)) * 0.09;
      }
      armR.rotation.x = -1.78;
      armL.rotation.x = -1.15;
      torsoGroup.rotation.z = 0;
      headPivot.rotation.set(-0.04, 0, Math.sin(local * 46) * 0.09);

      underLightStrength = Math.sin(local * 65) > -0.2 ? 1.55 : 0.45; // harsh cold strobe flicker!
      playerCam.setCinematicFov(30 + sprintU * 24);
      playerCam.setCinematicLookAt(getFaceWorldPos(), 18.0);
      playerCam.addShake(0.06 + sprintU * 0.16);
      return;
    }

    // =========================================================================
    // BEAT 7 (13.60 - 14.80s): HARD SLAM TO #000000 -> 1.2s DEAD SILENCE -> END CARD
    // =========================================================================
    if (!fCutBlack) {
      fCutBlack = true;
      strobeActive = false;
      underLightStrength = 0;
      if (callbacks.onCutToBlack) callbacks.onCutToBlack();
    }

    if (seqTime >= 14.80 && !fTrueEnding) {
      fTrueEnding = true;
      document.body.classList.remove('hide-cursor');
      if (callbacks.onShowTrueEnding) callbacks.onShowTrueEnding();
    }
  }

  function reset() {
    active = false;
    seqTime = 0;
    underLightStrength = 0;
    strobeActive = false;
    root.visible = false;
    if (grinTex) {
      faceMat.map = grinTex;
      faceMat.needsUpdate = true;
    }
    document.body.classList.remove('hide-cursor');
  }

  return {
    preloadPromise,
    root,
    start,
    getSubPhase,
    getFaceWorldPos,
    getUnderLightStrength: () => underLightStrength,
    isStrobeActive: () => strobeActive,
    isActive: () => active,
    update,
    reset
  };
}
