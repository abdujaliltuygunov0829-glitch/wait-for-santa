// Real Foley Web Audio Engine (v5)
// Tracks every active AudioBufferSourceNode in activeSources Set so 1:30.0 door smash
// cleanly kills all lingering gameplay SFX before Santa enters. Plays clock_tick.mp3 strictly
// at natural pitch (playbackRate = 1.0) with leading-silence PCM trim.

export const SFX_FILES = {
  axe_thud: './assets/sfx/axe_thud.mp3',
  bone_crack: './assets/sfx/bone_crack.mp3',
  clock_tick: './assets/sfx/clock_tick.mp3',
  door_creak: './assets/sfx/door_creak.mp3',
  door_smash: './assets/sfx/door_smash.mp3',
  floor_creak: './assets/sfx/floor_creak.mp3',
  gun_pump: './assets/sfx/gun_pump.mp3',
  hit_thwack: './assets/sfx/hit_thwack.mp3',
  paper_rip: './assets/sfx/paper_rip.mp3',
  power_out: './assets/sfx/power_out.mp3',
  snow_shot: './assets/sfx/snow_shot.mp3',
  thief_hiss: './assets/sfx/thief_hiss.mp3',
  wind_loop: './assets/sfx/wind_loop.mp3',
  zombie_roar: './assets/sfx/zombie_roar.mp3'
};

// Scans PCM data to trim leading silence before the first audible transient (|sample| > 0.02)
function trimLeadingSilence(ctx, buffer, threshold = 0.02) {
  const ch0 = buffer.getChannelData(0);
  let firstIdx = 0;
  for (let i = 0; i < ch0.length; i++) {
    if (Math.abs(ch0[i]) > threshold) {
      firstIdx = Math.max(0, i - 64); // keep ~1.4ms pre-ramp to prevent click
      break;
    }
  }
  const offsetSec = firstIdx / buffer.sampleRate;
  const newLen = Math.max(1, buffer.length - firstIdx);
  if (firstIdx === 0) {
    return { trimmed: buffer, offsetSec: 0 };
  }

  const trimmed = ctx.createBuffer(buffer.numberOfChannels, newLen, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    trimmed.copyToChannel(buffer.getChannelData(c).subarray(firstIdx), c, 0);
  }
  return { trimmed, offsetSec };
}

