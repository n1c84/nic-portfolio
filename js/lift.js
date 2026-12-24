// Lift away is all CSS (css/lift.css). This only answers questions about it for
// the other scripts, and lands section links in the right place. It must never
// move anything on scroll: phones run scripts slower than they scroll.
window.lift = (() => {
  const HOMES = ["audit", "build", "work", "contact"];
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const layers = [...document.querySelectorAll(".lift")].map((el) => ({ el, sheet: el.querySelector(".lift__sheet") }));

  const box = (el) => el.getBoundingClientRect();
  const layerOf = (node) => layers.findIndex((l) => l.el.contains(node));
  const px = (el, name) => parseFloat(getComputedStyle(el)[name]) || 0;
  // Where the edge that uncovers a layer is on screen
  const edge = (i) => (i > 0 ? box(layers[i - 1].el).bottom : -Infinity);
  // How far the page scrolls while a layer lies still
  const hold = (l) => l.el.offsetHeight - l.sheet.offsetHeight - px(l.sheet, "marginBottom") * (l === layers.at(-1) ? 0 : 1);

  // Top of the part of an element that can be seen
  const top = (node) => Math.max(box(node).top, edge(layerOf(node)));

  // Extra scrolling before an element reaches its measured place
  function ahead(node) {
    const i = layerOf(node);
    return i < 1 ? 0 : hold(layers[i]) - (box(layers[i].sheet).top - box(layers[i].el).top);
  }

  // A ScrollTrigger position, measured with the page at rest, that allows for the hold
  function from(node, side, percent) {
    const i = layerOf(node);
    if (i < 1) return `${side} ${percent}%`;
    const l = layers[i];
    const lying = px(l.sheet, "top") + box(node)[side] - box(l.sheet).top; // on screen while it lies still
    return lying < (innerHeight * percent) / 100 ? `${side} ${percent}%` : `${side}+=${Math.round(hold(l))} ${percent}%`;
  }

  // Tabbing to something still covered uncovers it
  document.addEventListener("focusin", (e) => {
    const i = layerOf(e.target);
    if (i < 1 || !e.target.matches(":focus-visible") || edge(i) <= box(e.target).top) return;
    window.scrollTo({ top: home(layers[i].sheet), behavior: "instant" });
  });

  /* ---------- Links to a section land once the last one is out of sight ---------- */
  function home(node) {
    const l = layers[layerOf(node)];
    const css = getComputedStyle(l.sheet);
    const sheetTop = box(l.el).top + scrollY + hold(l);
    const inside = box(node).top - box(l.sheet).top - parseFloat(css.paddingTop);
    // --edge is tucked under the corners; the rest of the padding is for the clock
    return sheetTop + parseFloat(css.paddingTop) + (inside > 2 ? inside - 96 : 0);
  }
  document.addEventListener("click", (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    const id = a && a.hash.slice(1);
    if (!HOMES.includes(id)) return;
    e.preventDefault();
    if (location.hash !== a.hash) history.pushState(null, "", a.hash);
    const to = home(document.getElementById(id));
    if (window.lenis && !still) window.lenis.scrollTo(to, { duration: 1.4 });
    else window.scrollTo({ top: to, behavior: still ? "instant" : "smooth" });
  });
  const land = () => { const id = location.hash.slice(1); if (HOMES.includes(id)) window.scrollTo({ top: home(document.getElementById(id)), behavior: "instant" }); };
  addEventListener("load", land);
  addEventListener("hashchange", land);

  return { top, ahead, from, home };
})();
