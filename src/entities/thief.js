// The Chimney Thief — Tier 2 Zero-Primitive-Shape 2K Billboard Sprite Entity (v2-3d)
// Strictly ZERO CylinderGeometry / SphereGeometry / ConeGeometry body meshes!
// Uses 2K transparent PNG cutouts (thief_stalk.png, thief_lunge.png, thief_recoil.png)
// with grounded contact shadow, lively procedural scurry/hop/lean, cannon-es coal spill,
// and real 3D decapitation splitting thief_lunge.png at the neck into a live rolling cannon-es head!

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.85)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.48)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Slices thief_lunge.png cleanly at the neck/shoulder seam (ySplit = 0.43 from top)
// producing (1) a headless collapsing lower body and (2) a soft-feathered upper head+hat for rolling physics!
function buildDecapitationSplitTextures(lungeImg) {
  if (!lungeImg) return { headlessTex: null, severedHeadTex: null };
  const w = lungeImg.naturalWidth;
  const h = lungeImg.naturalHeight;
  const splitY = Math.round(h * 0.43);

  // 1. Headless lower-body texture (same framing so zero pop on swap!)
  const bCanvas = document.createElement('canvas');
  bCanvas.width = w;
  bCanvas.height = h;
  const bg = bCanvas.getContext('2d');
  bg.drawImage(lungeImg, 0, 0);
  // Clear upper head region above the neck seam with a jagged feathered cut
  bg.globalCompositeOperation = 'destination-out';
  bg.fillStyle = '#000';
  bg.fillRect(0, 0, w, splitY - 14);
  const cutGrad = bg.createLinearGradient(0, splitY - 14, 0, splitY + 30);
  cutGrad.addColorStop(0, 'rgba(0,0,0,1)');
  cutGrad.addColorStop(1, 'rgba(0,0,0,0)');
  bg.fillStyle = cutGrad;
  bg.fillRect(0, splitY - 14, w, 44);
  const headlessTex = new THREE.CanvasTexture(bCanvas);
  headlessTex.colorSpace = THREE.SRGBColorSpace;

  // 2. Cropped upper head + drooping Santa hat (feathered edge + subtle dark neck cap so no hard paper square)
  const size = 512;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hg = hCanvas.getContext('2d');
  // Crop centered around his hooded head & hat in thief_lunge.png (x: 0.24..0.84, y: 0.06..0.46)
  hg.drawImage(lungeImg, w * 0.24, h * 0.06, w * 0.60, h * 0.40, 28, 24, size - 56, size - 64);

  // Dark tattered neck shadow cap at bottom of severed head
  hg.globalCompositeOperation = 'source-atop';
  const neckCap = hg.createLinearGradient(0, size * 0.68, 0, size * 0.94);
  neckCap.addColorStop(0, 'rgba(8, 10, 8, 0)');
  neckCap.addColorStop(1, 'rgba(8, 10, 8, 0.92)');
  hg.fillStyle = neckCap;
  hg.fillRect(0, size * 0.68, size, size * 0.28);

  // Soft radial edge feather so it never shows a rectangular card edge while tumbling
  hg.globalCompositeOperation = 'destination-in';
  const mask = hg.createRadialGradient(size * 0.5, size * 0.48, size * 0.24, size * 0.5, size * 0.5, size * 0.48);
  mask.addColorStop(0.0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.76, 'rgba(255,255,255,0.92)');
  mask.addColorStop(1.0, 'rgba(255,255,255,0)');
  hg.fillStyle = mask;
  hg.fillRect(0, 0, size, size);

  const severedHeadTex = new THREE.CanvasTexture(hCanvas);
  severedHeadTex.colorSpace = THREE.SRGBColorSpace;

  return { headlessTex, severedHeadTex };
}

