// Browser checks for the Build & Design homepage.
// Run: cd tests && npm install && CHROME=/path/to/chrome npm test
// One group only: ONLY="menu|audit" npm test
// Serves the site root on a local port and drives Chrome with Playwright.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png" };

const server = http.createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = join(ROOT, path.endsWith("/") ? path + "index.html" : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404); res.end();
  }
});
await new Promise((r) => server.listen(0, r));
const URL_ = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome" });
let failures = 0;
const only = process.env.ONLY && new RegExp(process.env.ONLY, "i");
async function test(name, fn) {
  if (only && !only.test(name)) return;
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) { failures++; console.log(`FAIL ${name}\n     ${e.message}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, reducedMotion: opts.reducedMotion || "no-preference", hasTouch: !!opts.isMobile, isMobile: !!opts.isMobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/fonts\.(googleapis|gstatic)/.test(m.text()) && errors.push(m.text()));
  await page.goto(URL_, { waitUntil: "load" });
  await page.waitForTimeout(400);
  return { page, ctx, errors };
}

await test("nav reads Audit, Build and Design, with no About link", async () => {
  const { page, ctx } = await open();
  const links = await page.$$eval(".site-nav__links a", (as) => as.map((a) => a.textContent.trim()));
  assert(JSON.stringify(links) === JSON.stringify(["Audit", "Build", "Design"]), `nav links were ${JSON.stringify(links)}`);
  await ctx.close();
});

await test("menu: full name, 44px targets and no overlaps at every width", async () => {
  const bad = (await Promise.all([320, 340, 360, 375, 390, 402, 430, 600, 768, 1000, 1440].map(async (width) => {
    const { page, ctx } = await open({ viewport: { width, height: 800 } });
    await page.evaluate(() => document.fonts.ready);
    const r = await page.evaluate(() => {
      const pill = document.querySelector(".site-nav__pill").getBoundingClientRect();
      const items = [...document.querySelectorAll(".site-nav__logo, .site-nav__links a, .site-nav__cta")].map((el) => {
        const b = el.getBoundingClientRect();
        return { name: el.getAttribute("aria-label") || el.innerText.trim(), left: b.left, right: b.right, w: b.width, h: b.height };
      });
      return { left: pill.left, right: pill.right, items };
    });
    await ctx.close();
    const found = [];
    if (r.items[0].name !== "Nic Whitby") found.push(`name reads "${r.items[0].name}"`);
    if (r.items.at(-1).name !== "Get in touch") found.push(`button reads "${r.items.at(-1).name}"`);
    r.items.forEach((it, i) => {
      if (it.left < r.left || it.right > r.right) found.push(`${it.name} is outside the menu`);
      if (i && it.left < r.items[i - 1].right - 0.5) found.push(`${it.name} overlaps ${r.items[i - 1].name}`);
      if (width <= 600 && (it.w < 43.5 || it.h < 43.5)) found.push(`${it.name} is ${Math.round(it.w)}x${Math.round(it.h)}px`);
    });
    return found.map((f) => `${width}px: ${f}`);
  }))).flat();
  assert(bad.length === 0, bad.join("; "));
});

await test("menu marker sits on the section being read, and hides over the hero", async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { page, ctx } = await open({ viewport, reducedMotion: "reduce" });
    const read = () => page.evaluate(() => {
      const mark = document.querySelector(".site-nav__mark"), m = mark.getBoundingClientRect();
      const a = document.querySelector(".site-nav__links a[aria-current]"), b = a && a.getBoundingClientRect();
      return { shown: getComputedStyle(mark).opacity === "1", on: a && a.textContent.trim(), off: b && Math.abs(b.left - m.left) + Math.abs(b.width - m.width) };
    });
    const at = `${viewport.width}px`;
    let r = await read();
    assert(!r.shown && !r.on, `${at}: marker shows over the hero`);
    for (const [hash, name] of [["#audit", "Audit"], ["#build", "Build"], ["#work", "Design"]]) {
      await page.click(`.site-nav a[href="${hash}"]`);
      await page.waitForTimeout(500);
      r = await read();
      assert(r.shown && r.on === name, `${at}: marker is on ${r.on || "nothing"} at ${name}`);
      assert(r.off < 2, `${at}: marker is ${r.off}px away from ${name}`);
    }
    await page.evaluate(() => document.querySelector("#contact").scrollIntoView());
    await page.waitForTimeout(500);
    r = await read();
    assert(!r.shown && !r.on, `${at}: marker stays on ${r.on} at Get in touch`);
    await ctx.close();
  }
});

await test("Audit section leads the page, shows the price and what is included, and opens an enquiry", async () => {
  const { page, ctx } = await open();
  const ids = await page.$$eval("main section[id]", (ss) => ss.map((s) => s.id));
  assert(ids.join() === "audit,build,work,about,contact", `sections run ${ids.join()}`);
  const text = (await page.textContent("#audit")).replace(/\s+/g, " ");
  for (const want of ["£1,200", "90-minute", "within 24 hours", /recording/i, /transcript/i, /summary/i, /ranked/i, /30, 60 and 90/, /teach/i, /build it/i]) {
    assert(want instanceof RegExp ? want.test(text) : text.includes(want), `#audit does not mention ${want}`);
  }
  assert(!/VAT/.test(text), "#audit mentions VAT");
  const href = await page.getAttribute("#audit .btn--accent", "href");
  assert(/^mailto:nic\.designer@icloud\.com\?subject=.*audit/i.test(href), `enquiry button goes to ${href}`);
  await ctx.close();
});

await test("the Live build panel is gone from the hero", async () => {
  const { page, ctx } = await open();
  assert(!/live build/i.test(await page.textContent(".hero")), "hero still mentions Live build");
  await ctx.close();
});

await test("Audit sorts the example week as it comes into view, or straight away under reduced motion", async () => {
  const sorted = (page) => page.$$eval(".week .job--first", (js) => js.filter((j) => getComputedStyle(j).backgroundColor === "rgb(201, 162, 75)").length);
  let { page, ctx } = await open();
  assert(await sorted(page) === 0, "week is sorted before anyone sees it");
  await page.evaluate(() => { const w = document.querySelector(".week"); window.scrollTo({ top: w.getBoundingClientRect().top + scrollY + lift.ahead(w) - innerHeight * 0.3, behavior: "instant" }); });
  await page.waitForTimeout(4200);
  const total = await page.locator(".week .job--first").count();
  assert(total > 0 && await sorted(page) === total, `${await sorted(page)} of ${total} jobs marked do first`);
  await ctx.close();
  ({ page, ctx } = await open({ reducedMotion: "reduce" }));
  assert(await sorted(page) === total, "week is not sorted under reduced motion");
  await ctx.close();
});

await test("phone: the docked button stays away while Audit, with its own button, is on screen", async () => {
  const { page, ctx } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.evaluate(() => document.querySelector(".audit__offer").scrollIntoView());
  await page.waitForTimeout(400);
  assert(!(await page.$eval(".cta-dock", (d) => d.classList.contains("is-shown"))), "two buttons compete over Audit");
  await ctx.close();
});

