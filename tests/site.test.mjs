// Browser checks for the Build & Design homepage.
// Run: cd tests && npm install && CHROME=/path/to/chrome npm test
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
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) { failures++; console.log(`FAIL ${name}\n     ${e.message}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, reducedMotion: opts.reducedMotion || "no-preference" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/fonts\.(googleapis|gstatic)/.test(m.text()) && errors.push(m.text()));
  await page.goto(URL_, { waitUntil: "load" });
  await page.waitForTimeout(400);
  return { page, ctx, errors };
}

await test("nav reads Build and Design, with no About link", async () => {
  const { page, ctx } = await open();
  const links = await page.$$eval(".site-nav__links a", (as) => as.map((a) => a.textContent.trim()));
  assert(JSON.stringify(links) === JSON.stringify(["Build", "Design"]), `nav links were ${JSON.stringify(links)}`);
  await ctx.close();
});

await test("hero has a Build door before a Design door", async () => {
  const { page, ctx } = await open();
  const doors = await page.$$eval(".hero [data-door]", (d) => d.map((x) => x.dataset.door));
  assert(JSON.stringify(doors) === JSON.stringify(["build", "design"]), `doors were ${JSON.stringify(doors)}`);
  await ctx.close();
});

await test("Build door CTA asks what eats your week and opens an email", async () => {
  const { page, ctx } = await open();
  const cta = page.locator('.hero [data-door="build"] a', { hasText: "Tell me what eats your week" });
  assert(await cta.count() === 1, "CTA not found in the Build door");
  assert((await cta.getAttribute("href")).startsWith("mailto:"), "CTA is not a mailto link");
  await ctx.close();
});

await test("Build section features the brand pack generator", async () => {
  const { page, ctx } = await open();
  const text = (await page.textContent("#build")) || "";
  assert(/brand pack generator/i.test(text), "#build missing or lacks the brand pack generator");
  await ctx.close();
});

await test("Build door takes the colour of the project on show", async () => {
  const { page, ctx } = await open();
  const accent = () => page.$eval(".hero", (h) => getComputedStyle(h).getPropertyValue("--build-accent").trim());
  const before = await accent();
  const buttons = page.locator(".hero-rail button");
  const current = await buttons.evaluateAll((bs) => bs.findIndex((b) => b.getAttribute("aria-current") === "true"));
  await buttons.nth((current + 1) % 7).click();
  await page.waitForTimeout(200);
  const after = await accent();
  assert(before !== after, `accent did not change (${before})`);
  const fluid = await page.$eval('[data-door="build"] .fluid', (c) => c.dataset.colour);
  assert(fluid && fluid.toLowerCase() === after.toLowerCase(), `fluid colour ${fluid} did not follow accent ${after}`);
  await ctx.close();
});

await test("fluid motion is running, and stops under reduced motion", async () => {
  let { page, ctx } = await open();
  assert(await page.$eval(".fluid", (c) => c.dataset.state) === "running", "fluid is not running");
  await ctx.close();
  ({ page, ctx } = await open({ reducedMotion: "reduce" }));
  assert(await page.$eval(".fluid", (c) => c.dataset.state) === "still", "fluid should be still under reduced motion");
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

await test("pipeline card labels what goes in and what comes out", async () => {
  const { page, ctx } = await open();
  for (const label of ["Goes in", "Comes out"]) {
    const el = page.locator(".pipeline", { hasText: label });
    assert(await el.count() === 1 && await page.getByText(label, { exact: true }).isVisible(), `"${label}" is not shown on the pipeline card`);
  }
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

await test("design projects start folded into slim strips", async () => {
  const { page, ctx } = await open();
  const posters = await page.$$eval(".poster", (ps) => ps.map((p) => ({
    h: p.getBoundingClientRect().height,
    exp: p.querySelector(".fold__bar")?.getAttribute("aria-expanded"),
  })));
  assert(posters.length === 7, `expected 7 projects, found ${posters.length}`);
  for (const [i, p] of posters.entries()) {
    assert(p.exp === "false", `project ${i + 1} has no closed strip`);
    assert(p.h < 160, `project ${i + 1} is ${Math.round(p.h)}px tall while folded`);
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

await test("a hero slide link opens its project", async () => {
  const { page, ctx } = await open({ reducedMotion: "reduce" });
  await page.evaluate(() => document.querySelector('.hero-slide[href="#project-paypal"]').click());
  await page.waitForTimeout(300);
  assert(await page.getAttribute("#project-paypal .fold__bar", "aria-expanded") === "true", "PayPal project did not open from the hero link");
  await ctx.close();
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

await test("Get in touch has no CV request link", async () => {
  const { page, ctx } = await open();
  assert(await page.locator("#contact a", { hasText: /CV/ }).count() === 0, "CV request link is still there");
  assert(await page.locator('#contact a[href="mailto:nic.designer@icloud.com"]').count() === 1, "email link is missing");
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
