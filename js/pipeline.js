// Nic Whitby — pipeline card
// Plays the brand pack generator, step by step: lights each step in turn,
// holds the finished pack, then starts again.
//
// Reduced motion: every step is lit from the start.
(function () {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pipe = document.querySelector("[data-pipeline]");
  if (!pipe) return;
  const steps = [...pipe.querySelectorAll("[data-step]")];
  if (reduceMotion) {
    steps.forEach((s) => s.classList.add("is-on"));
    return;
  }
  let n = 0;
  setInterval(() => {
    if (n === steps.length + 3) { // hold the finished pack, then clear
      steps.forEach((s) => s.classList.remove("is-on"));
      pipe.classList.remove("is-done");
      n = 0;
      return;
    }
    if (n < steps.length) steps[n].classList.add("is-on");
    if (n === steps.length - 1) pipe.classList.add("is-done");
    n++;
  }, 650);
})();