await test("Ask about an audit opens an email with the subject and message filled in", async () => {
  const { page, ctx } = await open();
  const url = new URL(await page.getAttribute("#audit .btn--accent", "href"));
  const read = (k) => decodeURIComponent(url.search.match(new RegExp(`[?&]${k}=([^&]*)`))?.[1] || "");
  assert(url.pathname === "nic.designer@icloud.com", `email goes to ${url.pathname}`);
  assert(read("subject") === "AI audit enquiry", `subject is "${read("subject")}"`);
  assert(/^Hi Nic,\r\n\r\nI'd like to ask about an AI audit/.test(read("body")), `message is "${read("body")}"`);
  assert(!url.search.includes("+"), "some mail apps show + instead of a space");
  await ctx.close();
});

await test("each Audit step has its own icon before the heading, on one line with it on phones", async () => {
  for (const width of [320, 390, 768, 1440]) {
    const { page, ctx } = await open({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
    const steps = await page.$$eval(".audit__how li", (ls) => ls.map((l) => {
      const svg = l.querySelector("svg"), i = svg?.getBoundingClientRect(), h = l.querySelector("h3").getBoundingClientRect();
      return { name: l.querySelector("h3").textContent, art: svg?.innerHTML, w: i?.width, before: i && (i.right <= h.left || i.bottom <= h.top), level: i && Math.abs(i.top + i.height / 2 - h.top - h.height / 2) < 3 };
    }));
    assert(steps.length === 4 && new Set(steps.map((s) => s.art)).size === 4, `${width}px: steps do not have four different icons`);
    for (const s of steps) {
      assert(s.w >= 24 && s.w <= 34 && s.before, `${width}px: icon is not before "${s.name}"`);
      if (width <= 390) assert(s.level, `${width}px: icon is not level with "${s.name}"`);
    }
    await ctx.close();
  }
});

await test("Audit section fits phones without sideways scrolling", async () => {
  for (const width of [320, 390, 768]) {
    const { page, ctx } = await open({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
    const wide = await page.$$eval("#audit *", (els) => els.filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).length);
    assert(await page.locator("#audit").count() === 1, "no Audit section");
    const cut = await page.$$eval(".week .job", (js) => js.filter((j) => j.scrollWidth > j.clientWidth).map((j) => j.textContent));
    assert(cut.length === 0, `${width}px: ${cut.join(", ")} spill out of the example week`);
    assert(wide === 0, `${width}px: ${wide} parts of Audit run off the screen`);
    await ctx.close();
  }
});

await test("hero is one stage, with no Build and Design halves", async () => {
  const { page, ctx } = await open();
  assert(await page.locator(".hero [data-door], .hero__doors").count() === 0, "hero still has door halves");
  const art = await page.$eval(".hero-stage", (s) => { const b = s.getBoundingClientRect(); return { left: b.left, right: b.right }; });
  assert(art.left > 500 && art.right >= 1440 - 2, `artwork spans ${Math.round(art.left)} to ${Math.round(art.right)}px, not the right-hand side`);
  const order = await page.evaluate(() => {
    const h1 = document.querySelector(".hero h1").getBoundingClientRect();
    const work = document.querySelector(".hero .hero__work").getBoundingClientRect();
    return { h1Left: h1.left, workLeft: work.left };
  });
  assert(order.workLeft > order.h1Left + 400, "project caption should sit to the right of the headline");
  await ctx.close();
});

await test("desktop hero is balanced: copy centred on the screen, artwork above the caption", async () => {
  for (const vp of [{ width: 1440, height: 900 }, { width: 1680, height: 1050 }]) {
    const { page, ctx } = await open({ viewport: vp });
    const r = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const copy = box(".hero__copy"), work = box(".hero .hero__work"), stage = box(".hero-stage"), rail = box(".hero .hero-rail");
      return { copyTop: copy.top, copyMid: (copy.top + copy.bottom) / 2, sideTop: work.top, artEnd: stage.bottom, railBottom: rail.bottom };
    });
    assert(Math.abs(r.copyMid - vp.height / 2) < 90, `${vp.width}px: headline block is ${Math.round(r.copyMid - vp.height / 2)}px off the middle`);
    assert(r.sideTop > r.artEnd - 80, `${vp.width}px: caption starts at ${Math.round(r.sideTop)}px, over artwork that ends at ${Math.round(r.artEnd)}px`);
    assert(r.railBottom < vp.height, `${vp.width}px: project rail falls below the first screen`);
    assert(r.copyTop < vp.height * 0.32, `${vp.width}px: headline block starts ${Math.round(r.copyTop)}px down, leaving a dead band above it`);
    await ctx.close();
  }
});

await test("wide screens: the menu never covers the artwork", async () => {
  const bad = (await Promise.all([[1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080]].map(async ([width, height]) => {
    const { page, ctx } = await open({ viewport: { width, height } });
    const found = await page.evaluate(() => {
      const pill = document.querySelector(".site-nav__pill").getBoundingClientRect(), stage = document.querySelector(".hero-stage").getBoundingClientRect();
      return [...document.querySelectorAll(".hero-slide")].filter((s) => {
        // object-fit: cover, centred
        const img = s.querySelector("img"), ratio = img.getAttribute("width") / img.getAttribute("height");
        const h = Math.max(stage.height, stage.width / ratio), w = h * ratio;
        const [x0, y0] = s.dataset.art.split(" ").map(Number);
        return stage.left + (stage.width - w) / 2 + x0 * w < pill.right && stage.top + (stage.height - h) / 2 + y0 * h < pill.bottom;
      }).map((s) => s.dataset.label);
    });
    await ctx.close();
    return found.map((f) => `${f} at ${width}x${height}`);
  }))).flat();
  assert(bad.length === 0, bad.join("; "));
});

await test("one soft glow sits behind the artwork and text, with no bubbles", async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { page, ctx } = await open({ viewport });
    const r = await page.evaluate(() => {
      const z = (s) => +getComputedStyle(document.querySelector(s)).zIndex || 0;
      return { glows: document.querySelectorAll(".hero-glow").length, canvases: document.querySelectorAll(".hero canvas").length, glow: z(".hero-glow"), art: z(".hero-stage"), slide: getComputedStyle(document.querySelector(".hero-slide.is-active")).backgroundColor };
    });
    assert(r.glows === 1 && r.canvases === 0, `${r.glows} glows and ${r.canvases} canvases in the hero`);
    assert(r.glow < r.art && r.art < 0, `glow (layer ${r.glow}) is not behind the artwork (layer ${r.art})`);
    assert(!/, 0\)$|transparent/.test(r.slide), "artwork is see-through, so the glow would tint it");
    await ctx.close();
  }
});

await test("hero CTA asks what eats your week and opens an email", async () => {
  const { page, ctx } = await open();
  const cta = page.locator(".hero a", { hasText: "Tell me what eats your week" });
  assert(await cta.count() === 1, "CTA not found in the hero");
  assert((await cta.getAttribute("href")).startsWith("mailto:"), "CTA is not a mailto link");
  await ctx.close();
});

await test("only the showing and next project images load at first", async () => {
  const { page, ctx } = await open();
  await page.waitForTimeout(800);
  const loaded = await page.$$eval(".hero-slide img", (imgs) => imgs.filter((i) => i.naturalWidth > 0).length);
  assert(loaded >= 1 && loaded <= 2, `${loaded} hero images loaded on arrival`);
  await ctx.close();
});

await test("caption names the project on show and links to it", async () => {
  const { page, ctx } = await open({ reducedMotion: "reduce" });
  const active = await page.$eval(".hero-slide.is-active", (s) => ({ href: s.getAttribute("href"), label: s.dataset.label }));
  const link = page.locator(".hero__cap-link");
  assert(await link.getAttribute("href") === active.href, "caption link does not match the project on show");
  await link.click();
  await page.waitForTimeout(300);
  const id = active.href.slice(1);
  assert(await page.getAttribute(`#${id} .fold__bar`, "aria-expanded") === "true", `${active.label} did not open from the caption`);
  await ctx.close();
});

