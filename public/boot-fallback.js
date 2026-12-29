/* If the app never mounts, the boot screen still leaves rather than trapping
   the page behind it. A file rather than an inline script for the same CSP
   reason as boot-theme.js. */
window.__rdBootStart = Date.now();
setTimeout(function () {
  var el = document.getElementById("boot-screen");
  if (el) {
    el.className = "boot-out";
    setTimeout(function () { el.remove(); }, 420);
  }
}, 8000);
