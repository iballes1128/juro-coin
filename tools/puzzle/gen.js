/* 스테이지 생성기.
   node tools/puzzle/gen.js --from 1 --to 200 --out puzzle/stages.json [--jobs 4]
   스테이지마다 후보를 최대 30개 만들고, 컴퓨터 플레이어(sim)로 깨는 비율을 재서 목표 구간에 드는 것을 고른다. */
const PZ = require("../../puzzle/core.js");
const sim = require("./sim.js");
const SH = require("./shapes.js");

/* 새 요소가 처음 나오는 스테이지 */
const INTRO = { 11: "ice", 21: "box", 31: "cut", 41: "fruit", 51: "portal", 61: "chain", 71: "zone2", 81: "thick", 91: "zone3" };
const BANDS = [[0.82, 0.95], [0.6, 0.75], [0.45, 0.6], [0.32, 0.45], [0.2, 0.32]]; // 마지막: 71~100 보스용(표보다 한 단계 더). 사용자 요청으로 전체를 한 단계씩 어렵게
const N_RATE = 200, MAX_CAND = 30, M_MIN = 15, M_MAX = 40;

function allowed(id) {
  const S = new Set();
  for (const [k, e] of Object.entries(INTRO)) if (id >= +k) S.add(e);
  return S;
}
function bandIdx(id) {
  let b = id <= 10 ? 0 : id <= 40 ? 1 : id <= 70 ? 2 : 3;
  if (id > 100 && id % 20 >= 1 && id % 20 <= 2) b = 2; // 101~: 새 지역 첫 두 판은 한숨 돌리게
  if (INTRO[id]) b--;
  if (id % 10 === 0) b++;
  return Math.max(0, b);
}
/* 101~: 지역(20판)마다 아주 조금씩 어렵게. 6지역은 그대로, 10지역은 보통 판 -8%p, 보스 -4%p */
function band(id) {
  const b = BANDS[bandIdx(id)].slice();
  if (id <= 100) return b;
  const r = Math.floor((id - 101) / 20); // 0(6지역) ~ 4(10지역)
  const d = (id % 10 === 0 ? 0.01 : 0.02) * r;
  return [+(b[0] - d).toFixed(3), +(b[1] - d).toFixed(3)];
}
const bossOf = id => id % 20 === 0 ? 2 : id % 10 === 0 ? 1 : 0;
const seedOf = id => (Math.imul(id, 0x9E3779B1) ^ 0x51A9E) >>> 0;

/* 스테이지에 쓰인 요소 */
function elementsOf(d) {
  const E = new Set(), all = d.zones.map(z => z.rows.join("\n")).join("\n");
  if (/[iI]/.test(all)) E.add("ice");
  if (/[cC]/.test(all)) E.add("box");
  if (/[IC]/.test(all)) E.add("thick");
  if (/k/.test(all)) E.add("chain");
  if (/[0-5]/.test(all)) E.add("fixed");
  if (/f/.test(all) || d.fruit > 0 || d.goals.some(g => g.k === "fruit")) E.add("fruit");
  if (d.zones.some(z => z.portals && z.portals.length)) E.add("portal");
  if (d.zones.length >= 2) E.add("zone2");
  if (d.zones.length >= 3) E.add("zone3");
  const cut = z => {
    const W = Math.max(...z.rows.map(s => s.length));
    return z.rows.some(s => s.length !== W || s.includes(" "));
  };
  if (d.zones.some(cut)) E.add("cut");
  return E;
}

/* ===== 열매 스테이지 =====
   41~100 중 약 1/3(20개)이 열매 목표(2~4개)를 갖는다. 41은 처음 나오는 판이라 꼭 넣고,
   다른 요소가 처음 나오는 판(51, 61, ...)은 그 요소만 보이게 뺀다. 고정 시드로 고른다. */
