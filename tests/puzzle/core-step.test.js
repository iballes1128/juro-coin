const test = require("node:test");
const assert = require("node:assert");
const PZ = require("../../puzzle/core.js");

/* 고정 판: (0,2)<->(1,2)를 바꾸면 맨 윗줄 0 세 개가 맞는다 */
const ROWS = ["0012", "3405", "1234", "5123"];
const def = (o) => Object.assign({ id: 1, m: 10, goals: [{ k: "pet", t: 5, n: 999 }], zones: [{ rows: ROWS }], boss: 0 }, o || {});
const kinds = ph => ph.map(p => p.k);
const item = (sp, id) => ({ id: id || 900, t: sp === "r" ? PZ.T_RAINBOW : PZ.T_ITEM, sp: sp === "r" ? 0 : sp, chain: 0 });
const snap = B => JSON.stringify({ t: B.tile, i: B.ice, b: B.box });
const pts = ph => ph.filter(p => p.k === "blast").reduce((s, p) => s + p.pts, 0);
function noHoles(B) {
  for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++)
    if (B.on[r][c] && !B.box[r][c] && !B.tile[r][c]) return false;
  return true;
}

test("newGame makes the first zone board", () => {
  const G = PZ.newGame(def(), 1);
  assert.strictEqual(G.zone, 0);
  assert.strictEqual(G.moves, 10);
  assert.strictEqual(G.score, 0);
  assert.strictEqual(G.chain, 1);
  assert.strictEqual(G.over, false);
  assert.deepStrictEqual(G.petCnt, [0, 0, 0, 0, 0, 0]);
  assert.strictEqual(G.fruitGot, 0);
  assert.strictEqual(G.B.tile[0][0].t, 0);
});

test("3 in a row: swap, blast, fall and one move used", () => {
  const G = PZ.newGame(def(), 2);
  const ph = PZ.step(G, [0, 2, 1, 2]);
  assert.ok(ph);
  assert.deepStrictEqual(kinds(ph).slice(0, 3), ["swap", "blast", "fall"]);
  assert.deepStrictEqual(ph[0].a, [0, 2]);
  assert.deepStrictEqual(ph[0].b, [1, 2]);
  assert.strictEqual(ph[1].chain, 1);
  assert.strictEqual(ph[1].killed.length, 3);
  assert.deepStrictEqual(ph[1].born, []);
  assert.ok(Array.isArray(ph[2].fruitCells));
  assert.strictEqual(G.moves, 9);
  assert.ok(G.petCnt[0] >= 3);
  assert.strictEqual(G.score, pts(ph));
  assert.ok(G.score >= 180);
  assert.ok(noHoles(G.B));
  assert.strictEqual(PZ.findGroups(G.B).length, 0);
});

test("move without a match or not adjacent returns null and changes nothing", () => {
  const G = PZ.newGame(def(), 3);
  const before = snap(G.B);
  assert.strictEqual(PZ.step(G, [2, 0, 2, 1]), null);
  assert.strictEqual(PZ.step(G, [0, 0, 2, 0]), null);
  assert.strictEqual(PZ.step(G, [0, 0, 0, -1]), null);
  assert.strictEqual(G.moves, 10);
  assert.strictEqual(snap(G.B), before);
});

test("cascade waves raise the chain multiplier", () => {
  // 둘째 줄 0 세 개를 지우면 (0,0)의 1이 내려와 열 0에 1 세 개가 다시 맞는다
  const G = PZ.newGame(def({ zones: [{ rows: ["1534", "0015", "1203", "1325"] }] }), 4);
  const ph = PZ.step(G, [1, 2, 2, 2]);
  assert.ok(ph);
  const bl = ph.filter(p => p.k === "blast");
  assert.ok(bl.length >= 2);
  assert.strictEqual(bl[0].chain, 1);
  assert.strictEqual(bl[1].chain, 2);
  assert.deepStrictEqual(kinds(ph).slice(0, 5), ["swap", "blast", "fall", "blast", "fall"]);
  assert.strictEqual(bl[1].pts, 3 * 60 * 2);
  assert.strictEqual(G.score, pts(ph));
});

