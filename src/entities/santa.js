// Santa Entity — Tier 2 Zero-Primitive-Shape 2K Cutout & Unoccluded Grin/Zombie Reveal (v2-3d)
// Strictly ZERO CylinderGeometry / SphereGeometry / ConeGeometry body meshes and ZERO occluding hood shells!
// - Beats 1-4 (0.0-8.2s): Towering, grounded (y=0), soft-feathered 2K cutout derived from santa_heroic.jpg
//   blending seamlessly into the blazing 3D smashed doorway backlight + axe-slash flash on chop!
// - Beat 5 (8.2-11.8s): Unoccluded, camera-facing DoubleSide plane of santa_grin.jpeg (soft radial feather,
//   zero square border, tilted ~16° sideways) shuddering in real time to AnalyserNode RMS of evil-laugh.mp3!
// - Beat 6 (11.8-13.6s): Hard swap to unoccluded santa_zombie.jpg + upright snap + zombie_roar + lens lunge!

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

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Extracts Santa's towering backlit doorway silhouette from santa_heroic.jpg (cropping out the bottom downed body
// and feathering outer doorway edges smoothly to alpha=0 so zero rectangular JPG edge sits over the 3D wallpaper!)
function buildHeroicSantaCutout(img) {
  if (!img) return null;
  const w = 768;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');

  // Crop cleanly around Santa's doorway silhouette + axe (x: 0.34..0.64, y: 0.16..0.76 — excludes downed body below boots!)
  g.drawImage(
    img,
    img.naturalWidth * 0.34,
    img.naturalHeight * 0.16,
    img.naturalWidth * 0.30,
    img.naturalHeight * 0.60,
    0,
    0,
    w,
    h
  );

  // Soft elliptical/vertical alpha feather around outer frame so doorway blizzard blends seamlessly into 3D room
  g.globalCompositeOperation = 'destination-in';
  const mask = g.createRadialGradient(w * 0.50, h * 0.48, w * 0.22, w * 0.50, h * 0.50, h * 0.49);
  mask.addColorStop(0.0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.68, 'rgba(255,255,255,0.92)');
  mask.addColorStop(0.88, 'rgba(255,255,255,0.35)');
  mask.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = mask;
  g.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft radial-feathered portrait texture for santa_grin.jpeg and santa_zombie.jpg (zero hard square card border!)
function buildFeatheredPortraitTexture(img, crop) {
  if (!img) return null;
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');

  g.drawImage(
    img,
    img.naturalWidth * crop.x,
    img.naturalHeight * crop.y,
    img.naturalWidth * crop.w,
    img.naturalHeight * crop.h,
    0,
    0,
    size,
    size
  );

  // Smooth radial alpha dissolve into dark shadows around the outer rim
  g.globalCompositeOperation = 'destination-in';
  const mask = g.createRadialGradient(size * 0.5, size * 0.48, size * 0.25, size * 0.5, size * 0.5, size * 0.495);
  mask.addColorStop(0.0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.66, 'rgba(255,255,255,0.96)');
  mask.addColorStop(0.86, 'rgba(255,255,255,0.42)');
  mask.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = mask;
  g.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAxeSlashTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(215, 244, 255, 0.92)';
  g.lineWidth = 18;
  g.lineCap = 'round';
  g.shadowColor = '#9bd6ff';
  g.shadowBlur = 24;
  g.beginPath();
  g.arc(128, 128, 92, -Math.PI * 0.72, Math.PI * 0.22);
  g.stroke();
  return new THREE.CanvasTexture(c);
}

export function createSantaClimax(scene, callbacks = {}) {
  const root = new THREE.Group();
  root.name = 'Santa2KClimax';
  root.visible = false;
  scene.add(root);

  let heroicTex = null;
  let grinTex = null;
  let zombieTex = null;

  // =========================================================================
  // 1. HEROIC BACKLIT CUTOUT PLANE (Beats 3 & 4: Stride, Axe Chop, 2.0s Silence)
  //    Strictly ground-anchored at y = 0, ZERO primitive shapes!
  // =========================================================================
  const HEROIC_H = 2.42;
  const HEROIC_W = HEROIC_H * 0.75;
  const heroicMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#dceaff'),
    transparent: true,
    opacity: 1.0,
    alphaTest: 0.03,
    side: THREE.DoubleSide
  });
  const heroicPivot = new THREE.Group();
  const heroicPlane = new THREE.Mesh(new THREE.PlaneGeometry(HEROIC_W, HEROIC_H), heroicMat);
  heroicPlane.position.set(0, HEROIC_H * 0.5, 0);
  heroicPivot.add(heroicPlane);
  root.add(heroicPivot);

  // Crisp downward icy-steel axe-slash flash on impact
  const slashMat = new THREE.MeshBasicMaterial({
    map: createAxeSlashTexture(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const slashPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), slashMat);
  slashPlane.position.set(-0.35, 1.15, 0.22);
  heroicPivot.add(slashPlane);

  // =========================================================================
  // 2. UNOCCLUDED CAMERA-FACING PORTRAIT PLANE (Beat 5: santa_grin.jpeg -> Beat 6: santa_zombie.jpg)
  //    ZERO geometry in front of this plane! Uses MeshBasicMaterial + DoubleSide + lookAt(camera) every frame!
  // =========================================================================
  const portraitGroup = new THREE.Group();
  portraitGroup.visible = false;
  scene.add(portraitGroup);

  const portraitMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#b6d4f0'),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const portraitPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.42), portraitMat);
  portraitPlane.renderOrder = 10; // Strictly unobstructed in front of background geometry
  portraitGroup.add(portraitPlane);

  // Preload ALL 3 high-res plates (santa_heroic.jpg, santa_grin.jpeg, santa_zombie.jpg) before ENTER unlocks!
  const preloadPromise = Promise.all([
    loadImage('./assets/refs/santa_heroic.jpg'),
    loadImage('./assets/refs/santa_grin.jpeg'),
    loadImage('./assets/refs/santa_zombie.jpg')
  ]).then(([hImg, gImg, zImg]) => {
    heroicTex = buildHeroicSantaCutout(hImg);
    if (heroicTex) {
      heroicMat.map = heroicTex;
      heroicMat.needsUpdate = true;
    }
    // Full dramatic wide-eyed grin framing from santa_grin.jpeg (1024x1024)
    grinTex = buildFeatheredPortraitTexture(gImg, { x: 0.04, y: 0.04, w: 0.92, h: 0.92 });
    // Tight terrifying close-up framing from santa_zombie.jpg (1920x1080)
    zombieTex = buildFeatheredPortraitTexture(zImg, { x: 0.16, y: 0.04, w: 0.56, h: 0.92 });
    if (grinTex) {
      portraitMat.map = grinTex;
      portraitMat.needsUpdate = true;
    }
  });

  // Optional GLB drop-in hook
  loadSantaModel().then((glb) => {
    if (glb) root.add(glb);
  });

  // =========================================================================
  // ~14.8-SECOND DELIBERATE CINEMATIC ENDING TIMELINE
  // =========================================================================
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
  let slashTimer = 0;

  const entryStart = new THREE.Vector3(4.65, 0, -1.05);
  const chopPos = new THREE.Vector3(1.92, 0, -1.05);
  const lungeStart = new THREE.Vector3();
  const faceWorld = new THREE.Vector3();

  function start() {
    active = true;
    seqTime = 0;
    fDoorSmash = fThiefShowcase = fAxeChop = fSilence = fBoneCrack = fEvilLaugh = fZombieSnap = fCutBlack = fTrueEnding = false;
    underLightStrength = 0;
    slashTimer = 0;

    root.visible = false;
    root.position.copy(entryStart);
    heroicPlane.position.set(0, HEROIC_H * 0.5, 0);
    heroicPlane.rotation.set(0, 0, 0);
    heroicPlane.scale.set(1, 1, 1);
    heroicMat.opacity = 1;
    slashMat.opacity = 0;

    portraitGroup.visible = false;
    portraitMat.opacity = 0;
    portraitPlane.rotation.set(0, 0, 0);
    portraitPlane.scale.set(1, 1, 1);
    if (grinTex) {
      portraitMat.map = grinTex;
      portraitMat.needsUpdate = true;
    }

    document.body.classList.add('hide-cursor');
  }

  function getFaceWorldPos() {
    if (portraitGroup.visible) {
      faceWorld.copy(portraitGroup.position);
    } else {
      faceWorld.set(root.position.x, 1.85, root.position.z);
    }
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

  function update(dt, playerCam, gun, thief, getLaughEnergy, onStandProgress) {
    if (!active) return;
    seqTime += dt;

    const camPos = playerCam.camera.position;

    // Keep heroic doorway cutout facing camera smoothly around Y
    if (root.visible) {
      heroicPivot.lookAt(camPos.x, 0, camPos.z);
    }

    if (slashTimer > 0) {
      slashTimer = Math.max(0, slashTimer - dt);
      slashMat.opacity = (slashTimer / 0.22) * 0.95;
      slashPlane.rotation.z = -0.8 + (1 - slashTimer / 0.22) * 1.4;
    } else {
      slashMat.opacity = 0;
    }

    // BEAT 1 (0.00 - 2.20s): DOOR SMASH & STANDING UP FROM PILLOW FORT
    if (seqTime < 2.20) {
      if (!fDoorSmash) {
        fDoorSmash = true;
        if (callbacks.onDoorSmash) callbacks.onDoorSmash();
      }
      const standU = Math.max(0, Math.min(1, (seqTime - 0.30) / 1.50));
      playerCam.setStandUpProgress(standU);
      gun.setLoweredProgress(standU * 0.85);
      if (onStandProgress) onStandProgress(standU);
      playerCam.setCinematicFov(62);
      playerCam.setCinematicLookAt(new THREE.Vector3(4.3, 1.38, -1.05), 3.8);
      return;
    }

    // BEAT 2 (2.20 - 4.20s): CLOSE LOOK AT THE CHIMNEY THIEF IN DOORWAY LIGHT
    if (seqTime < 4.20) {
      playerCam.setStandUpProgress(1.0);
      gun.setLoweredProgress(1.0);
      if (onStandProgress) onStandProgress(1.0);
      if (!fThiefShowcase) {
        fThiefShowcase = true;
        if (callbacks.onThiefShowcase) callbacks.onThiefShowcase();
      }
      const u = (seqTime - 2.20) / 2.00;
      playerCam.setCinematicFov(62 - u * 14); // 62° -> 48°
      playerCam.setCinematicLookAt(thief.getShowcaseFocusPos(), 4.5);
      return;
    }

    // BEAT 3 (4.20 - 6.20s): HEROIC SANTA STRIDE & AXE DECAPITATION
    if (seqTime < 6.20) {
      root.visible = true;
      const local = seqTime - 4.20;

      const walkU = Math.min(1, local / 0.92);
      root.position.lerpVectors(entryStart, chopPos, walkU);
      // Heavy striding bob keeping boots grounded cleanly at y = 0
      const stepBob = walkU < 1 ? Math.abs(Math.sin(walkU * Math.PI * 3)) * 0.08 : 0;
      heroicPlane.position.y = HEROIC_H * 0.5 + stepBob;

      // Windup lean back -> forceful chopping recoil lunge at 5.42s!
      if (local >= 0.72 && local < 1.15) {
        const w = (local - 0.72) / 0.43;
        heroicPlane.rotation.z = -0.14 * w;
        heroicPlane.scale.set(1 + w * 0.05, 1 + w * 0.04, 1);
      } else if (local >= 1.15 && local < 1.45) {
        const sw = (local - 1.15) / 0.30;
        heroicPlane.rotation.z = -0.14 + sw * 0.32;
        heroicPlane.scale.set(1.05 - sw * 0.04, 1.04 - sw * 0.04, 1);
      } else {
        heroicPlane.rotation.z *= Math.exp(-6 * dt);
        heroicPlane.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 6));
      }

      if (seqTime >= 5.42 && !fAxeChop) {
        fAxeChop = true;
        slashTimer = 0.22;
        if (callbacks.onAxeChop) callbacks.onAxeChop();
      }

      playerCam.setCinematicFov(48);
      const lookTarget = fAxeChop
        ? new THREE.Vector3(1.15, 0.58, -0.35)
        : new THREE.Vector3(1.85, 1.25, -1.05);
      playerCam.setCinematicLookAt(lookTarget, 4.5);
      return;
    }

    // BEAT 4 (6.20 - 8.20s): EXACT 2.0s DEAD-SILENT RELIEF PAUSE
    if (seqTime < 8.20) {
      if (!fSilence) {
        fSilence = true;
        if (callbacks.onSilenceStart) callbacks.onSilenceStart();
      }
      // Subtle backlit chest heave in total eerie silence
      const heave = Math.sin((seqTime - 6.20) * 2.4) * 0.018;
      heroicPlane.scale.set(1 + heave * 0.5, 1 + heave, 1);
      heroicPlane.rotation.z *= Math.exp(-5 * dt);
      playerCam.setCinematicFov(48);
      playerCam.setCinematicLookAt(new THREE.Vector3(root.position.x, 1.62, root.position.z), 2.8);
      return;
    }

    // BEAT 5 (8.20 - 11.80s): UNOCCLUDED KIRA-STYLE EVIL LAUGH (santa_grin.jpeg!)
    if (seqTime < 11.80) {
      if (!fBoneCrack) {
        fBoneCrack = true;
        if (callbacks.onBoneCrack) callbacks.onBoneCrack();
        if (grinTex) {
          portraitMat.map = grinTex;
          portraitMat.needsUpdate = true;
        }
      }

      const local = seqTime - 8.20; // 0..3.60s

      if (seqTime >= 8.60 && !fEvilLaugh) {
        fEvilLaugh = true;
        if (callbacks.onEvilLaughStart) callbacks.onEvilLaughStart();
      }

      // Crossfade cleanly from heroic silhouette into unoccluded close-up santa_grin.jpeg plane!
      const revealU = Math.min(1, local / 0.55);
      heroicMat.opacity = Math.max(0.22, 1 - revealU * 0.78);

      portraitGroup.visible = true;
      // Place portrait slightly in front of Santa's body toward camera so ZERO geometry can ever occlude it!
      const toCam = new THREE.Vector3().subVectors(camPos, root.position).setY(0).normalize();
      portraitGroup.position.set(
        root.position.x + toCam.x * 0.42,
        1.78,
        root.position.z + toCam.z * 0.42
      );
      // Strictly face directly at the player's camera every frame!
      portraitGroup.lookAt(camPos);

      // Live AnalyserNode RMS energy from evil-laugh.mp3 drives physical manic laughter shudders!
      const laughEnergy = getLaughEnergy ? getLaughEnergy() : 0;
      const tiltRad = THREE.MathUtils.degToRad(16) * revealU; // ~16° creepy unhinged sideways tilt!
      const shudderRoll = Math.cos(seqTime * 31) * laughEnergy * 0.14;
      const shudderY = Math.sin(seqTime * 36) * laughEnergy * 0.045;
      const shudderScale = 1.0 + laughEnergy * 0.065;

      portraitPlane.rotation.z = tiltRad + shudderRoll;
      portraitPlane.position.set(Math.sin(seqTime * 25) * laughEnergy * 0.025, shudderY, 0);
      portraitPlane.scale.setScalar(shudderScale);

      // Rising pale-blue cold under-light glow illuminating his wide-eyed grin
      underLightStrength = Math.min(1.0, local / 1.1);
      portraitMat.opacity = Math.min(1.0, revealU * 1.15);
      const bright = 0.55 + underLightStrength * 0.45 + laughEnergy * 0.12;
      portraitMat.color.setRGB(bright * 0.88, bright * 0.96, bright * 1.08);

      // Smooth dolly & FOV zoom tight onto santa_grin.jpeg (48° -> 30°)
      const dollyU = Math.min(1, local / 3.4);
      playerCam.setDollyForward(dollyU * 0.92);
      playerCam.setCinematicFov(48 - dollyU * 18);
      playerCam.setCinematicLookAt(portraitGroup.position, 9.0);
      return;
    }

    // BEAT 6 (11.80 - 13.60s): SNAP UPRIGHT TO santa_zombie.jpg & VIOLENT LENS LUNGE!
    if (seqTime < 13.60) {
      if (!fZombieSnap) {
        fZombieSnap = true;
        heroicMat.opacity = 0;
        root.visible = false;
        lungeStart.copy(portraitGroup.position);
        if (zombieTex) {
          portraitMat.map = zombieTex;
          portraitMat.needsUpdate = true;
        }
        if (callbacks.onZombieSnapAndLunge) callbacks.onZombieSnapAndLunge();
      }

      const local = seqTime - 11.80; // 0..1.80s
      const sprintU = local < 0.18 ? 0 : Math.min(1, (local - 0.18) / 1.48);
      const ease = sprintU * sprintU * (0.35 + 0.65 * sprintU);

      // Accelerate directly into the standing player's camera lens!
      const lensStop = new THREE.Vector3(camPos.x, camPos.y - 0.02, camPos.z - 0.46);
      portraitGroup.position.lerpVectors(lungeStart, lensStop, ease);
      portraitGroup.lookAt(camPos);

      // Snap dead upright (0° base) with violent roaring shake
      portraitPlane.rotation.z = Math.sin(local * 52) * (0.06 + sprintU * 0.10);
      portraitPlane.position.set(
        (Math.random() - 0.5) * 0.08 * (0.5 + sprintU),
        (Math.random() - 0.5) * 0.08 * (0.5 + sprintU),
        0
      );
      portraitPlane.scale.setScalar(1.06 + ease * 0.65);

      // Harsh cold pale-blue/white strobe under-light flicker
      const strobe = Math.sin(local * 72) > -0.18 ? 1.25 : 0.62;
      portraitMat.opacity = 1.0;
      portraitMat.color.setRGB(strobe * 0.86, strobe * 0.96, strobe * 1.1);
      underLightStrength = strobe;

      playerCam.setCinematicFov(30 + sprintU * 26);
      playerCam.setCinematicLookAt(portraitGroup.position, 18.0);
      playerCam.addShake(0.07 + sprintU * 0.18);
      return;
    }

    // BEAT 7 (13.60 - 14.80s): HARD SLAM TO #000000 -> 1.2s DEAD SILENCE -> TRUE ENDING
    if (!fCutBlack) {
      fCutBlack = true;
      portraitGroup.visible = false;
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
    slashTimer = 0;
    root.visible = false;
    portraitGroup.visible = false;
    portraitMat.opacity = 0;
    heroicMat.opacity = 1;
    slashMat.opacity = 0;
    if (grinTex) {
      portraitMat.map = grinTex;
      portraitMat.needsUpdate = true;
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
    isActive: () => active,
    update,
    reset
  };
}
