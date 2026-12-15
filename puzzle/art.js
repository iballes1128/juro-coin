/* 펫 퍼즐 그림 (시안 v3/art.js + engine.js 의 drawIce/drawBox/noGlow 를 옮김). 전역 PZA */
(function (root) {
  const PETS = [["phx", "불사조", "#ff7a3d"], ["qdragon", "청룡", "#3fb6d9"], ["treant", "나무정령", "#5fcf6a"],
    ["kraken", "크라켄", "#a46bff"], ["sundeer", "해사슴", "#ffd23d"], ["uni", "유니콘", "#ff9ad5"]];
  const RB = ["#ff5d6c", "#ffa53d", "#ffe14d", "#5fdc7a", "#4cc3ff", "#8a7bff", "#e07bff"];
  /* 통로 짝마다 다른 색 */
  const PORTAL = ["#4cc3ff", "#ff6fd0", "#6dff8a", "#ffb03d", "#b48cff", "#fff06a"];
  let SPR = [];

  function star4(g, x, y, r) { g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? r * .28 : r; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } g.closePath(); g.fill(); }

  /* 무지개 구슬 */
  function drawOrb(g, px, py, sz, now, boost = 0) {
    const R = sz * (.36 + .02 * Math.sin(now / 180)) * (1 + boost);
    g.save();
    let gl = g.createRadialGradient(px, py, R * .2, px, py, R * 1.7); gl.addColorStop(0, "rgba(255,255,255,.55)"); gl.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gl; g.beginPath(); g.arc(px, py, R * 1.7, 0, 7); g.fill();
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 14; i++) { const a = now / 900 + i * Math.PI * 2 / 14, l = R * (1.25 + .18 * Math.sin(now / 150 + i * 1.7)); g.fillStyle = RB[i % 7] + "88"; g.beginPath(); g.moveTo(px + Math.cos(a - .09) * R * .6, py + Math.sin(a - .09) * R * .6); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); g.lineTo(px + Math.cos(a + .09) * R * .6, py + Math.sin(a + .09) * R * .6); g.fill(); }
    g.globalCompositeOperation = "source-over";
    const cg = g.createConicGradient(now / 500, px, py); RB.concat(RB[0]).forEach((col, i) => cg.addColorStop(i / 7, col)); g.fillStyle = cg; g.beginPath(); g.arc(px, py, R, 0, 7); g.fill();
    const ig = g.createRadialGradient(px - R * .25, py - R * .3, R * .05, px, py, R * .78); ig.addColorStop(0, "#ffffff"); ig.addColorStop(.55, "rgba(255,245,255,.92)"); ig.addColorStop(1, "rgba(255,220,250,.15)"); g.fillStyle = ig; g.beginPath(); g.arc(px, py, R * .78, 0, 7); g.fill();
    g.lineWidth = R * .09; g.lineCap = "round"; for (let i = 0; i < 3; i++) { g.strokeStyle = RB[(i * 2 + Math.floor(now / 400)) % 7]; g.beginPath(); g.arc(px, py, R * (.22 + i * .14), now / 300 + i * 2, now / 300 + i * 2 + 1.6); g.stroke(); }
    g.fillStyle = "#fff"; g.beginPath(); g.ellipse(px - R * .32, py - R * .38, R * .16, R * .09, -.6, 0, 7); g.fill();
    for (let i = 0; i < 3; i++) { const a = -now / 700 + i * 2.09, tw = .6 + .4 * Math.sin(now / 120 + i * 3); g.fillStyle = `rgba(255,255,255,${tw})`; star4(g, px + Math.cos(a) * R * 1.15, py + Math.sin(a) * R * 1.15, R * .28 * tw); }
    g.restore();
  }

  /* 아이템 그림 (펫 없이) */
  function drawItem(g, sp, px, py, sz, now) {
    const P = .5 + .5 * Math.sin(now / 160); g.save(); g.translate(px, py);
    if (sp === "h" || sp === "v") {
      if (sp === "v") g.rotate(Math.PI / 2);
      const lg = g.createLinearGradient(0, -sz * .2, 0, sz * .2); lg.addColorStop(0, "rgba(255,120,200,0)"); lg.addColorStop(.5, `rgba(255,240,250,${.35 + .25 * P})`); lg.addColorStop(1, "rgba(255,120,200,0)"); g.fillStyle = lg; g.fillRect(-sz * .5, -sz * .2, sz, sz * .4);
      const bg = g.createLinearGradient(0, -sz * .12, 0, sz * .12); bg.addColorStop(0, "#fff2fb"); bg.addColorStop(.45, "#ff7ac0"); bg.addColorStop(1, "#b6248a");
      g.shadowColor = "#ff7ac0"; g.shadowBlur = 12; g.fillStyle = bg; g.beginPath(); g.roundRect(-sz * .24, -sz * .12, sz * .48, sz * .24, sz * .12); g.fill(); g.shadowBlur = 0;
      g.fillStyle = "rgba(255,255,255,.75)"; g.beginPath(); g.roundRect(-sz * .17, -sz * .085, sz * .3, sz * .05, sz * .03); g.fill();
      g.fillStyle = "#fff"; star4(g, 0, 0, sz * .09 * (.8 + .4 * P));
      const o = sz * (.27 + .05 * P); g.fillStyle = "#ffe14d"; g.shadowColor = "#ffb300"; g.shadowBlur = 8;
      [-1, 1].forEach(s => { g.beginPath(); g.moveTo(s * (o + sz * .17), 0); g.lineTo(s * o, -sz * .14); g.lineTo(s * (o + sz * .04), 0); g.lineTo(s * o, sz * .14); g.closePath(); g.fill(); });
    } else if (sp === "b") {
      g.strokeStyle = `rgba(255,170,60,${.5 + .4 * P})`; g.lineWidth = sz * .035; g.setLineDash([sz * .08, sz * .06]); g.save(); g.rotate(now / 800); g.beginPath(); g.arc(0, sz * .03, sz * .42, 0, 7); g.stroke(); g.restore(); g.setLineDash([]);
      const R = sz * .27, bg = g.createRadialGradient(-R * .35, -R * .3 + sz * .05, R * .1, 0, sz * .05, R); bg.addColorStop(0, "#8f86ff"); bg.addColorStop(.6, "#3b2f9e"); bg.addColorStop(1, "#1a1450");
      g.shadowColor = "#7a6bff"; g.shadowBlur = 14; g.fillStyle = bg; g.beginPath(); g.arc(0, sz * .05, R, 0, 7); g.fill(); g.shadowBlur = 0;
      g.fillStyle = "#4b3fb8"; g.beginPath(); g.roundRect(-R * .32, -R * 1.12 + sz * .05, R * .64, R * .32, 3); g.fill();
      g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.ellipse(-R * .4, -R * .35 + sz * .05, R * .22, R * .13, -.7, 0, 7); g.fill();
      g.fillStyle = "#ffd84d"; star4(g, 0, sz * .07, R * .42);
      g.strokeStyle = "#e0b070"; g.lineWidth = sz * .035; g.lineCap = "round"; g.beginPath(); g.moveTo(0, -R * 1.1 + sz * .05); g.quadraticCurveTo(sz * .08, -sz * .36, sz * .17, -sz * .33); g.stroke();
      const fl = .6 + .4 * Math.sin(now / 45); g.fillStyle = "#fff3a0"; g.shadowColor = "#ff8a00"; g.shadowBlur = 10; star4(g, sz * .19, -sz * .34, sz * .11 * fl); g.fillStyle = "#ff9a2e"; star4(g, sz * .19, -sz * .34, sz * .05 * fl);
    } else if (sp === "w") {
      const f = Math.sin(now / 100) * .4;
      [-1, 1].forEach(s => {
        g.save(); g.scale(s, 1); g.translate(sz * .12, -sz * .02); g.rotate(-.25 + f); g.fillStyle = "#ffffff"; g.strokeStyle = "#b9cdfc"; g.lineWidth = 1.5;
        for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(sz * (.13 + i * .045), -sz * (.07 - i * .06), sz * .15, sz * .065, -.45 + i * .35, 0, 7); g.fill(); g.stroke(); }
        g.restore();
      });
      const R = sz * .22; g.shadowColor = "#ffcf3d"; g.shadowBlur = 14; const sg = g.createRadialGradient(-R * .3, -R * .3, R * .1, 0, 0, R * 1.1); sg.addColorStop(0, "#fffbe0"); sg.addColorStop(.5, "#ffd23d"); sg.addColorStop(1, "#f08a00"); g.fillStyle = sg;
      g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? R * .48 : R * 1.05; g.lineTo(Math.cos(a) * d, Math.sin(a) * d + sz * .02); } g.closePath(); g.fill(); g.shadowBlur = 0;
      g.fillStyle = "#7a4300"; [-1, 1].forEach(s => { g.beginPath(); g.arc(s * R * .25, 0, R * .09, 0, 7); g.fill(); }); g.strokeStyle = "#7a4300"; g.lineWidth = 1.5; g.beginPath(); g.arc(0, sz * .03, R * .15, .3, 2.8); g.stroke();
    }
    g.restore();
  }

  /* 🍓 열매 (그림으로 그림: 기기마다 이모지 글꼴이 달라서) */
  function drawFruit(g, px, py, sz, now) {
    const R = sz * .3, b = Math.sin((now || 0) / 300) * sz * .015;
    g.save(); g.translate(px, py + b);
    const bg = g.createRadialGradient(-R * .35, -R * .1, R * .1, 0, R * .1, R * 1.2);
    bg.addColorStop(0, "#ff9aa6"); bg.addColorStop(.45, "#f0283f"); bg.addColorStop(1, "#a4001c");
    g.fillStyle = bg; g.strokeStyle = "#7a0016"; g.lineWidth = Math.max(1, sz * .025);
    g.beginPath(); g.moveTo(0, R * 1.15);
    g.bezierCurveTo(-R * 1.1, R * .45, -R * 1.15, -R * .55, -R * .3, -R * .62);
    g.quadraticCurveTo(0, -R * .7, R * .3, -R * .62);
    g.bezierCurveTo(R * 1.15, -R * .55, R * 1.1, R * .45, 0, R * 1.15);
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#ffe98a";
    [[-.45, -.2], [0, -.25], [.45, -.2], [-.25, .2], [.25, .2], [0, .6], [-.6, .25], [.6, .25]].forEach(([a, c]) => { g.beginPath(); g.ellipse(a * R, c * R, R * .06, R * .1, 0, 0, 7); g.fill(); });
    g.fillStyle = "#3fbf4f"; g.strokeStyle = "#1f7a2a"; g.lineWidth = 1;
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * .55; g.save(); g.translate(0, -R * .62); g.rotate(a + Math.PI / 2); g.beginPath(); g.ellipse(0, -R * .28, R * .13, R * .3, 0, 0, 7); g.fill(); g.stroke(); g.restore(); }
    g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.ellipse(-R * .45, -R * .2, R * .12, R * .22, .5, 0, 7); g.fill();
    g.restore();
  }

  /* ⛓️ 쇠사슬: 펫 위 회색 고리 2개 */
  function drawChain(g, px, py, sz) {
    g.save(); g.translate(px, py);
    const ring = (x, y, rot) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      g.lineWidth = sz * .085; g.strokeStyle = "#4b4f5c"; g.beginPath(); g.ellipse(0, 0, sz * .24, sz * .14, 0, 0, 7); g.stroke();
      g.lineWidth = sz * .05; g.strokeStyle = "#c9ced9"; g.beginPath(); g.ellipse(0, 0, sz * .24, sz * .14, 0, 0, 7); g.stroke();
      g.lineWidth = sz * .02; g.strokeStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.ellipse(0, 0, sz * .24, sz * .14, 0, Math.PI * 1.1, Math.PI * 1.6); g.stroke();
      g.restore();
    };
    ring(-sz * .15, -sz * .03, -.6);
    ring(sz * .15, sz * .07, -.6);
    g.restore();
  }

  /* 통로 소용돌이. kind "in" = 입구(칸 아래 가장자리), "out" = 출구(칸 위 가장자리) */
  function drawPortal(g, px, py, sz, col, kind, now) {
    const y = py + (kind === "in" ? sz * .42 : -sz * .42);
    g.save(); g.translate(px, y); g.scale(1, .38);
    const R = sz * .36;
    const gl = g.createRadialGradient(0, 0, R * .1, 0, 0, R * 1.2); gl.addColorStop(0, "#ffffff"); gl.addColorStop(.35, col); gl.addColorStop(1, col + "00");
    g.fillStyle = gl; g.beginPath(); g.arc(0, 0, R * 1.2, 0, 7); g.fill();
    g.lineCap = "round";
    const dir = kind === "in" ? 1 : -1;
    for (let i = 0; i < 3; i++) {
      const a0 = dir * now / 260 + i * Math.PI * 2 / 3;
      g.strokeStyle = i === 1 ? "#ffffff" : col; g.lineWidth = sz * .05;
      g.beginPath(); for (let k = 0; k <= 14; k++) { const t = k / 14, a = a0 + t * 3.2 * dir, rr = R * (.15 + t * .85); k ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.stroke();
    }
    g.restore();
    /* 화살표: 입구는 아래로, 출구도 아래로(나와서 떨어짐) */
    g.save(); g.fillStyle = col; g.globalAlpha = .55 + .35 * Math.sin(now / 200);
    const ay = kind === "in" ? py + sz * .3 : py - sz * .5;
    g.beginPath(); g.moveTo(px - sz * .08, ay); g.lineTo(px + sz * .08, ay); g.lineTo(px, ay + sz * .08); g.closePath(); g.fill();
    g.restore();
  }

  function drawIce(g, px, py, sz, lv) {
    g.save(); const R = sz * .46; const lg = g.createLinearGradient(px - R, py - R, px + R, py + R); lg.addColorStop(0, lv > 1 ? "rgba(190,235,255,.85)" : "rgba(190,235,255,.55)"); lg.addColorStop(1, lv > 1 ? "rgba(110,190,240,.85)" : "rgba(120,200,245,.45)");
    g.fillStyle = lg; g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2; g.beginPath(); g.roundRect(px - R, py - R, R * 2, R * 2, R * .3); g.fill(); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px - R * .6, py - R * .2); g.lineTo(px - R * .1, py - R * .7); g.moveTo(px - R * .7, py + R * .3); g.lineTo(px + R * .2, py - R * .6); if (lv > 1) { g.moveTo(px + R * .1, py + R * .7); g.lineTo(px + R * .7, py + R * .1); } g.stroke(); g.restore();
  }
  /* 얼음 속 펫 위에 덮는 얼음 (펫이 갇힌 것이 보이게). lv 2는 더 두껍고 테두리가 두 겹 */
  function drawFrozen(g, px, py, sz, lv, now) {
    const R = sz * .47, a = lv > 1 ? .62 : .46;
    g.save();
    const lg = g.createLinearGradient(px - R, py - R, px + R, py + R);
    lg.addColorStop(0, `rgba(225,247,255,${a})`); lg.addColorStop(.5, `rgba(160,220,250,${a * .75})`); lg.addColorStop(1, `rgba(110,185,240,${a})`);
    g.fillStyle = lg; g.beginPath(); g.roundRect(px - R, py - R, R * 2, R * 2, R * .28); g.fill();
    g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = Math.max(2, sz * .06); g.stroke();
    if (lv > 1) { g.strokeStyle = "rgba(120,200,255,.9)"; g.lineWidth = Math.max(1.5, sz * .035); g.beginPath(); g.roundRect(px - R * .8, py - R * .8, R * 1.6, R * 1.6, R * .22); g.stroke(); }
    // 반짝이는 빗금
    const sh = ((now || 0) / 1600) % 1;
    g.save(); g.beginPath(); g.roundRect(px - R, py - R, R * 2, R * 2, R * .28); g.clip();
    g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = sz * .07;
    const x0 = px - R * 2 + sh * R * 4; g.beginPath(); g.moveTo(x0, py + R); g.lineTo(x0 + R, py - R); g.stroke();
    g.lineWidth = sz * .025; g.beginPath(); g.moveTo(px - R * .7, py - R * .1); g.lineTo(px - R * .15, py - R * .7); g.moveTo(px - R * .75, py + R * .35); g.lineTo(px + R * .1, py - R * .55); g.stroke();
    g.restore();
    // 모서리 눈꽃
    const fx = px + R * .62, fy = py - R * .62, fr = sz * .13;
    g.strokeStyle = "#ffffff"; g.lineWidth = Math.max(1.2, sz * .03); g.lineCap = "round";
    g.fillStyle = "rgba(60,140,210,.85)"; g.beginPath(); g.arc(fx, fy, fr * 1.25, 0, 7); g.fill();
    g.beginPath();
    for (let i = 0; i < 3; i++) { const an = i * Math.PI / 3; g.moveTo(fx - Math.cos(an) * fr, fy - Math.sin(an) * fr); g.lineTo(fx + Math.cos(an) * fr, fy + Math.sin(an) * fr); }
    g.stroke();
    g.restore();
  }
  function drawBox(g, px, py, sz, lv) {
    g.save(); const R = sz * .45; g.fillStyle = lv > 1 ? "#8a5a2b" : "#c98a4b"; g.strokeStyle = "#5a3613"; g.lineWidth = 2.5; g.beginPath(); g.roundRect(px - R, py - R, R * 2, R * 2, R * .18); g.fill(); g.stroke();
    g.strokeStyle = lv > 1 ? "#5a3613" : "#8a5a2b"; g.lineWidth = R * .14; g.beginPath(); g.moveTo(px - R * .8, py - R * .8); g.lineTo(px + R * .8, py + R * .8); g.moveTo(px + R * .8, py - R * .8); g.lineTo(px - R * .8, py + R * .8); g.stroke();
    g.strokeStyle = "#5a3613"; g.lineWidth = 2; g.strokeRect(px - R * .82, py - R * .82, R * 1.64, R * 1.64);
    if (lv > 1) { g.fillStyle = "#cfd3dc"; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { g.beginPath(); g.arc(px + a * R * .72, py + b * R * .72, R * .11, 0, 7); g.fill(); }); }
    g.restore();
  }

  /* 펫 그림의 빛무리 빼기: 반지름 18 이상인 방사형 그라디언트로 칠하는 것은 건너뛴다 (시안 noGlow) */
  function noGlow(x) {
    const big = new WeakSet(), oc = x.createRadialGradient.bind(x), of = x.fill.bind(x);
    x.createRadialGradient = (...a) => { const g = oc(...a); if (a[5] >= 18) big.add(g); return g; };
    x.fill = (...a) => { if (big.has(x.fillStyle)) return; return of(...a); };
  }
  /* lib = PET_LIB_MAKE() 결과. 펫 6종 그림을 160x160 캔버스로 미리 그린다 */
  function makeSprites(lib) {
    SPR = PETS.map(([k, , col]) => {
      const o = document.createElement("canvas"); o.width = o.height = 160;
      const x = o.getContext("2d");
      try { noGlow(x); x.translate(80, 128); x.scale(3.9, 3.9); lib.draw(x, k, false, 0, false, 0); }
      catch (e) { x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = col; x.beginPath(); x.arc(80, 80, 56, 0, 7); x.fill(); }
      return o;
    });
    return SPR;
  }

  /* T = {t, sp, c, hl, chain} */
  function drawTile(g, T, px, py, sz, now) {
    if (T.hl) { const p = .6 + .4 * Math.sin(now / 70); g.save(); const gl = g.createRadialGradient(px, py, 0, px, py, sz * .62); gl.addColorStop(0, `rgba(255,250,210,${.95 * p})`); gl.addColorStop(1, "rgba(255,250,210,0)"); g.fillStyle = gl; g.beginPath(); g.arc(px, py, sz * .62, 0, 7); g.fill(); g.restore(); }
    if (T.t === 6) { drawOrb(g, px, py, sz, now); return; }
    if (T.t === 7) { const b = Math.sin(now / 260 + (T.c || 0)) * sz * .03; drawItem(g, T.sp, px, py + b, sz, now); return; }
    if (T.t === 8) { drawFruit(g, px, py, sz, now); return; }
    const bob = T.hl ? Math.sin(now / 60 + (T.c || 0)) * sz * .04 : 0;
    const S = SPR[T.t];
    if (S) g.drawImage(S, px - sz / 2, py - sz / 2 + bob, sz, sz);
    if (T.hl && S) { g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = .45 + .25 * Math.sin(now / 70); g.drawImage(S, px - sz / 2, py - sz / 2 + bob, sz, sz); g.restore(); }
    if (T.chain) drawChain(g, px, py, sz);
  }

  root.PZA = { PETS, RB, PORTAL, star4, drawOrb, drawItem, drawFruit, drawChain, drawPortal, drawIce, drawFrozen, drawBox, noGlow, makeSprites, drawTile, spr: () => SPR };
})(typeof self !== "undefined" ? self : this);