const FRUIT_STAGES = (() => {
  const rng = PZ.mulberry32(0xF5017), L = [];
  for (let i = 42; i <= 100; i++) if (!INTRO[i]) L.push(i);
  for (let j = L.length - 1; j > 0; j--) { const k = Math.floor(rng() * (j + 1)); [L[j], L[k]] = [L[k], L[j]]; }
  const M = new Map([[41, 2]]);
  L.slice(0, 19).forEach(id => M.set(id, 2 + Math.floor(rng() * 3)));
  // 101~200: 따로 섞어서 약 1/3(33개). 1~100은 위 그대로 (이미 만든 스테이지가 바뀌지 않게)
  const r2 = PZ.mulberry32(0xF5018), L2 = [];
  for (let i = 101; i <= 200; i++) L2.push(i);
  for (let j = L2.length - 1; j > 0; j--) { const k = Math.floor(r2() * (j + 1)); [L2[j], L2[k]] = [L2[k], L2[j]]; }
  L2.slice(0, 33).forEach(id => M.set(id, 2 + Math.floor(r2() * 3)));
  return M;
})();
const fruitPlan = id => FRUIT_STAGES.get(id) || 0;

/* ===== 후보 만들기 ===== */
function pick(rng, L) { return L[Math.floor(rng() * L.length)]; }
function ri(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }

/* 한 구역에 장애물을 얹는다. opt = {ice, box, chain, thick, fruitCells}: 각 칸 수(대략) */
function decorate(shape, opt, rng) {
  const g = shape.rows.map(s => s.split(""));
  const H = g.length, W = g[0].length;
  const busy = new Set();
  (shape.portals || []).forEach(([a, b]) => { busy.add(a + ""); busy.add(b + ""); });
  const free = (r, c) => r >= 0 && r < H && c >= 0 && c < W && g[r][c] === "." && !busy.has([r, c] + "");
  // 상자 벽 금지: 상자를 놓은 뒤에도 그 줄에 상자가 아닌 칸이 2개 이상 남아야 한다(위에서 떨어질 길)
  const openInRow = r => g[r].filter(ch => ch !== " " && ch !== "c" && ch !== "C").length;
  const put = (r, c, ch) => {
    if (!free(r, c)) return 0;
    if ((ch === "c" || ch === "C") && openInRow(r) - 1 < 2) return 0;
    g[r][c] = ch; return 1;
  };
  // 좌우 대칭으로 놓는다
  const putM = (r, c, ch) => put(r, c, ch) + (W - 1 - c !== c ? put(r, W - 1 - c, ch) : 0);
  const cells = (minR, maxR) => {
    const L = [];
    for (let r = minR; r <= maxR; r++) for (let c = 0; c < Math.ceil(W / 2); c++) if (free(r, c)) L.push([r, c]);
    return L;
  };
  function scatter(ch, n, minR, maxR) {
    let k = 0;
    for (let t = 0; t < 200 && k < n; t++) {
      const L = cells(minR, maxR);
      if (!L.length) break;
      const [r, c] = pick(rng, L);
      k += putM(r, c, ch);
    }
    return k;
  }
  function rowsBand(ch, n, minR, maxR) {
    let k = 0, r = ri(rng, minR, maxR);
    for (let t = 0; t < 20 && k < n; t++) {
      for (let c = 0; c < W && k < n; c++) k += put(r, c, ch);
      r = r + 1 > maxR ? minR : r + 1;
    }
    return k;
  }
  function block(ch, n) {
    const h = Math.max(2, Math.round(Math.sqrt(n * H / W))), w = Math.max(2, Math.ceil(n / h));
    const r0 = Math.max(0, Math.floor((H - h) / 2) + ri(rng, -1, 1)), c0 = Math.max(0, Math.floor((W - w) / 2));
    let k = 0;
    for (let r = r0; r < Math.min(H, r0 + h); r++) for (let c = c0; c < Math.min(W, c0 + w); c++) k += put(r, c, ch);
    return k;
  }
  const lay = (ch, n, minR, maxR) => {
    if (n <= 0) return;
    const p = rng();
    if (p < 0.45) scatter(ch, n, minR, maxR);
    else if (p < 0.75) rowsBand(ch, n, minR, maxR);
    else block(ch, n);
  };
  // 상자는 맨 위 두 줄을 피한다(생성 칸이 막히지 않게)
  lay(opt.thick ? "C" : "c", Math.round(opt.box * (opt.thick ? 0.4 : 0)), 2, H - 1);
  lay("c", opt.box - Math.round(opt.box * (opt.thick ? 0.4 : 0)), 2, H - 1);
  lay("I", Math.round(opt.ice * (opt.thick ? 0.4 : 0)), 0, H - 1);
  lay("i", opt.ice - Math.round(opt.ice * (opt.thick ? 0.4 : 0)), 0, H - 1);
  if (opt.chain) scatter("k", opt.chain, 1, H - 1);
  for (let i = 0; i < (opt.fruitCells || 0); i++) { const L = cells(0, 0); if (L.length) { const [r, c] = pick(rng, L); put(r, c, "f"); } }
  return { rows: g.map(a => a.join("")), portals: shape.portals || undefined };
}

