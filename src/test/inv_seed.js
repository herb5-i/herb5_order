// 화면 점검용: 송장 등록 결과 표 (가짜 이름 · 번호). 탭 = ok 송장 연결 · bad 못 찾음 · '' 지우기
window.invSeed = tab => {
  if (!tab) { invRaw = null; invLast = null; renderInv(); return; }
  const H = ['도서', '운송장번호', '받으시는 분', '받으시는 분 전화', '받는분담당자', '받는분핸드폰', '받는분우편번호', '받는분총주소', '운임Type', '지불조건', '출고번호', '특기사항', '메모1', 'lbl.HUB코드', '내품명1', '내품수량1', '내품기타1', '내품명2', '내품수량2', '내품기타2'], W = [H], S = [['주문번호', '주문상품명', '수령인', '주소', '핸드폰']];
  for (let i = 0; i < 30; i++) { const n = '예시손님' + i + (i === 3 ? '아주긴이름의비스트로본점' : ''), t = '0500000010' + String(i).padStart(2, '0'), a = '서울특별시 강남구 예시대로 ' + (i + 1) + ', 견본빌딩 지하 1층 예시식당 (예시동) [예시동, 97-0]';
    W.push(['', '4000000001' + String(i).padStart(2, '0'), n, t, '', t, '06000', a, 'A', 'CD', '예시/허브아이', '파손주의 부탁드립니다. 문 앞에 놓아 주세요[-4도]', '파손주의 부탁드립니다. 문 앞에 놓아 주세요\n[-4도]', 'CB', '로즈마리 생잎 100g', '3', '냉장 보관', '', '', '']);
    if (i < 26) S.push(['20260101-' + String(i).padStart(7, '0'), '로즈마리 생잎', n, a, t]); }
  const keep = srcRows; srcRows = S; invSel = new Map(); invRaw = { rows: W, name: '예시.xlsx' }; invLast = Object.assign(invBuild(W), { name: '예시.xlsx' }); srcRows = keep; invTab = tab; renderInv();
};

// 지난 송장 달력 (2026-12-27): 날마다 한 파일 + 오늘 세 파일 · 메모리에만
window.ivhSeed = async () => {
  const M = new Map(); ivhTx = async (m, fn) => { let o; fn({ getAll: () => (o = { result: [...M.values()] }), put: (v, k) => (M.set(k, v), o = {}), delete: k => (M.delete(k), o = {}) }); return o && o.result; };
  invSeed('ok'); const C = invLast.C; for (let i = 0; i < 14; i++) { const d = new Date(); d.setDate(d.getDate() - Math.max(0, i - 2) * 2); d.setHours(9 + i % 3 * 4, 10 + i, 0, 0); const B = C.body.slice(0, 8 + i);
    M.set('a' + i, { id: 'a' + i, day: isoDate(d), at: d.toISOString(), name: i ? '출력자료등록_' + i + '.xlsx' : '아주긴이름의출력자료등록파일_합포리스트_오전오후모두_최종.xlsx', sig: 's' + i, H: C.raw, tc: C.track, nc: C.name, ac: C.addr, oc: C.order, pc: C.phones, rows: B.map(r => C.raw.map((_, k) => String(r[k] ?? ''))), o: B.map((_, k) => k % 7 === 3 ? '' : '20260101-' + String(k).padStart(7, '0')) }); }
  await ivhShow(true);
};

// 지난 주문 표 달력 (2026-12-27): 날마다 오전 + 오늘 세 장 (카톡 · 서비스 줄 · 긴 글) · 메모리에만
window.othSeed = async () => {
  const M = new Map(); ivhTx = async (m, fn) => { let o; fn({ getAll: () => (o = { result: [...M.values()] }), put: (v, k) => (M.set(k, v), o = {}), delete: k => (M.delete(k), o = {}) }); return o && o.result; };
  const H = ['주문상품명', '옵션', '수량', '수령인', '예보기온(최저/최고)', '주소', '비고', '주문번호', '발주일', '포장방법', '우편번호', '핸드폰', '주문자'];
  for (let i = 0; i < 14; i++) { const d = new Date(); d.setDate(d.getDate() - Math.max(0, i - 2) * 2); d.setHours(9 + i % 3 * 4, 10 + i, 0, 0); const day = isoDate(d), n = 8 + i, R = Array.from({ length: n }, (_, k) => k), nm = k => '예시손님' + k + (k === 3 ? '아주긴이름의비스트로본점' : '');
    M.set('o' + i, { id: 'o' + i, day, at: d.toISOString(), slot: i % 2 ? 'pm' : 'am', api: i ? 1 : 0, name: i ? '카페24' : '아주긴이름의주문엑셀파일_오전오후모두합친것_최종의최종본', H, rows: R.map(k => [k % 3 ? '로즈마리 생잎' : '식용꽃 혼합 색지정 분홍 · 노랑 · 보라 골고루', '용량=100g', String(1 + k % 4), nm(k), '-4° / 6°', '서울특별시 강남구 예시대로 ' + (k + 1) + ', 견본빌딩 지하 1층 예시식당 (예시동)', '문 앞에 놓아 주세요', '20260101-' + String(k >> 1).padStart(7, '0'), day, '두껍게', '06000', '0500-0000-00' + String(k).padStart(2, '0'), nm(k)]), k: R.map(String), t: R.map(k => k === n - 1 ? 'k' : k === n - 2 ? 's' : '') }); }
  await othCalShow(true); othSel = othL[0].day; othF = othL[0].id; othShow(true);
};