test("4 in a column makes an h item at the swapped cell; the maker pets count", () => {
  //   (0,1)=0 (1,1)=0 (2,1)=x (3,1)=0, (2,0)=0 swapped into (2,1)
  const rows = ["1023", "2034", "0145", "3052", "4523"];
  const G = PZ.newGame(def({ zones: [{ rows }] }), 5);
  const ph = PZ.step(G, [2, 0, 2, 1]);
  assert.ok(ph);
  const b = ph[1];
  assert.strictEqual(b.k, "blast");
  assert.deepStrictEqual(b.born.map(x => [x.r, x.c, x.t, x.sp]), [[2, 1, PZ.T_ITEM, "h"]]);
  assert.strictEqual(b.killed.length, 3);
  assert.ok(G.petCnt[0] >= 4);
});

test("item + pet always activates at the item's new cell", () => {
  const G = PZ.newGame(def(), 6);
  G.B.tile[2][0] = item("h");
  const ph = PZ.step(G, [2, 0, 3, 0]); // h가 (3,0)으로 간다
  assert.ok(ph);
  assert.deepStrictEqual(kinds(ph).slice(0, 2), ["swap", "blast"]);
  const rowKilled = ph[1].killed.filter(k => k.r === 3);
  assert.strictEqual(rowKilled.length, 4);
  assert.ok(ph[1].killed.some(k => k.t === PZ.T_ITEM));
  assert.strictEqual(G.moves, 9);
});

test("rainbow + pet clears that pet type with a rainbow phase first", () => {
  const G = PZ.newGame(def(), 7);
  G.B.tile[2][0] = item("r");
  const ph = PZ.step(G, [2, 0, 2, 1]); // 무지개 <-> 2
  assert.ok(ph);
  const i = kinds(ph).indexOf("rainbow");
  assert.ok(i > 0);
  const rb = ph[i];
  assert.deepStrictEqual(rb.o, [2, 1]);
  assert.ok(rb.targets.length >= 3);
  assert.strictEqual(ph[i + 1].k, "blast");
  assert.ok(ph[i + 1].killed.every(k => k.t === 2));
  assert.ok(G.petCnt[2] >= rb.targets.length);
});

test("rainbow + item turns targets into items before blasting", () => {
  const G = PZ.newGame(def(), 8);
  G.B.tile[2][0] = item("r", 901);
  G.B.tile[2][1] = item("b", 902);
  const ph = PZ.step(G, [2, 0, 2, 1]);
  assert.ok(ph);
  const rb = ph.find(p => p.k === "rainbow");
  assert.strictEqual(rb.conv, "b");
  const after = ph[ph.indexOf(rb) + 1];
  assert.strictEqual(after.k, "blast");
  const conv = after.killed.filter(k => k.t === PZ.T_ITEM && k.sp === "b");
  assert.ok(conv.length >= rb.targets.length);
});

test("item + item uses the combo (h + v = cross)", () => {
  const G = PZ.newGame(def(), 9);
  G.B.tile[1][1] = item("h", 901);
  G.B.tile[1][2] = item("v", 902);
  const ph = PZ.step(G, [1, 1, 1, 2]);
  assert.ok(ph);
  const b = ph[1];
  assert.strictEqual(b.k, "blast");
  // 가로 줄 1 + 세로 줄 2 = 4 + 4 - 1 = 7칸
  const cells = new Set(b.killed.map(k => k.r + "," + k.c));
  for (let i = 0; i < 4; i++) { assert.ok(cells.has("1," + i)); assert.ok(cells.has(i + ",2")); }
});

test("wing + pet sends a wing phase", () => {
  const G = PZ.newGame(def({ goals: [{ k: "pet", t: 5, n: 99 }] }), 10);
  G.B.tile[2][0] = item("w");
  const ph = PZ.step(G, [2, 0, 2, 1]);
  assert.ok(ph);
  const w = ph.find(p => p.k === "wing");
  assert.ok(w);
  assert.deepStrictEqual(w.o, [2, 1]);
  assert.strictEqual(w.carry, 0);
  assert.ok(Array.isArray(w.to));
});

test("clearing zone 1 ice moves to zone 2", () => {
  const G = PZ.newGame(def({ goals: [{ k: "ice" }], zones: [{ rows: ROWS }, { rows: ["i...", "....", "....", "...."] }] }), 11);
  G.B.ice[0][0] = 1;
  assert.strictEqual(PZ.goalLeft(G, { k: "ice" }), 2); // 1구역 1 + 2구역 1
  const ph = PZ.step(G, [0, 2, 1, 2]);
  assert.ok(ph);
  const zi = kinds(ph).indexOf("zone");
  assert.ok(zi > kinds(ph).indexOf("fall"));
  assert.deepStrictEqual(ph[zi], { k: "zone", to: 1 });
  assert.strictEqual(G.zone, 1);
  assert.strictEqual(G.B.ice[0][0], 1);
  assert.strictEqual(PZ.goalLeft(G, { k: "ice" }), 1);
  assert.strictEqual(G.over, false);
  assert.strictEqual(G.moves, 9);
});

