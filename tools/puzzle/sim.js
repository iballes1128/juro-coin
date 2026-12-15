/* 컴퓨터 플레이어 (애니메이션 없음). 욕심쟁이: 아이템 > 아이템 만들기 > 얼음/상자/목표 근처 (PZ.moveScore) */
const PZ = require("../../puzzle/core.js");

/* 한 수의 점수. G: 게임, m: [r,c,r2,c2], rnd: 0~1 난수.
   점수는 core의 PZ.moveScore 하나만 쓴다(화면 힌트 PZ.rankMoves와 같은 기준). 난수(0~0.2)는 점수가 거의 같은 수끼리의 순서만 흔든다 */
function score(G, m, rnd) { return PZ.moveScore(G, m) + rnd * 0.2; }

function botRng(seed) { return PZ.mulberry32((Math.imul(seed >>> 0, 2654435761) ^ 0x5bd1e995) >>> 0); }

/* 이동 cap번까지 둔다. 반환 {win, used(이긴 수 또는 쓴 수), score, G} */
function run(def, seed, cap) {
  const d = cap == null ? def : Object.assign({}, def, { m: cap });
  const G = PZ.newGame(d, seed), rnd = botRng(seed);
  let used = 0;
  while (!G.over) {
    const L = PZ.allMoves(G.B);
    if (!L.length) break; // 섞기도 실패: 진 것으로 본다
    let best = null, bs = -1;
    for (const m of L) { const s = score(G, m, rnd()); if (s > bs) { bs = s; best = m; } }
    if (!PZ.step(G, best)) break;
    used++;
  }
  return { win: G.over === "win", used, score: G.score, G };
}

function play(def, seed) {
  const r = run(def, seed);
  return { win: r.win, movesLeft: r.win ? def.m - r.used : 0, score: r.score };
}

function rate(def, n) {
  n = n || 200;
  let w = 0;
  for (let s = 0; s < n; s++) if (run(def, s).win) w++;
  return w / n;
}

/* rate와 같은 판들(시드 0..n-1)을 두고 이긴 판의 점수도 모은다 (별 기준용) */
function stats(def, n) {
  n = n || 200;
  const winScores = [];
  for (let s = 0; s < n; s++) { const r = run(def, s); if (r.win) winScores.push(r.score); }
  return { rate: winScores.length / n, winScores };
}

/* 이동 수와 상관없이 같은 판이 펼쳐지므로(봇은 남은 이동을 보지 않는다),
   cap까지 한 번 두면 '이기는 데 필요한 이동 수'를 안다. 못 이기면 Infinity.
   rate(def with m) = need ≤ m 인 시드 비율 (seed 0..n-1) */
function needs(def, n, cap) {
  const out = [];
  for (let s = 0; s < n; s++) { const r = run(def, s, cap); out.push(r.win ? r.used : Infinity); }
  return out;
}
const rateFromNeeds = (nd, m) => nd.filter(x => x <= m).length / nd.length;

module.exports = { play, rate, stats, needs, rateFromNeeds, score, run };
