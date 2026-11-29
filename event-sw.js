/* 주로월드3 서비스워커 v3
   - event.html을 열 때(새로고침 포함) 항상 서버에서 새로 받아요.
   - 서버(CDN)가 잠깐 옛 화면을 주면, event-ver.txt의 최신 번호와 비교해서
     새 화면이 나올 때까지 몇 번 더 다시 받아요. (그래도 안 되면 받은 것 중 가장 새 화면) */
const SW_V = 3;
self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const buildOf = t => { const m = t.match(/const EVT_BUILD="([0-9]+)"/); return m ? +m[1] : 0; };
const bust = (href, k) => { const u = new URL(href); u.searchParams.set(k, Date.now() + "" + Math.floor(Math.random() * 1e4)); return u.href; };

async function latestVer(base) {
  try {
    const r = await fetch(bust(new URL("event-ver.txt", base).href, "_"), { cache: "reload" });
    const m = (await r.text()).match(/([0-9]{9,})/);
    return m ? +m[1] : 0;
  } catch (e) { return 0; }
}

async function freshPage(req) {
  const url = new URL(req.url);
  const want = Math.max(+(url.searchParams.get("w") || 0), await latestVer(url.href));
  let best = null, bestB = -1;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(bust(url.href, "sw"), { cache: "reload", credentials: "same-origin" });
      if (r.ok) {
        const t = await r.text();
        const b = buildOf(t);
        if (b > bestB) { bestB = b; best = new Response(t, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }); }
        if (!want || b >= want) break;
      }
    } catch (e) {}
    await sleep(700 + i * 600);
  }
  return best || fetch(req);
}

self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url); if (u.origin !== location.origin) return;
  if (/\/event(\.html)?$/.test(u.pathname) && (r.mode === "navigate" || r.destination === "document")) {
    e.respondWith(freshPage(r).catch(() => fetch(r)));
  } else if (/\/event(\.html|-ver\.txt|\.webmanifest)$/.test(u.pathname)) {
    e.respondWith(fetch(u.href, { cache: "no-store" }).catch(() => fetch(r)));
  }
});
