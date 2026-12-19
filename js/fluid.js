// Nic Whitby — hero liquid and pipeline
// 1. A liquid of metaballs across the hero stage, gathered around the
//    pipeline card. It is drawn small and scaled up by CSS, and takes the
//    accent of the project on show (js/hero.js sends a "herotheme" event).
// 2. The pipeline card plays the brand pack generator, step by step.
//
// Reduced motion: one still frame of the liquid, and every pipeline step lit.
(function () {
  const hero = document.querySelector(".hero");
  const canvas = document.querySelector(".fluid");
  if (!hero || !canvas) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ctx = canvas.getContext("2d");
  // Soften the drops on the small canvas itself, which is far cheaper than a
  // CSS blur over the upscaled element. Browsers without canvas filters
  // (older Safari) fall back to the CSS blur.
  const softInCanvas = typeof ctx.filter === "string";
  const buf = softInCanvas ? document.createElement("canvas") : null;
  const bctx = buf && buf.getContext("2d");
  if (softInCanvas) canvas.classList.add("is-soft");
  const door = canvas.parentElement;
  // One canvas pixel per SCALE CSS pixels, coarser on big screens so the
  // liquid never costs more than about 22,000 pixels a frame. CSS blurs the
  // upscaled result, so it still reads as smooth.
  const BUDGET = 22000;
  let SCALE = 4;
  let W = 0, H = 0, img = null;

  /* ---------- Colour: eases towards the project's accent ---------- */
  const hexToRgb = (hex) => {
    const n = parseInt(String(hex).trim().replace("#", ""), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const start = getComputedStyle(hero).getPropertyValue("--build-accent").trim() || "#c9a24b";
  let target = hexToRgb(start);
  let colour = target.slice();
  canvas.dataset.colour = start;

  hero.addEventListener("herotheme", (e) => {
    target = hexToRgb(e.detail.buildAccent);
    canvas.dataset.colour = e.detail.buildAccent;
    if (reduceMotion) { colour = target.slice(); draw(performance.now()); }
  });

  /* ---------- Balls: slow orbits around anchors in the lower right ---------- */
  // Anchors sit around the pipeline card. The canvas only covers the upper
  // right of the stage (css/stage.css), which keeps each frame cheap.
  const balls = [
    { ax: 0.68, ay: 0.25, r: 0.105, sx: 0.09, sy: 0.07, f: 0.00021, p: 0.0 },
    { ax: 0.45, ay: 0.25, r: 0.075, sx: 0.12, sy: 0.06, f: 0.00027, p: 1.7 },
    { ax: 0.89, ay: 0.48, r: 0.085, sx: 0.07, sy: 0.1, f: 0.00018, p: 3.1 },
    { ax: 0.58, ay: 0.45, r: 0.055, sx: 0.16, sy: 0.1, f: 0.00033, p: 4.4 },
    { ax: 0.94, ay: 0.2, r: 0.095, sx: 0.05, sy: 0.06, f: 0.00024, p: 2.3 },
    { ax: 0.27, ay: 0.38, r: 0.04, sx: 0.14, sy: 0.12, f: 0.00041, p: 5.2 },
  ];
  // The pointer adds one more drop that the others reach towards
  const pointer = { x: 0, y: 0, on: false, r: 0.06, k: 0 };
  door.addEventListener("pointermove", (e) => {
    const b = door.getBoundingClientRect();
    pointer.x = (e.clientX - b.left) / b.width;
    pointer.y = (e.clientY - b.top) / b.height;
    pointer.on = e.pointerType === "mouse";
  });
  door.addEventListener("pointerleave", () => { pointer.on = false; });

  function resize() {
    const b = door.getBoundingClientRect();
    SCALE = Math.max(4, Math.sqrt((b.width * b.height) / BUDGET));
    W = Math.max(40, Math.round(b.width / SCALE));
    H = Math.max(40, Math.round(b.height / SCALE));
    // With canvas filters, the drops are drawn small, then scaled up twice
    // and blurred inside the canvas, which keeps their edges smooth.
    canvas.width = buf ? W * 2 : W;
    canvas.height = buf ? H * 2 : H;
    if (buf) { buf.width = W; buf.height = H; }
    img = ctx.createImageData(W, H);
  }

  function draw(t) {
    const data = img.data;
    // drop size: from the width on wide screens, a little more on tall
    // phones, kept modest so the work behind stays in view
    const base = Math.min(W * (H > W * 1.4 ? 1.5 : 1), H * 1.2) * 0.85;
    // ball positions in canvas pixels
    const pts = balls.map((b) => ({
      x: (b.ax + Math.sin(t * b.f + b.p) * b.sx) * W,
      y: (b.ay + Math.cos(t * b.f * 1.3 + b.p) * b.sy) * H,
      rr: Math.pow(b.r * base, 2),
    }));
    pointer.k += ((pointer.on ? 1 : 0) - pointer.k) * 0.06;
    if (pointer.k > 0.01) pts.push({ x: pointer.x * W, y: pointer.y * H, rr: Math.pow(pointer.r * base, 2) * pointer.k });

    const [cr, cg, cb] = colour;
    let i = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let f = 0;
        for (let k = 0; k < pts.length; k++) {
          const dx = x - pts[k].x, dy = y - pts[k].y;
          f += pts[k].rr / (dx * dx + dy * dy + 1);
        }
        // a crisp, anti-aliased edge at the threshold, deeper colour at the
        // rim and a glossy lift towards each drop's centre
        const a = f < 0.9 ? 0 : f > 1.0 ? 1 : (f - 0.9) / 0.1;
        const lift = Math.min(1, Math.max(0, (f - 1.6) / 6)) * 0.45 - (f < 1.25 ? 0.12 : 0);
        data[i] = lift >= 0 ? cr + (255 - cr) * lift : cr * (1 + lift);
        data[i + 1] = lift >= 0 ? cg + (255 - cg) * lift : cg * (1 + lift);
        data[i + 2] = lift >= 0 ? cb + (255 - cb) * lift : cb * (1 + lift);
        data[i + 3] = a * 235;
        i += 4;
      }
    }
    if (softInCanvas) {
      bctx.putImageData(img, 0, 0);
      ctx.clearRect(0, 0, W * 2, H * 2);
      ctx.filter = `blur(${(16 / SCALE).toFixed(2)}px) saturate(1.15)`;
      ctx.drawImage(buf, 0, 0, W * 2, H * 2);
    } else {
      ctx.putImageData(img, 0, 0);
    }
  }

  let visible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((en) => { visible = en[0].isIntersecting; }).observe(door);
  }

  function frame(t) {
    for (let c = 0; c < 3; c++) colour[c] += (target[c] - colour[c]) * 0.04;
    if (visible && !document.hidden) draw(t);
    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", () => { resize(); if (reduceMotion) draw(4000); });
  if (reduceMotion) {
    canvas.dataset.state = "still";
    draw(4000);
  } else {
    canvas.dataset.state = "running";
    requestAnimationFrame(frame);
  }

  /* ---------- Pipeline: light each step in turn, then start again ---------- */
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
