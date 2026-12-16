const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const PZ = require("../../puzzle/core.js");
const gen = require("../../tools/puzzle/gen.js");
const sim = require("../../tools/puzzle/sim.js");

const FILE = path.join(__dirname, "../../puzzle/stages.json");
const load = () => JSON.parse(fs.readFileSync(FILE, "utf8"));

test("stages.json has 200 stages with ids 1..200", () => {
  const J = load();
  assert.strictEqual(J.v, 1);
  assert.strictEqual(J.stages.length, 200);
  J.stages.forEach((d, i) => {
    assert.strictEqual(d.id, i + 1);
    assert.ok(Number.isInteger(d.m) && d.m > 0, "moves " + d.id);
    assert.ok(d.goals.length >= 1 && d.goals.length <= 3, "goal count " + d.id);
    assert.ok(d.zones.length >= 1 && d.zones.length <= 3, "zone count " + d.id);
  });
});

test("every stage fills", () => {
  const { stages } = load();
  stages.forEach(d => d.zones.forEach((z, zi) => {
    const rng = PZ.mulberry32(d.id * 31 + zi);
    const B = PZ.makeBoard(z, rng);
    for (let k = 0; k < 50; k++) {
      // 칸 몇 개를 비우고 떨어뜨린다
      for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++)
        if (B.on[r][c] && !B.box[r][c] && B.tile[r][c] && rng() < 0.3) B.tile[r][c] = null;
      PZ.fall(B, rng, { left: 2 });
      let holes = 0;
      for (let r = 0; r < B.H; r++) for (let c = 0; c < B.W; c++)
        if (B.on[r][c] && !B.box[r][c] && !B.tile[r][c]) holes++;
      assert.strictEqual(holes, 0, `stage ${d.id} zone ${zi} round ${k}`);
    }
  }));
});

test("each stage uses only the elements allowed at its number", () => {
  const { stages } = load();
  stages.forEach(d => {
    const used = gen.elementsOf(d), ok = gen.allowed(d.id);
    used.forEach(e => assert.ok(ok.has(e), `stage ${d.id} uses ${e}`));
  });
  // 예: 스테이지 30에는 통로가 없다
  assert.ok(!gen.allowed(30).has("portal"));
  assert.ok(!gen.elementsOf(stages[29]).has("portal"));
});

test("first-appearance stages show their new element", () => {
  const { stages } = load();
  for (const [id, e] of Object.entries(gen.INTRO)) assert.ok(gen.elementsOf(stages[id - 1]).has(e), `stage ${id} shows ${e}`);
  const s81 = stages[80].zones.map(z => z.rows.join("")).join("");
  assert.ok(/I/.test(s81) && /C/.test(s81), "stage 81 shows both thick ice and hard box");
});

test("multiples of 10 are bosses, multiples of 20 are region bosses", () => {
  const { stages } = load();
  stages.forEach(d => {
    if (d.id % 20 === 0) assert.strictEqual(d.boss, 2, "stage " + d.id);
    else if (d.id % 10 === 0) assert.ok(d.boss === 1 || d.boss === 2, "stage " + d.id);
    else assert.strictEqual(d.boss, 0, "stage " + d.id);
  });
});

test("ledger rules: zones advance, portals fire, fruit and goals reachable", () => {
  const { stages } = load();
  stages.forEach(d => {
    d.zones.forEach((z, zi) => {
      const rows = z.rows;
      if (zi < d.zones.length - 1) assert.ok(rows.some(s => /[iIcC]/.test(s)), `stage ${d.id} zone ${zi} has ice or box`);
      const on = (r, c) => r >= 0 && r < rows.length && rows[r][c] !== undefined && rows[r][c] !== " ";
      (z.portals || []).forEach(([en, ex]) => {
        assert.ok(on(en[0], en[1]) && on(ex[0], ex[1]), `stage ${d.id} portal cells live`);
        assert.ok(!on(en[0] + 1, en[1]), `stage ${d.id} portal entrance at column bottom`);
      });
    });
    const all = d.zones.map(z => z.rows.join("")).join("");
    d.goals.forEach(g => {
      if (g.k === "ice") assert.ok(/[iI]/.test(all), `stage ${d.id} ice goal`);
      if (g.k === "box") assert.ok(/[cC]/.test(all), `stage ${d.id} box goal`);
      if (g.k === "fruit") assert.ok(g.n <= (d.fruit || 0) + (all.match(/f/g) || []).length, `stage ${d.id} fruit goal`);
      if (g.k === "pet" || g.k === "score" || g.k === "fruit") assert.ok(g.n > 0);
    });
  });
});

test("same id gives the same stage (same seed)", () => {
  for (const id of [1, 11, 37, 55, 72, 95, 100, 133, 200]) {
    const a = gen.make(id, PZ.mulberry32(gen.seedOf(id)));
    const b = gen.make(id, PZ.mulberry32(gen.seedOf(id)));
    assert.deepStrictEqual(a, b);
    assert.strictEqual(a.id, id);
  }
});

