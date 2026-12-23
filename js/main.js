// Nic Whitby — Design Portfolio
// Smooth scroll (Lenis) + scroll-driven reveals (GSAP/ScrollTrigger)
//
// Progressive enhancement contract:
//   - CSS hides [data-reveal] and the hero lines ONLY under `html.js`.
//   - If GSAP/Lenis fail to load, the guard below strips `.js` so every
//     section renders in place, and the work switcher still works.

document.addEventListener("DOMContentLoaded", () => {
  const root = document.documentElement;
  const hasLibs = typeof window.gsap !== "undefined" && typeof window.ScrollTrigger !== "undefined";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;


  /* ---------- Everything below is enhancement only ---------- */
  if (!hasLibs) {
    // Strip the flag so the CSS start-states stop applying and all
    // content renders in place.
    root.classList.remove("js");
    return;
  }

  gsap.registerPlugin(ScrollTrigger);

  /* ---------- Smooth scroll ---------- */
  // Scroll hijacking is the most commonly reported vestibular trigger,
  // so Lenis is never initialised under reduced motion.
  if (!reduceMotion) {
    const lenis = new Lenis({
      duration: 1.1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });

    lenis.on("scroll", ScrollTrigger.update);
    window.lenis = lenis; // lets js/fold.js scroll an opened section into place

    gsap.ticker.add((time) => {
      lenis.raf(time * 1000);
    });
    gsap.ticker.lagSmoothing(0);
  }

  /* ---------- Nav background on scroll ---------- */
  const nav = document.querySelector(".site-nav");
  if (nav) {
    ScrollTrigger.create({
      start: 40,
      end: 99999,
      onToggle: (self) => {
        nav.classList.toggle("is-scrolled", self.isActive);
      },
    });
  }

  /* ---------- Hero title line reveal ---------- */
  const heroLines = document.querySelectorAll(".hero__title .line span");
  const heroSecondary = gsap.utils.toArray(".hero__eyebrow, .hero__taglines, .hero__sub");

  if (reduceMotion) {
    // Place everything at its final state, no tweening.
    gsap.set(heroLines, { y: "0%" });
    gsap.set(heroSecondary, { opacity: 1, y: 0 });
  } else {
    if (heroLines.length) {
      gsap.to(heroLines, {
        y: "0%",
        duration: 1.1,
        ease: "power4.out",
        stagger: 0.09,
        delay: 0.2,
      });
    }

    heroSecondary.forEach((el, i) => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, duration: 0.9, ease: "power3.out", delay: 0.5 + i * 0.12 }
      );
    });
  }

  /* ---------- Statement: word-by-word scroll reveal ---------- */
  gsap.utils.toArray("[data-words]").forEach((el) => {
    // Wrap each word in its own span so it can be lit individually
    const words = el.textContent.trim().split(/\s+/);
    el.textContent = "";
    words.forEach((w, i) => {
      const span = document.createElement("span");
      span.className = "statement__word";
      span.textContent = i < words.length - 1 ? w + " " : w;
      el.appendChild(span);
    });
    el.setAttribute("data-split", "");

    // Under reduced motion the CSS already renders words at full strength.
    if (reduceMotion) return;

    gsap.to(el.querySelectorAll(".statement__word"), {
      color: getComputedStyle(root).getPropertyValue("--fg").trim(),
      ease: "none",
      stagger: 1,
      scrollTrigger: {
        trigger: el,
        start: () => lift.from(el, "top", 78, 0.2),
        // Ends earlier so the sentence completes well before it leaves view
        end: () => lift.from(el, "bottom", 75, 0.15),
        scrub: 0.6,
      },
    });
  });

  /* ---------- Generic scroll reveals ---------- */
  gsap.utils.toArray("[data-reveal]").forEach((el) => {
    if (reduceMotion) {
      gsap.set(el, { opacity: 1, y: 0 });
      return;
    }
    gsap.to(el, {
      opacity: 1,
      y: 0,
      duration: 1,
      ease: "power3.out",
      scrollTrigger: {
        trigger: el,
        start: () => lift.from(el, "top", 88),
      },
    });
  });

  /* ---------- Work posters: entrance (images are in js/plates.js) ---------- */
  // Plays each time a project is opened (js/fold.js says when), because a
  // closed strip hides all of it. Three headings, assigned so consecutive
  // posters never share one. Every start state is applied by GSAP, so with no
  // JS the posters render in place; skipped under reduced motion.
  const nameEntrances = [
    // Wipe: unmasked from its leading edge. The mask is taller than the line so
    // tails and italics are never cut.
    [
      { clipPath: "inset(-20% 100% -25% 0%)" },
      { clipPath: "inset(-20% -5% -25% 0%)", duration: 1, ease: "power3.inOut", clearProps: "clipPath" },
    ],
    // Focus pull: resolves out of blur.
    [
      { opacity: 0, filter: "blur(18px)", scale: 1.04, transformOrigin: "0% 50%" },
      { opacity: 1, filter: "blur(0px)", scale: 1, duration: 0.95, ease: "power3.out", clearProps: "filter,scale" },
    ],
    // Rise: lifts and settles.
    [
      { opacity: 0, y: 64 },
      { opacity: 1, y: 0, duration: 0.9, ease: "power4.out" },
    ],
  ];

  if (!reduceMotion) {
    gsap.utils.toArray(".poster").forEach((poster, i) => {
      const [from, to] = nameEntrances[i % nameEntrances.length];
      const num = poster.querySelector(".poster__statNum[data-count]");
      const foot = poster.querySelector(".poster__foot");

      const intro = gsap
        .timeline({ paused: true, defaults: { ease: "power3.out" } })
        .fromTo(poster.querySelector(".poster__name"), { ...from }, { ...to }, 0.15)
        .fromTo(poster.querySelector(".poster__meta"), { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.6 }, 0.4)
        .fromTo(poster.querySelector(".poster__stat"), { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.7 }, 0.5);

      if (num) {
        const { count, prefix = "", suffix = "" } = num.dataset;
        const n = { val: 0 };
        const write = () => { num.textContent = prefix + Math.round(n.val) + suffix; };
        intro.fromTo(n, { val: 0 }, { val: +count, duration: 1.5, ease: "power2.out", onUpdate: write }, 0.55);
      }

      // The details at the foot wait until they are scrolled to.
      const outro = foot && gsap
        .timeline({ paused: true })
        .fromTo(foot.children, { opacity: 0, y: 22 }, { opacity: 1, y: 0, stagger: 0.09, duration: 0.6, ease: "power3.out" });
      const seen = foot && new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        seen.disconnect();
        outro.play();
      }, { rootMargin: "0px 0px -8% 0px" });

      function play() {
        if (num) {
          // Hold the finished number's width, so counting never nudges the text beside it
          num.style.minWidth = "";
          num.textContent = (num.dataset.prefix || "") + num.dataset.count + (num.dataset.suffix || "");
          num.style.minWidth = `${Math.ceil(num.getBoundingClientRect().width)}px`;
          num.textContent = (num.dataset.prefix || "") + 0 + (num.dataset.suffix || "");
        }
        intro.restart();
        if (foot) {
          outro.pause(0);
          seen.observe(foot);
        }
      }

      poster.addEventListener("fold:toggle", (e) => {
        if (e.detail.open) play();
        else if (seen) seen.disconnect();
      });
      if (poster.classList.contains("is-open")) play(); // arrived on a direct link
    });
  }

  /* ---------- About numbers ---------- */
  // Count up each time About is opened, once they are in view. The HTML holds
  // the finished numbers, so without JS or motion they simply show.
  const about = document.getElementById("about");
  if (about && !reduceMotion) {
    const counters = [...about.querySelectorAll("[data-count]")].map((el) => {
      const { count, prefix = "", suffix = "" } = el.dataset;
      const n = { val: 0 };
      const write = () => { el.textContent = prefix + Math.round(n.val) + suffix; };
      const tween = gsap.fromTo(n, { val: 0 }, { val: +count, duration: 1.6, ease: "power2.out", paused: true, onUpdate: write });
      const seen = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        seen.disconnect();
        tween.restart();
      }, { rootMargin: "0px 0px -10% 0px" });
      return {
        arm() { tween.pause(0); n.val = 0; write(); seen.observe(el); },
        rest() { seen.disconnect(); },
      };
    });
    about.addEventListener("fold:toggle", (e) => counters.forEach((c) => (e.detail.open ? c.arm() : c.rest())));
    if (about.classList.contains("is-open")) counters.forEach((c) => c.arm()); // arrived on a direct link
  }
});
