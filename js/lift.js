// Lift away: moves the layers while one section lifts off the next.
// css/lift.css does the holding and covering, so without JavaScript or under
// reduced motion the sheets still lift, just without the extra depth.
window.lift = (() => {
  const RISE = 0.78; // of a screen: how far below its place the next section starts
  const TRAIL = 0.09; // of a screen: how far the backing sheet falls behind, at most
  const TUCKED = 0.84; // of a screen: how far the edge has gone when the backing sheet has caught up
  const HOMES = ["audit", "build", "work", "contact"];
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const layers = [...document.querySelectorAll(".lift")].map((el, i, all) => {
    const back = document.createElement("i");
    if (i < all.length - 1) {
      back.className = "lift__back";
      back.setAttribute("aria-hidden", "true");
      el.prepend(back);
    }
    return { el, back, sheet: el.querySelector(".lift__sheet"), body: el.querySelector(".lift__body"), deep: [...el.querySelectorAll("[data-lift]")] };
  });
  // The hold is 100lvh, which on phones is taller than innerHeight while the toolbar shows
  const ruler = document.createElement("div");
  ruler.style.cssText = "position:fixed;top:0;width:0;height:100vh;height:100lvh;visibility:hidden;pointer-events:none";
  document.body.append(ruler);
  let vh = ruler.offsetHeight || innerHeight;
  // How long a sheet is held: one screen, plus on phones the strip behind the clock
  const hold = () => layers[1].el.offsetHeight - layers[1].sheet.offsetHeight;

  const rectTop = (el) => el.getBoundingClientRect().top;
  const layerOf = (node) => layers.findIndex((l) => l.el.contains(node));
  // Where the edge that uncovers a layer is on screen
  const edge = (i) => (i > 0 ? rectTop(layers[i].el) + vh : -Infinity);
  const drift = (l) => rectTop(l.body) - rectTop(l.sheet);

  /* ---------- For the other scripts ---------- */
  // Top of the part of an element that can be seen
  const top = (node) => Math.max(rectTop(node), edge(layerOf(node)));
  // Extra scrolling before an element reaches its measured place: whatever is
  // left of the hold, less how far its contents still have to rise
  function ahead(node) {
    const i = layerOf(node);
    if (i < 1) return 0;
    const l = layers[i];
    return hold() - (rectTop(l.sheet) - rectTop(l.el)) - drift(l);
  }
  // A ScrollTrigger position that allows for the hold
  function from(node, side, percent, later = 0) {
    const i = layerOf(node);
    if (i < 1) return `${side} ${percent}%`;
    const first = !later && rectTop(node) - rectTop(layers[i].sheet) < vh; // uncovered during the lift
    return `${side}+=${Math.round(hold() + vh * later)} ${first ? 110 : percent}%`;
  }

  /* ---------- Moving the layers ---------- */
  let queued = false;
  function clear() {
    layers.forEach((l) => {
      l.body.style.transform = l.back.style.transform = "";
      l.deep.forEach((d) => { d.style.translate = ""; });
    });
  }
  function draw() {
    queued = false;
    if (still) return;
    const span = hold(); // read first, then write
    const gone = layers.map((l, i) => (i ? Math.min(1, Math.max(0, (vh - edge(i)) / span)) : 1));
    layers.forEach((l, i) => {
      // Contents only carry a transform while the lift is under way
      const left = gone[i] > 0 && gone[i] < 1 ? 1 - gone[i] : 0;
      l.body.style.transform = left ? `translate3d(0, ${(left * RISE * vh).toFixed(1)}px, 0)` : "";
      l.deep.forEach((d) => { d.style.translate = left ? `0 ${(left * d.dataset.lift * vh).toFixed(1)}px` : ""; });
      const lifting = i + 1 < layers.length ? gone[i + 1] : 0;
      // Falls behind, then catches up again before the edge reaches the menu
      const t = (lifting * span) / (TUCKED * vh);
      const out = t > 0 && t < 1;
      l.back.style.visibility = out ? "visible" : "hidden";
      l.back.style.transform = out ? `translate3d(0, ${(4 * t * (1 - t) * TRAIL * vh).toFixed(1)}px, 0)` : "";
    });
  }
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", () => { vh = ruler.offsetHeight || innerHeight; ask(); });
  document.addEventListener("DOMContentLoaded", () => {
    if (!window.ScrollTrigger) return;
    ScrollTrigger.addEventListener("refreshInit", clear); // it measures the page at rest
    ScrollTrigger.addEventListener("refresh", draw);
  });
  draw();

  // Tabbing to something still covered uncovers it
  document.addEventListener("focusin", (e) => {
    const i = layerOf(e.target);
    if (i < 1 || !e.target.matches(":focus-visible") || edge(i) < rectTop(e.target)) return;
    window.scrollTo({ top: rectTop(layers[i].el) + scrollY + hold(), behavior: "instant" });
  });

  /* ---------- Links to a section land once it is fully uncovered ---------- */
  function home(id) {
    const node = document.getElementById(id), l = layers[layerOf(node)];
    const inside = rectTop(node) - rectTop(l.body);
    return rectTop(l.el) + scrollY + hold() + (inside > 2 ? inside - 96 : 0);
  }
  document.addEventListener("click", (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    const id = a && a.hash.slice(1);
    if (!HOMES.includes(id)) return;
    e.preventDefault();
    if (location.hash !== a.hash) history.pushState(null, "", a.hash);
    if (window.lenis && !still) window.lenis.scrollTo(home(id), { duration: 1.4 });
    else window.scrollTo({ top: home(id), behavior: still ? "instant" : "smooth" });
  });
  const land = () => { const id = location.hash.slice(1); if (HOMES.includes(id)) window.scrollTo({ top: home(id), behavior: "instant" }); };
  addEventListener("load", land);
  addEventListener("hashchange", land);

  return { top, ahead, from };
})();