await test("View project goes to the project on show and opens it at the top of the screen", async () => {
  const check = async (viewport, i) => {
    const { page, ctx } = await open({ viewport });
    // The hero shuffles on every load, so pick the project by name.
    const label = await page.evaluate((i) => document.querySelector(`.hero-slide[href="#${document.querySelectorAll("#work .poster")[i].id}"]`).dataset.label, i);
    await page.locator(`.hero-rail button[data-label="${label}"]`).click();
    await page.waitForTimeout(600); // caption swaps over
    const href = await page.$eval(".hero-slide.is-active", (s) => s.getAttribute("href"));
    await page.locator(".hero__cap-link").click();
    await page.waitForTimeout(2200); // scroll and unfold both finish
    const r = await page.evaluate((href) => {
      const host = document.querySelector(href);
      const pill = document.querySelector(".site-nav__pill").getBoundingClientRect();
      return { top: host.getBoundingClientRect().top, pill: pill.bottom, hash: location.hash, open: [...document.querySelectorAll(".poster.is-open")].map((p) => "#" + p.id).join() };
    }, href);
    await ctx.close();
    // A few pixels of slack: ScrollTrigger re-measures as the scroll ends.
    const max = viewport.width > 900 ? 12 : r.pill + 20; // narrow screens stop just below the menu
    const at = `${viewport.width}px ${href}`;
    if (r.open !== href) return `${at} opened ${r.open || "nothing"}`;
    if (r.hash !== href) return `${at} left the address at ${r.hash || "no hash"}`;
    if (r.top < -12 || r.top > max) return `${at} landed with its top at ${Math.round(r.top)}px`;
  };
  const wrong = [];
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    for (let i = 0; i < 7; i += 2) {
      wrong.push(...await Promise.all([i, i + 1].filter((k) => k < 7).map((k) => check(viewport, k))));
    }
  }
  assert(!wrong.some(Boolean), wrong.filter(Boolean).join("; "));
});

await test("phone: work on top, headline and CTA within the first screen", async () => {
  const { page, ctx } = await open({ viewport: { width: 390, height: 844 } });
  const r = await page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect();
    return { stage: box(".hero-stage"), h1: box(".hero h1"), cta: box(".hero .btn--accent") };
  });
  assert(r.stage.top < 10 && r.stage.bottom < r.h1.bottom, "project image is not above the headline");
  assert(r.cta.bottom <= 844, `CTA ends at ${Math.round(r.cta.bottom)}px, below the first screen`);
  await ctx.close();
});

await test("phones and tablets: the menu never covers the artwork, and logos end above the caption", async () => {
  const sizes = [[320, 568], [375, 553], [390, 664], [402, 720], [420, 760], [430, 932], [768, 1024]];
  const bad = (await Promise.all(sizes.map(async ([width, height]) => {
    const { page, ctx } = await open({ viewport: { width, height } });
    const found = [];
    for (let i = 0; i < 7; i++) {
      await page.locator(".hero-rail button").nth(i).click();
      await page.waitForTimeout(80); // the slow zoom is at its largest here
      const r = await page.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const slide = document.querySelector(".hero-slide.is-active"), img = slide.querySelector("img");
        const b = img.getBoundingClientRect(), s = getComputedStyle(img);
        const [x0, y0, x1, y1] = (slide.dataset.art || "0 0 1 1").split(" ").map(Number);
        return { label: slide.dataset.label, logo: slide.dataset.kind === "logo", fit: s.objectFit, art: b.top + y0 * b.height, end: b.top + y1 * b.height,
          left: b.left + x0 * b.width, right: b.left + x1 * b.width, height: (y1 - y0) * b.height, picRight: b.right, picLeft: b.left,
          menu: box(".site-nav__pill").bottom, caption: box(".hero__work").top, W: innerWidth };
      });
      const at = `${r.label} at ${width}x${height}`;
      if (r.art < r.menu + 4) found.push(`${at}: artwork starts ${Math.round(r.menu - r.art)}px behind the menu`);
      if (r.logo && (r.end > r.caption || r.left < 0 || r.right > r.W)) found.push(`${at}: logo is cut off`);
      if (r.logo && r.height < 40) found.push(`${at}: logo is only ${Math.round(r.height)}px tall`);
      if (!r.logo && (r.picLeft > 0.5 || r.picRight < r.W - 0.5)) found.push(`${at}: photo leaves a gap at the side`);
    }
    await ctx.close();
    return found;
  }))).flat();
  assert(bad.length === 0, bad.join("; "));
});

await test("phone: a swipe changes the project", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(URL_, { waitUntil: "load" });
  await page.waitForTimeout(300);
  const before = await page.$eval(".hero-slide.is-active", (s) => s.dataset.label);
  await page.evaluate(() => {
    const el = document.querySelector(".hero-stage");
    const t = (x) => new Touch({ identifier: 2, target: el, clientX: x, clientY: 200 });
    el.dispatchEvent(new TouchEvent("touchstart", { touches: [t(300)], changedTouches: [t(300)], bubbles: true }));
    el.dispatchEvent(new TouchEvent("touchmove", { touches: [t(120)], changedTouches: [t(120)], bubbles: true }));
    el.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(120)], bubbles: true }));
  });
  await page.waitForTimeout(200);
  const after = await page.$eval(".hero-slide.is-active", (s) => s.dataset.label);
  assert(before !== after, "swiping left did not move to the next project");
  await ctx.close();
});

await test("phone: CTA docks at the bottom once the hero has scrolled away", async () => {
  const { page, ctx } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const shown = () => page.$eval(".cta-dock", (d) => d.classList.contains("is-shown"));
  assert(!(await shown()), "dock shows over the hero");
  await page.evaluate(() => document.querySelector("#build").scrollIntoView());
  await page.waitForTimeout(400);
  assert(await shown(), "dock did not appear after scrolling");
  await page.evaluate(() => document.querySelector("#contact").scrollIntoView());
  await page.waitForTimeout(400);
  assert(!(await shown()), "dock should hide at Get in touch");
  await ctx.close();
});

await test("Build section features the brand pack generator", async () => {
  const { page, ctx } = await open();
  const text = (await page.textContent("#build")) || "";
  assert(/brand pack generator/i.test(text), "#build missing or lacks the brand pack generator");
  await ctx.close();
});

