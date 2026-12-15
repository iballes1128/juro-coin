const test = require("node:test");
const assert = require("node:assert");
const PZM = require("../../puzzle/meta.js");
const REW = {gem:3, star:2,
  first:{hammer:0,plus5:0,heart:0},
  every5:{bh:1, jw:"fdn", jn:3},
  boss1:{gem:10, bb:1, plus5:1, jw:"hatch1", jn:2},
  boss2:{gem:30, br:1, hammer:2, jw:"egg2", jn:1}};
const H = 300000;

test("hearts cap at 30 and use server time", () => {
  const now = 1e12;
  assert.deepStrictEqual(PZM.hearts({}, now), {n:30, nextMs:0});
  assert.strictEqual(PZM.hearts({full: now - 99999999}, now).n, 30);
  const pz = {full: now - 99999999};
  assert.ok(PZM.useHeart(pz, now));
  const h = PZM.hearts(pz, now);
  assert.strictEqual(h.n, 29);
  assert.strictEqual(h.nextMs, H);
  assert.strictEqual(PZM.hearts(pz, now + H).n, 30);
  const p2 = {};
  for (let i = 0; i < 30; i++) assert.ok(PZM.useHeart(p2, now), "use " + i);
  assert.strictEqual(PZM.useHeart(p2, now), false);
  assert.strictEqual(PZM.hearts(p2, now).n, 0);
  PZM.addHeart(p2, now);
  assert.strictEqual(PZM.hearts(p2, now).n, 1);
  const p3 = {full: now - 5};
  PZM.addHeart(p3, now);
  assert.strictEqual(PZM.hearts(p3, now).n, 30);
});

test("reward only for new stars", () => {
  const a = PZM.rewardFor(3, 0, 2, REW);
  assert.strictEqual(a.gem, 3 + 2 * 2);
  const b = PZM.rewardFor(3, 2, 2, REW);
  assert.deepStrictEqual(b, {gem:0, it:{}, jw:[]});
  const c = PZM.rewardFor(3, 2, 3, REW);
  assert.strictEqual(c.gem, 2);
  assert.deepStrictEqual(c.it, {});
});

test("every5, boss1, boss2 on first clear only", () => {
  const e = PZM.rewardFor(5, 0, 1, REW);
  assert.strictEqual(e.it.bh, 1);
  assert.deepStrictEqual(e.jw, [["fdn", 3]]);
  const b1 = PZM.rewardFor(10, 0, 3, REW);
  assert.strictEqual(b1.gem, 3 + 6 + 10);
  assert.strictEqual(b1.it.bb, 1); assert.strictEqual(b1.it.plus5, 1); assert.strictEqual(b1.it.bh, 1);
  assert.deepStrictEqual(b1.jw, [["fdn", 3], ["hatch1", 2]]);
  const b2 = PZM.rewardFor(20, 0, 3, REW);
  assert.strictEqual(b2.gem, 3 + 6 + 30);
  assert.strictEqual(b2.it.br, 1); assert.strictEqual(b2.it.hammer, 2);
  assert.ok(b2.jw.some(x => x[0] === "egg2" && x[1] === 1));
  assert.strictEqual(PZM.bossOf(10), 1); assert.strictEqual(PZM.bossOf(40), 2);
  assert.strictEqual(PZM.bossOf(7), 0); assert.strictEqual(PZM.bossOf(30), 1);
  const r = PZM.rewardFor(20, 2, 3, REW);
  assert.deepStrictEqual(r, {gem:2, it:{}, jw:[]});
});

test("applyClear updates me.pz and grants once", () => {
  const me = {};
  const got = [];
  const r = PZM.applyClear(me, 10, 2, REW, (m, k, n) => got.push([k, n]));
  assert.strictEqual(me.pz.st[10], 2); assert.strictEqual(me.pz.top, 10);
  assert.strictEqual(me.pz.gem, r.gem); assert.strictEqual(me.pz.it.bb, 1);
  assert.deepStrictEqual(got, [["fdn", 3], ["hatch1", 2]]);
  const g0 = me.pz.gem;
  PZM.applyClear(me, 10, 2, REW, (m, k, n) => got.push([k, n]));
  assert.strictEqual(me.pz.gem, g0); assert.strictEqual(got.length, 2);
  PZM.applyClear(me, 4, 1, REW, () => {});
  assert.strictEqual(me.pz.top, 10);
});

test("pzMerge keeps max and adds gems", () => {
  const b = {gem:5, st:{1:2}, top:1, full:100, it:{hammer:1}};
  const l = {gem:8, st:{1:2}, top:1, full:500, it:{hammer:2}};
  const s = {gem:9, st:{1:3, 2:1}, top:2, full:300, it:{hammer:1, plus5:2}};
  const m = PZM.pzMerge(b, l, s);
  assert.strictEqual(m.gem, 12);
  assert.deepStrictEqual(m.st, {1:3, 2:1});
  assert.strictEqual(m.top, 2);
  assert.strictEqual(m.full, 500);
  assert.strictEqual(m.it.hammer, 2); assert.strictEqual(m.it.plus5, 2);
  // base missing
  const m2 = PZM.pzMerge(undefined, {gem:3}, {gem:4});
  assert.strictEqual(m2.gem, 7);
  assert.deepStrictEqual(PZM.pzMerge(b, b, s), s);
  assert.deepStrictEqual(PZM.pzMerge(b, l, b), l);
});

test("applyClear with 0 stars does not raise top", () => {
  const me = { pz: { top: 3 } };
  const r = PZM.applyClear(me, 4, 0, REW, () => { throw new Error("no grant"); });
  assert.strictEqual(me.pz.top, 3);
  assert.strictEqual(me.pz.st[4], undefined);
  assert.deepStrictEqual(r, { gem: 0, it: {}, jw: [] });
  PZM.applyClear(me, 4, 1, REW, () => {});
  assert.strictEqual(me.pz.top, 4);
});
