const test = require("node:test");
const assert = require("node:assert");
const PZ = require("../../puzzle/core.js");

/* 테스트용 판: 0-5 펫, 6 무지개, h/v/b/w 아이템, f 열매, c 상자(1), C 상자(2), ' ' 칸 없음 */
function mk(rows) {
  const H = rows.length, W = Math.max(...rows.map(r => r.length));
  const B = { H, W, on: [], tile: [], ice: [], box: [], portal: new Map(), nextId: 1 };
  for (let r = 0; r < H; r++) {
    B.on[r] = []; B.tile[r] = []; B.ice[r] = []; B.box[r] = [];
    for (let c = 0; c < W; c++) {
      const ch = rows[r][c] || " ";
      B.on[r][c] = ch !== " "; B.ice[r][c] = 0;
      B.box[r][c] = ch === "c" ? 1 : ch === "C" ? 2 : 0;
      let T = null;
      if (/[0-5]/.test(ch)) T = { t: +ch, sp: 0, chain: 0 };
      else if (ch === "6") T = { t: 6, sp: 0, chain: 0 };
      else if (/[hvbw]/.test(ch)) T = { t: 7, sp: ch, chain: 0 };
      else if (ch === "f") T = { t: 8, sp: 0, chain: 0 };
      if (T) T.id = B.nextId++;
      B.tile[r][c] = T;
    }
  }
  return B;
}
const full = (n, ch) => Array.from({ length: n }, () => ch.repeat(n));
const key = L => L.map(p => p + "").sort();

test("줄 폭탄이 상자를 만나면 상자 1 감소, 그 뒤 칸은 계속 터짐", () => {
  const B = mk(["0123", "h0c1".replace("0", "2"), "0123"]); // row1: h 2 c 1
  const ctx = { petCnt: [0, 0, 0, 0, 0, 0] };
  const res = PZ.blast(B, [[1, 0]], ctx);
  assert.strictEqual(B.box[1][2], 0);
  assert.deepStrictEqual(res.box, [[1, 2]]);
  assert.strictEqual(B.tile[1][3], null);   // 상자 뒤 칸도 터짐
  assert.strictEqual(B.tile[1][1], null);
  assert.strictEqual(B.tile[0][0] !== null, true);
  assert.strictEqual(res.killed.length, 3); // h, 2, 1
  assert.strictEqual(ctx.petCnt[2] + ctx.petCnt[1], 2);
});

test("상자는 한 번의 blast에서 칸당 1번만 깎임", () => {
  const B = mk(["h.c", "0.1"].map(s => s.replace(".", "2")));
  B.tile[0][1] = { id: 99, t: 7, sp: "h", chain: 0 };
  B.box[0][2] = 2; B.tile[0][2] = null;
  PZ.blast(B, [[0, 0], [0, 2], [0, 2]], null);
  assert.strictEqual(B.box[0][2], 1);
});

test("두꺼운 얼음은 위 펫이 두 번 죽어야 0", () => {
  const B = mk(["012", "345", "012"]);
  B.ice[1][1] = 2;
  let r = PZ.blast(B, [[1, 1]], null);
  assert.strictEqual(B.ice[1][1], 1);
  assert.deepStrictEqual(r.ice, [[1, 1]]);
  B.tile[1][1] = { id: 50, t: 3, sp: 0, chain: 0 };
  r = PZ.blast(B, [[1, 1]], null);
  assert.strictEqual(B.ice[1][1], 0);
});

test("쇠사슬 펫은 사슬째 죽고, 열매는 안 죽음, 칸 없음/밖은 무시", () => {
  const B = mk(["0f1", "h  ", "234"]);
  B.tile[0][0].chain = 1;
  const r = PZ.blast(B, [[0, 0], [0, 1], [-1, 5], [1, 1], [9, 9]], null);
  assert.strictEqual(B.tile[0][0], null);
  assert.strictEqual(B.tile[0][1].t, 8);
  assert.ok(r.killed.some(T => T.chain === 1 && T.r === 0 && T.c === 0));
  assert.ok(r.killed.every(T => T.t !== 8));
  // 줄 폭탄도 열매는 건너뜀
  const B2 = mk(["h0f1"]);
  PZ.blast(B2, [[0, 0]], null);
  assert.strictEqual(B2.tile[0][2].t, 8);
  assert.strictEqual(B2.tile[0][3], null);
});

test("3x3 폭탄은 연쇄로 다른 아이템도 터뜨리고, 날개/무지개는 pend", () => {
  const B = mk(["01234", "0bw34", "01234", "0123v", "6bcde".replace(/[cde]/g, "0")]);
  B.tile[4][0] = { id: 77, t: 6, sp: 0, chain: 0 };
  const r = PZ.blast(B, [[1, 1]], null);
  assert.strictEqual(B.tile[1][2], null);           // w가 연쇄
  assert.ok(r.pend.some(p => p.k === "w" && p.r === 1 && p.c === 2));
  assert.strictEqual(B.tile[1][3], null);           // 날개 십자가 3x3 밖까지 닿음
  assert.strictEqual(B.tile[1][4] !== null, true);
  const B2 = mk(["6"]);
  const r2 = PZ.blast(B2, [[0, 0]], null);
  assert.deepStrictEqual(r2.pend, [{ k: "r", r: 0, c: 0, tt: null }]);
});

