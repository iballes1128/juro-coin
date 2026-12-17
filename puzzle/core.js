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

  /* 실제로 터지는 칸. 네모(날개)는 네모 칸만: 네모에 한 칸이 더 붙어 3줄이 돼도 그 한 칸은 남는다
     (줄 4개 이상이나 십자/ㄱ자면 더 센 아이템이 되고 그룹 전체가 터진다) */
  function matchCells(g) {
    if (specialOf(g) !== "w") return cellsOf(g);
    return cellsOf({ runs: g.runs.filter(R => R.d === "sq") });
  }

  const isItem = T => !!T && (T.t === T_RAINBOW || T.t === T_ITEM);

  function swapTiles(B, a, b) {
    const t = B.tile[a[0]][a[1]];
    B.tile[a[0]][a[1]] = B.tile[b[0]][b[1]];
    B.tile[b[0]][b[1]] = t;
  }

  /* (r,c)가 가로/세로 3개 이상 또는 2x2에 들어 있나 (그 칸만 본다) */
  function matchAt(B, r, c) {
    const t = pt(B, r, c);
    if (t == null) return false;
    let n = 1;
    for (let i = c - 1; pt(B, r, i) === t; i--) n++;
    for (let i = c + 1; pt(B, r, i) === t; i++) n++;
    if (n >= 3) return true;
    n = 1;
    for (let i = r - 1; pt(B, i, c) === t; i--) n++;
    for (let i = r + 1; pt(B, i, c) === t; i++) n++;
    if (n >= 3) return true;
    for (const [dr, dc] of [[0, 0], [0, -1], [-1, 0], [-1, -1]]) {
      const r0 = r + dr, c0 = c + dc;
      if (pt(B, r0, c0) === t && pt(B, r0, c0 + 1) === t && pt(B, r0 + 1, c0) === t && pt(B, r0 + 1, c0 + 1) === t) return true;
    }
    return false;
  }

  /* 바꾸기 뒤 매치가 생기나. pre = 바꾸기 전 판에 이미 매치가 있나 (allMoves/hasMove가 한 번만 잰다).
     - pre === false: 바꾸기 전엔 매치가 없었으니, 생긴 매치는 반드시 a나 b를 지난다 -> a, b 두 칸만 보면 정확하다.
     - pre === true 또는 undefined: 이미 있던 매치가 a/b를 지나면 바꾸면서 깨질 수 있다.
       그래서 "pre면 true"로 하면 틀린다(테스트: allMoves matches a canSwap loop). 판 전체를 다시 본다.
     보통 게임에서는 수를 둔 뒤 판에 매치가 남지 않으므로 거의 항상 빠른 길(pre === false)을 탄다. */
  function swapOK(B, a, b, pre) {
    if (!inB(B, a[0], a[1]) || !inB(B, b[0], b[1])) return false;
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) return false;
    if (!B.on[a[0]][a[1]] || !B.on[b[0]][b[1]]) return false;
    if (B.box[a[0]][a[1]] || B.box[b[0]][b[1]]) return false;
    if (B.ice[a[0]][a[1]] || B.ice[b[0]][b[1]]) return false; // 얼음 속 펫은 움직이지 못한다 (아이템과도)
    const A = B.tile[a[0]][a[1]], D = B.tile[b[0]][b[1]];
    if (!A || !D || A.chain || D.chain) return false;
    if (isItem(A) || isItem(D)) return true;
    swapTiles(B, a, b);
    let ok = matchAt(B, a[0], a[1]) || matchAt(B, b[0], b[1]);
    if (!ok && pre !== false) ok = findGroups(B).length > 0;
    swapTiles(B, a, b);
    return ok;
  }

  /* a, b = [r,c]. 쇠사슬 펫과 얼음 속 펫은 아이템과도 바꿀 수 없다. */
  function canSwap(B, a, b) { return swapOK(B, a, b); }

  function allMoves(B) {
    const L = [], pre = findGroups(B).length > 0;
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++)
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (inB(B, r2, c2) && swapOK(B, [r, c], [r2, c2], pre)) L.push([r, c, r2, c2]);
      }
    return L;
  }

  function hasMove(B) {
    const pre = findGroups(B).length > 0;
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++)
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (inB(B, r2, c2) && swapOK(B, [r, c], [r2, c2], pre)) return true;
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
    const seen = new Set(), boxSeen = new Set(), fruitIce = new Set();
    const q = cells.slice();
    const keep = ctx && ctx._keep; // 이번 폭발에서 지켜 줄 칸 (방금 만든 아이템)
    while (q.length) {
      const [r, c] = q.shift();
      if (!live(B, r, c)) continue;
      if (keep && keep.has(r + "," + c)) continue;
      if (B.box[r][c]) {
        const k = r + "," + c;
        if (!boxSeen.has(k)) { boxSeen.add(k); B.box[r][c]--; boxHit.push([r, c]); }
        continue;
      }
      const T = B.tile[r][c];
      if (T && T.t === T_FRUIT) { // 열매는 죽지 않는다. 얼음 속이면 얼음만 한 겹 (칸당 한 번)
        const k = r + "," + c;
        if (B.ice[r][c] && !fruitIce.has(k)) { fruitIce.add(k); B.ice[r][c]--; iceHit.push([r, c]); }
        continue;
      }
      if (!T || seen.has(T)) continue;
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

  /* 맞춘 칸 옆의 얼음 칸 (칸당 1번, 맞춘 칸 자신은 빼고). 얼음만 한 겹 깨지고 속 펫은 남는다 */
  function iceSide(B, cells) {
    const inHit = new Set(cells.map(p => p[0] + "," + p[1])), seen = new Set(), out = [];
    cells.forEach(([r, c]) => ORTHO.forEach(([a, b]) => {
      const rr = r + a, cc = c + b, k = rr + "," + cc;
      if (live(B, rr, cc) && !B.box[rr][cc] && B.ice[rr][cc] && !inHit.has(k) && !seen.has(k)) { seen.add(k); out.push([rr, cc]); }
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

  /* 날개가 내려앉을 곳. goalsLeft = 남은 목표 [{k:"pet",t}|{k:"ice"}|{k:"box"}|{k:"fruit"}]
     얼음 -> 상자 -> 목표 펫 -> 열매 바로 아래 칸 순으로 노린다(원점 바로 옆은 빼고).
     같은 단계 안에서는 rng로 고른다. 아무것도 없으면 아무 타일, 그것도 없으면 null */
  function wingTarget(B, origin, goalsLeft, rng) {
    rng = rng || Math.random;
    const gl = goalsLeft || [];
    const far = (r, c) => Math.abs(r - origin[0]) + Math.abs(c - origin[1]) > 1;
    const tiers = [[], [], [], []], any = [];
    const petNeed = new Set(gl.filter(g => g.k === "pet").map(g => g.t));
    const needIce = gl.some(g => g.k === "ice"), needBox = gl.some(g => g.k === "box"), needFruit = gl.some(g => g.k === "fruit");
    const isFruit = (r, c) => live(B, r, c) && !B.box[r][c] && B.tile[r][c] && B.tile[r][c].t === T_FRUIT;
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
      if (!B.on[r][c]) continue;
      if (B.box[r][c]) { if (needBox && far(r, c)) tiers[1].push([r, c]); continue; }
      const T = B.tile[r][c];
      if (!T || T.t === T_FRUIT) continue;
      any.push([r, c]);
      if (!far(r, c)) continue;
      if (needIce && B.ice[r][c]) tiers[0].push([r, c]);
      else if (T.t < NPET && petNeed.has(T.t)) tiers[2].push([r, c]);
      else if (needFruit && isFruit(r - 1, c)) tiers[3].push([r, c]);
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
  /* 쇠사슬 펫과 얼음 속 펫은 떨어지지도 미끄러지지도 않고, 상자처럼 위를 막는다. 얼음이 다 깨지면 보통 펫 */
  const stuckTile = (B, r, c) => !!B.tile[r][c] && (!!B.tile[r][c].chain || B.ice[r][c] > 0);
  const movable = (B, r, c) => live(B, r, c) && !B.box[r][c] && B.tile[r][c] && !stuckTile(B, r, c);
  const blocked = (B, r, c) => live(B, r, c) && (B.box[r][c] || stuckTile(B, r, c));

  /* 떨어뜨리고 채운다. fruitQ={left}: 아직 나올 열매 수. 반환 {moves, fruitOut, fruitCells}
     moves: {id, from:[r,c]|"new", to, via?, t?(새 타일의 종류)} */
  function fall(B, rng, fruitQ) {
    rng = rng || Math.random;
    fruitQ = fruitQ || { left: 0 };
    const moves = [];
    let fruitOut = 0;
    const fruitCells = []; // 열매가 빠진 칸 [r,c]
    const exits = new Map(); // "r,c" 출구 -> 입구 [r,c]
    B.portal.forEach((ex, k) => exits.set(ex[0] + "," + ex[1], k.split(",").map(Number)));
    const entrances = new Set(B.portal.keys());
    const usedPortal = new Set(); // 통로는 타일마다 한 번만 (되돌이 방지)

    const lastOf = new Map(); // 타일 id -> 그 타일의 마지막 기록
    function rec(id, from, to, via, t) {
      const last = lastOf.get(id);
      if (last && !via && !last.via && last.to[0] === from[0] && last.to[1] === from[1]) { last.to = to; return; }
      const m = { id, from, to };
      if (t != null) m.t = t; // 새 타일은 종류를 함께 알려준다 (화면이 그릴 수 있게)
      if (via) m.via = via;
      moves.push(m);
      lastOf.set(id, m);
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
      rec(T.id, "new", [r, c], null, T.t);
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
          B.tile[r][c] = null; out++; fruitCells.push([r, c]);
        }
      }
      fruitOut += out;
      if (!out) break;
    }
    return { moves, fruitOut, fruitCells };
  }


  /* ===== 수 고르기 (컴퓨터와 힌트가 같이 쓴다) ===== */
  /* 한 수의 점수 (난수 없음). 아이템 둘 > 아이템 하나 > 아이템 만들기 > 얼음/상자/목표/열매 근처 */
  function moveScore(G, m) {
    const B = G.B, A = B.tile[m[0]][m[1]], D = B.tile[m[2]][m[3]];
    const iA = isItem(A), iD = isItem(D);
    if (iA && iD) return 200;
    if (iA || iD) return 100;
    const petNeed = new Set(G.def.goals.filter(g => g.k === "pet" && goalLeft(G, g) > 0).map(g => g.t));
    const wantFruit = G.def.goals.some(g => g.k === "fruit" && goalLeft(G, g) > 0);
    B.tile[m[0]][m[1]] = D; B.tile[m[2]][m[3]] = A;
    const gs = findGroups(B);
    B.tile[m[0]][m[1]] = A; B.tile[m[2]][m[3]] = D;
    let v = 1, special = false;
    const sideSeen = new Set(), hit = new Set();
    gs.forEach(g => matchCells(g).forEach(([r, c]) => hit.add(r + "," + c)));
    gs.forEach(g => {
      if (specialOf(g)) special = true;
      matchCells(g).forEach(([r, c]) => {
        if (B.ice[r][c]) v += 0.5;
        ORTHO.forEach(([a, b]) => {
          const rr = r + a, cc = c + b, k = rr + "," + cc;
          if (!live(B, rr, cc) || sideSeen.has(k) || hit.has(k)) return;
          if (B.box[rr][cc] || B.ice[rr][cc]) { sideSeen.add(k); v += 0.5; } // 옆 상자/얼음도 한 겹 깨진다
        });
        if (petNeed.has(g.t)) v += 0.3;
        // 열매 아래를 비우면 열매가 내려온다
        if (wantFruit) for (let i = r - 1; i >= 0; i--) {
          const T = B.on[i][c] && B.tile[i][c];
          if (T && T.t === T_FRUIT) { v += 0.4; break; }
        }
      });
    });
    if (special) v += 50;
    return v;
  }
  /* 할 수 있는 수 전부, 좋은 것부터. 점수가 같으면 allMoves 순서 (난수 없음) */
  function rankMoves(G) {
    return allMoves(G.B).map((m, i) => [m, moveScore(G, m), i])
      .sort((x, y) => y[1] - x[1] || x[2] - y[2]).map(x => x[0]);
  }

  /* ===== 한 판: 한 수 -> 일어난 일 목록(phases) ===== */
  const SCORE_PET = 60, SCORE_LAYER = 40, SCORE_MOVE = 1000;
  const STAR2 = 420, STAR3 = 714; // def.star가 없을 때만: 이동 1당. 714 = 420 * 1.7 (소수 오차 없이)
  const MAX_WAVES = 60; // 연쇄가 끝없이 이어지는 일 막기

  /* stageDef = {id,m,goals,zones,fruit?,boss} */
  function newGame(def, seed) {
    const rng = mulberry32(seed >>> 0);
    const G = { def, zone: 0, B: null, moves: def.m, score: 0, petCnt: new Array(NPET).fill(0), fruitGot: 0,
      chain: 1, rng, over: false, fruitQ: { left: def.fruit || 0 } };
    G.B = makeBoard(def.zones[0], rng);
    return G;
  }

  function countRows(rows, re) {
    let n = 0;
    rows.forEach(s => { for (const ch of s) if (re.test(ch)) n++; });
    return n;
  }
  /* 남은 목표 수. ice/box는 칸 수(현재 구역 + 뒤 구역) */
  function goalLeft(G, g) {
    if (g.k === "pet") return Math.max(0, g.n - G.petCnt[g.t]);
    if (g.k === "score") return Math.max(0, g.n - G.score);
    if (g.k === "fruit") return Math.max(0, g.n - G.fruitGot);
    if (g.k === "ice" || g.k === "box") {
      const B = G.B, L = B[g.k];
      let n = 0;
      for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) if (B.on[r][c] && L[r][c]) n++;
      const re = g.k === "ice" ? /[iI]/ : /[cC]/;
      for (let z = G.zone + 1; z < G.def.zones.length; z++) n += countRows(G.def.zones[z].rows, re);
      return n;
    }
    return 0;
  }
  const allDone = G => G.def.goals.every(g => goalLeft(G, g) === 0);
  /* 날개에게 줄 남은 목표 */
  function wingGoals(G) {
    return G.def.goals.filter(g => (g.k === "pet" || g.k === "ice" || g.k === "box" || g.k === "fruit") && goalLeft(G, g) > 0)
      .map(g => g.k === "pet" ? { k: "pet", t: g.t } : { k: g.k });
  }

  /* 별 2개, 3개 점수. 스테이지마다 def.star = [s2, s3] (생성기가 컴퓨터의 이긴 점수로 정한다) */
  function starCuts(def) {
    if (def.star && def.star.length === 2) return [def.star[0], def.star[1]];
    return [def.m * STAR2, def.m * STAR3];
  }
  function stars(G) {
    const [s2, s3] = starCuts(G.def), s = G.score;
    return s >= s3 ? 3 : s >= s2 ? 2 : 1;
  }

  /* blast 결과 -> 점수 + phase. 터진 타일 60, 얼음/상자 한 겹 40 (x 연쇄 배수) */
  function blastPhase(G, res, born, extra) {
    const pts = (res.killed.length * SCORE_PET + (res.ice.length + res.box.length) * SCORE_LAYER) * G.chain + (extra || 0);
    G.score += pts;
    return { k: "blast", killed: res.killed, ice: res.ice, box: res.box, born: born || [], chain: G.chain, pts };
  }
  function mergeRes(a, b) {
    a.killed.push(...b.killed); a.ice.push(...b.ice); a.box.push(...b.box); a.pend.push(...b.pend);
    return a;
  }
  /* 아이템/무지개를 효과 없이 뺀다 (합체할 때) */
  function takeOut(B, [r, c], res) {
    const T = B.tile[r][c];
    if (!T) return;
    B.tile[r][c] = null;
    res.killed.push(Object.assign({}, T, { r, c }));
    if (B.ice[r][c]) { B.ice[r][c]--; res.ice.push([r, c]); }
  }

  function doFall(G, ph) {
    const f = fall(G.B, G.rng, G.fruitQ);
    G.fruitGot += f.fruitOut;
    ph.push({ k: "fall", moves: f.moves, fruitOut: f.fruitOut, fruitCells: f.fruitCells });
  }

  /* 무지개/날개 pend를 모두 처리한다 */
  function runPends(G, pend, ph) {
    const B = G.B;
    for (let guard = 0; pend.length && guard < 1000; guard++) {
      const p = pend.shift();
      let res;
      if (p.k === "r") {
        const targets = rainbowTargets(B, p.tt, [p.r, p.c]);
        if (p.conv) targets.forEach(([r, c]) => {
          const T = !B.box[r][c] && B.tile[r][c];
          if (!T || T.t >= NPET) return;
          G.petCnt[T.t]++; // 아이템으로 바뀐 펫도 센다
          T.t = T_ITEM;
          T.sp = p.conv === "hv" ? (G.rng() < 0.5 ? "h" : "v") : p.conv;
        });
        ph.push({ k: "rainbow", o: [p.r, p.c], targets, conv: p.conv || 0 });
        // 무지개로 터진 펫은 맞춘 펫처럼 옆 얼음·상자를 한 겹 깬다 (아이템으로 바꾼 경우는 아이템 폭발이 대신한다)
        const side = p.conv ? [] : iceSide(B, targets);
        res = blast(B, p.conv ? targets : targets.concat(matchSide(B, targets)), G);
        side.forEach(([r, c]) => {
          if (B.ice[r][c] > 0 && !res.ice.some(q => q[0] === r && q[1] === c)) { B.ice[r][c]--; res.ice.push([r, c]); }
        });
      } else {
        const to = wingTarget(B, [p.r, p.c], wingGoals(G), G.rng);
        if (!to) continue;
        ph.push({ k: "wing", o: [p.r, p.c], to, carry: p.carry || 0 });
        res = blast(B, wingCells(B, to, p.carry), G);
      }
      ph.push(blastPhase(G, res));
      pend.push(...res.pend);
    }
  }

  /* 매치 한 파도: 맞춘 칸 + 옆 상자를 터뜨리고 아이템을 만든다. 남은 pend 반환 */
  function matchWave(G, gs, swapCells, ph) {
    const B = G.B, hit = [], born = [], bornAt = new Set();
    gs.forEach(g => {
      const cs = matchCells(g);
      hit.push(...cs);
      const sp = specialOf(g);
      if (!sp) return;
      let at = swapCells && cs.find(p => swapCells.some(s => s[0] === p[0] && s[1] === p[1]));
      if (!at) {
        // 쇠사슬·얼음이 없는 칸을 먼저 (얼음 속에 생기면 바꿀 수 없는 아이템이 된다)
        const free = cs.filter(p => !B.tile[p[0]][p[1]].chain && !B.ice[p[0]][p[1]]);
        const L = free.length ? free : cs;
        at = L[Math.floor(L.length / 2)];
      }
      born.push({ at, sp }); bornAt.add(at + "");
    });
    const side = iceSide(B, hit);
    const res = blast(B, hit.filter(p => !bornAt.has(p + "")).concat(matchSide(B, hit)), G);
    // 옆 얼음: 한 겹만 깬다(속 펫은 그대로). 이 파도에서 이미 깨진 칸은 다시 깨지 않는다
    side.forEach(([r, c]) => {
      if (B.ice[r][c] > 0 && !res.ice.some(p => p[0] === r && p[1] === c)) { B.ice[r][c]--; res.ice.push([r, c]); }
    });
    const out = [];
    let extra = 0;
    born.forEach(({ at: [r, c], sp }) => {
      const T = B.tile[r][c];
      if (!T || T.t >= NPET) return; // 다른 아이템에 휩쓸려 이미 터짐
      G.petCnt[T.t]++; // 아이템을 만든 펫도 센다
      extra += SCORE_PET * G.chain;
      if (B.ice[r][c]) { B.ice[r][c]--; res.ice.push([r, c]); }
      T.chain = 0;
      if (sp === "r") { T.t = T_RAINBOW; T.sp = 0; } else { T.t = T_ITEM; T.sp = sp; }
      out.push({ r, c, t: T.t, sp: T.sp });
    });
    ph.push(blastPhase(G, res, out, extra));
    return res.pend;
  }

  /* pend 처리 -> 떨어지기 -> 다시 매치. pend가 null이면 매치부터 */
  function cascade(G, ph, pend, swapCells) {
    for (let w = 0; ; w++) {
      if (pend) { runPends(G, pend, ph); doFall(G, ph); G.chain++; }
      const gs = findGroups(G.B);
      if (!gs.length || w >= MAX_WAVES) break;
      pend = matchWave(G, gs, swapCells, ph);
      swapCells = null;
    }
  }

  /* 아이템/무지개를 바꿨을 때. A는 b로, D는 a로 옮겨진 뒤 */
  function activate(G, A, D, a, b, ph) {
    const B = G.B, res = { killed: [], ice: [], box: [], pend: [] };
    const spOf = T => T.t === T_RAINBOW ? "r" : T.sp;
    let pend;
    if (isItem(A) && isItem(D)) {
      takeOut(B, a, res); takeOut(B, b, res);
      const cb = comboCells(B, spOf(A), spOf(D), b[0], b[1]);
      const r2 = blast(B, cb.cells, G);
      mergeRes(res, r2);
      pend = cb.pend.concat(r2.pend);
    } else {
      const I = isItem(A) ? A : D, at = I === A ? b : a, O = I === A ? D : A, oAt = I === A ? a : b, oT = O.t;
      // 옮겨진 펫이 새 아이템을 만드는 모양이면 그 아이템부터 만든다. 만든 아이템은 이번 폭발에서 지켜 준다
      let pre = [], keep = null;
      if (oT < NPET) {
        const k0 = oAt + "";
        const gs = findGroups(B).filter(g => specialOf(g) && matchCells(g).some(p => p + "" === k0));
        if (gs.length) {
          pre = matchWave(G, gs, [oAt], ph);
          const T = B.tile[oAt[0]][oAt[1]];
          if (T && isItem(T)) keep = new Set([k0]);
        }
      }
      G._keep = keep;
      try {
        if (I.t === T_RAINBOW) {
          takeOut(B, at, res);
          pend = [{ k: "r", r: at[0], c: at[1], tt: oT < NPET ? oT : null }]; // 바꾼 펫 색 (그 펫이 아이템이 됐어도)
        } else {
          const r2 = blast(B, [at], G);
          mergeRes(res, r2);
          pend = r2.pend;
        }
      } finally { G._keep = null; }
      pend = pre.concat(pend);
    }
    res.pend = [];
    ph.push(blastPhase(G, res));
    cascade(G, ph, pend, null);
  }

  /* 판에 남은 아이템·무지개 칸 (상자 밑은 빼고) */
  function leftItems(B) {
    const L = [];
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
      const T = B.on[r][c] && !B.box[r][c] && B.tile[r][c];
      if (T && isItem(T)) L.push([r, c]);
    }
    return L;
  }

  function zoneClear(B) {
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) if (B.on[r][c] && (B.ice[r][c] || B.box[r][c])) return false;
    return true;
  }

  /* 수가 끝난 뒤: 승리 -> 구역 넘김 -> 패배 -> 섞기 */
  function finish(G, ph) {
    if (allDone(G)) {
      // 이기면: 판에 남은 아이템·무지개를 먼저 다 터뜨려 점수를 받고, 그다음 남은 이동 보너스
      const s0 = G.score, items = leftItems(G.B);
      if (items.length) {
        ph.push({ k: "items", n: items.length });
        for (let round = 0; round < 30; round++) {
          const L = leftItems(G.B);
          if (!L.length) break;
          G.chain = 1;
          const res = blast(G.B, L, G);
          const pend = res.pend; res.pend = [];
          ph.push(blastPhase(G, res));
          cascade(G, ph, pend, null);
        }
      }
      const itemPts = G.score - s0;
      const bonus = G.moves * SCORE_MOVE;
      G.score += bonus; G.moves = 0; G.over = "win";
      ph.push({ k: "end", result: "win", bonus, itemPts });
      return;
    }
    if (G.zone < G.def.zones.length - 1 && zoneClear(G.B)) {
      const old = G.B;
      // 판에 남은 열매는 아직 못 딴 것: 다음 구역에서 다시 나오게 돌려준다
      for (let r = 0; r < old.H; r++) for (let c = 0; c < old.W; c++) {
        const T = old.on[r][c] && old.tile[r][c];
        if (T && T.t === T_FRUIT) G.fruitQ.left++;
      }
      G.zone++;
      const nb = makeBoard(G.def.zones[G.zone], G.rng);
      // 타일 id는 구역이 바뀌어도 겹치지 않게 이어 붙인다
      let id = old.nextId;
      for (let r = 0; r < nb.H; r++) for (let c = 0; c < nb.W; c++) if (nb.tile[r][c]) nb.tile[r][c].id = id++;
      nb.nextId = id;
      G.B = nb;
      ph.push({ k: "zone", to: G.zone });
    }
    if (G.moves <= 0) { G.over = "lose"; ph.push({ k: "end", result: "lose" }); return; }
    if (!hasMove(G.B)) ph.push(shuffle(G));
  }

  /* 움직일 곳이 없을 때 섞는다 (열매, 쇠사슬, 얼음 속 펫, 상자는 그대로). map: [{id,from,to,t,sp}] */
  function shuffle(G) {
    const B = G.B, pos = [], tiles = [];
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
      const T = live(B, r, c) && !B.box[r][c] && B.tile[r][c];
      if (T && !T.chain && !B.ice[r][c] && T.t !== T_FRUIT) { pos.push([r, c]); tiles.push(T); }
    }
    const from = new Map(tiles.map((T, i) => [T.id, pos[i]]));
    const rnd = n => Math.floor(G.rng() * n);
    const ok = () => findGroups(B).length === 0 && hasMove(B);
    let good = false;
    for (let i = 0; i < 300 && !good; i++) {
      for (let j = tiles.length - 1; j > 0; j--) { const k = rnd(j + 1); [tiles[j], tiles[k]] = [tiles[k], tiles[j]]; }
      tiles.forEach((T, j) => { B.tile[pos[j][0]][pos[j][1]] = T; });
      good = ok();
    }
    // 대체: 펫 종류를 다시 뽑는다
    for (let i = 0; i < 1000 && !good; i++) {
      tiles.forEach(T => { if (T.t < NPET) T.t = rnd(NPET); });
      good = ok();
    }
    const ph = { k: "shuffle", map: tiles.map((T, j) => ({ id: T.id, from: from.get(T.id), to: pos[j], t: T.t, sp: T.sp })) };
    if (!good) ph.fail = true; // 움직일 수 있는 판을 못 만들었다
    return ph;
  }

  /* 한 수. mv = [r,c,r2,c2]. 안 되는 수면 null (상태 그대로) */
  function step(G, mv) {
    if (G.over || !mv) return null;
    const B = G.B, a = [mv[0], mv[1]], b = [mv[2], mv[3]];
    if (!canSwap(B, a, b)) return null;
    const A = B.tile[a[0]][a[1]], D = B.tile[b[0]][b[1]];
    swapTiles(B, a, b);
    G.moves--; G.chain = 1;
    const ph = [{ k: "swap", a, b }];
    if (isItem(A) || isItem(D)) activate(G, A, D, a, b, ph);
    else cascade(G, ph, null, [a, b]);
    finish(G, ph);
    G.chain = 1;
    return ph;
  }

  /* 망치: 한 칸을 깬다. 이동은 쓰지 않는다. 깰 게 없으면 null */
  function hammer(G, r, c) {
    const B = G.B;
    if (G.over || !live(B, r, c)) return null;
    const T = B.tile[r][c];
    if (!B.box[r][c] && (!T || (T.t === T_FRUIT && !B.ice[r][c]))) return null;
    G.chain = 1;
    const res = blast(B, [[r, c]], G);
    const pend = res.pend; res.pend = [];
    const ph = [blastPhase(G, res)];
    cascade(G, ph, pend, null);
    finish(G, ph);
    G.chain = 1;
    return ph;
  }

  /* 시작 전 부스터: "r" 무지개 / "h" 가로·세로 줄 / "b" 폭탄을 아무 펫 자리에. 둔 곳 반환 */
  function useBooster(G, kind) {
    const B = G.B, L = [];
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) {
      const T = live(B, r, c) && !B.box[r][c] && B.tile[r][c];
      if (T && T.t < NPET && !T.chain && !B.ice[r][c]) L.push([r, c]); // 얼음 속에 두면 바꿀 수 없는 아이템이 된다
    }
    if (!L.length || !["r", "h", "b"].includes(kind)) return null;
    const [r, c] = L[Math.floor(G.rng() * L.length)], T = B.tile[r][c];
    if (kind === "r") { T.t = T_RAINBOW; T.sp = 0; }
    else { T.t = T_ITEM; T.sp = kind === "b" ? "b" : G.rng() < 0.5 ? "h" : "v"; }
    return { r, c, t: T.t, sp: T.sp };
  }

  /* 이동을 더한다. 진 판을 이어 가는데 움직일 곳이 없으면(지면 finish가 섞기 전에 끝난다) 섞어서 그 phase를 돌려준다. 아니면 null */
  function addMoves(G, n) {
    G.moves += n == null ? 5 : n;
    if (G.over === "lose" && G.moves > 0) G.over = false;
    if (!G.over && !hasMove(G.B)) return shuffle(G);
    return null;
  }

  return { NPET, T_RAINBOW, T_ITEM, T_FRUIT, mulberry32, makeBoard, findGroups, cellsOf, matchCells, specialOf, canSwap, allMoves, hasMove, isItem,
    blast, matchSide, iceSide, comboCells, rainbowConv, rainbowTargets, wingTarget, wingCells, fall,
    newGame, step, goalLeft, stars, starCuts, useBooster, hammer, addMoves, shuffle, moveScore, rankMoves, SCORE_MOVE };
});