export function createAudioEngine() {
  let ctx = null;
  let compressor = null;
  let masterGain = null;
  let ambienceGain = null; // Slammed to 0.0001 on door smash / axe impact
  let sfxGain = null;

  const rawArrayBuffers = {};
  const buffers = {};
  const activeSources = new Set(); // Tracks every active gameplay AudioBufferSourceNode

  let prefetched = false;
  let decoded = false;

  // Continuous loop nodes
  let windSource = null;
  let windGain = null;
  let clockLoopSource = null;
  let clockLoopGain = null;
  let clockIsLoopFile = false; // true if trimmed clock_tick duration >= 0.7s
  let activeRoarSource = null;

  let inDeadSilence = false;
  let clockStopped = false;
  let nextTickTime = 0;
  let tickAccent = false;
  let nextDoorCreakTimer = 11;
  let lastHissMs = -9999;

  async function prefetchAll() {
    if (prefetched) return;
    prefetched = true;

    const loaded = [];
    const failed = [];
    await Promise.all(
      Object.entries(SFX_FILES).map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) {
            failed.push(`${key} (${url} -> HTTP ${res.status})`);
            return;
          }
          rawArrayBuffers[key] = await res.arrayBuffer();
          loaded.push(url);
        } catch (err) {
          failed.push(`${key} (${url} -> ${err?.message || 'fetch error'})`);
        }
      })
    );

    console.info(`[wait-for-santa] Preloaded ${loaded.length} SFX files:`, loaded);
    if (failed.length > 0) {
      console.error(`[wait-for-santa] Failed to fetch SFX files: ${failed.join(', ')}`);
    }
  }

  function unlock() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioCtx();

      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 18;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.16;

      masterGain = ctx.createGain();
      masterGain.gain.value = 0.94;

      ambienceGain = ctx.createGain();
      ambienceGain.gain.value = 1.0;

      sfxGain = ctx.createGain();
      sfxGain.gain.value = 1.0;

      ambienceGain.connect(compressor);
      sfxGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!decoded) {
      decoded = true;
      decodeAllBuffers();
    }
  }

  async function decodeAllBuffers() {
    if (!prefetched) await prefetchAll();

    const decodeErrors = [];
    await Promise.all(
      Object.entries(SFX_FILES).map(async ([key, url]) => {
        const raw = rawArrayBuffers[key];
        if (!raw) {
          decodeErrors.push(`${key} (not fetched)`);
          return;
        }
        try {
          let buf = await ctx.decodeAudioData(raw.slice(0));
          if (key === 'clock_tick') {
            const rawDur = buf.duration;
            const { trimmed, offsetSec } = trimLeadingSilence(ctx, buf, 0.02);
            buf = trimmed;
            clockIsLoopFile = buf.duration >= 0.7;
            console.info(
              `[wait-for-santa] clock_tick.mp3: raw=${rawDur.toFixed(3)}s, trimmedOffset=${offsetSec.toFixed(3)}s, duration=${buf.duration.toFixed(3)}s -> mode=${
                clockIsLoopFile ? 'loop' : 'one-shot'
              } (playbackRate=1.0)`
            );
          }
          buffers[key] = buf;
        } catch (err) {
          decodeErrors.push(`${key} (${url} -> decode error)`);
        }
      })
    );

    if (decodeErrors.length > 0) {
      console.error(`[wait-for-santa] SFX decode failures: ${decodeErrors.join(', ')}`);
    }

    startWindLoop();
  }

  function startWindLoop() {
    if (!ctx || windSource || !buffers.wind_loop) return;
    windGain = ctx.createGain();
    windGain.gain.value = 0.12;

    windSource = ctx.createBufferSource();
    windSource.buffer = buffers.wind_loop;
    windSource.loop = true;
    windSource.connect(windGain);
    windGain.connect(ambienceGain);
    windSource.start();
  }

  function stopWindLoop() {
    if (windSource) {
      try {
        windSource.stop();
      } catch (_) {}
      try {
        windSource.disconnect();
      } catch (_) {}
      windSource = null;
    }
    if (windGain) {
      try {
        windGain.disconnect();
      } catch (_) {}
      windGain = null;
    }
  }

  function ensureClockLoopPlaying() {
    if (!ctx || !clockIsLoopFile || clockLoopSource || !buffers.clock_tick || clockStopped || inDeadSilence) {
      return;
    }
    clockLoopGain = ctx.createGain();
    clockLoopGain.gain.value = 0.28;

    clockLoopSource = ctx.createBufferSource();
    clockLoopSource.buffer = buffers.clock_tick;
    clockLoopSource.loop = true;
    clockLoopSource.playbackRate.value = 1.0; // Strictly natural pitch (1.0)
    clockLoopSource.connect(clockLoopGain);
    clockLoopGain.connect(ambienceGain);
    clockLoopSource.start();
  }

  function stopClockLoop() {
    if (clockLoopSource) {
      try {
        clockLoopSource.stop();
      } catch (_) {}
      try {
        clockLoopSource.disconnect();
      } catch (_) {}
      clockLoopSource = null;
    }
    if (clockLoopGain) {
      try {
        clockLoopGain.disconnect();
      } catch (_) {}
      clockLoopGain = null;
    }
  }

  function stopAllActiveSources() {
    for (const src of activeSources) {
      try {
        src.onended = null;
        src.stop();
      } catch (_) {}
      try {
        src.disconnect();
      } catch (_) {}
    }
    activeSources.clear();
  }

  function playCue(name, opts = {}) {
    if (!ctx) return null;
    const {
      volume = 0.85,
      pan = 0,
      rate = 1.0,
      bus = 'sfx',
      when = ctx.currentTime,
      track = true
    } = opts;

    if (bus === 'ambience' && inDeadSilence) return null;

    const buf = buffers[name];
    if (!buf) return null;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    let tail = gain;
    if (Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(panner);
      tail = panner;
    }

    src.connect(gain);
    tail.connect(bus === 'ambience' ? ambienceGain : sfxGain);

    if (track) {
      activeSources.add(src);
      src.onended = () => {
        activeSources.delete(src);
        try {
          src.disconnect();
          gain.disconnect();
          if (tail !== gain) tail.disconnect();
        } catch (_) {}
      };
    }

    src.start(when);
    return src;
  }

  function playPowerOut() {
    playCue('power_out', { volume: 0.92, bus: 'sfx' });
  }

  function playSnowShot() {
    playCue('snow_shot', { volume: 0.82, rate: 0.96 + Math.random() * 0.08, bus: 'sfx' });
  }

  function playGunPump() {
    playCue('gun_pump', { volume: 0.86, bus: 'sfx' });
  }

  function playHitThwack(pan = 0) {
    playCue('hit_thwack', { volume: 0.96, pan: pan * 0.45, rate: 0.96 + Math.random() * 0.08, bus: 'sfx' });
  }

  // Dialed-back thief_hiss: gain ~0.25, strict 3.0s cooldown, ONLY called on confirmed snowball hit/retreat
  function playThiefHiss(pan = 0) {
    const nowMs = performance.now();
    if (nowMs - lastHissMs < 3000) return;
    lastHissMs = nowMs;
    playCue('thief_hiss', {
      volume: 0.25,
      pan,
      rate: 0.94 + Math.random() * 0.12,
      bus: 'sfx'
    });
  }

  function playFloorCreak(pan = 0) {
    playCue('floor_creak', { volume: 0.92, pan, rate: 0.95 + Math.random() * 0.1, bus: 'ambience' });
  }

  function playDoorCreak() {
    playCue('door_creak', { volume: 0.46, pan: 0.82, rate: 0.93 + Math.random() * 0.12, bus: 'ambience' });
  }

  function playPaperRip(pan = 0) {
    playCue('paper_rip', { volume: 0.92, pan, bus: 'sfx' });
  }

  // 1:30.0 Door Smash: IMMEDIATELY stop & disconnect ALL active gameplay SFX nodes, clock, and wind BEFORE door_smash!
  function playDoorSmashAndKillClock() {
    if (!ctx) return;
    const now = ctx.currentTime;
    clockStopped = true;
    inDeadSilence = true;

    stopAllActiveSources();
    stopClockLoop();
    stopWindLoop();

    ambienceGain.gain.cancelScheduledValues(now);
    ambienceGain.gain.setValueAtTime(0.0001, now);

    playCue('door_smash', { volume: 1.0, pan: 0.3, bus: 'sfx', when: now, track: false });
  }

  function playAxeThudAndSilence() {
    if (!ctx) return;
    const now = ctx.currentTime;
    clockStopped = true;
    inDeadSilence = true;

    stopAllActiveSources();
    stopClockLoop();
    stopWindLoop();

    ambienceGain.gain.cancelScheduledValues(now);
    ambienceGain.gain.setValueAtTime(0.0001, now);

    playCue('axe_thud', { volume: 1.0, bus: 'sfx', when: now, track: false });
  }

  function playBoneCrack() {
    playCue('bone_crack', { volume: 1.0, bus: 'sfx', track: false });
  }

  function playZombieRoar() {
    activeRoarSource = playCue('zombie_roar', { volume: 1.0, bus: 'sfx', track: false });
  }

  function cutRoarAndAllSound() {
    if (!ctx) return;
    const now = ctx.currentTime;
    clockStopped = true;
    inDeadSilence = true;

    stopAllActiveSources();
    stopClockLoop();
    stopWindLoop();

    ambienceGain.gain.cancelScheduledValues(now);
    ambienceGain.gain.setValueAtTime(0.0001, now);
    sfxGain.gain.cancelScheduledValues(now);
    sfxGain.gain.setValueAtTime(0.0001, now);

    if (activeRoarSource) {
      try {
        activeRoarSource.stop(now);
      } catch (_) {}
      activeRoarSource = null;
    }
  }

  function update(dt, gameTime, phaseInfo) {
    if (!ctx || inDeadSilence) return;
    const now = ctx.currentTime;

    if (!windSource && buffers.wind_loop) {
      startWindLoop();
    }
    if (windGain) {
      const targetWind = phaseInfo.isAct1
        ? 0.12
        : phaseInfo.isPhase3
          ? 0.52
          : phaseInfo.isPhase2
            ? 0.40
            : 0.30;
      windGain.gain.setTargetAtTime(targetWind, now, 0.25);
    }

    // Clock tick strictly at natural pitch (playbackRate = 1.0) from 0:06.0 to 1:30.0
    if (phaseInfo.isAct2 && gameTime >= 6.0 && !clockStopped && buffers.clock_tick) {
      if (clockIsLoopFile) {
        // Long multi-tick track (>= 0.7s): play ONCE cleanly at playbackRate = 1.0, only adjusting gain softly
        ensureClockLoopPlaying();
        if (clockLoopGain) {
          const targetGain = phaseInfo.isPhase3 ? 0.48 : phaseInfo.isPhase2 ? 0.36 : 0.28;
          clockLoopGain.gain.setTargetAtTime(targetGain, now, 0.4);
        }
      } else {
        // Short single-tick sample (< 0.7s): clean one-shot scheduler (1.0s -> 0.78s -> 0.58s) at playbackRate = 1.0
        const interval = phaseInfo.isPhase3 ? 0.58 : phaseInfo.isPhase2 ? 0.78 : 1.0;
        if (nextTickTime < now) nextTickTime = now + 0.04;

        while (nextTickTime < now + 0.12) {
          tickAccent = !tickAccent;
          let vol = 0.28;
          if (phaseInfo.isPhase3) {
            vol = tickAccent ? 0.48 : 0.40;
          } else if (phaseInfo.isPhase2) {
            vol = tickAccent ? 0.36 : 0.26;
          }
          playCue('clock_tick', { volume: vol, rate: 1.0, bus: 'ambience', when: nextTickTime });
          nextTickTime += interval;
        }
      }

      nextDoorCreakTimer -= dt;
      if (nextDoorCreakTimer <= 0) {
        playDoorCreak();
        nextDoorCreakTimer = 11 + Math.random() * 8;
      }
    }
  }

  function reset() {
    inDeadSilence = false;
    clockStopped = false;
    stopAllActiveSources();
    stopClockLoop();
    stopWindLoop();
    nextTickTime = 0;
    tickAccent = false;
    nextDoorCreakTimer = 10 + Math.random() * 7;
    lastHissMs = -9999;
    activeRoarSource = null;

    if (ctx && ambienceGain && sfxGain) {
      const now = ctx.currentTime;
      ambienceGain.gain.cancelScheduledValues(now);
      ambienceGain.gain.setValueAtTime(1.0, now);
      sfxGain.gain.cancelScheduledValues(now);
      sfxGain.gain.setValueAtTime(1.0, now);
      startWindLoop();
    }
  }

  return {
    prefetchAll,
    unlock,
    update,
    reset,
    playPowerOut,
    playSnowShot,
    playGunPump,
    playHitThwack,
    playThiefHiss,
    playFloorCreak,
    playDoorCreak,
    playPaperRip,
    playDoorSmashAndKillClock,
    playAxeThudAndSilence,
    playBoneCrack,
    playZombieRoar,
    cutRoarAndAllSound
  };
}
