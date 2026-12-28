export function createOverlay(onEnter, onReplay) {
  const startScreen = document.getElementById('start-screen');
  const enterBtn = document.getElementById('enter-btn');
  const endScreen = document.getElementById('end-screen');
  const endTitle = document.getElementById('end-title');
  const endSubtitle = document.getElementById('end-subtitle');
  const replayBtn = document.getElementById('replay-btn');
  const reticle = document.getElementById('reticle');
  const hitmarker = document.getElementById('hitmarker');

  let hitmarkerTimer = null;

  enterBtn.addEventListener('click', () => {
    if (enterBtn.disabled) return;
    if (onEnter) onEnter();
  });

  replayBtn.addEventListener('click', () => {
    if (onReplay) onReplay();
  });

  function setEnterReady() {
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
    setTimeout(() => reticle.classList.remove('firing'), 100);
  }

  function showHitmarker() {
    if (!hitmarker) return;
    hitmarker.classList.remove('active');
    void hitmarker.offsetWidth;
    hitmarker.classList.add('active');
    if (hitmarkerTimer) clearTimeout(hitmarkerTimer);
    hitmarkerTimer = setTimeout(() => {
      hitmarker.classList.remove('active');
    }, 185);
  }

  function setReticleReloading(isReloading) {
    reticle.classList.toggle('reloading', isReloading);
  }

  function showFailedEnding() {
    document.body.classList.remove('hide-cursor');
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
    setReticleVisible(false);
    endTitle.textContent = 'SURVIVED 90s — TRUE ENDING';
    endTitle.className = 'title survived';
    endSubtitle.textContent = "Santa wasn't here to save you.";
    endScreen.classList.add('solid-bg', 'fade-in-start');
    endScreen.classList.remove('hidden');
    requestAnimationFrame(() => endScreen.classList.remove('fade-in-start'));
  }

  function hideEnding() {
    endScreen.classList.add('hidden');
    endScreen.classList.remove('fade-in-start');
  }

  return {
    setEnterReady,
    hideStart,
    setReticleVisible,
    setReticleOnTarget,
    pulseReticleFire,
    showHitmarker,
    setReticleReloading,
    showFailedEnding,
    showTrueEnding,
    hideEnding
  };
}
