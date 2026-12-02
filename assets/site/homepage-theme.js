/* Apply the preference before the stylesheet paints. */
(() => {
  const config = window.storeproHomepage;
  const preferenceKey = 'storepro_public_theme';
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  let preference = config.defaultTheme;
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (saved === 'light' || saved === 'dark') preference = saved;
  } catch { /* Theme changes work even when storage is unavailable. */ }

  function applyTheme() {
    const theme = preference === 'system' ? (systemTheme.matches ? 'dark' : 'light') : preference;
    document.documentElement.dataset.theme = theme;
    const accent = config.accents?.[theme];
    if (accent) document.documentElement.style.setProperty('--accent', accent);
    else document.documentElement.style.removeProperty('--accent');
    const button = document.querySelector('.theme-toggle');
    if (button) {
      button.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
      button.setAttribute('aria-label', 'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme');
    }
  }
  applyTheme();
  systemTheme.addEventListener('change', () => {
    if (preference === 'system') applyTheme();
  });
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('.theme-toggle');
    button.hidden = false;
    applyTheme();
    button.addEventListener('click', () => {
      preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(preferenceKey, preference); } catch { /* Keep session preference. */ }
      applyTheme();
    });
  });
})();
