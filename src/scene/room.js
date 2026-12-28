// True 3D Living Room + Cozy Pillow Castle / Blanket Fort Vantage
// Uses optimized textures from /public/assets/textures/ (wood_floor, brick_chimney, wallpaper_suburban),
// integrated right-wall exterior door frame (zero floating transom!), and quilted pillow fort framing camera.

import * as THREE from 'three';

const TEX_BASE = './assets/textures/';

function loadTiledTexture(loader, filename, rx, ry) {
  const tex = loader.load(`${TEX_BASE}${filename}`);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createRugTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#5a4a3a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#33251e';
  ctx.lineWidth = 16;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.strokeStyle = '#735843';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, 208, 208);
  ctx.strokeStyle = '#472a24';
  ctx.lineWidth = 8;
  ctx.strokeRect(36, 36, 184, 184);

  ctx.fillStyle = '#422922';
  ctx.beginPath();
  ctx.ellipse(128, 128, 44, 32, 0, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(128, 128, 40, 128, 128, 175);
  grad.addColorStop(0, 'rgba(0,0,0,0.06)');
  grad.addColorStop(1, 'rgba(12,8,6,0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createQuiltTexture(baseHex, stitchHex) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = stitchHex;
  g.lineWidth = 2;
  for (let i = -128; i < 256; i += 24) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 128, 128);
    g.stroke();
    g.beginPath();
    g.moveTo(i + 128, 0);
    g.lineTo(i, 128);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWindowFrame(width, height, frostMat, trimMat) {
  const group = new THREE.Group();
  const depth = 0.16;
  const thick = 0.08;
  const top = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, thick, depth), trimMat);
  top.position.set(0, height * 0.5 + thick * 0.5, 0);
  const bot = new THREE.Mesh(new THREE.BoxGeometry(width + 0.22, thick * 1.1, depth + 0.06), trimMat);
  bot.position.set(0, -height * 0.5 - thick * 0.5, 0.03);
  const left = new THREE.Mesh(new THREE.BoxGeometry(thick, height, depth), trimMat);
  left.position.set(-width * 0.5 - thick * 0.5, 0, 0);
  const right = new THREE.Mesh(new THREE.BoxGeometry(thick, height, depth), trimMat);
  right.position.set(width * 0.5 + thick * 0.5, 0, 0);
  group.add(top, bot, left, right);

  group.add(new THREE.Mesh(new THREE.BoxGeometry(width, 0.05, 0.06), trimMat));
  for (const fx of [-width / 6, width / 6]) {
    const vb = new THREE.Mesh(new THREE.BoxGeometry(0.025, height, 0.045), trimMat);
    vb.position.x = fx;
    group.add(vb);
  }
  for (const fy of [-height / 4, height / 4]) {
    const hb = new THREE.Mesh(new THREE.BoxGeometry(width, 0.025, 0.045), trimMat);
    hb.position.y = fy;
    group.add(hb);
  }

  const pane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), frostMat);
  pane.position.z = -0.02;
  group.add(pane);
  return group;
}

