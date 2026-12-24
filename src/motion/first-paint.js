// Runs before first paint: the saved color mode never flashes, and the logo's intro starts from its dot.
// A file, not inline, because of the CSP. Same rules as resolveMode() and resolveMotion(); tests compare them.
(function () {
  var html = document.documentElement;
  var get = function (area, key) { try { return window[area].getItem(key); } catch (e) { return null; } };
  var mode = get('localStorage', 'mode');
  if (!/^(light|dark|neon|terminal)$/.test(mode || '')) {
    mode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  html.setAttribute('data-mode', mode);

  var motion = get('localStorage', 'motion');
  if (!/^(on|off)$/.test(motion || '')) motion = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'on';
  if (motion === 'on' && !get('sessionStorage', 'intro-seen')) html.setAttribute('data-intro', '');
})();
