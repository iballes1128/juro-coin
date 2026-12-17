/* 이기면 남은 아이템을 먼저 터뜨려 점수를 받고, 그다음 남은 이동 보너스 */
const test = require("node:test");
const assert = require("node:assert");
const PZ = require("../../puzzle/core.js");

const ROWS = ["0012", "3405", "1234", "5123"]; // (0,2)<->(1,2) -> 맨 윗줄 0 세 개
const def = { id: 1, m: 10, goals: [{ k: "pet", t: 0, n: 3 }], zones: [{ rows: ROWS }], boss: 0 };
const item = (sp, id) => ({ id, t: sp === "r" ? PZ.T_RAINBOW : PZ.T_ITEM, sp: sp === "r" ? 0 : sp, chain: 0 });

function play(withItems) {
  const G = PZ.newGame(def, 1);
  if (withItems) { G.B.tile[3][0] = item("h", 901); G.B.tile[2][3] = item("r", 902); }
  const ph = PZ.step(G, [0, 2, 1, 2]);
  return { G, ph };
}

test("win with items left: items blast before the move bonus, and scores add up", () => {
  const { G, ph } = play(true);
  assert.strictEqual(G.over, "win");
  const iItems = ph.findIndex(p => p.k === "items"), end = ph[ph.length - 1];
  assert.ok(iItems > 0, "items phase");
  assert.strictEqual(end.k, "end");
  assert.strictEqual(end.bonus, 9 * 1000);
  assert.ok(end.itemPts > 0);
  // items 뒤에 터짐이 있고 점수 합이 맞다
  const after = ph.slice(iItems + 1, -1).filter(p => p.k === "blast").reduce((s, p) => s + p.pts, 0);
  assert.strictEqual(after, end.itemPts);
  const all = ph.filter(p => p.k === "blast").reduce((s, p) => s + p.pts, 0);
  assert.strictEqual(G.score, all + end.bonus);
  // 판에 아이템이 남지 않는다
  for (let r = 0; r < G.B.H; r++) for (let c = 0; c < G.B.W; c++) assert.ok(!PZ.isItem(G.B.tile[r][c]));
});

test("win without items: no items phase, same bonus as before", () => {
  const { G, ph } = play(false);
  assert.strictEqual(G.over, "win");
  assert.ok(!ph.some(p => p.k === "items"));
  const end = ph[ph.length - 1];
  assert.strictEqual(end.itemPts, 0);
  assert.strictEqual(end.bonus, 9000);
});

test("items scattered over many stages always clear and keep the board valid", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const G = PZ.newGame({ id: 9, m: 30, goals: [{ k: "score", n: 1 }], zones: [{ rows: Array(7).fill(".......") }], boss: 0 }, seed);
    const sp = ["h", "v", "b", "w", "r"];
    let id = 5000;
    for (let i = 0; i < 6; i++) G.B.tile[i][(i * 3 + seed) % 7] = item(sp[(i + seed) % 5], id++);
    const m = PZ.allMoves(G.B).find(mv => !PZ.isItem(G.B.tile[mv[0]][mv[1]]) && !PZ.isItem(G.B.tile[mv[2]][mv[3]])) || PZ.allMoves(G.B)[0];
    PZ.step(G, m);
    assert.strictEqual(G.over, "win", "seed " + seed);
    for (let r = 0; r < G.B.H; r++) for (let c = 0; c < G.B.W; c++) {
      assert.ok(!PZ.isItem(G.B.tile[r][c]), "item left seed " + seed);
      assert.ok(G.B.tile[r][c], "hole seed " + seed + " @" + r + "," + c);
    }
  }
});

/* 매치 없는 판을 만든 뒤 원하는 펫으로 덮어쓴다 (makeBoard는 매치가 있는 시작 판을 받지 않는다) */
function boardOf(rows) {
  const B = PZ.makeBoard({ rows: Array(rows.length).fill(".".repeat(rows[0].length)) }, PZ.mulberry32(7));
  rows.forEach((s, r) => [...s].forEach((ch, c) => { B.tile[r][c].t = +ch; B.tile[r][c].sp = 0; }));
  return B;
}