await test("Build uses its own icon for every point, not numbers", async () => {
  for (const width of [320, 390, 768, 1440]) {
    const { page, ctx } = await open({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
    const r = await page.evaluate(() => {
      const items = [...document.querySelectorAll("#build .service, #build .steps li, #build .case__list li")];
      return { n: items.length, art: new Set(items.map((i) => i.querySelector("svg")?.innerHTML)).size,
        small: items.filter((i) => !(i.querySelector("svg")?.getBoundingClientRect().width >= 20)).length,
        numbers: items.filter((i) => /^\s*0\d/.test(i.textContent) || /\d/.test(getComputedStyle(i.querySelector("span") || i, "::before").content)).length };
    });
    assert(r.n === 9 && r.art === 9, `${width}px: ${r.art} different icons for ${r.n} points`);
    assert(r.small === 0 && r.numbers === 0, `${width}px: ${r.small} icons too small, ${r.numbers} points still numbered`);
    await ctx.close();
  }
});

await test("every section tells the same story: audit, teach, then build if asked", async () => {
  const { page, ctx } = await open();
  const text = async (sel) => (await page.locator(sel).allTextContents()).join(" ").replace(/\s+/g, " ");
  const inOrder = (s, words) => words.reduce((at, w) => (at < 0 ? at : s.toLowerCase().indexOf(w, at)), 0) >= 0;
  for (const sel of [".hero__copy", "#audit", "#build .build__lede", "#build .steps", "#about"]) {
    assert(inOrder(await text(sel), ["audit", "teach", "build"]) || inOrder(await text(sel), ["find where", "teach", "build"]), `${sel} does not run audit, teach, build`);
  }
  const steps = await page.$$eval("#build .steps span", (s) => s.map((x) => x.textContent));
  assert(steps.join() === "Audit,Teach,Build, if you'd rather", `steps run ${steps.join()}`);
  assert(!/short call/i.test(await text("#build")), "Build still offers a short call instead of the audit");
  const nums = await page.$$eval("main .eyebrow", (es) => es.map((e) => e.textContent.trim()).filter((x) => /^\d/.test(x)).map((x) => x.slice(0, 2)));
  assert(nums.join() === "01,02,03", `sections are numbered ${nums.join()}`);
  await ctx.close();
});

await test("the hero has one button, with no See how it works", async () => {
  const { page, ctx } = await open();
  assert(await page.locator(".hero__actions a").count() === 1, "hero should have a single button");
  assert(!/see how it works/i.test(await page.textContent("body")), "See how it works is still on the page");
  await ctx.close();
});

await test("accent takes the colour of the project on show", async () => {
  const { page, ctx } = await open();
  const accent = () => page.$eval(".hero", (h) => getComputedStyle(h).getPropertyValue("--hero-accent").trim());
  const before = await accent();
  const buttons = page.locator(".hero-rail button");
  const current = await buttons.evaluateAll((bs) => bs.findIndex((b) => b.getAttribute("aria-current") === "true"));
  await buttons.nth((current + 1) % 7).click();
  await page.waitForTimeout(200);
  const after = await accent();
  assert(before !== after, `accent did not change (${before})`);
  await ctx.close();
});

await test("accent follows every project across the hero and nav, by click and by timer", async () => {
  const { page, ctx } = await open();
  const read = () => page.evaluate(() => {
    const css = (s, p) => getComputedStyle(document.querySelector(s))[p];
    return {
      label: document.querySelector(".hero").dataset.active,
      name: css(".hero__cap-name em", "color"),
      cta: css(".hero .btn--accent", "backgroundColor"),
      nav: getComputedStyle(document.documentElement).getPropertyValue("--nav-accent").trim(),
      glow: css(".hero-glow", "backgroundColor"),
    };
  });
  const start = await read();
  await page.waitForFunction((l) => document.querySelector(".hero").dataset.active !== l, start.label, { timeout: 9000 });
  await page.waitForTimeout(1700);
  const timed = await read();
  for (const k of ["name", "cta", "nav", "glow"]) assert(timed[k] !== start[k], `${k} kept ${start[k]} when the artwork changed by itself`);
  const seen = [];
  for (let i = 0; i < 7; i++) {
    await page.locator(".hero-rail button").nth(i).click();
    await page.waitForTimeout(1700);
    seen.push(await read());
  }
  for (const k of ["name", "cta", "nav", "glow"]) {
    const n = new Set(seen.map((s) => s[k])).size;
    assert(n === 7, `${k} shows ${n} different colours across 7 projects`);
  }
  await ctx.close();
});

await test("hero artwork is shown clearly, with a shadow behind the caption", async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { page, ctx } = await open({ viewport });
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => {
      const shade = getComputedStyle(document.querySelector(".hero__work"), "::before");
      return {
        art: +getComputedStyle(document.querySelector(".hero-slide.is-active img")).opacity,
        shade: shade.content !== "none" && (shade.backgroundImage !== "none" || shade.backgroundColor !== "rgba(0, 0, 0, 0)"),
        blurred: (shade.backdropFilter || "none") !== "none",
      };
    });
    assert(r.art >= 0.8, `${viewport.width}px: artwork is faded to ${r.art}`);
    assert(r.shade, `${viewport.width}px: no shadow behind the caption`);
    assert(!r.blurred, `${viewport.width}px: caption uses a live blur, which is slow on phones`);
    await ctx.close();
  }
});

await test("menu button stays inside the menu on narrow phones", async () => {
  for (const width of [320, 360, 390]) {
    const { page, ctx } = await open({ viewport: { width, height: 680 } });
    const r = await page.evaluate(() => {
      const right = (s) => document.querySelector(s).getBoundingClientRect().right;
      return { pill: right(".site-nav__pill"), cta: right(".site-nav__cta"), over: document.documentElement.scrollWidth - innerWidth };
    });
    assert(r.cta <= r.pill, `${width}px: button ends ${Math.round(r.cta - r.pill)}px outside the menu`);
    assert(r.over <= 0, `${width}px: page scrolls sideways by ${r.over}px`);
    await ctx.close();
  }
});

await test("glow drifts, and stays still under reduced motion", async () => {
  const name = (page) => page.$eval(".hero-glow", (g) => getComputedStyle(g).animationName);
  let { page, ctx } = await open();
  assert(await name(page) !== "none", "glow is not moving");
  await ctx.close();
  ({ page, ctx } = await open({ reducedMotion: "reduce" }));
  assert(await name(page) === "none", "glow should be still under reduced motion");
  await ctx.close();
});

await test("no page errors on desktop", async () => {
  const { ctx, errors } = await open();
  assert(errors.length === 0, errors.join(" | "));
  await ctx.close();
});

await test("no sideways scrolling on a phone", async () => {
  const { page, ctx } = await open({ viewport: { width: 390, height: 844 } });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(over <= 0, `page is ${over}px wider than the phone`);
  await ctx.close();
});

await test("pull to refresh blurs and dims the page, then refreshes", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(URL_, { waitUntil: "load" });
  await page.waitForTimeout(300);
  const touch = (type, y) => page.evaluate(([type, y]) => {
    const t = new Touch({ identifier: 1, target: document.body, clientX: 200, clientY: y });
    document.dispatchEvent(new TouchEvent(type, { touches: type === "touchend" ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true }));
  }, [type, y]);
  assert(await page.$eval("html", (h) => getComputedStyle(h).overscrollBehaviorY) === "none", "browser's own pull to refresh is not switched off");
  await touch("touchstart", 120);
  await touch("touchmove", 260);
  await touch("touchmove", 420);
  const veil = await page.$eval(".ptr__veil", (v) => ({ o: +getComputedStyle(v).opacity, f: getComputedStyle(v).backdropFilter }));
  assert(veil.o > 0.3, `veil opacity ${veil.o} is too low to dim the page`);
  assert(/blur/.test(veil.f), "veil does not blur the page");
  assert(await page.$eval(".ptr", (p) => p.classList.contains("is-armed")), "indicator does not show it is ready to refresh");
  await page.evaluate(() => document.addEventListener("ptr:refresh", (e) => { e.preventDefault(); window.__refreshed = true; }));
  await touch("touchend", 420);
  await page.waitForTimeout(900);
  assert(await page.evaluate(() => window.__refreshed === true), "releasing did not refresh");
  await ctx.close();
});

await test("design projects start folded into strips", async () => {
  const { page, ctx } = await open();
  const posters = await page.$$eval(".poster", (ps) => ps.map((p) => ({
    h: p.getBoundingClientRect().height,
    exp: p.querySelector(".fold__bar")?.getAttribute("aria-expanded"),
  })));
  assert(posters.length === 7, `expected 7 projects, found ${posters.length}`);
  for (const [i, p] of posters.entries()) {
    assert(p.exp === "false", `project ${i + 1} has no closed strip`);
    assert(p.h < 230, `project ${i + 1} is ${Math.round(p.h)}px tall while folded`);
  }
  await ctx.close();
});

await test("clicking a project strip opens it", async () => {
  const { page, ctx } = await open({ reducedMotion: "reduce" });
  const bar = page.locator("#project-henstone .fold__bar");
  await bar.click();
  await page.waitForTimeout(200);
  assert(await bar.getAttribute("aria-expanded") === "true", "strip did not report open");
  const h = await page.$eval("#project-henstone", (p) => p.getBoundingClientRect().height);
  assert(h > 400, `opened project is only ${Math.round(h)}px tall`);
  await ctx.close();
});

