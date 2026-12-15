/* 주로월드(index.html)가 퍼즐 다리 window.PZH 를 만들면서 깨지지 않는지 본다.
   (예: 뒤 <script>에 있는 함수를 앞 스크립트에서 바로 부르면 ReferenceError로 그 뒤가 다 멈춘다)
   실행: 에뮬레이터 시험 사이트를 띄운 뒤 (env.md)  node tests/puzzle/bridge.e2e.js [URL]
   기본 URL: http://127.0.0.1:8080/index.html */
const { chromium } = require("playwright");
const URL = process.argv[2] || process.env.SITE || "http://127.0.0.1:8080/index.html";

(async () => {
  let pass = 0, fail = 0;
  const ok = (c, n, x) => { if (c) { pass++; console.log("✅ " + n); } else { fail++; console.log("❌ " + n + (x !== undefined ? " -> " + JSON.stringify(x) : "")); } };
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 400, height: 820 } });
    const errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await p.goto(URL, { waitUntil: "load" });
    await p.waitForTimeout(1500);
    const r = await p.evaluate(() => {
      const H = window.PZH;
      let lib = null, libErr = null;
      try { lib = H && H.petLib(); } catch (e) { libErr = e.message; }
      return {
        pzh: typeof H,
        keys: H ? Object.keys(H).sort().join(",") : "",
        petLib: H && typeof H.petLib,
        libDraw: lib && typeof lib.draw,
        libErr,
        rew: H && typeof H.rew(),
        now: H && typeof H.now(),
        myId: H && typeof H.myId(),
        tune: (() => { try { return typeof TUNE_ROOTS; } catch (e) { return "not initialized"; } })(), // PZH 줄 뒤의 코드도 돌았나 (멈췄으면 TDZ 오류)
      };
    });
    ok(r.pzh === "object", "window.PZH exists", r);
    ok(r.keys === "close,grant,me,myId,now,petLib,players,rew,save", "PZH has the agreed shape", r.keys);
    ok(r.petLib === "function", "typeof PZH.petLib === 'function'");
    ok(r.libDraw === "function" && !r.libErr, "PZH.petLib() returns a library with draw()", r);
    ok(r.rew === "object" && r.now === "number", "PZH.rew()/now() work", r);
    ok(r.myId === "string", "PZH.myId() returns my id", r.myId);
    ok(r.tune === "object", "code after the bridge ran (TUNE_ROOTS defined)", r.tune);
    ok(errs.length === 0, "no pageerror while loading index.html", errs);
  } catch (e) { fail++; console.log("❌ exception: " + (e && e.stack || e)); }
  finally { await b.close(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
