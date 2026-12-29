// Overlay, Branding, Mobile Fullscreen / Orientation / Pause / Hint Manager
// Keeps desktop UI completely clean while providing realistic Android fullscreen,
// iPhone Safari Add-to-Home-Screen guidance, portrait nudge, and safe Resume UX on mobile.

export function createOverlay(onEnter, onReplay, onResume) {
  const startScreen = document.getElementById('start-screen');
  const enterBtn = document.getElementById('enter-btn');
  const enterWindowBtn = document.getElementById('enter-window-btn');
  const loadProgressWrap = document.getElementById('load-progress-wrap');
  const loadProgressLabel = document.getElementById('load-progress-label');
  const loadProgressBar = document.getElementById('load-progress-bar');
  const loadWifiHint = document.getElementById('load-wifi-hint');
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
  const fullscreenBtn = document.getElementById('fullscreen-btn');
  const audioUnlockBtn = document.getElementById('audio-unlock-btn');
  const rotateNudge = document.getElementById('rotate-nudge');
  const rotateDismissBtn = document.getElementById('rotate-dismiss-btn');
  const pauseOverlay = document.getElementById('pause-overlay');
  const resumeBtn = document.getElementById('resume-btn');
  const mobileHintsEl = document.getElementById('mobile-hints');
  const iosFsHint = document.getElementById('ios-fs-hint');
  const webviewHint = document.getElementById('webview-hint');
  const titleLogo = document.getElementById('title-logo');
  const endLogo = document.getElementById('end-logo');

  // Ensure subpath-safe logo URL using import.meta.env.BASE_URL
  const baseUrl = import.meta.env.BASE_URL || './';
  const logoSrc = `${baseUrl}logo.png`;
  if (titleLogo) titleLogo.src = logoSrc;
  if (endLogo) endLogo.src = logoSrc;

  // =========================================================================
  // ACCURATE MOBILE & FULLSCREEN CAPABILITY DETECTION
  // =========================================================================
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform || '' : '';
  const isCoarseMobile =
    typeof window !== 'undefined' &&
    ((window.matchMedia && window.matchMedia('(pointer: coarse) and (hover: none)').matches) ||
      (navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) <= 820));

  const isIOS =
    /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIPhone = /iPhone|iPod/.test(ua);
  const isIOSSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua);
  const isInAppWebView = /Telegram|Instagram|FBAN|FBAV|Line|MicroMessenger|Discord/i.test(ua);

  const canFullscreen =
    typeof document !== 'undefined' &&
    !isIPhone && // iPhone Safari does not reliably support Element.requestFullscreen on arbitrary containers
    Boolean(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);

  const isStandalone = () =>
    Boolean(
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true
    );

  const isCurrentlyFullscreen = () =>
    Boolean(document.fullscreenElement || document.webkitFullscreenElement || isStandalone());

  const showAndroidFsOption = isCoarseMobile && canFullscreen && !isStandalone();

  function requestFullscreenAndLandscape() {
    if (!canFullscreen || isCurrentlyFullscreen()) return;
    try {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) {
        const p = req.call(el);
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (screen.orientation && typeof screen.orientation.lock === 'function') {
              screen.orientation.lock('landscape').catch(() => {});
            }
          }).catch(() => {});
        }
      }
    } catch (_) {}
  }

  // Configure mobile-only non-blocking title hints (desktop stays completely untouched!)
  if (isCoarseMobile && mobileHintsEl) {
    mobileHintsEl.classList.remove('hidden');
    if (isIOSSafari && !isStandalone() && iosFsHint) {
      iosFsHint.classList.remove('hidden');
    }
    if (isInAppWebView && webviewHint) {
      webviewHint.classList.remove('hidden');
    }
    mobileHintsEl.querySelectorAll('.hint-close').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = btn.getAttribute('data-dismiss');
        const targetEl = targetId ? document.getElementById(targetId) : null;
        if (targetEl) targetEl.classList.add('hidden');
      });
    });
  }

  // Show "Best on Wi-Fi • ~10 MB" only if cold-loading takes > 2s on mobile
  let readyReached = false;
  let wifiHintTimer = null;
  if (isCoarseMobile && loadWifiHint) {
    wifiHintTimer = setTimeout(() => {
      if (!readyReached) loadWifiHint.classList.remove('hidden');
    }, 2000);
  }

  // Non-blocking Portrait Orientation Nudge (mobile only, dismissible via Play anyway)
  let rotateDismissed = false;
  function syncOrientationNudge() {
    if (!rotateNudge) return;
    const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const show = isCoarseMobile && !rotateDismissed && vh > vw;
    rotateNudge.classList.toggle('hidden', !show);
  }
  if (rotateDismissBtn) {
    rotateDismissBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      rotateDismissed = true;
      if (rotateNudge) rotateNudge.classList.add('hidden');
    });
  }
  syncOrientationNudge();

  // In-game fullscreen recovery toggle button (Android/fullscreen-capable mobile only)
  let gameplayActiveForFs = false;
  function syncFullscreenButton() {
    if (!fullscreenBtn) return;
    const show = isCoarseMobile && canFullscreen && gameplayActiveForFs && !isCurrentlyFullscreen();
    fullscreenBtn.classList.toggle('hidden', !show);
    const audioBadgeVisible = audioUnlockBtn && !audioUnlockBtn.classList.contains('hidden');
    fullscreenBtn.classList.toggle('shifted', Boolean(audioBadgeVisible));
  }

  if (fullscreenBtn) {
    fullscreenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      requestFullscreenAndLandscape();
    });
  }

  document.addEventListener('fullscreenchange', syncFullscreenButton);
  document.addEventListener('webkitfullscreenchange', syncFullscreenButton);

  // =========================================================================
  // BUTTON HANDLERS (Crisp single-tap responsiveness, debounced against double-fire)
  // =========================================================================
  let hitmarkerTimer = null;
  let reticleFireTimer = null;
  let lastEnterMs = 0;
  let lastReplayMs = 0;
  let lastResumeMs = 0;

  const fireEnter = (e, wantFullscreen) => {
    if (enterBtn.disabled) return;
    const now = performance.now();
    if (now - lastEnterMs < 400) return;
    lastEnterMs = now;
    const isTouch = e && (e.type === 'touchend' || e.pointerType === 'touch');
    if (e && e.type === 'touchend' && e.cancelable) e.preventDefault();
    if (wantFullscreen) requestFullscreenAndLandscape();
    if (onEnter) onEnter({ isTouch });
  };

  const handlePrimaryEnter = (e) => fireEnter(e, showAndroidFsOption);
  const handleWindowEnter = (e) => fireEnter(e, false);

  const handleReplay = (e) => {
    const now = performance.now();
    if (now - lastReplayMs < 400) return;
    lastReplayMs = now;
    const isTouch = e && e.type === 'touchend';
    if (isTouch && e.cancelable) e.preventDefault();
    if (onReplay) onReplay({ isTouch });
  };

  const handleResume = (e) => {
    const now = performance.now();
    if (now - lastResumeMs < 350) return;
    lastResumeMs = now;
    if (e && e.type === 'touchend' && e.cancelable) e.preventDefault();
    if (onResume) onResume();
  };

  enterBtn.addEventListener('touchend', handlePrimaryEnter, { passive: false });
  enterBtn.addEventListener('click', handlePrimaryEnter);

  if (enterWindowBtn) {
    enterWindowBtn.addEventListener('touchend', handleWindowEnter, { passive: false });
    enterWindowBtn.addEventListener('click', handleWindowEnter);
  }

  replayBtn.addEventListener('touchend', handleReplay, { passive: false });
  replayBtn.addEventListener('click', handleReplay);

  if (resumeBtn) {
    resumeBtn.addEventListener('touchend', handleResume, { passive: false });
    resumeBtn.addEventListener('click', handleResume);
  }

  function setLoadProgress(percent, text) {
    const p = Math.max(0, Math.min(100, Math.round(percent)));
    if (loadProgressBar) loadProgressBar.style.width = `${p}%`;
    if (loadProgressLabel) loadProgressLabel.textContent = text || `Loading assets... ${p}%`;
  }

  function setEnterReady() {
    readyReached = true;
    if (wifiHintTimer) {
      clearTimeout(wifiHintTimer);
      wifiHintTimer = null;
    }
    setLoadProgress(100, 'Ready');
    if (loadProgressWrap) loadProgressWrap.classList.add('hidden');
    enterBtn.disabled = false;

    if (showAndroidFsOption) {
      enterBtn.textContent = 'ENTER FULLSCREEN';
      if (enterWindowBtn) {
        enterWindowBtn.disabled = false;
        enterWindowBtn.classList.remove('hidden');
      }
    } else {
      enterBtn.textContent = 'ENTER';
    }
  }

  function hideStart() {
    startScreen.classList.add('hidden');
  }

  function setGameplayFullscreenPrompt(active) {
    gameplayActiveForFs = active;
    syncFullscreenButton();
  }

  function showPauseOverlay() {
    if (pauseOverlay) pauseOverlay.classList.remove('hidden');
  }

  function hidePauseOverlay() {
    if (pauseOverlay) pauseOverlay.classList.add('hidden');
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

  function clearTimers() {
    if (hitmarkerTimer) { clearTimeout(hitmarkerTimer); hitmarkerTimer = null; }
    if (reticleFireTimer) { clearTimeout(reticleFireTimer); reticleFireTimer = null; }
    if (hitmarker) hitmarker.classList.remove('active', 'crit');
    reticle.classList.remove('firing', 'on-target', 'reloading');
  }

  function showFailedEnding() {
    document.body.classList.remove('hide-cursor');
    gameplayActiveForFs = false;
    syncFullscreenButton();
    hidePauseOverlay();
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
    gameplayActiveForFs = false;
    syncFullscreenButton();
    hidePauseOverlay();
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
    hidePauseOverlay();
    endScreen.classList.add('hidden');
    endScreen.classList.remove('fade-in-start');
  }

  return {
    setLoadProgress,
    setEnterReady,
    hideStart,
    setGameplayFullscreenPrompt,
    syncOrientationNudge,
    syncFullscreenButton,
    showPauseOverlay,
    hidePauseOverlay,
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
    hideEnding,
    capabilities: { isCoarseMobile, canFullscreen, isIOSSafari, isInAppWebView }
  };
}
