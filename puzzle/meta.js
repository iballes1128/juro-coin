/* 펫 퍼즐 하트, 보상, 저장 합치기 (화면 없음). 브라우저: 전역 PZM / Node: module.exports */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PZM = api;
})(typeof self !== "undefined" ? self : this, function () {
  const MAXH = 30, REGEN = 300000;

  /* ---- 하트: pz.full = "하트가 다 찰 서버 시각". 비어 있으면 30개 ---- */
  function hearts(pz, now) {
    const left = Math.max(0, ((pz && pz.full) || 0) - now);
    const k = Math.ceil(left / REGEN);          // 모자란 하트 수
    const n = Math.max(0, MAXH - k);
    return { n, nextMs: k > 0 ? left - (k - 1) * REGEN : 0 };
  }
  function useHeart(pz, now) {
    if (hearts(pz, now).n <= 0) return false;
    pz.full = Math.max(pz.full || 0, now) + REGEN;
    return true;
  }
  function addHeart(pz, now) {
    pz.full = Math.max(now, (pz.full || 0) - REGEN);
  }

  /* ---- 보상 ---- */
  /* 보스 종류는 스테이지 번호로 정한다: 20의 배수 2, 10의 배수 1, 나머지 0 */
  function bossOf(id) { return id % 20 === 0 ? 2 : id % 10 === 0 ? 1 : 0; }
  function addBundle(out, B) {
    if (!B) return;
    out.gem += +B.gem || 0;
    for (const k of ["hammer", "plus5", "heart", "bh", "bb", "br"]) {
      const v = +B[k] || 0;
      if (v > 0) out.it[k] = (out.it[k] || 0) + v;
    }
    /* jn은 개수. admGrantApply의 fdn/hatch1/egg2는 i를 "더할 개수"로 쓰므로 [키, 개수] 한 줄이면 된다 */
    if (B.jw && (+B.jn || 0) > 0) out.jw.push([B.jw, +B.jn]);
  }
  /* 처음 깰 때(prev 0): first + every5(5의 배수) + 보스 묶음 + 별 × star. 다시 깰 때는 별 차이만큼만 */
  /* 보상: 처음 깨면 보석 gem개(10의 배수는 gem10개)와 아이템 묶음.
     다시 깨서 별이 늘면 늘어난 별 하나당 보석 star개. 별 3개를 다 받은 판은 더 없음 */
  function rewardFor(id, prevStars, newStars, REW) {
    const out = { gem: 0, it: {}, jw: [] };
    prevStars = Math.min(3, prevStars | 0); newStars = Math.min(3, newStars | 0);
    const d = Math.max(0, newStars - prevStars);
    if (d === 0) return out;
    if (prevStars === 0) {
      out.gem += id % 10 === 0 && REW.gem10 != null ? +REW.gem10 || 0 : +REW.gem || 0;
      addBundle(out, REW.first);
      if (id % 5 === 0) addBundle(out, REW.every5);
      const b = bossOf(id);
      if (b === 1) addBundle(out, REW.boss1);
      if (b === 2) addBundle(out, REW.boss2);
    } else out.gem += d * (+REW.star || 0);
    return out;
  }

  function applyClear(me, id, stars, REW, grantFn) {
    const pz = me.pz = me.pz || {};
    pz.st = pz.st || {}; pz.it = pz.it || {};
    const prev = pz.st[id] | 0;
    const r = rewardFor(id, prev, stars, REW);
    if ((stars | 0) > prev) pz.st[id] = stars | 0;
    if ((stars | 0) > 0 && id > (pz.top | 0)) pz.top = id; // 별 0(못 깸)이면 최고 스테이지를 올리지 않는다
    pz.gem = (pz.gem | 0) + r.gem;
    for (const k in r.it) pz.it[k] = (pz.it[k] | 0) + r.it[k];
    if (grantFn) for (const [k, n] of r.jw) grantFn(me, k, n);
    return r;
  }

  /* ---- 플레이 기록 ----
     pz.lg[스테이지] = 합계 { n 시작, w 성공, f 실패(이동 다 씀), q 중간에 나감, fw 처음 성공까지 시작 수, bs 최고 점수,
                              mv 쓴 이동, h 망치, p 이동+5, bo 시작 아이템, ms 플레이 시간(밀리초), a 처음 시작 시각 }
       n - (w + f + q) = 끝을 못 본 판 (창을 닫음, 새로고침, 끊김)
     pz.hs[시작 시각] = 최근 HS_MAX판 { s 스테이지, r 결과("-" 하는 중/끊김, "w", "f", "q"), b 시작 아이템,
                              st 별, sc 점수, mv 이동, h, p, pr 목표 달성 %, ms }
     숫자만 쌓아서 두 기기에서 따로 해도 pzMerge(jcMerge)가 더해서 합친다 */
  const HS_MAX = 40;
  function logStart(pz, id, boosters, now) {
    pz.lg = pz.lg || {}; const L = pz.lg[id] = pz.lg[id] || {};
    L.n = (L.n | 0) + 1; if (!L.a) L.a = now;
    const nb = (boosters || []).length; if (nb) L.bo = (L.bo | 0) + nb;
    pz.hs = pz.hs || {}; let key = String(now); while (pz.hs[key]) key = String(+key + 1);
    const e = { s: id, r: "-" }; if (nb) e.b = boosters.join(","); pz.hs[key] = e;
    const ks = Object.keys(pz.hs).sort((x, y) => x - y); while (ks.length > HS_MAX) delete pz.hs[ks.shift()];
    return key;
  }
  /* res: "w" | "f" | "q". info: { st, sc, mv, h, p, pr, ms } */
  function logEnd(pz, id, key, res, info) {
    info = info || {};
    pz.lg = pz.lg || {}; const L = pz.lg[id] = pz.lg[id] || {};
    if (res === "w" || res === "f" || res === "q") L[res] = (L[res] | 0) + 1;
    if (res === "w" && !L.fw) L.fw = L.n | 0 || 1;
    if ((info.sc | 0) > (L.bs | 0)) L.bs = info.sc | 0;
    for (const k of ["mv", "h", "p", "ms"]) if ((info[k] | 0) > 0) L[k] = (L[k] | 0) + (info[k] | 0);
    const e = pz.hs && key != null && pz.hs[key];
    if (e && e.r === "-") { e.r = res; for (const k of ["st", "sc", "mv", "h", "p", "pr", "ms"]) if (info[k] != null && !isNaN(info[k])) e[k] = Math.round(+info[k]); }
  }

  /* ---- 저장 합치기 (index.html / event.html 의 pzMerge 와 같은 본문) ---- */
  function jcEmp(x) { return x == null || (typeof x === "object" && Object.keys(x).length === 0); }
  function jcEq(a, b) { if (a === b) return true; if (jcEmp(a) && jcEmp(b)) return true; if (typeof a !== "object" || typeof b !== "object" || a == null || b == null) return false; const ks = new Set([...Object.keys(a), ...Object.keys(b)]); for (const k of ks) if (!jcEq(a[k], b[k])) return false; return true; }
  function jcMerge(b, l, s) {
    if (jcEq(l, b)) return s; if (jcEq(s, b) || jcEq(l, s)) return l;
    if (typeof l === "number" && typeof s === "number" && typeof b === "number") return s + (l - b);
    if (l && s && typeof l === "object" && typeof s === "object" && !Array.isArray(l) && !Array.isArray(s)) { const o = {}, bb = b && typeof b === "object" ? b : {}; for (const k of new Set([...Object.keys(l), ...Object.keys(s)])) { const v = jcMerge(bb[k], l[k], s[k]); if (v !== undefined && v !== null) o[k] = v; } return o; }
    return l;
  }
  function pzMerge(b, l, s) {
    if (jcEq(l, b)) return s; if (jcEq(s, b) || jcEq(l, s)) return l;
    if (!l || !s || typeof l !== "object" || typeof s !== "object") return l;
    const mx = (x, y) => x === undefined ? y : y === undefined ? x : Math.max(x, y), bb = b && typeof b === "object" ? b : {}, o = {};
    for (const k of new Set([...Object.keys(l), ...Object.keys(s)])) {
      let v;
      if (k === "st") { v = {}; const a = l.st || {}, c = s.st || {}; for (const i of new Set([...Object.keys(a), ...Object.keys(c)])) v[i] = mx(a[i], c[i]); }
      else if (k === "top" || k === "full") v = mx(l[k], s[k]);
      else if (k === "gem") v = Math.max(0, (+s.gem || 0) + (+l.gem || 0) - (+bb.gem || 0));
      else if (k === "it") { v = {}; const a = l.it || {}, c = s.it || {}, d = bb.it || {}; for (const i of new Set([...Object.keys(a), ...Object.keys(c)])) v[i] = Math.max(0, (+c[i] || 0) + (+a[i] || 0) - (+d[i] || 0)); }
      else if(k==="lg"){v={};const a=l.lg||{},c=s.lg||{},d=bb.lg||{};for(const i of new Set([...Object.keys(a),...Object.keys(c)])){const x=a[i]||{},y=c[i]||{},z=d[i]||{},r={};for(const f of new Set([...Object.keys(x),...Object.keys(y)]))r[f]=f==="bs"?mx(x[f],y[f]):f==="a"||f==="fw"?Math.min(...[x[f],y[f]].filter(q=>q>0)):Math.max(0,(+y[f]||0)+(+x[f]||0)-(+z[f]||0));v[i]=r;}}/* 퍼즐 기록: 판 수는 두 기기 것을 더함 */
      else v = jcMerge(bb[k], l[k], s[k]);
      if (v !== undefined && v !== null) o[k] = v;
    }
    return o;
  }

  return { MAXH, REGEN, HS_MAX, hearts, useHeart, addHeart, bossOf, rewardFor, applyClear, logStart, logEnd, pzMerge };
});
