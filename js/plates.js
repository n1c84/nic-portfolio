// Nic Whitby — project images
// Opening a project draws each of its images down into place while the picture
// settles back from a slight zoom. Images further down wait until they are
// scrolled to. On wide screens they then drift a little against the page,
// together, so neighbouring edges always line up.
//
// Runs only while a project is open, and only ever changes clip-path and
// transform, so the page layout (and where a link lands) is never affected.
// Images are masked here, not in the CSS, so without JS, without GSAP or under
// reduced motion they are simply there.
document.addEventListener("DOMContentLoaded", () => {
  if (!window.gsap || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const HOLD = 0.25; // s, lets the strip start unfolding first
  const DRAW = 1.15; // s, one image
  const STAGGER = 0.14; // s, between images that arrive together
  const ZOOM = 0.12;
  const DRIFT = 28; // px, either way
  const LOAD_WAIT = 1.5; // s, longest to hold an image back while it downloads
  const SHADOW = 90; // px, room the plate's shadow needs outside its edges

  const wide = window.matchMedia("(min-width: 901px)");
  const curve = gsap.parseEase("power2.inOut");
  const wipe = (t) => curve(t ** 0.75); // quick to get going, soft to land
  const settle = gsap.parseEase("power3.out");
  const fade = gsap.parseEase("power2.inOut");

  // t runs 0 to 1. The sides of the mask cancel out the zoom, so the plate
  // keeps its true edges while the picture inside it moves.
  function draw(plate, t, y) {
    const { img } = plate;
    const scale = 1 + ZOOM * (1 - settle(t));
    img.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    if (t === 1) {
      img.style.clipPath = "";
      return;
    }
    const edge = (1 - 1 / scale) * 50;
    const foot = edge + (1 - wipe(t)) * (100 - 2 * edge);
    const out = fade(gsap.utils.clamp(0, 1, (t - 0.65) / 0.35)) * SHADOW; // lets the shadow in last
    const side = `calc(${edge.toFixed(3)}% - ${out.toFixed(2)}px)`;
    img.style.clipPath = `inset(${side} ${side} calc(${foot.toFixed(3)}% - ${out.toFixed(2)}px) ${side})`;
  }

  document.querySelectorAll("#work .poster").forEach((poster) => {
    const work = poster.querySelector(".poster__work");
    const clip = poster.querySelector(".fold__clip");
    if (!work || !clip) return;
    const plates = [...work.querySelectorAll("img")].map((img) => ({ img }));
    let openedAt = 0;
    let running = false;

    // Fetch the images as soon as someone shows interest in the strip.
    const load = () => plates.forEach(({ img }) => { img.loading = "eager"; });
    const bar = poster.querySelector(":scope > .fold__bar");
    ["pointerenter", "touchstart", "focus"].forEach((type) =>
      bar.addEventListener(type, load, { once: true, passive: true }));

    function frame(time) {
      const vh = window.innerHeight;
      const box = work.getBoundingClientRect();
      const floor = Math.min(vh * 0.88, clip.getBoundingClientRect().bottom - 40);
      const y = wide.matches ? DRIFT * gsap.utils.clamp(-1, 1, (box.top + box.height / 2 - vh / 2) / vh) : 0;
      // Read every position before writing any style.
      plates.forEach((p) => {
        p.top = box.top + p.img.offsetTop - work.offsetTop;
      });
      let next = time;
      plates.forEach((p) => {
        const waited = time - openedAt;
        if (p.from == null && waited > HOLD && p.top < floor && (p.img.complete || waited > LOAD_WAIT)) {
          p.from = next;
          next += STAGGER;
        }
        const t = p.from == null ? 0 : gsap.utils.clamp(0, 1, (time - p.from) / DRAW);
        if (t === 1 && p.t === 1 && y === p.y) return;
        p.t = t;
        p.y = y;
        draw(p, t, y);
      });
    }

    function start() {
      load();
      openedAt = gsap.ticker.time;
      plates.forEach((p) => { p.from = null; p.t = 0; p.y = 0; draw(p, 0, 0); });
      if (!running) gsap.ticker.add(frame);
      running = true;
    }
    function stop() {
      gsap.ticker.remove(frame);
      running = false;
    }

    poster.addEventListener("fold:toggle", (e) => (e.detail.open ? start() : stop()));
    if (poster.classList.contains("is-open")) start(); // arrived on a direct link
  });
});
