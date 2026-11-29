/* 주로월드3: 홈 화면 앱이 옛 화면을 붙잡지 않게, event.html과 버전 파일은 항상 서버에서 새로 받아요 */
self.addEventListener("install",e=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("fetch",e=>{
  const r=e.request;if(r.method!=="GET")return;
  const u=new URL(r.url);if(u.origin!==location.origin)return;
  if(/\/event(\.html|-ver\.txt)$/.test(u.pathname)){
    e.respondWith(fetch(u.href,{cache:"no-store"}).catch(()=>fetch(r)));
  }
});
