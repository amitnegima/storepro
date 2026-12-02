(() => {
  const root = document.documentElement;
  const preferenceKey = 'storepro_admin_theme';
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  let preference;

  try {
    const saved = localStorage.getItem(preferenceKey);
    if (saved === 'light' || saved === 'dark') preference = saved;
  } catch { /* The control still works when storage is unavailable. */ }

  function applyTheme() {
    const theme = preference || (systemTheme.matches ? 'dark' : 'light');
    root.dataset.theme = theme;
    const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    document.querySelectorAll('[data-admin-theme]').forEach(button => {
      button.title = label;
      button.setAttribute('aria-label', label);
    });
  }

  applyTheme();
  systemTheme.addEventListener('change', applyTheme);
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-admin-theme]').forEach(button => {
      button.hidden = false;
      button.addEventListener('click', () => {
        preference = root.dataset.theme === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(preferenceKey, preference); } catch { /* Use the current tab preference. */ }
        applyTheme();
      });
    });
    applyTheme();
  });
})();