const liveCount = rows => rows.join("").split("").filter(ch => ch !== " ").length;
const countCh = (zones, re) => zones.reduce((n, z) => n + (z.rows.join("").match(re) || []).length, 0);

/* 통로는 구역마다 4쌍까지: 많으면 가운데 4쌍만 남긴다 (나머지 입구 아래 칸은 새 펫이 생기는 칸이 된다) */
const MAX_PORTALS = 4;
function capPortals(sh) {
  const P = sh.portals;
  if (P && P.length > MAX_PORTALS) { const a = Math.floor((P.length - MAX_PORTALS) / 2); sh.portals = P.slice(a, a + MAX_PORTALS); }
  return sh;
}

/* stageDef 하나. s: 어려움 배율(1 = 보통). 이동 수 m은 기본값이고 tune에서 정한다 */
function make(id, rng, s) {
  s = s || 1;
  const ok = allowed(id), intro = INTRO[id];
  const has = e => ok.has(e);
  const boss = bossOf(id);

  // 1. 구역 수와 틀
  let nz = 1;
  if (intro === "zone3" || (has("zone3") && !intro && rng() < 0.4)) nz = 3;
  else if (intro === "zone2" || (has("zone2") && !intro && rng() < 0.45)) nz = 2;
  let names;
  if (nz === 3) names = pick(rng, SH.ZONES3);
  else if (nz === 2) names = pick(rng, SH.ZONES2);
  else {
    let pool = SH.RECT.slice();
    if (has("cut")) pool = pool.concat(SH.CUT, SH.CUT);
    if (intro === "cut") pool = SH.CUT;
    if (intro === "portal" || (has("portal") && !intro && rng() < 0.3)) pool = SH.PORTAL;
    names = [pick(rng, pool)];
  }
  const shapes = names.map(SH.get).map(capPortals);

  // 2. 장애물 (배율 s를 곱한다)
  const useIce = has("ice") && (intro === "ice" || intro === "zone2" || intro === "zone3" || intro === "thick" || rng() < 0.65);
  const useBox = has("box") && (intro === "box" || intro === "thick" || (!intro && rng() < 0.55));
  const useChain = has("chain") && (intro === "chain" || (!intro && rng() < 0.4));
  const useThick = has("thick") && (intro === "thick" || (!intro && rng() < 0.5));
  const fruitN = fruitPlan(id), useFruit = fruitN > 0;
  const zones = shapes.map((sh, zi) => {
    const n = liveCount(sh.rows);
    const last = zi === nz - 1;
    // 마지막이 아닌 구역은 얼음이나 상자가 꼭 있어야 넘어간다
    const needObs = nz > 1;
    let ice = useIce || (needObs && !useBox) ? Math.round(n * (0.12 + rng() * 0.16) * s) : 0;
    let box = useBox ? Math.round(n * (0.06 + rng() * 0.1) * s) : 0;
    if (intro === "ice") ice = Math.round(n * 0.15 * s);
    if (intro === "box") box = Math.round(n * 0.1 * s);
    if (needObs && ice + box < 2) ice = 2;
    const chain = useChain ? Math.max(2, Math.round(n * (0.04 + rng() * 0.06))) : 0;
    const fruitCells = useFruit && last && rng() < 0.5 ? 1 : 0;
    return decorate(sh, { ice, box, chain, thick: useThick, fruitCells }, rng);
  });
  zones.forEach((z, zi) => { // 대칭/패턴 때문에 0개가 되면 하나라도 둔다
    if (nz > 1 && zi < nz - 1 && !/[iIcC]/.test(z.rows.join(""))) {
      const r = z.rows.findIndex(s => s.includes("."));
      z.rows[r] = z.rows[r].replace(".", "i");
    }
  });
  if (intro === "thick") { // 처음 나오는 판에는 두꺼운 얼음과 단단한 상자가 둘 다 보이게
    const z = zones[0], all = () => z.rows.join("");
    const swap1 = (from, to) => { const r = z.rows.findIndex(s => s.includes(from)); if (r >= 0) z.rows[r] = z.rows[r].replace(from, to); };
    if (!/C/.test(all())) { if (/c/.test(all())) swap1("c", "C"); else { const r = z.rows.length - 1 - z.rows.slice().reverse().findIndex(s => s.includes(".")); z.rows[r] = z.rows[r].replace(".", "C"); } }
    if (!/I/.test(all())) swap1(/[i.]/.test(all()) && /i/.test(all()) ? "i" : ".", "I");
  }
  zones.forEach(z => { if (!z.portals) delete z.portals; });

  // 3. 목표 1~3개
  const goals = [];
  const iceN = countCh(zones, /[iI]/g), boxN = countCh(zones, /[cC]/g), fN = countCh(zones, /f/g);
  if (iceN && (useIce || nz > 1) && (intro || nz > 1 || rng() < 0.8)) goals.push({ k: "ice" });
  if (boxN && (intro === "box" || (nz > 1 && !iceN) || rng() < 0.6)) goals.push({ k: "box" });
  if (intro === "thick" && boxN && !goals.some(g => g.k === "box")) goals.push({ k: "box" });
  let fruit = 0;
  if (useFruit) {
    const n = fruitN; // 열매 수는 s와 상관없이 고정. 어려움은 다른 목표와 이동 수로 맞춘다
    fruit = Math.max(0, n - fN) + ri(rng, 1, 2);
    goals.unshift({ k: "fruit", n });
  }
  const want = Math.min(3, Math.max(goals.length, 1 + (rng() < 0.5 ? 1 : 0) + (id > 20 && rng() < 0.3 ? 1 : 0)));
  const petTypes = [0, 1, 2, 3, 4, 5];
  while (goals.length < want) {
    if (rng() < 0.65 || goals.some(g => g.k === "score")) {
      const left = petTypes.filter(t => !goals.some(g => g.k === "pet" && g.t === t));
      goals.push({ k: "pet", t: pick(rng, left), n: Math.max(5, Math.round((12 + rng() * 14) * s)) });
    } else goals.push({ k: "score", n: Math.max(500, Math.round((3000 + rng() * 4000) * s / 100) * 100) });
  }
  goals.splice(3);

  const d = { id, m: 25, goals, zones, boss };
  if (fruit) d.fruit = fruit;
  return d;
}