// 두 번 넘게 불러온 오전 (2026-12-28): n번 · 메모리에만. n = 0이면 처음대로
window.partSeed = n => {
  const d = isoDate(new Date()); if (window.partKeep === undefined) window.partKeep = upl[d] || null;
  if (!n) { if (partKeep) upl[d] = partKeep; else delete upl[d]; delete window.partKeep; sumPart = ''; uplCache.clear(); uplRev++; renderSum(); return; }
  const rows = [], files = [], P = [['로즈마리 생잎', '용량=100g'], ['애플민트 생잎', '용량=50g'], ['식용꽃 비올라', '수량=30송이'], ['로즈마리 생잎', '용량=200g']];
  for (let i = 0; i < n; i++) { const id = 'pf' + i, c = i ? 5 + i : 120; for (let j = 0; j < c; j++) { const o = '20260101-' + String(i * 1000 + j).padStart(7, '0'), p = P[j % 4]; rows.push({ d, k: o + '|' + p[0] + '|' + p[1] + '|1', o, p: p[0], op: p[1], q: 1 + j % 2, a: '서울 중구', n: '', f: [id] }); } files.push({ id, name: '카페24_예시_오전.api', at: new Date(Date.now() - (n - i) * 7e7).toISOString(), n: c, lines: c }); }
  upl[d] = { am: { name: files[0].name, at: files[n - 1].at, rows, files } }; uplCache.clear(); uplRev++; sumSel = d; sumSlot = 'am'; sumPart = n > 2 ? 'pf1' : ''; renderSum();
};

// 재고 알람 (2026-12-28): 품목마다 알람 수량 + 울리는 칸 · 메모리에만. on = 'set' 정하는 칸 · 'ring' 울리는 칸 · '' 처음대로
window.lalSeed = on => {
  if (window.lalKeep === undefined) window.lalKeep = stock.lowalarm0 || null;
  if (!on) { if (lalKeep) stock.lowalarm0 = lalKeep; else delete stock.lowalarm0; delete window.lalKeep; lalClose(); lalHotL = []; lalBanner(); return; }
  const X = stkCompute().items, q = {}; X.forEach((x, i) => { q[x.key] = i % 3 ? stkIsW(sgUnit(x)) ? 1500 : 10 : null; }); stock.lowalarm0 = { kind: 'lowalarm', name: '__lowalarm', q, ack: {}, off: Object.fromEntries(X.filter((x, i) => i % 3 === 2).map(x => [x.key, 1])) };
  if (on === 'set') { lalOpen(''); return; }
  lalClose(); lalM = new Map([['식용꽃 혼합', { u: '팩', cur: 40, nw: 35, rem: 5 }], ['로즈마리 생잎 아주 긴 이름의 품목', { u: 'g', cur: 3400, nw: 4650, rem: -1250 }], ['비올라', { u: '팩', cur: 3, nw: 3, rem: 0 }]]); lalHotL = [...lalM.keys()]; lalASig = ''; lalBanner();
};
// 카톡 · 농장 명세서 칸 + 업체별 달력 (가짜 자료) — fpSeed()
window.fpSeed = async () => { const mk = (t, w, h) => new Promise(r => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = 'bold 60px sans-serif'; g.textAlign = 'center'; g.fillText('거래명세서', w / 2, 100); g.font = '34px sans-serif'; g.fillText(t, w / 2, 170); for (let i = 0; i < 9; i++) g.strokeRect(50, 220 + i * 60, w - 100, 60); c.toBlob(b => r(new File([b], 'a.png', { type: 'image/png' }))); });
  const nm = ['예시 식당', '아주 긴 이름의 예시 거래처 한식당 본점', '예시 카페']; nm.forEach((n, i) => { if (!ktBiz.some(b => b.id === 'fpb' + i)) ktBiz.push({ id: 'fpb' + i, name: n, addr: '서울 예시로 ' + (i + 1), own: ['h5'] }); });
  const pr = fpPrint; fpPrint = async () => {}; rxGo('k', false); const T = fmTxs(); T[0].value = nm[0] + '\n혼합 10'; T[1].value = nm[1] + '\n혼합 3'; fmRender();
  await fpAdd(0, [await mk(nm[0], 900, 1270)]); await fpAdd(1, [await mk(nm[1] + ' 1', 900, 1270), await mk(nm[1] + ' 2', 1270, 900)]); await fpAdd(2, [await mk('업체 고르기 전', 900, 1270)]); await new Promise(r => setTimeout(r, 300)); fpPrint = pr; fpLogs(); };