await test("opened project headings sit on one line on tablets and desktops, and stay large on phones", async () => {
  for (const width of [320, 390, 601, 768, 1024, 1440, 1920]) {
    const { page, ctx } = await open({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    await page.evaluate(() => document.fonts.ready);
    const names = await page.$$eval(".poster__name", (hs) => hs.map((h) => {
      const range = document.createRange();
      range.selectNodeContents(h);
      return {
        text: h.textContent,
        size: parseFloat(getComputedStyle(h).fontSize),
        lines: Math.round(h.offsetHeight / parseFloat(getComputedStyle(h).lineHeight)),
        spill: range.getBoundingClientRect().right - h.parentElement.getBoundingClientRect().right,
      };
    }));
    assert(names.length === 7, `expected 7 headings, found ${names.length}`);
    for (const n of names) {
      if (width <= 600) assert(n.size === 48 && n.lines > 1, `"${n.text}" is ${n.size}px on ${n.lines} line(s) at ${width}px, not the large stacked heading`);
      else assert(n.lines === 1, `"${n.text}" takes ${n.lines} lines at ${width}px`);
      assert(n.spill <= 0, `"${n.text}" runs ${Math.round(n.spill)}px past the edge at ${width}px`);
    }
    await ctx.close();
  }
});

await test("Ravens Perch shows the raven logo, then the homepage, then the coffee beans", async () => {
  for (const width of [390, 1024, 1440]) {
    const { page, ctx } = await open({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    await page.click("#project-ravens-perch .fold__bar");
    await page.waitForTimeout(300);
    const [logo, site, beans, ...rest] = await page.$$eval("#project-ravens-perch .poster__work img", async (is) => {
      await Promise.all(is.map((i) => { i.loading = "eager"; return i.decode(); }));
      return is.map((i) => {
        const b = i.getBoundingClientRect();
        return { src: i.getAttribute("src"), top: b.top, bottom: b.bottom, left: b.left, right: b.right, ratio: b.width / b.height, natural: i.naturalWidth / i.naturalHeight };
      });
    });
    assert(rest.length === 0 && /perch-2/.test(logo.src) && /perch-3/.test(site.src) && /perch-1/.test(beans.src), `wrong images or order at ${width}px`);
    assert(Math.abs(site.ratio - site.natural) < 0.02, `homepage is cropped at ${width}px (${site.ratio.toFixed(2)} against ${site.natural.toFixed(2)})`);
    if (width > 900) {
      assert(site.left > logo.right && beans.top > logo.bottom && Math.abs(beans.left - logo.left) < 1, `homepage should sit beside the stacked logo and beans at ${width}px`);
      assert(Math.abs(site.top - logo.top) < 1.5 && Math.abs(site.bottom - beans.bottom) < 1.5, `edges do not line up at ${width}px`);
    } else {
      assert(site.top > logo.bottom && beans.top > site.bottom, "images should stack in order on a phone");
    }
    await ctx.close();
  }
});

// How much of each project image shows: 0 is fully masked, 1 is fully drawn.
const shown = (page, id) => page.$$eval(`#${id} .poster__work img`, (is) => is.map((i) => {
  const cs = getComputedStyle(i);
  if (cs.opacity === "0") return 0;
  if (cs.clipPath === "none") return 1;
  const box = i.getBoundingClientRect();
  const m = cs.clipPath.match(/inset\((.*)\)/)[1].match(/calc\([^)]*\)|\S+/g);
  const bottom = m[2] ?? m[0];
  const pct = +(bottom.match(/(-?[\d.]+)%/)?.[1] ?? 0), px = +(bottom.match(/([+-]?\s*[\d.]+)px/)?.[1].replace(/\s/g, "") ?? 0);
  return Math.max(0, Math.min(1, 1 - pct / 100 - px / box.height));
}));
const scrollTo = (page, sel, gap) => page.evaluate(([sel, gap]) => {
  const y = document.querySelector(sel).getBoundingClientRect().top + scrollY - gap + (window.lift ? window.lift.ahead(document.querySelector(sel)) : 0);
  window.lenis ? window.lenis.scrollTo(y, { immediate: true }) : window.scrollTo(0, y);
}, [sel, gap]);

await test("project images are revealed when the project opens, every time it opens", async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { page, ctx, errors } = await open({ viewport });
    await scrollTo(page, "#project-paypal", 200);
    await page.waitForTimeout(2500); // long enough for anything tied to the closed strip to finish
    for (const time of ["first", "second"]) {
      await page.click("#project-paypal .fold__bar");
      const start = (await shown(page, "project-paypal"))[0];
      assert(start < 0.1, `${viewport.width}px, ${time} opening: image was already ${Math.round(start * 100)}% shown`);
      await page.waitForTimeout(2400);
      const end = (await shown(page, "project-paypal"))[0];
      assert(end === 1, `${viewport.width}px, ${time} opening: image stopped at ${Math.round(end * 100)}%`);
      await page.click("#project-paypal .fold__bar");
      await page.waitForTimeout(1300);
    }
    assert(!errors.length, errors.join(" | "));
    await ctx.close();
  }
});

await test("side-by-side project images stay level while the page moves", async () => {
  const { page, ctx } = await open();
  await scrollTo(page, "#project-ravens-perch", 200);
  await page.click("#project-ravens-perch .fold__bar");
  await page.waitForTimeout(2400);
  for (const gap of [600, 100, -200]) {
    await scrollTo(page, "#project-ravens-perch .poster__work", gap);
    await page.waitForTimeout(200);
    const [logo, site] = await page.$$eval("#project-ravens-perch .poster__work img", (is) => is.map((i) => i.getBoundingClientRect().top));
    assert(Math.abs(logo - site) < 1.5, `tops are ${Math.round(Math.abs(logo - site))}px apart`);
  }
  await ctx.close();
});

await test("project heading, text and number play when the project opens, every time it opens", async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { page, ctx, errors } = await open({ viewport });
    const id = "#project-shine-dental";
    const read = () => page.$eval(id, (p) => {
      const op = (s) => +getComputedStyle(p.querySelector(s)).opacity;
      const txt = p.querySelector(".poster__statTxt");
      return { name: op(".poster__name"), meta: op(".poster__meta"), stat: op(".poster__stat"), foot: op(".poster__foot > div"), num: parseInt(p.querySelector(".poster__statNum").textContent, 10), x: Math.round(txt.getBoundingClientRect().left) };
    });
    await scrollTo(page, id, 200);
    await page.waitForTimeout(2500);
    for (const time of ["first", "second"]) {
      const at = `${viewport.width}px, ${time} opening`;
      await page.click(`${id} .fold__bar`);
      const a = await read();
      for (const k of ["name", "meta", "stat", "foot"]) assert(a[k] < 0.3, `${at}: ${k} was already showing (${a[k]})`);
      assert(a.num < 5, `${at}: number had already counted to ${a.num}`);
      await page.waitForTimeout(2600);
      const b = await read();
      for (const k of ["name", "meta", "stat"]) assert(b[k] === 1, `${at}: ${k} stopped at ${b[k]}`);
      assert(b.num === 25, `${at}: number stopped at ${b.num}`);
      assert(a.x === b.x, `${at}: counting pushed the text beside it from ${a.x} to ${b.x}px`);
      if (viewport.width < 900) assert(b.foot === 0, `${at}: details at the foot did not wait to be scrolled to`);
      await scrollTo(page, `${id} .poster__foot`, 400);
      await page.waitForTimeout(1200);
      assert((await read()).foot === 1, `${at}: details at the foot never appeared`);
      await scrollTo(page, id, 100);
      await page.click(`${id} .fold__bar`);
      await page.waitForTimeout(1300);
    }
    assert(!errors.length, errors.join(" | "));
    await ctx.close();
  }
});

await test("project heading, text and number are simply there under reduced motion", async () => {
  const { page, ctx } = await open({ reducedMotion: "reduce" });
  await page.click("#project-shine-dental .fold__bar");
  const r = await page.$eval("#project-shine-dental", (p) => ({ num: p.querySelector(".poster__statNum").textContent, ops: [".poster__name", ".poster__stat", ".poster__foot > div"].map((s) => getComputedStyle(p.querySelector(s)).opacity) }));
  assert(r.num === "+25%" && r.ops.every((o) => o === "1"), JSON.stringify(r));
  await ctx.close();
});

