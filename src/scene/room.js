// True 3D Living Room + Authentic Pulled-Back Pillow Castle / Blanket Fort (v2-3d Pass 2)
// - Rear +Z wall extended to z=+5.1, pillow fort & prone camera pulled back ~1.45m for wide room sightlines
// - Stackable rectangular RoundedBoxGeometry cushions with natural sagging creases & fabric quilt/plaid textures
// - Draped sagging blanket canopy overhang with pinned warm fairy-light bulbs along inner seams

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const TEX_BASE = `${import.meta.env.BASE_URL}assets/textures/`;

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

// Realistic woven quilted cotton / plaid flannel blanket fabric textures + matching bump map
function createFabricMaps(style = 'plaid') {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bg = b.getContext('2d');
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, size, size);

  if (style === 'plaid') {
    // Cozy vintage winter crimson/pine tartan blanket
    g.fillStyle = '#562928';
    g.fillRect(0, 0, size, size);
    g.fillStyle = 'rgba(30, 56, 44, 0.72)';
    for (let i = 0; i < size; i += 64) {
      g.fillRect(i, 0, 24, size);
      g.fillRect(0, i, size, 24);
    }
    g.fillStyle = 'rgba(218, 188, 138, 0.45)';
    for (let i = 10; i < size; i += 64) {
      g.fillRect(i, 0, 4, size);
      g.fillRect(0, i, size, 4);
    }
    g.fillStyle = 'rgba(18, 16, 18, 0.35)';
    for (let i = 40; i < size; i += 64) {
      g.fillRect(i, 0, 6, size);
      g.fillRect(0, i, size, 6);
    }
  } else if (style === 'quilt_cream') {
    // Warm quilted ivory/oatmeal cotton cushion
    g.fillStyle = '#8a7c6c';
    g.fillRect(0, 0, size, size);
    g.strokeStyle = 'rgba(54, 44, 36, 0.42)';
    g.lineWidth = 3;
    bg.strokeStyle = '#383838';
    bg.lineWidth = 4;
    for (let i = -size; i < size * 2; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + size, size); g.stroke();
      g.beginPath(); g.moveTo(i + size, 0); g.lineTo(i, size); g.stroke();
      bg.beginPath(); bg.moveTo(i, 0); bg.lineTo(i + size, size); bg.stroke();
      bg.beginPath(); bg.moveTo(i + size, 0); bg.lineTo(i, size); bg.stroke();
    }
  } else {
    // Muted woven pine-grey flannel sofa cushion
    g.fillStyle = '#485950';
    g.fillRect(0, 0, size, size);
    g.strokeStyle = 'rgba(22, 30, 26, 0.32)';
    g.lineWidth = 2;
    for (let i = 0; i < size; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(size, i); g.stroke();
    }
  }

  // Fine woven cotton grain noise on both diffuse and bump
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    g.fillRect(x, y, 2, 2);
    bg.fillStyle = i % 2 === 0 ? '#969696' : '#6c6c6c';
    bg.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  return { map, bumpMap };
}