// Softly feathered elliptical floor decal from chimney_thief_revealed.jpg (only shown AFTER axe chop!)
function buildRevealedFloorDecalTexture(img) {
  if (!img) return null;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  // Crop around the downed olive-green creature & spilled coal in chimney_thief_revealed.jpg
  g.drawImage(img, img.naturalWidth * 0.14, img.naturalHeight * 0.30, img.naturalWidth * 0.78, img.naturalHeight * 0.66, 0, 0, size, size);

  g.globalCompositeOperation = 'destination-in';
  const mask = g.createRadialGradient(size * 0.5, size * 0.52, size * 0.18, size * 0.5, size * 0.52, size * 0.48);
  mask.addColorStop(0.0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.65, 'rgba(255,255,255,0.85)');
  mask.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = mask;
  g.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createChimneyThief(scene, propsRefs, physics, particles, callbacks = {}) {
  const root = new THREE.Group();
  root.name = 'ChimneyThief2KSprite';
  root.visible = false;
  scene.add(root);

  let stalkTex = null;
  let lungeTex = null;
  let recoilTex = null;
  let headlessTex = null;
  let severedHeadTex = null;
  let revealedDecalTex = null;

  // Ground-anchored (pivot y = 0) 2K sprite plane (aspect 900x1200 -> 1.44m x 1.92m)
  const SPRITE_H = 1.92;
  const SPRITE_W = SPRITE_H * 0.75;

  const spriteMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c8d8e8'),
    roughness: 0.85,
    metalness: 0.04,
    transparent: true,
    alphaTest: 0.15,
    side: THREE.DoubleSide
  });

  const billboardPivot = new THREE.Group();
  const spriteMesh = new THREE.Mesh(new THREE.PlaneGeometry(SPRITE_W, SPRITE_H), spriteMat);
  spriteMesh.position.set(0, SPRITE_H * 0.5, 0);
  spriteMesh.castShadow = true;
  billboardPivot.add(spriteMesh);
  root.add(billboardPivot);

  // Subtle pale-blue moonlight rim light attached to Thief so silhouette/coat/sack/claws read crisply in Act 2
  const rimLight = new THREE.PointLight(0x8ec5f6, 1.8, 3.0, 1.5);
  rimLight.position.set(0, 1.35, 0.42);
  billboardPivot.add(rimLight);

  // Grounded contact shadow decal directly beneath bare feet (tracks X/Z & scales with hop height)
  const shadowMat = new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    transparent: true,
    opacity: 0.85,
    depthWrite: false
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.95), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, 0.012, 0);
  root.add(shadowPlane);

  // Fallen olive-green reveal floor decal (hidden until AFTER Santa's axe drops in Act 3!)
  const revealedMat = new THREE.MeshStandardMaterial({
    color: '#d4e0d2',
    roughness: 0.88,
    transparent: true,
    opacity: 0.0,
    depthWrite: false
  });
  const revealedFloorPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.75), revealedMat);
  revealedFloorPlane.rotation.x = -Math.PI / 2;
  revealedFloorPlane.position.set(1.25, 0.016, -0.95);
  revealedFloorPlane.visible = false;
  scene.add(revealedFloorPlane);

  // Generous 1.5x invisible raycast hitbox
  const hitboxMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.65, 1.95, 1.35),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitboxMesh.position.set(0, 0.95, 0);
  hitboxMesh.userData.isThiefHitbox = true;
  root.add(hitboxMesh);

  // Preload all 2K textures before ENTER unlocks
  const preloadPromise = Promise.all([
    loadImage('./assets/sprites/thief_stalk.png'),
    loadImage('./assets/sprites/thief_lunge.png'),
    loadImage('./assets/sprites/thief_recoil.png'),
    loadImage('./assets/refs/chimney_thief_revealed.jpg')
  ]).then(([sImg, lImg, rImg, revImg]) => {
    if (sImg) {
      stalkTex = new THREE.CanvasTexture(sImg);
      stalkTex.colorSpace = THREE.SRGBColorSpace;
      spriteMat.map = stalkTex;
      spriteMat.needsUpdate = true;
    }
    if (lImg) {
      lungeTex = new THREE.CanvasTexture(lImg);
      lungeTex.colorSpace = THREE.SRGBColorSpace;
      const split = buildDecapitationSplitTextures(lImg);
      headlessTex = split.headlessTex;
      severedHeadTex = split.severedHeadTex;
    }
    if (rImg) {
      recoilTex = new THREE.CanvasTexture(rImg);
      recoilTex.colorSpace = THREE.SRGBColorSpace;
    }
    if (revImg) {
      revealedDecalTex = buildRevealedFloorDecalTexture(revImg);
      revealedMat.map = revealedDecalTex;
      revealedMat.needsUpdate = true;
    }
  });

  // Optional external GLB drop-in hook
  loadThiefModel().then((glb) => {
    if (glb) {
      spriteMesh.visible = false;
      root.add(glb);
    }
  });

  function setActiveSprite(tex) {
    if (tex && spriteMat.map !== tex) {
      spriteMat.map = tex;
      spriteMat.needsUpdate = true;
    }
  }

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
  let moveSpeed = 1.65;
  let stridePhase = 0;
  let facingSign = 1;
  let lastSpawnIdx = -1;
  let lastCreakMs = -9999;
  let collapseProgress = 0;
  let decapitated = false;

  const SPAWN_SPOTS = [
    new THREE.Vector3(-3.35, 0, -1.10),
    new THREE.Vector3(-2.45, 0, -2.55),
    new THREE.Vector3(2.45, 0, -2.55),
    new THREE.Vector3(3.45, 0, -1.05)
  ];

  function getStereoPan(worldX) {
    return Math.max(-0.95, Math.min(0.95, worldX / 3.8));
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
    root.visible = true;
    spriteMesh.rotation.set(0, 0, 0);
    spriteMesh.position.set(0, SPRITE_H * 0.5, 0);
    spriteMesh.scale.set(1, 1, 1);
    setActiveSprite(attackType === 'globe' ? lungeTex : stalkTex);
  }

  function onShotHit(shotDir, hitPoint) {
    if (state !== 'stalking' && state !== 'grabbing_globe') return false;
    state = 'recoiling';
    timer = 0.42;
    recoilDir.set(shotDir.x, 0, shotDir.z).normalize();
    propsRefs.setGlobeThreatPulse(0);
    setActiveSprite(recoilTex);

    // Spill 3-5 physical cannon-es coal lumps onto the dark oak floorboards!
    const sackOrigin = root.position.clone().add(new THREE.Vector3(0, 1.05, 0));
    physics.spawnSpilledCoal(sackOrigin, 3 + Math.floor(Math.random() * 3));
    if (particles) particles.spawnFrostBurst(hitPoint, true);

    if (callbacks.onHit) callbacks.onHit(getStereoPan(root.position.x), hitPoint);
    return true;
  }

  // Act 3 Beat 2 (2.2s - 4.2s): Thief stumbles into bright doorway light on center rug!
  function startAct3Showcase() {
    state = 'act3_rush';
    decapitated = false;
    collapseProgress = 0;
    root.visible = true;
    root.position.set(-0.45, 0, -1.55);
    spriteMesh.rotation.set(0, 0, 0);
    spriteMesh.position.set(0, SPRITE_H * 0.5, 0);
    spriteMesh.scale.set(1, 1, 1);
    spriteMat.color.set('#e2ecd8'); // bright doorway light highlights olive-green mottled tones
    rimLight.intensity = 2.6;
    setActiveSprite(lungeTex);
    revealedFloorPlane.visible = false;
    revealedMat.opacity = 0;
  }

  // Act 3 Beat 3 (5.42s): Split thief_lunge.png at neck -> headless lower body collapses,
  // upper cropped head+hat spawns in a LIVE cannon-es rolling rigid body across the floorboards!
  function triggerDecapitation() {
    if (decapitated) return;
    decapitated = true;
    state = 'collapsed';
    collapseProgress = 0;

    // 1. Swap main body plane to headless lower-body cutout
    setActiveSprite(headlessTex || lungeTex);

    // 2. Spawn cropped upper head+hat inside crossed planes attached to a live cannon-es rolling rigid body!
    const headGroup = new THREE.Group();
    const headMat = new THREE.MeshStandardMaterial({
      map: severedHeadTex,
      color: '#d8e4cc',
      roughness: 0.78,
      transparent: true,
      alphaTest: 0.12,
      side: THREE.DoubleSide
    });
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), headMat);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), headMat);
    p2.rotation.y = Math.PI / 2;
    const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52), headMat);
    p3.rotation.x = Math.PI / 2;
    headGroup.add(p1, p2, p3);

    const neckWorld = root.position.clone().add(new THREE.Vector3(0, 1.38, 0));
    const launchVel = new THREE.Vector3(-2.35, 2.55, 3.45);
    physics.spawnSeveredHead(headGroup, neckWorld, launchVel);

    // 3. Burst coal lumps + dark soot dust, and prepare fallen olive-green rug decal to crossfade in
    physics.spawnSpilledCoal(root.position.clone().add(new THREE.Vector3(0, 0.9, 0)), 8);
    if (particles) particles.spawnSootBurst(neckWorld, 24);
    revealedFloorPlane.position.set(root.position.x, 0.016, root.position.z + 0.1);
    revealedFloorPlane.visible = true;
    revealedMat.opacity = 0;
  }

  function getShowcaseFocusPos() {
    return root.position.clone().add(new THREE.Vector3(0, 1.05, 0));
  }

  function update(dt, gameTime, isPlayingAct2, cameraPos) {
    // Keep billboard cleanly Y-axis facing camera (zero primitive geometry!)
    if (root.visible && cameraPos) {
      billboardPivot.lookAt(cameraPos.x, root.position.y, cameraPos.z);
    }

    if (state === 'act3_rush') {
      const dest = new THREE.Vector3(1.20, 0, -1.05);
      const to = new THREE.Vector3().subVectors(dest, root.position);
      to.y = 0;
      if (to.length() > 0.12) {
        to.normalize();
        root.position.addScaledVector(to, 1.25 * dt);
        stridePhase += dt * 11;
        const hop = Math.abs(Math.sin(stridePhase)) * 0.11;
        spriteMesh.position.y = SPRITE_H * 0.5 + hop;
        spriteMesh.rotation.z = Math.sin(stridePhase * 0.5) * 0.08;
        shadowPlane.scale.setScalar(1 - hop * 1.4);
      } else {
        const shiver = Math.sin(gameTime * 22) * 0.04;
        spriteMesh.position.y = SPRITE_H * 0.5;
        spriteMesh.rotation.z = shiver;
      }
      return;
    }

    if (state === 'collapsed') {
      collapseProgress = Math.min(1, collapseProgress + dt * 2.8);
      const ease = 1 - Math.pow(1 - collapseProgress, 3);
      // Tip headless lower body flat onto the rug while softly crossfading in the grounded olive-green reveal decal!
      spriteMesh.rotation.x = -ease * (Math.PI * 0.48);
      spriteMesh.position.y = SPRITE_H * 0.5 * (1 - ease * 0.92);
      spriteMat.opacity = Math.max(0.0, 1 - Math.max(0, (collapseProgress - 0.35) / 0.65));
      revealedMat.opacity = Math.min(0.95, collapseProgress * 1.35);
      shadowMat.opacity = 0.85 * (1 - ease * 0.6);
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
        facingSign = to.x >= 0 ? 1 : -1;
        stridePhase += dt * (moveSpeed * 6.5);

        const hop = Math.abs(Math.sin(stridePhase)) * 0.12;
        const squash = 1.0 + (0.5 - Math.abs(Math.sin(stridePhase))) * 0.08;
        spriteMesh.position.y = SPRITE_H * 0.5 + hop;
        spriteMesh.scale.set(
          (attackType === 'globe' ? 1 : facingSign) * squash,
          1.0 / squash,
          1
        );
        spriteMesh.rotation.z = -facingSign * (0.06 + hop * 0.45);
        shadowPlane.scale.setScalar(1 - hop * 1.6);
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
          setActiveSprite(lungeTex);
          propsRefs.setGlobeThreatPulse(1.0);
        }
      }
      return;
    }

    if (state === 'grabbing_globe') {
      timer -= dt;
      const u = 1 - Math.max(0, timer) / 2.4;
      spriteMesh.scale.set(1 + u * 0.08, 1 + Math.sin(gameTime * 14) * 0.03 + u * 0.08, 1);
      spriteMesh.rotation.z = Math.sin(gameTime * 28) * 0.045;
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
      spriteMesh.position.y = SPRITE_H * 0.5 + Math.sin(u * Math.PI) * 0.22;
      spriteMesh.rotation.z = (recoilDir.x >= 0 ? -1 : 1) * u * 0.48;
      spriteMat.opacity = Math.max(0.15, 1 - u * 0.85);
      if (timer <= 0) {
        root.visible = false;
        spriteMat.opacity = 1;
        spriteMesh.rotation.set(0, 0, 0);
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
    collapseProgress = 0;
    root.visible = false;
    spriteMat.opacity = 1;
    spriteMat.color.set('#c8d8e8');
    rimLight.intensity = 1.8;
    spriteMesh.rotation.set(0, 0, 0);
    spriteMesh.position.set(0, SPRITE_H * 0.5, 0);
    spriteMesh.scale.set(1, 1, 1);
    shadowMat.opacity = 0.85;
    revealedFloorPlane.visible = false;
    revealedMat.opacity = 0;
    setActiveSprite(stalkTex);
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
    isShootable: () => state === 'stalking' || state === 'grabbing_globe',
    update,
    reset
  };
}
