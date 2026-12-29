// Constant-Light Dynamic Lighting System (ZERO Mid-Game Shader Recompilation!)
// Every light stays visible = true from startup onward; Acts switch strictly via intensity/position/color
// so Three.js NEVER recompiles GLSL shaders at t = 4.25s, t = 70s, t = 90s, or t = 98.2s!
//
// Constant Light Budget across ALL Acts (9 total lights in entire scene):
//   Lighting module (7):
//     1. hemi             (HemisphereLight)
//     2. heroShadowSpot   (SpotLight, ONLY shadow caster, 1024x1024 PCFShadowMap)
//     3. fillSpot         (SpotLight, non-shadow: Act 1/2 moonFillR -> Act 3/4 rightWallBounce)
//     4. zombieUnderLight (SpotLight, non-shadow: Act 4 moody icy slate-blue Kira face reveal)
//     5. warmKeyPoint     (PointLight: Act 1/3 warm lamp+hearth -> Act 2 Phase 3 crimson emergency pulse)
//     6. accentPoint      (PointLight: Act 1 fort glow -> Act 2 Snow Globe glint -> Act 3/4 doorway flood)
//     7. treeWarmPoint    (PointLight: Act 1 & Act 3 tree warm RGB accent glow)
//   Entities/Weapon (2, always visible = true, intensity = 0 when idle):
//     8. thief.rimLight   (PointLight)
//     9. gun.muzzleLight  (PointLight)

import * as THREE from 'three';

function createMoonShaftMesh(width, length, colorHex) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0.0, 'rgba(156, 197, 242, 0.0)');
  v.addColorStop(0.14, 'rgba(156, 197, 242, 0.65)');
  v.addColorStop(0.68, 'rgba(143, 184, 230, 0.28)');
  v.addColorStop(1.0, 'rgba(143, 184, 230, 0.0)');
  g.fillStyle = v;
  g.fillRect(0, 0, 128, 256);

  g.globalCompositeOperation = 'destination-in';
  const h = g.createLinearGradient(0, 0, 128, 0);
  h.addColorStop(0.0, 'rgba(255,255,255,0)');
  h.addColorStop(0.28, 'rgba(255,255,255,1)');
  h.addColorStop(0.72, 'rgba(255,255,255,1)');
  h.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = h;
  g.fillRect(0, 0, 128, 256);

  const mat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c),
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(width, length);
  const p1 = new THREE.Mesh(geo, mat);
  const p2 = new THREE.Mesh(geo, mat);
  p2.rotation.y = Math.PI / 2;
  group.add(p1, p2);
  return { group, mat };
}

