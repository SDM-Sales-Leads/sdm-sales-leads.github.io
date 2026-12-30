// SDM Sales Leads page cache. Source: login-shared/sw.js (Dec 2026).
// Opening the page: asks the tiny build.json first. Same version = the saved copy opens at once, nothing is downloaded again.
// New version = the new page is taken; if the line is slow the saved copy opens and the page shows its Reload bar when the new one is here.
// No user data is cached: only the page and its own files (their names change with their content). Off switch: publish a sw.js that unregisters.
const C = "sdm-page-v1", FILES = /^\/(assets\/[\w.-]+|login-scene\.js\?v=\w+)$/, WARM = true;
const PAGE = "/", BK = "/__build";
const isPage = (u) => u.origin === location.origin && (u.pathname === "/" || u.pathname === "/index.html");
const isFile = (u) => u.origin === location.origin && FILES.test(u.pathname + u.search);
const key = (u) => u.pathname + u.search;
const good = (r) => r && r.ok && r.status === 200 && !r.redirected;
const wait = (ms, v) => new Promise((ok) => setTimeout(() => ok(v), ms));
const build = () => fetch("/build.json?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.b) || "").catch(() => "");
const saved = async (c) => { const r = await c.match(BK); return r ? r.text() : ""; };
async function tidy(c, html) {
  let keep = html;
  if (WARM) { try { const j = await (await fetch("/build-files.json", { cache: "no-cache" })).text(); keep += j; } catch (e) { return; } }
  for (const k of await c.keys()) { const u = new URL(k.url); if (isFile(u) && !keep.includes(u.pathname.split("/").pop() + u.search)) await c.delete(k); }
}
async function take(c) {
  const res = await fetch(PAGE, { cache: "no-cache", credentials: "same-origin" });
  if (!good(res)) throw new Error("page " + res.status);
  const html = await res.clone().text(), m = /name="sdm-build" content="([^"]+)"/.exec(html);
  if (!m) throw new Error("no build");
  if (WARM) await Promise.all([...new Set(html.match(/(?:assets\/[\w.-]+\.(?:js|css)|login-scene\.js\?v=\w+)/g) || [])].map(async (f) => { const p = "/" + f; if (!(await c.match(p))) { const r = await fetch(p); if (!good(r)) throw new Error(p); await c.put(p, r); } }));
  await c.put(PAGE, res.clone()); await c.put(BK, new Response(m[1]));
  tidy(c, html).catch(() => {});
  return { res, b: m[1] };
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== C && /^(sid|sdm)-page/.test(k)) await caches.delete(k);
  await self.clients.claim();
  try { const c = await caches.open(C); const b = await build(); if (!b || (await saved(c)) !== b) await take(c); } catch (x) {}
})()));
self.addEventListener("message", (e) => {
  if (!e.data || e.data.sid !== "prepare") return;
  e.waitUntil((async () => {
    const c = await caches.open(C);
    // GitHub's servers can hand out the old page for a moment after a release: try a few times
    for (let i = 0; i < 5; i++) { try { if ((await saved(c)) === e.data.b || (await take(c)).b === e.data.b) break; } catch (x) {} await wait(4000); }
    if (e.ports[0]) e.ports[0].postMessage("ready");
  })());
});
self.addEventListener("fetch", (e) => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (isFile(u)) {
    e.respondWith((async () => { const c = await caches.open(C), hit = await c.match(key(u)); if (hit) return hit; const res = await fetch(r); if (good(res)) c.put(key(u), res.clone()).catch(() => {}); return res; })());
    return;
  }
  if (r.mode === "navigate" && isPage(u)) {
    e.respondWith((async () => {
      const c = await caches.open(C), hit = await c.match(PAGE);
      if (!hit) return take(c).then((x) => x.res).catch(() => fetch(r));
      const b = await Promise.race([build(), wait(2000, "")]);
      if (!b || b === (await saved(c))) return hit;               // same version, or no / very slow line: open at once
      const net = take(c).then((x) => x.res).catch(() => null); e.waitUntil(net);
      return (await Promise.race([net, wait(5000, null)])) || hit; // new version
    })());
  }
});
