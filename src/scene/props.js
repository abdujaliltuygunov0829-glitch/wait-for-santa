// Interactive 3D Props:
// - Layered Christmas Tree with separate pivoted branch tiers (spring-damped local oscillation!),
//   InstancedMesh pine clusters, RGB bulbs, breakable glass baubles (detach into cannon-es spheres!),
//   and Hero MeshPhysicalMaterial Snow Globe
// - 6 cannon-es rigid-body wrapped gift boxes with ribbons/bows and local melting snow-splat decals
// - Real hinged right-wall wooden exterior front door with integrated frosted transom & cannon-es splinters

import * as THREE from 'three';
import * as CANNON from 'cannon-es';

function createGiftWrapTexture(bgHex, stripeHex, pattern = 'plaid') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bgHex;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = stripeHex;
  if (pattern === 'plaid') {
    for (let i = 0; i < 128; i += 32) {
      g.fillRect(i, 0, 8, 128);
      g.fillRect(0, i, 128, 8);
    }
  } else {
    for (let y = 16; y < 128; y += 32) {
      for (let x = 16; x < 128; x += 32) {
        g.beginPath();
        g.arc(x, y, 5, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSplatTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(235, 248, 255, 0.92)');
  grad.addColorStop(0.55, 'rgba(195, 230, 252, 0.62)');
  grad.addColorStop(1, 'rgba(195, 230, 252, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function buildPivotedChristmasTree(scene, treeBasePos) {
  const treeRoot = new THREE.Group();
  treeRoot.position.copy(treeBasePos);
  scene.add(treeRoot);

  // Real wooden trunk
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.14, 2.55, 8),
    new THREE.MeshStandardMaterial({ color: '#2b1b11', roughness: 0.95 })
  );
  trunk.position.y = 1.28;
  treeRoot.add(trunk);

  // Separate pivoted branch-tier groups (spring-damped local oscillation when hit!)
  const pineMat = new THREE.MeshStandardMaterial({ color: '#142c1a', roughness: 0.9 });
  const branchPivots = [];
  const hitTargets = []; // raycastable branch collision proxy cones
  const baubles = [];    // breakable glass ornaments

  const tierSpecs = [
    { y: 0.76, radius: 1.02, boughs: 9, clusterPerBough: 5 },
    { y: 1.30, radius: 0.84, boughs: 8, clusterPerBough: 4 },
    { y: 1.82, radius: 0.64, boughs: 7, clusterPerBough: 4 },
    { y: 2.30, radius: 0.42, boughs: 6, clusterPerBough: 3 }
  ];

  const pineGeo = new THREE.ConeGeometry(0.19, 0.42, 6);
  const baubleGeo = new THREE.SphereGeometry(0.055, 10, 8);
  const baubleColors = [0x9e2228, 0xc29842, 0x2d6288, 0xb6c4ce];
  const bulbColors = [0xff3b30, 0xffcc33, 0x30d158, 0x3aa0ff, 0xff7b29];
  const dummy = new THREE.Object3D();

  // Instanced RGB fairy lights across the tree
  const totalBulbs = 44;
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 2.2,
    roughness: 0.3
  });
  const bulbInstanced = new THREE.InstancedMesh(new THREE.SphereGeometry(0.025, 6, 6), bulbMat, totalBulbs);
  const bulbMeta = [];
  let bulbIdx = 0;

  tierSpecs.forEach((tier, tIdx) => {
    for (let b = 0; b < tier.boughs; b++) {
      const ang = (b / tier.boughs) * Math.PI * 2 + tIdx * 0.45;
      const pivot = new THREE.Group();
      pivot.position.set(0, tier.y, 0);
      pivot.rotation.y = ang;
      pivot.userData = {
        baseRotX: 0,
        baseRotZ: 0,
        velX: 0,
        velZ: 0,
        curX: 0,
        curZ: 0,
        bulbIndices: []
      };

      // InstancedMesh pine clusters on this branch pivot
      const inst = new THREE.InstancedMesh(pineGeo, pineMat, tier.clusterPerBough);
      for (let c = 0; c < tier.clusterPerBough; c++) {
        const u = (c + 0.5) / tier.clusterPerBough;
        const dist = u * tier.radius;
        dummy.position.set(0, -u * 0.14, dist);
        dummy.rotation.set(Math.PI * 0.46, (c % 2) * 0.6, 0);
        const sc = 1.15 - u * 0.42;
        dummy.scale.set(sc, sc * 1.15, sc);
        dummy.updateMatrix();
        inst.setMatrixAt(c, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = tIdx < 2;
      pivot.add(inst);

      // Invisible raycast proxy for shooting this individual branch!
      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.28, tier.radius),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(0, -0.04, tier.radius * 0.52);
      hitBox.userData = { isBranch: true, pivot };
      pivot.add(hitBox);
      hitTargets.push(hitBox);

      // Place 1-2 RGB bulbs on this branch in the instanced mesh
      if (bulbIdx < totalBulbs) {
        const bx = Math.sin(ang) * tier.radius * 0.85;
        const bz = Math.cos(ang) * tier.radius * 0.85;
        const by = tier.y - 0.08;
        dummy.position.set(bx, by, bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        bulbInstanced.setMatrixAt(bulbIdx, dummy.matrix);
        const col = new THREE.Color(bulbColors[bulbIdx % bulbColors.length]);
        bulbInstanced.setColorAt(bulbIdx, col);
        bulbMeta.push({ color: col, broken: false, pos: new THREE.Vector3(bx, by, bz), phase: bulbIdx * 0.7 });
        pivot.userData.bulbIndices.push(bulbIdx);
        bulbIdx++;
      }

      // Attach breakable glass baubles to front/side outer boughs (skipping Hero Snow Globe pocket)
      const isFrontCenter = Math.cos(ang) > 0.72 && Math.abs(Math.sin(ang)) < 0.45 && tIdx === 1;
      if (!isFrontCenter && b % 2 === 0 && baubles.length < 14) {
        const col = baubleColors[baubles.length % baubleColors.length];
        const bMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.2, metalness: 0.72 });
        const bMesh = new THREE.Mesh(baubleGeo, bMat);
        bMesh.position.set(0, -0.14, tier.radius * 0.82);
        bMesh.userData = {
          isBauble: true,
          detached: false,
          pivot,
          homeLocalPos: bMesh.position.clone()
        };
        pivot.add(bMesh);
        baubles.push(bMesh);
        hitTargets.push(bMesh);
      }

      treeRoot.add(pivot);
      branchPivots.push(pivot);
    }
  });

  // Top spire cone
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.56, 7), pineMat);
  spire.position.y = 2.74;
  treeRoot.add(spire);

  bulbInstanced.count = bulbIdx;
  bulbInstanced.instanceMatrix.needsUpdate = true;
  if (bulbInstanced.instanceColor) bulbInstanced.instanceColor.needsUpdate = true;
  treeRoot.add(bulbInstanced);

  return { treeRoot, branchPivots, hitTargets, baubles, bulbInstanced, bulbMat, bulbMeta };
}