export function createLighting(scene, roomRefs, propsRefs) {
  // 1. Hemisphere ambient fill
  const hemi = new THREE.HemisphereLight(0xffe1b8, 0x261a12, 0.6);
  scene.add(hemi);

  // 2. ONLY SHADOW-CASTING LIGHT IN THE ENTIRE SCENE (1024x1024 PCFShadowMap)
  const heroShadowSpot = new THREE.SpotLight(0x8fb8e6, 1.6, 16, Math.PI / 3.8, 0.45, 1.05);
  heroShadowSpot.castShadow = true;
  heroShadowSpot.shadow.mapSize.set(1024, 1024);
  heroShadowSpot.shadow.bias = -0.0008;
  scene.add(heroShadowSpot, heroShadowSpot.target);

  // 3. Secondary non-shadow SpotLight (repurposed: Act 1/2 right-window moonFillR -> Act 3/4 rightWallBounce!)
  const fillSpot = new THREE.SpotLight(0x9cc5f2, 1.4, 13, Math.PI / 5.5, 0.45, 1.15);
  fillSpot.position.set(1.55, 2.75, -4.8);
  fillSpot.target.position.set(0.55, 0.0, 0.3);
  scene.add(fillSpot, fillSpot.target);

  // 4. Act 4 moody icy slate-blue upward SpotLight (#6fa8dc, narrow cone, soft penumbra, 2.25m range)
  const zombieUnderLight = new THREE.SpotLight(0x6fa8dc, 0, 2.25, Math.PI / 5.2, 0.72, 1.5);
  scene.add(zombieUnderLight, zombieUnderLight.target);

  // 5. Repurposed warm room/hearth PointLight (Act 1/3 warm glow -> Act 2 Phase 3 crimson emergency pulse)
  const warmKeyPoint = new THREE.PointLight(0xffaa55, 6.8, 13.0, 1.45);
  warmKeyPoint.position.set(-3.35, 1.15, 0.85);
  scene.add(warmKeyPoint);

  // 6. Repurposed accent PointLight (Act 1 fort fairy glow -> Act 2 Snow Globe glint -> Act 3/4 doorway flood)
  const accentPoint = new THREE.PointLight(0xffb45c, 2.4, 4.5, 1.7);
  accentPoint.position.set(0, 0.96, 3.28);
  scene.add(accentPoint);

  // 7. Single consolidated Christmas tree warm glow PointLight (replaces 3 separate RGB PointLights!)
  const treeWarmPoint = new THREE.PointLight(0xffb878, 2.2, 5.8, 1.75);
  treeWarmPoint.position.set(0.0, 1.55, -1.95);
  scene.add(treeWarmPoint);

  // Volumetric window & doorway light shafts (cheap MeshBasicMaterial, zero light shader cost)
  const shaftL = createMoonShaftMesh(1.3, 4.9, '#8fb8e6');
  shaftL.group.position.set(-1.15, 1.28, -1.65);
  shaftL.group.rotation.set(0.76, 0, -0.18);
  scene.add(shaftL.group);

  const shaftR = createMoonShaftMesh(1.3, 4.9, '#9cc5f2');
  shaftR.group.position.set(1.12, 1.28, -1.62);
  shaftR.group.rotation.set(0.76, 0, 0.22);
  scene.add(shaftR.group);

  const doorShaft = createMoonShaftMesh(2.2, 5.6, '#d6ecff');
  doorShaft.group.position.set(2.45, 1.15, -1.05);
  doorShaft.group.rotation.set(0, 0, -1.16);
  scene.add(doorShaft.group);

  let doorStrength = 0;

  // Helper used ONLY once behind the loading screen so every light is non-zero during shader warmup
  function setWarmupIntensities() {
    hemi.intensity = 0.6;
    heroShadowSpot.intensity = 4.0;
    fillSpot.intensity = 2.0;
    zombieUnderLight.intensity = 2.0;
    warmKeyPoint.intensity = 3.0;
    accentPoint.intensity = 2.0;
    treeWarmPoint.intensity = 2.0;
  }

  function update(gameTime, dt, phaseInfo) {
    const {
      isAct1,
      isBlackoutFlicker,
      isAct2,
      isPhase3,
      isAct3Heroic,
      isAct3Silence,
      isAct4,
      zombieFacePos,
      cameraPos,
      underLightStrength = 1.0
    } = phaseInfo;

    if (isAct1) {
      hemi.color.setHex(0xffdfb5);
      hemi.groundColor.setHex(0x2d1d13);
      hemi.intensity = 0.68;

      warmKeyPoint.color.setHex(0xffaa55);
      warmKeyPoint.position.set(-3.35, 1.15, 0.85);
      warmKeyPoint.distance = 13.0;
      warmKeyPoint.decay = 1.45;
      warmKeyPoint.intensity = 6.8 + Math.sin(gameTime * 3.1) * 0.16;

      accentPoint.color.setHex(0xffb45c);
      accentPoint.position.set(0, 0.96, 3.28);
      accentPoint.distance = 4.5;
      accentPoint.decay = 1.7;
      accentPoint.intensity = 2.3 + Math.sin(gameTime * 5.2) * 0.12;

      treeWarmPoint.color.setHex(0xffc078);
      treeWarmPoint.intensity = 2.1 + Math.sin(gameTime * 3.5) * 0.32;

      roomRefs.lampShadeMat.emissiveIntensity = 1.45;
      roomRefs.setFortBulbsLit(true, 2.2);
      propsRefs.setTreeLightsActive(true, gameTime, 1.0);
      propsRefs.cabinWindowMat.emissiveIntensity = 1.3;

      heroShadowSpot.color.setHex(0x8fb8e6);
      heroShadowSpot.position.set(-1.55, 2.75, -4.8);
      heroShadowSpot.target.position.set(-0.65, 0.0, 0.25);
      heroShadowSpot.angle = Math.PI / 3.8;
      heroShadowSpot.intensity = 1.6;

      fillSpot.color.setHex(0x9cc5f2);
      fillSpot.position.set(1.55, 2.75, -4.8);
      fillSpot.target.position.set(0.55, 0.0, 0.3);
      fillSpot.angle = Math.PI / 5.5;
      fillSpot.penumbra = 0.45;
      fillSpot.distance = 13.0;
      fillSpot.intensity = 1.4;

      shaftL.mat.opacity = 0;
      shaftR.mat.opacity = 0;
      doorShaft.mat.opacity = 0;
      zombieUnderLight.intensity = 0;
      roomRefs.skyBackdropMat.color.setHex(0x16263a);
      return;
    }

    if (isBlackoutFlicker) {
      const flick = Math.sin(gameTime * 95) > 0.2 ? 1 : 0;
      warmKeyPoint.intensity = flick * 5.0;
      accentPoint.intensity = flick * 2.0;
      treeWarmPoint.intensity = flick * 1.6;
      roomRefs.lampShadeMat.emissiveIntensity = flick * 1.1;
      roomRefs.setFortBulbsLit(flick > 0, 1.8);
      propsRefs.setTreeLightsActive(flick > 0, gameTime, 1.0);
      hemi.intensity = flick ? 0.42 : 0.08;
      zombieUnderLight.intensity = 0;
      return;
    }

    if (isAct2) {
      treeWarmPoint.intensity = 0;
      roomRefs.lampShadeMat.emissiveIntensity = 0;
      roomRefs.setFortBulbsLit(false, 0);
      propsRefs.setTreeLightsActive(false, gameTime, 0);
      propsRefs.cabinWindowMat.emissiveIntensity = 0.2;

      hemi.color.setHex(0x284468);
      hemi.groundColor.setHex(0x060a10);
      hemi.intensity = 0.36;

      let boost = 1.0;
      if (isPhase3) {
        boost = 1.15 + 0.22 * (0.5 + 0.5 * Math.sin((gameTime - 70) * 1.5));
        warmKeyPoint.color.setHex(0x9e1515);
        warmKeyPoint.position.set(0, 2.9, 0.2);
        warmKeyPoint.distance = 12.0;
        warmKeyPoint.decay = 1.5;
        warmKeyPoint.intensity = Math.max(0, Math.sin((gameTime - 70) * 2.2) - 0.35) * 1.8;
      } else {
        warmKeyPoint.intensity = 0;
      }

      // Repurpose accentPoint cleanly as the subtle cold Snow Globe glint
      accentPoint.color.setHex(0xb6dcff);
      accentPoint.position.set(0.22, 1.56, -1.36);
      accentPoint.distance = 2.4;
      accentPoint.decay = 1.8;
      accentPoint.intensity = 1.45 + Math.sin(gameTime * 1.8) * 0.16;

      heroShadowSpot.color.setHex(0x8fb8e6);
      heroShadowSpot.position.set(-1.55, 2.75, -4.8);
      heroShadowSpot.target.position.set(-0.55, 0.0, 0.25);
      heroShadowSpot.angle = Math.PI / 4.2;
      heroShadowSpot.intensity = 13.5 * boost;

      fillSpot.color.setHex(0x9cc5f2);
      fillSpot.position.set(1.55, 2.75, -4.8);
      fillSpot.target.position.set(0.55, 0.0, 0.3);
      fillSpot.angle = Math.PI / 5.5;
      fillSpot.penumbra = 0.45;
      fillSpot.distance = 13.0;
      fillSpot.intensity = 10.5 * boost;

      shaftL.mat.opacity = 0.085 * boost;
      shaftR.mat.opacity = 0.092 * boost;
      doorShaft.mat.opacity = 0;
      zombieUnderLight.intensity = 0;
      roomRefs.skyBackdropMat.color.setHex(0x1e3552);
      return;
    }

    // ACT 3 HEROIC (0.0 - 6.2s after 1:30): Blinding right doorway backlight + warm flicker back ON
    if (isAct3Heroic) {
      doorStrength = Math.min(1, doorStrength + dt * 5.0);
      const warmFlick = 0.72 + 0.28 * Math.sin(gameTime * 22);

      hemi.color.setHex(0x8bb4dc);
      hemi.groundColor.setHex(0x221912);
      hemi.intensity = 0.72 * doorStrength;

      warmKeyPoint.color.setHex(0xff9a4a);
      warmKeyPoint.position.set(-3.1, 1.0, -0.3);
      warmKeyPoint.distance = 12.0;
      warmKeyPoint.decay = 1.5;
      warmKeyPoint.intensity = 5.4 * warmFlick;

      treeWarmPoint.color.setHex(0xffb870);
      treeWarmPoint.intensity = 2.8 * warmFlick;

      roomRefs.lampShadeMat.emissiveIntensity = 1.0 * warmFlick;
      roomRefs.setFortBulbsLit(false, 0);
      propsRefs.setTreeLightsActive(true, gameTime, 1.3 * warmFlick);
      propsRefs.cabinWindowMat.emissiveIntensity = 1.4;

      heroShadowSpot.color.setHex(0xd6ecff);
      heroShadowSpot.position.set(6.0, 2.0, -1.05);
      heroShadowSpot.target.position.set(-0.5, 0.2, -1.05);
      heroShadowSpot.angle = Math.PI / 3.2;
      heroShadowSpot.intensity = 52 * doorStrength;

      // Repurpose accentPoint cleanly as doorwayFlood!
      accentPoint.color.setHex(0xd6ecff);
      accentPoint.position.set(4.95, 1.65, -1.05);
      accentPoint.distance = 13.0;
      accentPoint.decay = 1.15;
      accentPoint.intensity = 18 * doorStrength;

      // Repurpose fillSpot cleanly as soft cool rightWallBounce!
      fillSpot.color.setHex(0x88b4dc);
      fillSpot.position.set(0.65, 1.65, -0.75);
      fillSpot.target.position.set(4.4, 1.55, -1.05);
      fillSpot.angle = Math.PI / 2.2;
      fillSpot.penumbra = 0.85;
      fillSpot.distance = 9.5;
      fillSpot.intensity = 0.42 * doorStrength;

      doorShaft.mat.opacity = 0.26 * doorStrength;
      shaftL.mat.opacity = 0.04;
      shaftR.mat.opacity = 0.04;
      zombieUnderLight.intensity = 0;
      roomRefs.skyBackdropMat.color.setHex(0xd6ecff);
      roomRefs.snowGroundMat.emissive.setHex(0x88b4dc);
      roomRefs.snowGroundMat.emissiveIntensity = 1.15;
      return;
    }

    // ACT 3 SILENT RELIEF BEAT (6.2 - 8.2s): Warm lights gutter gently dimmer while cold doorway dominates
    if (isAct3Silence) {
      warmKeyPoint.intensity *= Math.exp(-1.15 * dt);
      treeWarmPoint.intensity *= Math.exp(-1.35 * dt);
      propsRefs.setTreeLightsActive(true, gameTime, Math.max(0.15, warmKeyPoint.intensity / 5.4));

      hemi.color.setHex(0x5278a4);
      hemi.groundColor.setHex(0x0a1018);
      hemi.intensity = 0.44;
      heroShadowSpot.intensity = 42;
      accentPoint.intensity = 14;
      fillSpot.intensity = 0.36;
      doorShaft.mat.opacity = 0.22;
      zombieUnderLight.intensity = 0;
      return;
    }

    // ACT 4 GRIN & ZOMBIE LUNGE: Moody icy slate-blue upward SpotLight (#6fa8dc, narrow cone, untouched!)
    if (isAct4) {
      warmKeyPoint.intensity = 0;
      treeWarmPoint.intensity = 0;
      propsRefs.setTreeLightsActive(false, gameTime, 0);

      hemi.color.setHex(0x2c4664);
      hemi.groundColor.setHex(0x06090e);
      hemi.intensity = 0.20;
      heroShadowSpot.intensity = 9.5;
      accentPoint.intensity = 2.6;
      fillSpot.intensity = 0.32;
      doorShaft.mat.opacity = 0.08;

      if (zombieFacePos) {
        let ox = 0;
        let oz = 0.52;
        if (cameraPos) {
          const dx = cameraPos.x - zombieFacePos.x;
          const dz = cameraPos.z - zombieFacePos.z;
          const d = Math.hypot(dx, dz) || 1;
          ox = (dx / d) * 0.55;
          oz = (dz / d) * 0.55;
        }
        zombieUnderLight.position.set(zombieFacePos.x + ox, zombieFacePos.y - 0.38, zombieFacePos.z + oz);
        zombieUnderLight.target.position.copy(zombieFacePos);
        zombieUnderLight.target.updateMatrixWorld();
      }
      zombieUnderLight.intensity = 5.2 * underLightStrength;
    }
  }

  function reset() {
    doorStrength = 0;
    roomRefs.snowGroundMat.emissive.setHex(0x1c3048);
    roomRefs.snowGroundMat.emissiveIntensity = 0.55;
    roomRefs.skyBackdropMat.color.setHex(0x16263a);
  }

  return { update, reset, setWarmupIntensities };
}