// Builds a soft beveled rectangular cushion with slight organic sagging creases (NO smooth spheres/eggs!)
function createSoftCushionMesh(w, h, d, material, seed = 0) {
  const geo = new RoundedBoxGeometry(w, h, d, 4, Math.min(w, h, d) * 0.24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / (w * 0.5);
    const nz = z / (d * 0.5);
    // Gentle pillow plumpness in middle + subtle fabric crease waves
    const puff = (1 - 0.14 * (nx * nx + nz * nz)) * (y >= 0 ? 1.04 : 0.98);
    const crease = Math.sin(x * 7.5 + seed) * Math.cos(z * 6.5 - seed) * 0.012;
    pos.setXYZ(i, x, y * puff + crease, z);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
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

  const woodTex = loadTiledTexture(loader, 'wood_floor.jpg', 4.5, 5.5);
  const brickTex = loadTiledTexture(loader, 'brick_chimney.jpg', 1.8, 2.4);
  const wallTex = loadTiledTexture(loader, 'wallpaper_suburban.jpg', 4.8, 1.5);
  const wallNarrowTex = loadTiledTexture(loader, 'wallpaper_suburban.jpg', 1.3, 1.5);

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
  const backZ = -3.4;
  const frontZ = 5.1; // Extended rear +Z wall (+1.5m) for pulled-back Pillow Castle sightlines
  const D = frontZ - backZ; // 8.5m
  const midZ = (backZ + frontZ) * 0.5;
  const leftX = -4.4;
  const rightX = 4.4;

  // Dark oak hardwood floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, midZ);
  floor.receiveShadow = true;
  roomGroup.add(floor);

  // Ceiling
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: '#4f4e48', roughness: 0.95 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, H, midZ);
  roomGroup.add(ceiling);

  // Persian rug
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 3.0),
    new THREE.MeshStandardMaterial({ map: createRugTexture(), roughness: 0.96, color: '#b5aa9c' })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.006, -0.65);
  rug.receiveShadow = true;
  roomGroup.add(rug);

  // Left wall & extended rear wall
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(leftX, H * 0.5, midZ);
  leftWall.receiveShadow = true;
  roomGroup.add(leftWall);

  const southWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat);
  southWall.rotation.y = Math.PI;
  southWall.position.set(0, H * 0.5, frontZ);
  southWall.receiveShadow = true;
  roomGroup.add(southWall);

  // Back wall (z = -3.4) segmented cleanly around twin frosted windows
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

  const leftWin = buildWindowFrame(1.2, 1.6, frostMat, trimMat);
  leftWin.position.set(-1.55, 1.70, backZ);
  const rightWin = buildWindowFrame(1.2, 1.6, frostMat, trimMat);
  rightWin.position.set(1.55, 1.70, backZ);
  roomGroup.add(leftWin, rightWin);

  // Right wall (x = +4.4) segmented cleanly around integrated front door + transom
  const addRightSeg = (z1, z2, y1, y2) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, y2 - y1, z2 - z1), wallNarrowMat);
    m.position.set(rightX + 0.09, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    m.receiveShadow = true;
    roomGroup.add(m);
  };
  addRightSeg(backZ, -1.65, 0, H);
  addRightSeg(-1.65, -0.45, 2.66, H);
  addRightSeg(-0.45, frontZ, 0, H);

  // Baseboards & crown molding
  const addTrim = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkWoodMat);
    m.position.set(x, y, z);
    roomGroup.add(m);
  };
  addTrim(0.06, 0.16, D, leftX + 0.03, 0.08, midZ);
  addTrim(W, 0.16, 0.06, 0, 0.08, backZ + 0.03);
  addTrim(W, 0.16, 0.06, 0, 0.08, frontZ - 0.03);
  addTrim(0.06, 0.16, 1.75, rightX - 0.03, 0.08, -2.52);
  addTrim(0.06, 0.16, frontZ + 0.45, rightX - 0.03, 0.08, (frontZ - 0.45) * 0.5);
  addTrim(0.08, 0.12, D, leftX + 0.04, H - 0.06, midZ);
  addTrim(0.08, 0.12, D, rightX - 0.04, H - 0.06, midZ);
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

  const firebox = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.05, 1.12), new THREE.MeshBasicMaterial({ color: 0x020202 }));
  firebox.position.set(-0.14, 0.66, 0);
  fp.add(firebox);

  const mantel = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 2.34), darkWoodMat);
  mantel.position.set(0.08, 1.56, 0);
  fp.add(mantel);

  ['#5e1f1f', '#253c28'].forEach((col, i) => {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.14), new THREE.MeshStandardMaterial({ color: col, roughness: 0.92 }));
    st.position.set(0.56, 1.30, -0.46 - i * 0.28);
    fp.add(st);
  });
  roomGroup.add(fp);

  // Side table & warm Act 1 lamp
  const lampShadeMat = new THREE.MeshStandardMaterial({
    color: '#d9c8a6',
    emissive: new THREE.Color('#ffaa50'),
    emissiveIntensity: 1.4,
    roughness: 0.85,
    side: THREE.DoubleSide
  });
  const sideTable = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.66, 0.6), darkWoodMat);
  sideTable.position.set(-3.75, 0.33, 2.0);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 0.26, 14, 1, true), lampShadeMat);
  lampShade.position.set(-3.75, 1.02, 2.0);
  roomGroup.add(sideTable, lampShade);

  // =========================================================================
  // AUTHENTIC 3D PILLOW CASTLE / BLANKET FORT (pulled back to z = 2.95..4.55)
  // Stackable beveled rectangular cushions (RoundedBoxGeometry) + draped sagging blanket roof
  // =========================================================================
  const fortGroup = new THREE.Group();
  fortGroup.name = 'PillowCastle';

  const plaidMaps = createFabricMaps('plaid');
  const creamMaps = createFabricMaps('quilt_cream');
  const pineMaps = createFabricMaps('flannel_pine');

  const blanketMat = new THREE.MeshStandardMaterial({
    map: plaidMaps.map,
    bumpMap: plaidMaps.bumpMap,
    bumpScale: 0.018,
    roughness: 0.92,
    side: THREE.DoubleSide
  });
  const creamCushionMat = new THREE.MeshStandardMaterial({
    map: creamMaps.map,
    bumpMap: creamMaps.bumpMap,
    bumpScale: 0.022,
    roughness: 0.9
  });
  const pineCushionMat = new THREE.MeshStandardMaterial({
    map: pineMaps.map,
    bumpMap: pineMaps.bumpMap,
    bumpScale: 0.018,
    roughness: 0.92
  });

  // Floor quilted mattress pad
  const floorMatPad = createSoftCushionMesh(2.7, 0.12, 1.9, blanketMat, 0.3);
  floorMatPad.position.set(0, 0.06, 3.82);
  fortGroup.add(floorMatPad);

  // Lower front cushion parapet & armrests tucked neatly BELOW the sniper barrel (y = 0.22, z = 2.96)
  const frontArmL = createSoftCushionMesh(0.88, 0.24, 0.42, creamCushionMat, 1.1);
  frontArmL.position.set(-0.56, 0.19, 2.96);
  frontArmL.rotation.set(0.06, 0.12, 0.02);

  const frontArmR = createSoftCushionMesh(0.88, 0.24, 0.42, pineCushionMat, 2.3);
  frontArmR.position.set(0.56, 0.19, 2.96);
  frontArmR.rotation.set(0.06, -0.12, -0.02);

  // Low center cushion dip so sniper barrel extends cleanly forward over the parapet
  const frontDip = createSoftCushionMesh(0.54, 0.17, 0.38, blanketMat, 3.4);
  frontDip.position.set(0, 0.14, 2.98);
  fortGroup.add(frontArmL, frontArmR, frontDip);

  // Left side fort wall: 2 stacked rectangular sofa cushions high (pulled wide to x = -1.28 for wide sightlines!)
  const leftBase = createSoftCushionMesh(0.42, 0.46, 0.98, pineCushionMat, 4.1);
  leftBase.position.set(-1.28, 0.28, 3.58);
  leftBase.rotation.set(0.02, 0.16, -0.08);
  const leftTop = createSoftCushionMesh(0.40, 0.44, 0.92, creamCushionMat, 5.2);
  leftTop.position.set(-1.24, 0.72, 3.66);
  leftTop.rotation.set(-0.02, 0.12, 0.07);

  // Right side fort wall: 2 stacked rectangular sofa cushions high (x = +1.28)
  const rightBase = createSoftCushionMesh(0.42, 0.46, 0.98, creamCushionMat, 6.3);
  rightBase.position.set(1.28, 0.28, 3.58);
  rightBase.rotation.set(0.02, -0.16, 0.08);
  const rightTop = createSoftCushionMesh(0.40, 0.44, 0.92, pineCushionMat, 7.4);
  rightTop.position.set(1.24, 0.72, 3.66);
  rightTop.rotation.set(-0.02, -0.12, -0.07);

  fortGroup.add(leftBase, leftTop, rightBase, rightTop);

  // Softly draped sagging plaid blanket canopy overhang spanning top-left & top-right outer view borders
  const canopyGeo = new THREE.PlaneGeometry(2.85, 1.55, 18, 10);
  canopyGeo.rotateX(Math.PI / 2);
  const cPos = canopyGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const cx = cPos.getX(i); // -1.42 .. +1.42
    const cz = cPos.getZ(i); // -0.77 .. +0.77
    const nx = cx / 1.42;
    // Arched roof sagging gently in the middle and draping down cleanly onto the side cushion stacks!
    const archY = 1.16 - 0.34 * (nx * nx) - 0.07 * Math.cos(nx * Math.PI);
    const foldWave = Math.sin(cz * 7.0 + cx * 2.5) * 0.018;
    // Slight raised peek lip at front edge so top sightline stays generous
    const frontLip = cz < -0.45 ? (-cz - 0.45) * 0.18 : 0;
    cPos.setY(i, archY + foldWave + frontLip);
  }
  canopyGeo.computeVertexNormals();
  const canopy = new THREE.Mesh(canopyGeo, blanketMat);
  canopy.position.set(0, 0, 3.80);
  fortGroup.add(canopy);

  // Pinned tiny warm fairy-light bulbs pushed 0.06m down off the blanket canopy seam (zero clipped ceiling crescents!)
  const fortBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffe6ad',
    emissive: new THREE.Color('#ffaa44'),
    emissiveIntensity: 2.2,
    roughness: 0.3
  });
  const fortBulbCount = 11;
  const fortBulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.016, 6, 6), fortBulbMat, fortBulbCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < fortBulbCount; i++) {
    const u = (i / (fortBulbCount - 1)) * 2 - 1;
    const bx = u * 1.22;
    const by = 1.07 - 0.34 * (u * u) - 0.05 * Math.cos(u * Math.PI); // 0.06m cleanly below canopy seam
    dummy.position.set(bx, by, 3.09);
    dummy.updateMatrix();
    fortBulbs.setMatrixAt(i, dummy.matrix);
  }
  fortBulbs.instanceMatrix.needsUpdate = true;
  fortGroup.add(fortBulbs);

  // Helper to smoothly clear the pillow fort canopy & front-right cushions out of frame during stand-up!
  function setFortStandClearance(u) {
    const t = Math.max(0, Math.min(1, u));
    // Lower front parapet & gently drop canopy behind/away so no giant pillow clips bottom-right view
    frontArmL.position.y = 0.19 - t * 0.45;
    frontArmR.position.y = 0.19 - t * 0.45;
    frontDip.position.y = 0.14 - t * 0.40;
    canopy.position.z = 3.80 + t * 1.4;
    canopy.position.y = t * 0.55;
    canopy.visible = t < 0.85;
  }

  function setFortBulbsLit(lit, intensity = 2.2) {
    fortBulbs.visible = lit;
    fortBulbMat.emissiveIntensity = lit ? intensity : 0;
  }

  roomGroup.add(fortGroup);

  // Exterior winter yard behind windows & outside right front door
  const snowGroundMat = new THREE.MeshStandardMaterial({
    color: '#bcd4ee',
    emissive: new THREE.Color('#1c3048'),
    emissiveIntensity: 0.55,
    roughness: 0.85
  });
  const snowGroundBack = new THREE.Mesh(new THREE.PlaneGeometry(24, 14), snowGroundMat);
  snowGroundBack.rotation.x = -Math.PI / 2;
  snowGroundBack.position.set(0, -0.04, backZ - 7);
  const snowGroundRight = new THREE.Mesh(new THREE.PlaneGeometry(14, 18), snowGroundMat);
  snowGroundRight.rotation.x = -Math.PI / 2;
  snowGroundRight.position.set(rightX + 7, -0.04, 0.5);
  roomGroup.add(snowGroundBack, snowGroundRight);

  const skyBackdropMat = new THREE.MeshBasicMaterial({ color: '#16263a' });
  const skyBack = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), skyBackdropMat);
  skyBack.position.set(0, 4.2, backZ - 11);
  const skyRight = new THREE.Mesh(new THREE.PlaneGeometry(20, 11), skyBackdropMat);
  skyRight.rotation.y = -Math.PI / 2;
  skyRight.position.set(rightX + 9.5, 4.2, 0.5);
  roomGroup.add(skyBack, skyRight);

  scene.add(roomGroup);

  return {
    roomGroup,
    fortGroup,
    fortBulbMat,
    setFortBulbsLit,
    setFortStandClearance,
    lampShadeMat,
    frostMat,
    snowGroundMat,
    skyBackdropMat,
    chimneyMouthPos: new THREE.Vector3(leftX + 0.85, 0.55, -1.1),
    doorCenterPos: new THREE.Vector3(rightX, 1.1, -1.05),
    treeBasePos: new THREE.Vector3(0, 0, -2.35)
  };
}
