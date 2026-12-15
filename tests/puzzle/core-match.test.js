const test = require("node:test");
const assert = require("node:assert");
const PZ = require("../../puzzle/core.js");

// 테스트용 판: 글자 0-5 = 고정 펫, 6 = 무지개, h/v/b/w = 아이템, f = 열매, k = 쇠사슬 펫(타입은 옆 글자 뒤 지정), ' ' 칸 없음, c = 상자
function mk(rows, extra) {
  const H = rows.length, W = Math.max(...rows.map(r => r.length));
  const B = { H, W, on: [], tile: [], ice: [], box: [], portal: new Map(), nextId: 1 };
  for (let r = 0; r < H; r++) {
    B.on[r] = []; B.tile[r] = []; B.ice[r] = []; B.box[r] = [];
    for (let c = 0; c < W; c++) {
      const ch = rows[r][c] || " ";
      B.on[r][c] = ch !== " "; B.ice[r][c] = 0; B.box[r][c] = ch === "c" ? 1 : 0;
      let T = null;
      if (/[0-5]/.test(ch)) T = { t: +ch, sp: 0, chain: 0 };
      else if (ch === "6") T = { t: 6, sp: "r", chain: 0 };
      else if ("hvbw".includes(ch)) T = { t: 7, sp: ch, chain: 0 };
      else if (ch === "f") T = { t: 8, sp: 0, chain: 0 };
      else if (extra && extra[r + "," + c] !== undefined) T = { t: extra[r + "," + c], sp: 0, chain: 1 };
      if (T) T.id = B.nextId++;
      B.tile[r][c] = T;
    }
  }
  return B;
}
const spec = B => PZ.findGroups(B).map(PZ.specialOf);