test("win: end phase, +1000 per move left", () => {
  const G = PZ.newGame(def({ goals: [{ k: "pet", t: 0, n: 3 }] }), 12);
  const ph = PZ.step(G, [0, 2, 1, 2]);
  const end = ph[ph.length - 1];
  assert.strictEqual(end.k, "end");
  assert.strictEqual(end.result, "win");
  assert.strictEqual(end.bonus, 9 * 1000);
  assert.strictEqual(G.over, "win");
  assert.strictEqual(G.score, pts(ph) + 9000);
  assert.strictEqual(PZ.goalLeft(G, G.def.goals[0]), 0);
  assert.strictEqual(PZ.step(G, [0, 0, 0, 1]), null); // 끝난 판
});

test("lose when moves run out", () => {
  const G = PZ.newGame(def({ m: 1 }), 13);
  const ph = PZ.step(G, [0, 2, 1, 2]);
  assert.deepStrictEqual(ph[ph.length - 1], { k: "end", result: "lose" });
  assert.strictEqual(G.over, "lose");
  PZ.addMoves(G, 5);
  assert.strictEqual(G.moves, 5);
  assert.strictEqual(G.over, false);
});

test("addMoves on a lost board with no moves left shuffles it", () => {
  const G = PZ.newGame(def({ m: 1 }), 17);
  const pat = ["0123", "4501", "2345", "0123"];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) G.B.tile[r][c].t = +pat[r][c];
  G.moves = 0; G.over = "lose";
  assert.strictEqual(PZ.allMoves(G.B).length, 0);
  const ph = PZ.addMoves(G, 5);
  assert.strictEqual(G.over, false);
  assert.strictEqual(G.moves, 5);
  assert.ok(ph && ph.k === "shuffle", "returns the shuffle phase");
  assert.ok(PZ.allMoves(G.B).length > 0);
  assert.strictEqual(PZ.findGroups(G.B).length, 0);
  ph.map.forEach(m => assert.strictEqual(G.B.tile[m.to[0]][m.to[1]].id, m.id));
  /* 움직일 곳이 있으면 섞지 않는다 */
  const G2 = PZ.newGame(def({ m: 1 }), 13); G2.moves = 0; G2.over = "lose";
  assert.strictEqual(PZ.addMoves(G2, 5), null);
});

test("goalLeft for score and fruit", () => {
  const G = PZ.newGame(def(), 14);
  G.score = 700; G.fruitGot = 2;
  assert.strictEqual(PZ.goalLeft(G, { k: "score", n: 1000 }), 300);
  assert.strictEqual(PZ.goalLeft(G, { k: "score", n: 500 }), 0);
  assert.strictEqual(PZ.goalLeft(G, { k: "fruit", n: 3 }), 1);
  G.petCnt[4] = 7;
  assert.strictEqual(PZ.goalLeft(G, { k: "pet", t: 4, n: 5 }), 0);
  assert.strictEqual(PZ.goalLeft(G, { k: "pet", t: 4, n: 9 }), 2);
});

test("box goal counts current and later zones", () => {
  const G = PZ.newGame(def({ zones: [{ rows: [".c..", "....", "....", "...."] }, { rows: ["C...", ".c..", "....", "...."] }] }), 15);
  assert.strictEqual(PZ.goalLeft(G, { k: "box" }), 3);
});

test("stars boundaries", () => {
  const G = PZ.newGame(def({ m: 10 }), 16);
  const at = s => { G.score = s; return PZ.stars(G); };
  assert.strictEqual(at(0), 1);
  assert.strictEqual(at(4199), 1);
  assert.strictEqual(at(4200), 2);
  assert.strictEqual(at(7139), 2);
  assert.strictEqual(at(7140), 3);
});

test("no move left: shuffle gives a board with moves and no matches", () => {
  const G = PZ.newGame(def(), 17);
  // 판을 움직일 수 없게 바꾼다
  const pat = ["0123", "4501", "2345", "0123"];
  const flat = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { G.B.tile[r][c].t = +pat[r][c]; flat.push(G.B.tile[r][c].id); }
  assert.strictEqual(PZ.allMoves(G.B).length, 0);
  const ph = PZ.shuffle(G);
  assert.strictEqual(ph.k, "shuffle");
  assert.ok(Array.isArray(ph.map));
  assert.ok(PZ.allMoves(G.B).length > 0);
  assert.strictEqual(PZ.findGroups(G.B).length, 0);
  ph.map.forEach(m => assert.strictEqual(G.B.tile[m.to[0]][m.to[1]].id, m.id));
});