/* ===== 고르기 ===== */
/* 후보 하나의 '필요 이동 수' 분포에서 구간 안 이동 수를 고른다 */
function chooseM(nd, b) {
  const mid = (b[0] + Math.min(b[1], 0.97)) / 2;
  let best = null;
  for (let m = M_MIN; m <= M_MAX; m++) {
    const r = sim.rateFromNeeds(nd, m);
    const inB = r >= b[0] && r <= b[1];
    const dist = inB ? Math.abs(r - mid) - 1 : Math.max(b[0] - r, r - b[1]);
    if (!best || dist < best.dist) best = { m, r, inB, dist };
  }
  return best;
}

const W_LO = 18, W_HI = 34; // 이 이동 수 안이면 바로 채택

function tune(id, log) {
  const rng = PZ.mulberry32(seedOf(id)), b = band(id);
  let s = 1 + 0.25 * bandIdx(id), best = null, tries = 0;
  const errs = [];
  // 순위: 구간 안 > 이동 수가 창 안에 가까움 > 구간 가운데에 가까움
  const key = (ch) => ch.inB ? [0, Math.max(0, W_LO - ch.m, ch.m - W_HI), ch.dist] : [1, ch.dist, 0];
  const better = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
  for (let k = 0; k < MAX_CAND; k++) {
    tries++;
    let d;
    try { d = make(id, rng, s); PZ.newGame(d, 0); d.zones.forEach((z, zi) => PZ.makeBoard(z, PZ.mulberry32(zi + 1))); } catch (e) { // 뒤 구역도 시작 판을 만들 수 있어야 한다
      errs.push(e.message);
      process.stderr.write(`stage ${id} cand ${k}: ${e.message}\n`);
      continue;
    }
    const nd = sim.needs(d, N_RATE, M_MAX);
    const ch = chooseM(nd, b), kk = key(ch);
    if (!best || better(kk, best.key)) best = { def: Object.assign({}, d, { m: ch.m }), key: kk, rate: ch.r, inBand: ch.inB };
    if (log) log(`  #${id} cand ${k} s=${s.toFixed(2)} m=${ch.m} rate=${ch.r.toFixed(3)} ${ch.inB ? "OK" : ""}`);
    if (ch.inB && ch.m >= W_LO && ch.m <= W_HI) break;
    // 다음 후보: 너무 어려우면 목표를 줄이고, 너무 쉬우면 늘린다
    const rMax = sim.rateFromNeeds(nd, M_MAX), rMin = sim.rateFromNeeds(nd, M_MIN);
    if (rMax < b[0] || (ch.inB && ch.m > W_HI)) s *= 0.8;
    else if (rMin > b[1] || (ch.inB && ch.m < W_LO)) s *= 1.25;
    else s *= 0.93 + rng() * 0.14;
  }
  if (!best) throw new Error(`stage ${id}: all ${tries} candidates failed (${[...new Set(errs)].join("; ")})`);
  return { def: best.def, rate: best.rate, inBand: best.inBand, tries };
}

