/* ============================================================
   Folded sections
   Design projects and About start as slim strips so the Build
   work leads the page. Each strip opens in place when chosen.
   Without JS nothing is folded, so every section still reads.
   ============================================================ */
(() => {
  const posters = [...document.querySelectorAll("#work .poster")];
  const about = document.getElementById("about");
  if (!posters.length && !about) return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let uid = 0;

  // Moves an element's children into bar + clipped panel.
  function fold(host, bar, content) {
    const id = `fold-${++uid}`;
    const panel = document.createElement("div");
    panel.className = "fold__panel";
    panel.id = id;
    const clip = document.createElement("div");
    clip.className = "fold__clip";
    clip.append(...content);
    panel.append(clip);
    bar.setAttribute("aria-controls", id);
    bar.setAttribute("aria-expanded", "false");
    panel.inert = true;
    host.classList.add("is-folded");
    host.prepend(bar);
    bar.after(panel);
    bar.addEventListener("click", () => {
      const opening = !host.classList.contains("is-open");
      if (host.classList.contains("poster") && opening) openOnly(host);
      else toggle(host);
      if (opening) scrollToTop(host);
    });
    return host;
  }

  function setOpen(host, open) {
    const bar = host.querySelector(":scope > .fold__bar");
    const panel = host.querySelector(":scope > .fold__panel");
    if (!bar || bar.getAttribute("aria-expanded") === String(open)) return;
    bar.setAttribute("aria-expanded", String(open));
    host.classList.toggle("is-open", open);
    host.classList.toggle("is-folded", !open);
    panel.inert = !open;
    host.dispatchEvent(new CustomEvent("fold:toggle", { detail: { open } })); // js/plates.js
    refreshLater(panel);
  }

  // Brings an opened section's top to the top of the screen, just under the nav.
  function scrollToTop(host) {
    const pill = document.querySelector(".site-nav__pill") || document.querySelector(".site-nav");
    // Flush with the top of the screen, unless the nav pill would cover the
    // strip's close button (narrow screens), in which case sit just below it.
    const icon = host.querySelector(":scope > .fold__bar .fold__icon");
    const p = pill && pill.getBoundingClientRect();
    const covers = p && icon && p.right > icon.getBoundingClientRect().left;
    const offset = covers ? Math.max(0, p.bottom) + 10 : 0;
    const y = host.getBoundingClientRect().top + window.scrollY - offset + (window.lift ? window.lift.ahead(host) : 0);
    if (window.lenis && !reduce.matches) window.lenis.scrollTo(y, { duration: 0.9 });
    else window.scrollTo({ top: y, behavior: reduce.matches ? "instant" : "smooth" });
  }

  const toggle = (host) => setOpen(host, !host.classList.contains("is-open"));

  // One project open at a time. Others snap shut at once (no animation) and the
  // scroll is corrected, so the strip just chosen stays under the pointer.
  function openOnly(host) {
    const others = posters.filter((p) => p !== host && p.classList.contains("is-open"));
    if (others.length) {
      const bar = host.querySelector(":scope > .fold__bar");
      const before = bar.getBoundingClientRect().top;
      others.forEach((p) => { p.classList.add("fold--instant"); setOpen(p, false); });
      const shift = bar.getBoundingClientRect().top - before;
      if (shift) window.scrollBy({ top: shift, behavior: "instant" });
      requestAnimationFrame(() => requestAnimationFrame(() =>
        others.forEach((p) => p.classList.remove("fold--instant"))));
    }
    setOpen(host, true);
  }

  // Scroll-driven animations measure positions, so re-measure once sizes settle.
  function refreshLater(panel) {
    const refresh = () => window.ScrollTrigger && window.ScrollTrigger.refresh();
    if (reduce.matches) return refresh();
    panel.addEventListener("transitionend", refresh, { once: true });
    setTimeout(refresh, 900);
  }

  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  /* ---------- Design projects ---------- */
  posters.forEach((poster, i) => {
    const inner = poster.querySelector(".poster__in");
    if (!inner) return;
    const bar = el("button", "fold__bar poster__bar");
    bar.type = "button";
    const idx = poster.querySelector(".poster__idx")?.textContent || String(i + 1).padStart(2, "0");
    const name = poster.querySelector(".poster__name")?.innerHTML || "";
    const tags = poster.querySelector(".poster__meta span:last-child")?.textContent || "";
    // The hero already words each result for a glance ("+80% footfall"); reuse it.
    const slide = poster.id && document.querySelector(`.hero-slide[href="#${poster.id}"]`);
    const stat = slide?.dataset.result || poster.querySelector(".poster__statNum")?.textContent || "";

    bar.append(
      el("span", "fold__idx", idx),
      el("span", "fold__name", name),
      el("span", "fold__tags", tags),
    );
    if (stat) bar.append(el("span", "fold__stat", stat));

    const pic = poster.querySelector(".poster__work picture");
    if (pic) {
      const thumb = pic.cloneNode(true);
      thumb.className = "fold__thumb";
      thumb.setAttribute("aria-hidden", "true");
      thumb.querySelectorAll("source").forEach((s) => s.setAttribute("sizes", "160px"));
      const img = thumb.querySelector("img");
      if (img) { img.alt = ""; img.loading = "lazy"; img.removeAttribute("class"); }
      bar.append(thumb);
    }
    bar.append(el("span", "fold__icon"));
    bar.setAttribute("aria-label", `${poster.querySelector(".poster__name")?.textContent.trim() || "Project"}, ${tags}`);
    fold(poster, bar, [inner]);
  });

  /* ---------- Hint above the list ---------- */
  const head = document.querySelector("#work .section-head");
  if (head && posters.length) {
    const row = el("div", "fold__all");
    row.append(el("span", "fold__hint", `${posters.length} projects · tap one to open it`));
    head.append(row);
  }

  /* ---------- About ---------- */
  if (about) {
    const inner = about.querySelector(":scope > .container");
    if (inner) {
      const bar = el("button", "fold__bar about__bar");
      bar.type = "button";
      bar.append(
        el("span", "fold__idx", "About"),
        el("span", "fold__name", "10+ years designing brands, websites <em>&amp; AI workflows</em> for SMEs."),
        el("span", "fold__more", "Read more"),
        el("span", "fold__icon"),
      );
      fold(about, bar, [inner]);
    }
  }

  /* ---------- Links straight to a project open it ---------- */
  // Returns the opened section, or undefined if the link leads elsewhere.
  function openFromHash(hash) {
    if (!hash || hash.length < 2) return;
    let target;
    try { target = document.querySelector(hash); } catch { return; }
    const host = target && target.closest(".is-folded, .is-open");
    if (!host || !host.querySelector(":scope > .fold__bar")) return;
    if (host.classList.contains("poster")) openOnly(host);
    else setOpen(host, true);
    return host;
  }
  document.addEventListener("click", (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    const hash = a && a.getAttribute("href");
    const host = openFromHash(hash);
    if (!host) return;
    // The browser's own jump measures the page while the strip is still
    // unfolding and lands in the wrong place, so scroll there ourselves.
    e.preventDefault();
    if (location.hash !== hash) history.pushState(null, "", hash);
    host.querySelector(":scope > .fold__bar").focus({ preventScroll: true });
    scrollToTop(host);
  }, true);
  window.addEventListener("hashchange", () => openFromHash(location.hash));
  openFromHash(location.hash);
})();
