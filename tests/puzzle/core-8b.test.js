/* Task 8b: 힌트 순위, 얼음 묶기, 얼음 옆 깨기, 별 기준, 날개 목표 */
const test = require("node:test");
const assert = require("node:assert");
const PZ = require("../../puzzle/core.js");
const sim = require("../../tools/puzzle/sim.js");
const gen = require("../../tools/puzzle/gen.js");

const ROWS = ["0012", "3405", "1234", "5123"]; // (0,2)<->(1,2) -> 맨 윗줄 0 세 개
const def = o => Object.assign({ id: 1, m: 10, goals: [{ k: "pet", t: 5, n: 999 }], zones: [{ rows: ROWS }], boss: 0 }, o || {});
const item = (sp, id) => ({ id: id || 900, t: sp === "r" ? PZ.T_RAINBOW : PZ.T_ITEM, sp: sp === "r" ? 0 : sp, chain: 0 });
const k = m => m.join(",");

/* ===== 1. 힌트 순위 ===== */
test("rankMoves returns every move of allMoves, deterministic", () => {
  for (const seed of [1, 2, 3]) {
    const G = PZ.newGame({ id: 5, m: 20, goals: [{ k: "pet", t: 0, n: 20 }], zones: [{ rows: Array(7).fill(".......") }], boss: 0 }, seed);
    const R = PZ.rankMoves(G), L = PZ.allMoves(G.B);
    assert.deepStrictEqual(R.map(k).sort(), L.map(k).sort());
    assert.deepStrictEqual(PZ.rankMoves(G), R);
  }
});

test("rankMoves: item swaps > special-making moves > plain 3-matches", () => {
  // (2,0)<->(2,1)이 열 1에 0 네 개 (h 아이템)
  const rows = ["1023", "2034", "0145", "3052", "4523"];
  const G = PZ.newGame(def({ zones: [{ rows }] }), 5);
  G.B.tile[4][3] = item("b", 901);
  const B = G.B, R = PZ.rankMoves(G);
  const cls = m => {
    if (PZ.isItem(B.tile[m[0]][m[1]]) || PZ.isItem(B.tile[m[2]][m[3]])) return 0;
    const a = B.tile[m[0]][m[1]]; B.tile[m[0]][m[1]] = B.tile[m[2]][m[3]]; B.tile[m[2]][m[3]] = a;
    const sp = PZ.findGroups(B).some(g => PZ.specialOf(g));
    B.tile[m[2]][m[3]] = B.tile[m[0]][m[1]]; B.tile[m[0]][m[1]] = a;
    return sp ? 1 : 2;
  };
  const C = R.map(cls);
  assert.ok(C.includes(0) && C.includes(1) && C.includes(2), "board has all 3 kinds: " + C);
  for (let i = 1; i < C.length; i++) assert.ok(C[i - 1] <= C[i], "order " + C);
  assert.ok(R.some(m => k(m) === "2,0,2,1"));
});

test("sim uses the shared scorer (PZ.moveScore)", () => {
  const G = PZ.newGame(def(), 3);
  const m = PZ.allMoves(G.B)[0];
  assert.strictEqual(sim.score(G, m, 0), PZ.moveScore(G, m));
  assert.ok(Math.abs(sim.score(G, m, 1) - PZ.moveScore(G, m) - 0.2) < 1e-9);
});

/* ===== 2. 얼음 ===== */
test("a pet in ice cannot be swapped (not even with an item), and allMoves skips it", () => {
  const G = PZ.newGame(def(), 1);
  assert.ok(PZ.canSwap(G.B, [0, 2], [1, 2]));
  G.B.ice[1][2] = 1;
  assert.strictEqual(PZ.canSwap(G.B, [0, 2], [1, 2]), false);
  assert.strictEqual(PZ.canSwap(G.B, [1, 2], [0, 2]), false);
  assert.ok(!PZ.allMoves(G.B).some(m => k(m) === "0,2,1,2"));
  assert.strictEqual(PZ.step(G, [0, 2, 1, 2]), null);
  G.B.tile[1][1] = item("h", 950);
  assert.strictEqual(PZ.canSwap(G.B, [1, 1], [1, 2]), false);
  G.B.ice[1][2] = 0;
  assert.ok(PZ.canSwap(G.B, [1, 1], [1, 2]));
});

