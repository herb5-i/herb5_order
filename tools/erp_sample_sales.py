# 허브다섯메 ERP 제품통계 '품목 · 거래처 분석'용 **예시** 판매 내역 만들기
# - 진짜 판매 내역(날짜 · 거래처 · 품목 · 옵션 · 수량 · 금액)을 받기 전까지 화면 모양 · 기능 점검용이에요.
# - 12/16 시제품에 있던 합계(품목별 매출 · 거래처 매출 상위 10곳)에 맞춰 나눠요. 한 줄 한 줄은 지어낸 숫자예요.
# - 결과: erp/sales.json ("sample": true → 화면에 '예시 자료' 띠가 떠요). 진짜 자료로 바꿀 땐 sample을 빼고 같은 모양으로 넣어요.
# 실행: python3 tools/erp_sample_sales.py
import re, json, random, datetime as dt, os

R = random.Random(1216)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 품목: 이름, 단위, 옵션들, 기본 단가, 단가 후보, 이 기간 매출(12/16 시제품 값)
ITEMS = [
    ('혼합식용화', '팩', [('30송이', 1.0), ('색지정 30송이', .25)], 2000, [2000, 2400, 2700, 3000], 7825900),
    ('자스민잎', '잎', [('100잎', 1.0)], 5000, [5000], 6472000),
    ('로즈마리', 'g', [('100g', 1.0), ('1kg', .15)], 5000, [5000], 4590000),
    ('나스터튬잎', 'g', [('25g', 1.0)], 5000, [5000], 3595000),
    ('적쏘렐', 'g', [('25g', 1.0)], 5000, [5000], 3410000),
    ('애플민트', 'g', [('100g', 1.0), ('작은잎 100g', .3)], 5000, [4000, 5000, 7000, 8000], 3198000),
    ('비올라', '팩', [('30송이', 1.0)], 2800, [2800], 2849600),
    ('스피아민트', 'g', [('100g', 1.0)], 5000, [4000, 5000], 2445000),
    ('팬지', '팩', [('30송이', 1.0)], 2700, [2000, 2700, 3000], 1977200),
    ('미니장미', '팩', [('20송이', 1.0)], 5000, [5000], 1750000),
    ('보리지', '팩', [('30송이', 1.0)], 3000, [3000], 1573800),
    ('차빌', 'g', [('100g', 1.0)], 6000, [5000, 6000, 8000], 1380000),
    ('타임', 'g', [('100g', 1.0)], 6000, [6000], 1260000),
    ('패랭이', '팩', [('30송이', 1.0)], 2500, [2500], 1110000),
    ('세이지', 'g', [('100g', 1.0)], 6000, [6000], 690000),
]
# 거래처 매출(12/16 시제품 상위 10곳) + 작은 곳들(미수금명세서에 있는 이름)
BIZ = [('허브아이', 17795500), ('주식회사 더 자연', 4411500), ('(주)디플러스', 4058400), ('다동40호', 3685200), ('도담에프에스', 2865000),
       ('야채앤 허브', 2747500), ('단지푸드', 2520880), ('조광유통', 1226000), ('속리산유통', 1198500), ('개나리유통', 930000),
       ('푸드팩토리', 820000), ('해오름', 760000), ('이반유통', 690000), ('일용그린', 520000), ('허브식당', 430000),
       ('패션5 한남점', 380000), ('다원푸드', 330000), ('영주농산', 290000), ('그린박사', 210000), ('태승상회', 150000)]
# 미수금명세서(12월) 값: 미수, 마지막 입금
RECV = {'허브아이': [86392300, ''], '(주)디플러스': [12343530, '12-01'], '주식회사 더 자연': [9277900, '11-20'], '속리산유통': [4727000, ''],
        '단지푸드': [3485880, '11-30'], '도담에프에스': [1670000, '12-14'], '야채앤 허브': [1442500, '11-30'], '푸드팩토리': [1200000, '11-20'],
        '해오름': [1110000, ''], '일용그린': [532000, ''], '개나리유통': [495000, '12-02'], '다동40호': [485800, '12-06'], '이반유통': [440000, '12-07'],
        '허브식당': [386000, ''], '패션5 한남점': [376000, ''], '다원푸드': [236300, ''], '영주농산': [195000, ''], '조광유통': [186000, ''], '그린박사': [80800, ''], '태승상회': [50200, '']}
# 출고율 탭 이번 주(12/14~) 발주량 · 출고량
SHIP = {'혼합식용화': [15740, 14090], '자스민잎': [17200, 11200], '나스터튬잎': [3700, 2600], '애플민트': [18300, 10400], '로즈마리': [8400, 3500],
        '스피아민트': [16400, 5000], '적쏘렐': [7000, 1325], '세이지': [2210, 0]}

def days(y):
    d, e, out = dt.date(y, 11, 16), dt.date(y, 12, 16), []
    while d <= e:
        if d.weekday() != 6: out.append(d)
        d += dt.timedelta(days=1)
    return out

