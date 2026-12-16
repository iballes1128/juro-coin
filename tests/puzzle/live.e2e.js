/* 펫 퍼즐 x 주로월드 실제 서버(에뮬레이터) e2e.
   준비 (env.md): 에뮬레이터(database, auth) + 시험 사이트(mksite.py로 만든 site/, puzzle.html, puzzle/ 포함)를 띄우고 DB를 비운다.
   실행: node tests/puzzle/live.e2e.js   (DB를 비우고 시작한다)
   바꿀 수 있는 값 (환경 변수):
     SITE  시험 사이트 주소       (기본 http://127.0.0.1:8080)
     DB    RTDB 에뮬레이터 주소    (기본 http://127.0.0.1:9000)
     NS    RTDB 이름              (기본 demo-juro-default-rtdb)
     AUTH  Auth 에뮬레이터 주소    (기본 http://127.0.0.1:9099)
     RULES 규칙 파일              (기본 저장소의 database.rules.json)
     SHOT  스크린샷 폴더           (기본 os.tmpdir()/pz9)
   덮는 것 (task-9 Step 1):
     - standalone shows notice: puzzle.html을 바로 열거나 로그인 전 주로월드 안에서 열면 안내만, pz 저장 없음
     - 주로월드 로그인 → 펫 마을 🧩 펫탑 → 들어가기 → 스테이지 1 하트 30→29 → 성공 → DB players/<id>/pz/st/1
     - 닫기(✕)와 뒤로가기로 닫힘
     - 친구 칩: pz.top이 있는 다른 계정이 지도에 보임
     - 두 기기(같은 계정)에서 다른 스테이지를 깨고 저장 → 둘 다 남고 보석 합산
     - 관리자 "⚙️ 숫자 바로 바꾸기" PZ_REW~gem=7 → 다음 처음 깨기 보석 7
     - 플레이 기록: pz.lg(스테이지별 합계), pz.hs(최근 판) 저장 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const os = require("os");

const SITE = (process.env.SITE || "http://127.0.0.1:8080").replace(/\/$/, "");
const DB = (process.env.DB || "http://127.0.0.1:9000").replace(/\/$/, "");
const NS = process.env.NS || "demo-juro-default-rtdb";
const AUTH = (process.env.AUTH || "http://127.0.0.1:9099").replace(/\/$/, "");
const RULES = process.env.RULES || path.resolve(__dirname, "../../database.rules.json");
const SHOT = process.env.SHOT || path.join(os.tmpdir(), "pz9");
fs.mkdirSync(SHOT, { recursive: true });
/* 이 시험은 DB를 통째로 비운다: 에뮬레이터(내 컴퓨터) 주소가 아니면 아무것도 하지 않는다 */
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(DB) || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(AUTH)) { console.log("❌ DB/AUTH must be a local emulator: " + DB + " " + AUTH); process.exit(1); }

const HD = { Authorization: "Bearer owner" };
const dbGet = async p => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: HD })).json();
const dbPut = async (p, v) => { const r = await fetch(`${DB}/${p}.json?ns=${NS}`, { method: "PUT", headers: HD, body: JSON.stringify(v) }); if (!r.ok) throw new Error("PUT " + p + " " + r.status); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✅ " + name); }
  else { fail++; console.log("❌ " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); }
}
async function until(fn, ms = 10000, step = 200) {
  const t0 = Date.now(); let v;
  while (Date.now() - t0 < ms) { try { v = await fn(); if (v) return v; } catch (e) { } await sleep(step); }
  return v;
}

const HOOK = `
(() => { let fb;
  Object.defineProperty(window, 'firebase', { configurable: true, get(){ return fb; }, set(v){ fb = v;
    if (v && v.initializeApp && !v.__hooked) { v.__hooked = 1; const orig = v.initializeApp.bind(v);
      v.initializeApp = (cfg, ...a) => { const app = orig({ ...cfg, projectId: 'demo-juro', databaseURL: '${DB}/?ns=${NS}' }, ...a);
        try { v.auth().useEmulator('${AUTH}', { disableWarnings: true }); } catch (e) {}
        return app; }; } } });
  window.prompt = (msg, def) => { window.__prompts = (window.__prompts || []).concat([msg]); return window.__promptAnswer !== undefined ? window.__promptAnswer : def || null; };
  window.alert = m => { window.__alerts = (window.__alerts || []).concat([m]); };
})();`;

