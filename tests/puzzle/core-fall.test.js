const test = require("node:test");
const assert = require("node:assert");
const PZ = require("../../puzzle/core.js");

function mk(rows, portals) {
  const H = rows.length, W = Math.max(...rows.map(s => s.length));
  const B = { H, W, on: [], tile: [], ice: [], box: [], portal: new Map(), nextId: 1 };
  for (let r = 0; r < H; r++) {
    B.on[r] = []; B.tile[r] = []; B.ice[r] = []; B.box[r] = [];
    for (let c = 0; c < W; c++) {
      const ch = rows[r][c] || " ";
      B.on[r][c] = ch !== " "; B.ice[r][c] = 0; B.box[r][c] = ch === "c" ? 1 : 0;
      B.tile[r][c] = null;
      if (/[0-5]/.test(ch)) B.tile[r][c] = { id: B.nextId++, t: +ch, sp: 0, chain: 0 };
      else if (ch === "f") B.tile[r][c] = { id: B.nextId++, t: PZ.T_FRUIT, sp: 0, chain: 0 };
      else if (ch === "k") B.tile[r][c] = { id: B.nextId++, t: 0, sp: 0, chain: 1 };
    }
  }
  (portals || []).forEach(p => B.portal.set(p[0] + "", p[1]));
  return B;
}
const empties = B => { let n = 0; for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++) if (B.on[r][c] && !B.box[r][c] && !B.tile[r][c]) n++; return n; };

test("box blocks, diagonal tile fills the hole below it", () => {
  const B = mk(["012", "3c4", "555"]);
  B.tile[2][1] = null;
  const id = B.tile[1][0].id;
  PZ.fall(B, PZ.mulberry32(2));
  assert.equal(B.tile[2][1].id, id);
  assert.equal(empties(B), 0);
});

test("portal moves tile from entrance to exit", () => {
  const B = mk(["0 1", "2 3", "4 5"]);
  B.on[0][1] = B.on[1][1] = B.on[2][1] = false;
  // 열 0: 입구 (2,0); 열 2: 출구 (0,2)
  B.portal.set("2,0", [0, 2]);
  const id = B.tile[2][0].id;
  B.tile[0][2] = null;
  const res = PZ.fall(B, PZ.mulberry32(3));
  const m = res.moves.find(x => x.id === id && x.via === "portal");
  assert.ok(m);
  assert.deepEqual(m.to, [0, 2]);
  assert.equal(empties(B), 0);
});

test("portal cycle terminates", () => {
  const B = mk(["0", "1", "2", "3"]);
  B.portal.set("3,0", [0, 0]);
  B.tile[3][0] = null;
  const t0 = Date.now();
  PZ.fall(B, PZ.mulberry32(4));
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(empties(B), 0);
});

test("detached top cell spawns new pet", () => {
  const B = mk(["0", "1", " ", "2 "].map(s => s.slice(0, 1)));
  B.tile[0][0] = null;
  const res = PZ.fall(B, PZ.mulberry32(5));
  assert.ok(B.tile[0][0] && B.tile[0][0].t < PZ.NPET);
  assert.ok(res.moves.some(m => m.from === "new"));
  assert.equal(empties(B), 0);
});

test("fruit at bottom is collected and refilled", () => {
  const B = mk(["012", "345", "f12"]);
  const res = PZ.fall(B, PZ.mulberry32(6));
  assert.equal(res.fruitOut, 1);
  assert.ok(B.tile[2][0]);
  assert.notEqual(B.tile[2][0].t, PZ.T_FRUIT);
  assert.equal(empties(B), 0);
});

test("fruit on portal entrance is not collected", () => {
  const B = mk(["0 1", "2 3", "f 5"]);
  B.on[0][1] = B.on[1][1] = B.on[2][1] = false;
  B.portal.set("2,0", [0, 2]);
  B.tile[0][2] = null;
  const res = PZ.fall(B, PZ.mulberry32(7));
  assert.equal(res.fruitOut, 0);
});

test("chained tile does not fall", () => {
  const B = mk(["k", "1", "2"]);
  B.tile[2][0] = null;
  PZ.fall(B, PZ.mulberry32(8));
  assert.equal(B.tile[0][0].chain, 1);
  assert.equal(empties(B), 0);
});

test("new tiles carry their type in the move", () => {
  const B = mk(["012", "345", "f12"]);
  B.tile[0][0] = null; B.tile[1][1] = null;
  const res = PZ.fall(B, PZ.mulberry32(7));
  const nw = res.moves.filter(m => m.from === "new");
  assert.ok(nw.length >= 2);
  let compared = 0;
  nw.forEach(m => {
    const T = B.tile[m.to[0]][m.to[1]];
    if (T && T.id === m.id) { assert.strictEqual(T.t, m.t); compared++; }
    assert.ok(Number.isInteger(m.t) && m.t >= 0 && m.t <= PZ.T_FRUIT, "t " + m.t);
  });
  assert.ok(compared > 0, "at least one new tile was compared with the board");
});
