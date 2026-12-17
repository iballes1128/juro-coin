/* 펫 퍼즐 게임 화면. 규칙은 PZ(core.js)가 정하고, 여기서는 PZ.step 이 돌려준 phases를 애니메이션으로 보여준다.
   전역 Play. 그림은 PZA(art.js). 계정은 PZH(주로월드 다리: me/save/now ...)만 쓴다.

   화면 상태(sprites)는 판(G.B)과 따로 갖는다: step 이 판을 이미 끝 상태로 바꿔 놓기 때문.
   phase를 하나씩 적용하면서 화면을 끝 상태로 따라가게 하고, 끝나면 Play.check()로 같은지 본다. */
(function (root) {
  const $ = id => document.getElementById(id);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const CHEER = ["", "", "좋아요!", "멋져요!", "대단해요!", "최고예요!!", "전설이에요!!!"];
  const HINT_MS = 5000; // 가만히 있으면 이만큼마다 다음 힌트
  const BOOST = { bh: "h", bb: "b", br: "r", h: "h", b: "b", r: "r" };

  let H = null;              // PZH
  let G = null;              // PZ 게임
  let VB = null;             // 화면에 그리는 판 (구역이 바뀌는 동안은 옛 판)
  let cv, cx, dpr = 1, CW = 0, CS = 40, OX = 0, OY = 0;
  let spr = new Map();       // id -> sprite
  let fx = [];
  let dIce = [], dBox = [];  // 화면에 보이는 얼음/상자
  let D = null;              // 화면에 보이는 숫자 {moves, score, pet[], fruit, zone}
  let sel = null, down = null, lastAct = 0, hint = null, lastCheer = 1;
  let ranked = null;         // 힌트 순서 (PZ.rankMoves). 판이 바뀌면 null로 두고 다시 잰다
  let stuck = false;
  let rafOn = false;         // 그리기 루프가 도는 중 (게임 화면이 숨으면 멈춘다)

  const P = {
    ready: false, busy: false, mode: null, cur: null, stage: null, hint: null,
    onEnd: null, onBack: null,
    get G() { return G; },
    get running() { return rafOn; },
  };

  /* ---------- 계정 아이템 ---------- */
  const pz = () => { const m = H.me(); m.pz = m.pz || {}; m.pz.it = m.pz.it || {}; return m.pz; };
  const itemN = k => Math.max(0, pz().it[k] | 0);
  function spend(k) {
    const it = pz().it;
    if ((it[k] | 0) <= 0) return false;
    it[k] = (it[k] | 0) - 1;
    if (G) { G.nIt = G.nIt || {}; G.nIt[k] = (G.nIt[k] | 0) + 1; } // 플레이 기록용: 이 판에서 쓴 아이템
    try { const r = H.save(); if (r && r.catch) r.catch(e => console.error("퍼즐 아이템 저장 실패", e)); } catch (e) { console.error("퍼즐 아이템 저장 실패", e); }
    return true;
  }

  /* ---------- 판 크기 ---------- */
  function fit() {
    dpr = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    if (!r.width) return;
    CW = r.width; cv.width = Math.round(CW * dpr); cv.height = Math.round(CW * dpr);
    if (!VB) return;
    const B = VB;
    CS = CW / Math.max(B.W, B.H, 7);
    OX = (CW - B.W * CS) / 2; OY = (CW - B.H * CS) / 2;
  }
  const cxp = x => OX + x * CS + CS / 2, cyp = y => OY + y * CS + CS / 2;
  const live = (r, c) => VB && r >= 0 && r < VB.H && c >= 0 && c < VB.W && VB.on[r][c];

  /* ---------- 화면 타일 ---------- */
  function mkSprite(T, r, c, y) {
    const S = { id: T.id, t: T.t, sp: T.sp || 0, chain: T.chain ? 1 : 0, r, c, x: c, y: y == null ? r : y, vy: 0, s: 1, a: 1, die: 0, hl: 0, q: [], minY: -9 };
    spr.set(S.id, S);
    return S;
  }
  const alive = () => [...spr.values()].filter(S => !S.die);
  const at = (r, c) => { for (const S of spr.values()) if (!S.die && S.r === r && S.c === c) return S; return null; };
  /* 새 펫이 위에서 떨어져 들어올 시작 줄: 상자, 쇠사슬 펫, 얼음 속 펫이 막는 곳 바로 아래 (core.fall의 blocked와 같다) */
  function stuckAt(r, c) { if (dBox[r][c]) return true; const S = at(r, c); return !!S && (!!S.chain || dIce[r][c] > 0); }
  function segTop(r, c) { let rr = r; while (live(rr - 1, c) && !stuckAt(rr - 1, c)) rr--; return rr; }

  /* 판 전체를 G.B 에서 다시 만든다. drop: 위에서 떨어지며 나타남. pre: 다음 섞기 phase(있으면 섞기 전 자리로 둔다) */
  function rebuild(drop, pre) {
    spr = new Map(); fx = []; sel = null; hint = null; ranked = null;
    const B = VB = G.B, back = new Map();
    if (pre) pre.map.forEach(m => back.set(m.id, m));
    dIce = B.ice.map(a => a.slice()); dBox = B.box.map(a => a.slice());
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
      const T = B.on[r][c] && !B.box[r][c] && B.tile[r][c];
      if (!T) continue;
      const b = back.get(T.id);
      const rr = b ? b.from[0] : r, cc = b ? b.from[1] : c;
      const S = mkSprite(T, rr, cc, drop ? rr - B.H - 1 : rr);
      S.x = cc;
      if (drop) S.minY = -0.6;
    }
    fit();
  }

  /* ---------- 숫자/목표 ---------- */
  /* 화면에 보이는 상태로 만든 G 모양. 목표 숫자는 규칙(PZ.goalLeft)이 센다: 승리 판정과 어긋나지 않게 */
  function viewG() {
    return { def: G.def, petCnt: D.pet, score: D.score, fruitGot: D.fruit, zone: D.zone,
      B: { H: VB.H, W: VB.W, on: VB.on, ice: dIce, box: dBox } };
  }
  const goalLeft = g => PZ.goalLeft(viewG(), g);
  function syncD() { D = { moves: G.moves, score: G.score, pet: G.petCnt.slice(), fruit: G.fruitGot, zone: G.zone }; }
  function goalIcon(g) {
    const c = document.createElement("canvas"); c.width = c.height = 76; const x = c.getContext("2d");
    if (g.k === "pet") { const S = PZA.spr()[g.t]; if (S) x.drawImage(S, 0, 0, 76, 76); }
    else if (g.k === "ice") PZA.drawIce(x, 38, 38, 62, 1);
    else if (g.k === "box") PZA.drawBox(x, 38, 38, 62, 1);
    else if (g.k === "fruit") PZA.drawFruit(x, 38, 40, 76, 0);
    else { x.font = "44px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("🎯", 38, 40); }
    return c;
  }
  function buildGoals() {
    const [s2, s3] = PZ.starCuts(G.def), sp = document.querySelectorAll(".bar span");
    sp[1].style.left = (s2 / s3 * 99).toFixed(1) + "%"; sp[2].style.left = "99%";
    const el = $("goals"); el.innerHTML = "";
    G.def.goals.forEach((g, i) => {
      const w = document.createElement("div"); w.className = "gl"; w.id = "g" + i;
      w.appendChild(goalIcon(g)); const s = document.createElement("span"); w.appendChild(s); el.appendChild(w);
    });
  }
  const kr = v => v >= 1e4 ? (Math.round(v / 1e3) / 10) + "만" : v.toLocaleString();
  function ui() {
    if (!G) return;
    $("mv").textContent = Math.max(0, D.moves);
    $("mvBox").classList.toggle("low", D.moves <= 3);
    $("scv").textContent = D.score.toLocaleString();
    G.def.goals.forEach((g, i) => {
      const L = goalLeft(g), w = $("g" + i); if (!w) return;
      w.classList.toggle("ok", L === 0);
      w.querySelector("span").textContent = g.k === "score" ? (L === 0 ? "완료" : kr(L) + "점") : L;
    });
    const [base, top] = PZ.starCuts(G.def); // 스테이지마다 정한 별 기준 (core와 같은 값)
    $("bi").style.width = Math.min(100, D.score / top * 100) + "%";
    const st = D.score >= top ? 3 : D.score >= base ? 2 : 1;
    document.querySelectorAll(".bar span").forEach((s, i) => s.classList.toggle("on", [0, base, top][i] <= D.score && i < st));
    const nz = G.def.zones.length;
    $("zn").hidden = nz < 2; $("zn").textContent = "구역 " + (D.zone + 1) + "/" + nz;
    $("nHam").textContent = itemN("hammer");
    $("bHam").disabled = itemN("hammer") <= 0 || !!G.over;
    $("bHam").classList.toggle("on", P.mode === "hammer");
    cv.classList.toggle("ham", P.mode === "hammer");
    const lost = G.over === "lose";
    $("bPlus").hidden = !(lost && itemN("plus5") > 0);
    $("nPlus").textContent = itemN("plus5");
    $("bQuit").hidden = !(lost && itemN("plus5") > 0) && !stuck;
    $("tip").textContent = P.mode === "hammer" ? "깰 칸을 눌러요 (이동은 그대로)" : lost && itemN("plus5") > 0 ? "이동을 다 썼어요. 이어서 할까요?" : "";
  }
  P.ui = ui;
  P.goalIcon = goalIcon; // 지도 시작 창도 같은 목표 그림을 쓴다
  function msg(t) { $("msg").textContent = t || ""; }
  function cheer(n) {
    if (n < 2 || n <= lastCheer) return; lastCheer = n;
    const el = $("cheer"); el.textContent = CHEER[Math.min(n, CHEER.length - 1)];
    el.classList.remove("go"); void el.offsetWidth; el.classList.add("go");
  }

  /* ---------- 움직임 ---------- */
  function settled() {
    for (const S of spr.values()) {
      if (S.die || S.q.length) return false;
      if (Math.abs(S.x - S.c) > .01 || Math.abs(S.y - S.r) > .01) return false;
    }
    return true;
  }
  async function waitSettle(max) { const t0 = performance.now(); await wait(20); while (!settled() && performance.now() - t0 < (max || 4000)) await wait(16); }
  function goTo(S, r, c, via) { S.r = r; S.c = c; S.q.push({ r, c, via: via || 0, st: 0 }); }

  /* ---------- phases ---------- */
  function popFx(S) { fx.push({ k: "pop", x: S.x, y: S.y, col: S.t < 6 ? PZA.PETS[S.t][2] : S.t === 8 ? "#ff4d6a" : "#ffffff", t: 0 }); }
  function itemFx(e) {
    if (e.t !== 7) return;
    if (e.sp === "h") fx.push({ k: "h", r: e.r, c: e.c, t: 0 });
    else if (e.sp === "v") fx.push({ k: "v", r: e.r, c: e.c, t: 0 });
    else if (e.sp === "b") fx.push({ k: "b", r: e.r, c: e.c, t: 0, n: 1 });
    else if (e.sp === "w") fx.push({ k: "x", r: e.r, c: e.c, t: 0 });
  }
  function killOne(e, ph) {
    const S = spr.get(e.id);
    if (S && !S.die) { S.die = 1; S.hl = 0; popFx(S); }
    if (e.t < 6) D.pet[e.t]++;
    itemFx(e);
    ph._done.add("k" + e.id);
  }
  function hitLayer(kind, r, c, ph) {
    const key = kind + r + "," + c;
    if (ph._done.has(key)) return;
    ph._done.add(key);
    const L = kind === "i" ? dIce : dBox;
    if (L[r][c] > 0) L[r][c]--;
    fx.push({ k: "chip", x: c, y: r, t: 0, col: kind === "i" ? "#bfe9ff" : "#c98a4b" });
  }
  async function doBlast(ph) {
    ph._done = ph._done || new Set();
    cheer(ph.chain);
    ph.killed.forEach(e => { if (!ph._done.has("k" + e.id)) killOne(e, ph); });
    ph.ice.forEach(([r, c]) => hitLayer("i", r, c, ph));
    ph.box.forEach(([r, c]) => hitLayer("b", r, c, ph));
    (ph.born || []).forEach(b => {
      const S = at(b.r, b.c);
      if (!S) return;
      if (S.t < 6) D.pet[S.t]++;
      S.t = b.t; S.sp = b.sp; S.chain = 0; S.s = 1.6;
      fx.push({ k: "born", x: b.c, y: b.r, t: 0 });
    });
    D.score += ph.pts;
    ui();
    await wait(240);
  }
  async function doRainbow(ph, next) {
    const nb = next && next.k === "blast" ? next : null;
    if (nb) nb._done = nb._done || new Set();
    const orb = { k: "orb", r: ph.o[0], c: ph.o[1], t: 0, on: 1 };
    fx.push(orb);
    const tgt = ph.targets.map(([r, c]) => ({ r, c, S: at(r, c) }));
    if (ph.conv && nb) tgt.forEach(o => {
      const S = o.S; if (!S || S.t >= 6) return;
      const e = nb.killed.find(k => k.r === o.r && k.c === o.c);
      if (!e) return;
      D.pet[S.t]++;
      S.t = e.t; S.sp = e.sp; S.s = 1.4;
    });
    const kinds = new Set(tgt.filter(o => o.S && o.S.t < 6).map(o => o.S.t));
    const all = !ph.conv && (kinds.size > 1 || tgt.some(o => dBox[o.r][o.c]));
    ui();
    P.stage = "beam";
    for (const o of tgt) {
      if (o.S) { o.S.hl = 1; if (!all) fx.push({ k: "beam", r: ph.o[0], c: ph.o[1], S: o.S, t: 0 }); }
      await wait(all ? 8 : 45);
    }
    await wait(all ? 250 : 420);
    P.stage = "pop";
    for (const o of tgt) {
      if (nb) {
        const e = o.S && nb.killed.find(k => k.id === o.S.id);
        if (e && !nb._done.has("k" + e.id)) killOne(e, nb);
        if (nb.ice.some(p => p[0] === o.r && p[1] === o.c)) hitLayer("i", o.r, o.c, nb);
        if (nb.box.some(p => p[0] === o.r && p[1] === o.c)) hitLayer("b", o.r, o.c, nb);
      }
      ui();
      await wait(all ? 22 : 85);
    }
    P.stage = null;
    orb.on = 0;
    await wait(150);
  }
  async function doWing(ph) {
    const S = at(ph.to[0], ph.to[1]);
    if (S) S.hl = 1;
    fx.push({ k: "fly", x0: ph.o[1], y0: ph.o[0], tr: ph.to[0], tc: ph.to[1], t0: performance.now(), dur: 520, carry: ph.carry });
    await wait(520);
    if (ph.carry === "h") fx.push({ k: "h", r: ph.to[0], c: ph.to[1], t: 0 });
    else if (ph.carry === "v") fx.push({ k: "v", r: ph.to[0], c: ph.to[1], t: 0 });
    else if (ph.carry === "b") fx.push({ k: "b", r: ph.to[0], c: ph.to[1], t: 0, n: 1 });
  }
  async function doFall(ph) {
    const stack = {}; // 열마다 새로 나온 수
    const order = new Map(); // id -> 마지막 기록 순서
    ph.moves.forEach((m, i) => {
      order.set(m.id, i);
      if (m.from === "new") {
        const c = m.to[1], top = segTop(m.to[0], c), k = stack[c] = (stack[c] || 0) + 1;
        const S = mkSprite({ id: m.id, t: m.t != null ? m.t : 0, sp: 0, chain: 0 }, m.to[0], c, top - k);
        S.minY = top - .6; S.r = m.to[0]; S.c = c;
        S.q.push({ r: m.to[0], c, via: 0, st: 0 });
      } else {
        const S = spr.get(m.id);
        if (S) goTo(S, m.to[0], m.to[1], m.via);
      }
    });
    await waitSettle();
    if (ph.fruitCells && ph.fruitCells.length) {
      ph.fruitCells.forEach(([r, c]) => {
        const L = alive().filter(S => S.t === 8 && S.r === r && S.c === c).sort((a, b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1));
        const S = L[0];
        if (!S) return;
        S.die = 1; S.fruit = 1;
        fx.push({ k: "fruit", x: c, y: r, t: 0 });
      });
      D.fruit += ph.fruitOut;
      ui();
      await wait(260);
    }
  }
  /* 섞기: 글씨를 띄우고, 타일이 가운데로 모였다가 빙글 돌며 새 자리로 흩어진다 */
  async function doShuffle(ph) {
    const t = ph.fail ? "움직일 곳이 없어요" : "섞는 중…";
    msg(t);
    const ban = $("shuf"); ban.textContent = "🔀 " + t; ban.classList.remove("go"); void ban.offsetWidth; ban.classList.add("go");
    const cr = (VB.H - 1) / 2, cc = (VB.W - 1) / 2;
    const L = ph.map.map(m => [spr.get(m.id), m]).filter(x => x[0] && !x[0].die);
    P.stage = "gather";
    L.forEach(([S]) => { S.spin = 1; S.vy = 0; S.minY = -9; S.q = [{ r: S.r + (cr - S.r) * .6, c: S.c + (cc - S.c) * .6, via: 0, st: 0 }]; });
    await wait(420);
    P.stage = "spread";
    L.forEach(([S, m]) => { S.q = []; S.vy = 0; S.t = m.t; S.sp = m.sp || 0; goTo(S, m.to[0], m.to[1]); });
    await waitSettle();
    L.forEach(([S]) => { S.spin = 0; });
    P.stage = null;
    if (ph.fail) stuck = true; else msg("");
  }
  async function doZone(ph, rest) {
    banner("🌟 다음 구역!");
    for (const S of spr.values()) { S.die = 1; S.slow = 1; }
    await wait(700);
    D.zone = ph.to;
    rebuild(true, rest.find(p => p.k === "shuffle"));
    lastCheer = 1;
    ui();
    await waitSettle();
  }
  function banner(t) { const el = $("zban"); el.textContent = t; el.classList.remove("go"); void el.offsetWidth; el.classList.add("go"); }

  /* 구역이 여러 개면 시작 전에 마지막 구역부터 첫 구역까지 차례로 보여준다 (누르면 건너뜀) */
  let pvSkip = false;
  async function preview(g) {
    const zs = g.def.zones, real = g.B;
    if (zs.length < 2) return;
    P.busy = true; P.preview = true; pvSkip = false;
    const skip = () => { pvSkip = true; };
    cv.addEventListener("pointerdown", skip);
    try {
      for (let z = zs.length - 1; z >= 1 && !pvSkip && G === g; z--) {
        g.B = PZ.makeBoard(zs[z], PZ.mulberry32((g.seed ^ (z * 7919)) >>> 0));
        D.zone = z; fit(); rebuild(true); ui();
        banner("구역 " + (z + 1) + " 미리보기");
        for (let t = 0; t < 1500 && !pvSkip; t += 50) await wait(50);
      }
    } finally {
      cv.removeEventListener("pointerdown", skip);
      if (G === g) {
        g.B = real; D.zone = 0; fit(); rebuild(true); ui();
        if (!pvSkip) banner("구역 1 시작!");
        P.busy = false; P.preview = false; lastAct = performance.now();
        if (leaveAsk) { const go = leaveGo; leaveAsk = false; leaveGo = null; setTimeout(() => leave(go || undefined), 0); }
      }
    }
  }
  P.previewDone = () => !P.preview;

  async function doEnd(ph) {
    if (ph.result === "win") {
      if (ph.itemPts > 0) { msg("남은 아이템 +" + ph.itemPts.toLocaleString()); await wait(700); }
      const n = D.moves;
      if (n > 0) {
        msg("남은 이동 보너스!");
        const per = Math.round(ph.bonus / n), dt = n > 15 ? 30 : 60;
        for (let i = 0; i < n; i++) { D.moves--; D.score += per; ui(); await wait(dt); }
      }
      msg("🎉 성공!");
    } else msg("");
  }

  /* phase 목록을 차례로 보여준다 */
  async function animate(phases) {
    for (let i = 0; i < phases.length; i++) {
      const ph = phases[i];
      P.cur = ph;
      try {
        if (ph.k === "swap") {
          const A = at(ph.a[0], ph.a[1]), B = at(ph.b[0], ph.b[1]);
          if (A) goTo(A, ph.b[0], ph.b[1]);
          if (B) goTo(B, ph.a[0], ph.a[1]);
          await waitSettle();
        } else if (ph.k === "blast") await doBlast(ph);
        else if (ph.k === "rainbow") await doRainbow(ph, phases[i + 1]);
        else if (ph.k === "wing") await doWing(ph);
        else if (ph.k === "fall") await doFall(ph);
        else if (ph.k === "shuffle") await doShuffle(ph);
        else if (ph.k === "zone") await doZone(ph, phases.slice(i + 1));
        else if (ph.k === "items") { msg("남은 아이템 터뜨리기!"); await wait(500); }
        else if (ph.k === "end") await doEnd(ph);
      } catch (e) {
        console.error("퍼즐 애니메이션 오류 (" + ph.k + ")", e);
        (window.__errs = window.__errs || []).push("animate " + ph.k + ": " + e.message);
      }
    }
    P.cur = null; P.stage = null;
    for (const S of spr.values()) S.hl = 0;
    await waitSettle(1500);
    // 끝 상태로 맞춘다 (숫자는 규칙 쪽이 정답). 화면이 판과 다르면 판에서 다시 그린다
    const bad = P.check();
    if (bad.length) { console.error("퍼즐 화면이 판과 달라서 다시 그려요", bad); rebuild(false); }
    syncD();
    lastCheer = 1;
    ui();
  }
  P.animate = animate;

  /* 화면이 판과 같은지 (e2e용). 다른 곳 목록을 돌려준다 */
  P.check = function () {
    const out = [], B = G.B, seen = new Set();
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
      if (!B.on[r][c]) continue;
      if ((dIce[r][c] | 0) !== (B.ice[r][c] | 0)) out.push("ice " + r + "," + c);
      if ((dBox[r][c] | 0) !== (B.box[r][c] | 0)) out.push("box " + r + "," + c);
      const T = !B.box[r][c] && B.tile[r][c];
      if (!T) continue;
      const S = spr.get(T.id);
      if (!S || S.die) { out.push("missing " + T.id + " @" + r + "," + c); continue; }
      seen.add(T.id);
      if (S.minY > r + .01 || S.a < .99) out.push("hidden " + T.id + " @" + r + "," + c);
      if (S.r !== r || S.c !== c) out.push("pos " + T.id + " " + S.r + "," + S.c + " vs " + r + "," + c);
      if (S.t !== T.t || (S.sp || 0) !== (T.sp || 0)) out.push("type " + T.id + " " + S.t + S.sp + " vs " + T.t + T.sp);
      if (!!S.chain !== !!T.chain) out.push("chain " + T.id);
    }
    alive().forEach(S => { if (!seen.has(S.id)) out.push("extra " + S.id + " @" + S.r + "," + S.c); });
    return out;
  };
  P.sprites = () => alive().map(S => ({ id: S.id, t: S.t, sp: S.sp, r: S.r, c: S.c, x: S.x, y: S.y, hl: S.hl, die: S.die, chain: S.chain, minY: S.minY }));
  P.sync = function () { rebuild(false); syncD(); ui(); };
  P.cellXY = (r, c) => ({ x: cxp(c), y: cyp(r) });
  /* 마지막 입력이 ms 뒤(음수면 그만큼 전)였던 것으로 둔다 (e2e: 힌트 시계 앞당기기) */
  P.idleSince = ms => { lastAct = performance.now() + ms; hint = null; P.hint = null; };

  /* ---------- 한 수 ---------- */
  async function swap(a, b) {
    if (P.busy || !G || G.over || P.mode) return false;
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1 || !live(a[0], a[1]) || !live(b[0], b[1])) return false;
    P.busy = true; sel = null; hint = null; P.hint = null; ranked = null; msg("");
    try {
      const ph = PZ.step(G, [a[0], a[1], b[0], b[1]]);
      if (ph) G.nSw = (G.nSw | 0) + 1; // 플레이 기록용: 쓴 이동 수
      if (!ph) {
        const A = at(a[0], a[1]), B = at(b[0], b[1]);
        const fixed = !A || !B || A.chain || B.chain || dBox[a[0]][a[1]] || dBox[b[0]][b[1]] || dIce[a[0]][a[1]] || dIce[b[0]][b[1]]; // 얼음 속 펫은 꿈쩍만
        if (fixed) { if (A) { A.x += (b[1] - a[1]) * .15; A.y += (b[0] - a[0]) * .15; } await waitSettle(); }
        else {
          goTo(A, b[0], b[1]); goTo(B, a[0], a[1]); await waitSettle();
          goTo(A, a[0], a[1]); goTo(B, b[0], b[1]); await waitSettle();
        }
        return false;
      }
      D.moves = G.over === "win" ? D.moves - 1 : G.moves; // 이기면 G.moves는 0(보너스로 바뀜)
      ui();
      await animate(ph);
      return true;
    } finally {
      P.busy = false; lastAct = performance.now();
      afterTurn();
    }
  }
  P.swap = swap;

  async function useHammer(r, c) {
    P.mode = null;
    if (P.busy || !G || G.over || itemN("hammer") <= 0) { ui(); return false; }
    const ph = PZ.hammer(G, r, c);
    if (!ph) { msg("깰 수 없는 칸이에요"); ui(); return false; }
    spend("hammer");
    P.busy = true; ui();
    try {
      fx.push({ k: "ham", x: c, y: r, t: 0 });
      await wait(220);
      await animate(ph);
      return true;
    } finally { P.busy = false; lastAct = performance.now(); afterTurn(); }
  }
  P.hammer = useHammer;

  let ended = false;
  function endGame(result) {
    if (ended) return; ended = true;
    const st = result === "win" ? PZ.stars(G) : 0;
    ui();
    const f = P.onEnd || defaultEnd;
    try { f(result, st, G); } catch (e) { (window.__errs = window.__errs || []).push("onEnd: " + e.message); }
  }
  function afterTurn() {
    if (!G) return;
    ranked = null; // 판이 바뀌었다: 힌트 순서를 다시 잰다
    if (leaveAsk) { leaveAsk = false; const go = leaveGo; if (!G.over && !ended) setTimeout(() => leave(go), 0); } // 연출 중에 누른 ← 지도 (또는 뒤로가기)
    if (stuck && !G.over && PZ.hasMove(G.B)) stuck = false; // 망치로 길이 열렸으면 풀린다
    if (G.over === "win") return endGame("win");
    if (G.over === "lose" && itemN("plus5") <= 0) return endGame("lose");
    ui();
  }
  async function plus5() {
    if (P.busy || G.over !== "lose" || !spend("plus5")) return;
    const sh = PZ.addMoves(G, 5); // 움직일 곳이 없는 판이면 섞기 phase가 온다
    syncD(); msg("이동 +5!"); ui();
    if (!sh) return;
    P.busy = true; ui();
    try { await animate([sh]); }
    finally { P.busy = false; lastAct = performance.now(); afterTurn(); }
  }
  /* 지도(PZMap)가 onEnd를 정하지 않았을 때만 쓰는 간단한 창. 하트 없이 다시 하는 버튼은 두지 않는다 */
  function defaultEnd(result, stars) {
    $("ovc").innerHTML = (result === "win"
      ? `<h2>🎉 스테이지 ${G.def.id} 성공!</h2><div class="st">${"⭐".repeat(stars)}</div><div>점수 <b>${G.score.toLocaleString()}</b>점</div>`
      : `<h2>😢 아쉬워요</h2><div style="color:#c9c7e6">이동 횟수를 다 썼어요</div>`) +
      `<div class="btns"><button class="btn g" id="ovClose">닫기</button></div>`;
    $("ov").style.display = "flex";
    $("ovClose").onclick = () => { $("ov").style.display = "none"; };
  }
  /* 게임 중에 지도로 나가기: 하트는 이미 썼으니 한 번 묻는다 */
  let leaveAsk = false, leaveGo = null;
  /* go: 나가기를 고르면 할 일 (기본: 지도로). 주로월드의 뒤로가기는 "퍼즐 닫기"를 준다 */
  function leave(go) {
    const closing = typeof go === "function"; // 주로월드 뒤로가기: 퍼즐 전체를 닫는다
    go = closing ? go : P.onBack;
    if (!go) return;
    if (P.busy) { leaveAsk = true; leaveGo = closing ? go : null; return; } // 연출이 끝나면 묻는다
    leaveAsk = false; leaveGo = null;
    if (!G || G.over || ended) { go(); return; }
    $("ovc").innerHTML = closing ? `<h2>펫 퍼즐을 닫을까요?</h2><div class="sub">하트는 돌려받지 못해요.</div>` : `<h2>지도로 나갈까요?</h2><div class="sub">하트는 돌려받지 못해요. 나갈까요?</div>`;
    $("ovc").innerHTML += `<div class="btns"><button class="btn g" id="pzStay">계속하기</button><button class="btn" id="pzLeave">나가기</button></div>`;
    $("ov").style.display = "flex";
    $("pzStay").onclick = () => { $("ov").style.display = "none"; lastAct = performance.now(); };
    $("pzLeave").onclick = () => { $("ov").style.display = "none"; ended = true; try { if (P.onQuit) P.onQuit(G); } catch (e) { (window.__errs = window.__errs || []).push("onQuit: " + e.message); } go(); };
  }
  /* 주로월드(index.html)가 뒤로가기 때 묻는다: 하트를 쓴 판이 아직 안 끝났으면(결과 처리 전 포함) 바로 닫지 않는다.
     이기는 수의 연출 중에는 G.over가 벌써 "win"이지만 저장(onEnd)은 연출 뒤라서, 그때 닫으면 깬 기록이 사라진다 */
  P.wantsLeaveConfirm = () => !!(G && !ended && $("game").classList.contains("on"));
  P.askLeave = go => leave(go);

  /* ---------- 입력: 밀기 또는 두 번 누르기 ---------- */
  function cellOf(e) {
    const b = cv.getBoundingClientRect();
    return [Math.floor((e.clientY - b.top - OY) / CS), Math.floor((e.clientX - b.left - OX) / CS), e.clientX, e.clientY];
  }
  function bindInput() {
    cv.addEventListener("pointerdown", e => {
      lastAct = performance.now(); hint = null; P.hint = null;
      if (P.busy || !G) return;
      const [r, c, x, y] = cellOf(e);
      if (!live(r, c)) return;
      if (P.mode === "hammer") { useHammer(r, c); return; }
      if (G.over) return;
      if (!at(r, c)) return;
      down = { r, c, x, y };
      if (sel && Math.abs(sel[0] - r) + Math.abs(sel[1] - c) === 1) { const s = sel; sel = null; down = null; swap(s, [r, c]); }
      else sel = [r, c];
    });
    cv.addEventListener("pointermove", e => {
      if (!down) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < CS * .35) return;
      const d = down; down = null; sel = null;
      if (Math.abs(dx) > Math.abs(dy)) swap([d.r, d.c], [d.r, d.c + Math.sign(dx)]);
      else swap([d.r, d.c], [d.r + Math.sign(dy), d.c]);
    });
    addEventListener("pointerup", () => { down = null; });
    addEventListener("resize", fit);
    $("bHam").onclick = () => {
      if (P.busy || !G || G.over || itemN("hammer") <= 0) return;
      P.mode = P.mode === "hammer" ? null : "hammer"; sel = null; ui();
    };
    $("bPlus").onclick = plus5;
    $("bQuit").onclick = () => { stuck = false; endGame("lose"); };
    $("bBack").onclick = () => leave();
  }

  /* ---------- 그리기 ---------- */
  let lastNow = 0;
  function step(S, k) {
    const seg = S.q[0];
    if (S.die) { if (S.slow) { S.a -= .035 * k; S.s = Math.max(.4, S.s - .012 * k); } else { S.a -= .14 * k; S.s += .05 * k; } return; }
    // 통로로 빨려 들어가는 중에는 크기를 되돌리지 않는다 (되돌리면 크기가 0.2에 끝없이 다가가기만 해서, 펫이 출구로 못 나오고 아래로 계속 빠졌다)
    if (!(seg && seg.via === "portal" && seg.st === 0)) S.s += (1 - S.s) * Math.min(1, .15 * k);
    if (!seg) { S.x += (S.c - S.x) * Math.min(1, .3 * k); S.y += (S.r - S.y) * Math.min(1, .3 * k); if (Math.abs(S.c - S.x) < .01) S.x = S.c; if (Math.abs(S.r - S.y) < .01) S.y = S.r; return; }
    if (seg.via === "portal" && seg.st === 0) {
      // 입구로 빨려 들어감 -> 출구 위에서 나옴
      S.y += .06 * k; S.s -= .12 * k;
      if (S.s <= .2) { seg.st = 1; S.x = seg.c; S.y = seg.r - .7; S.s = .2; S.vy = 0; S.minY = -9; }
      return;
    }
    S.x += (seg.c - S.x) * Math.min(1, .3 * k); if (Math.abs(seg.c - S.x) < .01) S.x = seg.c;
    if (S.y < seg.r) { S.vy += .025 * k; S.y = Math.min(seg.r, S.y + S.vy * k); }
    else { S.y += (seg.r - S.y) * Math.min(1, .3 * k); if (Math.abs(seg.r - S.y) < .01) S.y = seg.r; }
    if (S.x === seg.c && S.y === seg.r) { S.q.shift(); if (!S.q.length) { S.vy = 0; S.minY = -9; } } // 자리에 닿으면 가림 줄을 푼다 (섞기로 위 칸에 가도 보이게)
  }
  /* 그리기 루프: 게임 화면이 보일 때만 돈다 (지도에 있을 때는 멈춤). wake()로 다시 켠다 */
  function loop(now) {
    if (!$("game").classList.contains("on")) { rafOn = false; lastNow = 0; return; }
    requestAnimationFrame(loop);
    draw(now);
  }
  function wake() { if (!rafOn) { rafOn = true; lastNow = 0; requestAnimationFrame(loop); } }
  P.wake = wake;
  function draw(now) {
    if (!G || !VB || !cx) return;
    const k = lastNow ? Math.min(3, (now - lastNow) / 16.67) : 1; lastNow = now;
    if (!CS || cv.width !== Math.round(CW * dpr) || !CW) fit();
    const B = VB;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, CW, CW);
    // 칸 바탕 (아주 옅게: 잘린 판 모양이 보이게)
    cx.fillStyle = "rgba(255,255,255,.045)";
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) if (B.on[r][c]) { cx.beginPath(); cx.roundRect(OX + c * CS + 1.5, OY + r * CS + 1.5, CS - 3, CS - 3, CS * .18); cx.fill(); }
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) if (B.on[r][c] && dIce[r] && dIce[r][c]) PZA.drawIce(cx, cxp(c), cyp(r), CS, dIce[r][c]);
    if (sel) { const x = cxp(sel[1]), y = cyp(sel[0]), gl = cx.createRadialGradient(x, y, 0, x, y, CS * .6); gl.addColorStop(0, "rgba(255,226,122,.55)"); gl.addColorStop(1, "rgba(255,226,122,0)"); cx.fillStyle = gl; cx.beginPath(); cx.arc(x, y, CS * .6, 0, 7); cx.fill(); }
    if (P.mode === "hammer") { cx.strokeStyle = `rgba(255,207,77,${.35 + .25 * Math.sin(now / 150)})`; cx.lineWidth = 2; for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) if (B.on[r][c]) { cx.beginPath(); cx.roundRect(OX + c * CS + 3, OY + r * CS + 3, CS - 6, CS - 6, CS * .18); cx.stroke(); } }
    // 힌트: 5초 가만히 있으면 가장 좋은 수, 그 뒤 5초마다 다음 수 (끝나면 처음부터). 입력이 있으면 다시 5초
    const idle = performance.now() - lastAct;
    if (!P.busy && !G.over && !P.mode && !stuck && idle >= HINT_MS && B === G.B) {
      if (!ranked) ranked = PZ.rankMoves(G);
      hint = ranked.length ? ranked[(Math.floor(idle / HINT_MS) - 1) % ranked.length] : null;
    } else hint = null;
    P.hint = hint;
    if (hint) [[hint[0], hint[1]], [hint[2], hint[3]]].forEach(([r, c]) => { // 두 칸에 은은한 빛
      const x = cxp(c), y = cyp(r), a = .35 + .2 * Math.sin(now / 260), gl = cx.createRadialGradient(x, y, CS * .1, x, y, CS * .62);
      gl.addColorStop(0, `rgba(255,240,160,${a})`); gl.addColorStop(1, "rgba(255,240,160,0)"); cx.fillStyle = gl; cx.beginPath(); cx.arc(x, y, CS * .62, 0, 7); cx.fill();
    });
    // 빛줄기
    fx.forEach(f => {
      if (f.k !== "beam") return; f.t += k; if (f.S.die) { f.dead = 1; return; }
      const kk = Math.min(1, f.t / 7), x0 = cxp(f.c), y0 = cyp(f.r), x1 = cxp(f.S.x), y1 = cyp(f.S.y), xe = x0 + (x1 - x0) * kk, ye = y0 + (y1 - y0) * kk;
      const lg = cx.createLinearGradient(x0, y0, x1 + .01, y1 + .01); PZA.RB.forEach((col, i) => lg.addColorStop(i / 6, col));
      cx.save(); cx.globalCompositeOperation = "lighter"; cx.strokeStyle = lg; cx.lineCap = "round"; cx.shadowColor = "#fff"; cx.shadowBlur = 10; cx.lineWidth = CS * .13 * (1 + .25 * Math.sin(now / 60 + f.S.c)); cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(xe, ye); cx.stroke();
      cx.strokeStyle = "rgba(255,255,255,.9)"; cx.lineWidth = CS * .04; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(xe, ye); cx.stroke(); cx.restore();
    });
    fx = fx.filter(f => !f.dead);
    // 타일
    for (const S of [...spr.values()]) {
      step(S, k);
      if (S.die && S.a <= 0) { spr.delete(S.id); continue; }
      if (S.y < S.minY && S.y < S.r - .01) continue; // 위에서 떨어져 들어오는 중일 때만 가린다
      const px = cxp(S.x), py = cyp(S.y);
      const hinted = hint && !P.busy && ((hint[0] === S.r && hint[1] === S.c) || (hint[2] === S.r && hint[3] === S.c));
      cx.globalAlpha = Math.max(0, Math.min(1, S.a));
      if (hinted || S.spin) {
        // 힌트: 쉬지 않고 살랑살랑 / 섞기: 빙글
        const w = S.spin ? now / 70 + S.id : Math.sin(now / 160) * .09, k2 = S.spin ? .82 : 1 + Math.abs(Math.sin(now / 320)) * .06;
        cx.save(); cx.translate(px, py); cx.rotate(w); cx.scale(k2, k2); PZA.drawTile(cx, S, 0, 0, CS * .98 * S.s, now); cx.restore();
      }
      else PZA.drawTile(cx, S, px, py, CS * .98 * S.s, now);
      cx.globalAlpha = 1;
    }
    // 얼음 속 펫: 위에 얼음을 한 번 더 덮어 못 움직이는 것이 보이게
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) if (B.on[r][c] && dIce[r] && dIce[r][c]) PZA.drawFrozen(cx, cxp(c), cyp(r), CS, dIce[r][c], now);
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) if (B.on[r][c] && dBox[r] && dBox[r][c]) PZA.drawBox(cx, cxp(c), cyp(r), CS, dBox[r][c]);
    // 통로: 입구(칸 아래)와 출구(칸 위)에 같은 색 소용돌이
    let pi = 0;
    B.portal.forEach((ex, key) => {
      const [r, c] = key.split(",").map(Number), col = PZA.PORTAL[pi++ % PZA.PORTAL.length];
      PZA.drawPortal(cx, cxp(c), cyp(r), CS, col, "in", now);
      PZA.drawPortal(cx, cxp(ex[1]), cyp(ex[0]), CS, col, "out", now);
    });
    drawFx(now, k);
  }
  function drawFx(now, k) {
    fx = fx.filter(f => {
      if (f.k === "beam") return true;
      f.t += k;
      if (f.k === "orb") { if (!f.on) { f.fade = (f.fade == null ? 1 : f.fade) - .08 * k; if (f.fade <= 0) return false; } cx.globalAlpha = Math.max(0, f.fade == null ? 1 : f.fade); PZA.drawOrb(cx, cxp(f.c), cyp(f.r), CS, now, Math.min(.5, f.t / 30)); cx.globalAlpha = 1; return true; }
      if (f.k === "fly") {
        const kk = Math.min(1, (performance.now() - f.t0) / f.dur), e = kk * kk * (3 - 2 * kk), x1 = f.tc, y1 = f.tr;
        const x = f.x0 + (x1 - f.x0) * e, y = f.y0 + (y1 - f.y0) * e - Math.sin(kk * Math.PI) * 1.6;
        cx.save(); cx.globalCompositeOperation = "lighter";
        for (let i = 1; i < 6; i++) { const q = Math.max(0, kk - i * .04), ee = q * q * (3 - 2 * q); cx.fillStyle = `rgba(255,255,255,${.35 - i * .06})`; cx.beginPath(); cx.arc(cxp(f.x0 + (x1 - f.x0) * ee), cyp(f.y0 + (y1 - f.y0) * ee - Math.sin(q * Math.PI) * 1.6), CS * (.2 - i * .025), 0, 7); cx.fill(); }
        cx.restore();
        PZA.drawTile(cx, { t: 7, sp: "w", c: 0 }, cxp(x), cyp(y), CS * .9, now);
        if (f.carry) PZA.drawTile(cx, { t: 7, sp: f.carry, c: 0 }, cxp(x), cyp(y) + CS * .25, CS * .55, now);
        return kk < 1;
      }
      if (f.k === "pop" || f.k === "chip") {
        const a = 1 - f.t / 16; if (a <= 0) return false; const px = cxp(f.x), py = cyp(f.y);
        cx.save(); cx.globalAlpha = a; cx.fillStyle = f.col; cx.strokeStyle = "#fff";
        for (let i = 0; i < 7; i++) { const an = i * .9 + f.x, d = CS * (.15 + f.t * .035); if (f.k === "chip") cx.fillRect(px + Math.cos(an) * d - 3, py + Math.sin(an) * d + f.t * 1.2 - 3, 6, 6); else { cx.beginPath(); cx.arc(px + Math.cos(an) * d, py + Math.sin(an) * d, CS * .06 * a + 1, 0, 7); cx.fill(); } }
        if (f.k === "pop") { cx.lineWidth = 2; cx.beginPath(); cx.arc(px, py, CS * (.2 + f.t * .03), 0, 7); cx.stroke(); }
        cx.restore(); return true;
      }
      if (f.k === "fruit") {
        const a = 1 - f.t / 40; if (a <= 0) return false;
        cx.save(); cx.globalAlpha = a; PZA.drawFruit(cx, cxp(f.x), cyp(f.y) - f.t * CS * .03, CS * (1 + f.t * .01), now);
        cx.fillStyle = "#fff"; cx.font = `900 ${Math.round(CS * .4)}px sans-serif`; cx.textAlign = "center"; cx.fillText("+1", cxp(f.x) + CS * .35, cyp(f.y) - CS * .3 - f.t * CS * .02); cx.restore(); return true;
      }
      if (f.k === "ham") {
        const a = 1 - f.t / 24; if (a <= 0) return false; const px = cxp(f.x), py = cyp(f.y);
        cx.save(); cx.globalAlpha = a; cx.translate(px + CS * .25, py - CS * .25); cx.rotate(-.9 + Math.min(1, f.t / 8) * 1.1);
        cx.fillStyle = "#9b6a3a"; cx.fillRect(-CS * .05, -CS * .05, CS * .1, CS * .6);
        cx.fillStyle = "#cfd3dc"; cx.strokeStyle = "#5b6070"; cx.lineWidth = 2; cx.beginPath(); cx.roundRect(-CS * .22, -CS * .2, CS * .44, CS * .2, 3); cx.fill(); cx.stroke();
        cx.restore();
        if (f.t > 8) { cx.save(); cx.globalAlpha = a; cx.fillStyle = "#fff7c2"; PZA.star4(cx, px, py, CS * (.3 + (f.t - 8) * .04)); cx.restore(); }
        return true;
      }
      if (f.k === "born") { const a = 1 - f.t / 22; if (a <= 0) return false; cx.save(); cx.globalAlpha = a; cx.fillStyle = "#fff"; PZA.star4(cx, cxp(f.x), cyp(f.y), CS * (.3 + f.t * .06)); cx.restore(); return true; }
      const a = 1 - f.t / 18; if (a <= 0) return false;
      const B = VB;
      cx.globalAlpha = a; cx.fillStyle = "#fff7c2";
      if (f.k === "h") cx.fillRect(OX, OY + f.r * CS + CS * .3, B.W * CS, CS * .4);
      else if (f.k === "v") cx.fillRect(OX + f.c * CS + CS * .3, OY, CS * .4, B.H * CS);
      else if (f.k === "x") { cx.fillRect(OX + (f.c - 1) * CS, OY + f.r * CS + CS * .32, CS * 3, CS * .36); cx.fillRect(OX + f.c * CS + CS * .32, OY + (f.r - 1) * CS, CS * .36, CS * 3); }
      else { cx.beginPath(); cx.arc(cxp(f.c), cyp(f.r), CS * (f.n || 1) * (1 + f.t / 10), 0, 7); cx.fill(); }
      cx.globalAlpha = 1; return true;
    });
  }

  /* ---------- 시작 ---------- */
  P.init = function (h) {
    H = h;
    cv = $("bd"); cx = cv.getContext("2d");
    let lib = null;
    try { lib = H.petLib(); } catch (e) { lib = null; }
    PZA.makeSprites(lib || { draw() { throw new Error("no lib"); } });
    bindInput();
  };
  /* boosters: "bh"/"bb"/"br" (또는 "h"/"b"/"r"). 아이템 개수는 여기서 줄이지 않는다(시작 창이 하트와 함께 쓴다) */
  P.start = function (def, boosters, seed) {
    $("game").classList.add("on");
    $("ov").style.display = "none";
    wake();
    const sd = seed == null || isNaN(seed) ? (Math.random() * 2 ** 32) >>> 0 : seed >>> 0;
    G = PZ.newGame(def, sd);
    G.seed = sd; G.t0 = Date.now(); G.nSw = 0; G.nIt = {};
    G.g0 = def.goals.map(g => PZ.goalLeft(G, g)); // 처음 목표 양 (실패한 판의 달성 % 기록용)
    P.mode = null; P.busy = false; P.cur = null; P.stage = null; stuck = false; ended = false; lastCheer = 1; leaveAsk = false; leaveGo = null;
    const placed = [];
    (boosters || []).forEach(b => { const k = BOOST[b]; if (k) { const p = PZ.useBooster(G, k); if (p) placed.push(p); } });
    syncD();
    $("stT").textContent = "스테이지 " + def.id + (def.boss === 2 || def.id % 20 === 0 ? " 👑" : def.boss === 1 || def.id % 10 === 0 ? " ⚔️" : "");
    $("bBack").hidden = !P.onBack;
    msg("");
    fit();
    rebuild(true);
    placed.forEach(p => fx.push({ k: "born", x: p.c, y: p.r, t: -30 }));
    buildGoals(); ui();
    lastAct = performance.now();
    P.ready = true;
    P.preview = false;
    if (def.zones.length > 1) preview(G);
    return G;
  };

  root.Play = P;
})(typeof self !== "undefined" ? self : this);
