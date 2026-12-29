// Single-Shadow-Caster Dynamic Lighting System (Mobile 60 fps Budget)
// Uses ONLY ONE shadow-casting SpotLight (1024x1024 PCFSoftShadowMap) switched dynamically
// between Act 2 moonlight & Act 3 right-wall doorway backlight, plus non-shadow fill lights.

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
  const hemi = new THREE.HemisphereLight(0xffe1b8, 0x261a12, 0.6);
  scene.add(hemi);

  // ONLY ONE SHADOW-CASTING LIGHT IN THE ENTIRE SCENE (1024x1024 PCFSoftShadowMap)
  // Dynamically switches between Act 2 back-window moonlight and Act 3 right-wall doorway blizzard backlight!
  const heroShadowSpot = new THREE.SpotLight(0x8fb8e6, 0, 16, Math.PI / 3.8, 0.45, 1.05);
  heroShadowSpot.castShadow = true;
  heroShadowSpot.shadow.mapSize.set(1024, 1024);
  heroShadowSpot.shadow.bias = -0.0008;
  scene.add(heroShadowSpot);
  scene.add(heroShadowSpot.target);

  // Non-shadow warm Act 1 & Act 3 heroic flicker-back lights
  const warmLamp = new THREE.PointLight(0xffaa55, 6.2, 12.5, 1.45);
  warmLamp.position.set(-3.55, 1.15, 2.0);
  scene.add(warmLamp);

  const fortFairyLight = new THREE.PointLight(0xffb45c, 2.4, 4.2, 1.7);
  fortFairyLight.position.set(0, 0.96, 3.28);
  scene.add(fortFairyLight);

  const warmHearth = new THREE.PointLight(0xff8e42, 1.8, 8.5, 1.6);
  warmHearth.position.set(-2.9, 0.85, -1.1);
  scene.add(warmHearth);

  const treeRgbLights = [
    new THREE.PointLight(0xff3838, 1.8, 5.2, 1.8),
    new THREE.PointLight(0x38ff7a, 1.5, 5.2, 1.8),
    new THREE.PointLight(0x3a9cff, 1.6, 5.2, 1.8)
  ];
  treeRgbLights[0].position.set(-0.45, 1.6, -2.0);
  treeRgbLights[1].position.set(0.45, 1.1, -1.95);
  treeRgbLights[2].position.set(0.0, 2.1, -2.05);
  treeRgbLights.forEach((l) => scene.add(l));

  // Secondary non-shadow moonlight fill & volumetric window shafts
  const moonFillR = new THREE.SpotLight(0x9cc5f2, 0, 13, Math.PI / 5.5, 0.45, 1.15);
  moonFillR.position.set(1.55, 2.75, -4.8);
  moonFillR.target.position.set(0.55, 0.0, 0.3);
  scene.add(moonFillR, moonFillR.target);

  const shaftL = createMoonShaftMesh(1.3, 4.9, '#8fb8e6');
  shaftL.group.position.set(-1.15, 1.28, -1.65);
  shaftL.group.rotation.set(0.76, 0, -0.18);
  scene.add(shaftL.group);

  const shaftR = createMoonShaftMesh(1.3, 4.9, '#9cc5f2');
  shaftR.group.position.set(1.12, 1.28, -1.62);
  shaftR.group.rotation.set(0.76, 0, 0.22);
  scene.add(shaftR.group);

  // Subtle cold glint on Hero Snow Globe
  const globeGlint = new THREE.PointLight(0xb6dcff, 0, 2.4, 1.8);
  globeGlint.position.set(0.22, 1.56, -1.36);
  scene.add(globeGlint);

  // Phase 3 dying crimson pulse
  const emergencyPulse = new THREE.PointLight(0x9e1515, 0, 12, 1.5);
  emergencyPulse.position.set(0, 2.9, 0.2);
  scene.add(emergencyPulse);

  // Act 3 doorway flood fill + volumetric shaft pouring from RIGHT wall door into center room
  const doorwayFlood = new THREE.PointLight(0xd6ecff, 0, 13, 1.15);
  doorwayFlood.position.set(4.95, 1.65, -1.05);
  scene.add(doorwayFlood);

  const doorShaft = createMoonShaftMesh(2.2, 5.6, '#d6ecff');
  doorShaft.group.position.set(2.45, 1.15, -1.05);
  doorShaft.group.rotation.set(0, 0, -1.16);
  scene.add(doorShaft.group);

  // Soft cool bounce fill from center rug back onto right wallpaper wall so it stays subtly legible next to doorway
  const rightWallBounce = new THREE.SpotLight(0x88b4dc, 0, 9.5, Math.PI / 2.2, 0.85, 1.4);
  rightWallBounce.position.set(0.65, 1.65, -0.75);
  rightWallBounce.target.position.set(4.4, 1.55, -1.05);
  scene.add(rightWallBounce, rightWallBounce.target);

  // Act 4 moody icy slate-blue upward SpotLight (#6fa8dc, narrow cone, soft penumbra, 2.2m range)
  // Richly models dark eye sockets, bloody mouth shadows & crimson coat without chalk-white blowout!
  const zombieUnderLight = new THREE.SpotLight(0x6fa8dc, 0, 2.25, Math.PI / 5.2, 0.72, 1.5);
  scene.add(zombieUnderLight, zombieUnderLight.target);

  // Disable Act 3/4 lights until needed so Act 1/2 fragment shaders stay lean!
  emergencyPulse.visible = false;
  doorwayFlood.visible = false;
  rightWallBounce.visible = false;
  zombieUnderLight.visible = false;

  let doorStrength = 0;

  function setActLightsVisibility(mode) {
    const warmOn = mode === 'act1' || mode === 'flicker' || mode === 'act3_heroic' || mode === 'act3_silence';
    warmLamp.visible = warmOn;
    warmHearth.visible = warmOn;
    fortFairyLight.visible = mode === 'act1' || mode === 'flicker' || mode === 'act3_heroic';
    for (let i = 0; i < treeRgbLights.length; i++) {
      treeRgbLights[i].visible = warmOn;
    }

    const act3On = mode === 'act3_heroic' || mode === 'act3_silence' || mode === 'act4';
    doorwayFlood.visible = act3On;
    rightWallBounce.visible = act3On;
    zombieUnderLight.visible = mode === 'act4';

    moonFillR.visible = mode !== 'act4';
    globeGlint.visible = mode === 'act1' || mode === 'act2';
    emergencyPulse.visible = mode === 'act2_p3';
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
      setActLightsVisibility('act1');
      hemi.color.setHex(0xffdfb5);
      hemi.groundColor.setHex(0x2d1d13);
      hemi.intensity = 0.65;

      warmLamp.intensity = 6.2 + Math.sin(gameTime * 3.1) * 0.14;
      fortFairyLight.intensity = 2.3 + Math.sin(gameTime * 5.2) * 0.12;
      warmHearth.intensity = 1.8;
      roomRefs.lampShadeMat.emissiveIntensity = 1.45;
      roomRefs.setFortBulbsLit(true, 2.2);

      treeRgbLights.forEach((l, i) => (l.intensity = 1.75 * (0.58 + 0.42 * Math.sin(gameTime * 3.5 + i * 2.1))));
      propsRefs.setTreeLightsActive(true, gameTime, 1.0);
      propsRefs.cabinWindowMat.emissiveIntensity = 1.3;

      heroShadowSpot.color.setHex(0x8fb8e6);
      heroShadowSpot.position.set(-1.55, 2.75, -4.8);
      heroShadowSpot.target.position.set(-0.65, 0.0, 0.25);
      heroShadowSpot.intensity = 1.6;
      moonFillR.intensity = 1.4;
      shaftL.mat.opacity = 0;
      shaftR.mat.opacity = 0;
      globeGlint.intensity = 0.4;
      emergencyPulse.intensity = 0;
      doorwayFlood.intensity = 0;
      doorShaft.mat.opacity = 0;
      rightWallBounce.intensity = 0;
      zombieUnderLight.intensity = 0;
      roomRefs.skyBackdropMat.color.setHex(0x16263a);
      return;
    }

    if (isBlackoutFlicker) {
      setActLightsVisibility('flicker');
      const flick = Math.sin(gameTime * 95) > 0.2 ? 1 : 0;
      warmLamp.intensity = flick * 4.5;
      fortFairyLight.intensity = flick * 2.0;
      warmHearth.intensity = flick * 1.2;
      roomRefs.lampShadeMat.emissiveIntensity = flick * 1.1;
      roomRefs.setFortBulbsLit(flick > 0, 1.8);
      treeRgbLights.forEach((l) => (l.intensity = flick * 1.3));
      propsRefs.setTreeLightsActive(flick > 0, gameTime, 1.0);
      hemi.intensity = flick ? 0.42 : 0.08;
      return;
    }

    if (isAct2) {
      setActLightsVisibility(isPhase3 ? 'act2_p3' : 'act2');
      warmLamp.intensity = 0;
      fortFairyLight.intensity = 0;
      warmHearth.intensity = 0;
      roomRefs.lampShadeMat.emissiveIntensity = 0;
      roomRefs.setFortBulbsLit(false, 0);
      treeRgbLights.forEach((l) => (l.intensity = 0));
      propsRefs.setTreeLightsActive(false, gameTime, 0);
      propsRefs.cabinWindowMat.emissiveIntensity = 0.2;

      hemi.color.setHex(0x284468);
      hemi.groundColor.setHex(0x060a10);
      hemi.intensity = 0.36;

      let boost = 1.0;
      if (isPhase3) {
        boost = 1.15 + 0.22 * (0.5 + 0.5 * Math.sin((gameTime - 70) * 1.5));
        emergencyPulse.intensity = Math.max(0, Math.sin((gameTime - 70) * 2.2) - 0.35) * 1.8;
      } else {
        emergencyPulse.intensity = 0;
      }

      heroShadowSpot.color.setHex(0x8fb8e6);
      heroShadowSpot.position.set(-1.55, 2.75, -4.8);
      heroShadowSpot.target.position.set(-0.55, 0.0, 0.25);
      heroShadowSpot.angle = Math.PI / 4.2;
      heroShadowSpot.intensity = 13.5 * boost;

      moonFillR.intensity = 10.5 * boost;
      shaftL.mat.opacity = 0.085 * boost;
      shaftR.mat.opacity = 0.092 * boost;
      globeGlint.intensity = 1.45 + Math.sin(gameTime * 1.8) * 0.16;
      doorwayFlood.intensity = 0;
      doorShaft.mat.opacity = 0;
      rightWallBounce.intensity = 0;
      zombieUnderLight.intensity = 0;
      roomRefs.skyBackdropMat.color.setHex(0x1e3552);
      return;
    }

    // ACT 3 HEROIC (0.0 - 3.0s after 1:30): Switch heroShadowSpot to blinding right-wall doorway backlight
    // + softly flicker Christmas tree RGB lights & warm hearth glow back ON!
    if (isAct3Heroic) {
      setActLightsVisibility('act3_heroic');
      doorStrength = Math.min(1, doorStrength + dt * 5.0);
      const warmFlick = 0.72 + 0.28 * Math.sin(gameTime * 22);

      hemi.color.setHex(0x8bb4dc);
      hemi.groundColor.setHex(0x221912);
      hemi.intensity = 0.72 * doorStrength;

      warmLamp.intensity = 3.8 * warmFlick;
      warmHearth.intensity = 4.2 * warmFlick;
      fortFairyLight.intensity = 0.8 * warmFlick;
      roomRefs.lampShadeMat.emissiveIntensity = 1.0 * warmFlick;
      roomRefs.setFortBulbsLit(false, 0);

      treeRgbLights.forEach((l, i) => (l.intensity = 2.4 * warmFlick * (0.65 + 0.35 * Math.sin(gameTime * 5 + i))));
      propsRefs.setTreeLightsActive(true, gameTime, 1.3 * warmFlick);
      propsRefs.cabinWindowMat.emissiveIntensity = 1.4;

      heroShadowSpot.color.setHex(0xd6ecff);
      heroShadowSpot.position.set(6.0, 2.0, -1.05);
      heroShadowSpot.target.position.set(-0.5, 0.2, -1.05);
      heroShadowSpot.angle = Math.PI / 3.2;
      heroShadowSpot.intensity = 52 * doorStrength;

      doorwayFlood.intensity = 18 * doorStrength;
      doorShaft.mat.opacity = 0.26 * doorStrength;
      rightWallBounce.intensity = 0.42 * doorStrength;
      moonFillR.intensity = 6.0;
      shaftL.mat.opacity = 0.04;
      shaftR.mat.opacity = 0.04;
      emergencyPulse.intensity = 0;
      zombieUnderLight.intensity = 0;
      roomRefs.skyBackdropMat.color.setHex(0xd6ecff);
      roomRefs.snowGroundMat.emissive.setHex(0x88b4dc);
      roomRefs.snowGroundMat.emissiveIntensity = 1.15;
      return;
    }

    // ACT 3 SILENT RELIEF BEAT (3.0 - 5.0s): Warm lights gutter gently dimmer while cold doorway blizzard dominates
    if (isAct3Silence) {
      setActLightsVisibility('act3_silence');
      warmLamp.intensity *= Math.exp(-1.2 * dt);
      warmHearth.intensity *= Math.exp(-1.1 * dt);
      fortFairyLight.intensity = 0;
      treeRgbLights.forEach((l) => (l.intensity *= Math.exp(-1.4 * dt)));
      propsRefs.setTreeLightsActive(true, gameTime, Math.max(0.15, warmHearth.intensity / 4.2));

      hemi.color.setHex(0x5278a4);
      hemi.groundColor.setHex(0x0a1018);
      hemi.intensity = 0.44;
      heroShadowSpot.intensity = 42;
      doorwayFlood.intensity = 14;
      doorShaft.mat.opacity = 0.22;
      rightWallBounce.intensity = 0.36;
      zombieUnderLight.intensity = 0;
      return;
    }

    // ACT 4 GRIN & ZOMBIE LUNGE: Moody icy slate-blue upward SpotLight (#6fa8dc, narrow cone, ~60% toned down)
    // Pulls back doorway rim overlap so Santa's dark eye sockets, bloody mouth & crimson coat keep rich horror contrast!
    if (isAct4) {
      setActLightsVisibility('act4');
      warmLamp.intensity = 0;
      warmHearth.intensity = 0;
      treeRgbLights.forEach((l) => (l.intensity = 0));
      propsRefs.setTreeLightsActive(false, gameTime, 0);

      hemi.color.setHex(0x2c4664);
      hemi.groundColor.setHex(0x06090e);
      hemi.intensity = 0.20;
      heroShadowSpot.intensity = 9.5;
      doorwayFlood.intensity = 2.6;
      doorShaft.mat.opacity = 0.08;
      rightWallBounce.intensity = 0.32;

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

  return { update, reset };
}
