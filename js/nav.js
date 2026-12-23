// Menu marker: slides to the section being read, and hides over the hero,
// About and Get in touch. Without JavaScript the menu is plain links.
(() => {
  const list = document.querySelector(".site-nav__links");
  const mark = document.querySelector(".site-nav__mark");
  if (!list || !mark) return;
  const links = [...list.querySelectorAll("a")];
  const sections = [...document.querySelectorAll("main > section[id]")];
  let current = null;

  function place() {
    mark.classList.toggle("is-on", !!current);
    if (!current) return; // keeps its place while it fades out
    mark.style.setProperty("--mark-x", `${current.offsetLeft}px`);
    mark.style.setProperty("--mark-w", `${current.offsetWidth}px`);
  }

  function read() {
    let id = "";
    for (const s of sections) if (s.getBoundingClientRect().top < innerHeight * 0.45) id = s.id;
    const next = links.find((a) => a.hash === `#${id}`) || null;
    if (next === current) return;
    if (current) current.removeAttribute("aria-current");
    if (next) next.setAttribute("aria-current", "true");
    current = next;
    place();
  }

  addEventListener("scroll", read, { passive: true });
  addEventListener("resize", () => { read(); place(); });
  if (document.fonts) document.fonts.ready.then(place); // widths settle with the font
  read();
})();
