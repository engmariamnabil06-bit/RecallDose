/* The theme is set before the first paint, so a dark-palette visit never
   flashes a light page on the way in. Kept as a file rather than an inline
   script because the production CSP allows scripts only from this origin
   (script-src 'self'), and an inline copy was blocked there. */
try {
  var savedTheme = localStorage.getItem("rd-theme");
  var theme = savedTheme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
} catch (error) {
  document.documentElement.dataset.theme = "dark";
}
