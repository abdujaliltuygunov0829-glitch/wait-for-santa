// InstancedMesh Snowfall + Lightweight Particle Pools (Zero Draw-Call Bloat)
// Handles falling snow outside twin windows & blowing through right front door,
// snowball trails, shattered glass ornament shards, pine needles, and soot/frost bursts.

import * as THREE from 'three';

export function createParticles(scene) {
  const loader = new THREE.TextureLoader();
  const snowTex = loader.load(`${import.meta.env.BASE_URL}assets/textures/snowflake.jpg`);
  snowTex.colorSpace = THREE.SRGBColorSpace;

  // 1. InstancedMesh exterior & doorway blizzard snowfall (1 draw call!)
  const SNOW_COUNT = 260;
  const snowGeo = new THREE.PlaneGeometry(0.11, 0.11);
  const snowMat = new THREE.MeshBasicMaterial({
    map: snowTex,
    color: '#d4ebff',
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const snowInstanced = new THREE.InstancedMesh(snowGeo, snowMat, SNOW_COUNT);
  const snowData = Array.from({ length: SNOW_COUNT }, (_, i) => {
    const rightSide = i >= 160; // 160 behind back windows, 100 outside right front door
    return {
      rightSide,
      x: rightSide ? 4.6 + Math.random() * 5.0 : (Math.random() - 0.5) * 11.0,
      y: Math.random() * 4.5,
      z: rightSide ? -3.2 + Math.random() * 5.2 : -3.8 - Math.random() * 6.0,
      vx: rightSide ? -0.35 - Math.random() * 0.45 : -0.25 - Math.random() * 0.35,
      vy: -0.55 - Math.random() * 0.65,
      vz: (Math.random() - 0.5) * 0.25,
      scale: 0.65 + Math.random() * 0.85
    };
  });
  scene.add(snowInstanced);

  // 2. InstancedMesh burst pool (frost chunks, pine needles, glass ornament shards, soot ash)
  const SPARK_MAX = 140;
  const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const sparkInstanced = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_MAX);
  const sparks = Array.from({ length: SPARK_MAX }, () => ({
    pos: new THREE.Vector3(0, -99, 0),
    vel: new THREE.Vector3(),
    life: 0,
    maxLife: 1,
    scale: 1,
    color: new THREE.Color('#ffffff')
  }));
  scene.add(sparkInstanced);

  let sparkCursor = 0;
  const dummy = new THREE.Object3D();

  function spawnSpark(pos, vel, life, scale, colorHex) {
    const s = sparks[sparkCursor];
    sparkCursor = (sparkCursor + 1) % SPARK_MAX;
    s.pos.copy(pos);
    s.vel.copy(vel);
    s.life = life;
    s.maxLife = life;
    s.scale = scale;
    s.color.set(colorHex);
    sparkInstanced.setColorAt(sparkCursor === 0 ? SPARK_MAX - 1 : sparkCursor - 1, s.color);
    if (sparkInstanced.instanceColor) sparkInstanced.instanceColor.needsUpdate = true;
  }

  function spawnFrostBurst(pos, isHit = false) {
    const n = isHit ? 22 : 12;
    for (let i = 0; i < n; i++) {
      spawnSpark(
        pos,
        new THREE.Vector3((Math.random() - 0.5) * 4.2, 0.6 + Math.random() * 2.8, (Math.random() - 0.5) * 4.2),
        0.38 + Math.random() * 0.32,
        isHit ? 1.15 : 0.8,
        i % 3 === 0 ? '#a8e2ff' : '#eef8ff'
      );
    }
  }

  function spawnTrailFlake(pos) {
    spawnSpark(
      pos,
      new THREE.Vector3((Math.random() - 0.5) * 0.5, -0.2, (Math.random() - 0.5) * 0.5),
      0.22,
      0.55,
      '#d4f0ff'
    );
  }

  function spawnPineBurst(pos) {
    for (let i = 0; i < 12; i++) {
      spawnSpark(
        pos,
        new THREE.Vector3((Math.random() - 0.5) * 2.2, 0.3 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2),
        0.65 + Math.random() * 0.45,
        0.75,
        i % 4 === 0 ? '#d8f0ff' : '#1f4a28'
      );
    }
  }

  function spawnGlassShatter(pos) {
    for (let i = 0; i < 18; i++) {
      spawnSpark(
        pos,
        new THREE.Vector3((Math.random() - 0.5) * 3.8, 1.0 + Math.random() * 2.6, (Math.random() - 0.5) * 3.8),
        0.55 + Math.random() * 0.4,
        0.65,
        i % 2 === 0 ? '#d8f4ff' : '#ffcf70'
      );
    }
  }

  function spawnSootBurst(pos, count = 18) {
    for (let i = 0; i < count; i++) {
      spawnSpark(
        pos,
        new THREE.Vector3((Math.random() - 0.5) * 2.0, 0.3 + Math.random() * 1.4, (Math.random() - 0.5) * 2.0),
        0.65 + Math.random() * 0.55,
        1.45,
        '#14181e'
      );
    }
  }

  // Tight grounded dark crimson-black mist & ash flecks at the severed neck seam (horror impact, not fireworks)
  function spawnDecapitationMist(pos, count = 16) {
    const palette = ['#3d070b', '#220608', '#141216', '#560b10'];
    for (let i = 0; i < count; i++) {
      spawnSpark(
        pos,
        new THREE.Vector3(
          (Math.random() - 0.5) * 1.65,
          0.35 + Math.random() * 1.35,
          (Math.random() - 0.5) * 1.65
        ),
        0.28 + Math.random() * 0.24,
        0.85 + Math.random() * 0.55,
        palette[i % palette.length]
      );
    }
  }

  function update(dt, cameraQuat, phaseInfo) {
    const isBlizzard = phaseInfo.isAct3Heroic || phaseInfo.isAct3Silence || phaseInfo.isAct4;
    const speedMul = isBlizzard ? 2.6 : phaseInfo.isPhase3 ? 1.9 : phaseInfo.isPhase2 ? 1.45 : 1.0;

    for (let i = 0; i < SNOW_COUNT; i++) {
      const f = snowData[i];
      const blowInX = isBlizzard && f.rightSide ? -3.4 : f.vx * speedMul;
      f.x += blowInX * dt;
      f.y += f.vy * speedMul * dt;
      f.z += f.vz * dt;

      if (f.y < 0.02 || (isBlizzard && f.rightSide && f.x < -1.5)) {
        f.y = 3.8 + Math.random() * 1.0;
        if (f.rightSide) {
          f.x = 4.5 + Math.random() * 4.5;
          f.z = -2.4 + Math.random() * 3.0;
        } else {
          f.x = (Math.random() - 0.5) * 11.0;
          f.z = -3.8 - Math.random() * 6.0;
        }
      }

      // During Kira close-up zoom & lunge (Act 4), cull any snowflakes within 1.5m of Santa's head or camera
      // so bright star flakes never park directly on his eyes/nose or lens!
      let flakeScale = f.scale;
      if (phaseInfo.isAct4) {
        const CULL_R2 = 1.5 * 1.5;
        if (phaseInfo.zombieFacePos) {
          const dx = f.x - phaseInfo.zombieFacePos.x;
          const dy = f.y - phaseInfo.zombieFacePos.y;
          const dz = f.z - phaseInfo.zombieFacePos.z;
          if (dx * dx + dy * dy + dz * dz < CULL_R2) flakeScale = 0.0001;
        }
        if (flakeScale > 0.001 && phaseInfo.cameraPos) {
          const cx = f.x - phaseInfo.cameraPos.x;
          const cy = f.y - phaseInfo.cameraPos.y;
          const cz = f.z - phaseInfo.cameraPos.z;
          if (cx * cx + cy * cy + cz * cz < CULL_R2) flakeScale = 0.0001;
        }
      }

      dummy.position.set(f.x, f.y, f.z);
      dummy.quaternion.copy(cameraQuat);
      dummy.scale.setScalar(flakeScale);
      dummy.updateMatrix();
      snowInstanced.setMatrixAt(i, dummy.matrix);
    }
    snowInstanced.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < SPARK_MAX; i++) {
      const s = sparks[i];
      if (s.life <= 0) {
        dummy.position.set(0, -99, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        sparkInstanced.setMatrixAt(i, dummy.matrix);
        continue;
      }
      s.life -= dt;
      s.vel.y -= 6.5 * dt;
      s.pos.addScaledVector(s.vel, dt);
      if (s.pos.y < 0.02) {
        s.pos.y = 0.02;
        s.vel.y *= -0.3;
        s.vel.x *= 0.6;
        s.vel.z *= 0.6;
      }
      const fade = Math.max(0.01, s.life / s.maxLife);
      dummy.position.copy(s.pos);
      dummy.rotation.set(s.life * 8, s.life * 6, 0);
      dummy.scale.setScalar(s.scale * fade);
      dummy.updateMatrix();
      sparkInstanced.setMatrixAt(i, dummy.matrix);
    }
    sparkInstanced.instanceMatrix.needsUpdate = true;
  }

  function reset() {
    for (let i = 0; i < SPARK_MAX; i++) {
      sparks[i].life = 0;
      sparks[i].pos.set(0, -99, 0);
    }
  }

  return {
    spawnFrostBurst,
    spawnTrailFlake,
    spawnPineBurst,
    spawnGlassShatter,
    spawnSootBurst,
    spawnDecapitationMist,
    update,
    reset
  };
}
