import os,random,sys
from PIL import Image,ImageDraw
d=sys.argv[1]; os.makedirs(d,exist_ok=True); random.seed(3)
for i,(n,c) in enumerate([('로즈마리 생잎',(60,120,70)),('애플민트 화분',(120,180,90)),('식용꽃 혼합',(210,90,130)),('비올라 보라',(110,70,170)),('타임 100g',(90,130,80)),('택배 포장 상자',(180,140,90)),('농장 하우스',(130,170,190)),('라벤더 밭',(140,110,190)),('레몬밤',(150,190,60))]):
    im=Image.new('RGB',(1600,1200),c); g=ImageDraw.Draw(im)
    for _ in range(140):
        x,y,r=random.randint(0,1600),random.randint(0,1200),random.randint(20,130); g.ellipse([x-r,y-r//2,x+r,y+r//2],fill=tuple(max(0,min(255,v+random.randint(-45,45))) for v in c))
    im.save(f'{d}/{n}.jpg',quality=80); os.utime(f'{d}/{n}.jpg',(1798000000-i*40000,)*2)
im=Image.new('RGB',(827,1169),'white'); g=ImageDraw.Draw(im); g.rectangle([60,60,767,300],outline='black'); [g.line([60,y,767,y],fill='gray') for y in range(300,1100,40)]; im.save(f'{d}/거래명세서 12월.pdf',save_all=True,append_images=[im,im])
open(f'{d}/거래처 연락 순서.txt','w').write('1. 아침 발주 확인\n2. 농장에 전화\n3. 택배 마감 4시\n'); open(f'{d}/옛날 메모.txt','wb').write('예전 한글 파일이에요'.encode('cp949'))
for n,s in [('발주서_2026-12.xlsx',48000),('카페24 상품 목록.xlsx',230000),('원산지 증명.hwp',90000),('상품 상세 이미지.zip',3000000),('아주아주아주 긴 이름을 가진 파일이 있을 때 목록에서 어떻게 보이는지 확인하려는 거래처별 단가표 최종 진짜최종 수정본(3).xlsx',5000)]: open(f'{d}/{n}','wb').write(os.urandom(s))