function buildHeroSnowGlobe() {
  const globeGroup = new THREE.Group();
  const brassMat = new THREE.MeshStandardMaterial({ color: '#9e7d43', roughness: 0.32, metalness: 0.85 });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.042, 12), brassMat);
  cap.position.y = 0.21;
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.135, 0.16, 0.068, 14),
    new THREE.MeshStandardMaterial({ color: '#3c291b', roughness: 0.62 })
  );
  base.position.y = -0.175;
  globeGroup.add(cap, base);

  // Tiny snowy cabin inside
  const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.072, 0.09), new THREE.MeshStandardMaterial({ color: '#4d3a2c', roughness: 0.9 }));
  cabinBody.position.y = -0.065;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.062, 4), new THREE.MeshStandardMaterial({ color: '#e5f0fa', roughness: 0.8 }));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = -0.005;
  const cabinWindowMat = new THREE.MeshStandardMaterial({
    color: '#ffdd99',
    emissive: new THREE.Color('#ffaa44'),
    emissiveIntensity: 1.2,
    roughness: 0.4
  });
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.048, 0.022), cabinWindowMat);
  win.position.set(0, -0.064, 0.047);
  globeGroup.add(cabinBody, roof, win);

  // Crystal-clear glossy glass without expensive full-scene transmission FBO double-render pass!
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#d8ecff',
    emissive: new THREE.Color('#70b8ff'),
    emissiveIntensity: 0.0,
    roughness: 0.06,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.92,
    transparent: true,
    opacity: 0.30,
    depthWrite: false
  });
  globeGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.20, 22, 18), glassMat));
  return { globeGroup, cabinWindowMat, glassMat };
}

