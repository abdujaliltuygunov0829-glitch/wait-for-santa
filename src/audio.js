// Real Foley Web Audio Engine (Phase 1 Mobile & iOS/Android Hardened)
// - Synchronous AudioContext creation + resume + 1-sample silent buffer unlock inside ENTER gesture
// - navigator.audioSession.type = 'playback' + iOS-only silent looping WAV fallback (bypasses Ring/Silent switch)
// - Android/in-app WebView recovery via visibilitychange, pageshow, onstatechange, pointerup + subtle muted-speaker button
// - Dual Promise/callback decodeAudioData wrapper & safe StereoPannerNode fallback
// - Clean DynamicsCompressorNode mastering tuned for phone speakers & headphones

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

// Minimal valid 1-sample silent PCM WAV (base64) used ONLY on iOS/iPadOS to claim Media Playback channel
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function isIOSOrIPadOS() {
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

// Supports both Promise-based and legacy Safari callback-based decodeAudioData
function safeDecodeAudioData(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    try {
      const maybePromise = ctx.decodeAudioData(
        arrayBuffer,
        (decoded) => resolve(decoded),
        (err) => reject(err)
      );
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

// Scans PCM channel 0 to trim leading silence before the first audible transient (|sample| > 0.02)
function trimLeadingSilence(ctx, buffer, threshold = 0.02) {
  const ch0 = buffer.getChannelData(0);
  let firstIdx = 0;
  for (let i = 0; i < ch0.length; i++) {
    if (Math.abs(ch0[i]) > threshold) {
      firstIdx = Math.max(0, i - 64);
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
    const src = buffer.getChannelData(c).subarray(firstIdx);
    if (typeof trimmed.copyToChannel === 'function') {
      trimmed.copyToChannel(src, c, 0);
    } else {
      trimmed.getChannelData(c).set(src);
    }
  }
  return { trimmed, offsetSec };
}

export function createAudioEngine() {
  const isIOS = isIOSOrIPadOS();
  const audioUnlockBtn = document.getElementById('audio-unlock-btn');

  let ctx = null;
  let compressor = null;
  let masterGain = null;
  let ambienceGain = null;
  let sfxGain = null;
  let iosAudioEl = null;
  let recoveryListenersBound = false;

  const rawArrayBuffers = {};
  const buffers = {};
  const activeSources = new Set();

  let prefetched = false;
  let decoded = false;
  let hasEverUnlocked = false;

  // Continuous loop nodes
  let windSource = null;
  let windGain = null;
  let clockLoopSource = null;
  let clockLoopGain = null;
  let clockIsLoopFile = false;
  let activeRoarSource = null;

  let inDeadSilence = false;
  let clockStopped = false;
  let nextTickTime = 0;
  let tickAccent = false;
  let nextDoorCreakTimer = 11;
  let lastHissMs = -9999;

  function syncUnlockBadge() {
    if (!audioUnlockBtn) return;
    const needsResume = hasEverUnlocked && ctx && ctx.state !== 'running';
    audioUnlockBtn.classList.toggle('hidden', !needsResume);
  }

  // iOS-only reusable silent <audio playsinline loop> to claim Media Playback channel
  function claimIOSMediaChannel() {
    if (!isIOS) return;
    if (!iosAudioEl) {
      iosAudioEl = document.createElement('audio');
      iosAudioEl.setAttribute('playsinline', '');
      iosAudioEl.setAttribute('webkit-playsinline', '');
      iosAudioEl.loop = true;
      iosAudioEl.volume = 0.01;
      iosAudioEl.src = SILENT_WAV_DATA_URI;
    }
    try {
      const p = iosAudioEl.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }

  function playSilentUnlockPulse() {
    if (!ctx) return;
    try {
      const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const src = ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(ctx.destination);
      src.start(0);
    } catch (_) {}
  }

  function resumeIfNeeded() {
    if (!ctx) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      try {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') {
          p.then(syncUnlockBadge).catch(() => syncUnlockBadge());
        }
      } catch (_) {}
    }
    syncUnlockBadge();
  }

  function bindRecoveryListenersOnce() {
    if (recoveryListenersBound) return;
    recoveryListenersBound = true;

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) resumeIfNeeded();
    });

    window.addEventListener('pageshow', () => {
      resumeIfNeeded();
    });

    // Lightweight fallback on pointerup/click so strict Android WebViews recover seamlessly
    const onGestureRecover = () => {
      if (ctx && ctx.state !== 'running') {
        claimIOSMediaChannel();
        resumeIfNeeded();
        playSilentUnlockPulse();
      }
    };
    window.addEventListener('pointerup', onGestureRecover, { passive: true });
    window.addEventListener('click', onGestureRecover, { passive: true });

    if (audioUnlockBtn) {
      audioUnlockBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        unlock();
      });
      audioUnlockBtn.addEventListener(
        'touchend',
        (e) => {
          e.stopPropagation();
          unlock();
        },
        { passive: true }
      );
    }
  }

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

  // Idempotent synchronous unlock — MUST be called directly inside user gesture before any await!
  function unlock() {
    hasEverUnlocked = true;

    // 1. iOS Safari AudioSession API (plays even when hardware Ring/Silent switch is ON)
    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      try {
        navigator.audioSession.type = 'playback';
      } catch (_) {}
    }

    // 2. Single shared AudioContext created once with interactive latency hint
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        ctx = new AudioCtx({ latencyHint: 'interactive' });
      } catch (_) {
        ctx = new AudioCtx();
      }

      // Clean DynamicsCompressorNode tuned so quiet horror ambience stays audible on phone speakers without clipping
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 20;
      compressor.ratio.value = 4.5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;

      masterGain = ctx.createGain();
      masterGain.gain.value = 1.05; // gentle makeup gain after compression

      ambienceGain = ctx.createGain();
      ambienceGain.gain.value = 1.0;

      sfxGain = ctx.createGain();
      sfxGain.gain.value = 1.0;

      ambienceGain.connect(compressor);
      sfxGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      ctx.onstatechange = () => {
        syncUnlockBadge();
      };
    }

    bindRecoveryListenersOnce();

    // 3. iOS-only silent WAV fallback (never runs on Android)
    claimIOSMediaChannel();

    // 4. Synchronous resume + 1-sample silent hardware unlock pulse
    resumeIfNeeded();
    playSilentUnlockPulse();

    // 5. Kick off async decode after synchronous hardware unlock
    if (!decoded) {
      decoded = true;
      decodeAllBuffers();
    }

    syncUnlockBadge();
  }

  async function decodeAllBuffers() {
    if (!prefetched) await prefetchAll();
    if (!ctx) return;

    const decodeErrors = [];
    await Promise.all(
      Object.entries(SFX_FILES).map(async ([key, url]) => {
        const raw = rawArrayBuffers[key];
        if (!raw) {
          decodeErrors.push(`${key} (not fetched)`);
          return;
        }
        try {
          let buf = await safeDecodeAudioData(ctx, raw.slice(0));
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
        } catch (_) {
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
    if (!ctx || windSource || !buffers.wind_loop || inDeadSilence) return;
    windGain = ctx.createGain();
    windGain.gain.value = 0.16;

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
    clockLoopGain.gain.value = 0.34;

    clockLoopSource = ctx.createBufferSource();
    clockLoopSource.buffer = buffers.clock_tick;
    clockLoopSource.loop = true;
    clockLoopSource.playbackRate.value = 1.0;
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

  // Guard StereoPannerNode creation with a harmless GainNode fallback for older WebKit builds
  function createSafePanner(pan) {
    if (Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      try {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, pan));
        return panner;
      } catch (_) {}
    }
    return ctx.createGain();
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

    const panner = createSafePanner(pan);
    src.connect(gain);
    gain.connect(panner);
    panner.connect(bus === 'ambience' ? ambienceGain : sfxGain);

    if (track) {
      activeSources.add(src);
      src.onended = () => {
        activeSources.delete(src);
        try {
          src.disconnect();
          gain.disconnect();
          panner.disconnect();
        } catch (_) {}
      };
    }

    src.start(when);
    return src;
  }

  function playPowerOut() {
    playCue('power_out', { volume: 0.94, bus: 'sfx' });
  }

  function playSnowShot() {
    playCue('snow_shot', { volume: 0.84, rate: 0.96 + Math.random() * 0.08, bus: 'sfx' });
  }

  function playGunPump() {
    playCue('gun_pump', { volume: 0.88, bus: 'sfx' });
  }

  function playHitThwack(pan = 0) {
    playCue('hit_thwack', { volume: 0.98, pan: pan * 0.45, rate: 0.96 + Math.random() * 0.08, bus: 'sfx' });
  }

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
    // Gently lifted so spatial telegraphs stay clearly audible on small mobile speakers
    playCue('floor_creak', { volume: 0.98, pan, rate: 0.95 + Math.random() * 0.1, bus: 'ambience' });
  }

  function playDoorCreak() {
    playCue('door_creak', { volume: 0.52, pan: 0.82, rate: 0.93 + Math.random() * 0.12, bus: 'ambience' });
  }

  function playPaperRip(pan = 0) {
    playCue('paper_rip', { volume: 0.92, pan, bus: 'sfx' });
  }

  // Subtle reactive surface impact foley (uses lightweight filtered bursts + existing foley cues)
  function playSurfaceImpact(surfaceType, pan = 0) {
    if (!ctx || inDeadSilence) return;
    const now = ctx.currentTime;

    if (surfaceType === 'gift') {
      // Soft muffled cardboard/paper thud
      playCue('paper_rip', { volume: 0.22, pan, rate: 0.62 + Math.random() * 0.1, bus: 'sfx' });
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      const p = createSafePanner(pan);
      osc.connect(g).connect(p).connect(sfxGain);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (surfaceType === 'tree') {
      // Subtle pine rustle + delicate glass ornament clink
      playCue('paper_rip', { volume: 0.18, pan, rate: 1.35 + Math.random() * 0.2, bus: 'sfx' });
      [2620, 3540].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq + Math.random() * 120;
        const g = ctx.createGain();
        const t = now + idx * 0.025;
        g.gain.setValueAtTime(0.06, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
        const p = createSafePanner(pan);
        osc.connect(g).connect(p).connect(sfxGain);
        osc.start(t);
        osc.stop(t + 0.24);
      });
    } else if (surfaceType === 'window') {
      // Crisp cold glass tap
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1680, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.055);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      const p = createSafePanner(pan);
      osc.connect(g).connect(p).connect(sfxGain);
      osc.start(now);
      osc.stop(now + 0.07);
    } else {
      // Soft packed-snow thud on wall/floor
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.15, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      const p = createSafePanner(pan);
      osc.connect(g).connect(p).connect(sfxGain);
      osc.start(now);
      osc.stop(now + 0.075);
    }
  }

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
      // Gently lifted for mobile speaker clarity
      const targetWind = phaseInfo.isAct1
        ? 0.16
        : phaseInfo.isPhase3
          ? 0.58
          : phaseInfo.isPhase2
            ? 0.46
            : 0.36;
      windGain.gain.setTargetAtTime(targetWind, now, 0.25);
    }

    if (phaseInfo.isAct2 && gameTime >= 6.0 && !clockStopped && buffers.clock_tick) {
      if (clockIsLoopFile) {
        ensureClockLoopPlaying();
        if (clockLoopGain) {
          const targetGain = phaseInfo.isPhase3 ? 0.54 : phaseInfo.isPhase2 ? 0.42 : 0.34;
          clockLoopGain.gain.setTargetAtTime(targetGain, now, 0.4);
        }
      } else {
        const interval = phaseInfo.isPhase3 ? 0.58 : phaseInfo.isPhase2 ? 0.78 : 1.0;
        if (nextTickTime < now) nextTickTime = now + 0.04;

        while (nextTickTime < now + 0.12) {
          tickAccent = !tickAccent;
          let vol = 0.34;
          if (phaseInfo.isPhase3) {
            vol = tickAccent ? 0.54 : 0.44;
          } else if (phaseInfo.isPhase2) {
            vol = tickAccent ? 0.42 : 0.30;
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
    syncUnlockBadge();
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
    playSurfaceImpact,
    playDoorSmashAndKillClock,
    playAxeThudAndSilence,
    playBoneCrack,
    playZombieRoar,
    cutRoarAndAllSound
  };
}
