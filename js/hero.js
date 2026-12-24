// Nic Whitby — one-stage hero
// Cycles the work behind the AI pitch in a random order on every load.
// The stage stays dark; the accent, glow and nav take the colour of the
// project on show, lifted until it glows on near-black.
// Only the project on show and the next one are displayed, so the browser
// fetches two images on arrival and each further one shortly before it shows.
//
// Independent of GSAP/Lenis: if those fail to load, this still runs.
// Without JavaScript the first project simply shows, fully visible.

(function () {
  const hero = document.querySelector(".hero");
  if (!hero) return;

  const stage = hero.querySelector(".hero-stage");
  const rail = hero.querySelector(".hero-rail");
  const capText = hero.querySelector(".hero__cap-text");
  const capLink = hero.querySelector(".hero__cap-link");
  const capName = hero.querySelector(".hero__cap-name");
  const capMeta = hero.querySelector(".hero__cap-meta");
  const countNum = hero.querySelector(".hero__count-num");
  if (!stage || !rail) return;

  const DURATION = 5200; // ms each project stays on screen
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Phones and tablets: one height for the hero ----------
     Safari can change 100svh as its toolbar shrinks and grows, which threw the
     headline up and down mid-scroll. So it is measured once for each width. */
  if (window.matchMedia("(pointer: coarse)").matches) {
    let width = 0;
    const hold = () => {
      if (innerWidth === width) return;
      width = innerWidth;
      const ruler = document.createElement("div");
      ruler.style.cssText = "position:fixed;top:0;width:0;height:100vh;height:100svh;visibility:hidden";
      document.body.append(ruler);
      hero.style.setProperty("--svh", `${ruler.offsetHeight}px`);
      ruler.remove();
    };
    hold();
    addEventListener("resize", hold);
  }

  /* ---------- Shuffle once per page load ---------- */
  const pairs = [...stage.querySelectorAll(".hero-slide")].map((slide) => ({
    slide,
    button: rail.querySelector(`button[data-label="${CSS.escape(slide.dataset.label)}"]`),
  }));
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  pairs.forEach(({ slide, button }, i) => {
    stage.appendChild(slide);
    rail.appendChild(button);
    button.querySelector(".hero-rail__num").textContent = pad(i + 1);
  });

  const slides = pairs.map((p) => p.slide);
  const buttons = pairs.map((p) => p.button);
  const bars = buttons.map((b) => b.querySelector(".hero-rail__bar"));
  const total = slides.length;

  let current = -1;
  let elapsed = 0;
  let hovered = false;
  let onScreen = true;
  let last = performance.now();
  let captionTimer = null;

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function applyTheme(slide) {
    // The stage is always dark, so every accent is lifted to read on it
    // (a navy accent becomes a soft periwinkle).
    const accent = liftForDark(slide.dataset.accent);
    hero.style.setProperty("--hero-accent", accent);
    hero.style.setProperty("--build-accent", accent);
    // The nav lives outside .hero, so hand it the accent on the root.
    const root = document.documentElement.style;
    root.setProperty("--nav-accent", accent);
    root.setProperty("--nav-accent-ink", inkOn(accent));
  }

  // Relative luminance of a hex colour, 0 (black) to 1 (white).
  function luminance(hex) {
    const n = parseInt(hex.replace("#", ""), 16);
    const lin = (c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  }

  // Mix a colour towards white until it is light enough to read on #0c0c0f.
  function liftForDark(hex) {
    const n = parseInt(hex.replace("#", ""), 16);
    const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    let out = hex;
    for (let t = 0; t <= 1 && luminance(out) < 0.3; t += 0.05) {
      out = "#" + rgb.map((c) => Math.round(c + (255 - c) * t).toString(16).padStart(2, "0")).join("");
    }
    return out.toUpperCase();
  }

  // Dark or light text, whichever reads better on a filled accent button.
  function inkOn(hex) {
    return luminance(hex) > 0.18 ? "#111113" : "#F3F1EC";
  }

  function writeCaption(slide) {
    capName.textContent = slide.dataset.name + " ";
    const em = document.createElement("em");
    em.textContent = slide.dataset.em;
    capName.appendChild(em);

    capMeta.textContent = "";
    const tags = document.createElement("span");
    tags.textContent = slide.dataset.tags;
    const result = document.createElement("strong");
    result.textContent = slide.dataset.result;
    capMeta.append(tags, result);
    capLink.setAttribute("href", slide.getAttribute("href"));
    capLink.setAttribute("aria-label", `See the ${slide.dataset.label} project`);
  }

  let leaveTimer = null;
  function show(index, instant) {
    if (index === current) return;
    const prev = current;
    current = index;
    elapsed = 0;
    const slide = slides[index];

    // Displayed: the one on show, the one fading out, and the next one
    // (so its image is already fetched when its turn comes).
    clearTimeout(leaveTimer);
    slides.forEach((s, k) => {
      s.classList.toggle("is-active", k === index);
      s.classList.toggle("is-next", k === (index + 1) % total);
      s.classList.toggle("is-leaving", k === prev && !instant && !reduceMotion);
    });
    leaveTimer = setTimeout(() => slides.forEach((s) => s.classList.remove("is-leaving")), 1300);
    buttons.forEach((b, k) => {
      b.setAttribute("aria-current", k === index ? "true" : "false");
      b.classList.toggle("is-done", k < index);
    });
    bars.forEach((bar, k) => {
      bar.style.transform = k === index ? `scaleX(${reduceMotion ? 1 : 0})` : "";
    });

    applyTheme(slide);
    hero.dataset.active = slide.dataset.label;
    if (countNum) countNum.textContent = `${pad(index + 1)} / ${pad(total)}`;

    clearTimeout(captionTimer);
    if (instant || reduceMotion) {
      capText.classList.remove("is-swapping");
      writeCaption(slide);
    } else {
      capText.classList.add("is-swapping");
      captionTimer = setTimeout(() => {
        writeCaption(slide);
        capText.classList.remove("is-swapping");
      }, 380);
    }
  }

  /* ---------- Phones and tablets: keep the artwork clear of the menu ----------
     data-art on each slide is where the artwork sits inside its picture
     (left, top, right, bottom, as fractions). Each picture is sized and placed
     so that box starts under the menu; a logo also ends above the caption. */
  const pill = document.querySelector(".site-nav__pill");
  const work = hero.querySelector(".hero__work");
  const small = window.matchMedia("(max-width: 1000px)");
  function placeArt() {
    if (!small.matches || !pill || !work) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const W = stage.clientWidth;
    const top = 1.5 * rem + pill.offsetHeight + 0.9 * rem; // the menu's resting place, plus a gap
    const caption = work.getBoundingClientRect().top - stage.getBoundingClientRect().top;
    // Space left above the caption for the glow: a fifth of the room, more on tall screens
    const room = Math.max(75, caption - top);
    const end = top + room * 0.8 - Math.max(0, room - 220) * 0.4;
    const band = end - top;
    const fade = 56;
    stage.style.setProperty("--art-end", `${end}px`);
    stage.style.setProperty("--art-fade", `${fade}px`);
    slides.forEach((slide) => {
      const img = slide.querySelector("img");
      const [x0, y0, x1, y1] = slide.dataset.art.split(" ").map(Number);
      const ratio = img.getAttribute("width") / img.getAttribute("height");
      const full = W / ratio; // height at which the picture spans the screen
      const logo = slide.dataset.kind === "logo";
      const h = logo
        ? Math.min(band / (y1 - y0), Math.max(full, window.innerHeight / 2), (W * 0.8) / ((x1 - x0) * ratio))
        : Math.max(full, (band + fade) / (1 - y0)); // photos run on under the caption fade
      const w = h * ratio;
      const spare = logo ? (band - (y1 - y0) * h) / 2 : 0;
      let x = W / 2 - ((x0 + x1) / 2) * w;
      if (!logo) x = Math.min(0, Math.max(W - w, x));
      const set = (k, v) => img.style.setProperty(k, `${v.toFixed(1)}px`);
      set("--art-w", w);
      set("--art-h", h);
      set("--art-x", x);
      set("--art-y", top + spare - y0 * h);
      // The slow zoom grows away from the menu, never up into it
      img.style.setProperty("--art-origin", `${((x0 + x1) / 2) * 100}% ${y0 * 100}%`);
      slide.style.setProperty("--art-bg", slide.dataset.bg);
    });
  }
  placeArt();
  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(placeArt);
    [hero.querySelector(".hero__screen"), hero.querySelector(".hero__first"), hero.querySelector(".hero__copy"), work, pill].forEach((el) => el && ro.observe(el));
  }
  window.addEventListener("resize", placeArt);

  /* ---------- Controls ---------- */
  buttons.forEach((b, k) => b.addEventListener("click", () => show(k)));

  // Phones: swipe the work sideways to move between projects
  let sx = null, sy = 0;
  stage.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener("touchmove", (e) => {
    if (sx === null) return;
    const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      show((current + (dx < 0 ? 1 : total - 1)) % total);
      sx = null;
    }
  }, { passive: true });
  stage.addEventListener("touchend", () => { sx = null; }, { passive: true });

  [hero.querySelector(".hero__caption")].forEach((el) => {
    if (!el) return;
    el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hovered = true; });
    el.addEventListener("pointerleave", () => { hovered = false; });
  });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      onScreen = entries[0].isIntersecting;
      // Nav follows the project colour only while the hero is in view;
      // below it, the rest of the page is gold, so the nav goes back to gold.
      document.body.classList.toggle("hero-in-view", onScreen);
      dock();
    }, { threshold: 0.15 }).observe(hero.querySelector(".hero__screen") || hero);
  } else {
    document.body.classList.add("hero-in-view");
  }

  /* ---------- Phones: dock the CTA once the hero has scrolled away ---------- */
  const dockEl = document.querySelector(".cta-dock");
  const contact = document.querySelector("#contact");
  const audit = document.querySelector("#audit");
  let contactInView = false, auditInView = false;
  function dock() {
    if (!dockEl) return;
    const on = !onScreen && !contactInView && !auditInView; // Audit has its own button
    dockEl.classList.toggle("is-shown", on);
    dockEl.tabIndex = on ? 0 : -1;
    dockEl.setAttribute("aria-hidden", on ? "false" : "true");
  }
  if (contact) {
    // Measured by hand, because it waits under the Design section before it shows
    const look = () => {
      const seen = (window.lift ? window.lift.top(contact) : contact.getBoundingClientRect().top) < innerHeight;
      if (seen !== contactInView) { contactInView = seen; dock(); }
    };
    addEventListener("scroll", look, { passive: true });
    look();
  }
  if (audit && "IntersectionObserver" in window) {
    new IntersectionObserver((entries) => { auditInView = entries[0].isIntersecting; dock(); }, { rootMargin: "-80px 0px 0px" }).observe(audit);
  }

  /* ---------- Timer: one clock drives both the rail and the change ---------- */
  function tick(now) {
    const dt = Math.min(now - last, 250); // cap: a stalled frame never skips a project
    last = now;
    const running = !reduceMotion && !hovered && onScreen && !document.hidden;
    if (running) {
      elapsed += dt;
      bars[current].style.transform = `scaleX(${Math.min(1, elapsed / DURATION)})`;
      if (elapsed >= DURATION) show((current + 1) % total);
    }
    requestAnimationFrame(tick);
  }

  /* ---------- Boot: first project appears already settled ---------- */
  hero.classList.add("is-booting");
  document.body.classList.add("hero-in-view");
  show(0, true);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => hero.classList.remove("is-booting"));
  });
  if (!reduceMotion) requestAnimationFrame(tick);
})();
