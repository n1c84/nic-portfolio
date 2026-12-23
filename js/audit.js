// Audit: sorts the example week once it is properly in view. The CSS holds the
// sorted week as the resting state, so without JavaScript or motion it simply shows.
(() => {
  const week = document.querySelector("[data-week]");
  if (!week) return;
  // Not an IntersectionObserver: that also counts the week while the section
  // above still covers it (js/lift.js knows what can be seen).
  function look() {
    const box = week.getBoundingClientRect();
    const seen = Math.min(box.bottom, innerHeight) - Math.max(box.top, window.lift ? window.lift.top(week) : 0);
    if (seen < box.height * 0.45) return;
    removeEventListener("scroll", look);
    week.classList.add("is-run");
  }
  addEventListener("scroll", look, { passive: true });
  look();
})();