test("a frozen pet still joins matches made by others", () => {
  const G = PZ.newGame(def(), 2);
  G.B.ice[0][0] = 1;
  const id00 = G.B.tile[0][0].id;
  const ph = PZ.step(G, [0, 2, 1, 2]);
  assert.ok(ph);
  assert.ok(ph[1].killed.some(e => e.id === id00));
  assert.deepStrictEqual(ph[1].ice.filter(p => p[0] === 0 && p[1] === 0), [[0, 0]]);
});

test("a match next to ice breaks 1 layer and keeps the pet; thick ice needs 2 hits", () => {
  const G = PZ.newGame(def(), 2);
  G.B.ice[1][0] = 1; G.B.ice[1][1] = 2;
  const id10 = G.B.tile[1][0].id, id11 = G.B.tile[1][1].id;
  const ph = PZ.step(G, [0, 2, 1, 2]);
  const b = ph[1];
  assert.strictEqual(b.k, "blast");
  assert.strictEqual(b.killed.length, 3);
  assert.deepStrictEqual(b.ice.map(String).sort(), ["1,0", "1,1"]);
  assert.strictEqual(b.pts, 3 * 60 + 2 * 40);
  assert.ok(!b.killed.some(e => e.id === id10 || e.id === id11), "pets inside stay");
  assert.strictEqual(G.B.ice[1][0], 0);
  assert.strictEqual(G.B.ice[1][1], 1);
  const f = ph.find(p => p.k === "fall"); // 아랫줄 펫은 움직이지 않는다 (작은 판이라 뒤에 섞기가 올 수 있다)
  assert.ok(!f.moves.some(m => m.id === id10 || m.id === id11));
});

test("iceSide: each ice cell once per wave, not the matched cells themselves", () => {
  const G = PZ.newGame(def(), 2), B = G.B;
  B.ice[1][1] = 1; B.ice[0][1] = 1;
  const L = PZ.iceSide(B, [[0, 0], [0, 1], [0, 2]]);
  assert.deepStrictEqual(L.map(String), ["1,1"]);
});

test("hammer works on a frozen cell", () => {
  const G = PZ.newGame(def(), 4);
  G.B.ice[3][3] = 1;
  const ph = PZ.hammer(G, 3, 3);
  assert.ok(ph);
  assert.deepStrictEqual(ph[0].ice, [[3, 3]]);
  assert.strictEqual(G.B.ice[3][3], 0);
});

test("shuffle keeps frozen pets in place", () => {
  const G = PZ.newGame(def(), 17);
  const pat = ["0123", "4501", "2345", "0123"];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) G.B.tile[r][c].t = +pat[r][c];
  G.B.ice[2][2] = 1;
  const id = G.B.tile[2][2].id;
  const ph = PZ.shuffle(G);
  assert.ok(!ph.map.some(m => m.id === id));
  assert.strictEqual(G.B.tile[2][2].id, id);
});

/* ===== 4. 별 ===== */
test("move bonus is 1000 per move left", () => {
  const G = PZ.newGame(def({ goals: [{ k: "pet", t: 0, n: 3 }] }), 12);
  const ph = PZ.step(G, [0, 2, 1, 2]);
  assert.strictEqual(ph[ph.length - 1].bonus, 9 * 1000);
  assert.strictEqual(PZ.SCORE_MOVE, 1000);
});

test("stars use def.star when present", () => {
  const G = PZ.newGame(def({ star: [5000, 9000] }), 16);
  const at = s => { G.score = s; return PZ.stars(G); };
  assert.strictEqual(at(4999), 1);
  assert.strictEqual(at(5000), 2);
  assert.strictEqual(at(8999), 2);
  assert.strictEqual(at(9000), 3);
  assert.deepStrictEqual(PZ.starCuts(G.def), [5000, 9000]);
  assert.deepStrictEqual(PZ.starCuts(def({ m: 10 })), [4200, 7140]);
});

