/* 펫 퍼즐 지도, 하트/보석 막대, 시작 창, 결과 창, 친구.
   전역 PZMap (브라우저 내장 Map 과 이름이 겹치지 않게 PZMap 으로 둔다).
   계정은 PZH(주로월드 다리)만 쓴다: me/save/grant/now/players/myId/rew/petLib.
   - 20스테이지가 한 지역. 10번째 ⚔️ 중간 보스, 20번째 👑 지역 보스
   - 열린 칸 = 번호 ≤ pz.top + 1
   - 시작: 하트 1개(PZM.useHeart) → 고른 시작 아이템 개수 줄이기 → 저장 → Play.start(def, 아이템, 서버 시각 seed)
   - 성공: PZM.applyClear 한 번 → 저장. 같은 판(G)의 결과를 다시 받아도 다시 주지 않는다 */
(function (root) {
  const $ = id => document.getElementById(id);
  const PER = 20, GAP = 100, CH_H = PER * GAP + 150, DN = 2;
  /* 지역 (위에서부터 1지역). 200스테이지는 1~10지역 */
  const CHAPTERS = [
    { n: "유니콘의 꽃구름 언덕", boss: "uni", sky: ["#ffd6ec", "#ffeef7"], acc: "#ff8ac6", deco: "flower" },
    { n: "나무정령의 속삭이는 숲", boss: "treant", sky: ["#1f5a3a", "#3f8f55"], acc: "#7ee08a", deco: "forest" },
    { n: "해사슴의 황금 들판", boss: "sundeer", sky: ["#ffb64d", "#ffe59a"], acc: "#ffcf3d", deco: "field" },
    { n: "청룡의 구름 바다", boss: "qdragon", sky: ["#58b8f0", "#bfe8ff"], acc: "#3fb6d9", deco: "sky" },
    { n: "크라켄의 깊은 바다", boss: "kraken", sky: ["#0a1a4a", "#1d5a8f"], acc: "#a46bff", deco: "sea" },
    { n: "불사조의 불꽃 화산", boss: "phx", sky: ["#3a0a10", "#b8331c"], acc: "#ff7a3d", deco: "volcano" },
    { n: "달토끼의 달빛 정원", boss: "mrab", sky: ["#141a45", "#3a3f8f"], acc: "#ffe9a0", deco: "moon" },
    { n: "백호의 눈꽃 설원", boss: "wtiger", sky: ["#a9c8e8", "#eef6ff"], acc: "#7fb2ff", deco: "snow" },
    { n: "천둥새의 폭풍 봉우리", boss: "thunderbird", sky: ["#2a2440", "#5a5480"], acc: "#ffe14d", deco: "storm" },
    { n: "하늘고래의 무지개 성", boss: "whale", sky: ["#7b5cff", "#ff9ad5"], acc: "#ffffff", deco: "castle" },
  ];
  /* 보상 이름 */
  const PZ_IT = { hammer: "🔨 망치", plus5: "➕ 이동 +5", heart: "❤️ 하트", bh: "↔️ 줄 폭탄", bb: "💣 큰 폭탄", br: "🌈 무지개 구슬" };
  /* 주로월드 아이템 이름 (index.html 관리자 지급 목록과 같은 이름) */
  const JW_NM = {
    egg1: "🥚 일반 알", egg2: "✨ 고급 알", eggw: "❄️ 눈꽃 알", egg3: "💎 최고급 알", auto: "🤖 자동낚시권",
    hatch1: "⏩ 일반가속권", hatch: "⏩ 고급가속권", hatch3: "⏩ 최고급가속권", esn: "🏆 최고급 강화권", esr: "🧿 최고급 복구권",
    rrs: "🎲 스텟재설정권", rra: "🔮 능력재설정권", pent: "🎟️ 우리 이용권", fdn: "🍖 일반 먹이", fdh: "🍗 고급 먹이", fdm: "🥩 최고급 먹이",
  };
  const BOOSTERS = [["bh", "h", "줄 폭탄"], ["bb", "b", "큰 폭탄"], ["br", "r", "무지개 구슬"]];
  const FR_COL = ["#ff7a9a", "#ffb84d", "#5fcf6a", "#3fb6d9", "#a46bff", "#ff9ad5", "#4cc3ff", "#e8c25a"];

  let H = null, STAGES = [], lib = null;
  let bgScratch = null, bgCache = {}, bgW = 0;    // "지역,폭" -> 배경 캔버스 (지금 폭 bgW 것만 남긴다)
  const done = new WeakSet();   // 이미 처리한 성공 판(G)
  const lastR = new WeakMap();  // G -> 그때 받은 보상
  let waitEl = null;            // 시작 창의 "남은 시간" 칸 (1초마다 바꾼다)

  const P = { ready: false };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pz = () => { const m = H.me(); m.pz = m.pz || {}; m.pz.it = m.pz.it || {}; m.pz.st = m.pz.st || {}; return m.pz; };
  const top = () => Math.max(0, pz().top | 0);
  const total = () => STAGES.length;
  const nch = () => Math.ceil(total() / PER);
  const mss = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  const hearts = () => PZM.hearts(pz(), H.now());
  function save() {
    try { const r = H.save(); if (r && r.catch) r.catch(e => console.error("퍼즐 저장 실패", e)); }
    catch (e) { console.error("퍼즐 저장 실패", e); }
  }
  function popup(html) { $("ovc").innerHTML = html; $("ov").style.display = "flex"; waitEl = null; }
  function closeOv() { $("ov").style.display = "none"; waitEl = null; }

  /* ---------- 지도 그림 (시안 v3/map.js) ---------- */
  function srand(seed) { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
  /* 스테이지 i(0부터)의 자리: 지역 안에서 위로 갈수록 번호가 커진다 */
  function nodeXY(i) { const j = i % PER, x = 50 + Math.sin(i * .9) * 30, y = CH_H - 95 - j * GAP; return [x, y]; }
  function cloud(g, x, y, s, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, s * .5, 0, 7); g.arc(x + s * .45, y - s * .2, s * .55, 0, 7); g.arc(x + s * .95, y, s * .45, 0, 7); g.arc(x + s * .45, y + s * .15, s * .5, 0, 7); g.fill(); }
  function tree(g, x, y, s, c1, c2) { g.fillStyle = "#6b4226"; g.fillRect(x - s * .08, y - s * .4, s * .16, s * .45); g.fillStyle = c1; g.beginPath(); g.arc(x, y - s * .6, s * .38, 0, 7); g.arc(x - s * .25, y - s * .42, s * .28, 0, 7); g.arc(x + s * .25, y - s * .42, s * .28, 0, 7); g.fill(); g.fillStyle = c2; g.beginPath(); g.arc(x - s * .1, y - s * .72, s * .14, 0, 7); g.fill(); }
  function pine(g, x, y, s, col, snow) { g.fillStyle = "#5a3a22"; g.fillRect(x - s * .06, y - s * .2, s * .12, s * .22); for (let i = 0; i < 3; i++) { g.fillStyle = col; g.beginPath(); g.moveTo(x, y - s * (1 - i * .22)); g.lineTo(x - s * (.25 + i * .1), y - s * (.45 - i * .15)); g.lineTo(x + s * (.25 + i * .1), y - s * (.45 - i * .15)); g.fill(); if (snow) { g.fillStyle = "#fff"; g.beginPath(); g.moveTo(x, y - s * (1 - i * .22)); g.lineTo(x - s * .12, y - s * (.82 - i * .22)); g.lineTo(x + s * .12, y - s * (.82 - i * .22)); g.fill(); } } }
  function flower(g, x, y, s, col) { g.strokeStyle = "#5fae5f"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - s); g.stroke(); g.fillStyle = col; for (let i = 0; i < 5; i++) { const a = i * 1.257; g.beginPath(); g.arc(x + Math.cos(a) * s * .28, y - s + Math.sin(a) * s * .28, s * .22, 0, 7); g.fill(); } g.fillStyle = "#ffe14d"; g.beginPath(); g.arc(x, y - s, s * .17, 0, 7); g.fill(); }
  function mush(g, x, y, s) { g.fillStyle = "#fff2dc"; g.fillRect(x - s * .12, y - s * .4, s * .24, s * .4); g.fillStyle = "#e8453c"; g.beginPath(); g.ellipse(x, y - s * .42, s * .4, s * .28, 0, Math.PI, 0); g.fill(); g.fillStyle = "#fff"; [[-.18, -.55], [.12, -.6], [.22, -.47]].forEach(([a, b]) => { g.beginPath(); g.arc(x + a * s, y + b * s, s * .06, 0, 7); g.fill(); }); }
  function glowDot(g, x, y, r, col) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  function hills(g, w, y, amp, col, ph) { g.fillStyle = col; g.beginPath(); g.moveTo(0, CH_H); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / w * Math.PI * 2 + ph) * amp); g.lineTo(w, CH_H); g.fill(); }
  function seaweed(g, x, y, s, col) { g.strokeStyle = col; g.lineWidth = s * .12; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); for (let i = 1; i <= 6; i++) g.lineTo(x + Math.sin(i * 1.3) * s * .15, y - i * s * .18); g.stroke(); }
  function bubble(g, x, y, r) { g.strokeStyle = "rgba(200,240,255,.6)"; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.fillStyle = "rgba(255,255,255,.6)"; g.beginPath(); g.arc(x - r * .35, y - r * .35, r * .25, 0, 7); g.fill(); }
  function star5(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } g.fill(); }
  function decorate(g, w, ch, ci) {
    const R = srand(ci * 77 + 3), h = CH_H, t = ch.deco;
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, ch.sky[0]); sky.addColorStop(1, ch.sky[1]); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    if (t === "flower") {
      g.globalAlpha = .35; ["#ff5d6c", "#ffa53d", "#ffe14d", "#5fdc7a", "#4cc3ff", "#8a7bff"].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 14; g.beginPath(); g.arc(w * .5, h * .62, w * (.78 - i * .05), Math.PI * 1.08, Math.PI * 1.92); g.stroke(); }); g.globalAlpha = 1;
      for (let i = 0; i < 9 * DN; i++) cloud(g, R() * w - 20, R() * h, 30 + R() * 30, "rgba(255,255,255,.85)"); hills(g, w, h * .93, 12, "#c9f5d4", 1);
      for (let i = 0; i < 40 * DN; i++) flower(g, R() * w, h * (.08 + R() * .92), 8 + R() * 10, ["#ff8ac6", "#ffd23d", "#fff", "#b28cff"][i % 4]);
    }
    if (t === "forest") {
      for (let i = 0; i < 22 * DN; i++) glowDot(g, R() * w, R() * h, 4 + R() * 6, "rgba(220,255,140,.9)");
      for (let i = 0; i < 26 * DN; i++) { const x = R() * w, y = h * (.1 + R() * .9); if (Math.abs(x - w / 2) < w * .32 && R() < .8) continue; tree(g, x, y, 40 + R() * 40, ["#2f8a45", "#3aa356", "#257a3b"][i % 3], "#6fd27f"); }
      for (let i = 0; i < 14 * DN; i++) mush(g, R() * w, h * (.1 + R() * .9), 12 + R() * 10);
    }
    if (t === "field") {
      g.save(); g.globalAlpha = .25; for (let i = 0; i < 14 * DN; i++) { g.fillStyle = "#fff7c2"; g.beginPath(); g.moveTo(w * .85, h * .08); const a = i * .45; g.lineTo(w * .85 + Math.cos(a) * h, h * .08 + Math.sin(a) * h); g.lineTo(w * .85 + Math.cos(a + .12) * h, h * .08 + Math.sin(a + .12) * h); g.fill(); } g.restore();
      glowDot(g, w * .85, h * .08, 70, "rgba(255,255,220,1)"); hills(g, w, h * .5, 20, "#f3d36d", 2); hills(g, w, h * .8, 16, "#e6b844", .5);
      for (let i = 0; i < 70 * DN; i++) { const x = R() * w, y = h * (.45 + R() * .55); g.strokeStyle = "#b8862a"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2, y - 16); g.stroke(); g.fillStyle = "#f6d06a"; g.beginPath(); g.ellipse(x + 2, y - 18, 2.5, 5, .2, 0, 7); g.fill(); }
    }
    if (t === "sky") {
      for (let i = 0; i < 16 * DN; i++) cloud(g, R() * w - 30, R() * h, 30 + R() * 50, `rgba(255,255,255,${.6 + R() * .4})`);
      for (let i = 0; i < 4 * DN; i++) { const x = R() < .5 ? w * .08 : w * .75, y = h * (.08 + i * .11); g.fillStyle = "#7a5a3a"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 60, y); g.lineTo(x + 30, y + 40); g.fill(); g.fillStyle = "#6fcf7a"; g.fillRect(x - 2, y - 8, 64, 10); tree(g, x + 20, y - 6, 26, "#3aa356", "#7ee08a"); }
    }
    if (t === "sea") {
      for (let i = 0; i < 8 * DN; i++) { g.fillStyle = "rgba(120,200,255,.06)"; g.beginPath(); g.moveTo(R() * w, 0); g.lineTo(R() * w + 80, 0); g.lineTo(R() * w, h); g.lineTo(R() * w - 60, h); g.fill(); }
      for (let i = 0; i < 40 * DN; i++) bubble(g, R() * w, R() * h, 2 + R() * 7); for (let i = 0; i < 22 * DN; i++) seaweed(g, R() * w, h * (.15 + R() * .85), 40 + R() * 50, ["#2f9e6e", "#3fc48a", "#1f7a5a"][i % 3]);
      g.strokeStyle = "rgba(164,107,255,.5)"; g.lineWidth = 12; g.lineCap = "round"; [[w * .03, h * .4], [w * .97, h * .7]].forEach(([x, y], k) => { g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + (k ? -60 : 60), y - 60, x + (k ? -10 : 10), y - 120, x + (k ? -50 : 50), y - 170); g.stroke(); });
    }
    if (t === "volcano") {
      g.fillStyle = "#2a0c0c"; g.beginPath(); g.moveTo(w * .05, h * .35); g.lineTo(w * .38, h * .12); g.lineTo(w * .52, h * .12); g.lineTo(w * .95, h * .4); g.lineTo(w * .95, h); g.lineTo(w * .05, h); g.fill();
      glowDot(g, w * .45, h * .11, 60, "rgba(255,150,50,.9)"); g.strokeStyle = "#ff7a2d"; g.lineWidth = 8; g.beginPath(); g.moveTo(w * .45, h * .13); g.bezierCurveTo(w * .3, h * .3, w * .7, h * .5, w * .4, h); g.stroke(); g.strokeStyle = "#ffd23d"; g.lineWidth = 3; g.stroke();
      for (let i = 0; i < 50 * DN; i++) glowDot(g, R() * w, R() * h, 2 + R() * 4, "rgba(255,180,80,.9)");
    }
    if (t === "moon") {
      for (let i = 0; i < 80 * DN; i++) { g.fillStyle = `rgba(255,255,255,${.3 + R() * .7})`; g.fillRect(R() * w, R() * h, 1.5, 1.5); } glowDot(g, w * .2, h * .1, 80, "rgba(255,240,190,.5)"); g.fillStyle = "#fff3c4"; g.beginPath(); g.arc(w * .2, h * .1, 34, 0, 7); g.fill(); g.fillStyle = "rgba(220,200,140,.5)"; g.beginPath(); g.arc(w * .16, h * .09, 7, 0, 7); g.arc(w * .24, h * .12, 5, 0, 7); g.fill();
      for (let i = 0; i < 30 * DN; i++) flower(g, R() * w, h * (.2 + R() * .8), 8 + R() * 8, ["#fff3c4", "#c9b8ff", "#fff"][i % 3]); for (let i = 0; i < 14 * DN; i++) glowDot(g, R() * w, R() * h, 5, "rgba(255,240,170,.8)");
    }
    if (t === "snow") {
      hills(g, w, h * .35, 14, "#f5faff", 1); hills(g, w, h * .7, 18, "#e9f3ff", 3); for (let i = 0; i < 24 * DN; i++) { const x = R() * w, y = h * (.1 + R() * .9); if (Math.abs(x - w / 2) < w * .3 && R() < .8) continue; pine(g, x, y, 40 + R() * 30, "#2f6b5a", true); }
      for (let i = 0; i < 70 * DN; i++) { g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(R() * w, R() * h, 1 + R() * 2.5, 0, 7); g.fill(); }
    }
    if (t === "storm") {
      for (let i = 0; i < 10 * DN; i++) cloud(g, R() * w - 30, R() * h, 40 + R() * 40, "rgba(30,26,50,.7)"); g.fillStyle = "#2a2538"; for (let i = 0; i < 5 * DN; i++) { const x = R() * w; g.beginPath(); g.moveTo(x - 80, h); g.lineTo(x, h * (.2 + R() * .5)); g.lineTo(x + 80, h); g.fill(); }
      g.strokeStyle = "#ffe14d"; g.lineWidth = 3; g.shadowColor = "#ffe14d"; g.shadowBlur = 12; for (let i = 0; i < 4 * DN; i++) { let x = R() * w, y = R() * h * .8; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (R() - .5) * 30; y += 22; g.lineTo(x, y); } g.stroke(); } g.shadowBlur = 0;
    }
    if (t === "castle") {
      ["#ff5d6c", "#ffa53d", "#ffe14d", "#5fdc7a", "#4cc3ff", "#8a7bff"].forEach((c, i) => { g.globalAlpha = .4; g.strokeStyle = c; g.lineWidth = 16; g.beginPath(); g.arc(w * .5, h * .35, w * (.9 - i * .06), Math.PI, 0); g.stroke(); }); g.globalAlpha = 1;
      for (let i = 0; i < 12 * DN; i++) cloud(g, R() * w - 30, R() * h, 30 + R() * 40, "rgba(255,255,255,.85)"); for (let i = 0; i < 40 * DN; i++) star5(g, R() * w, R() * h, 3 + R() * 4, "rgba(255,255,255,.9)");
      const cx0 = w * .5, cy0 = h * .16; g.fillStyle = "#fff0fb"; g.fillRect(cx0 - 60, cy0, 120, 70); [[-60, 30], [40, 30], [-15, 52]].forEach(([dx, ww]) => { g.fillRect(cx0 + dx, cy0 - 30, ww > 40 ? 30 : 20, 40); }); g.fillStyle = "#ff9ad5"; [[-60], [40]].forEach(([dx]) => { g.beginPath(); g.moveTo(cx0 + dx - 4, cy0 - 30); g.lineTo(cx0 + dx + 10, cy0 - 58); g.lineTo(cx0 + dx + 24, cy0 - 30); g.fill(); });
    }
  }
  function drawRoad(g, w, ci, n) {
    const pts = []; for (let j = 0; j < n; j++) { const [x, y] = nodeXY(ci * PER + j); pts.push([x / 100 * w, y]); }
    const mid = k => (nodeXY(k - 1)[0] + nodeXY(k)[0]) / 200 * w; const tp = [mid(ci * PER + PER), 0], bot = ci ? [mid(ci * PER), CH_H] : null;
    const Q = (bot ? [bot] : []).concat(pts, n === PER ? [tp] : []);
    g.lineCap = "round"; g.lineJoin = "round";
    const path = () => { g.beginPath(); g.moveTo(Q[0][0], Q[0][1]); for (let i = 1; i < Q.length; i++) { const [a, b] = Q[i - 1], [c, d] = Q[i]; g.quadraticCurveTo(a, (b + d) / 2, c, d); } };
    g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 26; path(); g.stroke(); g.strokeStyle = "rgba(255,248,230,.92)"; g.lineWidth = 20; path(); g.stroke();
    g.strokeStyle = "rgba(200,170,120,.5)"; g.lineWidth = 3; g.setLineDash([2, 12]); path(); g.stroke(); g.setLineDash([]);
  }
  /* 지역 배경은 무거우니 폭마다 한 번만 그린다 */
  function background(ci, w) {
    const key = ci + "," + w;
    if (w !== bgW) { bgCache = {}; bgW = w; } // 폭이 바뀌면 옛 배경은 버린다
    if (bgCache[key]) return bgCache[key];
    /* 큰 캔버스를 지역마다 들고 있으면(200단계 = 10장, 약 130MB) 아이폰이 캔버스 메모리 한도에 걸린다.
       캔버스 한 장에 그려 JPEG 그림으로 바꾸고, 캔버스는 다시 쓴다 */
    const ch = CHAPTERS[ci % CHAPTERS.length], dp = Math.min(2, window.devicePixelRatio || 1);
    const cvs = bgScratch || (bgScratch = document.createElement("canvas"));
    cvs.width = w * dp; cvs.height = CH_H * dp;
    const g = cvs.getContext("2d"); g.setTransform(dp, 0, 0, dp, 0, 0);
    decorate(g, w, ch, ci);
    if (ci < nch() - 1) { const nx = CHAPTERS[(ci + 1) % CHAPTERS.length].sky[1], fg = g.createLinearGradient(0, 0, 0, 110); fg.addColorStop(0, nx); fg.addColorStop(1, nx + "00"); g.fillStyle = fg; g.fillRect(0, 0, w, 110); }
    drawRoad(g, w, ci, Math.min(PER, total() - ci * PER));
    const img = new Image();
    img.className = "bgi"; img.alt = ""; img.decoding = "async";
    img.style.cssText = `width:${w}px;height:${CH_H}px;position:absolute;left:0;top:0;pointer-events:none`;
    try { img.src = cvs.toDataURL("image/jpeg", 0.86); } catch (e) { console.error(e); }
    cvs.width = cvs.height = 1; // 그린 뒤 캔버스 메모리는 돌려준다
    return bgCache[key] = img;
  }
  /* 펫 그림 160x160 (블록 펫 6종은 PZA 것을 그대로) */
  const petSprCache = {};
  function petSpr(k) {
    const i = PZA.PETS.findIndex(p => p[0] === k), S = PZA.spr && PZA.spr();
    if (i >= 0 && S && S[i]) return S[i];
    if (petSprCache[k]) return petSprCache[k];
    const o = document.createElement("canvas"); o.width = o.height = 160; const x = o.getContext("2d");
    try { PZA.noGlow(x); x.translate(80, 128); x.scale(3.9, 3.9); lib.draw(x, k, false, 0, false, 0); }
    catch (e) { x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = "#ff9ad5"; x.beginPath(); x.arc(80, 80, 56, 0, 7); x.fill(); }
    return petSprCache[k] = o;
  }
  function myPetKind() {
    try { const m = H.me(), p = (m.pets || []).find(p => p && p.u === m.petOn); if (p && p.k) return p.k; } catch (e) { }
    return "uni";
  }
  /* 친구: 나와 pz 없는 사람은 뺀다. pz.top+1 이 그 친구의 현재 칸 */
  function friends() {
    let all = {}, mine = null;
    try { all = H.players() || {}; } catch (e) { all = {}; }
    try { mine = H.myId ? H.myId() : null; } catch (e) { mine = null; }
    const out = [];
    for (const id of Object.keys(all)) {
      const p = all[id];
      if (!p || id === mine || !p.pz || typeof p.pz !== "object") continue;
      const nm = String(p.name || "").trim(); if (!nm) continue;
      const k = Math.max(1, Math.min(total(), (p.pz.top | 0) + 1));
      let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      out.push({ id, nm: [...nm].slice(0, 8).join(""), k, col: FR_COL[h % FR_COL.length] });
    }
    return out;
  }

  /* ---------- 지도 ---------- */
  function draw() {
    const In = $("mapIn"), T = top(), cur = Math.min(total(), T + 1), st = pz().st;
    const w = Math.min(440, window.innerWidth || 400);
    In.style.width = w + "px"; In.innerHTML = "";
    const FR = friends();
    let stars = 0;
    for (let ci = nch() - 1; ci >= 0; ci--) {
      const ch = CHAPTERS[ci % CHAPTERS.length], box = document.createElement("div");
      box.className = "reg"; box.dataset.r = ci + 1;
      box.style.cssText = `position:relative;height:${CH_H}px`;
      box.appendChild(background(ci, w));
      let h = `<div class="ban" style="top:${CH_H - 48}px;background:${ch.acc}"><small>${ci + 1}지역</small>${esc(ch.n)}</div>`;
      for (let j = 0; j < PER; j++) {
        const i = ci * PER + j, k = i + 1; if (k > total()) break;
        const [x, y] = nodeXY(i), s = Math.min(3, st[k] | 0), boss = PZM.bossOf(k), open = k <= T + 1;
        stars += s;
        const cls = s ? "done" : k === cur ? "cur" : open ? "open" : "lock";
        const lockI = cls === "lock" ? `<i class="lk2"${boss ? ` style="right:2px;bottom:6px"` : ""}>🔒</i>` : "";
        const inner = boss ? `<canvas class="bsp" data-b="${ch.boss}" width="120" height="120"></canvas>${lockI}<b class="bn">${k}</b>` : `${k}${lockI}`;
        const nst = s ? `<span class="nst">${"⭐".repeat(s)}${"<span class='nst0'>⭐</span>".repeat(3 - s)}</span>` : "";
        h += `<button class="node ${cls}${boss ? " boss" : ""}${boss === 1 ? " mini" : ""}" data-k="${k}" style="left:${x}%;top:${y}px;${boss ? `--bc:${ch.acc}` : ""}">${inner}${nst}</button>`;
        const here = FR.filter(f => f.k === k), left = x > 50;
        const fy = k === cur ? y + 30 : y - 14; // 지금 칸에서는 내 펫 아래로 비킨다
        here.slice(0, 3).forEach((f, q) => {
          h += `<div class="fr" data-k="${k}" style="${left ? `right:${100 - x + 12}%` : `left:${x + 12}%`};top:${fy + q * 30}px;${left ? "flex-direction:row-reverse" : ""}"><i style="background:${f.col}">${esc([...f.nm][0])}</i><span>${esc(f.nm)}</span></div>`;
        });
        if (here.length > 3) h += `<div class="fr" data-k="${k}" style="${left ? `right:${100 - x + 12}%` : `left:${x + 12}%`};top:${fy + 3 * 30}px"><span>+${here.length - 3}</span></div>`;
        if (k === cur) h += `<canvas class="me" id="meIc" width="128" height="128" style="left:${left ? x - 24 : x + 24}%;top:${y}px"></canvas>`;
      }
      box.insertAdjacentHTML("beforeend", h);
      In.appendChild(box);
    }
    In.querySelectorAll(".bsp").forEach(c => { c.getContext("2d").drawImage(petSpr(c.dataset.b), 0, 4, 120, 120); if (c.closest(".lock")) c.style.filter = "grayscale(1) brightness(.6)"; });
    const mc = $("meIc"); if (mc) mc.getContext("2d").drawImage(petSpr(myPetKind()), 0, 0, 128, 128);
    In.querySelectorAll(".node").forEach(b => { b.onclick = () => open(+b.dataset.k); });
    $("mapStars").textContent = `⭐ ${stars}`;
    bars();
  }
  function scrollTo(k) {
    const n = document.querySelector(`.node[data-k="${k}"]`); if (!n) return;
    $("map").scrollTop = n.offsetTop + n.parentElement.offsetTop - window.innerHeight * .55;
  }
  function show(k) {
    $("game").classList.remove("on"); $("map").classList.add("on");
    draw();
    requestAnimationFrame(() => scrollTo(k || Math.min(total(), top() + 1)));
  }

  /* ---------- 하트/보석 막대 ---------- */
  function bars() {
    const h = hearts();
    $("hN").textContent = h.n;
    $("hT").textContent = h.n >= PZM.MAXH ? "가득" : mss(h.nextMs);
    $("gemP").textContent = "💎 " + (pz().gem | 0).toLocaleString();
    if (waitEl && document.body.contains(waitEl)) {
      if (h.n > 0 && waitEl.dataset.k) open(+waitEl.dataset.k); // 하트가 찼으면 시작 창을 다시 그린다
      else waitEl.textContent = "다음 하트까지 " + mss(h.nextMs);
    }
  }
  function heartPopup() {
    const h = hearts(), n = pz().it.heart | 0;
    const body = h.n >= PZM.MAXH ? `<div class="sub">하트가 가득해요 (${h.n}/${PZM.MAXH})</div>`
      : `<div class="sub">지금 ❤️ ${h.n}개 · 다음 하트까지 ${mss(h.nextMs)}</div>`;
    const fill = n > 0 && h.n < PZM.MAXH ? `<button class="btn" id="pzFill">하트 1개 채우기 <small>(하트 아이템 ${n}개)</small></button>` : "";
    popup(`<h2>❤️ 하트</h2>${body}<div class="sub" style="margin-top:6px">5분마다 1개씩 차요 (최대 ${PZM.MAXH}개)</div><div class="btns">${fill}<button class="btn g" id="pzX">닫기</button></div>`);
    $("pzX").onclick = closeOv;
    if (fill) $("pzFill").onclick = () => {
      const p = pz();
      if ((p.it.heart | 0) <= 0 || hearts().n >= PZM.MAXH) return;
      p.it.heart = (p.it.heart | 0) - 1;
      PZM.addHeart(p, H.now());
      save(); bars(); heartPopup();
    };
  }

  /* ---------- 순위: 누가 몇 단계에 있고 별이 몇 개인지 ---------- */
  function starSum(st) { let n = 0; for (const k in (st || {})) n += Math.max(0, Math.min(3, st[k] | 0)); return n; }
  function ranking() {
    let all = {}, mine = null;
    try { all = H.players() || {}; } catch (e) { all = {}; }
    try { mine = H.myId ? H.myId() : null; } catch (e) { mine = null; }
    const row = (id, nm, z, me) => { const t = Math.max(0, z.top | 0); return { id, nm, me, top: t, done: t >= total(), stars: starSum(z.st) }; };
    const out = [];
    for (const id of Object.keys(all)) {
      const p = all[id];
      if (!p || id === mine || !p.pz || typeof p.pz !== "object") continue;
      const nm = String(p.name || "").trim(); if (!nm) continue;
      out.push(row(id, [...nm].slice(0, 10).join(""), p.pz, false));
    }
    let myNm = "나"; try { myNm = String(H.me().name || "").trim() || "나"; } catch (e) { }
    out.push(row(mine || "me", [...myNm].slice(0, 10).join(""), pz(), true));
    out.sort((a, b) => b.top - a.top || b.stars - a.stars || (a.me ? -1 : b.me ? 1 : 0));
    let r = 0; out.forEach((x, i) => { if (i === 0 || x.top !== out[i - 1].top || x.stars !== out[i - 1].stars) r = i + 1; x.rank = r; });
    return out;
  }
  function rankPopup() {
    const all = ranking(), meI = all.findIndex(x => x.me);
    const show = all.slice(0, 50); if (meI >= 50) show.push(all[meI]);
    const md = r => r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : r;
    const rows = show.map(x => `<div class="rk${x.me ? " mine" : ""}"><span class="rn">${md(x.rank)}</span><span class="rm">${esc(x.nm)}${x.me && x.nm !== "나" ? " (나)" : ""}</span><span class="rs">${x.done ? "🏁 다 깸" : (x.top + 1) + "단계"}</span><span class="rt">⭐ ${x.stars}</span></div>`).join("");
    popup(`<h2>🏆 순위</h2><div class="sub">단계가 높은 순, 같으면 별이 많은 순</div><div class="rkl" id="rkl">${rows}</div><div class="btns"><button class="btn g" id="pzX">닫기</button></div>`);
    $("pzX").onclick = closeOv;
    const m = $("rkl").querySelector(".mine"); if (m && m.scrollIntoView) m.scrollIntoView({ block: "nearest" });
  }

  /* ---------- 시작 창 ---------- */
  function boosterIcon(sp) {
    const c = document.createElement("canvas"); c.width = c.height = 72; const g = c.getContext("2d");
    try { if (sp === "r") PZA.drawOrb(g, 36, 36, 72, 0); else PZA.drawItem(g, sp, 36, 36, 72, 0); } catch (e) { }
    return c;
  }
  function open(k) {
    k = k | 0;
    const def = STAGES[k - 1];
    if (!def) return;
    if (k > top() + 1) {
      popup(`<h2>🔒 스테이지 ${k}</h2><div class="sub">${k - 1}스테이지를 먼저 깨야 열려요</div><div class="btns"><button class="btn g" id="pzX">확인</button></div>`);
      $("pzX").onclick = closeOv;
      return;
    }
    const p = pz(), h = hearts(), b = PZM.bossOf(k), s = p.st[k] | 0;
    const owned = BOOSTERS.filter(([key]) => (p.it[key] | 0) > 0);
    const badge = b === 2 ? " 👑" : b === 1 ? " ⚔️" : "";
    const starsH = s ? `<div class="st sm">${"⭐".repeat(s)}${"<span class='nst0'>⭐</span>".repeat(3 - s)}</div>` : "";
    const boH = owned.length ? `<div class="sub">시작 아이템 (누르면 골라요)</div><div class="bos">${owned.map(([key, sp, nm]) => `<button class="bo" data-b="${key}" data-sp="${sp}"><span class="bi"></span><small>${nm}</small><b>${p.it[key] | 0}</b></button>`).join("")}</div>` : "";
    const go = h.n > 0 ? `<button class="btn" id="pzGo">시작 ❤️1</button>` : `<div class="wait" id="pzWait" data-k="${k}">다음 하트까지 ${mss(h.nextMs)}</div>`;
    popup(`<h2>스테이지 ${k}${badge}</h2>${starsH}<div class="sub">이동 <b>${def.m}</b>번 안에 모두 모아요</div><div class="gls"></div>${boH}<div class="sub">❤️ ${h.n}/${PZM.MAXH}</div><div class="btns"><button class="btn g" id="pzX">닫기</button>${go}</div>`);
    const gl = $("ovc").querySelector(".gls");
    def.goals.forEach(g => {
      const d = document.createElement("div"); d.className = "gl";
      d.appendChild(Play.goalIcon(g));
      const sp = document.createElement("span"); sp.textContent = g.k === "score" ? g.n.toLocaleString() + "점" : g.n; d.appendChild(sp);
      gl.appendChild(d);
    });
    $("ovc").querySelectorAll(".bo").forEach(bt => {
      bt.querySelector(".bi").appendChild(boosterIcon(bt.dataset.sp));
      bt.onclick = () => bt.classList.toggle("on");
    });
    $("pzX").onclick = closeOv;
    if (h.n > 0) $("pzGo").onclick = () => start(k);
    else waitEl = $("pzWait");
  }
  function start(k) {
    const def = STAGES[k - 1], p = pz();
    if (!def || k > top() + 1) return;
    const want = [...$("ovc").querySelectorAll(".bo.on")].map(b => b.dataset.b);
    if (!PZM.useHeart(p, H.now())) { open(k); return; } // 하트가 없으면 시작하지 않는다
    const use = want.filter(key => { if ((p.it[key] | 0) <= 0) return false; p.it[key] = (p.it[key] | 0) - 1; return true; });
    const lk = PZM.logStart(p, k, use, H.now()); // 플레이 기록: 시작
    save();
    closeOv();
    $("map").classList.remove("on");
    Play.start(def, use, H.now());
    if (Play.G) Play.G.lk = lk;
    bars();
  }

  /* ---------- 결과 창 ---------- */
  function rewardHtml(r) {
    const L = [];
    if (r && r.gem > 0) L.push(`<li>💎 보석 <b>${r.gem}</b></li>`);
    if (r) for (const key in r.it) if (r.it[key] > 0) L.push(`<li>${PZ_IT[key] || esc(key)} <b>${r.it[key]}</b></li>`);
    if (r) for (const [key, n] of r.jw) L.push(`<li>${JW_NM[key] || "🎁 " + esc(key)} <b>${n}</b> <small>(주로월드)</small></li>`);
    return L.length ? `<div class="rw"><div class="rwT">보상</div><ul>${L.join("")}</ul></div>` : `<div class="rw none">새 보상 없음 <small>(별을 더 따면 보상을 받아요)</small></div>`;
  }
  function winPopup(k, stars, score, r) {
    const next = k < total();
    popup(`<h2>🎉 스테이지 ${k} 성공!</h2><div class="st">${[0, 1, 2].map(i => i < stars ? `<span class="on" style="animation-delay:${i * .15}s">⭐</span>` : `<span class="nst0">⭐</span>`).join("")}</div>` +
      (score ? `<div class="sub">점수 <b>${(+score).toLocaleString()}</b>점</div>` : "") + rewardHtml(r) +
      `<div class="btns"><button class="btn g" id="pzMap">지도</button>${next ? `<button class="btn" id="pzNext">다음 ▶</button>` : ""}</div>`);
    $("pzMap").onclick = () => { closeOv(); show(k); };
    if (next) $("pzNext").onclick = () => { show(k + 1); open(k + 1); };
  }
  /* 플레이 기록: 한 판이 끝날 때 (성공 w, 실패 f, 중간에 나감 q) */
  function endInfo(G, stars) {
    const gs = G.def.goals || []; let pr = 0, cnt = 0;
    gs.forEach((g, i) => { try { const n0 = (G.g0 && G.g0[i]) || 0, left = PZ.goalLeft(G, g); pr += n0 > 0 ? Math.max(0, Math.min(1, 1 - left / n0)) : left > 0 ? 0 : 1; cnt++; } catch (e) { } }); // 판 정보가 모자라면 %는 건너뜀
    return { st: stars | 0, sc: G.score | 0, mv: G.nSw | 0, h: (G.nIt && G.nIt.hammer) | 0, p: (G.nIt && G.nIt.plus5) | 0, pr: cnt ? pr / cnt * 100 : null, ms: Math.max(0, Date.now() - (G.t0 || Date.now())) };
  }
  function logEnd(G, res, stars) {
    try { if (!G || !G.def || G.logged) return; G.logged = 1; PZM.logEnd(pz(), G.def.id | 0, G.lk, res, endInfo(G, stars)); } catch (e) { console.error("퍼즐 기록 실패", e); }
  }
  function onEnd(result, stars, G) {
    const k = G && G.def && G.def.id | 0;
    if (!k) return;
    if (result === "win") {
      stars = Math.max(1, Math.min(3, stars | 0));
      let r;
      if (done.has(G)) r = lastR.get(G); // 같은 판을 다시 받음: 보상도 저장도 다시 하지 않는다
      else {
        done.add(G);
        r = PZM.applyClear(H.me(), k, stars, H.rew(), H.grant);
        lastR.set(G, r);
        logEnd(G, "w", stars);
        save();
      }
      $("game").classList.remove("on"); $("map").classList.add("on");
      draw(); scrollTo(k);
      winPopup(k, stars, G.score, r);
    } else {
      logEnd(G, "f", 0); save();
      show(k); // 하트는 시작할 때 이미 썼다
      popup(`<h2>😢 아쉬워요</h2><div class="sub">스테이지 ${k}, 이동을 다 썼어요</div><div class="btns"><button class="btn g" id="pzMap">지도</button><button class="btn" id="pzRetry">다시 도전</button></div>`);
      $("pzMap").onclick = closeOv;
      $("pzRetry").onclick = () => open(k);
    }
  }

  P.init = function (h, stages) {
    H = h; STAGES = stages;
    try { lib = H.petLib(); } catch (e) { lib = null; }
    $("hBar").onclick = heartPopup;
    if ($("rankB")) $("rankB").onclick = rankPopup;
    Play.onEnd = onEnd;
    Play.onQuit = G => { logEnd(G, "q", 0); save(); };
    Play.onBack = () => show(Play.G && Play.G.def.id);
    setInterval(() => { try { bars(); } catch (e) { console.error(e); } }, 1000);
    let rt = 0;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if ($("map").classList.contains("on")) { const s = $("map").scrollTop; draw(); $("map").scrollTop = s; } }, 200); });
    show();
    P.ready = true;
  };
  P.bgKeys = () => Object.keys(bgCache);
  P.draw = draw; P.open = open; P.show = show; P.onEnd = onEnd; P.scrollTo = scrollTo; P.bars = bars; P.ranking = ranking; P.rankPopup = rankPopup;
  P.CHAPTERS = CHAPTERS;
  root.PZMap = P;
})(typeof self !== "undefined" ? self : this);
