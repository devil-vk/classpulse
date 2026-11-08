// Resolve the saved (or system) theme before first paint so there is no flash of the wrong mode.
// Kept as an external file (served from 'self') so the Content-Security-Policy needs no
// 'unsafe-inline' for scripts.
(function () {
  try {
    var t = localStorage.getItem('classpulse-theme');
    if (t !== 'light' && t !== 'dark') {
      t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', t);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