test("gen.starCut: 20th / 50th percentile of win scores, floored to 100", () => {
  const S = [];
  for (let i = 1; i <= 100; i++) S.push(i * 1000 + 55);
  // 정렬된 100개: 20% -> index floor(0.2*99)=19 -> 20055 -> 20000; 50% -> index 49 -> 50055 -> 50000
  assert.deepStrictEqual(gen.starCut(S.slice().reverse()), [20000, 50000]);
  assert.strictEqual(gen.starCut([]), null);
});

/* ===== 5. 날개 ===== */
function mk(rows) {
  const H = rows.length, W = rows[0].length;
  const B = { H, W, on: [], tile: [], ice: [], box: [], portal: new Map(), nextId: 1 };
  for (let r = 0; r < H; r++) {
    B.on[r] = []; B.tile[r] = []; B.ice[r] = []; B.box[r] = [];
    for (let c = 0; c < W; c++) {
      const ch = rows[r][c];
      B.on[r][c] = ch !== " "; B.ice[r][c] = 0; B.box[r][c] = ch === "c" ? 1 : 0;
      B.tile[r][c] = /[0-5]/.test(ch) ? { id: B.nextId++, t: +ch, sp: 0, chain: 0 } : ch === "f" ? { id: B.nextId++, t: 8, sp: 0, chain: 0 } : null;
    }
  }
  return B;
}

test("wing: ice first when an ice goal is left, then box, then goal pet, then under fruit", () => {
  const B = mk(["00000", "00c00", "00003", "0f000", "00000"]);
  B.ice[4][4] = 1; B.ice[2][0] = 1;
  const goals = [{ k: "pet", t: 3 }, { k: "box" }, { k: "ice" }];
  for (let s = 1; s <= 30; s++) {
    const t = PZ.wingTarget(B, [0, 0], goals, PZ.mulberry32(s));
    assert.ok(B.ice[t[0]][t[1]] > 0, "ice " + t);
  }
  for (let s = 1; s <= 10; s++) assert.deepStrictEqual(PZ.wingTarget(B, [0, 0], [{ k: "pet", t: 3 }, { k: "box" }], PZ.mulberry32(s)), [1, 2]);
  for (let s = 1; s <= 10; s++) assert.deepStrictEqual(PZ.wingTarget(B, [0, 0], [{ k: "pet", t: 3 }, { k: "fruit" }], PZ.mulberry32(s)), [2, 4]);
  for (let s = 1; s <= 10; s++) assert.deepStrictEqual(PZ.wingTarget(B, [0, 0], [{ k: "fruit" }], PZ.mulberry32(s)), [4, 1]);
  // 원점 옆은 고르지 않는다
  const B2 = mk(["030", "000"]); B2.ice[0][1] = 1; B2.ice[1][2] = 1;
  for (let s = 1; s <= 10; s++) assert.deepStrictEqual(PZ.wingTarget(B2, [0, 0], [{ k: "ice" }], PZ.mulberry32(s)), [1, 2]);
});

test("wing in a game: with an ice goal and ice on board, it lands on ice", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const G = PZ.newGame(def({ goals: [{ k: "pet", t: 5, n: 99 }, { k: "ice" }] }), seed);
    G.B.ice[3][3] = 1;
    G.B.tile[2][0] = item("w");
    const ph = PZ.step(G, [2, 0, 2, 1]);
    const w = ph.find(p => p.k === "wing");
    assert.deepStrictEqual(w.to, [3, 3], "seed " + seed);
  }
});

test("wing in a game: with only a pet goal it lands on that pet", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const G = PZ.newGame(def({ goals: [{ k: "pet", t: 5, n: 99 }] }), seed);
    G.B.tile[2][0] = item("w");
    const ph = PZ.step(G, [2, 0, 2, 1]);
    const w = ph.find(p => p.k === "wing");
    const bl = ph[ph.indexOf(w) + 1];
    assert.ok(bl.killed.some(e => e.r === w.to[0] && e.c === w.to[1] && e.t === 5), "seed " + seed + " " + w.to);
  }
});