function buildRightWallDoor(frostMat) {
  // Mounted cleanly INSIDE the right wall frame at x = +4.4, z = -1.05, facing -X into the room!
  const doorRoot = new THREE.Group();
  doorRoot.position.set(4.4, 0, -1.05);
  doorRoot.rotation.y = -Math.PI / 2; // local +Z faces inward (-X into the room)

  const frameMat = new THREE.MeshStandardMaterial({ color: '#6b665e', roughness: 0.82 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#4c321f', roughness: 0.78 });
  const panelMat = new THREE.MeshStandardMaterial({ color: '#382416', roughness: 0.85 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#7a643d', roughness: 0.45, metalness: 0.75 });

  // Outer frame jambs, header, transom bar (flush inside right wall cutout)
  const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.70, 0.24), frameMat);
  jambL.position.set(-0.60, 1.35, 0);
  const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.70, 0.24), frameMat);
  jambR.position.set(0.60, 1.35, 0);
  const header = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.10, 0.24), frameMat);
  header.position.set(0, 2.66, 0);
  const transomBar = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.08, 0.22), frameMat);
  transomBar.position.set(0, 2.22, 0);
  doorRoot.add(jambL, jambR, header, transomBar);

  // Integrated frosted transom window inside frame
  const transom = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.36), frostMat);
  transom.position.set(0, 2.44, 0);
  doorRoot.add(transom);

  // Hinged door leaf swinging INWARD into the room (+Z local -> -X world)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.56, 0, 0.02); // hinge on north jamb
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.18, 0.075), woodMat);
  leaf.position.set(0.56, 1.09, 0);
  leaf.castShadow = true;
  leaf.receiveShadow = true;
  doorPivot.add(leaf);

  const panels = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 2; c++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.52, 0.086), panelMat);
      p.position.set(0.56 + (c === 0 ? -0.24 : 0.24), 0.42 + r * 0.67, 0);
      doorPivot.add(p);
      panels.push(p);
    }
  }

  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), brassMat);
  knob.position.set(1.0, 0.98, 0.065);
  doorPivot.add(knob);

  doorRoot.add(doorPivot);
  return { doorRoot, doorPivot, panels };
}