test("matchSide: 맞춘 칸 옆 상자, 칸당 1번", () => {
  const B = mk(["0c0", "000", "101"]);
  const L = PZ.matchSide(B, [[0, 0], [0, 2], [1, 1]]);
  assert.deepStrictEqual(L, [[0, 1]]);
});

test("폭탄+폭탄 comboCells 칸 수 = 판 안의 5x5", () => {
  const B = mk(full(8, "0"));
  assert.strictEqual(PZ.comboCells(B, "b", "b", 3, 3).cells.length, 25);
  assert.strictEqual(PZ.comboCells(B, "b", "b", 0, 0).cells.length, 9);
});

test("줄+줄, 줄+폭탄, 날개 합체", () => {
  const B = mk(full(8, "0"));
  assert.strictEqual(PZ.comboCells(B, "h", "v", 3, 4).cells.length, 15);
  assert.strictEqual(PZ.comboCells(B, "h", "b", 3, 4).cells.length, 8 * 3 + 8 * 3 - 9);
  const ww = PZ.comboCells(B, "w", "w", 3, 4);
  assert.strictEqual(ww.cells.length, 5);
  assert.strictEqual(ww.pend.length, 3);
  const wl = PZ.comboCells(B, "w", "h", 3, 4);
  assert.deepStrictEqual(wl.pend, [{ k: "w", r: 3, c: 4, carry: "h" }]);
  assert.deepStrictEqual(PZ.comboCells(B, "b", "w", 3, 4).pend, [{ k: "w", r: 3, c: 4, carry: "b" }]);
});

test("rainbowTargets 순서가 거리순, 무지개+줄이면 conv hv", () => {
  const B = mk(["1000", "0000", "0001", "0000"]);
  const L = PZ.rainbowTargets(B, 1, [1, 1]);
  assert.deepStrictEqual(L, [[0, 0], [2, 3]]);
  const all = PZ.rainbowTargets(B, "all", [1, 1]);
  assert.strictEqual(all.length, 16);
  assert.deepStrictEqual(all[0], [1, 1]);
  // null = 가장 많은 펫(0)
  assert.strictEqual(PZ.rainbowTargets(B, null, [0, 0]).length, 14);
  const B2 = mk(full(4, "0"));
  assert.deepStrictEqual(PZ.comboCells(B2, "r", "h", 1, 1), { cells: [], pend: [{ k: "r", r: 1, c: 1, tt: null, conv: "hv" }] });
  assert.deepStrictEqual(PZ.comboCells(B2, "v", "r", 1, 1).pend[0].conv, "hv");
  assert.strictEqual(PZ.comboCells(B2, "r", "b", 1, 1).pend[0].conv, "b");
  assert.strictEqual(PZ.comboCells(B2, "w", "r", 1, 1).pend[0].conv, "w");
  assert.deepStrictEqual(PZ.comboCells(B2, "r", "r", 1, 1), { cells: [], pend: [{ k: "r", r: 1, c: 1, tt: "all" }] });
});

test("wingTarget이 남은 목표 펫을 고름(시드 고정)", () => {
  const B = mk(["0000", "0000", "0000", "0003"]);
  B.tile[3][3].t = 3;
  for (let s = 1; s <= 5; s++) {
    const t = PZ.wingTarget(B, [0, 0], [{ k: "pet", t: 3 }], PZ.mulberry32(s));
    assert.deepStrictEqual(t, [3, 3]);
  }
  // 얼음 목표
  B.ice[2][1] = 1;
  assert.deepStrictEqual(PZ.wingTarget(B, [0, 0], [{ k: "ice" }], PZ.mulberry32(3)), [2, 1]);
  // 상자 목표
  const B3 = mk(["000", "0c0", "000"]);
  assert.deepStrictEqual(PZ.wingTarget(B3, [0, 0], [{ k: "box" }], PZ.mulberry32(3)), [1, 1]);
  // 목표 없음 -> 아무 칸, 같은 시드는 같은 결과
  const a = PZ.wingTarget(B, [0, 0], [], PZ.mulberry32(9));
  const b = PZ.wingTarget(B, [0, 0], [], PZ.mulberry32(9));
  assert.deepStrictEqual(a, b);
  assert.ok(a);
  assert.strictEqual(PZ.wingTarget(mk(["f"]), [0, 0], [], PZ.mulberry32(1)), null);
});

test("blast는 파도 순서: 줄 폭탄 기점이 먼 칸보다 먼저", () => {
  const B = mk(["0120345"]);
  B.tile[0][3] = { id: 90, t: 7, sp: "h", chain: 0 };
  const k = PZ.blast(B, [[0, 3]], null).killed.map(T => T.c);
  assert.strictEqual(k.length, 7);
  assert.strictEqual(k[0], 3);
});
