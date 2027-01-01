// T-092: the website draws some numbers in Roman numerals (RN() in platform/js/app.js) and speaks the plain number in
// the same span's aria-label. A check that reads "Day 1 of 21" off a page reads it through __plain(el): the element's
// textContent with each .rn replaced by its label. Nothing in the app is patched, so the app under test is the app.
//   plainText(browser)  makes every context this browser opens carry window.__plain; returns the browser.
function install() {
  window.__plain = el => {
    if (!el) return "";
    if (!el.querySelector) return el.textContent || "";
    if (el.matches(".rn")) return el.getAttribute("aria-label");
    if (!el.querySelector(".rn")) return el.textContent;
    const c = el.cloneNode(true);
    c.querySelectorAll(".rn").forEach(r => { r.textContent = r.getAttribute("aria-label"); });
    return c.textContent;
  };
}
function plainText(browser) {
  const open = browser.newContext.bind(browser);
  browser.newContext = async o => { const ctx = await open(o); await ctx.addInitScript(install); return ctx; };
  return browser;
}
module.exports = { plainText };
