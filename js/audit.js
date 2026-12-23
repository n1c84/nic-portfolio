// Audit: sorts the example week once it is properly in view. The CSS holds the
// sorted week as the resting state, so without JavaScript or motion it simply shows.
(() => {
  const week = document.querySelector("[data-week]");
  if (!week) return;
  if (!("IntersectionObserver" in window)) { week.classList.add("is-run"); return; }
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    seen.disconnect();
    week.classList.add("is-run");
  }, { threshold: 0.45 });
  seen.observe(week);
})();

// The glow between the dark page and the gold grows with the scroll on the way
// in and shrinks on the way out. At rest it is fully grown, so without GSAP or
// motion the fade is still complete.
document.addEventListener("DOMContentLoaded", () => {
  if (!window.gsap || !window.ScrollTrigger || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  gsap.registerPlugin(ScrollTrigger);
  document.querySelectorAll(".audit__melt").forEach((melt) => {
    const out = melt.classList.contains("audit__melt--out");
    const small = { scaleY: 0.3, opacity: 0.4 }, full = { scaleY: 1, opacity: 1 };
    gsap.fromTo(melt.querySelector("i"), out ? full : small, {
      ...(out ? small : full),
      ease: "none",
      scrollTrigger: { trigger: melt, start: out ? "top 70%" : "top bottom", end: out ? "bottom top" : "top 25%", scrub: 0.6 },
    });
  });
});
