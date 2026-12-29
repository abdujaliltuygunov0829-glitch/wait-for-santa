// Lightweight cannon-es Real-Time 3D Physics World
// Handles static room/fort colliders, dynamic snowballs, 6 rigid-body wrapped gifts,
// detaching breakable tree baubles, spilling coal lumps, wood door splinters, and decapitated head body.

import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export function createPhysicsWorld(scene) {
  const world = new CANNON.World();
  world.gravity.set(0, -9.82, 0);
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;

  // Materials & contacts
  const floorMat = new CANNON.Material('floor');
  const giftMat = new CANNON.Material('gift');
  const ballMat = new CANNON.Material('snowball');
  const coalMat = new CANNON.Material('coal');
  const headMat = new CANNON.Material('head');

  world.addContactMaterial(new CANNON.ContactMaterial(floorMat, giftMat, { friction: 0.42, restitution: 0.18 }));
  world.addContactMaterial(new CANNON.ContactMaterial(giftMat, giftMat, { friction: 0.35, restitution: 0.25 }));
  world.addContactMaterial(new CANNON.ContactMaterial(floorMat, coalMat, { friction: 0.45, restitution: 0.42 }));
  world.addContactMaterial(new CANNON.ContactMaterial(floorMat, headMat, { friction: 0.55, restitution: 0.38 }));
  world.addContactMaterial(new CANNON.ContactMaterial(floorMat, ballMat, { friction: 0.2, restitution: 0.1 }));

  const dynamicPairs = []; // { mesh, body, tag, life, maxLife, onCollide, hitProcessed }
  const debugGroup = new THREE.Group();
  debugGroup.visible = false;
  scene.add(debugGroup);
  const debugWireMat = new THREE.MeshBasicMaterial({ color: 0x38ff9c, wireframe: true, transparent: true, opacity: 0.55 });

  function addDebugShape(shape, body) {
    let geo;
    if (shape instanceof CANNON.Box) {
      geo = new THREE.BoxGeometry(shape.halfExtents.x * 2, shape.halfExtents.y * 2, shape.halfExtents.z * 2);
    } else if (shape instanceof CANNON.Sphere) {
      geo = new THREE.SphereGeometry(shape.radius, 8, 6);
    } else {
      return null;
    }
    const m = new THREE.Mesh(geo, debugWireMat);
    m.userData.body = body;
    debugGroup.add(m);
    return m;
  }

  function addStaticBox(hx, hy, hz, x, y, z) {
    const shape = new CANNON.Box(new CANNON.Vec3(hx, hy, hz));
    const body = new CANNON.Body({ mass: 0, material: floorMat });
    body.addShape(shape);
    body.position.set(x, y, z);
    world.addBody(body);
    addDebugShape(shape, body);
    return body;
  }

  // Static Room Colliders (rear +Z wall extended to z=+5.1, pillow fort pulled back ~1.45m)
  addStaticBox(5.5, 0.2, 5.8, 0, -0.2, 0.85);        // Hardwood floor
  addStaticBox(0.2, 1.8, 4.6, -4.6, 1.7, 0.85);      // Left wall
  addStaticBox(4.8, 1.8, 0.2, 0, 1.7, -3.6);         // Back wall
  addStaticBox(4.8, 1.8, 0.2, 0, 1.7, 5.3);          // Extended behind-fort rear wall
  addStaticBox(0.2, 1.8, 1.0, 4.6, 1.7, -2.65);      // Right wall (north of door)
  addStaticBox(0.2, 1.8, 2.9, 4.6, 1.7, 2.45);       // Right wall (south of door)
  addStaticBox(0.65, 0.78, 1.15, -3.9, 0.78, -1.1);  // Fireplace & mantel collider
  addStaticBox(0.24, 1.4, 0.24, 0, 1.4, -2.35);      // Christmas tree trunk collider
  addStaticBox(1.35, 0.20, 0.24, 0, 0.20, 2.96);     // Pulled-back pillow-fort front cushion parapet

  // Register a dynamic rigid body synced to a Three.js Object3D
  function registerDynamic(mesh, body, opts = {}) {
    world.addBody(body);
    const dbgMesh = addDebugShape(body.shapes[0], body);
    const entry = {
      mesh,
      body,
      dbgMesh,
      tag: opts.tag || 'dynamic',
      life: 0,
      maxLife: opts.maxLife ?? Infinity,
      removeMeshOnExpire: opts.removeMeshOnExpire ?? true,
      onCollide: opts.onCollide || null,
      hitProcessed: false
    };

    if (entry.onCollide) {
      body.addEventListener('collide', (ev) => {
        entry.onCollide(ev, entry);
      });
    }

    dynamicPairs.push(entry);
    return entry;
  }

  function removeEntry(entry) {
    const idx = dynamicPairs.indexOf(entry);
    if (idx !== -1) dynamicPairs.splice(idx, 1);
    try {
      world.removeBody(entry.body);
    } catch (_) {}
    if (entry.dbgMesh) {
      debugGroup.remove(entry.dbgMesh);
      entry.dbgMesh.geometry.dispose();
    }
    if (entry.removeMeshOnExpire && entry.mesh && entry.mesh.parent) {
      entry.mesh.parent.remove(entry.mesh);
    }
  }

  // Spawn a fast 3D physics snowball from sniper muzzle (strictly capped at max 6 active/settled, 3s lifetime!)
  const MAX_SNOWBALLS = 6;
  const snowballGeo = new THREE.SphereGeometry(0.052, 10, 8);
  const snowballVisualMat = new THREE.MeshStandardMaterial({
    color: '#eef8ff',
    emissive: '#6cb8e8',
    emissiveIntensity: 0.55,
    roughness: 0.65
  });

  function spawnSnowball(startPos, velocityVec, onCollide) {
    const existingBalls = dynamicPairs.filter((p) => p.tag === 'snowball');
    if (existingBalls.length >= MAX_SNOWBALLS) {
      existingBalls.sort((a, b) => b.life - a.life);
      const excess = existingBalls.length - MAX_SNOWBALLS + 1;
      for (let i = 0; i < excess && i < existingBalls.length; i++) {
        removeEntry(existingBalls[i]);
      }
    }

    const mesh = new THREE.Mesh(snowballGeo, snowballVisualMat);
    mesh.position.copy(startPos);
    scene.add(mesh);

    const body = new CANNON.Body({
      mass: 0.35,
      material: ballMat,
      linearDamping: 0.04,
      shape: new CANNON.Sphere(0.055)
    });
    body.position.set(startPos.x, startPos.y, startPos.z);
    body.velocity.set(velocityVec.x, velocityVec.y, velocityVec.z);
    body.userData = { isSnowball: true };

    return registerDynamic(mesh, body, {
      tag: 'snowball',
      maxLife: 3.0,
      removeMeshOnExpire: true,
      onCollide
    });
  }

  // Spawn a rigid-body wrapped gift synced to its Three.js Group
  function createGiftBody(mesh, sizeVec, posVec, rotY) {
    const body = new CANNON.Body({
      mass: 1.4,
      material: giftMat,
      linearDamping: 0.32,
      angularDamping: 0.42,
      sleepSpeedLimit: 0.12,
      sleepTimeLimit: 0.6,
      shape: new CANNON.Box(new CANNON.Vec3(sizeVec.x * 0.5, sizeVec.y * 0.5, sizeVec.z * 0.5))
    });
    body.position.set(posVec.x, posVec.y, posVec.z);
    body.quaternion.setFromEuler(0, rotY, 0);
    body.userData = { isGift: true, giftMesh: mesh };
    return registerDynamic(mesh, body, { tag: 'gift', maxLife: Infinity, removeMeshOnExpire: false });
  }

  // Spawn a falling breakable glass bauble (detaches from Christmas tree on snowball hit)
  function spawnFallingBauble(mesh, worldPos, impulseVec, onFloorShatter) {
    const body = new CANNON.Body({
      mass: 0.18,
      material: coalMat,
      linearDamping: 0.08,
      shape: new CANNON.Sphere(0.055)
    });
    body.position.set(worldPos.x, worldPos.y, worldPos.z);
    body.velocity.set(impulseVec.x, impulseVec.y, impulseVec.z);

    return registerDynamic(mesh, body, {
      tag: 'bauble',
      maxLife: 4.0,
      removeMeshOnExpire: true,
      onCollide: (ev, entry) => {
        if (entry.hitProcessed) return;
        // Shatter when striking floor/gifts with downward or brisk impact
        if (entry.body.position.y < 0.25 || ev.contact.getImpactVelocityAlongNormal() > 1.8) {
          entry.hitProcessed = true;
          entry.life = entry.maxLife; // expire immediately
          if (onFloorShatter) {
            onFloorShatter(new THREE.Vector3(entry.body.position.x, Math.max(0.04, entry.body.position.y), entry.body.position.z));
          }
        }
      }
    });
  }

  // Spawn 3-5 physical cannon-es coal lumps spilling from the Chimney Thief's burlap sack (stay on floorboards!)
  const coalGeo = new THREE.DodecahedronGeometry(0.045, 0);
  const coalVisualMat = new THREE.MeshStandardMaterial({
    color: '#17191d',
    roughness: 0.82,
    metalness: 0.18
  });

  function spawnSpilledCoal(originPos, count = 4) {
    // Strictly cap active coal rigid bodies at 20 so cannon-es stays lean (< ~40 total bodies) for mobile FPS!
    const MAX_COAL = 20;
    const existingCoal = dynamicPairs.filter((p) => p.tag === 'coal');
    const excess = existingCoal.length + count - MAX_COAL;
    if (excess > 0) {
      // Prefer recycling oldest settled (sleeping / slow) coal lumps first
      existingCoal.sort((a, b) => b.life - a.life);
      for (let i = 0; i < excess && i < existingCoal.length; i++) {
        removeEntry(existingCoal[i]);
      }
    }

    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(coalGeo, coalVisualMat);
      const s = 0.75 + Math.random() * 0.65;
      m.scale.set(s, s * 0.85, s * 1.1);
      m.position.copy(originPos);
      scene.add(m);

      const body = new CANNON.Body({
        mass: 0.25,
        material: coalMat,
        linearDamping: 0.24,
        angularDamping: 0.3,
        sleepSpeedLimit: 0.1,
        sleepTimeLimit: 0.8,
        shape: new CANNON.Sphere(0.042 * s)
      });
      body.position.set(
        originPos.x + (Math.random() - 0.5) * 0.25,
        originPos.y + Math.random() * 0.2,
        originPos.z + (Math.random() - 0.5) * 0.25
      );
      body.velocity.set(
        (Math.random() - 0.5) * 3.4,
        1.2 + Math.random() * 2.2,
        (Math.random() - 0.5) * 3.4
      );
      body.angularVelocity.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);

      registerDynamic(m, body, { tag: 'coal', maxLife: 45, removeMeshOnExpire: true });
    }
  }

  // Pre-allocated shared unit BoxGeometry + materials for wood planks/splinters (strictly capped at max 10!)
  const MAX_SPLINTERS = 10;
  const splinterUnitGeo = new THREE.BoxGeometry(1, 1, 1);
  const splinterMat = new THREE.MeshStandardMaterial({ color: '#4c321f', roughness: 0.84 });
  const plankDarkMat = new THREE.MeshStandardMaterial({ color: '#352113', roughness: 0.88 });

  function spawnDoorSplinters(doorCenterPos, count = 10) {
    const spawnCount = Math.min(count, MAX_SPLINTERS);
    const existingSplinters = dynamicPairs.filter((p) => p.tag === 'splinter');
    const excess = existingSplinters.length + spawnCount - MAX_SPLINTERS;
    if (excess > 0) {
      existingSplinters.sort((a, b) => b.life - a.life);
      for (let i = 0; i < excess && i < existingSplinters.length; i++) {
        removeEntry(existingSplinters[i]);
      }
    }

    for (let i = 0; i < spawnCount; i++) {
      const isChunkyPlank = i < 5;
      const len = isChunkyPlank ? 0.34 + Math.random() * 0.32 : 0.18 + Math.random() * 0.24;
      const h = isChunkyPlank ? 0.036 + Math.random() * 0.020 : 0.022;
      const w = isChunkyPlank ? 0.075 + Math.random() * 0.050 : 0.034 + Math.random() * 0.032;
      const m = new THREE.Mesh(
        splinterUnitGeo,
        i % 2 === 0 ? splinterMat : plankDarkMat
      );
      m.scale.set(len, h, w);
      m.castShadow = isChunkyPlank;
      m.receiveShadow = true;
      m.position.copy(doorCenterPos);
      scene.add(m);

      const body = new CANNON.Body({
        mass: isChunkyPlank ? 0.48 : 0.22,
        material: coalMat,
        linearDamping: 0.28,
        angularDamping: 0.32,
        sleepSpeedLimit: 0.14,
        sleepTimeLimit: 0.65,
        shape: new CANNON.Box(new CANNON.Vec3(len * 0.5, h * 0.5, w * 0.5))
      });
      body.position.set(
        doorCenterPos.x - 0.18 - Math.random() * 0.12,
        0.45 + Math.random() * 1.55,
        doorCenterPos.z + (Math.random() - 0.5) * 0.92
      );
      body.velocity.set(
        -2.8 - Math.random() * 3.8,
        0.9 + Math.random() * 2.2,
        (Math.random() - 0.5) * 2.4
      );
      body.angularVelocity.set(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12
      );
      registerDynamic(m, body, { tag: 'splinter', maxLife: 9.0, removeMeshOnExpire: true });
    }
  }

  // Spawn the severed Thief Head as a live cannon-es physics rigid body spinning & rolling across floorboards!
  // Uses removeMeshOnExpire: false because severedHeadGroup is pre-allocated & reused across replays!
  function spawnSeveredHead(headMesh, startWorldPos, launchVel, radius = 0.16) {
    headMesh.position.copy(startWorldPos);
    headMesh.visible = true;
    if (!headMesh.parent) scene.add(headMesh);

    const body = new CANNON.Body({
      mass: 2.2,
      material: headMat,
      linearDamping: 0.18,
      angularDamping: 0.22,
      shape: new CANNON.Sphere(radius)
    });
    body.position.set(startWorldPos.x, startWorldPos.y, startWorldPos.z);
    body.velocity.set(launchVel.x, launchVel.y, launchVel.z);
    body.angularVelocity.set(8.5, -11.5, 13.0);

    return registerDynamic(headMesh, body, { tag: 'severed_head', maxLife: 30, removeMeshOnExpire: false });
  }

  // Pre-created warmup meshes (snowball, coal, both splinter materials) compiled behind ENTER screen!
  const warmupGroup = new THREE.Group();
  warmupGroup.name = 'PhysicsWarmupMeshes';
  const wuBall = new THREE.Mesh(snowballGeo, snowballVisualMat);
  wuBall.position.set(-0.2, 0.9, -1.6);
  const wuCoal = new THREE.Mesh(coalGeo, coalVisualMat);
  wuCoal.position.set(0.0, 0.9, -1.6);
  const wuSplint1 = new THREE.Mesh(splinterUnitGeo, splinterMat);
  wuSplint1.scale.set(0.25, 0.03, 0.06);
  wuSplint1.position.set(0.2, 0.9, -1.6);
  const wuSplint2 = new THREE.Mesh(splinterUnitGeo, plankDarkMat);
  wuSplint2.scale.set(0.25, 0.03, 0.06);
  wuSplint2.position.set(0.35, 0.9, -1.6);
  warmupGroup.add(wuBall, wuCoal, wuSplint1, wuSplint2);
  warmupGroup.visible = false;
  scene.add(warmupGroup);

  function setWarmupVisible(on) {
    warmupGroup.visible = on;
  }

  function step(dt) {
    // Strictly max 2 physics substeps per frame to prevent GC/OS hitch spiral-of-death!
    const clampedDt = Math.min(dt, 0.05);
    world.step(1 / 60, clampedDt, 2);

    for (let i = dynamicPairs.length - 1; i >= 0; i--) {
      const p = dynamicPairs[i];
      p.life += clampedDt;
      // Clean up settled splinters once they've rested > 3.5s or tumbled off-screen
      if (p.tag === 'splinter' && (p.body.position.y < -1 || (p.life > 3.5 && p.body.velocity.lengthSquared() < 0.02))) {
        removeEntry(p);
        continue;
      }
      if (p.life >= p.maxLife) {
        removeEntry(p);
        continue;
      }

      if (p.mesh) {
        p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
        p.mesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
      }
      if (p.dbgMesh && debugGroup.visible) {
        p.dbgMesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
        p.dbgMesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
      }
    }

    if (debugGroup.visible) {
      debugGroup.children.forEach((m) => {
        if (m.userData.body && m.userData.body.mass === 0) {
          const b = m.userData.body;
          m.position.set(b.position.x, b.position.y, b.position.z);
        }
      });
    }
  }

  function setDebugVisible(v) {
    debugGroup.visible = v;
  }

  function clearTransientBodies() {
    for (let i = dynamicPairs.length - 1; i >= 0; i--) {
      const p = dynamicPairs[i];
      if (p.tag !== 'gift') {
        removeEntry(p);
      }
    }
  }

  function getBodyCount() {
    return world.bodies.length;
  }

  return {
    world,
    spawnSnowball,
    createGiftBody,
    spawnFallingBauble,
    spawnSpilledCoal,
    spawnDoorSplinters,
    spawnSeveredHead,
    removeEntry,
    step,
    setWarmupVisible,
    setDebugVisible,
    clearTransientBodies,
    getBodyCount
  };
}