/* ===== 별 기준 =====
   컴퓨터가 이긴 판들의 점수에서 20번째 백분위 = 별 2개, 50번째 = 별 3개 (100 단위로 내림).
   이긴 판이 없으면 null (core는 옛 공식을 쓴다) */
function starCut(winScores) {
  if (!winScores || !winScores.length) return null;
  const S = winScores.slice().sort((a, b) => a - b);
  const at = p => Math.floor(S[Math.floor(p * (S.length - 1))] / 100) * 100;
  return [at(0.2), at(0.5)];
}

/* ===== 명령줄 ===== */
function arg(name, def) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : def;
}

async function main() {
  const fs = require("fs"), path = require("path");
  const { Worker } = require("worker_threads");
  const from = +arg("from", 1), to = +arg("to", 100), out = arg("out", "puzzle/stages.json");
  const jobs = Math.max(1, +arg("jobs", require("os").cpus().length));
  const ids = [];
  for (let i = from; i <= to; i++) ids.push(i);
  const res = new Map();
  const t0 = Date.now();
  await new Promise((done, fail) => {
    let next = 0, alive = 0;
    for (let j = 0; j < Math.min(jobs, ids.length); j++) {
      const w = new Worker(__filename, { argv: ["--worker"] });
      alive++;
      const feed = () => { if (next < ids.length) w.postMessage(ids[next++]); else w.terminate(); };
      w.on("message", r => {
        res.set(r.def.id, r);
        process.stderr.write(`stage ${r.def.id}: m=${r.def.m} rate=${r.rate.toFixed(3)} ${r.inBand ? "ok" : "OUT"} (${r.tries} cand, ${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
        feed();
      });
      w.on("error", fail);
      w.on("exit", () => { if (--alive === 0) done(); });
      feed();
    }
  });
  // 기존 파일에 합친다 (범위 밖 스테이지는 그대로)
  let J = { v: 1, stages: [] };
  if (fs.existsSync(out)) {
    try { J = JSON.parse(fs.readFileSync(out, "utf8")); } catch (e) {
      console.error(`${out}: 기존 파일을 읽을 수 없어요 (${e.message}). 덮어쓰지 않고 멈춥니다. 파일을 고치거나 지운 뒤 다시 실행하세요.`);
      process.exit(2);
    }
    if (!J || !Array.isArray(J.stages)) { console.error(`${out}: stages 배열이 없어요. 덮어쓰지 않고 멈춥니다.`); process.exit(2); }
  }
  const byId = new Map(J.stages.map(d => [d.id, d]));
  res.forEach(r => byId.set(r.def.id, r.def));
  J = { v: 1, stages: [...byId.values()].sort((a, b) => a.id - b.id) };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, stringify(J));
  // 표
  const gs = d => d.goals.map(g => g.k === "pet" ? `pet${g.t}x${g.n}` : g.k === "score" ? `score${g.n}` : g.k === "fruit" ? `fruit${g.n}` : g.k).join("+");
  console.log("| id | boss | band | m | rate | in | goals | elements |");
  console.log("|---|---|---|---|---|---|---|---|");
  let outN = 0;
  ids.forEach(id => {
    const r = res.get(id), b = band(id);
    if (!r.inBand) outN++;
    console.log(`| ${id} | ${r.def.boss || ""} | ${b[0].toFixed(2)}~${b[1].toFixed(2)} | ${r.def.m} | ${r.rate.toFixed(3)} | ${r.inBand ? "yes" : "**NO**"} | ${gs(r.def)} | ${[...elementsOf(r.def)].join(",")} |`);
  });
  console.log(`\nout of band: ${outN} / ${ids.length}   time ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}

/* 한 줄에 행 하나씩 보이게 */
function stringify(J) {
  const lines = J.stages.map(d => "  " + JSON.stringify(d));
  return '{"v":1,"stages":[\n' + lines.join(",\n") + "\n]}\n";
}

module.exports = { fruitPlan, INTRO, BANDS, allowed, band, bandIdx, bossOf, seedOf, elementsOf, make, tune, chooseM, starCut };

if (require.main === module) {
  const wt = require("worker_threads");
  if (!wt.isMainThread) { /* 워커는 아래에서 */ }
  else main().catch(e => { console.error(e); process.exit(1); });
}
{
  const wt = require("worker_threads");
  if (!wt.isMainThread && process.argv.includes("--worker")) {
    wt.parentPort.on("message", id => {
      const r = tune(id);
      // 확인: 고른 이동 수로 rate를 다시 잰다 (같은 시드라 같아야 한다). 이긴 점수로 별 기준을 정한다
      const st = sim.stats(r.def, N_RATE);
      if (Math.abs(st.rate - r.rate) > 1e-9) throw new Error(`stage ${id}: rate check ${st.rate} != ${r.rate}`);
      const cut = starCut(st.winScores);
      if (cut) r.def.star = cut;
      wt.parentPort.postMessage(r);
    });
  }
}