export function createRoom(scene) {
  const loader = new THREE.TextureLoader();
  const roomGroup = new THREE.Group();
  roomGroup.name = 'LivingRoom3D';

  const woodTex = loadTiledTexture(loader, 'wood_floor.jpg', 4.5, 4.5);
  const brickTex = loadTiledTexture(loader, 'brick_chimney.jpg', 1.8, 2.4);
  const wallTex = loadTiledTexture(loader, 'wallpaper_suburban.jpg', 4.0, 1.5);
  const wallNarrowTex = loadTiledTexture(loader, 'wallpaper_suburban.jpg', 1.2, 1.5);

  const floorMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.72,
    metalness: 0.08,
    color: '#b8a898'
  });

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.9,
    color: '#9aa29c'
  });

  const wallNarrowMat = new THREE.MeshStandardMaterial({
    map: wallNarrowTex,
    roughness: 0.9,
    color: '#9aa29c'
  });

  const brickMat = new THREE.MeshStandardMaterial({
    map: brickTex,
    roughness: 0.92,
    color: '#b89a8c'
  });

  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: '#342318',
    roughness: 0.68,
    metalness: 0.08
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: '#6b6860',
    roughness: 0.8
  });

  const frostMat = new THREE.MeshStandardMaterial({
    color: '#8fb8e6',
    emissive: new THREE.Color('#233a54'),
    emissiveIntensity: 0.65,
    roughness: 0.3,
    transparent: true,
    opacity: 0.44
  });

  const W = 8.8; // x: -4.4 .. +4.4
  const H = 3.35;
  const D = 7.0; // z: -3.4 .. +3.6
  const backZ = -3.4;
  const frontZ = 3.6;
  const leftX = -4.4;
  const rightX = 4.4;

  // Dark oak hardwood floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, (backZ + frontZ) * 0.5);
  floor.receiveShadow = true;
  roomGroup.add(floor);

  // Ceiling
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: '#4f4e48', roughness: 0.95 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, H, (backZ + frontZ) * 0.5);
  roomGroup.add(ceiling);

  // Persian rug
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 2.8),
    new THREE.MeshStandardMaterial({ map: createRugTexture(), roughness: 0.96, color: '#b5aa9c' })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.006, -0.75);
  rug.receiveShadow = true;
  roomGroup.add(rug);

  // Left wall & behind-fort wall
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(leftX, H * 0.5, (backZ + frontZ) * 0.5);
  leftWall.receiveShadow = true;
  roomGroup.add(leftWall);

  const southWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat);
  southWall.rotation.y = Math.PI;
  southWall.position.set(0, H * 0.5, frontZ);
  southWall.receiveShadow = true;
  roomGroup.add(southWall);

  // Back wall (z = -3.4) segmented cleanly around twin windows:
  // Left window x in [-2.15, -0.95], Right window x in [0.95, 2.15], y in [0.90, 2.50]
  const addBackSeg = (x1, x2, y1, y2) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, y2 - y1, 0.16), wallNarrowMat);
    m.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, backZ - 0.08);
    m.receiveShadow = true;
    roomGroup.add(m);
  };
  addBackSeg(-4.4, -2.15, 0, H);
  addBackSeg(-2.15, -0.95, 0, 0.90);
  addBackSeg(-2.15, -0.95, 2.50, H);
  addBackSeg(-0.95, 0.95, 0, H);
  addBackSeg(0.95, 2.15, 0, 0.90);
  addBackSeg(0.95, 2.15, 2.50, H);
  addBackSeg(2.15, 4.4, 0, H);

  // Twin back windows
  const leftWin = buildWindowFrame(1.2, 1.6, frostMat, trimMat);
  leftWin.position.set(-1.55, 1.70, backZ);
  const rightWin = buildWindowFrame(1.2, 1.6, frostMat, trimMat);
  rightWin.position.set(1.55, 1.70, backZ);
  roomGroup.add(leftWin, rightWin);

  // RIGHT WALL (x = +4.4) segmented cleanly around integrated exterior front door + transom!
  // Door + transom opening: z in [-1.65, -0.45] (width 1.2m), y in [0.00, 2.66]
  const addRightSeg = (z1, z2, y1, y2) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, y2 - y1, z2 - z1), wallNarrowMat);
    m.position.set(rightX + 0.09, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    m.receiveShadow = true;
    roomGroup.add(m);
  };
  addRightSeg(backZ, -1.65, 0, H);         // Wall north of door
  addRightSeg(-1.65, -0.45, 2.66, H);      // Wall directly above transom (zero floating transom!)
  addRightSeg(-0.45, frontZ, 0, H);        // Wall south of door

  // Baseboards & crown molding
  const addTrim = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkWoodMat);
    m.position.set(x, y, z);
    roomGroup.add(m);
  };
  addTrim(0.06, 0.16, D, leftX + 0.03, 0.08, (backZ + frontZ) * 0.5);
  addTrim(W, 0.16, 0.06, 0, 0.08, backZ + 0.03);
  addTrim(W, 0.16, 0.06, 0, 0.08, frontZ - 0.03);
  addTrim(0.06, 0.16, 1.75, rightX - 0.03, 0.08, -2.52);
  addTrim(0.06, 0.16, 4.05, rightX - 0.03, 0.08, 1.57);
  addTrim(0.08, 0.12, D, leftX + 0.04, H - 0.06, (backZ + frontZ) * 0.5);
  addTrim(0.08, 0.12, D, rightX - 0.04, H - 0.06, (backZ + frontZ) * 0.5);
  addTrim(W, 0.12, 0.08, 0, H - 0.06, backZ + 0.04);

  // =========================================================================
  // LEFT WALL: BRICK FIREPLACE & PITCH-BLACK CHIMNEY VOID
  // =========================================================================
  const fp = new THREE.Group();
  fp.position.set(leftX + 0.48, 0, -1.1);

  const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 2.2), brickMat);
  hearth.position.set(0.12, 0.07, 0);
  hearth.receiveShadow = true;
  fp.add(hearth);

  const pierL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.45, 0.46), brickMat);
  pierL.position.set(0, 0.8, 0.78);
  const pierR = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.45, 0.46), brickMat);
  pierR.position.set(0, 0.8, -0.78);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 2.02), brickMat);
  lintel.position.set(0, 1.34, 0);
  const breast = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.85, 1.62), brickMat);
  breast.position.set(-0.08, 2.45, 0);
  fp.add(pierL, pierR, lintel, breast);

  // Pitch-black firebox void
  const firebox = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.05, 1.12), new THREE.MeshBasicMaterial({ color: 0x020202 }));
  firebox.position.set(-0.14, 0.66, 0);
  fp.add(firebox);

  const mantel = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 2.34), darkWoodMat);
  mantel.position.set(0.08, 1.56, 0);
  fp.add(mantel);

  // Stockings
  ['#5e1f1f', '#253c28'].forEach((col, i) => {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.14), new THREE.MeshStandardMaterial({ color: col, roughness: 0.92 }));
    st.position.set(0.56, 1.30, -0.46 - i * 0.28);
    fp.add(st);
  });
  roomGroup.add(fp);

  // Side table & Act 1 warm lamp
  const lampShadeMat = new THREE.MeshStandardMaterial({
    color: '#d9c8a6',
    emissive: new THREE.Color('#ffaa50'),
    emissiveIntensity: 1.4,
    roughness: 0.85,
    side: THREE.DoubleSide
  });
  const sideTable = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.66, 0.6), darkWoodMat);
  sideTable.position.set(-3.75, 0.33, 1.45);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 0.26, 14, 1, true), lampShadeMat);
  lampShade.position.set(-3.75, 1.02, 1.45);
  roomGroup.add(sideTable, lampShade);

  // =========================================================================
  // COZY 3D PILLOW CASTLE / BLANKET FORT (framing prone camera at y = 0.58m)
  // =========================================================================
  const fortGroup = new THREE.Group();
  fortGroup.name = 'PillowCastle';

  const blanketMat = new THREE.MeshStandardMaterial({
    map: createQuiltTexture('#4a2c2b', 'rgba(220, 196, 162, 0.22)'),
    roughness: 0.94,
    side: THREE.DoubleSide
  });
  const pillowWarmMat = new THREE.MeshStandardMaterial({
    map: createQuiltTexture('#6a5b4e', 'rgba(40, 32, 26, 0.22)'),
    roughness: 0.92
  });
  const pillowPlaidMat = new THREE.MeshStandardMaterial({
    map: createQuiltTexture('#36493e', 'rgba(148, 52, 46, 0.28)'),
    roughness: 0.92
  });

  // Floor blanket mattress beneath the prone player
  const matress = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.08, 1.85), blanketMat);
  matress.position.set(0, 0.04, 2.28);
  matress.receiveShadow = true;
  fortGroup.add(matress);

  // Helper for plump rounded 3D quilted pillows
  const makePillow = (sx, sy, sz, mat) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), mat);
    m.scale.set(sx, sy, sz);
    m.receiveShadow = true;
    return m;
  };

  // Front low pillow parapet lip (peeking over it at y=0.58!)
  const frontLipL = makePillow(0.75, 0.24, 0.34, pillowWarmMat);
  frontLipL.position.set(-0.36, 0.16, 1.54);
  frontLipL.rotation.y = 0.14;
  const frontLipR = makePillow(0.75, 0.24, 0.34, pillowPlaidMat);
  frontLipR.position.set(0.38, 0.16, 1.54);
  frontLipR.rotation.y = -0.14;
  fortGroup.add(frontLipL, frontLipR);

  // Left & right stacked pillow fort walls (framing left & right outer margins of prone camera)
  const leftWallP1 = makePillow(0.45, 0.44, 0.85, pillowPlaidMat);
  leftWallP1.position.set(-0.98, 0.36, 2.02);
  leftWallP1.rotation.z = -0.22;
  const leftWallP2 = makePillow(0.42, 0.48, 0.78, pillowWarmMat);
  leftWallP2.position.set(-0.92, 0.78, 2.15);
  leftWallP2.rotation.z = 0.18;

  const rightWallP1 = makePillow(0.45, 0.44, 0.85, pillowWarmMat);
  rightWallP1.position.set(0.98, 0.36, 2.02);
  rightWallP1.rotation.z = 0.22;
  const rightWallP2 = makePillow(0.42, 0.48, 0.78, pillowPlaidMat);
  rightWallP2.position.set(0.92, 0.78, 2.15);
  rightWallP2.rotation.z = -0.18;
  fortGroup.add(leftWallP1, leftWallP2, rightWallP1, rightWallP2);

  // Draped curved blanket roof canopy overhead (frames upper edge while prone; camera rises right above it at 1:30!)
  const canopyGeo = new THREE.CylinderGeometry(1.18, 1.18, 1.48, 16, 1, true, -Math.PI * 0.42, Math.PI * 0.84);
  canopyGeo.rotateX(Math.PI / 2);
  const canopy = new THREE.Mesh(canopyGeo, blanketMat);
  canopy.position.set(0, 0.24, 2.26);
  canopy.scale.set(1.0, 0.84, 1.0);
  fortGroup.add(canopy);

  // Tiny warm fairy-light bulbs tucked along the inside front arch of the pillow fort (flicker out at 0:04.0)
  const fortBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffe4a8',
    emissive: new THREE.Color('#ffaa44'),
    emissiveIntensity: 2.2,
    roughness: 0.3
  });
  const fortBulbCount = 9;
  const fortBulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 6, 6), fortBulbMat, fortBulbCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < fortBulbCount; i++) {
    const u = (i / (fortBulbCount - 1)) * 2 - 1; // -1 .. +1
    const angle = u * Math.PI * 0.36;
    dummy.position.set(Math.sin(angle) * 1.02, 0.28 + Math.cos(angle) * 0.86, 1.58);
    dummy.updateMatrix();
    fortBulbs.setMatrixAt(i, dummy.matrix);
  }
  fortBulbs.instanceMatrix.needsUpdate = true;
  fortGroup.add(fortBulbs);

  roomGroup.add(fortGroup);

  // =========================================================================
  // EXTERIOR SNOWY WINTER YARD (behind twin windows AND outside right front door)
  // =========================================================================
  const snowGroundMat = new THREE.MeshStandardMaterial({
    color: '#bcd4ee',
    emissive: new THREE.Color('#1c3048'),
    emissiveIntensity: 0.55,
    roughness: 0.85
  });
  const snowGroundBack = new THREE.Mesh(new THREE.PlaneGeometry(24, 14), snowGroundMat);
  snowGroundBack.rotation.x = -Math.PI / 2;
  snowGroundBack.position.set(0, -0.04, backZ - 7);
  roomGroup.add(snowGroundBack);

  const snowGroundRight = new THREE.Mesh(new THREE.PlaneGeometry(14, 16), snowGroundMat);
  snowGroundRight.rotation.x = -Math.PI / 2;
  snowGroundRight.position.set(rightX + 7, -0.04, -1.0);
  roomGroup.add(snowGroundRight);

  const skyBackdropMat = new THREE.MeshBasicMaterial({ color: '#16263a' });
  const skyBack = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), skyBackdropMat);
  skyBack.position.set(0, 4.2, backZ - 11);
  const skyRight = new THREE.Mesh(new THREE.PlaneGeometry(18, 11), skyBackdropMat);
  skyRight.rotation.y = -Math.PI / 2;
  skyRight.position.set(rightX + 9.5, 4.2, -1.0);
  roomGroup.add(skyBack, skyRight);

  scene.add(roomGroup);

  return {
    roomGroup,
    fortGroup,
    fortBulbMat,
    lampShadeMat,
    frostMat,
    snowGroundMat,
    skyBackdropMat,
    chimneyMouthPos: new THREE.Vector3(leftX + 0.85, 0.55, -1.1),
    doorCenterPos: new THREE.Vector3(rightX, 1.1, -1.05),
    treeBasePos: new THREE.Vector3(0, 0, -2.35)
  };
}
