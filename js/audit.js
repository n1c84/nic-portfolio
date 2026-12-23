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