await test("About numbers count up when About is opened and they are in view", async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { page, ctx, errors } = await open({ viewport });
    const read = () => page.$$eval("#about [data-count]", (ns) => ns.map((n) => n.textContent).join());
    await scrollTo(page, "#about", 200);
    await page.waitForTimeout(2300);
    for (const time of ["first", "second"]) {
      const at = `${viewport.width}px, ${time} opening`;
      await page.click("#about .fold__bar");
      assert(await read() === "0+,0%,0%", `${at}: numbers started at ${await read()}`);
      await page.waitForTimeout(1500); // the opening scroll finishes first
      await scrollTo(page, "#about .about__stats", 400);
      await page.waitForTimeout(2300);
      assert(await read() === "20+,60%,40%", `${at}: numbers stopped at ${await read()}`);
      await scrollTo(page, "#about", 120);
      await page.click("#about .fold__bar");
      await page.waitForTimeout(1000);
    }
    assert(!errors.length, errors.join(" | "));
    await ctx.close();
  }
  const { page, ctx } = await open({ reducedMotion: "reduce" });
  await page.click("#about .fold__bar");
  assert(await page.$$eval("#about [data-count]", (ns) => ns.map((n) => n.textContent).join()) === "20+,60%,40%", "numbers are not final under reduced motion");
  await ctx.close();
});

await test("phone: images further down wait until they are scrolled to", async () => {
  const { page, ctx } = await open({ viewport: { width: 390, height: 844 } });
  await scrollTo(page, "#project-ravens-perch", 200);
  await page.click("#project-ravens-perch .fold__bar");
  await page.waitForTimeout(2400);
  const before = await shown(page, "project-ravens-perch");
  assert(before[0] === 1 && before[2] < 0.1, `on opening, images show ${before}`);
  await scrollTo(page, "#project-ravens-perch .poster__foot", 700);
  await page.waitForTimeout(2400);
  const after = await shown(page, "project-ravens-perch");
  assert(after.every((v) => v === 1), `after scrolling, images show ${after}`);
  await ctx.close();
});

await test("project images are simply there under reduced motion, and on a direct link", async () => {
  const { page, ctx } = await open({ reducedMotion: "reduce" });
  await page.click("#project-paypal .fold__bar");
  assert((await shown(page, "project-paypal")).every((v) => v === 1), "images are masked under reduced motion");
  await ctx.close();
  const direct = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await direct.goto(URL_ + "#project-paypal", { waitUntil: "load" });
  await scrollTo(direct, "#project-paypal", 0);
  await direct.waitForTimeout(2600);
  assert((await shown(direct, "project-paypal")).every((v) => v === 1), "images stay masked on a direct link");
  await direct.close();
});

await test("opening a second project closes the first", async () => {
  const { page, ctx } = await open({ reducedMotion: "reduce" });
  await page.click("#project-roberts .fold__bar");
  await page.waitForTimeout(200);
  const bar = page.locator("#project-shine-dental .fold__bar");
  await bar.scrollIntoViewIfNeeded();
  await bar.click();
  await page.waitForTimeout(300);
  assert(await page.getAttribute("#project-roberts .fold__bar", "aria-expanded") === "false", "first project stayed open");
  assert(await bar.getAttribute("aria-expanded") === "true", "second project did not open");
  await ctx.close();
});

await test("an opened section scrolls to the top of the screen", async () => {
  const { page, ctx } = await open({ reducedMotion: "reduce" });
  for (const sel of ["#project-henstone", "#project-broken-spark", "#about"]) {
    await page.locator(`${sel} .fold__bar`).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 200));
    await page.click(`${sel} .fold__bar`);
    await page.waitForTimeout(400);
    const top = await page.$eval(sel, (s) => s.getBoundingClientRect().top);
    assert(top > -2 && top < 110, `${sel} opened with its top at ${Math.round(top)}px`);
  }
  await ctx.close();
});

// Scrolls until the section before `name` has lifted `share` of a screen
const liftTo = async (page, name, share) => {
  await page.evaluate(([name, share]) => {
    const y = document.querySelector(`.lift--${name}`).getBoundingClientRect().top + scrollY + innerHeight * share;
    window.lenis ? window.lenis.scrollTo(y, { immediate: true, force: true }) : window.scrollTo(0, y);
  }, [name, share]);
  await page.waitForTimeout(300);
};

await test("each section lifts away in solid layers, with the next one held still underneath", async () => {
  const bad = [];
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const { page, ctx } = await open({ viewport });
    for (const [name, prev] of [["audit", "hero"], ["build", "audit"], ["design", "build"], ["contact", "design"]]) {
      const at = `${viewport.width}px ${name}`;
      const seen = [];
      for (const share of [0.25, 0.75]) {
        await liftTo(page, name, share);
        seen.push(await page.evaluate(([name, prev]) => {
          const box = (s) => document.querySelector(s).getBoundingClientRect();
          return { under: box(`.lift--${name} .lift__sheet`).top, body: box(`.lift--${name} .lift__body`).top, edge: box(`.lift--${prev} .lift__sheet`).bottom / innerHeight, back: box(`.lift--${prev} .lift__back`).bottom / innerHeight };
        }, [name, prev]));
      }
      const [a, b] = seen;
      if (Math.abs(a.under) > 1 || Math.abs(b.under) > 1) bad.push(`${at}: sheet underneath moved to ${Math.round(a.under)} then ${Math.round(b.under)}px`);
      if (Math.abs(a.edge - 0.75) > 0.02 || Math.abs(b.edge - 0.25) > 0.02) bad.push(`${at}: edge at ${a.edge.toFixed(2)} then ${b.edge.toFixed(2)}`);
      if (a.back - a.edge < 0.03 || b.back - b.edge < 0.03) bad.push(`${at}: backing sheet does not trail behind`);
      if (!(a.body > b.body && b.body > 0)) bad.push(`${at}: contents do not rise`);
      // Solid all the way into the corners: a hole shows as a see-through pixel
      const holes = await page.evaluate(async (png) => {
        const img = await createImageBitmap(await (await fetch(png)).blob());
        const c = new OffscreenCanvas(img.width, img.height).getContext("2d");
        c.drawImage(img, 0, 0);
        return c.getImageData(0, 0, img.width, img.height).data.filter((v, i) => i % 4 === 3 && v < 255).length;
      }, `data:image/png;base64,${(await page.screenshot()).toString("base64")}`);
      if (holes) bad.push(`${at}: ${holes} see-through pixels`);
      // The backing sheet has tucked away before the edge reaches the menu
      await liftTo(page, name, 0.88);
      const tucked = await page.$eval(`.lift--${prev} .lift__back`, (el) => el.getBoundingClientRect().bottom - el.parentElement.querySelector(".lift__sheet").getBoundingClientRect().bottom);
      if (tucked > 2) bad.push(`${at}: ${Math.round(tucked)}px of the backing sheet is left behind the menu`);
      // The heading is the first thing seen, not the last
      await liftTo(page, name, 0.62);
      const head = await page.evaluate((name) => { const h = document.querySelector(`.lift--${name} :is(h2, .statement__text)`).getBoundingClientRect(); return h.bottom / innerHeight; }, name);
      if (head < 0.38) bad.push(`${at}: heading is still hidden when most of the section shows`);
    }
    const gradients = await page.$$eval(".lift__sheet, .lift__back", (els) => els.filter((e) => getComputedStyle(e).backgroundImage !== "none").length);
    if (gradients) bad.push(`${gradients} layers use a gradient`);
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) bad.push(`${viewport.width}px: page scrolls sideways`);
    await ctx.close();
  }
  assert(bad.length === 0, bad.join("; "));
});

