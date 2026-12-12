function setValue(el, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
const mail = document.querySelector('[name="email"]');
const pass = document.querySelector('[name="password"]');
if (!mail || !pass) return "no login form";
setValue(mail, "recall.1797098549@recalldose-test.com");
setValue(pass, "TestPass12345");
await new Promise((r) => setTimeout(r, 300));
const btn = [...document.querySelectorAll("button")].find((b) => /log in|sign in/i.test(b.textContent || ""));
if (!btn) return "no submit";
btn.click();
await new Promise((r) => setTimeout(r, 6000));
return JSON.stringify({ href: location.pathname });