test("boosters place items on pet cells", () => {
  const G = PZ.newGame(def(), 18);
  const a = PZ.useBooster(G, "r"), b = PZ.useBooster(G, "b"), h = PZ.useBooster(G, "h");
  assert.strictEqual(G.B.tile[a.r][a.c].t, PZ.T_RAINBOW);
  assert.strictEqual(G.B.tile[b.r][b.c].sp, "b");
  assert.ok(["h", "v"].includes(G.B.tile[h.r][h.c].sp));
  assert.strictEqual(new Set([a, b, h].map(x => x.r + "," + x.c)).size, 3);
});

test("hammer breaks one cell without using a move", () => {
  const G = PZ.newGame(def(), 19);
  const ph = PZ.hammer(G, 3, 3);
  assert.strictEqual(ph[0].k, "blast");
  assert.deepStrictEqual(ph[0].killed.map(k => [k.r, k.c]), [[3, 3]]);
  assert.ok(kinds(ph).includes("fall"));
  assert.strictEqual(G.moves, 10);
  assert.ok(noHoles(G.B));
});

test("fall returns fruitCells", () => {
  const G = PZ.newGame(def({ zones: [{ rows: ["0012", "3405", "1234", "5f23"] }] }), 20);
  const ph = PZ.step(G, [0, 2, 1, 2]);
  const f = ph.find(p => p.k === "fall");
  assert.deepStrictEqual(f.fruitCells, [[3, 1]]);
  assert.strictEqual(f.fruitOut, 1);
  assert.ok(G.fruitGot >= 1);
});

test("random play keeps the board sound", () => {
  for (let seed = 1; seed <= 15; seed++) {
    const G = PZ.newGame({ id: 1, m: 30, goals: [{ k: "pet", t: 0, n: 999 }], zones: [{ rows: ["........", "........", "...ii...", "..c..c..", "........", "........", "........", "........"] }], fruit: 3, boss: 0 }, seed);
    const pick = PZ.mulberry32(seed * 7);
    G.B.tile[0][0] = item("r", 7001);
    G.B.tile[4][4] = item("w", 7002);
    while (!G.over) {
      const L = PZ.allMoves(G.B);
      assert.ok(L.length > 0);
      const ph = PZ.step(G, L[Math.floor(pick() * L.length)]);
      assert.ok(ph && ph.length);
      assert.ok(noHoles(G.B), "holes after step");
      if (!G.over) assert.strictEqual(PZ.findGroups(G.B).length, 0);
    }
    assert.strictEqual(G.over, "lose");
  }
});

test("zone change returns board fruit to the queue and keeps ids unique", () => {
  const G = PZ.newGame(def({ goals: [{ k: "ice" }, { k: "fruit", n: 1 }], zones: [{ rows: ROWS }, { rows: ["i...", "....", "....", "...."] }] }), 21);
  G.B.ice[0][0] = 1;
  G.fruitQ.left = 0;
  G.B.tile[1][3] = { id: G.B.nextId++, t: PZ.T_FRUIT, sp: 0, chain: 0 }; // 3열은 안 떨어진다
  const ph = PZ.step(G, [0, 2, 1, 2]);
  assert.ok(ph.some(p => p.k === "zone"));
  assert.strictEqual(G.fruitQ.left, 1);
  const prevMax = Math.max(...ph.filter(p => p.k === "fall").flatMap(p => p.moves.map(m => m.id)));
  const ids = G.B.tile.flat().filter(Boolean).map(T => T.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  assert.ok(Math.min(...ids) > prevMax);
  assert.ok(G.B.nextId > Math.max(...ids));
  assert.strictEqual(G.chain, 1);
});

test("shuffle that cannot find a move is marked fail", () => {
  const G = PZ.newGame(def(), 22);
  const T = t => ({ id: G.B.nextId++, t, sp: 0, chain: 0 });
  G.B = { H: 1, W: 2, on: [[true, true]], tile: [[T(0), T(1)]], ice: [[0, 0]], box: [[0, 0]], portal: new Map(), nextId: G.B.nextId };
  const ph = PZ.shuffle(G);
  assert.strictEqual(ph.k, "shuffle");
  assert.strictEqual(ph.fail, true);
  assert.strictEqual(PZ.shuffle(PZ.newGame(def(), 23)).fail, undefined);
});