// iPhones run page scripts about 15 times a second during a scroll, so anything a
// script moves judders. With scripts stopped, the layers must still keep up.
await test("the layers move with the scroll itself, not with a script, and never jump", async () => {
  const bad = [];
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const { page, ctx } = await open({ viewport });
    await page.evaluate(() => { window.lenis.destroy(); window.frame = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = () => 0; });
    await page.waitForTimeout(100);
    for (const [name, prev] of [["audit", "hero"], ["build", "audit"], ["design", "build"], ["contact", "design"]]) {
      const steps = await page.evaluate(async ([name, prev]) => {
        const top = (s) => document.querySelector(s).getBoundingClientRect().top;
        const start = top(`.lift--${name}`) + scrollY, out = [];
        for (let y = Math.max(-60, -start); y < innerHeight; y += 20) {
          scrollTo({ top: start + y, behavior: "instant" });
          await new Promise((r) => frame(() => frame(() => frame(r))));
          out.push({ body: top(`.lift--${name} .lift__body`), back: document.querySelector(`.lift--${prev} .lift__back`).getBoundingClientRect().bottom });
        }
        return out;
      }, [name, prev]);
      const moves = steps.slice(1).map((s, i) => ({ body: steps[i].body - s.body, back: steps[i].back - s.back }));
      // The page moves 20px a step: contents rise a little slower, the backing sheet up to a third off that
      if (moves.some((m) => m.body < 13 || m.body > 21)) bad.push(`${viewport.width}px ${name}: contents moved ${Math.round(Math.min(...moves.map((m) => m.body)))} to ${Math.round(Math.max(...moves.map((m) => m.body)))}px a step`);
      if (moves.some((m) => m.back < 8 || m.back > 32)) bad.push(`${viewport.width}px ${name}: backing sheet moved ${Math.round(Math.min(...moves.map((m) => m.back)))} to ${Math.round(Math.max(...moves.map((m) => m.back)))}px a step`);
    }
    await ctx.close();
  }
  assert(bad.length === 0, bad.join("; "));
});

await test("menu links land on each heading, clear of the menu, from above and from below", async () => {
  const bad = [];
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    for (const reducedMotion of ["no-preference", "reduce"]) {
      const { page, ctx } = await open({ viewport, reducedMotion });
      for (const id of ["audit", "work", "build", "contact", "audit"]) {
        await page.click(`.site-nav a[href="#${id}"]`);
        await page.waitForTimeout(reducedMotion === "reduce" ? 300 : 1800);
        const r = await page.evaluate((id) => ({ y: document.querySelector(`#${id} .eyebrow`).getBoundingClientRect().top, menu: document.querySelector(".site-nav__pill").getBoundingClientRect().bottom, seen: window.lift.top(document.querySelector(`#${id}`)) }), id);
        if (r.y < r.menu + 4 || r.y > viewport.height * 0.45 || r.seen > 100) bad.push(`${viewport.width}px ${reducedMotion}: ${id} heading at ${Math.round(r.y)}px`);
      }
      await ctx.close();
    }
  }
  assert(bad.length === 0, bad.join("; "));
});

// iPhones show the page behind the clock too, about 60px above where the page
// thinks the screen starts, so a finished section must be clear of that strip.
await test("phone: nothing of the last section is left behind the clock", async () => {
  const { page, ctx } = await open({ viewport: { width: 390, height: 844 } });
  const bad = [];
  for (const [id, name, prev] of [["audit", "audit", "hero"], ["build", "build", "audit"], ["contact", "contact", "design"]]) {
    await page.click(`.site-nav a[href="#${id}"]`);
    await page.waitForTimeout(1800);
    const r = await page.evaluate(([name, prev]) => {
      const sheet = document.querySelector(`.lift--${name} .lift__sheet`), old = document.querySelector(`.lift--${prev}`);
      const s = getComputedStyle(sheet);
      return { left: old.querySelector(".lift__sheet").getBoundingClientRect().bottom, back: old.querySelector(".lift__back").getBoundingClientRect().bottom, fill: s.backgroundColor, above: s.boxShadow };
    }, [name, prev]);
    if (r.left > -100) bad.push(`${name}: the section before still reaches ${Math.round(r.left)}px`);
    if (r.back > r.left) bad.push(`${name}: backing sheet is still there`);
    if (!r.above.startsWith(r.fill)) bad.push(`${name}: the strip above is ${r.above}, not ${r.fill}`);
  }
  await page.evaluate(() => window.lenis.scrollTo(document.documentElement.scrollHeight, { immediate: true, force: true }));
  await page.waitForTimeout(300);
  const end = await page.$eval(".lift--design .lift__sheet", (e) => e.getBoundingClientRect().bottom);
  if (end > -100) bad.push(`foot of the page: the section before still reaches ${Math.round(end)}px`);
  assert(bad.length === 0, bad.join("; "));
  await ctx.close();
});

await test("a link to the page with #build opens on Build", async () => {
  const { page, ctx } = await open({ viewport: { width: 390, height: 844 } });
  await page.goto(URL_ + "?x#build", { waitUntil: "load" });
  await page.waitForTimeout(900);
  const y = await page.$eval("#build .eyebrow", (e) => e.getBoundingClientRect().top);
  assert(y > 60 && y < 300 && await page.evaluate(() => window.lift.top(document.querySelector("#build")) < 5), `Build heading at ${Math.round(y)}px`);
  await ctx.close();
});

await test("tabbing never lands on something still covered", async () => {
  const { page, ctx } = await open({ reducedMotion: "reduce" });
  const hidden = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => { const e = document.activeElement; return { name: e.textContent.trim().slice(0, 30), covered: !!e.closest("main") && window.lift.top(e) > e.getBoundingClientRect().bottom }; });
    if (r.covered) hidden.push(r.name);
  }
  assert(hidden.length === 0, `covered when focused: ${hidden.join(", ")}`);
  await ctx.close();
});

await test("layers keep still under reduced motion, and the page still uncovers", async () => {
  const { page, ctx } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await liftTo(page, "audit", 0.5);
  const r = await page.evaluate(() => ({ moved: document.querySelector(".lift--audit .lift__body").getBoundingClientRect().top, under: document.querySelector(".lift--audit .lift__sheet").getBoundingClientRect().top }));
  assert(Math.abs(r.moved) < 1 && Math.abs(r.under) < 1, `contents at ${r.moved}px, sheet at ${r.under}px`);
  await ctx.close();
});

await test("each Build icon sits on the same line as its title", async () => {
  const bad = [];
  for (const width of [320, 390, 820, 1000, 1440]) {
    const { page, ctx } = await open({ viewport: { width, height: 850 } });
    const off = await page.evaluate(() => [...document.querySelectorAll(".steps li, .service")].flatMap((li) => {
      const icon = li.querySelector(".icon, svg").getBoundingClientRect(), title = li.querySelector("span, h3");
      const range = document.createRange(); range.selectNodeContents(title);
      const first = range.getClientRects()[0], gap = Math.abs((icon.top + icon.bottom) / 2 - (first.top + first.bottom) / 2);
      return gap < 14 && icon.right <= first.left ? [] : [`${title.textContent} (${Math.round(gap)}px)`];
    }));
    if (off.length) bad.push(`${width}px: ${off.join(", ")}`);
    await ctx.close();
  }
  assert(bad.length === 0, bad.join("; "));
});

// Chromium leaves out the rules meant for iPhones; this switches them on
const asIphone = async (page) => {
  const css = await page.evaluate(() => [...document.styleSheets].filter((s) => s.href && s.href.startsWith(location.origin)).flatMap((s) => [...s.cssRules]).filter((r) => r instanceof CSSSupportsRule && r.conditionText.includes("touch-callout")).map((r) => [...r.cssRules].map((x) => x.cssText).join("")).join(""));
  assert(css.includes("site-footer"), "iPhone rules not found");
  await page.addStyleTag({ content: css });
  await page.waitForTimeout(500); // the smooth scroller re-measures the page
};

// Measured on Nic's phone: the expanded toolbar covers about 56px of the page there
await test("iPhone: the footer sits clear of Safari's toolbar at the bottom of the page", async () => {
  for (const [width, height] of [[320, 568], [402, 760], [402, 860]]) {
    const { page, ctx } = await open({ viewport: { width, height } });
    await asIphone(page);
    await page.evaluate(() => window.lenis.scrollTo(document.documentElement.scrollHeight * 2, { immediate: true, force: true }));
    await page.waitForTimeout(400);
    const room = await page.evaluate(() => innerHeight - Math.max(...[...document.querySelectorAll(".site-footer span")].map((e) => e.getBoundingClientRect().bottom)));
    assert(room >= 56 + 24 && room < 160, `${width}x${height}: footer text ends ${Math.round(room)}px above the bottom`);
    await ctx.close();
  }
});

