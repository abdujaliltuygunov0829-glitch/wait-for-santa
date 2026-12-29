// Real Foley Web Audio Engine (v2-3d — Preserving Full iOS/Android/WebView Hardening)
// - Synchronous unlock, navigator.audioSession = 'playback', iOS-only silent WAV fallback
// - activeSources Set hard-stopped at 1:30.0 door smash (zero lingering hiss/creak/clock)
// - clock_tick PCM leading-silence trim strictly at playbackRate = 1.0
// - thief_hiss: hit-only, gain 0.22, pitch 0.88-1.12, 4.5s cooldown + subtle lowpass variety

const SFX_BASE = `${import.meta.env.BASE_URL}assets/sfx/`;

export const SFX_FILES = {
  axe_thud: `${SFX_BASE}axe_thud.mp3`,
  bone_crack: `${SFX_BASE}bone_crack.mp3`,
  clock_tick: `${SFX_BASE}clock_tick.mp3`,
  door_creak: `${SFX_BASE}door_creak.mp3`,
  door_smash: `${SFX_BASE}door_smash.mp3`,
  evil_laugh: `${SFX_BASE}evil-laugh.mp3`,
  floor_creak: `${SFX_BASE}floor_creak.mp3`,
  gun_pump: `${SFX_BASE}gun_pump.mp3`,
  hit_thwack: `${SFX_BASE}hit_thwack.mp3`,
  paper_rip: `${SFX_BASE}paper_rip.mp3`,
  power_out: `${SFX_BASE}power_out.mp3`,
  snow_shot: `${SFX_BASE}snow_shot.mp3`,
  thief_hiss: `${SFX_BASE}thief_hiss.mp3`,
  wind_loop: `${SFX_BASE}wind_loop.mp3`,
  zombie_roar: `${SFX_BASE}zombie_roar.mp3`
};

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function isIOSOrIPadOS() {
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  return /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function safeDecodeAudioData(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    try {
      const p = ctx.decodeAudioData(arrayBuffer, resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    } catch (err) {
      reject(err);
    }
  });
}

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
  if (firstIdx === 0) return { trimmed: buffer, offsetSec: 0 };
  const newLen = Math.max(1, buffer.length - firstIdx);
  const trimmed = ctx.createBuffer(buffer.numberOfChannels, newLen, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c).subarray(firstIdx);
    if (typeof trimmed.copyToChannel === 'function') trimmed.copyToChannel(src, c, 0);
    else trimmed.getChannelData(c).set(src);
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

  let windSource = null;
  let windGain = null;
  let clockLoopSource = null;
  let clockLoopGain = null;
  let clockIsLoopFile = false;
  let activeLaughSource = null;
  let laughAnalyser = null;
  let laughTimeBuf = null;
  let activeRoarSource = null;

  let inDeadSilence = false;
  let clockStopped = false;
  let pausedForBackground = false;
  let nextTickTime = 0;
  let tickAccent = false;
  let nextDoorCreakTimer = 11;
  let lastHissMs = -9999;

  function syncUnlockBadge() {
    if (!audioUnlockBtn) return;
    audioUnlockBtn.classList.toggle('hidden', !(hasEverUnlocked && ctx && ctx.state !== 'running'));
  }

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
    if (!ctx || pausedForBackground) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      try {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') p.then(syncUnlockBadge).catch(syncUnlockBadge);
      } catch (_) {}
    }
    syncUnlockBadge();
  }

  function suspendForBackground() {
    pausedForBackground = true;
    if (ctx && ctx.state === 'running') {
      try {
        const p = ctx.suspend();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
  }

  function resumeFromBackground() {
    pausedForBackground = false;
    claimIOSMediaChannel();
    resumeIfNeeded();
    playSilentUnlockPulse();
  }

  function bindRecoveryListenersOnce() {
    if (recoveryListenersBound) return;
    recoveryListenersBound = true;

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) resumeIfNeeded();
    });
    window.addEventListener('pageshow', () => resumeIfNeeded());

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
      audioUnlockBtn.addEventListener('touchend', (e) => {
        e.stopPropagation();
        unlock();
      }, { passive: true });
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
          failed.push(`${key} (${url})`);
        }
      })
    );
    console.info(`[wait-for-santa] Preloaded ${loaded.length} SFX files:`, loaded);
    if (failed.length > 0) console.error(`[wait-for-santa] Missing SFX: ${failed.join(', ')}`);
  }

  function unlock() {
    hasEverUnlocked = true;

    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      try {
        navigator.audioSession.type = 'playback';
      } catch (_) {}
    }

    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        ctx = new AudioCtx({ latencyHint: 'interactive' });
      } catch (_) {
        ctx = new AudioCtx();
      }

      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 20;
      compressor.ratio.value = 4.5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;

      masterGain = ctx.createGain();
      masterGain.gain.value = 1.05;

      ambienceGain = ctx.createGain();
      ambienceGain.gain.value = 1.0;

      sfxGain = ctx.createGain();
      sfxGain.gain.value = 1.0;

      ambienceGain.connect(compressor);
      sfxGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      laughAnalyser = ctx.createAnalyser();
      laughAnalyser.fftSize = 256;
      laughAnalyser.smoothingTimeConstant = 0.5;
      laughTimeBuf = new Uint8Array(laughAnalyser.fftSize);
      laughAnalyser.connect(sfxGain);

      ctx.onstatechange = syncUnlockBadge;
    }

    bindRecoveryListenersOnce();
    claimIOSMediaChannel();
    resumeIfNeeded();
    playSilentUnlockPulse();

    if (!decoded) {
      decoded = true;
      decodeAllBuffers();
    }
    syncUnlockBadge();
  }

  async function decodeAllBuffers() {
    if (!prefetched) await prefetchAll();
    if (!ctx) return;

    await Promise.all(
      Object.entries(SFX_FILES).map(async ([key, url]) => {
        const raw = rawArrayBuffers[key];
        if (!raw) return;
        try {
          let buf = await safeDecodeAudioData(ctx, raw.slice(0));
          if (key === 'clock_tick') {
            const rawDur = buf.duration;
            const { trimmed, offsetSec } = trimLeadingSilence(ctx, buf, 0.02);
            buf = trimmed;
            clockIsLoopFile = buf.duration >= 0.7;
            console.info(
              `[wait-for-santa] clock_tick.mp3: raw=${rawDur.toFixed(3)}s, trim=${offsetSec.toFixed(3)}s, dur=${buf.duration.toFixed(3)}s -> mode=${
                clockIsLoopFile ? 'loop' : 'one-shot'
              } (playbackRate=1.0)`
            );
          }
          buffers[key] = buf;
        } catch (_) {
          console.error(`[wait-for-santa] Failed decoding ${key} (${url})`);
        }
      })
    );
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
      try { windSource.stop(); } catch (_) {}
      try { windSource.disconnect(); } catch (_) {}
      windSource = null;
    }
    if (windGain) {
      try { windGain.disconnect(); } catch (_) {}
      windGain = null;
    }
  }

  function ensureClockLoopPlaying() {
    if (!ctx || !clockIsLoopFile || clockLoopSource || !buffers.clock_tick || clockStopped || inDeadSilence) return;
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
      try { clockLoopSource.stop(); } catch (_) {}
      try { clockLoopSource.disconnect(); } catch (_) {}
      clockLoopSource = null;
    }
    if (clockLoopGain) {
      try { clockLoopGain.disconnect(); } catch (_) {}
      clockLoopGain = null;
    }
  }

  function stopAllActiveSources() {
    for (const src of activeSources) {
      try {
        src.onended = null;
        src.stop();
      } catch (_) {}
      try { src.disconnect(); } catch (_) {}
    }
    activeSources.clear();
  }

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
    const { volume = 0.85, pan = 0, rate = 1.0, bus = 'sfx', when = ctx.currentTime, track = true, lowpassHz = 0 } = opts;
    if (bus === 'ambience' && inDeadSilence) return null;
    const buf = buffers[name];
    if (!buf) return null;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    let chain = src;
    let lp = null;
    if (lowpassHz > 0) {
      lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpassHz;
      chain.connect(lp);
      chain = lp;
    }
    const panner = createSafePanner(pan);
    chain.connect(gain);
    gain.connect(panner);
    panner.connect(bus === 'ambience' ? ambienceGain : sfxGain);

    if (track) {
      activeSources.add(src);
      src.onended = () => {
        activeSources.delete(src);
        try {
          src.disconnect();
          if (lp) lp.disconnect();
          gain.disconnect();
          panner.disconnect();
        } catch (_) {}
      };
    }

    src.start(when);
    return src;
  }

  function playPowerOut() { playCue('power_out', { volume: 0.94, bus: 'sfx' }); }
  function playSnowShot() { playCue('snow_shot', { volume: 0.84, rate: 0.96 + Math.random() * 0.08, bus: 'sfx' }); }
  function playGunPump() { playCue('gun_pump', { volume: 0.88, bus: 'sfx' }); }
  function playHitThwack(pan = 0, isCrit = false) {
    playCue('hit_thwack', {
      volume: isCrit ? 1.0 : 0.92,
      pan: pan * 0.45,
      rate: isCrit ? 1.14 + Math.random() * 0.08 : 0.94 + Math.random() * 0.10,
      bus: 'sfx'
    });
  }

  // Tamed thief_hiss: strictly confirmed hits only, gain 0.18, pitch 0.84-1.15, ~5.5s cooldown + lowpass variety
  function playThiefHiss(pan = 0) {
    const nowMs = performance.now();
    if (nowMs - lastHissMs < 5500) return;
    lastHissMs = nowMs;
    playCue('thief_hiss', {
      volume: 0.18,
      pan,
      rate: 0.84 + Math.random() * 0.31,
      lowpassHz: 1400 + Math.random() * 1500,
      bus: 'sfx'
    });
  }

  function playFloorCreak(pan = 0, volume = 0.92) {
    playCue('floor_creak', { volume, pan, rate: 0.92 + Math.random() * 0.16, bus: 'ambience' });
  }
  function playDoorCreak() { playCue('door_creak', { volume: 0.46, pan: 0.82, rate: 0.93 + Math.random() * 0.12, bus: 'ambience' }); }
  function playPaperRip(pan = 0) { playCue('paper_rip', { volume: 0.92, pan, bus: 'sfx' }); }

  function playSurfaceImpact(surfaceType, pan = 0) {
    if (!ctx || inDeadSilence) return;
    const now = ctx.currentTime;
    if (surfaceType === 'gift') {
      playCue('paper_rip', { volume: 0.22, pan, rate: 0.65, bus: 'sfx' });
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(g).connect(createSafePanner(pan)).connect(sfxGain);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (surfaceType === 'bauble' || surfaceType === 'branch') {
      const freqs = surfaceType === 'bauble' ? [2900, 4120, 5200] : [2200, 3100];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f + Math.random() * 160;
        const g = ctx.createGain();
        const t = now + idx * 0.02;
        g.gain.setValueAtTime(surfaceType === 'bauble' ? 0.11 : 0.05, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
        osc.connect(g).connect(createSafePanner(pan)).connect(sfxGain);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    }
  }

  // 1:30.0 Door Smash: kill clock_tick + ALL active gameplay SFX nodes immediately (zero squeal/hiss overlap!)
  function playDoorSmashAndKillClock() {
    if (!ctx) return;
    const now = ctx.currentTime;
    clockStopped = true;
    stopAllActiveSources();
    stopClockLoop();
    playCue('door_smash', { volume: 1.0, pan: 0.3, bus: 'sfx', when: now, track: false });
  }

  // Axe chop + instant silence slam (0.0001) on ambience bus for the 2.0s relief beat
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

  function playBoneCrack() { playCue('bone_crack', { volume: 0.92, bus: 'sfx', track: false }); }

  function playEvilLaugh() {
    if (!ctx || !buffers.evil_laugh || !laughAnalyser) return;
    stopEvilLaugh();
    const src = ctx.createBufferSource();
    src.buffer = buffers.evil_laugh;
    const g = ctx.createGain();
    g.gain.value = 0.98;
    src.connect(g);
    g.connect(laughAnalyser);
    src.onended = () => {
      if (activeLaughSource === src) activeLaughSource = null;
      try { src.disconnect(); g.disconnect(); } catch (_) {}
    };
    activeLaughSource = src;
    src.start(ctx.currentTime);
  }

  function stopEvilLaugh() {
    if (activeLaughSource) {
      try {
        activeLaughSource.onended = null;
        activeLaughSource.stop();
      } catch (_) {}
      try { activeLaughSource.disconnect(); } catch (_) {}
      activeLaughSource = null;
    }
  }

  // Real-time time-domain RMS energy (0..1) from active evil-laugh.mp3 for physical head/shoulder shudder!
  function getLaughEnergy() {
    if (!activeLaughSource || !laughAnalyser || !laughTimeBuf) return 0;
    laughAnalyser.getByteTimeDomainData(laughTimeBuf);
    let sumSq = 0;
    for (let i = 0; i < laughTimeBuf.length; i++) {
      const v = (laughTimeBuf[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / laughTimeBuf.length);
    return Math.min(1, rms * 3.4);
  }

  function playZombieRoar() {
    stopEvilLaugh();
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
    stopEvilLaugh();
    ambienceGain.gain.cancelScheduledValues(now);
    ambienceGain.gain.setValueAtTime(0.0001, now);
    sfxGain.gain.cancelScheduledValues(now);
    sfxGain.gain.setValueAtTime(0.0001, now);
    if (activeRoarSource) {
      try { activeRoarSource.stop(now); } catch (_) {}
      activeRoarSource = null;
    }
  }

  function update(dt, gameTime, phaseInfo) {
    if (!ctx || inDeadSilence) return;
    const now = ctx.currentTime;

    if (!windSource && buffers.wind_loop) startWindLoop();
    if (windGain) {
      const targetWind = phaseInfo.isAct3Heroic
        ? 0.62
        : phaseInfo.isAct1
          ? 0.16
          : phaseInfo.isPhase3
            ? 0.56
            : phaseInfo.isPhase2
              ? 0.44
              : 0.34;
      windGain.gain.setTargetAtTime(targetWind, now, 0.25);
    }

    if (phaseInfo.isAct2 && gameTime >= 6.0 && !clockStopped && buffers.clock_tick) {
      if (clockIsLoopFile) {
        ensureClockLoopPlaying();
        if (clockLoopGain) {
          const targetGain = phaseInfo.isPhase3 ? 0.52 : phaseInfo.isPhase2 ? 0.40 : 0.32;
          clockLoopGain.gain.setTargetAtTime(targetGain, now, 0.4);
        }
      } else {
        const interval = phaseInfo.isPhase3 ? 0.58 : phaseInfo.isPhase2 ? 0.78 : 1.0;
        if (nextTickTime < now) nextTickTime = now + 0.04;
        while (nextTickTime < now + 0.12) {
          tickAccent = !tickAccent;
          let vol = 0.32;
          if (phaseInfo.isPhase3) vol = tickAccent ? 0.52 : 0.42;
          else if (phaseInfo.isPhase2) vol = tickAccent ? 0.40 : 0.28;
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
    stopEvilLaugh();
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
    suspendForBackground,
    resumeFromBackground,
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
    playEvilLaugh,
    stopEvilLaugh,
    getLaughEnergy,
    playZombieRoar,
    cutRoarAndAllSound
  };
}
