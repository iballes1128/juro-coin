import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { ref, set, update, get, remove, push, serverTimestamp } from 'firebase/database';
const env = await initializeTestEnvironment({ projectId:'demo-juro', database:{ rules: readFileSync(new URL('../database.rules.json', import.meta.url),'utf8'), host:'127.0.0.1', port:9000 }});
const H='a'.repeat(64), H2='b'.repeat(64);
await env.withSecurityRulesDisabled(async c=>{ const d=c.database(); await set(ref(d),{
  admins:{ADM:true},
  owners:{alice:{A1:true}},
  pins:{alice:H},
  players:{alice:{name:'앨리스',cash:100,of:{lv:1,bx:{a:50}}}, legacy:{name:'옛날',cash:5}},
  market:{config:{epoch:1},raid:{hp:10},kicked:{alice:1}},
  ofsteal:{alice:{s1:{by:'bob',amt:5}}}
});});
const db=u=>env.authenticatedContext(u).database(), anon=env.unauthenticatedContext().database();
const r=[]; const t=async(name,p)=>{try{await p;r.push('✅ '+name);}catch(e){r.push('❌ '+name+' :: '+e.message.slice(0,120));}};
// 로그인 안 한 사람
await t('비로그인 읽기 차단', assertFails(get(ref(anon,'players'))));
// 내 데이터
await t('주인이 자기 돈 수정', assertSucceeds(set(ref(db('A1'),'players/alice/cash'),200)));
await t('남이 앨리스 돈 수정 차단', assertFails(set(ref(db('B1'),'players/alice/cash'),9e9)));
await t('pinH 저장 차단', assertFails(set(ref(db('A1'),'players/alice/pinH'),'x')));
await t('pins 읽기 차단', assertFails(get(ref(db('A1'),'pins/alice'))));
// 새 계정
await t('새 계정 만들기', assertSucceeds(update(ref(db('B1')),{'players/bob':{name:'밥',cash:0},'owners/bob/B1':true,'pins/bob':H2})));
await t('남의 기존 계정 주인 등록 차단(비번 없음)', assertFails(set(ref(db('X1'),'owners/alice/X1'),true)));
await t('로그인 시도 기록', assertSucceeds(set(ref(db('X1'),'pinLast/alice'),{u:'X1',t:serverTimestamp(),h:H2})));
await t('틀린 비번으로 계정 가져오기 차단', assertFails(set(ref(db('X1'),'owners/alice/X1'),true)));
await t('3초 안에 다시 시도 차단 (대입 방지)', assertFails(set(ref(db('X1'),'pinLast/alice'),{u:'X1',t:serverTimestamp(),h:H})));
await t('다른 사람 이름으로 시도 기록 차단', assertFails(set(ref(db('X1'),'pinBad/x'),1)));
await t('남의 uid로 시도 기록 차단', assertFails(set(ref(db('X3'),'pinLast/bob2'),{u:'X1',t:serverTimestamp(),h:H})));
await t('예전 방식(pinTry)으로 가져오기 차단', assertFails(update(ref(db('X1')),{'owners/alice/X1':true,'pinTry/alice/X1':H})));
await new Promise(r=>setTimeout(r,3100));
await t('3초 뒤 맞는 비번 시도 기록', assertSucceeds(set(ref(db('A2'),'pinLast/alice'),{u:'A2',t:serverTimestamp(),h:H})));
await t('남의 맞는 시도 기록으로 가져오기 차단', assertFails(set(ref(db('X1'),'owners/alice/X1'),true)));
await t('맞는 비번으로 다른 폰에서 로그인', assertSucceeds(set(ref(db('A2'),'owners/alice/A2'),true)));
await t('두 번째 폰도 저장 가능', assertSucceeds(set(ref(db('A2'),'players/alice/cash'),300)));
await t('비번 없는 옛 계정은 아무나 가져가기 차단 (관리자 임시 비번 필요)', assertFails(set(ref(db('L1'),'owners/legacy/L1'),true)));
await t('옛날 계정 등록 후 다른 사람 등록 차단', assertFails(set(ref(db('X2'),'owners/legacy/X2'),true)));
// 훔치기
await t('훔치기: 남의 사무실 직접 수정 차단(쪽지 방식만 허용)', assertFails(set(ref(db('B1'),'players/alice/of/bx/a'),40)));
await t('남의 사무실 레벨 수정 차단', assertFails(set(ref(db('B1'),'players/alice/of/lv'),9)));
await t('훔치기 알림 보내기', assertSucceeds(push(ref(db('B1'),'ofsteal/alice'),{by:'bob',amt:3})));
await t('남 이름으로 훔치기 알림 차단', assertFails(push(ref(db('X1'),'ofsteal/alice'),{by:'bob',amt:3})));
await t('주인이 훔치기 알림 지우기', assertSucceeds(remove(ref(db('A1'),'ofsteal/alice/s1'))));
// 송금, 채팅
await t('내 이름으로 송금', assertSucceeds(push(ref(db('B1'),'transfers'),{from:'bob',to:'alice',amount:10,net:8})));
await t('남 이름으로 송금 차단', assertFails(push(ref(db('X1'),'transfers'),{from:'alice',to:'bob',amount:10})));
await t('내 이름으로 채팅', assertSucceeds(push(ref(db('B1'),'chat'),{from:'bob',m:'hi',t:Date.now()})));
await t('남 이름으로 채팅 차단', assertFails(push(ref(db('X1'),'chat'),{from:'alice',m:'사칭',t:Date.now()})));
// 관리자
await t('일반인 공지 차단', assertFails(set(ref(db('B1'),'market/notice'),'해킹')));
await t('일반인 강제새로고침 차단', assertFails(set(ref(db('B1'),'market/forceReload'),1)));
await t('일반인 강퇴 차단', assertFails(set(ref(db('B1'),'market/kicked/alice'),1)));
await t('강퇴당한 본인이 표시 지우기', assertSucceeds(remove(ref(db('A1'),'market/kicked/alice'))));
await t('일반인 관리자 되기 차단', assertFails(set(ref(db('B1'),'admins/B1'),true)));
await t('관리자 공지', assertSucceeds(set(ref(db('ADM'),'market/notice'),'점검')));
await t('일반인 숫자 조정 차단', assertFails(set(ref(db('B1'),'market/tune/ENH_LIM~sn'),999)));
await t('관리자 숫자 조정', assertSucceeds(set(ref(db('ADM'),'market/tune/ENH_LIM~sn'),30)));
await t('일반인 숫자 조정 지우기 차단', assertFails(remove(ref(db('B1'),'market/tune'))));
await t('관리자 남에게 돈 지급', assertSucceeds(set(ref(db('ADM'),'players/alice/cash'),1000)));
await t('관리자 메시지', assertSucceeds(set(ref(db('ADM'),'market/adminMsg/alice'),{amt:1})));
// 게임 공용 데이터
await t('레이드 공격(공용 데이터) 허용', assertSucceeds(set(ref(db('B1'),'market/raid/hp'),5)));
await t('일반인 market/config 차단', assertFails(set(ref(db('B1'),'market/config'),{epoch:0})));
await t('물고기 교환(금액 0) 쪽지', assertSucceeds(push(ref(db('B1'),'transfers'),{from:'bob',to:'alice',amount:0,net:0,fish:3})));
await t('남의 접속 세션 덮어쓰기 차단', assertFails(set(ref(db('B1'),'market/sessions/alice'),{sid:'x'})));
await t('내 접속 세션 쓰기', assertSucceeds(set(ref(db('A1'),'market/sessions/alice'),{sid:'y'})));
await t('일반인 이벤트 켜기 차단', assertFails(set(ref(db('B1'),'evt/state/on'),true)));
await t('관리자 이벤트 켜기', assertSucceeds(set(ref(db('ADM'),'evt/state/on'),true)));
await t('이벤트 채팅(내 이름)', assertSucceeds(push(ref(db('B1'),'evt/chat/all'),{f:'bob',x:'hi',t:1})));
await t('이벤트 채팅(남 이름) 차단', assertFails(push(ref(db('X1'),'evt/chat/all'),{f:'alice',x:'사칭',t:1})));
await t('다른 사람이 관리자 목록 읽기 차단', assertFails(get(ref(db('B1'),'admins/ADM'))));
await t('관리자 본인 확인 읽기', assertSucceeds(get(ref(db('ADM'),'admins/ADM'))));
console.log(r.join('\n'));
await env.cleanup(); process.exit(0);
