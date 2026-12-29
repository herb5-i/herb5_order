// 휴대폰 전용 화면(767px 이하) 차례로 다 열어 보기 — audit_all.js가 불러요 · 화면을 새로 만들면 go(...) 한 줄을 더해요
module.exports = async (p, check, SEED) => { const R = {}; await p.addScriptTag({ content: SEED }); await p.evaluate(() => { document.body.classList.add('fbmode', 'is-admin'); mbSeed(); h5Mb.render(true); }); await p.waitForTimeout(900);
const ck=async n=>{await check('휴대폰 '+n);const o=await p.evaluate(()=>[document.body.classList.contains('mbx-on')?'':'휴대폰 화면이 아니에요',/그리지 못했/.test((document.querySelector('#mb-pg')||{}).textContent||'')?'그리기 실패':''].filter(Boolean));if(o.length)R[n]=(R[n]||[]).concat(o)};
const T=await p.evaluate(()=>['home'].concat(h5Mb.tree().flatMap(x=>x.s.length?x.s.map(s=>s.id):[x.t])));for(const t of new Set(T)){await p.evaluate(t=>h5Mb.go(t),t);
  await ck(t);const K=await p.evaluate(()=>[...document.querySelectorAll('[data-mbone]')].filter(x=>x.offsetHeight).map(x=>x.dataset.mbone));for(const k of K){await p.evaluate(k=>{const b=[...document.querySelectorAll('[data-mbone]')].find(x=>x.offsetHeight&&x.dataset.mbone===k);b&&b.click()},k);
  await ck(t+'>'+k);if(!await p.evaluate(()=>!!h5Mb.st().mbO1))(R[t+'>'+k]=R[t+'>'+k]||[]).push('안 열림');
  await p.evaluate(()=>document.querySelector('[data-mbback]')?.click());
  await p.waitForTimeout(60)}}
const go=async(n,id,sel)=>{await p.evaluate(()=>h5Mb.close());
  await p.evaluate(t=>h5Mb.go(t),id);
  await p.waitForTimeout(200);for(const q of [].concat(sel)){const ok=await p.evaluate(q=>{const b=document.querySelector(q);if(!b)return false;b.click();return true},q);if(!ok)(R[n]=R[n]||[]).push('없음 '+q);
  await p.waitForTimeout(300)}await ck(n)};
for(const k of ['N00','N10','N22','N20','N21','N30','ALL','CL'])await go('주문 '+k,'home',`[data-mbost=${k}]`);
await go('품목별','home',['[data-mbost=N20]','[data-mbinc=i]']);
  await go('사이트','home','[data-mbtd=a]');
  await go('메모','home','[data-mbtd=m]');
  await go('달력 할일','home','[data-mbcal=td]');
  await go('달력 정리','run:order','[data-mbcal=run]');
  await go('달력 집계','sum','[data-mbcal=sum]');
  await go('달력 이슈','issue','[data-mbcal=iss]');
  for(const [n,q] of [['취소','[data-iccat=claim]'],['택배','[data-iccat=parcel]'],['품목','[data-iccat=item]']]){await p.evaluate(()=>{h5Mb.close();h5Mb.go('issue')});await p.waitForTimeout(200);await p.evaluate(q=>document.querySelector('#mb-il '+q).click(),q);await p.waitForTimeout(400);if(!await p.evaluate(()=>document.querySelector('#issModal').classList.contains('iss-m')))(R['이슈 창 '+n]=[]).push('안 열림');await check('휴대폰 이슈 창 '+n,'#issModal');await p.evaluate(()=>{const b=document.querySelector('#issModal [data-ipm]')||document.querySelector('#issModal [data-rwt]');b&&b.click()});await p.waitForTimeout(150);await check('휴대폰 이슈 창 '+n+' 고름','#issModal');await p.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));await p.waitForTimeout(80);}
  await go('오프라인','sum','[data-mbshop]');
  await go('오프라인 기록','sum','[data-mbsx=sales]');
  await go('기간','home',['[data-mbost=ALL]','[data-mbsx=dates]']);
  await go('고객 더','crm:grade','[data-mbsx=crmact]');
  await go('등급 고름','crm:grade','[data-cgg=v]');
  await go('쉬는 손님','crm:grade','[data-cgg=z]');
  await go('고객 품목 고름','crm:grade','[data-mbcit]:nth-child(2)');
  await go('등급 기준','crm:grade',['[data-mbsx=crmact]','[data-mbact=crmedit]']);
  await p.evaluate(()=>{const x=document.querySelector('[data-cgeditx]');if(x)x.click()});
  await go('숫자판','stock:cur','#mb-sl [data-mbk]');
  await go('품목 편집','stock:cur','[data-mbact=table]');await p.evaluate(()=>{document.querySelector('#sn-ub').click();document.querySelector('[data-edwhy]').click()});await check('휴대폰/품목 편집 · 단위 · 연결');
  await p.evaluate(()=>{stkSetEdit(false);document.querySelector('[data-mbback]')?.click()});
  await go('불러오기','run:order','[data-mbup]');
  await go('올린 파일','sum','[data-mbact=sumfile]');
  await go('할일 고치기','home',['[data-mbtd=f]','[data-mbact=tdedit]']);
  await go('홈 꾸미기','home','[data-mbact=hmedit]');
  await go('자동 품절','stock:sale','[data-mbact=auto]');
  await p.evaluate(()=>document.querySelector('[data-mbback]')?.click());
  await go('챙길 손님','crm:todo',[]);await go('챙길 손님 여러 명','crm:todo','[data-cgt^="add:"]');
  for(const i of [2,3])await go('챙길 손님 '+i,'crm:todo',`[data-cgt="step:${i}"]`);await go('챙길 손님 전화','crm:todo','[data-cgt="way:call"]');await p.evaluate(()=>{document.querySelectorAll('.n-task [data-cgt^="call:"]').forEach((x,i)=>{const b=document.querySelector('.n-task [data-cgt^="call:"]');if(b)b.click()});});
  await go('챙길 손님 결과','crm:todo','[data-cgt="step:4"]');await p.evaluate(()=>{cgt.pk.clear();cgt.dr.clear();cgt.step=1;cgt.way='sms'});
  await go('거래처 자세히','crm:biz','[data-bzsel]');
  await p.evaluate(()=>document.querySelector('[data-mbback]')?.click());
  await go('거래처 넣기','crm:biz','[data-mbclk*=bz-add]');
  await p.evaluate(()=>document.querySelector('[data-mbback]')?.click());
  await p.addScriptTag({path:require('path').join(__dirname,'test/inv_seed.js')});await go('재고 알람 단추','stock:cur','.lal-ph');await p.evaluate(()=>lalSeed('set'));await check('휴대폰/재고 알람 정하기','#lalp');await p.evaluate(()=>lalSeed('ring'));await check('휴대폰/재고 알람 울림','#lala');await p.evaluate(()=>lalSeed(''));
  await go('발주 칸','stock:cur','[data-mbmd=po]');
  await p.evaluate(()=>{const b=document.querySelector('#mbx [data-prcsw]');if(b&&!prcOn)b.click()});await go('발주 추천 요일별','stock:cur','[data-prco]');await p.evaluate(()=>{document.querySelector('#mbx [data-prcall]:enabled')?.click()});await check('휴대폰/발주 추천 채움');await p.evaluate(()=>{document.querySelector('#mbx [data-prcun]')?.click();document.querySelector('#mbx [data-prco][aria-expanded=true]')?.click();document.querySelector('#mbx [data-prcsw]')?.click()});
  await go('발주 줄 더하기','stock:cur',['[data-ppadd]','.oq-new']);
  await go('발주 날짜','stock:cur',['[data-mbcal^=job]']);
  await p.evaluate(()=>{h5Mb.close();poSet('po',stkCompute().items[0].key,3000)});
  await go('발주 목록','stock:cur',['#mb-bar [data-mbrv]']);for(const m of ['in','ret','wst'])await go('칸 '+m,'stock:cur','[data-mbmd='+m+']');
  await p.evaluate(()=>document.querySelector('.n-md .on')?.click());
  await go('들어온 주문자별','run:inc',['[data-incv=order]','[data-incct]']);
  await p.evaluate(()=>document.querySelector('[data-incv=item]')?.click());
  await go('바꾼 기록','stock:sale','[data-mbact=salelog]');
  await p.evaluate(()=>document.querySelector('[data-mbback]')?.click());
  await p.addScriptTag({ path: require('path').join(__dirname, 'test/inv_seed.js') }); for (const t of ['ok', 'bad']) { await p.evaluate(() => { h5Mb.close(); h5Mb.go('run:order'); }); await p.waitForTimeout(150); await p.evaluate(t => { invSeed(t); h5Mb.one('invcard'); }, t); await p.waitForTimeout(200); await ck('송장 표 ' + t); } await p.evaluate(() => ivhSeed()); await p.waitForTimeout(200); await ck('지난 송장'); await p.evaluate(() => { const q = document.getElementById('ivh-q'); q.value = '손님1'; q.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.ivh-f').click(); }); await p.waitForTimeout(400); await ck('지난 송장 찾기'); await p.evaluate(() => ivhShow(false)); await p.evaluate(() => invSeed('')); await p.evaluate(() => { h5Mb.close(); h5Mb.go('run:order'); h5Mb.one('rxbox', 't', '주문 표'); }); await p.waitForTimeout(150); await p.evaluate(() => othSeed()); await p.waitForTimeout(200); await ck('지난 주문 표'); await p.evaluate(() => { const q = document.getElementById('oth-q'); q.value = '손님1'; q.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#oth-l .ivh-f').click(); }); await p.waitForTimeout(500); await ck('지난 주문 표 찾기'); await p.evaluate(() => othCalShow(false)); for (const n of [2, 5]) { await p.evaluate(n => { h5Mb.close(); h5Mb.go('sum'); partSeed(n); h5Mb.render(true); }, n); await p.waitForTimeout(250); if (await p.evaluate(() => document.querySelectorAll('#mbx .spl button').length) !== n) (R['불러온 차례'] = R['불러온 차례'] || []).push('안 보임 ' + n); await ck('불러온 차례 ' + n); } await p.evaluate(() => { partSeed(0); h5Mb.render(true); });   // 송장 연결 · 못 찾음 표 (2026-12-25)
  await p.evaluate(() => { h5Mb.close(); h5Mb.go('run:order'); h5Mb.one('rxbox', 'k', '카톡 · 농장'); }); await p.evaluate(async () => { await fpSeed(); }); await p.waitForTimeout(250); await ck('명세서 칸'); await p.evaluate(() => { document.querySelector('#fp-log .fp-n').click(); }); await p.waitForTimeout(250); await check('명세서 크게', '#fpv'); await p.keyboard.press('Escape'); await p.evaluate(() => { [0, 1, 2].forEach(b => { fmTxs()[b].value = ''; fpRe(b); }); fmRender(); h5Mb.close(); });
  await p.evaluate(() => { h5Mb.close(); h5Mb.go('crm:sms'); const l = [['주문번호', '발주일', '주문상품명', '옵션', '수량', '수령인', '주소', '비고', '핸드폰']]; for (let i = 0; i < 12; i++) l.push(['20260101-0000' + (100 + i), '', i % 2 ? '식용꽃 비올라' : '로즈마리 생잎', i % 2 ? '수량=30송이' : '용량=100g', 1 + i % 2, i === 2 ? '허브다섯메 예시 농장 식당' : '예시' + i, ['경기도 성남시 분당구', '강원특별자치도 강릉시'][i % 2] + ' 예시로 ' + i, '', '010-0000-0' + (100 + i)]); bsmSrcSeen = srcRows; bsmMem.am = bsmFromRows(l); bsmNsW.set(bsmMem.am.src, { all: new Set(l.filter(r => /강릉/.test(r[6])).map(r => r[0])), out: new Set(['20260101-0000101']) }); bsmRender(); document.querySelectorAll('[data-bsmck]')[1].click(); }); await p.waitForTimeout(250); await check('단체문자/고름'); await p.evaluate(() => { bsmSetSlot('ns'); bsmRender(); document.querySelector('[data-bsmck]').click(); }); await p.waitForTimeout(150); await check('단체문자/배송 불가'); await p.evaluate(() => { bsmSetSlot('day'); });   // 골라 보내기 (2026-12-25)
  for (const V of ['1.1', '1.0', '']) { await p.evaluate(() => h5Mb.close()); await p.evaluate(() => h5Mb.go('crm:ai')); await p.waitForTimeout(200); await p.evaluate(V => { phSt = Object.assign(phSt, { app: { name: '아주 긴 이름의 가게 갤럭시 노트 20 울트라', seen: new Date().toISOString(), v: V, off: V === '1.0', bad: V === '1.0' ? 'sms,call' : '' }, hook: true, sentToday: 123, at: Date.now(), items: [{ id: 1, t: 'sms', n: '01000001234', m: '예시 문자예요 언제 도착하나요? 예시 문자예요 언제 도착하나요?', at: new Date().toISOString() }, { id: 2, t: 'call', n: '0200001234', m: '', at: new Date().toISOString() }] }); csdRo = true; csdPhO = true; csdPh = 'and'; csdRender(); if (!V) { phSt.app = null; phSt.hook = false; csdRender(); } }, V); await p.waitForTimeout(150); await ck('휴대폰 연결 ' + (V || '전')); }   // 문자 앱 연결 칸 (2026-12-25)
  await go('메뉴','home','[data-mbmenu]');

return Object.entries(R); };
