(function () {
  'use strict';
  var start = null, ready = false, changed = false, indicator;
  var threshold = 85;
  function editable(node) {
    return node && node.closest && node.closest('input, textarea, select, [contenteditable="true"]');
  }
  function blocked(node) {
    if (editable(node) || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"], .sheet.show, .modal.show, .modal.open, .drawer.open')) return true;
    for (var el = node; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      var style = window.getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) return true;
    }
    return false;
  }
  function show(message) {
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.setAttribute('role', 'status');
      indicator.style.cssText = 'position:fixed;z-index:2147483647;top:calc(env(safe-area-inset-top, 0px) + 10px);left:50%;transform:translateX(-50%);padding:10px 16px;border-radius:999px;background:#fff;color:#0f766e;box-shadow:0 4px 22px #0f172a33;font:600 13px system-ui,sans-serif;pointer-events:none;white-space:nowrap';
      document.body.appendChild(indicator);
    }
    indicator.textContent = message;
    indicator.hidden = false;
  }
  function reset() { start = null; ready = false; if (indicator) indicator.hidden = true; }
  document.addEventListener('input', function (event) { if (editable(event.target)) changed = true; }, true);
  document.addEventListener('change', function (event) { if (editable(event.target)) changed = true; }, true);
  document.addEventListener('touchstart', function (event) {
    reset();
    if (event.touches.length !== 1 || window.scrollY > 0 || blocked(event.target)) return;
    start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }, { passive: true });
  document.addEventListener('touchmove', function (event) {
    if (!start || event.touches.length !== 1 || window.scrollY > 0) { reset(); return; }
    var dx = event.touches[0].clientX - start.x, dy = event.touches[0].clientY - start.y;
    if (dy <= 0 || Math.abs(dx) > dy) { reset(); return; }
    if (dy < 15) return;
    if (event.cancelable) event.preventDefault();
    ready = dy >= threshold;
    show(ready ? 'Release to refresh' : 'Pull down to refresh');
  }, { passive: false });
  document.addEventListener('touchend', function () {
    if (!start || !ready) { reset(); return; }
    reset();
    if (changed && !window.confirm('Refresh this page? Unsaved changes may be lost.')) return;
    show('Refreshing…');
    window.location.reload();
  }, { passive: true });
  document.addEventListener('touchcancel', reset, { passive: true });
  document.documentElement.style.overscrollBehaviorY = 'contain';
}());