export function createProps(scene, roomRefs, physics, particles) {
  const treeObj = buildPivotedChristmasTree(scene, roomRefs.treeBasePos);

  const { globeGroup, cabinWindowMat, glassMat } = buildHeroSnowGlobe();
  globeGroup.position.set(0.0, 1.38, -1.62);
  scene.add(globeGroup);

  const doorObj = buildRightWallDoor(roomRefs.frostMat);
  scene.add(doorObj.doorRoot);

  // 6 separate cannon-es rigid-body wrapped gift boxes resting physically on the oak floorboards
  const splatTex = createSplatTexture();
  const giftSpecs = [
    { pos: [-1.05, 0.22, -1.78], size: [0.44, 0.44, 0.40], rotY: 0.28, bg: '#1e4228', stripe: '#7a2222', ribbon: '#9e7c3c', pat: 'plaid' },
    { pos: [-0.46, 0.16, -1.48], size: [0.48, 0.32, 0.40], rotY: -0.14, bg: '#7c2020', stripe: '#c9a66b', ribbon: '#b5934c', pat: 'dots' },
    { pos: [0.22, 0.21, -1.46],  size: [0.46, 0.42, 0.42], rotY: 0.18, bg: '#cfc5b0', stripe: '#7a2525', ribbon: '#8a1f1f', pat: 'dots' },
    { pos: [0.92, 0.24, -1.72],  size: [0.40, 0.48, 0.38], rotY: -0.32, bg: '#6e2124', stripe: '#d4c8b4', ribbon: '#a88642', pat: 'plaid' },
    { pos: [-0.74, 0.18, -2.18], size: [0.38, 0.36, 0.36], rotY: 0.44, bg: '#223852', stripe: '#c2cdd8', ribbon: '#b89448', pat: 'dots' },
    { pos: [0.68, 0.19, -2.14],  size: [0.42, 0.38, 0.38], rotY: -0.40, bg: '#284a32', stripe: '#d4c8b4', ribbon: '#942828', pat: 'plaid' }
  ];

  const gifts = [];
  const fadingSplats = [];

  giftSpecs.forEach((s, idx) => {
    const g = new THREE.Group();
    const wrapMat = new THREE.MeshStandardMaterial({
      map: createGiftWrapTexture(s.bg, s.stripe, s.pat),
      roughness: 0.72
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(s.size[0], s.size[1], s.size[2]), wrapMat);
    box.castShadow = true;
    box.receiveShadow = true;
    box.userData = { isGiftBox: true, giftIndex: idx };
    g.add(box);

    const ribMat = new THREE.MeshStandardMaterial({ color: s.ribbon, roughness: 0.45, metalness: 0.22 });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(s.size[0] + 0.012, s.size[1] + 0.012, 0.045), ribMat));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.045, s.size[1] + 0.012, s.size[2] + 0.012), ribMat));

    g.position.set(s.pos[0], s.pos[1], s.pos[2]);
    g.rotation.y = s.rotY;
    scene.add(g);

    const physEntry = physics.createGiftBody(
      g,
      new THREE.Vector3(...s.size),
      new THREE.Vector3(...s.pos),
      s.rotY
    );

    gifts.push({
      index: idx,
      group: g,
      boxMesh: box,
      physEntry,
      homePos: new THREE.Vector3(...s.pos),
      homeRotY: s.rotY,
      stolen: false
    });
  });

  let doorSmashed = false;
  let doorAngle = 0;
  let doorAngVel = 0;
  let globeSwing = 0;
  let globeThreatPulse = 0;

  // Apply real directional impulse + torque to a rigid-body gift AND attach a fading local snow-splat decal!
  function hitGift(giftIndex, worldHitPoint, shotDir) {
    const gift = gifts[giftIndex];
    if (!gift || gift.stolen) return;

    const body = gift.physEntry.body;
    body.wakeUp();
    const imp = new CANNON.Vec3(shotDir.x * 4.8, 1.35, shotDir.z * 4.8);
    const localRel = new CANNON.Vec3(
      worldHitPoint.x - body.position.x,
      worldHitPoint.y - body.position.y,
      worldHitPoint.z - body.position.z
    );
    body.applyImpulse(imp, localRel);

    // Attach local snow-splat decal onto that gift's face (fades over ~10s)
    const localPt = gift.group.worldToLocal(worldHitPoint.clone());
    const splatMat = new THREE.MeshBasicMaterial({
      map: splatTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    const splat = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), splatMat);
    splat.position.copy(localPt).multiplyScalar(1.03);
    splat.lookAt(localPt.clone().multiplyScalar(2));
    gift.group.add(splat);
    fadingSplats.push({ mesh: splat, life: 0, maxLife: 10.0 });
  }

  // Localized 3D branch pivot spring oscillation + detachable glass bauble shattering!
  function hitTreeObject(hitMesh, worldHitPoint, shotDir, onBaubleShatter) {
    if (hitMesh.userData.isBauble && !hitMesh.userData.detached) {
      hitMesh.userData.detached = true;
      const wp = new THREE.Vector3();
      hitMesh.getWorldPosition(wp);

      // Detach from branch pivot into scene + spawn live cannon-es falling bauble!
      const fallingClone = hitMesh.clone();
      hitMesh.visible = false;
      fallingClone.position.copy(wp);
      scene.add(fallingClone);

      const launchVel = shotDir.clone().multiplyScalar(3.2).add(new THREE.Vector3(0, 1.1, 0));
      physics.spawnFallingBauble(fallingClone, wp, launchVel, (shatterPos) => {
        if (particles) particles.spawnGlassShatter(shatterPos);
        if (onBaubleShatter) onBaubleShatter(shatterPos);
      });

      // Extinguish bulb on this branch pivot
      const pivot = hitMesh.userData.pivot;
      if (pivot && pivot.userData.bulbIndices) {
        pivot.userData.bulbIndices.forEach((bIdx) => {
          if (treeObj.bulbMeta[bIdx]) treeObj.bulbMeta[bIdx].broken = true;
        });
      }
      if (pivot) {
        pivot.userData.velX += 4.2;
        pivot.userData.velZ += (Math.random() - 0.5) * 3.8;
      }
      return 'bauble';
    }

    if (hitMesh.userData.isBranch && hitMesh.userData.pivot) {
      const pivot = hitMesh.userData.pivot;
      pivot.userData.velX += 3.6;
      pivot.userData.velZ += (Math.random() - 0.5) * 4.2;
      if (particles) particles.spawnPineBurst(worldHitPoint);
      return 'branch';
    }
    return null;
  }

  function setTreeLightsActive(active, t, intensityMul = 1.0) {
    treeObj.bulbMat.emissiveIntensity = active ? 2.2 * intensityMul : 0;
    const black = new THREE.Color(0x050505);
    for (let i = 0; i < treeObj.bulbMeta.length; i++) {
      const m = treeObj.bulbMeta[i];
      if (!active || m.broken) {
        treeObj.bulbInstanced.setColorAt(i, black);
      } else {
        const tw = 0.65 + 0.35 * Math.sin(t * 4.5 + m.phase);
        treeObj.bulbInstanced.setColorAt(i, m.color.clone().multiplyScalar(tw));
      }
    }
    if (treeObj.bulbInstanced.instanceColor) treeObj.bulbInstanced.instanceColor.needsUpdate = true;
  }

  function smashDoor() {
    if (doorSmashed) return;
    doorSmashed = true;
    doorAngVel = 9.2; // kicks violently inward ~115° and slightly askew off top hinge!
    if (doorObj.panels[1]) doorObj.panels[1].visible = false;
    if (doorObj.panels[2]) doorObj.panels[2].visible = false;
    if (doorObj.panels[3]) doorObj.panels[3].visible = false;
    physics.spawnDoorSplinters(roomRefs.doorCenterPos, 15);
  }

  function rattleTreeNearGlobe(strength = 1.0) {
    for (let i = 0; i < treeObj.branchPivots.length; i++) {
      if (i % 3 !== 0) continue;
      const u = treeObj.branchPivots[i].userData;
      u.velX += (1.2 + Math.random() * 1.4) * strength;
      u.velZ += (Math.random() - 0.5) * 2.2 * strength;
    }
  }

  function stealGift(index) {
    const g = gifts[index];
    if (!g || g.stolen) return false;
    g.stolen = true;
    g.group.visible = false;
    g.physEntry.body.collisionResponse = false;
    g.physEntry.body.mass = 0;
    g.physEntry.body.position.set(0, -10, 0);
    g.physEntry.body.velocity.set(0, 0, 0);
    g.physEntry.body.updateMassProperties();
    return true;
  }

  function getRemainingGifts() {
    return gifts.filter((g) => !g.stolen);
  }

  function setGlobeThreatPulse(v) {
    globeThreatPulse = v;
  }

  function joltGlobe(amt = 0.25) {
    globeSwing = Math.min(0.5, globeSwing + amt);
  }

  function update(dt, elapsed) {
    // Spring-damped oscillation of individual Christmas tree branch pivots
    const k = 42;
    const damp = 5.5;
    for (let i = 0; i < treeObj.branchPivots.length; i++) {
      const p = treeObj.branchPivots[i];
      const u = p.userData;
      if (Math.abs(u.curX) > 0.0005 || Math.abs(u.velX) > 0.0005 || Math.abs(u.curZ) > 0.0005 || Math.abs(u.velZ) > 0.0005) {
        u.velX += (-k * u.curX - damp * u.velX) * dt;
        u.velZ += (-k * u.curZ - damp * u.velZ) * dt;
        u.curX += u.velX * dt;
        u.curZ += u.velZ * dt;
        p.rotation.x = u.curX;
        p.rotation.z = u.curZ;
      }
    }

    // Snow globe sway + subtle cold threat shimmer
    globeSwing *= Math.exp(-2.4 * dt);
    const threatJig = globeThreatPulse > 0 ? Math.sin(elapsed * 18) * 0.06 * globeThreatPulse : 0;
    globeGroup.rotation.z = Math.sin(elapsed * 1.4) * 0.018 + Math.sin(elapsed * 11) * globeSwing + threatJig;
    glassMat.emissiveIntensity = globeThreatPulse > 0 ? 0.25 + 0.35 * Math.sin(elapsed * 12) * globeThreatPulse : 0;

    // Smashed door swing physics (~115° wide + knocked askew off top hinge!)
    if (doorSmashed) {
      const target = 2.02; // ~116 deg inward open
      if (doorAngle < target) {
        doorAngle += doorAngVel * dt;
        doorAngVel *= Math.exp(-1.35 * dt);
        if (doorAngle >= target) {
          doorAngle = target;
          doorAngVel = -doorAngVel * 0.24;
        }
      } else {
        doorAngle += (target - doorAngle) * Math.min(1, dt * 4);
      }
      const askewU = Math.min(1, doorAngle / target);
      doorObj.doorPivot.rotation.y = doorAngle;
      doorObj.doorPivot.rotation.z = -0.075 * askewU; // visibly sagging/tilted off top hinge
      doorObj.doorPivot.rotation.x = 0.042 * askewU;
    }

    // Melt fading gift snow splats
    for (let i = fadingSplats.length - 1; i >= 0; i--) {
      const s = fadingSplats[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        if (s.mesh.parent) s.mesh.parent.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        fadingSplats.splice(i, 1);
      } else if (s.life > s.maxLife * 0.55) {
        const u = (s.life - s.maxLife * 0.55) / (s.maxLife * 0.45);
        s.mesh.material.opacity = 0.85 * (1 - u);
      }
    }
  }

  function reset() {
    doorSmashed = false;
    doorAngle = 0;
    doorAngVel = 0;
    doorObj.doorPivot.rotation.set(0, 0, 0);
    doorObj.panels.forEach((p) => (p.visible = true));
    globeGroup.visible = true;
    globeSwing = 0;
    globeThreatPulse = 0;

    // Reset tree branches, baubles & bulbs
    treeObj.branchPivots.forEach((p) => {
      p.userData.curX = p.userData.curZ = p.userData.velX = p.userData.velZ = 0;
      p.rotation.x = p.rotation.z = 0;
    });
    treeObj.baubles.forEach((b) => {
      b.userData.detached = false;
      b.visible = true;
      b.position.copy(b.userData.homeLocalPos);
    });
    treeObj.bulbMeta.forEach((m) => (m.broken = false));

    // Clear snow splats
    for (const s of fadingSplats) {
      if (s.mesh.parent) s.mesh.parent.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mesh.material.dispose();
    }
    fadingSplats.length = 0;

    // Restore all 6 rigid-body gifts to their starting places
    gifts.forEach((g) => {
      g.stolen = false;
      g.group.visible = true;
      const b = g.physEntry.body;
      b.collisionResponse = true;
      b.mass = 1.4;
      b.updateMassProperties();
      b.position.set(g.homePos.x, g.homePos.y, g.homePos.z);
      b.velocity.set(0, 0, 0);
      b.angularVelocity.set(0, 0, 0);
      b.quaternion.setFromEuler(0, g.homeRotY, 0);
      b.wakeUp();
    });
  }

  return {
    gifts,
    giftMeshes: gifts.map((g) => g.boxMesh),
    treeHitTargets: treeObj.hitTargets,
    globeGroup,
    cabinWindowMat,
    setTreeLightsActive,
    hitGift,
    hitTreeObject,
    smashDoor,
    rattleTreeNearGlobe,
    stealGift,
    getRemainingGifts,
    setGlobeThreatPulse,
    joltGlobe,
    globeWorldPos: new THREE.Vector3(0.0, 1.38, -1.62),
    update,
    reset
  };
}
