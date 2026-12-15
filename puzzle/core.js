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

  return { NPET, T_RAINBOW, T_ITEM, T_FRUIT, mulberry32, makeBoard, findGroups, cellsOf, specialOf, canSwap, allMoves, hasMove, isItem };
});
