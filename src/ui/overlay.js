export function createOverlay(onEnter, onReplay) {
  const startScreen = document.getElementById('start-screen');
  const enterBtn = document.getElementById('enter-btn');
  const loadProgressWrap = document.getElementById('load-progress-wrap');
  const loadProgressLabel = document.getElementById('load-progress-label');
  const loadProgressBar = document.getElementById('load-progress-bar');
  const endScreen = document.getElementById('end-screen');
  const endTitle = document.getElementById('end-title');
  const endSubtitle = document.getElementById('end-subtitle');
  const replayBtn = document.getElementById('replay-btn');
  const reticle = document.getElementById('reticle');
  const hitmarker = document.getElementById('hitmarker');
  const blackoutCut = document.getElementById('blackout-cut');
  const debugHud = document.getElementById('debug-hud');
  const stageBSpinner = document.getElementById('stageb-spinner');
  const giftsHud = document.getElementById('gifts-hud');
  const giftsCountEl = document.getElementById('gifts-count');
  const globeWarningEl = document.getElementById('globe-warning');

  let hitmarkerTimer = null;
  let reticleFireTimer = null;
  let lastEnterMs = 0;
  let lastReplayMs = 0;

  const handleEnter = (e) => {
    if (enterBtn.disabled) return;
    const now = performance.now();
    if (now - lastEnterMs < 400) return;
    lastEnterMs = now;
    const isTouch = e && e.type === 'touchend';
    if (isTouch) e.preventDefault();
    if (onEnter) onEnter({ isTouch });
  };

  const handleReplay = (e) => {
    const now = performance.now();
    if (now - lastReplayMs < 400) return;
    lastReplayMs = now;
    const isTouch = e && e.type === 'touchend';
    if (isTouch) e.preventDefault();
    if (onReplay) onReplay({ isTouch });
  };

  enterBtn.addEventListener('touchend', handleEnter, { passive: false });
  enterBtn.addEventListener('click', handleEnter);
  replayBtn.addEventListener('touchend', handleReplay, { passive: false });
  replayBtn.addEventListener('click', handleReplay);

  function setLoadProgress(percent, text) {
    const p = Math.max(0, Math.min(100, Math.round(percent)));
    if (loadProgressBar) loadProgressBar.style.width = `${p}%`;
    if (loadProgressLabel) loadProgressLabel.textContent = text || `Loading assets... ${p}%`;
  }

  function setEnterReady() {
    setLoadProgress(100, 'Ready');
    if (loadProgressWrap) loadProgressWrap.classList.add('hidden');
    enterBtn.disabled = false;
    enterBtn.textContent = 'ENTER';
  }

  function hideStart() {
    startScreen.classList.add('hidden');
  }

  function setReticleVisible(visible) {
    reticle.classList.toggle('hidden', !visible);
  }

  function setReticleOnTarget(onTarget) {
    reticle.classList.toggle('on-target', onTarget);
  }

  function pulseReticleFire() {
    reticle.classList.add('firing');
    if (reticleFireTimer) clearTimeout(reticleFireTimer);
    reticleFireTimer = setTimeout(() => reticle.classList.remove('firing'), 100);
  }

  function showHitmarker(isCrit = false) {
    if (!hitmarker) return;
    hitmarker.classList.remove('active', 'crit');
    if (isCrit) hitmarker.classList.add('crit');
    void hitmarker.offsetWidth;
    hitmarker.classList.add('active');
    if (hitmarkerTimer) clearTimeout(hitmarkerTimer);
    hitmarkerTimer = setTimeout(() => hitmarker.classList.remove('active', 'crit'), isCrit ? 220 : 185);
  }

  function setThreatHud(visible, remainingGifts = 6, totalGifts = 6, globeThreat = 0) {
    if (!giftsHud) return;
    giftsHud.classList.toggle('hidden', !visible);
    if (!visible) return;
    if (giftsCountEl) {
      giftsCountEl.textContent = remainingGifts > 0
        ? `GIFTS ${remainingGifts}/${totalGifts}`
        : 'GIFTS 0/6 — GUARD THE GLOBE';
    }
    if (globeWarningEl) {
      globeWarningEl.classList.toggle('hidden', globeThreat <= 0.01);
    }
  }

  function setReticleReloading(isReloading) {
    reticle.classList.toggle('reloading', isReloading);
  }

  function setHardBlackout(active) {
    blackoutCut.classList.toggle('hidden', !active);
    if (active) {
      void blackoutCut.offsetWidth;
      blackoutCut.classList.add('active');
    } else {
      blackoutCut.classList.remove('active');
    }
  }

  function setDebugHud(visible, text = '') {
    if (!debugHud) return;
    debugHud.classList.toggle('hidden', !visible);
    if (visible) debugHud.textContent = text;
  }

  function setStageBSpinner(visible) {
    if (!stageBSpinner) return;
    stageBSpinner.classList.toggle('hidden', !visible);
  }

  function clearTimers() {
    if (hitmarkerTimer) { clearTimeout(hitmarkerTimer); hitmarkerTimer = null; }
    if (reticleFireTimer) { clearTimeout(reticleFireTimer); reticleFireTimer = null; }
    if (hitmarker) hitmarker.classList.remove('active');
    reticle.classList.remove('firing', 'on-target', 'reloading');
  }

  function showFailedEnding() {
    document.body.classList.remove('hide-cursor');
    clearTimers();
    setReticleVisible(false);
    endTitle.textContent = 'GLOBE STOLEN — FAILED';
    endTitle.className = 'title failed';
    endSubtitle.textContent = 'The Chimney Thief took what you swore to guard.';
    endScreen.classList.add('solid-bg', 'fade-in-start');
    endScreen.classList.remove('hidden');
    requestAnimationFrame(() => endScreen.classList.remove('fade-in-start'));
  }

  function showTrueEnding() {
    document.body.classList.remove('hide-cursor');
    clearTimers();
    setReticleVisible(false);
    endTitle.textContent = 'SURVIVED 90s — TRUE ENDING';
    endTitle.className = 'title survived';
    endSubtitle.textContent = "Santa wasn't here to save you.";
    endScreen.classList.add('solid-bg', 'fade-in-start');
    endScreen.classList.remove('hidden');
    requestAnimationFrame(() => endScreen.classList.remove('fade-in-start'));
  }

  function hideEnding() {
    clearTimers();
    setHardBlackout(false);
    endScreen.classList.add('hidden');
    endScreen.classList.remove('fade-in-start');
  }

  return {
    setLoadProgress,
    setEnterReady,
    hideStart,
    setReticleVisible,
    setReticleOnTarget,
    pulseReticleFire,
    showHitmarker,
    setReticleReloading,
    setHardBlackout,
    setDebugHud,
    setStageBSpinner,
    setThreatHud,
    showFailedEnding,
    showTrueEnding,
    hideEnding
  };
}
