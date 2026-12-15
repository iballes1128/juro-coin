/* 펫 퍼즐 규칙 (화면 없음). 브라우저: 전역 PZ / Node: module.exports */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PZ = api;
})(typeof self !== "undefined" ? self : this, function () {
  const NPET = 6;
  const T_RAINBOW = 6, T_ITEM = 7, T_FRUIT = 8;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const inB = (B, r, c) => r >= 0 && r < B.H && c >= 0 && c < B.W;
  function newTile(B, t, sp, chain) {
    return { id: B.nextId++, t, sp: sp || 0, chain: chain ? 1 : 0 };
  }
  /* 매치에 쓰이는 펫 종류. 칸 없음/상자/열매/아이템/무지개는 null */
  function pt(B, r, c) {
    if (!inB(B, r, c) || !B.on[r][c] || B.box[r][c]) return null;
    const T = B.tile[r][c];
    return T && T.t < NPET ? T.t : null;
  }

  /* 매치 찾기: 가로/세로 3개 이상, 2x2 네모. 겹치는 것은 한 그룹 */
  function findGroups(B) {
    const runs = [];
    for (let r = 0; r < B.H; r++) {
      let c = 0;
      while (c < B.W) {
        const t = pt(B, r, c); let e = c + 1;
        if (t != null) while (e < B.W && pt(B, r, e) === t) e++;
        if (t != null && e - c >= 3) { const cs = []; for (let i = c; i < e; i++) cs.push([r, i]); runs.push({ d: "h", cs, t }); }
        c = e;
      }
    }
    for (let c = 0; c < B.W; c++) {
      let r = 0;
      while (r < B.H) {
        const t = pt(B, r, c); let e = r + 1;
        if (t != null) while (e < B.H && pt(B, e, c) === t) e++;
        if (t != null && e - r >= 3) { const cs = []; for (let i = r; i < e; i++) cs.push([i, c]); runs.push({ d: "v", cs, t }); }
        r = e;
      }
    }
    for (let r = 0; r < B.H - 1; r++) for (let c = 0; c < B.W - 1; c++) {
      const t = pt(B, r, c);
      if (t != null && pt(B, r, c + 1) === t && pt(B, r + 1, c) === t && pt(B, r + 1, c + 1) === t)
        runs.push({ d: "sq", cs: [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]], t });
    }
    const groups = [];
    runs.forEach(R => {
      const key = new Set(R.cs.map(p => p + ""));
      const hits = groups.filter(G => G.t === R.t && G.runs.some(Q => Q.cs.some(p => key.has(p + ""))));
      if (!hits.length) groups.push({ t: R.t, runs: [R] });
      else {
        hits[0].runs.push(R);
        for (let i = 1; i < hits.length; i++) { hits[0].runs.push(...hits[i].runs); groups.splice(groups.indexOf(hits[i]), 1); }
      }
    });
    return groups;
  }

  function cellsOf(g) {
    const m = new Map();
    g.runs.forEach(R => R.cs.forEach(p => m.set(p + "", p)));
    return [...m.values()];
  }

  /* 그룹이 만드는 아이템: r 무지개 / b 3x3 / h 가로줄 / v 세로줄 / w 날개 / 0 없음 */
  function specialOf(g) {
    const L = g.runs.filter(R => R.d !== "sq");
    const mx = L.length ? Math.max(...L.map(R => R.cs.length)) : 0;
    if (mx >= 5) return "r";
    const ds = new Set(L.map(R => R.d));
    if (ds.size > 1) return "b";
    if (mx === 4) return L.find(R => R.cs.length === 4).d === "h" ? "v" : "h";
    if (g.runs.some(R => R.d === "sq")) return "w";
    return 0;
  }

  const isItem = T => !!T && (T.t === T_RAINBOW || T.t === T_ITEM);

  function swapTiles(B, a, b) {
    const t = B.tile[a[0]][a[1]];
    B.tile[a[0]][a[1]] = B.tile[b[0]][b[1]];
    B.tile[b[0]][b[1]] = t;
  }

  /* a, b = [r,c]. 쇠사슬 펫은 아이템과도 바꿀 수 없다. */
  function canSwap(B, a, b) {
    if (!inB(B, a[0], a[1]) || !inB(B, b[0], b[1])) return false;
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) return false;
    if (!B.on[a[0]][a[1]] || !B.on[b[0]][b[1]]) return false;
    if (B.box[a[0]][a[1]] || B.box[b[0]][b[1]]) return false;
    const A = B.tile[a[0]][a[1]], D = B.tile[b[0]][b[1]];
    if (!A || !D || A.chain || D.chain) return false;
    if (isItem(A) || isItem(D)) return true;
    swapTiles(B, a, b);
    const ok = findGroups(B).length > 0;
    swapTiles(B, a, b);
    return ok;
  }

  function allMoves(B) {
    const L = [];
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++)
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (inB(B, r2, c2) && canSwap(B, [r, c], [r2, c2])) L.push([r, c, r2, c2]);
      }
    return L;
  }

  function hasMove(B) {
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++)
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (inB(B, r2, c2) && canSwap(B, [r, c], [r2, c2])) return true;
      }
    return false;
  }

  /* zoneDef.rows 글자: ' ' 칸없음 . 빈칸 i/I 얼음 c/C 상자 k 쇠사슬펫 f 열매 0-5 고정 펫 */
  function makeBoard(zoneDef, rng) {
    rng = rng || Math.random;
    const rows = zoneDef.rows;
    const H = rows.length;
    let W = 0; rows.forEach(s => { if (s.length > W) W = s.length; });
    const B = { H, W, on: [], tile: [], ice: [], box: [], portal: new Map(), nextId: 1 };
    const kind = []; // 칸마다 만들 것: "fix:n" | "f" | "pet" | "k" | null
    for (let r = 0; r < H; r++) {
      B.on[r] = []; B.tile[r] = []; B.ice[r] = []; B.box[r] = []; kind[r] = [];
      for (let c = 0; c < W; c++) {
        const ch = rows[r][c] === undefined ? " " : rows[r][c];
        B.on[r][c] = ch !== " ";
        B.ice[r][c] = ch === "i" ? 1 : ch === "I" ? 2 : 0;
        B.box[r][c] = ch === "c" ? 1 : ch === "C" ? 2 : 0;
        B.tile[r][c] = null;
        kind[r][c] = ch === " " || B.box[r][c] ? null : /[0-5]/.test(ch) ? ch : ch === "f" ? "f" : ch === "k" ? "k" : "pet";
      }
    }
    (zoneDef.portals || []).forEach(p => B.portal.set(p[0][0] + "," + p[0][1], [p[1][0], p[1][1]]));

    const rnd = n => Math.floor(rng() * n);
    function fill() {
      B.nextId = 1;
      for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
        const k = kind[r][c];
        B.tile[r][c] = null;
        if (k == null) continue;
        if (k === "f") { B.tile[r][c] = newTile(B, T_FRUIT); continue; }
        if (k >= "0" && k <= "5" && k.length === 1) { B.tile[r][c] = newTile(B, +k); continue; }
        let t, n = 0;
        do {
          t = rnd(NPET); n++;
        } while (n < 50 && (
          (pt(B, r, c - 1) === t && pt(B, r, c - 2) === t) ||
          (pt(B, r - 1, c) === t && pt(B, r - 2, c) === t) ||
          (pt(B, r - 1, c) === t && pt(B, r, c - 1) === t && pt(B, r - 1, c - 1) === t)));
        B.tile[r][c] = newTile(B, t, 0, k === "k");
      }
    }
    const ok = () => findGroups(B).length === 0 && hasMove(B);
    for (let i = 0; i < 300; i++) { fill(); if (ok()) return B; }
    // 대체: 고정이 아닌 펫 종류만 다시 섞는다 (id는 그대로)
    const free = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (kind[r][c] === "pet" || kind[r][c] === "k") free.push(B.tile[r][c]);
    for (let i = 0; i < 1000; i++) {
      free.forEach(T => { T.t = rnd(NPET); });
      if (ok()) return B;
    }
    throw new Error("makeBoard: 시작 판을 만들지 못했어요");
  }

  /* ===== 터뜨리기 ===== */
  const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const live = (B, r, c) => inB(B, r, c) && B.on[r][c];

  /* 칸들을 터뜨린다. 아이템은 연쇄. 무지개/날개는 pend에 쌓고 따로 처리한다.
     ctx.petCnt[종류]에 죽은 펫 수를 더한다. 열매는 안 죽는다. */
  function blast(B, cells, ctx) {
    const killed = [], iceHit = [], boxHit = [], pend = [];
    const seen = new Set(), boxSeen = new Set();
    const q = cells.slice();
    while (q.length) {
      const [r, c] = q.shift();
      if (!live(B, r, c)) continue;
      if (B.box[r][c]) {
        const k = r + "," + c;
        if (!boxSeen.has(k)) { boxSeen.add(k); B.box[r][c]--; boxHit.push([r, c]); }
        continue;
      }
      const T = B.tile[r][c];
      if (!T || T.t === T_FRUIT || seen.has(T)) continue;
      seen.add(T);
      B.tile[r][c] = null;
      killed.push(Object.assign({}, T, { r, c }));
      if (T.t < NPET && ctx && ctx.petCnt) ctx.petCnt[T.t]++;
      if (B.ice[r][c]) { B.ice[r][c]--; iceHit.push([r, c]); }
      if (T.t === T_RAINBOW) pend.push({ k: "r", r, c, tt: null });
      else if (T.t === T_ITEM) {
        if (T.sp === "h") for (let i = 0; i < B.W; i++) q.push([r, i]);
        else if (T.sp === "v") for (let i = 0; i < B.H; i++) q.push([i, c]);
        else if (T.sp === "b") for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) q.push([r + a, c + b]);
        else if (T.sp === "w") { ORTHO.forEach(([a, b]) => q.push([r + a, c + b])); pend.push({ k: "w", r, c }); }
      }
    }
    return { killed, ice: iceHit, box: boxHit, pend };
  }

  /* 맞춘 칸 옆의 상자 칸 (칸당 1번) */
  function matchSide(B, cells) {
    const seen = new Set(), out = [];
    cells.forEach(([r, c]) => ORTHO.forEach(([a, b]) => {
      const rr = r + a, cc = c + b, k = rr + "," + cc;
      if (live(B, rr, cc) && B.box[rr][cc] && !seen.has(k)) { seen.add(k); out.push([rr, cc]); }
    }));
    return out;
  }

  function uniqCells(B, list) {
    const seen = new Set(), out = [];
    list.forEach(([r, c]) => {
      const k = r + "," + c;
      if (live(B, r, c) && !seen.has(k)) { seen.add(k); out.push([r, c]); }
    });
    return out;
  }

  /* 아이템 둘이 합쳐졌을 때 터지는 칸과 남는 pend (판 안의 켜진 칸만) */
  function comboCells(B, spA, spB, r, c) {
    const isL = x => x === "h" || x === "v";
    const L = [], pend = [];
    if (spA === "r" || spB === "r") {
      if (spA === "r" && spB === "r") return { cells: [], pend: [{ k: "r", r, c, tt: "all" }] };
      const o = spA === "r" ? spB : spA;
      return { cells: [], pend: [{ k: "r", r, c, tt: null, conv: rainbowConv(o) }] };
    }
    const cross = () => ORTHO.forEach(([a, b]) => L.push([r + a, c + b]));
    if (isL(spA) && isL(spB)) {
      for (let i = 0; i < B.W; i++) L.push([r, i]);
      for (let i = 0; i < B.H; i++) L.push([i, c]);
    } else if ((isL(spA) && spB === "b") || (isL(spB) && spA === "b")) {
      for (let d = -1; d <= 1; d++) {
        for (let i = 0; i < B.W; i++) L.push([r + d, i]);
        for (let i = 0; i < B.H; i++) L.push([i, c + d]);
      }
    } else if (spA === "b" && spB === "b") {
      for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) L.push([r + x, c + y]);
    } else if (spA === "w" && spB === "w") {
      L.push([r, c]); cross();
      pend.push({ k: "w", r, c }, { k: "w", r, c }, { k: "w", r, c });
    } else if (spA === "w" || spB === "w") {
      L.push([r, c]); cross();
      pend.push({ k: "w", r, c, carry: spA === "w" ? spB : spA });
    }
    return { cells: uniqCells(B, L), pend };
  }

  /* 무지개+아이템일 때 펫을 바꿀 아이템 종류 */
  function rainbowConv(sp) { return sp === "h" || sp === "v" ? "hv" : sp; }

  /* 무지개가 노리는 칸, 가까운 순. tt: 펫 종류 / "all" / null(가장 많은 펫) */
  function rainbowTargets(B, tt, origin) {
    if (tt == null) {
      const cnt = new Array(NPET).fill(0);
      for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
        const T = B.on[r][c] && !B.box[r][c] && B.tile[r][c];
        if (T && T.t < NPET) cnt[T.t]++;
      }
      tt = cnt.indexOf(Math.max(...cnt));
    }
    const all = tt === "all";
    const L = [];
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
      if (!B.on[r][c]) continue;
      if (B.box[r][c]) { if (all) L.push([r, c]); continue; }
      const T = B.tile[r][c];
      if (T && T.t !== T_FRUIT && (all || T.t === tt)) L.push([r, c]);
    }
    const d = p => Math.hypot(p[0] - origin[0], p[1] - origin[1]);
    return L.map((p, i) => [p, i]).sort((x, y) => d(x[0]) - d(y[0]) || x[1] - y[1]).map(x => x[0]);
  }

  /* 날개가 내려앉을 곳. goalsLeft = 남은 목표 [{k:"pet",t}|{k:"ice"}|{k:"box"}]
     펫 종류 -> 얼음 -> 상자 순으로 먼저 노리고, 없으면 아무 타일. 없으면 null */
  function wingTarget(B, origin, goalsLeft, rng) {
    rng = rng || Math.random;
    const gl = goalsLeft || [];
    const far = (r, c) => Math.abs(r - origin[0]) + Math.abs(c - origin[1]) > 1;
    const tiers = [[], [], []], any = [];
    const petNeed = new Set(gl.filter(g => g.k === "pet").map(g => g.t));
    const needIce = gl.some(g => g.k === "ice"), needBox = gl.some(g => g.k === "box");
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
      if (!B.on[r][c]) continue;
      if (B.box[r][c]) { if (needBox && far(r, c)) tiers[2].push([r, c]); continue; }
      const T = B.tile[r][c];
      if (!T || T.t === T_FRUIT) continue;
      any.push([r, c]);
      if (!far(r, c)) continue;
      if (T.t < NPET && petNeed.has(T.t)) tiers[0].push([r, c]);
      else if (needIce && B.ice[r][c]) tiers[1].push([r, c]);
    }
    const C = tiers.find(t => t.length) || any;
    return C.length ? C[Math.floor(rng() * C.length)] : null;
  }

  /* 날개가 내려앉아 터뜨리는 칸 (carry: h/v/b/없음) */
  function wingCells(B, target, carry) {
    const [r, c] = target, L = [];
    if (carry === "h") for (let i = 0; i < B.W; i++) L.push([r, i]);
    else if (carry === "v") for (let i = 0; i < B.H; i++) L.push([i, c]);
    else if (carry === "b") for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) L.push([r + a, c + b]);
    else L.push([r, c]);
    return uniqCells(B, L);
  }

  /* ===== 떨어지기 ===== */
  const emptyAt = (B, r, c) => live(B, r, c) && !B.box[r][c] && !B.tile[r][c];
  const movable = (B, r, c) => live(B, r, c) && !B.box[r][c] && B.tile[r][c] && !B.tile[r][c].chain;
  const blocked = (B, r, c) => live(B, r, c) && (B.box[r][c] || (B.tile[r][c] && B.tile[r][c].chain));

  /* 떨어뜨리고 채운다. fruitQ={left}: 아직 나올 열매 수. 반환 {moves, fruitOut} */
  function fall(B, rng, fruitQ) {
    rng = rng || Math.random;
    fruitQ = fruitQ || { left: 0 };
    const moves = [];
    let fruitOut = 0;
    const exits = new Map(); // "r,c" 출구 -> 입구 [r,c]
    B.portal.forEach((ex, k) => exits.set(ex[0] + "," + ex[1], k.split(",").map(Number)));
    const entrances = new Set(B.portal.keys());
    const usedPortal = new Set(); // 통로는 타일마다 한 번만 (되돌이 방지)

    function rec(id, from, to, via) {
      const last = moves.length ? moves.slice().reverse().find(m => m.id === id) : null;
      if (last && !via && !last.via && last.to[0] === from[0] && last.to[1] === from[1]) { last.to = to; return; }
      const m = { id, from, to };
      if (via) m.via = via;
      moves.push(m);
    }
    function put(T, from, r, c, via) {
      B.tile[from[0]][from[1]] = null;
      B.tile[r][c] = T;
      rec(T.id, from, [r, c], via);
    }
    function spawn(r, c, allowFruit) {
      let T;
      if (allowFruit && fruitQ.left > 0 && rng() < 0.15) { fruitQ.left--; T = newTile(B, T_FRUIT); }
      else T = newTile(B, Math.floor(rng() * NPET));
      B.tile[r][c] = T;
      rec(T.id, "new", [r, c]);
    }

    // 한 번 훑으면서 한 칸씩 채운다. 바뀐 게 있으면 true
    function pass() {
      let changed = false;
      for (let r = B.H - 1; r >= 0; r--) for (let c = 0; c < B.W; c++) {
        if (!emptyAt(B, r, c)) continue;
        // 1. 위에서 내려온다
        if (movable(B, r - 1, c)) { put(B.tile[r - 1][c], [r - 1, c], r, c); changed = true; continue; }
        // 2. 통로 출구
        const en = exits.get(r + "," + c);
        if (en) {
          const T = movable(B, en[0], en[1]) ? B.tile[en[0]][en[1]] : null;
          if (T && !usedPortal.has(T.id) && !live(B, en[0] + 1, en[1])) {
            usedPortal.add(T.id); put(T, en, r, c, "portal"); changed = true; continue;
          }
        }
        // 3. 생성 칸
        if (!live(B, r - 1, c) && !en) { spawn(r, c, true); changed = true; continue; }
        // 4. 위가 막히면 위 대각선에서 미끄러진다 (그 타일 아래가 차 있을 때만)
        if (blocked(B, r - 1, c)) {
          for (const dc of [-1, 1]) {
            const rr = r - 1, cc = c + dc;
            if (movable(B, rr, cc) && !emptyAt(B, r, cc) && live(B, r, cc)) {
              put(B.tile[rr][cc], [rr, cc], r, c); changed = true; break;
            }
          }
        }
      }
      return changed;
    }

    const cap = B.H * B.W * 4;
    for (let it = 0; it < cap; it++) {
      let n = 0;
      while (pass() && n++ < cap) { /* 바뀐 게 없을 때까지 */ }
      // 5. 남은 빈칸은 새 펫
      for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) if (emptyAt(B, r, c)) spawn(r, c, false);
      // 6. 맨 아랫칸의 열매를 뺀다 (통로 입구 제외)
      let out = 0;
      for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
        const T = live(B, r, c) && !B.box[r][c] && B.tile[r][c];
        if (T && T.t === T_FRUIT && !live(B, r + 1, c) && !entrances.has(r + "," + c)) {
          B.tile[r][c] = null; out++;
        }
      }
      fruitOut += out;
      if (!out) break;
    }
    return { moves, fruitOut };
  }

  return { NPET, T_RAINBOW, T_ITEM, T_FRUIT, mulberry32, makeBoard, findGroups, cellsOf, specialOf, canSwap, allMoves, hasMove, isItem,
    blast, matchSide, comboCells, rainbowConv, rainbowTargets, wingTarget, wingCells, fall };
});