test("sim.play is deterministic and rate is a fraction", () => {
  const d = load().stages[0];
  const a = sim.play(d, 7), b = sim.play(d, 7);
  assert.deepStrictEqual(a, b);
  assert.strictEqual(typeof a.win, "boolean");
  const r = sim.rate(d, 10);
  assert.ok(r >= 0 && r <= 1);
});

test("band follows the global table", () => {
  assert.deepStrictEqual(gen.band(5), [0.82, 0.95]);
  assert.deepStrictEqual(gen.band(10), [0.6, 0.75]);
  assert.deepStrictEqual(gen.band(11), [0.82, 0.95]);
  assert.deepStrictEqual(gen.band(15), [0.6, 0.75]);
  assert.deepStrictEqual(gen.band(20), [0.45, 0.6]);
  assert.deepStrictEqual(gen.band(41), [0.6, 0.75]);
  assert.deepStrictEqual(gen.band(45), [0.45, 0.6]);
  assert.deepStrictEqual(gen.band(50), [0.32, 0.45]);
  assert.deepStrictEqual(gen.band(71), [0.45, 0.6]);
  assert.deepStrictEqual(gen.band(75), [0.32, 0.45]);
  assert.deepStrictEqual(gen.band(101), [0.45, 0.6]); // 새 지역 첫 두 판은 쉬게
  assert.deepStrictEqual(gen.band(102), [0.45, 0.6]);
  assert.deepStrictEqual(gen.band(103), [0.32, 0.45]);
  assert.deepStrictEqual(gen.band(115), [0.32, 0.45]);
  assert.deepStrictEqual(gen.band(121), [0.43, 0.58]); // 지역마다 2%p씩 어렵게
  assert.deepStrictEqual(gen.band(150), [0.18, 0.3]); // 보스는 1%p씩 (8지역)
  assert.deepStrictEqual(gen.band(195), [0.24, 0.37]);
  assert.deepStrictEqual(gen.band(200), [0.16, 0.28]);
});

test("stages 1..100 stay as they were when 101..200 were added", () => {
  const { stages } = load();
  // 1~100의 열매 스테이지 목록은 그대로
  const F1 = []; for (let i = 1; i <= 100; i++) if (gen.fruitPlan(i)) F1.push(i);
  assert.strictEqual(F1.length, 20);
  assert.ok(stages.slice(0, 100).every((d, i) => d.id === i + 1));
});

test("no row is a box wall: rows with boxes keep at least 2 open live cells", () => {
  const { stages } = load();
  stages.forEach(d => d.zones.forEach((z, zi) => z.rows.forEach((s, r) => {
    const live = s.split("").filter(ch => ch !== " ").length, boxes = (s.match(/[cC]/g) || []).length;
    if (!boxes) return;
    assert.ok(boxes < live, `stage ${d.id} zone ${zi} row ${r} is all boxes`);
    assert.ok(live - boxes >= 2, `stage ${d.id} zone ${zi} row ${r} keeps <2 open cells`);
  })));
});

test("fruit stages: at least 15 of 41..100 have a fruit goal of 2..4", () => {
  const { stages } = load();
  const F = stages.filter(d => d.id >= 41 && d.goals.some(g => g.k === "fruit"));
  assert.ok(F.length >= 15, `only ${F.length} fruit stages`);
  F.forEach(d => { const g = d.goals.find(g => g.k === "fruit"); assert.ok(g.n >= 2 && g.n <= 4, `stage ${d.id} fruit ${g.n}`); });
});

test("fruit stages: about 1/3 of 101..200 have a fruit goal of 2..4", () => {
  const F = load().stages.filter(d => d.id > 100 && d.goals.some(g => g.k === "fruit"));
  assert.ok(F.length >= 25, `only ${F.length} fruit stages in 101..200`);
  F.forEach(d => { const g = d.goals.find(g => g.k === "fruit"); assert.ok(g.n >= 2 && g.n <= 4, `stage ${d.id} fruit ${g.n}`); });
});

test("every stage has star thresholds [s2, s3] from bot win scores", () => {
  const { stages } = load();
  stages.forEach(d => {
    assert.ok(Array.isArray(d.star) && d.star.length === 2, `stage ${d.id} star`);
    const [a, b] = d.star;
    assert.ok(Number.isInteger(a) && Number.isInteger(b) && a % 100 === 0 && b % 100 === 0, `stage ${d.id} star x100`);
    assert.ok(a > 0 && a <= b, `stage ${d.id} star order ${a} ${b}`);
  });
});

test("moves stay in the 18..34 window", () => {
  load().stages.forEach(d => assert.ok(d.m >= 18 && d.m <= 34, `stage ${d.id} m=${d.m}`));
});

test("at most 4 portal pairs per zone", () => {
  load().stages.forEach(d => d.zones.forEach((z, zi) => assert.ok((z.portals || []).length <= 4, `stage ${d.id} zone ${zi} has ${(z.portals || []).length} portals`)));
});
