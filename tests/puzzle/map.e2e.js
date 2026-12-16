/* 펫 퍼즐 지도, 하트 막대, 시작 창, 결과 창, 친구 e2e. 실행: node tests/puzzle/map.e2e.js
   - 저장소 뿌리를 python3 http.server로 띄운다 (빈 포트, 끝나면 그 프로세스만 끈다)
   - 가짜 parent(tests/puzzle/fixtures/parent.html)가 window.PZH를 준다. save는 saves 개수를 센다
   스크린샷: SHOT 폴더 (기본 /tmp/claude-0/s/793283031848/scratchpad/pz8) */
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs");
const net = require("net");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const SHOT = process.env.SHOT || "/tmp/claude-0/s/793283031848/scratchpad/pz8";
fs.mkdirSync(SHOT, { recursive: true });

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✅ " + name); }
  else { fail++; console.log("❌ " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); });
    s.on("error", rej);
  });
}
function petLibSrc() {
  const s = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const a = s.indexOf("function PET_LIB_MAKE(){");
  const r = s.indexOf("\nreturn{draw(ctx,k,side,ph,s3,t)", a);
  const e = s.indexOf("\n", r + 1);
  if (a < 0 || r < 0) return null;
  return s.slice(a, e);
}

(async () => {
  const port = await freePort();
  const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  const base = `http://127.0.0.1:${port}/tests/puzzle/fixtures/parent.html`;
  for (let i = 0; i < 50; i++) {
    try { await new Promise((res, rej) => { const c = net.connect(port, "127.0.0.1", res); c.on("error", rej); }); break; }
    catch (e) { await sleep(100); }
  }
  const lib = petLibSrc();
  const browser = await chromium.launch();
  const errs = [];
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 820 }, deviceScaleFactor: 2 });
    page.on("pageerror", e => errs.push("pageerror: " + e.message));
    page.on("console", m => { if (m.type() === "error") errs.push("console: " + m.text()); });
    await page.addInitScript(() => {
      window.__errs = [];
      addEventListener("error", e => window.__errs.push(String(e.message)));
      addEventListener("unhandledrejection", e => window.__errs.push(String(e.reason && e.reason.stack || e.reason)));
    });
    if (lib) await page.route("**/fixtures/petlib.js", r => r.fulfill({ status: 200, contentType: "text/javascript", body: lib }));

    async function open(q) {
      await page.goto(base + (q || ""));
      const fr = page.frame({ url: /puzzle\.html/ });
      await fr.waitForFunction(() => window.PZMap && PZMap.ready === true, null, { timeout: 15000 });
      return fr;
    }
    const P = fn => page.evaluate(fn);
    const ovText = fr => fr.evaluate(() => document.getElementById("ov").style.display === "flex" ? document.getElementById("ovc").innerText : "");
    const closeOv = fr => fr.evaluate(() => { document.getElementById("ov").style.display = "none"; });

    /* ===== 지도 열기 (처음: top 0) ===== */
    let fr = await open();
    ok(await fr.evaluate(() => document.getElementById("map").classList.contains("on")), "map screen shown on open");
    ok(await fr.evaluate(() => !document.getElementById("game").classList.contains("on")), "game screen hidden on open");
    ok(await fr.evaluate(() => document.querySelectorAll(".node").length) === 200, "200 nodes on the map");
    ok(await fr.evaluate(() => document.querySelectorAll(".ban").length) === 10, "10 region banners");
    ok(await fr.evaluate(() => { const n = document.querySelector('.node[data-k="1"]'); return n.classList.contains("cur"); }), "stage 1 is the current node");
    ok(await fr.evaluate(() => document.querySelector('.node[data-k="20"]').classList.contains("boss") && !document.querySelector('.node[data-k="20"]').classList.contains("mini")), "stage 20 is a region boss node");
    ok(await fr.evaluate(() => document.querySelector('.node[data-k="10"]').classList.contains("mini")), "stage 10 is a mid boss node");
    ok(await fr.evaluate(() => !!document.querySelector("#meIc")), "my pet is drawn beside the current node");

    /* ✕: 지도 머리의 닫기 버튼은 주로월드에게 닫아 달라고 한다 (PZH.close) */
    ok(await fr.evaluate(() => { const b = document.getElementById("pzClose"); return !!b && !!b.closest("#mapHd") && b.getBoundingClientRect().width > 0; }), "map header has a visible ✕ close button");
    ok(await fr.evaluate(() => { const h = document.getElementById("mapHd"); return h.scrollWidth <= h.clientWidth + 1; }), "map header fits without overflow");
    await fr.click("#pzClose");
    ok(await P(() => closes) === 1, "✕ calls PZH.close() once");
    /* 좁은 폰(320px)에서도 머리가 넘치지 않고 ✕가 화면 안에 있다 (하트 타이머가 보일 때) */
    await page.setViewportSize({ width: 320, height: 700 });
    await P(() => { me.pz.full = Date.now() + 290000; });
    await fr.evaluate(() => PZMap.bars());
    await sleep(300);
    const h320 = await fr.evaluate(() => { const h = document.getElementById("mapHd"), c = document.getElementById("pzClose").getBoundingClientRect(); return { sw: h.scrollWidth, cw: h.clientWidth, right: c.right, vw: innerWidth, t: document.getElementById("hT").textContent, tv: getComputedStyle(document.getElementById("hT")).display }; });
    ok(h320.sw <= h320.cw + 1 && h320.right <= h320.vw && h320.tv !== "none" && /:/.test(h320.t), "320px: header fits, ✕ on screen, heart timer visible", h320);
    await P(() => { delete me.pz.full; });
    await page.setViewportSize({ width: 400, height: 820 });
    await fr.evaluate(() => PZMap.bars());

    /* 잠긴 칸: 번호 + 자물쇠 */
    const lk = await fr.evaluate(() => { const n = document.querySelector('.node[data-k="5"]'); return { lock: n.classList.contains("lock"), txt: n.textContent }; });
    ok(lk.lock && /5/.test(lk.txt) && /🔒/.test(lk.txt), "locked node 5 shows its number and a lock", lk);
    const lk30 = await fr.evaluate(() => { const n = document.querySelector('.node[data-k="30"]'); return { lock: n.classList.contains("lock"), txt: n.textContent }; });
    ok(lk30.lock && /30/.test(lk30.txt) && /🔒/.test(lk30.txt), "locked boss node 30 shows its number and a lock", lk30);
    await fr.click('.node[data-k="5"]');
    ok(!/시작/.test(await ovText(fr)), "tapping a locked node does not offer start", await ovText(fr));
    await closeOv(fr);

    /* 친구: pz.top 13 -> 14번 옆. 나(me1, top 50)는 빠진다. pz 없는 사람도 빠진다 */
    const fr14 = await fr.evaluate(() => [...document.querySelectorAll('.fr[data-k="14"]')].map(e => e.textContent));
    ok(fr14.some(t => /친구/.test(t)), "friend with pz.top=13 shown beside node 14", fr14);
    ok(await fr.evaluate(() => { const e = [...document.querySelectorAll('.fr[data-k="14"]')].find(e => /친구/.test(e.textContent)); return e && e.querySelector("i").textContent; }) === "친", "friend chip shows the first letter of the name");
    ok(await fr.evaluate(() => [...document.querySelectorAll(".fr")].every(e => !/시험/.test(e.textContent))), "myself is not shown as a friend");
    ok(await fr.evaluate(() => [...document.querySelectorAll('.fr[data-k="1"]')].some(e => /달님/.test(e.textContent))), "friend with pz.top=0 shown beside node 1");
    ok(await fr.evaluate(() => [...document.querySelectorAll(".fr")].every(e => !/기록없음/.test(e.textContent))), "player without pz is not shown");
    await page.screenshot({ path: SHOT + "/map-region1.png" });

    /* 긴 이름(이모지)은 글자 8개로 자른다 (반쪽 글자 없음) */
    await P(() => { players.f9 = { name: "🐱🐶🦊🐻🐼🐨🐯🦁🐮🐷", pz: { top: 13 } }; });
    await fr.evaluate(() => PZMap.draw());
    const lng = await fr.evaluate(() => { const e = [...document.querySelectorAll('.fr[data-k="14"] span')].find(e => /🐱/.test(e.textContent)); return e && e.textContent; });
    ok(!!lng && [...lng].length === 8 && lng === "🐱🐶🦊🐻🐼🐨🐯🦁", "long emoji name cut to 8 characters", lng);
    await P(() => { delete players.f9; });
    await fr.evaluate(() => PZMap.draw());

    /* 순위: 🏆 버튼 -> 단계 높은 순, 같으면 별 많은 순. 나는 강조, pz 없는 사람은 빠짐, 이름은 글자 그대로 */
    const myTop = await fr.evaluate(() => PZH.me().pz.top | 0);
    await P(() => { players.f1.pz.st = { 1: 3, 2: 2, 3: 9 }; players.f4 = { name: "<b>별이</b>", pz: { top: 13, st: { 1: 1 } } }; players.f5 = { name: "완주", pz: { top: 200, st: { 1: 3 } } }; });
    ok(await fr.evaluate(() => { const b = document.getElementById("rankB"); const r = b && b.getBoundingClientRect(); return !!r && r.width > 0 && r.bottom <= innerHeight; }), "map has a visible 🏆 순위 button");
    await fr.click("#rankB");
    const rk = await fr.evaluate(() => [...document.querySelectorAll("#rkl .rk")].map(e => ({ t: e.textContent, me: e.classList.contains("mine") })));
    const iOf = re => rk.findIndex(x => re.test(x.t));
    ok(/순위/.test(await ovText(fr)) && rk.length === 5, "rank popup lists 5 players (me + 4 with pz)", rk);
    ok(iOf(/완주/) === 0 && /다 깸/.test(rk[0].t) && /🥇/.test(rk[0].t), "player who cleared everything is first with 다 깸", rk[0]);
    ok(/14단계/.test(rk[iOf(/친구/)].t) && /⭐ 8/.test(rk[iOf(/친구/)].t), "friend: 14단계, stars summed with max 3 each (3+2+3=8)", rk[iOf(/친구/)]);
    ok(iOf(/친구/) < iOf(/별이/), "same stage: more stars ranks higher", rk.map(x => x.t));
    ok(/<b>별이<\/b>/.test(rk[iOf(/별이/)].t), "names are shown as text, not HTML", rk[iOf(/별이/)]);
    ok(rk.filter(x => x.me).length === 1 && /시험/.test(rk.find(x => x.me).t) && new RegExp((myTop + 1) + "단계").test(rk.find(x => x.me).t), "my row is highlighted with my stage", rk.find(x => x.me));
    ok(iOf(/기록없음/) < 0, "player without pz not in ranking");
    await closeOv(fr);
    await P(() => { delete players.f4; delete players.f5; delete players.f1.pz.st; });

    /* 지도 배경은 지금 폭 것만 남긴다 */
    await page.setViewportSize({ width: 360, height: 820 });
    await sleep(500);
    await fr.evaluate(() => PZMap.draw());
    await page.setViewportSize({ width: 400, height: 820 });
    await sleep(500);
    await fr.evaluate(() => PZMap.draw());
    const bk = await fr.evaluate(() => PZMap.bgKeys());
    ok(bk.length > 0 && new Set(bk.map(k => k.split(",")[1])).size === 1, "background cache keeps only the current width", bk);

    /* ===== 하트 막대 ===== */
    ok(/가득/.test(await fr.textContent("#hBar")) && /30/.test(await fr.textContent("#hBar")), "heart bar: 30 가득 when full", await fr.textContent("#hBar"));
    await P(() => { me.pz.full = PZH.now() + 30 * 300000; }); // 하트 0
    await sleep(1150);
    const hb0 = await fr.textContent("#hBar");
    ok(/❤️\s*0/.test(hb0) && /\b[0-9]:[0-5][0-9]\b/.test(hb0), "heart bar: 0 and m:ss after 1s tick", hb0);
    await sleep(1100);
    const hb1 = await fr.textContent("#hBar");
    ok(hb1 !== hb0, "heart bar timer updates every second", [hb0, hb1]);

    /* 하트 0이면 시작 버튼 대신 남은 시간 */
    await fr.evaluate(() => PZMap.open(1));
    const t0 = await ovText(fr);
    ok(await fr.evaluate(() => !document.getElementById("pzGo")), "hearts 0: no start button", t0);
    ok(/[0-9]:[0-5][0-9]/.test(t0), "hearts 0: remaining time shown instead", t0);
    await closeOv(fr);

    /* 하트 아이템 없으면 채우기 버튼 없음 */
    await fr.click("#hBar");
    ok(await fr.evaluate(() => !document.getElementById("pzFill")), "no fill button without heart item", await ovText(fr));
    await closeOv(fr);
    /* 하트 아이템으로 1개 채우기 */
    await P(() => { me.pz.it.heart = 1; });
    let s0 = await P(() => saves);
    await fr.click("#hBar");
    ok(/하트 1개 채우기/.test(await ovText(fr)), "heart bar tap offers 하트 1개 채우기", await ovText(fr));
    await fr.click("#pzFill");
    ok(await fr.evaluate(() => PZM.hearts(PZH.me().pz, PZH.now()).n) === 1, "heart item adds 1 heart");
    ok(await P(() => me.pz.it.heart) === 0, "heart item 1 -> 0");
    ok(await P(() => saves) === s0 + 1, "save called once after using heart item");
    ok(/❤️\s*1/.test(await fr.textContent("#hBar")), "heart bar shows 1 right away", await fr.textContent("#hBar"));
    await closeOv(fr);

    /* ===== 시작 창 ===== */
    await P(() => { me.pz.full = 0; me.pz.it.bh = 1; me.pz.it.bb = 0; me.pz.it.br = 2; });
    await fr.click('.node[data-k="1"]');
    const st = await ovText(fr);
    ok(/스테이지 1/.test(st) && /30/.test(st), "start popup shows stage and moves", st);
    ok(await fr.evaluate(() => document.querySelectorAll("#ovc .gls canvas").length) === 1, "start popup shows goal icons");
    const bos = await fr.evaluate(() => [...document.querySelectorAll("#ovc .bo")].map(e => e.dataset.b));
    ok(JSON.stringify(bos) === JSON.stringify(["bh", "br"]), "only owned boosters offered", bos);
    ok(await fr.evaluate(() => !!document.getElementById("pzGo")) && /❤️/.test(await fr.textContent("#pzGo")), "start button costs a heart", await fr.textContent("#pzGo"));
    await fr.click('#ovc .bo[data-b="bh"]');
    ok(await fr.evaluate(() => document.querySelector('#ovc .bo[data-b="bh"]').classList.contains("on")), "booster toggles on");
    await page.screenshot({ path: SHOT + "/start-popup.png" });
    s0 = await P(() => saves);
    await fr.click("#pzGo");
    await fr.waitForFunction(() => window.Play && Play.ready && Play.G && Play.G.def.id === 1, null, { timeout: 5000 });
    ok(await fr.evaluate(() => document.getElementById("game").classList.contains("on") && !document.getElementById("map").classList.contains("on")), "start -> game screen");
    ok(await fr.evaluate(() => PZM.hearts(PZH.me().pz, PZH.now()).n) === 29, "start spends 1 heart (30 -> 29)");
    ok(await P(() => me.pz.it.bh) === 0 && await P(() => me.pz.it.br) === 2, "chosen booster spent, others kept", await P(() => me.pz.it));
    ok(await P(() => saves) === s0 + 1, "save called once on start");
    ok(await fr.evaluate(() => Play.G.B.tile.flat().some(T => T && T.t === PZ.T_ITEM && (T.sp === "h" || T.sp === "v"))), "line item placed on the board");
    const seed1 = await fr.evaluate(() => Play.G.seed);

    /* ===== 성공 처리 ===== */
    const gem0 = await P(() => me.pz.gem | 0);
    s0 = await P(() => saves);
    await fr.evaluate(() => { window.__G1 = Play.G; Play.onEnd("win", 3, Play.G); });
    ok(await P(() => me.pz.st && me.pz.st[1]) === 3, "parent.me.pz.st[1] === 3");
    const gem1 = await P(() => me.pz.gem | 0);
    ok(gem1 > gem0, "pz.gem increased", [gem0, gem1]);
    ok(gem1 - gem0 === 3, "first clear gives 3 gems (stars do not add on first clear)", gem1 - gem0);
    ok(await P(() => saves) === s0 + 1, "save called exactly once on win");
    ok(await P(() => me.pz.top) === 1, "pz.top = 1");
    const wt = await ovText(fr);
    ok(/⭐⭐⭐/.test(wt) && /보석/.test(wt) && /3/.test(wt), "win popup shows stars and gems", wt);
    ok(await fr.evaluate(() => document.querySelectorAll("#ovc .st .on").length) === 3, "win popup lights 3 stars");
    ok(await fr.evaluate(() => !!document.getElementById("pzMap") && !!document.getElementById("pzNext")), "win popup has [지도] and [다음 ▶]");
    await sleep(800); // 별 나오는 연출
    await page.screenshot({ path: SHOT + "/win-popup.png" });

    /* 같은 성공을 한 번 더: 보석 그대로, 저장 그대로 */
    await fr.evaluate(() => Play.onEnd("win", 3, window.__G1));
    ok(await P(() => me.pz.gem | 0) === gem1, "replaying the same win adds no gems");
    ok(await P(() => saves) === s0 + 1, "replaying the same win does not save again");
    /* 같은 스테이지를 같은 별로 다시 깸(새 판): 보석 그대로 */
    await fr.evaluate(() => Play.onEnd("win", 3, { def: PZ_STAGES[0], score: 1 }));
    ok(await P(() => me.pz.gem | 0) === gem1, "a new win with the same stars adds no gems");
    ok(/새 보상 없음|보상 없음/.test(await ovText(fr)), "popup says no new reward", await ovText(fr));

    /* [다음 ▶] -> 2번 시작 창 */
    await fr.click("#pzNext");
    ok(/스테이지 2/.test(await ovText(fr)) && await fr.evaluate(() => !!document.getElementById("pzGo")), "[다음 ▶] opens stage 2 start popup");
    ok(await fr.evaluate(() => document.getElementById("map").classList.contains("on")), "map shown behind the next popup");
    ok(await fr.evaluate(() => document.querySelector('.node[data-k="1"]').classList.contains("done") && /⭐⭐⭐/.test(document.querySelector('.node[data-k="1"]').textContent)), "node 1 shows done with 3 stars");
    ok(await fr.evaluate(() => document.querySelector('.node[data-k="2"]').classList.contains("cur")), "node 2 is now current");
    ok(/💎\s*3/.test(await fr.textContent("#gemP")), "gem bar shows 3", await fr.textContent("#gemP"));

    /* 두 번째 시작은 다른 seed */
    await fr.click("#pzGo");
    await fr.waitForFunction(() => Play.G && Play.G.def.id === 2, null, { timeout: 5000 });
    ok(await fr.evaluate(() => Play.G.seed) !== seed1, "each attempt uses a new seed");

    /* ===== 실패: 지도로, 하트는 이미 씀 ===== */
    const h28 = await fr.evaluate(() => PZM.hearts(PZH.me().pz, PZH.now()).n);
    s0 = await P(() => saves);
    await fr.evaluate(() => Play.onEnd("lose", 0, Play.G));
    ok(await fr.evaluate(() => document.getElementById("map").classList.contains("on") && !document.getElementById("game").classList.contains("on")), "lose returns to the map");
    ok(await fr.evaluate(() => PZM.hearts(PZH.me().pz, PZH.now()).n) === h28 && h28 === 28, "lose does not spend another heart", h28);
    ok(await P(() => !me.pz.st[2]), "lose records no stars");
    await closeOv(fr);

    /* 게임 화면 ← 지도 */
    await fr.click('.node[data-k="2"]');
    await fr.click("#pzGo");
    await fr.waitForFunction(() => document.getElementById("game").classList.contains("on"), null, { timeout: 5000 });
    ok(await fr.isVisible("#bBack"), "game has a back-to-map button");
    ok(await fr.evaluate(() => Play.running === true), "game draw loop runs while playing");
    await fr.click("#bBack");
    const cf = await ovText(fr);
    ok(/하트는 돌려받지 못해요. 나갈까요\?/.test(cf) && await fr.evaluate(() => document.getElementById("game").classList.contains("on")), "mid-game back asks first (heart is not returned)", cf);
    await sleep(300);
    await page.screenshot({ path: SHOT + "/leave-confirm.png" });
    await fr.click("#pzStay");
    ok(await fr.evaluate(() => document.getElementById("game").classList.contains("on") && document.getElementById("ov").style.display === "none"), "[계속하기] keeps playing");
    await fr.click("#bBack");
    await fr.click("#pzLeave");
    ok(await fr.evaluate(() => document.getElementById("map").classList.contains("on") && !document.getElementById("game").classList.contains("on")), "[나가기] returns to the map");
    await sleep(200);
    ok(await fr.evaluate(() => Play.running === false), "game draw loop stops while the game is hidden");
    ok(await fr.evaluate(() => PZM.hearts(PZH.me().pz, PZH.now()).n) === 27, "leaving does not give the heart back");

    /* 연출 중에 누른 ← 지도는 연출이 끝난 뒤 묻는다 */
    await fr.click('.node[data-k="2"]');
    await fr.click("#pzGo");
    await fr.waitForFunction(() => document.getElementById("game").classList.contains("on") && Play.ready, null, { timeout: 5000 });
    await sleep(900);
    await fr.evaluate(() => { const L = PZ.allMoves(Play.G.B); window.__sw = Play.swap([L[0][0], L[0][1]], [L[0][2], L[0][3]]); });
    ok(await fr.evaluate(() => Play.busy), "a move is animating");
    await fr.click("#bBack");
    ok(await fr.evaluate(() => document.getElementById("ov").style.display !== "flex"), "no dialog while animating");
    await fr.evaluate(() => window.__sw);
    await fr.waitForFunction(() => !Play.busy && document.getElementById("ov").style.display === "flex", null, { timeout: 15000 });
    ok(/하트는 돌려받지 못해요/.test(await ovText(fr)), "the deferred back tap asks after the animation", await ovText(fr));
    await fr.click("#pzLeave");
    ok(await fr.evaluate(() => document.getElementById("map").classList.contains("on")), "deferred leave returns to the map");

    /* ===== 보상 이름: 5번(every5: 줄 폭탄 + 주로월드 일반 먹이), 10번(boss1) ===== */
    s0 = await P(() => saves);
    await fr.evaluate(() => Play.onEnd("win", 2, { def: PZ_STAGES[4], score: 1 }));
    const w5 = await ovText(fr);
    await sleep(800);
    await page.screenshot({ path: SHOT + "/win-popup-stage5.png" });
    ok(/줄 폭탄/.test(w5) && !/주로월드/.test(w5), "stage 5 reward lists the puzzle item only (no 주로월드 items)", w5);
    ok(JSON.stringify(await P(() => grants)) === "[]", "no 주로월드 item granted", await P(() => grants));
    ok(await P(() => saves) === s0 + 1, "save once for stage 5 win");
    await fr.evaluate(() => Play.onEnd("win", 1, { def: PZ_STAGES[9], score: 1 }));
    const w10 = await ovText(fr);
    ok(/큰 폭탄/.test(w10) && /이동 \+5/.test(w10) && /보석\s*5/.test(w10) && !/주로월드/.test(w10), "stage 10: 5 gems and puzzle items only", w10);
    await closeOv(fr);

    /* ===== 3지역 지도 (top 45) ===== */
    await P(() => { me.pz.top = 45; for (let i = 1; i <= 45; i++) me.pz.st[i] = me.pz.st[i] || 1 + (i % 3); });
    await fr.evaluate(() => { PZMap.draw(); PZMap.scrollTo(46); });
    await sleep(300);
    ok(await fr.evaluate(() => document.querySelector('.node[data-k="46"]').classList.contains("cur") && document.querySelector('.node[data-k="47"]').classList.contains("lock")), "top 45 -> node 46 current, 47 locked");
    ok(await fr.evaluate(() => !document.querySelector('.node[data-k="45"]').classList.contains("lock")), "node 45 unlocked");
    await page.screenshot({ path: SHOT + "/map-region3.png" });
    await fr.evaluate(() => { PZMap.scrollTo(40); });
    await sleep(200);
    await page.screenshot({ path: SHOT + "/map-region2-boss40.png" });
    await fr.evaluate(() => PZMap.open(46));
    await sleep(200);
    await page.screenshot({ path: SHOT + "/start-popup-46.png" });
    ok(/스테이지 46/.test(await ovText(fr)), "stage 46 start popup opens");
    await closeOv(fr);

    /* ===== ?stage=N&bo=... 로 바로 열기는 막혔다 (공짜 아이템/하트 없이 시작 금지) ===== */
    fr = await open("?stage=51&bo=bh,bb,br&seed=1");
    await sleep(400);
    ok(await fr.evaluate(() => !document.getElementById("game").classList.contains("on") && !Play.ready), "?stage=&bo= does not start a game");
    ok(await P(() => JSON.stringify(me.pz.it) === JSON.stringify({ hammer: 2, plus5: 1 }) && !me.pz.full), "?stage=&bo= spends nothing and gives nothing");
    ok(await fr.evaluate(() => document.getElementById("map").classList.contains("on")), "?stage= still shows the map");

    ok(errs.length === 0, "no page errors", errs);
    const fe = await fr.evaluate(() => window.__errs || ["no __errs"]);
    ok(fe.length === 0, "window.__errs is empty", fe);
  } catch (e) {
    fail++; console.log("❌ exception: " + (e && e.stack || e));
  } finally {
    await browser.close();
    srv.kill();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