const fbCache = {};
async function newCtx(browser) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 } });
  await ctx.addInitScript(HOOK);
  await ctx.route(/^https:\/\//, r => r.abort());
  /* firebase compat 파일은 시험 사이트에 있는 것을 준다 */
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/(firebase-[a-z]+-compat\.js)/, async route => {
    const f = route.request().url().match(/(firebase-[a-z]+-compat\.js)/)[1];
    if (!fbCache[f]) fbCache[f] = await (await fetch(`${SITE}/${f}`)).text();
    route.fulfill({ body: fbCache[f], contentType: "text/javascript" });
  });
  return ctx;
}
async function open(ctx, page = "index.html") {
  const p = await ctx.newPage();
  p.__errs = [];
  p.on("pageerror", e => p.__errs.push(e.message));
  await p.goto(`${SITE}/${page}`, { waitUntil: "domcontentloaded" });
  return p;
}
const loaded = p => p.evaluate(() => !!(typeof me !== "undefined" && me && me._loaded)).catch(() => false);
async function signup(p, name, pin) {
  await p.waitForSelector("#auName", { timeout: 30000 });
  await p.click("#auNew"); await p.fill("#auName", name); await p.fill("#auPin", pin);
  await p.click("#auC1"); await p.fill("#auCp", "9999"); await p.click("#auOk");
  await until(() => loaded(p), 30000);
  await sleep(2500);
}
async function login(browser, name, pin) {
  const ctx = await newCtx(browser); const p = await open(ctx);
  await p.waitForSelector("#auName", { timeout: 30000 });
  if (await p.$("#auLog")) await p.click("#auLog");
  await p.fill("#auName", name); await p.fill("#auPin", pin);
  await Promise.all([p.waitForNavigation({ timeout: 15000 }).catch(() => { }), p.click("#auOk")]);
  await until(() => loaded(p), 30000);
  await sleep(2500);
  return { ctx, p };
}
/* 펫 마을 왼쪽 아래 🧩 펫탑 앞으로 옮기고 "들어가기"(petAct)를 누른 것과 같게 한다 (다른 창이 떠 있어도 됨) */
async function toTower(p) {
  return p.evaluate(() => { try { bridgeAll = true; } catch (e) { } fArea = 0; fp.x = PET_TOWER.x + PET_TOWER.w / 2; fp.y = VOFF() + PET_TOWER.y + PET_TOWER.h + 14; fp.tx = null; fCamY = camTY(); const L = petActLabel(); return { near: petNearTower(fp.x, vpy()), label: L && L[1], blk: petTowerBlk(PET_TOWER.x + PET_TOWER.w / 2, PET_TOWER.y + PET_TOWER.h - 10), walkIn: vilWalk(PET_TOWER.x + PET_TOWER.w / 2, VOFF() + PET_TOWER.y + PET_TOWER.h - 10), walkOut: vilWalk(fp.x, fp.y) }; });
}
async function openPuzzle(p) {
  await toTower(p);
  await p.evaluate(() => petAct());
  await p.waitForSelector("#pzOv iframe", { timeout: 5000 });
  const fr = await (await p.$("#pzOv iframe")).contentFrame();
  await fr.waitForFunction(() => window.PZMap && PZMap.ready === true, null, { timeout: 15000 });
  return fr;
}
async function startStage(fr, k) {
  await fr.evaluate(k => PZMap.open(k), k);
  await fr.waitForSelector("#pzGo", { timeout: 5000 });
  await fr.click("#pzGo");
  await fr.waitForFunction(k => window.Play && Play.G && Play.G.def.id === k, k, { timeout: 8000 });
}
/* 진짜로 시작한 판(Play.G)을 성공으로 끝낸다 (애니메이션으로 끝까지 두지 않는다) */
const winStage = (fr, stars) => fr.evaluate(s => { const G = Play.G; Play.onEnd("win", s, G); return G.def.id; }, stars);
const pzOf = id => dbGet(`players/${id}/pz`);

