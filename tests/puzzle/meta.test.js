const test = require("node:test");
const assert = require("node:assert");
const PZM = require("../../puzzle/meta.js");
const REW = {gem:3, gem10:5, star:0,
  first:{hammer:0,plus5:0,heart:0},
  every5:{bh:1},
  boss1:{bb:1, plus5:1},
  boss2:{br:1, hammer:2}};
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

test("reward: gems only on the first clear (3), nothing when cleared again", () => {
  for (const st of [1, 2, 3]) assert.strictEqual(PZM.rewardFor(3, 0, st, REW).gem, 3);
  assert.deepStrictEqual(PZM.rewardFor(3, 2, 2, REW), {gem:0, it:{}, jw:[]});
  assert.deepStrictEqual(PZM.rewardFor(3, 2, 3, REW), {gem:0, it:{}, jw:[]});
  assert.deepStrictEqual(PZM.rewardFor(3, 1, 3, REW), {gem:0, it:{}, jw:[]});
  assert.strictEqual(PZM.rewardFor(3, 1, 3, {gem:3, star:1}).gem, 2, "star knob still works if an admin sets it");
  assert.deepStrictEqual(PZM.rewardFor(3, 3, 3, REW), {gem:0, it:{}, jw:[]});
});

test("every5, boss1, boss2 give puzzle items only; multiples of 10 give 5 gems", () => {
  const e = PZM.rewardFor(5, 0, 1, REW);
  assert.strictEqual(e.gem, 3);
  assert.strictEqual(e.it.bh, 1);
  assert.deepStrictEqual(e.jw, []);
  const b1 = PZM.rewardFor(10, 0, 3, REW);
  assert.strictEqual(b1.gem, 5);
  assert.strictEqual(b1.it.bb, 1); assert.strictEqual(b1.it.plus5, 1); assert.strictEqual(b1.it.bh, 1);
  assert.deepStrictEqual(b1.jw, []);
  const b2 = PZM.rewardFor(20, 0, 3, REW);
  assert.strictEqual(b2.gem, 5);
  assert.strictEqual(b2.it.br, 1); assert.strictEqual(b2.it.hammer, 2);
  assert.deepStrictEqual(b2.jw, []);
  assert.strictEqual(PZM.bossOf(10), 1); assert.strictEqual(PZM.bossOf(40), 2);
  assert.strictEqual(PZM.bossOf(7), 0); assert.strictEqual(PZM.bossOf(30), 1);
  assert.deepStrictEqual(PZM.rewardFor(20, 2, 3, REW), {gem:0, it:{}, jw:[]});
});

test("applyClear updates me.pz and grants once", () => {
  const me = {};
  const got = [];
  const r = PZM.applyClear(me, 10, 2, REW, (m, k, n) => got.push([k, n]));
  assert.strictEqual(me.pz.st[10], 2); assert.strictEqual(me.pz.top, 10);
  assert.strictEqual(me.pz.gem, r.gem); assert.strictEqual(me.pz.it.bb, 1);
  assert.deepStrictEqual(got, []);
  const g0 = me.pz.gem;
  PZM.applyClear(me, 10, 2, REW, (m, k, n) => got.push([k, n]));
  assert.strictEqual(me.pz.gem, g0); assert.strictEqual(got.length, 0);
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

test("logStart/logEnd keep per-stage totals and recent tries", () => {
  const pz = {};
  const k1 = PZM.logStart(pz, 7, ["bh"], 1000);
  PZM.logEnd(pz, 7, k1, "f", { mv: 20, h: 1, p: 0, pr: 64.4, ms: 90000, sc: 1200 });
  const k2 = PZM.logStart(pz, 7, [], 2000);
  PZM.logEnd(pz, 7, k2, "q", { mv: 3, ms: 5000 });
  PZM.logStart(pz, 7, [], 3000); // 창을 닫음: 끝 기록 없음
  const k4 = PZM.logStart(pz, 7, [], 4000);
  PZM.logEnd(pz, 7, k4, "w", { st: 2, sc: 5400, mv: 18, p: 1, pr: 100, ms: 70000 });
  PZM.logEnd(pz, 7, k4, "w", { st: 2, sc: 5400 }); // 같은 판을 두 번 끝내도 기록은 한 번 (hs)
  const L = pz.lg[7];
  assert.strictEqual(L.n, 4); assert.strictEqual(L.f, 1); assert.strictEqual(L.q, 1);
  assert.strictEqual(L.fw, 4); assert.strictEqual(L.bs, 5400); assert.strictEqual(L.mv, 41);
  assert.strictEqual(L.h, 1); assert.strictEqual(L.p, 1); assert.strictEqual(L.bo, 1); assert.strictEqual(L.a, 1000);
  assert.deepStrictEqual(pz.hs["1000"], { s: 7, r: "f", b: "bh", sc: 1200, mv: 20, h: 1, p: 0, pr: 64, ms: 90000 });
  assert.strictEqual(pz.hs["3000"].r, "-");
  assert.strictEqual(pz.hs["4000"].r, "w"); assert.strictEqual(pz.hs["4000"].st, 2);
  // 같은 시각에 두 판: 키가 겹치지 않음
  const a = PZM.logStart(pz, 8, [], 5000), b = PZM.logStart(pz, 8, [], 5000);
  assert.notStrictEqual(a, b);
  // 최근 HS_MAX판만 남김
  for (let i = 0; i < 60; i++) PZM.logStart(pz, 9, [], 10000 + i);
  assert.strictEqual(Object.keys(pz.hs).length, PZM.HS_MAX);
  assert.ok(pz.hs["10059"] && !pz.hs["1000"]);
  assert.strictEqual(pz.lg[9].n, 60);
});

test("pzMerge adds play logs from two devices", () => {
  const b = { lg: { 3: { n: 2, f: 1 } }, hs: { "100": { s: 3, r: "f" } } };
  const l = JSON.parse(JSON.stringify(b)), s = JSON.parse(JSON.stringify(b));
  PZM.logEnd(l, 3, PZM.logStart(l, 3, [], 200), "w", { mv: 10 });
  PZM.logEnd(s, 3, PZM.logStart(s, 3, [], 300), "f", { mv: 25 });
  const m = PZM.pzMerge(b, l, s);
  assert.strictEqual(m.lg[3].n, 4); assert.strictEqual(m.lg[3].f, 2); assert.strictEqual(m.lg[3].w, 1); assert.strictEqual(m.lg[3].mv, 35);
  assert.deepStrictEqual(Object.keys(m.hs).sort(), ["100", "200", "300"]);
});
