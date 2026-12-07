// Match the public StorePro theme before the page paints.
(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    let preference;
    try { preference = localStorage.getItem('storepro_public_theme'); } catch {}
    document.documentElement.dataset.appearance = preference === 'light' || preference === 'dark' ? preference : system.matches ? 'dark' : 'light';
  }
  apply();
  system.addEventListener('change', apply);
})();