(async () => {
  const browser = await chromium.launch();
  try {
    /* 0. 빈 DB + 저장소 규칙 */
    await dbPut("", null);
    { const r = await fetch(`${DB}/.settings/rules.json?ns=${NS}`, { method: "PUT", headers: HD, body: fs.readFileSync(RULES, "utf8") }); ok(r.ok, "repo rules loaded into emulator", r.status); }

    /* 1. standalone shows notice */
    {
      const ctx = await newCtx(browser);
      const p = await open(ctx, "puzzle.html");
      await sleep(1500);
      const s = await p.evaluate(() => ({
        notice: getComputedStyle(document.getElementById("notice")).display !== "none",
        text: document.getElementById("notice").textContent.trim(),
        map: document.getElementById("map").classList.contains("on"),
        game: document.getElementById("game").classList.contains("on"),
        ready: !!(window.PZMap && PZMap.ready),
      }));
      ok(s.notice && s.text === "주로월드에서 열어주세요" && !s.map && !s.game && !s.ready, "standalone shows notice (puzzle.html opened directly)", s);
      await p.screenshot({ path: SHOT + "/standalone.png" });
      /* 주로월드 안이지만 아직 로그인 전 (me._loaded 없음): 메뉴는 막고, 억지로 iframe을 넣어도 안내만 */
      const q = await open(ctx);
      await q.waitForSelector("#auName", { timeout: 30000 });
      const pre = await q.evaluate(() => { pzOpen(); return { dock: !!document.getElementById("pzDock"), ov: !!document.getElementById("pzOv") }; });
      ok(!pre.dock && !pre.ov, "before login: no 펫 퍼즐 dock button, and opening does not show the overlay", pre);
      await q.evaluate(() => { const f = document.createElement("iframe"); f.id = "pzRaw"; f.src = "puzzle.html"; f.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:200000;border:0"; document.body.append(f); });
      const rf = await (await q.waitForSelector("#pzRaw")).contentFrame();
      await rf.waitForLoadState("load"); await sleep(1000);
      const s2 = await rf.evaluate(() => ({ notice: getComputedStyle(document.getElementById("notice")).display !== "none", ready: !!(window.PZMap && PZMap.ready) }));
      ok(s2.notice && !s2.ready, "inside 주로월드 before login: notice only", s2);
      const pl = await dbGet("players") || {};
      ok(!Object.values(pl).some(x => x && x.pz), "standalone: nothing saved to any players/*/pz", Object.keys(pl));
      await ctx.close();
    }

    /* 2. 친구 계정 (pz.top 13 → 14번 칸에 칩) */
    const ctxF = await newCtx(browser);
    const pf = await open(ctxF);
    await signup(pf, "퍼즐친구", "135135");
    const fid = await pf.evaluate(() => myId);
    await pf.evaluate(() => { me.pz = { top: 13, st: { 1: 3 } }; saveMe(); });
    ok((await until(async () => ((await pzOf(fid)) || {}).top === 13)) , "friend account saved pz.top=13 to DB");

    /* 3. 주로월드 로그인 → 메뉴 → 펫 퍼즐 */
    const ctxA = await newCtx(browser);
    const pa = await open(ctxA);
    await signup(pa, "퍼즐러", "246810");
    const id = await pa.evaluate(() => myId);
    ok(!!id && await loaded(pa), "player A signed up and loaded", id);
    await pa.evaluate(() => { const b = document.getElementById("spBg"); if (b) b.remove(); });
    const dock = await pa.evaluate(() => ({ pz: !!document.getElementById("pzDock"), txt: document.getElementById("dock").textContent }));
    ok(!dock.pz && !/퍼즐/.test(dock.txt), "menu dock has no 🧩 펫 퍼즐 button (펫탑으로만)", dock);
    await pa.evaluate(() => { const b = [...document.querySelectorAll("button")].find(b => /광장/.test(b.textContent) && b.offsetParent); if (b) b.click(); });
    await sleep(800);
    const tw = await toTower(pa);
    ok(tw.near && tw.label === "펫탑" && tw.blk && !tw.walkIn && tw.walkOut, "펫탑: near → label 펫탑, the tower blocks walking, the front is walkable", tw);
    await sleep(800);
    const ab = await pa.evaluate(() => { setFishBtn(); const b = document.getElementById("fishBtn"); return b ? { txt: b.textContent, dis: b.disabled, vis: !!b.offsetParent } : null; });
    ok(ab && /🧩 펫탑 들어가기/.test(ab.txt) && !ab.dis, "🧩 펫탑 들어가기 action button shows", ab);
    await pa.screenshot({ path: SHOT + "/pet-tower.png" });
    await pa.evaluate(() => { window.__noReload = 1; });
    let fr = await openPuzzle(pa);
    const ov = await pa.evaluate(() => { const o = document.getElementById("pzOv"), f = o && o.querySelector("iframe"); const cs = o && getComputedStyle(o); return { src: f && f.getAttribute("src"), build: typeof PZ_BUILD !== "undefined" ? PZ_BUILD : null, full: o && cs.position === "fixed" && o.offsetWidth >= innerWidth - 1 && o.offsetHeight >= innerHeight - 1, z: cs && +cs.zIndex, st: history.state }; });
    ok(ov.src === "puzzle.html?v=" + ov.build && !!ov.build, "overlay iframe src is puzzle.html?v=${PZ_BUILD}", ov);
    ok(ov.full && ov.z >= 100000, "overlay is full-screen on top (like raid)", ov);
    const res = await fr.evaluate(() => performance.getEntriesByType("resource").map(e => e.name.replace(location.origin + "/", "")).filter(n => /^puzzle\//.test(n)));
    const want = ["core.js", "meta.js", "art.js", "play.js", "map.js", "stages.json"].map(n => "puzzle/" + n + "?v=" + ov.build);
    ok(want.every(w => res.includes(w)) && !res.some(n => !/\?v=/.test(n)), "every puzzle/*.js and stages.json is loaded with ?v=PZ_BUILD", res);
    ok(ov.st && ov.st.pz, "opening pushes a history entry for back", ov.st);
    ok(await fr.evaluate(() => document.getElementById("map").classList.contains("on") && getComputedStyle(document.getElementById("notice")).display === "none"), "puzzle map shown inside 주로월드 (no notice)");
    ok((await fr.textContent("#hN")).trim() === "30", "hearts start at 30", await fr.textContent("#hN"));
    const chip = await fr.evaluate(() => [...document.querySelectorAll('.fr[data-k="14"]')].map(e => e.textContent));
    ok(chip.some(t => /퍼즐친구/.test(t)), "friend chip from real players data at stage 14", chip);
    ok(await fr.evaluate(() => ![...document.querySelectorAll(".fr")].some(e => /퍼즐러/.test(e.textContent))), "my own name is not a friend chip");
    // 🏆 순위: 실제 players 데이터에서 친구(14단계)와 나를 보여 준다
    await fr.click("#rankB");
    const rk = await fr.evaluate(() => [...document.querySelectorAll("#rkl .rk")].map(e => ({ t: e.textContent, mine: e.classList.contains("mine") })));
    ok(rk.some(x => /퍼즐친구/.test(x.t) && /14단계/.test(x.t)) && rk.filter(x => x.mine).length === 1 && rk.some(x => x.mine && /퍼즐러/.test(x.t)), "ranking from real players data shows friend at 14단계 and me", rk);
    await fr.evaluate(() => { document.getElementById("ov").style.display = "none"; });
    await pa.screenshot({ path: SHOT + "/map-in-juro.png" });
    await fr.evaluate(() => PZMap.scrollTo(14)); await sleep(300);
    await pa.screenshot({ path: SHOT + "/map-friend-chip.png" });

    /* 4. 스테이지 1: 하트 30→29, 성공 → DB */
    await startStage(fr, 1);
    ok(await fr.evaluate(() => PZM.hearts(PZH.me().pz, PZH.now()).n) === 29, "start stage 1: hearts 30 -> 29");
    const full1 = await until(async () => { const z = await pzOf(id); return z && z.full; });
    ok(full1 > Date.now() + 200000, "heart use saved to DB (pz.full ~ now+5min)", full1);
    await winStage(fr, 3);
    const z1 = await until(async () => { const z = await pzOf(id); return z && z.st && z.st[1] === 3 && z; });
    ok(z1 && z1.st[1] === 3, "DB players/<id>/pz/st/1 === 3", z1);
    ok(z1 && z1.top === 1 && z1.gem === 3, "DB pz.top 1, pz.gem 3 (first clear)", z1 && { top: z1.top, gem: z1.gem });
    await sleep(500);
    ok(/스테이지 1 성공/.test(await fr.textContent("#ovc")), "win popup shown");
    await fr.evaluate(() => document.getElementById("ov").style.display = "none");
    ok((await fr.textContent("#hN")).trim() === "29", "map heart bar shows 29", await fr.textContent("#hN"));

    /* 5. 닫기 ✕ 와 뒤로가기 */
    ok(await fr.evaluate(() => { const b = document.getElementById("pzClose"); return !!b && !!b.closest("#mapHd"); }), "map header has a ✕ close button");
    await fr.click("#pzClose");
    await until(() => pa.evaluate(() => !document.getElementById("pzOv")), 3000);
    ok(await pa.evaluate(() => !document.getElementById("pzOv")), "✕ closes the puzzle overlay");
    ok(await pa.evaluate(() => !(history.state && history.state.pz)), "✕ also pops the history entry", await pa.evaluate(() => history.state));
    fr = await openPuzzle(pa);
    await sleep(1500);
    ok(await pa.evaluate(() => !!document.getElementById("pzOv")), "reopened overlay is not closed by the earlier ✕'s fallback timer");
    await pa.goBack({ waitUntil: "commit", timeout: 3000 }).catch(() => { });
    await until(() => pa.evaluate(() => !document.getElementById("pzOv")), 3000);
    const bk = await pa.evaluate(() => ({ ov: !!document.getElementById("pzOv"), url: location.pathname, same: window.__noReload === 1, me: !!(me && me._loaded) }));
    ok(!bk.ov && /index\.html$/.test(bk.url) && bk.same && bk.me, "browser back closes the overlay and stays in 주로월드 (no reload)", bk);
    fr = await openPuzzle(pa);
    ok((await fr.textContent("#hN")).trim() === "29", "reopened puzzle keeps hearts 29");
    /* 닫힌 뒤에도 {pz:1} 칸이 남아 있으면(예: 대신 닫기 타이머) 다시 열 때 쌓지 않고 바꿔 쓴다 */
    const hl = await pa.evaluate(() => { const L0 = history.length; pzKill(); pzOpen(); return { L0, L1: history.length, st: history.state }; });
    ok(hl.L1 === hl.L0 && hl.st && hl.st.pz, "reopening over an existing {pz} entry does not pile up history", hl);
    fr = await (await pa.waitForSelector("#pzOv iframe")).contentFrame();
    await fr.waitForFunction(() => window.PZMap && PZMap.ready === true, null, { timeout: 15000 });

    /* 6. 스테이지 2를 별 1개로 (나중에 다른 기기가 별을 올린다) */
    await startStage(fr, 2);
    await winStage(fr, 1);
    const z2 = await until(async () => { const z = await pzOf(id); return z && z.st && z.st[2] === 1 && z; });
    ok(z2 && z2.top === 2 && z2.gem === 6, "stage 2 with 1 star: top 2, gem 6", z2 && { st: z2.st, top: z2.top, gem: z2.gem });

    /* 7. 두 기기 (같은 계정): B가 접속해 A를 끊는다. A는 끊긴 소식을 받기 전에 저장하는 경우를 흉내 낸다 */
    const B = await login(browser, "퍼즐러", "246810");
    if (await B.p.isVisible("#sessYes").catch(() => false)) {
      await Promise.all([B.p.waitForNavigation({ timeout: 15000 }).catch(() => { }), B.p.click("#sessYes")]);
      await until(() => loaded(B.p), 30000); await sleep(2500);
    }
    ok(await B.p.evaluate(() => myId) === id && await B.p.evaluate(() => !sessBlocked), "device B logged into the same account and is active");
    ok(await until(() => pa.evaluate(() => sessBlocked === true), 8000), "device A was told another device connected");
    const kick = await until(() => pa.evaluate(() => { const m = document.getElementById("sessMod"), r = m.getBoundingClientRect(), t = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !document.getElementById("pzOv") && getComputedStyle(m).display === "flex" && m.contains(t) && { ov: false, top: t.id || t.tagName }; }), 5000);
    ok(!!kick, "kicked device A: puzzle overlay closed and the kick modal is on top", kick);
    /* 아래는 저장 합치기 시험: A가 끊긴 소식을 받기 전에 (예전 상태로) 퍼즐을 하고 저장한 경우를 흉내 낸다 */
    await pa.evaluate(() => { sessBlocked = false; document.getElementById("sessMod").style.display = "none"; });
    fr = await openPuzzle(pa);
    const frB = await openPuzzle(B.p);
    ok((await frB.textContent("#hN")).trim() === "28", "device B sees the saved hearts (28)", await frB.textContent("#hN"));
    /* B: 스테이지 2 별 1 → 3 (보석 없음) */
    await startStage(frB, 2);
    await winStage(frB, 3);
    await until(async () => { const z = await pzOf(id); return z && z.st && z.st[2] === 3; });
    /* A (예전 상태): 스테이지 3 처음 깨기 (+3 보석) */
    ok(await pa.evaluate(() => window.__noReload === 1), "device A was not reloaded");
    await startStage(fr, 3);
    await winStage(fr, 3);
    const z3 = await until(async () => { const z = await pzOf(id); return z && z.st && z.st[2] === 3 && z.st[3] === 3 && z; }, 15000);
    ok(z3 && z3.st[1] === 3 && z3.st[2] === 3 && z3.st[3] === 3, "two devices: both stage results kept (st 1,2,3 = 3★)", z3 && z3.st);
    ok(z3 && z3.top === 3, "two devices: top is the larger (3)", z3 && z3.top);
    ok(z3 && z3.gem === 6 + 0 + 3, "two devices: gems added (6 + 0 + 3 = 9)", z3 && z3.gem);
    ok(await until(() => pa.evaluate(() => me.pz && me.pz.st && me.pz.st[2] === 3 && me.pz.gem === 9), 5000), "device A ends with the merged state too (both results, 9 gems)");

    /* 8. 관리자: ⚙️ 숫자 바로 바꾸기 PZ_REW~gem = 7 */
    const ctxC = await newCtx(browser);
    const pc = await open(ctxC);
    await signup(pc, "관리자씨", "999111");
    const uid = await pc.evaluate(() => myUid);
    await dbPut("admins/" + uid, true);
    await pc.reload(); await until(() => loaded(pc), 30000); await sleep(3000);
    ok(await pc.evaluate(() => isOwner === true), "admin account is owner");
    const opt = await pc.evaluate(() => { tuneUi(); return [...document.getElementById("tnKey").options].map(o => o.value).filter(v => /^PZ_REW~/.test(v)); });
    ok(opt.includes("PZ_REW~gem") && opt.includes("PZ_REW~star"), "⚙️ 숫자 바로 바꾸기 lists PZ_REW leaves", opt);
    await pc.evaluate(() => { const S = document.getElementById("tnKey"); S.value = "PZ_REW~gem"; document.getElementById("tnVal").value = "7"; document.getElementById("tnSet").click(); });
    ok(await until(async () => (await dbGet("market/tune/PZ_REW~gem")) === 7), "tune saved to market/tune/PZ_REW~gem = 7");
    ok(await until(() => frB.evaluate(() => PZH.rew().gem === 7), 8000), "puzzle (device B) sees PZ_REW.gem = 7 without reload");
    const g0 = ((await pzOf(id)) || {}).gem | 0;
    const star = await frB.evaluate(() => PZH.rew().star);
    await frB.evaluate(() => { document.getElementById("ov").style.display = "none"; });
    await startStage(frB, 4);
    await winStage(frB, 1);
    const z4 = await until(async () => { const z = await pzOf(id); return z && z.st && z.st[4] === 1 && z; });
    const gain = z4 ? z4.gem - g0 : null;
    ok(gain === 7, `next first clear gives the new base gem 7 (star ${star})`, { g0, gem: z4 && z4.gem, gain });
    ok(/보석\s*<b>7<\/b>/.test(await frB.evaluate(() => document.getElementById("ovc").innerHTML)), "win popup shows 💎 7", await frB.textContent("#ovc"));
    await B.p.screenshot({ path: SHOT + "/tuned-win.png" });
    /* 원래대로 */
    await pc.evaluate(() => { const S = document.getElementById("tnKey"); S.value = "PZ_REW~gem"; document.getElementById("tnDel").click(); });
    ok(await until(() => frB.evaluate(() => PZH.rew().gem === 3), 8000), "원래대로: PZ_REW.gem back to 3");

    /* 9. 게임 중 뒤로가기: 게임 안 "← 지도"와 같은 확인 창. 계속하기면 그대로, 나가기면 닫힘 */
    await frB.evaluate(() => { document.getElementById("ov").style.display = "none"; });
    await startStage(frB, 5);
    await frB.waitForFunction(() => !Play.busy, null, { timeout: 8000 });
    const L0 = await B.p.evaluate(() => history.length);
    await B.p.goBack({ waitUntil: "commit", timeout: 3000 }).catch(() => { });
    const c1 = await until(() => frB.evaluate(() => !!document.getElementById("pzLeave") && document.getElementById("ov").style.display === "flex" && document.getElementById("ovc").innerText), 5000);
    ok(/펫 퍼즐을 닫을까요/.test(c1 || "") && /하트는 돌려받지 못해요/.test(c1 || "") && /계속하기/.test(c1 || ""), "back mid-game asks to close the puzzle (heart warning)", c1);
    const s1 = await B.p.evaluate(() => ({ ov: !!document.getElementById("pzOv"), st: history.state, L: history.length }));
    ok(s1.ov && s1.st && s1.st.pz && s1.L === L0, "while asking: overlay kept and history entry re-pushed", { s1, L0 });
    await frB.click("#pzStay");
    await sleep(500);
    ok(await B.p.evaluate(() => !!document.getElementById("pzOv")) && await frB.evaluate(() => document.getElementById("game").classList.contains("on") && Play.G.def.id === 5 && !Play.G.over), "계속하기: still in the game");
    await B.p.screenshot({ path: SHOT + "/back-confirm-stay.png" });
    await B.p.goBack({ waitUntil: "commit", timeout: 3000 }).catch(() => { });
    await until(() => frB.evaluate(() => !!document.getElementById("pzLeave") && document.getElementById("ov").style.display === "flex"), 5000);
    await B.p.screenshot({ path: SHOT + "/back-confirm.png" });
    const ferrB = await frB.evaluate(() => window.__errs || []).catch(() => ["frB gone"]);
    await frB.click("#pzLeave");
    ok(await until(() => B.p.evaluate(() => !document.getElementById("pzOv")), 3000), "나가기: overlay closed");
    ok(await B.p.evaluate(() => !(history.state && history.state.pz)), "나가기: history entry popped", await B.p.evaluate(() => history.state));

    /* 10. 이기는 수의 연출 중에 뒤로가기: 깬 기록이 사라지면 안 된다 (결과 처리 뒤 결과 창이 뜨고 저장된다) */
    const frW = await openPuzzle(B.p);
    await startStage(frW, 5);
    await frW.waitForFunction(() => !Play.busy, null, { timeout: 8000 });
    const st5a = ((await pzOf(id)) || {}).st || {};
    ok(!st5a[5], "stage 5 not cleared yet", st5a);
    /* 목표를 거의 채워 두고 아무 수나 둔다 → 이 수로 이긴다 */
    await frW.evaluate(() => { const G = Play.G; G.def.goals.forEach(g => { if (g.k === "pet") G.petCnt[g.t] = Math.max(G.petCnt[g.t], g.n); }); G.score = Math.max(G.score, 1); const L = PZ.allMoves(G.B); window.__ww = Play.swap([L[0][0], L[0][1]], [L[0][2], L[0][3]]); });
    await frW.waitForFunction(() => Play.busy && Play.G.over === "win", null, { timeout: 5000 });
    await B.p.goBack({ waitUntil: "commit", timeout: 3000 }).catch(() => { });
    await sleep(100);
    const mid = await B.p.evaluate(() => ({ ov: !!document.getElementById("pzOv"), st: history.state }));
    ok(mid.ov && mid.st && mid.st.pz, "back during the winning move: overlay kept, entry re-pushed", mid);
    const z5 = await until(async () => { const z = await pzOf(id); return z && z.st && z.st[5] >= 1 && z; }, 15000);
    ok(!!z5, "back during the winning move: the clear is saved (pz.st/5)", z5 && z5.st);
    ok(await until(() => frW.evaluate(() => /스테이지 5 성공/.test(document.getElementById("ovc").innerText) && document.getElementById("ov").style.display === "flex"), 5000), "the win popup is shown (no leave confirm over it)");
    ok(await frW.evaluate(() => !document.getElementById("pzLeave")), "no leave confirm after the game ended");
    /* 10-1. 플레이 기록 (pz.lg / pz.hs): 5단계는 나감(q) 한 번, 성공(w) 한 번. 여기에 실패(f) 한 판을 더한다 */
    await frW.evaluate(() => { document.getElementById("ov").style.display = "none"; });
    await startStage(frW, 6);
    await frW.evaluate(() => { const G = Play.G; G.nSw = 7; Play.onEnd("lose", 0, G); });
    const zl = await until(async () => { const z = await pzOf(id); return z && z.lg && z.lg[6] && z.lg[6].f === 1 && z.lg[5] && z.lg[5].w === 1 && z; }, 15000);
    const L5 = zl && zl.lg[5], L6 = zl && zl.lg[6];
    ok(L5 && L5.n === 2 && L5.q === 1 && L5.w === 1 && L5.fw === 2 && L5.mv >= 1 && L5.ms > 0, "play log stage 5: 2 tries (quit, then win on the 2nd), moves and time counted", L5);
    ok(L6 && L6.n === 1 && L6.f === 1 && !L6.w && L6.mv === 7, "play log stage 6: 1 try, failed, 7 moves", L6);
    const hs = zl ? Object.keys(zl.hs || {}).sort((x, y) => x - y).map(k => zl.hs[k]) : [];
    const h5 = hs.filter(e => e.s === 5).map(e => e.r).join(""), h6 = hs.find(e => e.s === 6);
    ok(h5 === "qw" && h6 && h6.r === "f" && h6.pr >= 0 && h6.pr <= 100, "recent tries (pz.hs): stage 5 q then w, stage 6 f with goal %", { h5, h6 });
    ok(zl && zl.lg[1] && zl.lg[1].n === 1 && zl.lg[1].w === 1 && zl.lg[3] && zl.lg[3].w === 1, "play log kept for stages played on both devices (1 on A, 3 on B)", zl && { 1: zl.lg[1], 3: zl.lg[3] });
    const ferrW = await frW.evaluate(() => window.__errs || []);
    ferrB.push(...ferrW);

    /* 11. 새 버전 창(자동 새로고침)이 퍼즐 밑에 가려지지 않는다 */
    await B.p.evaluate(() => showUpdate("시험: 새 버전"));
    const up = await B.p.evaluate(() => ({ ov: !!document.getElementById("pzOv"), upd: getComputedStyle(document.getElementById("updMod")).display }));
    ok(!up.ov && up.upd === "flex", "new-version modal closes the puzzle so it is visible", up);

    /* 오류 없음 */
    const errs = [pa, B.p, pc, pf].flatMap(p => p.__errs);
    ok(errs.length === 0, "no pageerror on any 주로월드 page", errs.slice(0, 5));
    const ferr = [];
    for (const f of [fr]) ferr.push(...await f.evaluate(() => window.__errs || []).catch(() => []));
    ferr.push(...ferrB);
    ok(ferr.length === 0, "no puzzle errors (__errs)", ferr.slice(0, 5));
  } catch (e) { fail++; console.log("❌ exception: " + (e && e.stack || e)); }
  finally { await browser.close(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
