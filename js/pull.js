// Nic Whitby — pull to refresh
// Touch screens only. Pulling down from the very top dims and blurs the page
// behind a gold ring that fills with the pull; let go once it is full and
// the page reloads. The browser's own version is switched off in pull.css.
//
// Fires a cancelable "ptr:refresh" event on document before reloading.
(function () {
  const ptr = document.querySelector(".ptr");
  if (!ptr) return;
  const veil = ptr.querySelector(".ptr__veil");
  const label = ptr.querySelector(".ptr__label");
  const body = document.body;

  const THRESHOLD = 90; // px of (damped) pull needed to refresh
  const MAX = 150;
  let startY = null;
  let pull = 0;
  let busy = false;

  function set(p) {
    ptr.style.setProperty("--p", p.toFixed(3));
    body.style.setProperty("--ptr-p", p.toFixed(3));
    veil.style.opacity = Math.min(1, p * 1.15).toFixed(3);
  }

  function settle() {
    ptr.classList.add("is-settling");
    body.classList.add("ptr-settling");
    set(0);
    setTimeout(() => {
      ptr.classList.remove("is-settling", "is-armed", "is-refreshing");
      body.classList.remove("ptr-settling", "is-pulling");
      label.textContent = "Pull to refresh";
      busy = false;
    }, 460);
  }

  document.addEventListener("touchstart", (e) => {
    if (busy || window.scrollY > 0 || e.touches.length !== 1) return;
    startY = e.touches[0].clientY;
    pull = 0;
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (startY === null || busy) return;
    const dy = e.touches[0].clientY - startY;
    if (dy <= 0 || window.scrollY > 0) {
      if (pull > 0) settle();
      startY = null;
      return;
    }
    e.preventDefault(); // hold the page still while pulling
    // Rubber-band damping: easy at first, firmer as it stretches
    pull = MAX * (1 - Math.exp(-dy / (MAX * 1.6)));
    const p = Math.min(1, pull / THRESHOLD);
    body.classList.add("is-pulling");
    set(p);
    const armed = p >= 1;
    if (armed !== ptr.classList.contains("is-armed")) {
      ptr.classList.toggle("is-armed", armed);
      label.textContent = armed ? "Release to refresh" : "Pull to refresh";
      if (armed && navigator.vibrate) navigator.vibrate(8);
    }
  }, { passive: false });

  document.addEventListener("touchend", () => {
    if (startY === null) return;
    startY = null;
    if (!ptr.classList.contains("is-armed")) {
      if (pull > 0) settle();
      return;
    }
    busy = true;
    ptr.classList.add("is-refreshing");
    label.textContent = "Refreshing";
    set(1);
    setTimeout(() => {
      const go = document.dispatchEvent(new CustomEvent("ptr:refresh", { cancelable: true }));
      if (go) location.reload();
      else settle();
    }, 650);
  });
})();
