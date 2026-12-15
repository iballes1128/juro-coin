/* 컴퓨터 플레이어 (애니메이션 없음). 욕심쟁이: 아이템 > 아이템 만들기 > 얼음/상자/목표 근처 */
const PZ = require("../../puzzle/core.js");

const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/* 한 수의 점수. G: 게임, m: [r,c,r2,c2], rnd: 0~1 난수 */
function score(G, m, rnd) {
  const B = G.B, A = B.tile[m[0]][m[1]], D = B.tile[m[2]][m[3]];
  const iA = PZ.isItem(A), iD = PZ.isItem(D);
  if (iA && iD) return 5 + rnd * 0.2;
  if (iA || iD) return 4 + rnd * 0.2;
  const petNeed = new Set(G.def.goals.filter(g => g.k === "pet" && PZ.goalLeft(G, g) > 0).map(g => g.t));
  const wantFruit = G.def.goals.some(g => g.k === "fruit" && PZ.goalLeft(G, g) > 0);
  B.tile[m[0]][m[1]] = D; B.tile[m[2]][m[3]] = A;
  const gs = PZ.findGroups(B);
  B.tile[m[0]][m[1]] = A; B.tile[m[2]][m[3]] = D;
  let v = 1, special = false;
  const boxSeen = new Set();
  gs.forEach(g => {
    if (PZ.specialOf(g)) special = true;
    PZ.cellsOf(g).forEach(([r, c]) => {
      if (B.ice[r][c]) v += 0.5;
      ORTHO.forEach(([a, b]) => {
        const rr = r + a, cc = c + b, k = rr * 64 + cc;
        if (rr >= 0 && rr < B.H && cc >= 0 && cc < B.W && B.on[rr][cc] && B.box[rr][cc] && !boxSeen.has(k)) { boxSeen.add(k); v += 0.5; }
      });
      if (petNeed.has(g.t)) v += 0.3;
      // 열매 아래를 비우면 열매가 내려온다
      if (wantFruit) for (let i = r - 1; i >= 0; i--) {
        const T = B.on[i][c] && B.tile[i][c];
        if (T && T.t === PZ.T_FRUIT) { v += 0.4; break; }
      }
    });
  });
  if (special) v += 3;
  return v + rnd * 0.2;
}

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

/* 이동 수와 상관없이 같은 판이 펼쳐지므로(봇은 남은 이동을 보지 않는다),
   cap까지 한 번 두면 '이기는 데 필요한 이동 수'를 안다. 못 이기면 Infinity.
   rate(def with m) = need ≤ m 인 시드 비율 (seed 0..n-1) */
function needs(def, n, cap) {
  const out = [];
  for (let s = 0; s < n; s++) { const r = run(def, s, cap); out.push(r.win ? r.used : Infinity); }
  return out;
}
const rateFromNeeds = (nd, m) => nd.filter(x => x <= m).length / nd.length;

module.exports = { play, rate, needs, rateFromNeeds, score, run };