/* ===== 리뷰 고침 1 ===== */
test("boosters never land on iced cells", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const G = PZ.newGame(def(), seed), B = G.B;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) B.ice[r][c] = (r + c) % 3 ? 1 : 0;
    for (const kind of ["r", "b", "h"]) {
      const p = PZ.useBooster(G, kind);
      assert.ok(p, "placed");
      assert.strictEqual(B.ice[p.r][p.c], 0, `seed ${seed} ${kind} at ${p.r},${p.c}`);
    }
  }
  const G = PZ.newGame(def(), 1);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) G.B.ice[r][c] = 1;
  assert.strictEqual(PZ.useBooster(G, "r"), null, "all iced -> no place");
});

test("an item born in a cascade prefers a cell that is not iced or chained", () => {
  // (2,2)를 망치로 깨면 (1,2)의 0이 내려와 2번 줄이 0000 (세로 줄 아이템 v). 가운데 칸 (2,2)는 얼음
  const rows = ["1235", "2305", "0040", "1312"];
  const G = PZ.newGame(def({ zones: [{ rows }] }), 1);
  G.B.ice[2][2] = 2;
  const ph = PZ.hammer(G, 2, 2);
  const b = ph.find(p => p.k === "blast" && p.born && p.born.length);
  assert.ok(b, "a cascade made an item");
  assert.deepStrictEqual([b.born[0].r, b.born[0].c, b.born[0].sp], [2, 1, "v"]);
});

test("a blast on a frozen fruit breaks one ice layer and keeps the fruit", () => {
  const G = PZ.newGame(def({ zones: [{ rows: ["0012", "3405", "1f34", "5123"] }] }), 1), B = G.B;
  B.ice[2][1] = 2;
  const fid = B.tile[2][1].id;
  const res = PZ.blast(B, [[2, 1]], G);
  assert.deepStrictEqual(res.ice, [[2, 1]]);
  assert.strictEqual(res.killed.length, 0);
  assert.strictEqual(B.ice[2][1], 1);
  assert.strictEqual(B.tile[2][1].id, fid);
  // 같은 blast에서 같은 칸을 두 번 맞아도 한 겹
  const r2 = PZ.blast(B, [[2, 1], [2, 1]], G);
  assert.strictEqual(r2.ice.length, 1);
  assert.strictEqual(B.ice[2][1], 0);
  // 망치도 얼음 속 열매를 깰 수 있다 (얼음만)
  B.ice[2][1] = 1;
  const ph = PZ.hammer(G, 2, 1);
  assert.ok(ph);
  assert.deepStrictEqual(ph[0].ice, [[2, 1]]);
  assert.strictEqual(B.ice[2][1], 0);
  const T = G.B.tile[2][1];
  if (T && T.t === PZ.T_FRUIT && !G.B.ice[2][1]) assert.strictEqual(PZ.hammer(G, 2, 1), null, "plain fruit: hammer does nothing");
});

test("rainbow pops also break ice next to the popped pets (pet inside stays)", () => {
  const G = PZ.newGame(def(), 2), B = G.B;
  B.tile[0][3] = item("r");           // 무지개를 (0,3)에, 펫 5와 바꾼다
  B.ice[2][0] = 1;                    // (3,0)의 펫 5 바로 위 얼음
  const id20 = B.tile[2][0].id;
  const ph = PZ.step(G, [0, 3, 1, 3]);
  assert.ok(ph);
  const i = ph.findIndex(p => p.k === "rainbow");
  assert.ok(i >= 0);
  const b = ph[i + 1];
  assert.strictEqual(b.k, "blast");
  assert.ok(b.ice.some(p => p[0] === 2 && p[1] === 0), "side ice broken");
  assert.ok(!b.killed.some(e => e.id === id20), "pet inside stays");
  assert.strictEqual(B.ice[2][0], 0);
});