/* 네모 + 한 칸: 네모 네 칸만 터지고 날개가 생긴다. 붙은 한 칸은 남는다 */
test("square with one extra cell in line: only the square bursts, wing is made", () => {
  const B = boardOf(["0012", "0034", "0215", "3452", "4523"]);
  const gs = PZ.findGroups(B);
  assert.strictEqual(gs.length, 1);
  assert.strictEqual(PZ.specialOf(gs[0]), "w");
  assert.strictEqual(PZ.cellsOf(gs[0]).length, 5);
  assert.strictEqual(PZ.matchCells(gs[0]).length, 4);
  assert.ok(!PZ.matchCells(gs[0]).some(([r, c]) => r === 2 && c === 0));
});

test("square + line of 4 or an L still bursts the whole group", () => {
  const line4 = PZ.findGroups(boardOf(["0012", "0034", "0215", "0452", "4523"]));
  assert.strictEqual(PZ.specialOf(line4[0]), "h");
  assert.strictEqual(PZ.matchCells(line4[0]).length, 6);
  const L = PZ.findGroups(boardOf(["0002", "0034", "0215", "3452", "4523"]));
  assert.strictEqual(PZ.specialOf(L[0]), "b");
  assert.strictEqual(PZ.matchCells(L[0]).length, PZ.cellsOf(L[0]).length);
});

test("step: square + extra cell leaves the extra pet and makes one wing", () => {
  // (2,1)<->(2,0)... 바꾸면 네모+아래 한 칸이 되는 수
  const B = boardOf(["0012", "0134", "2015", "3452", "4523"]);
  const G = PZ.newGame({ id: 1, m: 10, goals: [{ k: "pet", t: 5, n: 999 }], zones: [{ rows: Array(5).fill("....") }], boss: 0 }, 3);
  G.B = B;
  const ph = PZ.step(G, [1, 1, 2, 1]); // (1,1)의 1과 (2,1)의 0을 바꾼다 -> 네모 + (2,0)
  assert.ok(ph);
  const first = ph.find(p => p.k === "blast");
  assert.strictEqual(first.killed.length, 3); // 네모 4칸 중 1칸은 날개가 됨
  assert.strictEqual(first.born.length, 1);
  assert.strictEqual(first.born[0].sp, "w");
});

/* 아이템과 바꾼 펫이 새 아이템 모양을 만들면: 새 아이템을 먼저 만들고 지킨 뒤, 바꾼 아이템이 터진다 */
test("item swap: the moved pet still makes its new item, and it survives the item's blast", () => {
  // (1,1)의 h 아이템과 (0,1)의 0을 바꾸면 0이 (1,1)로 가서 1행이 0 0 0 0 (4줄) -> 새 아이템
  const B = boardOf(["1023", "0405", "2314", "3125", "4231"]);
  B.tile[1][1] = { id: 990, t: PZ.T_ITEM, sp: "h", chain: 0 };
  B.tile[1][3] = { id: 991, t: 0, sp: 0, chain: 0 };
  const G = PZ.newGame({ id: 1, m: 10, goals: [{ k: "pet", t: 5, n: 999 }], zones: [{ rows: Array(5).fill("....") }], boss: 0 }, 3);
  G.B = B;
  // 1행: 0 [h] 0 0 -> (0,1)의 0과 (1,1)의 h를 바꾸면 1행이 0 0 0 0
  B.tile[1][2] = { id: 992, t: 0, sp: 0, chain: 0 };
  B.tile[0][1] = { id: 993, t: 0, sp: 0, chain: 0 };
  B.tile[1][0] = { id: 994, t: 0, sp: 0, chain: 0 };
  const ph = PZ.step(G, [0, 1, 1, 1]);
  assert.ok(ph);
  const born = ph.filter(p => p.k === "blast").flatMap(p => p.born);
  assert.ok(born.length >= 1, "new item born");
  const nb = born[0];
  assert.deepStrictEqual([nb.r, nb.c], [1, 1]);
  // 바꾼 h 아이템은 (0,1)에서 터졌고, 새 아이템은 그 폭발에 휘말리지 않았다 (지금도 판 어딘가에 아이템이 있거나, 이후 연쇄로만 터졌다)
  const firstKill = ph.find(p => p.k === "blast" && p.killed.some(k => k.id === 990));
  assert.ok(firstKill, "swapped item exploded");
  assert.ok(!firstKill.killed.some(k => k.r === 1 && k.c === 1 && k.t === PZ.T_ITEM), "new item not killed by that blast");
});