test("가로 4개 -> v, 세로 4개 -> h", () => {
  assert.deepStrictEqual(spec(mk(["0000", "1212", "2121"])), ["v"]);
  assert.deepStrictEqual(spec(mk(["01", "02", "01", "03", "12", "21"])), ["h"]);
});
test("3개는 특수 없음", () => {
  assert.deepStrictEqual(spec(mk(["000", "123", "321"])), [0]);
});
test("2x2 -> w", () => {
  assert.deepStrictEqual(spec(mk(["001", "001", "123"])), ["w"]);
});
test("ㄱ자/T 5칸 -> b", () => {
  assert.deepStrictEqual(spec(mk(["000", "032", "014"])), ["b"]);
  assert.deepStrictEqual(spec(mk(["000", "301", "502"])), ["b"]);
});
test("일자 5개 -> r", () => {
  assert.deepStrictEqual(spec(mk(["00000", "12121"])), ["r"]);
});
test("칸 없음은 매치를 끊는다", () => {
  assert.strictEqual(PZ.findGroups(mk(["00 00", "12312"])).length, 0);
});
test("상자는 매치를 끊는다", () => {
  assert.strictEqual(PZ.findGroups(mk(["00c00", "12312"])).length, 0);
});
test("열매/아이템/무지개는 매치하지 않는다", () => {
  assert.strictEqual(PZ.findGroups(mk(["fff", "666", "hhh"])).length, 0);
});
test("쇠사슬 펫은 canSwap false, 매치에는 들어간다", () => {
  const C = mk(["0.0", "123"], { "0,1": 0 });
  assert.strictEqual(PZ.findGroups(C).length, 1);
  assert.strictEqual(PZ.canSwap(C, [0, 1], [1, 1]), false);
  assert.strictEqual(PZ.canSwap(C, [0, 1], [0, 0]), false);
  const D = mk(["h.", "23"], { "0,1": 1 });
  assert.strictEqual(PZ.canSwap(D, [0, 0], [0, 1]), false);
  const E = mk(["0.00", "1123"], { "0,1": 1 });
  assert.strictEqual(PZ.canSwap(E, [0, 1], [1, 1]), false);
});
test("무지개/아이템은 옆 아무 펫과 canSwap", () => {
  const B = mk(["60", "h1"]);
  assert.strictEqual(PZ.canSwap(B, [0, 0], [0, 1]), true);
  assert.strictEqual(PZ.canSwap(B, [1, 0], [1, 1]), true);
  assert.strictEqual(PZ.canSwap(B, [0, 1], [1, 1]), false);
});
test("칸 없음/상자/제자리/멀리는 canSwap false", () => {
  const B = mk(["0 00", "1c32", "0123"]);
  assert.strictEqual(PZ.canSwap(B, [0, 0], [0, 1]), false);
  assert.strictEqual(PZ.canSwap(B, [1, 0], [1, 1]), false);
  assert.strictEqual(PZ.canSwap(B, [0, 0], [0, 0]), false);
  assert.strictEqual(PZ.canSwap(B, [0, 0], [2, 0]), false);
});
test("canSwap 실제 매치", () => {
  const B = mk(["0012", "3103", "2321"]);
  // (0,2)=1 과 (1,2)=0 교환 -> 윗줄 0 0 0
  assert.strictEqual(PZ.canSwap(B, [0, 2], [1, 2]), true);
  assert.strictEqual(PZ.canSwap(B, [0, 0], [2, 0]), false);
  assert.strictEqual(PZ.canSwap(B, [0, 0], [0, 0]), false);
  const X = mk(["0 0", "000"]);
  assert.strictEqual(PZ.canSwap(X, [0, 0], [0, 1]), false);
});
test("allMoves 형식", () => {
  const B = mk(["0012", "3103", "2321"]);
  const L = PZ.allMoves(B);
  assert.ok(L.some(m => m.join() === "0,2,1,2"));
  L.forEach(m => assert.strictEqual(m.length, 4));
});
test("mulberry32 결정적", () => {
  const a = PZ.mulberry32(7), b = PZ.mulberry32(7);
  for (let i = 0; i < 5; i++) assert.strictEqual(a(), b());
});
test("makeBoard: 매치 없음, 움직일 곳 있음, id 유일", () => {
  for (let s = 1; s <= 50; s++) {
    const B = PZ.makeBoard({ rows: ["........", "..iI....", ".cC..k..", "........", "..f.....", "........", "........", "........"] }, PZ.mulberry32(s));
    assert.strictEqual(PZ.findGroups(B).length, 0);
    assert.ok(PZ.allMoves(B).length > 0);
    assert.strictEqual(B.ice[1][2], 1); assert.strictEqual(B.ice[1][3], 2);
    assert.strictEqual(B.box[2][1], 1); assert.strictEqual(B.box[2][2], 2);
    assert.strictEqual(B.tile[2][1], null);
    assert.strictEqual(B.tile[2][5].chain, 1);
    assert.strictEqual(B.tile[4][2].t, 8);
    const ids = new Set(); let n = 0;
    B.tile.forEach(r => r.forEach(T => { if (T) { ids.add(T.id); n++; } }));
    assert.strictEqual(ids.size, n);
    assert.ok(B.nextId > n);
  }
});
test("makeBoard: 칸 없음, 포털, 고정 펫", () => {
  const B = PZ.makeBoard({ rows: ["  ..  ", "012345", "......"], portals: [[[2, 0], [0, 2]]] }, PZ.mulberry32(3));
  assert.strictEqual(B.H, 3); assert.strictEqual(B.W, 6);
  assert.strictEqual(B.on[0][0], false); assert.strictEqual(B.tile[0][0], null);
  assert.deepStrictEqual(B.portal.get("2,0"), [0, 2]);
  assert.deepStrictEqual(B.tile[1].map(T => T.t), [0, 1, 2, 3, 4, 5]);
});

test("allMoves matches a canSwap loop, also when the board already has a match", () => {
  const cnt = [0, 0];
  for (let seed = 1; seed <= 12; seed++) {
    const rng = PZ.mulberry32(seed);
    const B = PZ.makeBoard({ rows: ["........", "..i..i..", "........", "...  ...", "...  ...", "..c..c..", "........", "........"] }, rng);
    if (seed % 2 === 0) { // 이미 매치가 있는 판 (pre = true 경로)
      const t = B.tile[7][0].t;
      B.tile[7][1].t = t; B.tile[7][2].t = t;
      assert.ok(PZ.findGroups(B).length > 0);
    }
    if (seed % 3 === 0) { B.tile[0][0].t = PZ.T_ITEM; B.tile[0][0].sp = "h"; B.tile[6][6].chain = 1; }
    const loop = [];
    for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++)
      for (const [dr, dc] of [[0, 1], [1, 0]]) if (PZ.canSwap(B, [r, c], [r + dr, c + dc])) loop.push([r, c, r + dr, c + dc]);
    assert.deepStrictEqual(PZ.allMoves(B), loop, "seed " + seed);
    assert.strictEqual(PZ.hasMove(B), loop.length > 0);
    cnt[seed % 2] += loop.length;
  }
  assert.ok(cnt[0] > 0 && cnt[1] > 0);
});
