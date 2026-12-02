/* Optional presentation only. No content is hidden to prepare an entrance. */
(() => {
  const root = document.documentElement;
  const config = window.storeproHomepage?.motion ?? {};
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value, fallback, min, max) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(max, Math.max(min, value)) : fallback;
  const duration = clamp(config.entranceDuration, 560, 150, 900);
  const stagger = clamp(config.stagger, 60, 0, 100);
  const distance = clamp(config.distance, 16, 0, 24);
  const chartDuration = clamp(config.chartDuration, 700, 150, 900);
  const easing = 'cubic-bezier(.22, 1, .36, 1)';
  const active = new Set();
  const seen = new WeakSet();
  const targets = new Map();
  let observer;

  root.style.setProperty('--motion-interaction', `${clamp(config.interactionDuration, 180, 80, 300)}ms`);
  root.style.setProperty('--motion-theme', `${clamp(config.themeDuration, 200, 80, 350)}ms`);

  function group(selector, grouped = false) {
    document.querySelectorAll(selector).forEach((element, index) => {
      if (!element.closest('[hidden]')) {
        targets.set(element, grouped ? Math.min(index, 3) * stagger : 0);
      }
    });
  }
  group('.hero-copy > *', true);
  group('.product-frame');
  group('.section-heading');
  group('.feature-grid > *', true);
  group('.how > div:first-child');
  group('.steps > div', true);
  group('.other > div:first-child');
  group('.business-list > a', true);
  group('.final-cta');

  function canAnimate() {
    return config.enabled !== false && !preference.matches && !document.hidden;
  }

  function animate(element, keyframes, options) {
    if (!canAnimate() || typeof element.animate !== 'function') return;
    try {
      const animation = element.animate(keyframes, { easing, fill: 'backwards', ...options });
      const entry = { element, animation };
      active.add(entry);
      animation.onfinish = animation.oncancel = () => active.delete(entry);
    } catch { /* Unsupported animation leaves the element in its visible base state. */ }
  }

  function reveal(element) {
    // A focused control always gets the stable, readable state.
    if (element.contains(document.activeElement)) return;
    animate(element, [
      { opacity: .4, transform: `translateY(${distance}px)` },
      { opacity: 1, transform: 'translateY(0)' }
    ], { duration, delay: targets.get(element) });
    if (element.matches('.product-frame')) {
      element.querySelectorAll('.bars i').forEach((bar, index) => {
        animate(bar, [
          { transform: 'scaleY(.2)', opacity: .6 },
          { transform: 'scaleY(1)', opacity: 1 }
        ], { duration: chartDuration, delay: 120 + index * Math.min(stagger, 35) });
      });
    }
  }

  function cancelActive(within) {
    for (const entry of [...active]) {
      if (!within || entry.element.contains(within)) {
        entry.animation.cancel();
        active.delete(entry);
      }
    }
  }

  function updatePreference() {
    observer?.disconnect();
    cancelActive();
    const enabled = config.enabled !== false && !preference.matches;
    root.dataset.motion = enabled ? 'full' : 'off';
    if (!enabled || typeof window.IntersectionObserver !== 'function') return;
    try {
      observer = new IntersectionObserver(entries => {
        entries.forEach(({ isIntersecting, target }) => {
          if (!isIntersecting) return;
          observer.unobserve(target);
          if (seen.has(target)) return;
          seen.add(target);
          reveal(target);
        });
      }, { threshold: .08 });
      for (const element of targets.keys()) {
        if (!seen.has(element)) observer.observe(element);
      }
    } catch { observer?.disconnect(); }
  }

  preference.addEventListener('change', updatePreference);
  document.addEventListener('focusin', event => cancelActive(event.target));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelActive();
  });
  window.addEventListener('hashchange', () => cancelActive());
  window.addEventListener('beforeprint', () => cancelActive());
  updatePreference();
})();