def build(year, scale, seed):
    r = random.Random(seed)
    ITS = ITEMS
    nI, nB = len(ITEMS), len(BIZ)
    # 거래처마다 사는 품목(큰 곳은 많이, 작은 곳은 조금)
    buys = []
    for bi, (bn, amt) in enumerate(BIZ):
        k = nI if bi == 0 else max(3, min(nI - 2, int(3 + amt / 450000)))
        pick = set(r.sample(range(nI), k)) | {0}
        buys.append(pick)
    # 행렬 맞추기 (행 = 거래처 합, 열 = 품목 합)
    M = [[(r.uniform(.4, 1.6) if ii in buys[bi] else 0) for ii in range(nI)] for bi in range(nB)]
    rt = [a * scale for _, a in BIZ]; ct = [it[5] * scale for it in ITEMS]
    sc = sum(ct) / sum(rt); rt = [v * sc for v in rt]   # 품목 합계(제품통계 표)와 꼭 맞게
    for _ in range(200):
        for bi in range(nB):
            s = sum(M[bi]) or 1; M[bi] = [v * rt[bi] / s for v in M[bi]]
        for ii in range(nI):
            s = sum(M[bi][ii] for bi in range(nB)) or 1
            for bi in range(nB): M[bi][ii] *= ct[ii] / s
    D = days(year); rows = []
    for bi in range(nB):
        bn = BIZ[bi][0]
        every = 1 if bi < 3 else 2 if bi < 7 else 3 if bi < 12 else 5      # 주문 간격(판매일 기준)
        start = r.randrange(every)
        odays = D[start::every]
        stop = None
        if year == 2026 and bi in (4, 8, 13): stop = dt.date(2026, 12, 1)   # 끊긴 거래처 예시
        for ii in range(nI):
            amt = M[bi][ii]
            if amt < 1000: continue
            name, unit, opts, base, prices, _ = ITEMS[ii]
            # 거래처마다 단가 하나(가끔 두 가지)
            p = prices[(bi * 7 + ii * 3) % len(prices)] if len(prices) > 1 else base
            od = [d for d in odays if not (stop and ii % 2 == 0 and d >= stop)]
            if len(od) > 4 and amt < 300000: od = od[::2]
            w = [r.uniform(.6, 1.4) * (1.25 if d.weekday() in (0, 3) else 1) for d in od]; ws = sum(w)
            for d, wv in zip(od, w):
                a = amt * wv / ws
                q = max(1, round(a / p))
                ow = [o[1] for o in opts]; oi = r.choices(range(len(opts)), ow)[0] if len(opts) > 1 else 0
                pp = p * (8 if opts[oi][0] == '1kg' else 1)
                if oi and opts[oi][0] == '1kg': q = max(1, round(q / 8))
                rows.append([d.strftime('%Y-%m-%d'), bi, ii, oi, q, q * pp])
    # 단가 0원 줄 하나 (단가 확인 점검용)
    if year == 2026:
        for x in rows:
            if x[2] == 3 and x[1] == 5: x[5] = 0; break
    rows.sort()
    return rows

# 생잎은 g(자스민잎은 잎 수)로 세요 (사용자 요청 2026-12-16 '생잎은 전부 g') · 꽃은 팩 그대로
def per(label):
    m = re.search(r'([\d.]+)\s*(kg|g|잎)', label)
    return 1 if not m else float(m.group(1)) * (1000 if m.group(2) == 'kg' else 1)
def conv(rows):
    for x in rows:
        n, u, opts = ITEMS[x[2]][0], ITEMS[x[2]][1], ITEMS[x[2]][2]
        if u != '팩': x[4] = int(round(x[4] * per(opts[x[3]][0])))
    return rows

out = {
    '_설명': '예시 자료예요. 12/16 시제품 합계에 맞춰 tools/erp_sample_sales.py가 지어낸 줄이에요. 진짜 판매 내역을 받으면 같은 모양으로 바꿔 넣고 sample을 빼요.',
    'sample': True, 'from': '2026-11-16', 'to': '2026-12-16',
    'items': [{'n': n, 'u': u, 'o': [o[0] for o in opts]} for n, u, opts, *_ in ITEMS],
    'biz': [b for b, _ in BIZ],
    'cols': ['날짜', '거래처 번호', '품목 번호', '옵션 번호', '수량', '금액'],
    'rows': conv(build(2026, 1.0, 1216)),
    'prevNote': '작년 같은 때(2025-11-16 ~ 12-16)',
    'prev': conv(build(2025, .82, 2025)),
    'recv': RECV, 'ship': SHIP, 'shipWeek': '12/14 ~ 12/20',
}
json.dump(out, open(os.path.join(ROOT, 'erp', 'sales.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
t = sum(x[5] for x in out['rows'])
print('줄', len(out['rows']), '작년', len(out['prev']), '합계', t)
for ii, it in enumerate(ITEMS[:3]): print(it[0], sum(x[5] for x in out['rows'] if x[2] == ii), '목표', it[5])
for bi, b in enumerate(BIZ[:3]): print(b[0], sum(x[5] for x in out['rows'] if x[1] == bi), '목표', b[1])
