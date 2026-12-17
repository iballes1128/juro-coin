/* 펫 퍼즐 게임 화면 e2e. 실행: node tests/puzzle/play.e2e.js
   - 저장소 뿌리를 python3 http.server로 띄운다 (빈 포트, 끝나면 그 프로세스만 끈다)
   - 가짜 parent(tests/puzzle/fixtures/parent.html)가 window.PZH를 주고 puzzle.html을 iframe으로 연다
   - petlib.js 요청에는 index.html의 PET_LIB_MAKE 원문을 넣어 준다 (진짜 펫 그림)
   스크린샷: SHOT 폴더 (기본 /tmp/claude-0/s/793283031848/scratchpad/pz7) */
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs");
const net = require("net");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const SHOT = process.env.SHOT || "/tmp/claude-0/s/793283031848/scratchpad/pz7";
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

    /* 주소로 바로 여는 길(?stage=)은 막혔다. 지도가 뜬 뒤 Play.start 를 직접 부른다 (하트·아이템은 쓰지 않음) */
    async function open(q) {
      const a = new URLSearchParams(q.replace(/^\?/, ""));
      await page.goto(base);
      const fr = page.frame({ url: /puzzle\.html/ });
      await fr.waitForFunction(() => window.PZMap && PZMap.ready === true, null, { timeout: 15000 });
      await fr.evaluate(([id, seed]) => { document.getElementById("map").classList.remove("on"); Play.start(PZ_STAGES[id - 1], [], seed); }, [+a.get("stage") || 1, +a.get("seed") || 0]);
      await fr.waitForFunction(() => window.Play && Play.ready === true, null, { timeout: 15000 });
      await fr.waitForTimeout(900); // 처음 떨어지는 연출
      await fr.waitForFunction(() => Play.previewDone(), null, { timeout: 15000 }); // 여러 구역 미리보기
      return fr;
    }
    const frameErrs = fr => fr.evaluate(() => (window.__errs || []).concat(window.__err || []));
    const idle = fr => fr.waitForFunction(() => !Play.busy, null, { timeout: 30000 });
    const parentVal = fn => page.evaluate(fn);

    /* ===== 1. 스테이지 51(통로): 정해둔 한 수 ===== */
    let fr = await open("?stage=51&seed=7");
    await page.screenshot({ path: SHOT + "/s51-start.png" });
    ok(await fr.evaluate(() => Play.G.B.portal.size <= 4), "stage 51 has at most 4 portals");
    ok(await fr.evaluate(() => Play.G.def.id === 51 && Play.G.B.portal.size > 0 && Play.G.B.portal.size === Play.G.def.zones[0].portals.length), "stage 51 opens with its portals");
    const m0 = await fr.evaluate(() => Play.G.moves);
    const mv = await fr.evaluate(() => PZ.allMoves(Play.G.B)[0]);
    const r1 = await fr.evaluate(mv => Play.swap([mv[0], mv[1]], [mv[2], mv[3]]).then(x => x), mv);
    await idle(fr);
    ok(r1 === true, "fixed move accepted", r1);
    ok(await fr.evaluate(() => Play.G.moves) === m0 - 1, "G.moves dropped by 1 after phases");
    ok(await fr.evaluate(() => Play.check().length === 0), "screen matches board after animation", await fr.evaluate(() => Play.check()));
    ok((await frameErrs(fr)).length === 0, "no screen errors after a move", await frameErrs(fr));
    await page.screenshot({ path: SHOT + "/s51-after-move.png" });

    /* 안 되는 수: 바꿨다가 되돌린다, 이동은 그대로 */
    const bad = await fr.evaluate(() => {
      const B = Play.G.B;
      for (let r = 0; r < B.H; r++) for (let c = 0; c + 1 < B.W; c++)
        if (B.on[r][c] && B.on[r][c + 1] && B.tile[r][c] && B.tile[r][c + 1] && !PZ.canSwap(B, [r, c], [r, c + 1])
          && !B.tile[r][c].chain && !B.tile[r][c + 1].chain && !B.box[r][c] && !B.box[r][c + 1]) return [r, c, r, c + 1];
      return null;
    });
    const m1 = await fr.evaluate(() => Play.G.moves);
    const rb = await fr.evaluate(b => Play.swap([b[0], b[1]], [b[2], b[3]]), bad);
    ok(rb === false && await fr.evaluate(() => Play.G.moves) === m1 && await fr.evaluate(() => Play.check().length === 0), "no-match swap goes back, moves unchanged");

    /* 통로: 출구 칸을 망치로 깨면 입구의 펫이 통로로 넘어온다 */
    const pv = await fr.evaluate(async () => {
      PZH.me().pz.it.hammer = 9;
      const B = Play.G.B, [r, c] = [...B.portal.values()][0]; // 출구 칸을 깨면 입구 타일이 넘어온다
      const ph = Play.hammer(r, c);
      window.__p = ph;
      return true;
    });
    let portalSeen = false;
    for (let i = 0; i < 300 && !portalSeen; i++) {
      portalSeen = await fr.evaluate(() => !!Play.cur && Play.cur.k === "fall" && Play.cur.moves.some(m => m.via === "portal"));
      if (!portalSeen) await sleep(10);
    }
    await sleep(120);
    await page.screenshot({ path: SHOT + "/s51-portal-fall.png" });
    await fr.evaluate(() => window.__p);
    await idle(fr);
    ok(portalSeen, "a fall through the portal is animated");
    ok(await fr.evaluate(() => Play.check().length === 0), "screen matches board after portal fall", await fr.evaluate(() => Play.check()));
    await fr.evaluate(() => { PZH.me().pz.it.hammer = 2; Play.ui(); });

    /* ===== 2. 무지개 스왑: 빛줄기 단계에 대상 칸 hl ===== */
    const rbMv = await fr.evaluate(() => {
      const B = Play.G.B;
      for (let r = 0; r < B.H; r++) for (let c = 0; c + 1 < B.W; c++) {
        const A = B.on[r][c] && !B.box[r][c] && B.tile[r][c], D = B.on[r][c + 1] && !B.box[r][c + 1] && B.tile[r][c + 1];
        if (A && D && A.t < 6 && D.t < 6 && !A.chain && !D.chain) { A.t = PZ.T_RAINBOW; A.sp = 0; Play.sync(); return [r, c, r, c + 1, D.t]; }
      }
      return null;
    });
    ok(!!rbMv, "placed a rainbow next to a pet");
    await fr.evaluate(mv => { window.__rb = Play.swap([mv[0], mv[1]], [mv[2], mv[3]]); }, rbMv);
    let seen = null;
    for (let i = 0; i < 200 && !seen; i++) {
      seen = await fr.evaluate(() => {
        const p = Play.cur;
        if (!p || p.k !== "rainbow" || Play.stage !== "beam") return null;
        const tg = new Set(p.targets.map(x => x + ""));
        const hl = Play.sprites().filter(s => s.hl && !s.die);
        if (!hl.length) return null;
        return { n: hl.length, onTarget: hl.every(s => tg.has(s.r + "," + s.c)), targets: p.targets.length };
      });
      if (!seen) await sleep(15);
    }
    if (seen) { await sleep(330); await page.screenshot({ path: SHOT + "/s51-rainbow-beam.png" }); }
    ok(!!seen && seen.n > 0 && seen.onTarget, "rainbow beam phase marks target cells hl", seen);
    await fr.evaluate(() => window.__rb);
    await idle(fr);
    ok(await fr.evaluate(() => Play.check().length === 0), "screen matches board after rainbow", await fr.evaluate(() => Play.check()));

    /* ===== 3. 망치 ===== */
    await fr.evaluate(() => { PZH.me().pz.it.hammer = 2; Play.ui(); });
    const hamTxt = await fr.textContent("#bHam");
    ok(/2/.test(hamTxt), "hammer button shows count", hamTxt);
    const s0 = await parentVal(() => saves);
    await fr.click("#bHam");
    ok(await fr.evaluate(() => Play.mode === "hammer"), "hammer mode on");
    const hc = await fr.evaluate(() => {
      const B = Play.G.B;
      for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) { const T = B.on[r][c] && B.tile[r][c]; if (T && T.t < 6) return Play.cellXY(r, c); }
    });
    const mvH = await fr.evaluate(() => Play.G.moves);
    await fr.locator("#bd").click({ position: { x: hc.x, y: hc.y } });
    await sleep(50);
    await idle(fr);
    ok(await parentVal(() => me.pz.it.hammer) === 1, "hammer spent (2 -> 1)");
    ok(await parentVal(() => saves) === s0 + 1, "save called once after hammer");
    ok(await fr.evaluate(() => Play.G.moves) === mvH, "hammer uses no move");
    ok(await fr.evaluate(() => Play.check().length === 0), "screen matches board after hammer", await fr.evaluate(() => Play.check()));

    /* ===== 4. 이동 0 -> "이동 +5" (아이템 있을 때만) ===== */
    await fr.evaluate(() => { PZH.me().pz.it.plus5 = 1; Play.G.moves = 1; window.__ends = []; Play.onEnd = (r, s) => window.__ends.push([r, s]); Play.ui(); });
    async function lastMove() {
      const mv = await fr.evaluate(() => {
        const L = PZ.allMoves(Play.G.B), B = Play.G.B;
        // 목표를 우연히 다 채우지 않게 아이템 아닌 수
        return L.find(m => B.tile[m[0]][m[1]].t < 6 && B.tile[m[2]][m[3]].t < 6) || L[0];
      });
      await fr.evaluate(mv => Play.swap([mv[0], mv[1]], [mv[2], mv[3]]), mv);
      await idle(fr);
    }
    await lastMove();
    ok(await fr.evaluate(() => Play.G.over) === "lose", "out of moves -> lose state");
    ok(await fr.isVisible("#bPlus"), "'이동 +5' button shown when plus5 item owned");
    ok(/이동 \+5/.test(await fr.textContent("#bPlus")), "button says 이동 +5");
    await page.screenshot({ path: SHOT + "/s51-plus5.png" });
    ok((await fr.evaluate(() => window.__ends)).length === 0, "onEnd not called while +5 is offered");
    const s1 = await parentVal(() => saves);
    await fr.click("#bPlus");
    await idle(fr);
    ok(await fr.evaluate(() => Play.G.moves) === 5 && await fr.evaluate(() => Play.G.over) === false, "+5 moves and game continues");
    ok(await parentVal(() => me.pz.it.plus5) === 0 && await parentVal(() => saves) === s1 + 1, "plus5 spent and saved");
    ok(!(await fr.isVisible("#bPlus")), "+5 button hidden again");

    await fr.evaluate(() => { Play.G.moves = 1; Play.ui(); });
    await lastMove();
    ok(!(await fr.isVisible("#bPlus")), "no '+5' button without the item");
    ok(JSON.stringify(await fr.evaluate(() => window.__ends)) === JSON.stringify([["lose", 0]]), "onEnd('lose') called", await fr.evaluate(() => window.__ends));
    ok((await frameErrs(fr)).length === 0, "no screen errors (stage 51)", await frameErrs(fr));

    /* ===== 5. 스크린샷: 쇠사슬(61), 열매(41), 2구역 넘어가기(71) ===== */
    fr = await open("?stage=61&seed=3");
    await page.screenshot({ path: SHOT + "/s61-chain.png" });
    ok(await fr.evaluate(() => Play.G.B.tile.flat().some(T => T && T.chain)), "stage 61 has chained pets");

    fr = await open("?stage=41&seed=3");
    await page.screenshot({ path: SHOT + "/s41-fruit.png" });
    // 열매를 맨 아랫줄 바로 위로 옮기고 그 아래를 터뜨리면 열매가 빠진다
    const fr41 = await fr.evaluate(async () => {
      const G = Play.G, B = G.B;
      let got = 0;
      for (let i = 0; i < 6 && G.fruitGot === 0 && !G.over; i++) {
        const L = PZ.allMoves(B); if (!L.length) break;
        await Play.swap([L[0][0], L[0][1]], [L[0][2], L[0][3]]);
      }
      return { fruitGot: G.fruitGot };
    });
    await idle(fr);
    // 열매를 아랫줄 바로 위에 두고 그 밑을 망치로 깨면 열매가 내려와 빠진다
    const fcell = await fr.evaluate(() => {
      const B = Play.G.B;
      for (let c = 0; c < B.W; c++) {
        const r = B.H - 2, T = B.tile[r][c], U = B.tile[r + 1][c];
        if (B.on[r][c] && B.on[r + 1][c] && T && U && T.t < 6 && U.t < 6 && !T.chain && !U.chain && !B.box[r][c] && !B.box[r + 1][c]) {
          T.t = PZ.T_FRUIT; Play.sync(); return [r, c];
        }
      }
      return null;
    });
    await sleep(200);
    await page.screenshot({ path: SHOT + "/s41-fruit-on-board.png" });
    const fg0 = await fr.evaluate(() => Play.G.fruitGot);
    await fr.evaluate(c => { PZH.me().pz.it.hammer = 5; window.__h = Play.hammer(c[0] + 1, c[1]); }, fcell);
    await sleep(520);
    await page.screenshot({ path: SHOT + "/s41-fruit-collect.png" });
    await fr.evaluate(() => window.__h);
    await idle(fr);
    ok(await fr.evaluate(() => Play.G.fruitGot) >= fg0 + 1, "fruit reaching the bottom is collected", await fr.evaluate(() => Play.G.fruitGot));
    ok(await fr.evaluate(() => Play.check().length === 0), "screen matches board after fruit out", await fr.evaluate(() => Play.check()));
    ok(await fr.evaluate(() => document.querySelector("#g" + Play.G.def.goals.findIndex(g => g.k === "fruit") + " span").textContent) === String(await fr.evaluate(() => { const g = Play.G.def.goals.find(g => g.k === "fruit"); return Math.max(0, g.n - Play.G.fruitGot); })), "fruit goal counter updated");

    // 날개: 펫 하나를 날개로 바꾸고 옆 펫과 바꾼다
    await fr.evaluate(() => {
      const B = Play.G.B;
      for (let r = 0; r < B.H; r++) for (let c = 0; c + 1 < B.W; c++) {
        const A = B.on[r][c] && !B.box[r][c] && B.tile[r][c], D = B.on[r][c + 1] && !B.box[r][c + 1] && B.tile[r][c + 1];
        if (A && D && A.t < 6 && D.t < 6 && !A.chain && !D.chain) { A.t = PZ.T_ITEM; A.sp = "w"; Play.sync(); window.__w = Play.swap([r, c], [r, c + 1]); return; }
      }
    });
    let wingSeen = false;
    for (let i = 0; i < 200 && !wingSeen; i++) { wingSeen = await fr.evaluate(() => !!Play.cur && Play.cur.k === "wing"); if (!wingSeen) await sleep(10); }
    await sleep(260);
    await page.screenshot({ path: SHOT + "/s41-wing.png" });
    await fr.evaluate(() => window.__w);
    await idle(fr);
    ok(wingSeen, "wing phase shown");
    ok(await fr.evaluate(() => Play.check().length === 0), "screen matches board after wing", await fr.evaluate(() => Play.check()));
    await page.screenshot({ path: SHOT + "/s41-fruit-after.png" });
    ok(await fr.evaluate(() => Play.check().length === 0), "stage 41 screen matches board after moves", await fr.evaluate(() => Play.check()));
    console.log("   (41: fruitGot after a few moves = " + fr41.fruitGot + ")");

    {
      /* 여러 구역 판: 시작하면 마지막 구역부터 보여주고, 그동안은 움직일 수 없다 */
      await page.goto(base);
      const f2 = page.frame({ url: /puzzle\.html/ });
      await f2.waitForFunction(() => window.PZMap && PZMap.ready === true, null, { timeout: 15000 });
      const id3 = await f2.evaluate(() => { document.getElementById("map").classList.remove("on"); const d = PZ_STAGES.find(s => s.zones.length >= 3) || PZ_STAGES.find(s => s.zones.length === 2); Play.start(d, [], 5); return d.zones.length; });
      await sleep(300);
      const first = await f2.evaluate(() => [Play.preview, Play.busy, document.getElementById("zban").textContent]);
      await page.screenshot({ path: SHOT + "/preview.png" });
      ok(first[0] === true && first[1] === true && first[2] === "구역 " + id3 + " 미리보기", "multi-zone: preview starts from the last zone, input blocked", first);
      await f2.waitForFunction(() => Play.previewDone(), null, { timeout: 15000 });
      ok(await f2.evaluate(() => Play.G.zone === 0 && !Play.busy && Play.check().length === 0), "after preview: back on zone 1, playable", await f2.evaluate(() => Play.check()));
    }
    fr = await open("?stage=71&seed=3");
    await page.screenshot({ path: SHOT + "/s71-zone1.png" });
    await fr.evaluate(() => { const B = Play.G.B; for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) B.ice[r][c] = 0; Play.sync(); });
    await fr.evaluate(() => { const L = PZ.allMoves(Play.G.B), B = Play.G.B; const m = L.find(m => B.tile[m[0]][m[1]].t < 6 && B.tile[m[2]][m[3]].t < 6) || L[0]; window.__z = Play.swap([m[0], m[1]], [m[2], m[3]]); });
    let zs = false;
    for (let i = 0; i < 400 && !zs; i++) { zs = await fr.evaluate(() => Play.cur && Play.cur.k === "zone"); if (!zs) await sleep(15); }
    await sleep(250);
    await page.screenshot({ path: SHOT + "/s71-zone-transition.png" });
    await fr.evaluate(() => window.__z);
    await idle(fr);
    await sleep(700);
    await page.screenshot({ path: SHOT + "/s71-zone2.png" });
    ok(zs && await fr.evaluate(() => Play.G.zone === 1), "stage 71 moves to zone 2");
    ok(await fr.evaluate(() => Play.check().length === 0), "zone 2 screen matches board", await fr.evaluate(() => Play.check()));
    ok((await frameErrs(fr)).length === 0, "no screen errors (41/61/71)", await frameErrs(fr));

    /* 힌트: 5초 가만히 */
    await fr.evaluate(() => { Play.idleSince(-6000); });
    await sleep(300);
    ok(await fr.evaluate(() => !!Play.hint), "hint shows after 5s idle");
    await page.screenshot({ path: SHOT + "/s71-hint.png" });

    /* 이기기: 목표를 거의 채워 두고 한 수 -> 남은 이동 보너스 -> onEnd("win", 별) */
    fr = await open("?stage=1&seed=5");
    await fr.evaluate(() => { Play.G.petCnt[Play.G.def.goals[0].t] = 999; Play.sync(); window.__ends = []; Play.onEnd = (r, st, G) => window.__ends.push([r, st, G.score]); });
    const mvW = await fr.evaluate(() => Play.G.moves);
    await fr.evaluate(() => { const L = PZ.allMoves(Play.G.B); return Play.swap([L[0][0], L[0][1]], [L[0][2], L[0][3]]); });
    await idle(fr);
    const ends = await fr.evaluate(() => window.__ends);
    ok(ends.length === 1 && ends[0][0] === "win" && ends[0][1] >= 1 && ends[0][1] === await fr.evaluate(() => PZ.stars(Play.G)), "win -> onEnd('win', stars)", ends);
    ok(await fr.textContent("#mv") === "0" && await fr.textContent("#scv") === (await fr.evaluate(() => Play.G.score)).toLocaleString("en-US"), "moves shown 0 and score includes bonus");
    ok(await fr.evaluate(() => Play.G.score) >= (mvW - 1) * 1000, "bonus 1000 per move left");
    await page.screenshot({ path: SHOT + "/s1-win.png" });

    /* ===== 8b: 별 막대는 스테이지 기준(def.star) ===== */
    fr = await open("?stage=12&seed=2");
    const sb = await fr.evaluate(() => {
      const [a, b] = PZ.starCuts(Play.G.def), L = [...document.querySelectorAll(".bar span")].map(e => parseFloat(e.style.left));
      return { a, b, L, star: Play.G.def.star };
    });
    ok(Array.isArray(sb.star) && Math.abs(sb.L[1] - sb.a / sb.b * 99) < 0.6 && Math.abs(sb.L[2] - 99) < 0.6, "star bar marks follow def.star", sb);

    /* ===== 8b: 힌트는 5초마다 다음 수 (rankMoves 순서) ===== */
    fr = await open("?stage=11&seed=3");
    const rk = await fr.evaluate(() => PZ.rankMoves(Play.G).map(m => m.join(",")));
    ok(rk.length >= 3, "stage 11 has at least 3 moves", rk.length);
    const hintNow = () => fr.evaluate(() => Play.hint && Play.hint.join(","));
    await fr.evaluate(() => Play.idleSince(-4000));
    await sleep(150);
    ok(!(await hintNow()), "no hint before 5 s");
    await fr.evaluate(() => Play.idleSince(-5600));
    await sleep(150);
    const h0 = await hintNow();
    ok(h0 === rk[0], "after 5 s the hint is the best move", [h0, rk[0]]);
    await page.screenshot({ path: SHOT + "/hint-1.png" });
    // 시계는 idleSince로만 움직인다 (각 창의 가운데쯤을 본다: 기다리는 시간이 늦어져도 같은 창)
    await fr.evaluate(() => Play.idleSince(-8500));
    await sleep(150);
    ok(await hintNow() === rk[0], "still the best move at 8.5 s");
    await fr.evaluate(() => Play.idleSince(-12500));
    await sleep(150);
    const h1 = await hintNow();
    ok(h1 === rk[1] && h1 !== h0, "after another 5 s the hint moves to the 2nd move", [h1, rk[1]]);
    await page.screenshot({ path: SHOT + "/hint-2.png" });
    await fr.evaluate(() => Play.idleSince(-17500));
    await sleep(150);
    ok(await hintNow() === rk[2], "then the 3rd move", [await hintNow(), rk[2]]);
    await fr.evaluate(n => Play.idleSince(-(n * 5000 + 7500)), rk.length);
    await sleep(150);
    ok(await hintNow() === rk[0], "wraps to the best move after the last");
    // 입력이 있으면 처음부터
    await fr.locator("#bd").dispatchEvent("pointerdown", { clientX: 0, clientY: 0 });
    await sleep(100);
    ok(!(await hintNow()), "input clears the hint");

    /* ===== 8b: 얼음 속 펫은 못 움직인다 ===== */
    const fz = await fr.evaluate(() => {
      const B = Play.G.B;
      for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
        if (!B.ice[r][c] || !B.tile[r][c]) continue;
        for (const [a, b] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
          const rr = r + a, cc = c + b;
          if (rr >= 0 && rr < B.H && cc >= 0 && cc < B.W && B.on[rr][cc] && !B.box[rr][cc] && B.tile[rr][cc]) return [r, c, rr, cc];
        }
      }
      return null;
    });
    ok(!!fz, "stage 11 has a frozen pet with a neighbour", fz);
    const mvF = await fr.evaluate(() => Play.G.moves);
    const rf = await fr.evaluate(f => Play.swap([f[0], f[1]], [f[2], f[3]]), fz);
    await idle(fr);
    ok(rf === false && await fr.evaluate(() => Play.G.moves) === mvF, "swapping a frozen pet is refused, no move used");
    ok(await fr.evaluate(() => PZ.allMoves(Play.G.B).every(m => !Play.G.B.ice[m[0]][m[1]] && !Play.G.B.ice[m[2]][m[3]])), "no legal move touches a frozen cell");
    ok(await fr.evaluate(() => Play.check().length === 0), "screen matches board after refused frozen swap");
    await page.screenshot({ path: SHOT + "/frozen.png" });
    // 얼음 속 펫 아래를 망치로 깨도 얼음 속 펫은 떨어지지 않는다
    const fb = await fr.evaluate(() => {
      const B = Play.G.B;
      for (let r = 0; r + 1 < B.H; r++) for (let c = 0; c < B.W; c++)
        if (B.ice[r][c] && B.tile[r][c] && B.on[r + 1][c] && !B.box[r + 1][c] && !B.ice[r + 1][c] && B.tile[r + 1][c] && B.tile[r + 1][c].t < 6) return [r, c, B.tile[r][c].id];
      return null;
    });
    ok(!!fb, "found a frozen pet above a normal pet", fb);
    await fr.evaluate(f => { PZH.me().pz.it.hammer = 3; window.__fh = Play.hammer(f[0] + 1, f[1]); }, fb);
    await fr.evaluate(() => window.__fh);
    await idle(fr);
    ok(await fr.evaluate(f => { const B = Play.G.B; return !!B.tile[f[0]][f[1]] && B.tile[f[0]][f[1]].id === f[2]; }, fb), "frozen pet did not fall after the cell below was cleared");
    ok(await fr.evaluate(() => Play.check().length === 0), "screen matches board after a fall under ice", await fr.evaluate(() => Play.check()));
    await page.screenshot({ path: SHOT + "/frozen-after-fall.png" });

    /* ===== 8b: 맞출 게 없으면 섞는다 (보이게) =====
       진짜 step 길: 4x4 고정 판에서 (0,2)<->(1,2)를 두면 맨 윗줄이 터지고, 이 seed(0)에서는 채운 뒤 움직일 곳이 없어 섞기가 온다 */
    fr = await open("?stage=1&seed=4");
    const dead = { id: 1, m: 10, goals: [{ k: "pet", t: 5, n: 999 }], zones: [{ rows: ["0012", "3405", "1234", "5123"] }], boss: 0 };
    await fr.evaluate(d => { Play.start(d, [], 0); }, dead);
    await sleep(900);
    await fr.evaluate(() => { window.__u = Play.swap([0, 2], [1, 2]); });
    let shufSeen = null;
    for (let i = 0; i < 300 && !shufSeen; i++) {
      shufSeen = await fr.evaluate(() => Play.cur && Play.cur.k === "shuffle" ? { msg: document.getElementById("msg").textContent, fail: !!Play.cur.fail } : null);
      if (!shufSeen) await sleep(10);
    }
    await sleep(250);
    await page.screenshot({ path: SHOT + "/shuffle.png" });
    ok(!!shufSeen && !shufSeen.fail && /섞는 중/.test(shufSeen.msg), "a move that leaves no moves animates a shuffle with 섞는 중…", shufSeen);
    const moved = await fr.evaluate(() => Play.sprites().some(s => Math.abs(s.x - s.c) > .05 || Math.abs(s.y - s.r) > .05));
    ok(moved, "tiles are moving during the shuffle");
    ok(await fr.evaluate(() => window.__u) === true, "the move was accepted");
    await idle(fr);
    ok(await fr.evaluate(() => PZ.allMoves(Play.G.B).length > 0), "moves exist after the shuffle");
    ok(await fr.evaluate(() => Play.check().length === 0), "screen matches board after the shuffle", await fr.evaluate(() => Play.check()));
    ok(await fr.evaluate(() => !/섞는 중/.test(document.getElementById("msg").textContent)), "shuffle message goes away");
    ok((await frameErrs(fr)).length === 0, "no screen errors (8b)", await frameErrs(fr));

    /* ===== 8c: 졌는데 움직일 곳도 없는 판에서 "이동 +5" → 섞어서 보여준다 (멈춘 판으로 남지 않는다) ===== */
    await fr.evaluate(() => {
      const G = Play.G, B = G.B, pat = ["0123", "4501", "2345", "0123"];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) B.tile[r][c].t = +pat[r][c];
      G.moves = 0; G.over = "lose"; PZH.me().pz.it.plus5 = 1; Play.sync();
    });
    ok(await fr.evaluate(() => PZ.allMoves(Play.G.B).length) === 0, "8c: dead lost board set up");
    await fr.evaluate(() => document.getElementById("bPlus").click());
    let sh2 = null;
    for (let i = 0; i < 300 && !sh2; i++) { sh2 = await fr.evaluate(() => Play.cur && Play.cur.k === "shuffle"); if (!sh2) await sleep(10); }
    ok(!!sh2, "8c: +5 on a dead board animates a shuffle");
    await idle(fr);
    ok(await fr.evaluate(() => !Play.G.over && Play.G.moves === 5 && PZ.allMoves(Play.G.B).length > 0), "8c: after +5 the board has moves", await fr.evaluate(() => [Play.G.over, Play.G.moves]));
    ok(await fr.evaluate(() => Play.check().length === 0), "8c: screen matches board", await fr.evaluate(() => Play.check()));
    ok((await frameErrs(fr)).length === 0, "no screen errors (8c)", await frameErrs(fr));

    /* ===== 섞기 뒤 안 보이는 펫: 얼음 아래 칸에 떨어진 펫이 섞기로 위 칸에 가도 보여야 한다 (스테이지 40) ===== */
    const hid = [];
    let rebuilt = 0;
    const onErr = m => { if (m.type() === "error" && /판과 달라서/.test(m.text())) rebuilt++; };
    page.on("console", onErr);
    /* 통로 스테이지(200)도: 통로로 넘어간 펫이 출구로 나와야 한다 (전에는 아래로 계속 빠져 사라졌다) */
    for (const [st, sd] of [[160, 31], [200, 31], [40, 31]]) {
    fr = await open("?stage=" + st + "&seed=" + sd);
    for (let t = 0; t < 8; t++) {
      await sleep(300);
      await fr.evaluate(async t => {
        const G = Play.G; if (G.over) { G.moves += 5; G.over = false; }
        const R = PZ.allMoves(G.B); if (!R.length) return;
        const m = R[(t * 7) % R.length];
        await Play.swap([m[0], m[1]], [m[2], m[3]]);
        if (t % 3 === 2 && !G.over) { Play.busy = true; try { await Play.animate([PZ.shuffle(G)]); } finally { Play.busy = false; } }
      }, t);
      await idle(fr);
      hid.push(...await fr.evaluate(() => Play.sprites().filter(S => S.minY > S.y || Math.abs(S.y - S.r) > .5).map(S => S.id + "@" + S.r + "," + S.c + " y" + S.y.toFixed(1))));
    }
    }
    page.off("console", onErr);
    ok(hid.length === 0, "shuffle/portal: no pet hidden or left off its cell", hid.slice(0, 5));
    ok(rebuilt === 0, "shuffle: screen never had to be rebuilt", rebuilt);
    ok(await fr.evaluate(() => Play.check().length === 0), "shuffle: screen matches board", await fr.evaluate(() => Play.check()));
    await page.screenshot({ path: SHOT + "/s40-after-shuffles.png" });

    ok(errs.length === 0, "no page errors", errs);
  } catch (e) {
    fail++; console.log("❌ exception: " + (e && e.stack || e));
  } finally {
    await browser.close();
    srv.kill();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