// Safari can change the screen height as its toolbar shrinks and grows. In a
// recording that threw the headline 20px up and down in the middle of a scroll.
await test("phone: the hero keeps still when the browser's toolbar shrinks and grows", async () => {
  const { page, ctx } = await open({ viewport: { width: 420, height: 760 }, isMobile: true });
  const spots = () => page.evaluate(() => [".hero__title", ".hero__cap-name", ".hero .btn--accent"].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top + scrollY)).join());
  const before = await spots();
  await page.setViewportSize({ width: 420, height: 800 });
  await page.waitForTimeout(500);
  assert(await spots() === before, `moved from ${before} to ${await spots()}`);
  // Turning the phone still fits the hero to the new screen
  await page.setViewportSize({ width: 800, height: 420 });
  await page.waitForTimeout(500);
  assert(await page.$eval(".hero", (h) => h.style.getPropertyValue("--svh")) === "420px", "hero does not refit when the phone turns");
  await ctx.close();
});

await test("the backing sheet can never show behind the headline", async () => {
  const { page, ctx } = await open({ viewport: { width: 420, height: 860 } });
  const r = await page.evaluate(() => ({ tall: document.querySelector(".lift--hero .lift__back").offsetHeight / innerHeight, own: getComputedStyle(document.querySelector(".lift--hero .lift__sheet")).willChange }));
  assert(r.tall < 0.2 && r.own === "transform", `backing sheet is ${Math.round(r.tall * 100)}% of the screen, hero layer "${r.own}"`);
  await ctx.close();
});

// One size for each kind of gap (css/spacing.css), measured on the page
await test("the same kind of gap is the same size in every section, project and About", async () => {
  const bad = [];
  for (const width of [390, 820, 1440]) {
    const { page, ctx } = await open({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const kinds = await page.evaluate(async (width) => {
      const all = (s) => [...document.querySelectorAll(s)], box = (e) => e.getBoundingClientRect(), out = {};
      const add = (kind, name, size) => (out[kind] ??= []).push([name, Math.round(size)]);
      const below = (kind, pairs) => pairs.forEach(([a, b]) => all(a).forEach((e, i) => add(kind, `${a} to ${b}`, box(all(b)[i]).top - box(e).bottom)));
      const phone = width < 700;
      add("section edge", "Audit top", box(all("#audit .eyebrow")[0]).top - box(all("#audit")[0]).top);
      add("section edge", "Build top", box(all("#build .eyebrow")[0]).top - box(all("#build")[0]).top);
      add("section edge", "statement top", box(all(".statement__text")[0]).top - box(all(".statement")[0]).top);
      for (const [s, last] of [["#audit", ".audit__how"], ["#build", ".build-cta"], [".statement", ".statement__text"]]) add("section edge", `${s} bottom`, box(all(s)[0]).bottom - box(all(last)[0]).bottom);
      below("part to part", [[".audit__show", ".audit__offer"], [".audit__offer", ".audit__how"], [".build__intro", ".services"], [".services", ".case"], [".case", ".steps"], [".steps", ".build-cta"]]);
      below("label to heading", [[".hero__label", ".hero__title"], ["#audit .eyebrow", ".audit__title"], ["#build .eyebrow", ".build__title"], [".case__kicker", ".case__title"], ["#work .eyebrow", "#work h2"], ["#contact .eyebrow", ".contact__title"]]);
      below("heading to paragraph to button", [[".hero__title", ".hero__sub"], [".hero__sub", ".hero__actions"], [".audit__lede", ".audit__key"], [".audit__price", ".audit__price + .btn"], [".case__title", ".case__title + p"], [".case__title + p", ".case__list"], [".build-cta__title", ".build-cta p"], [".build-cta p", ".build-cta .btn"], [".contact__title", ".contact__lede"], [".contact__lede", ".contact__links"]]);
      if (phone) below("heading to paragraph to button", [[".audit__title", ".audit__lede"], [".build__title", ".build__lede"], ["#work h2", ".section-head p:not(.eyebrow)"]]);
      below("title to text", [[".audit__how h3", ".audit__how p"], [".steps span", ".steps p"]]);
      if (phone) below("title to text", [[".service__name", ".service__desc"]]);
      for (const [row, title] of [[".audit__how li", "h3"], [".steps li", "span"], [".service", "h3"]]) for (const li of all(row)) {
        const text = document.createRange(); text.selectNodeContents(li.querySelector(title));
        add("icon to title", row, text.getClientRects()[0].left - box(li.querySelector("svg")).right);
        add("line to title", row, box(li.querySelector(title)).top - box(li).top - parseFloat(getComputedStyle(li).borderTopWidth));
      }
      const show = async (s) => { document.querySelector(`${s} .fold__bar`).click(); await new Promise((r) => setTimeout(r, 300)); };
      await show("#about");
      below("heading to paragraph to button", [[".about__lede", ".about__body"], [".about__body", ".about__stats"]]);
      below("label to heading", [[".skills-heading", ".skills-list"]]);
      below("title to text", [[".skills-list h4", ".skills-list p"], [".about__stats strong", ".about__stats span"]]);
      add("part to part", "About bottom", box(all(".about")[0]).bottom - box(all(".about__grid > div")[1]).bottom);
      for (const { id } of all(".poster")) {
        const s = `#${id}`; await show(s);
        below("label to heading", [[`${s} .poster__name`, `${s} .poster__meta`]]);
        below("heading to paragraph to button", [[`${s} .poster__meta`, `${s} .poster__stat`]]);
        below("part to part", [[`${s} .poster__stat`, `${s} .poster__work`], [`${s} .poster__work`, `${s} .poster__foot`]]);
        below("title to text", [[`${s} .poster__foot h4`, `${s} .poster__foot h4 + *`]]);
        add("part to part", `${s} bottom`, box(all(s)[0]).bottom - box(all(`${s} .poster__foot`)[0]).bottom);
      }
      return out;
    }, width);
    for (const [kind, gaps] of Object.entries(kinds)) {
      const sizes = gaps.map((g) => g[1]), usual = sizes.slice().sort((a, b) => a - b)[sizes.length >> 1];
      const odd = gaps.filter((g) => Math.abs(g[1] - usual) > 2);
      if (odd.length) bad.push(`${width}px ${kind} is ${usual}px but ${odd.map((g) => `${g[0]} is ${g[1]}`).join(", ")}`);
    }
    await ctx.close();
  }
  assert(bad.length === 0, bad.join("; "));
});

await test("Get in touch has no CV request link", async () => {
  const { page, ctx } = await open();
  assert(await page.locator("#contact a", { hasText: /CV/ }).count() === 0, "CV request link is still there");
  assert(await page.locator('#contact a[href="mailto:nic.designer@icloud.com"]').count() === 1, "email link is missing");
  await ctx.close();
});

await test("the WhatsApp name opens a chat, with a finger-sized target", async () => {
  const { page, ctx } = await open({ viewport: { width: 390, height: 844 } });
  const link = page.locator(".contact__handle a");
  assert(await link.textContent() === "@n1c84" && await link.getAttribute("href") === "https://wa.me/n1c84", "@n1c84 does not link to WhatsApp");
  assert((await link.boundingBox()).height >= 43.5, "WhatsApp link is too small to tap");
  await ctx.close();
});

await test("About starts folded, Get in touch stays open", async () => {
  const { page, ctx } = await open();
  assert(await page.getAttribute("#about .fold__bar", "aria-expanded") === "false", "About has no closed strip");
  const about = await page.$eval("#about", (s) => s.getBoundingClientRect().height);
  assert(about < 220, `About is ${Math.round(about)}px tall while folded`);
  assert(await page.locator("#contact .fold__bar").count() === 0, "Get in touch should not be folded");
  assert(await page.locator("#contact .contact__link").first().isVisible(), "Get in touch links are hidden");
  await ctx.close();
});

await browser.close();
server.close();
console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
