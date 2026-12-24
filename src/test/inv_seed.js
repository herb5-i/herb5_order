// 화면 점검용: 송장 등록 결과 표 (가짜 이름 · 번호). 탭 = ok 송장 연결 · bad 못 찾음 · '' 지우기
window.invSeed = tab => {
  if (!tab) { invRaw = null; invLast = null; renderInv(); return; }
  const H = ['도서', '운송장번호', '받으시는 분', '받으시는 분 전화', '받는분담당자', '받는분핸드폰', '받는분우편번호', '받는분총주소', '운임Type', '지불조건', '출고번호', '특기사항', '메모1', 'lbl.HUB코드', '내품명1', '내품수량1', '내품기타1', '내품명2', '내품수량2', '내품기타2'], W = [H], S = [['주문번호', '주문상품명', '수령인', '주소', '핸드폰']];
  for (let i = 0; i < 30; i++) { const n = '예시손님' + i + (i === 3 ? '아주긴이름의비스트로본점' : ''), t = '0500000010' + String(i).padStart(2, '0'), a = '서울특별시 강남구 예시대로 ' + (i + 1) + ', 견본빌딩 지하 1층 예시식당 (예시동) [예시동, 97-0]';
    W.push(['', '4000000001' + String(i).padStart(2, '0'), n, t, '', t, '06000', a, 'A', 'CD', '예시/허브아이', '파손주의 부탁드립니다. 문 앞에 놓아 주세요[-4도]', '파손주의 부탁드립니다. 문 앞에 놓아 주세요\n[-4도]', 'CB', '로즈마리 생잎 100g', '3', '냉장 보관', '', '', '']);
    if (i < 26) S.push(['20260101-' + String(i).padStart(7, '0'), '로즈마리 생잎', n, a, t]); }
  const keep = srcRows; srcRows = S; invSel = new Map(); invRaw = { rows: W, name: '예시.xlsx' }; invLast = Object.assign(invBuild(W), { name: '예시.xlsx' }); srcRows = keep; invTab = tab; renderInv();
};
