# 기능 후보 창 만들기: src/*.js → wishlist.js (두 앱에 똑같이 넣는 파일 하나)
#   src/spec-*.js = 후보마다 미리보기 모양(예시 데이터) · src/core.js = 창 · src/pv-*.js = 미리보기 장치
import os, glob
H = os.path.dirname(os.path.abspath(__file__)); S = os.path.join(H, 'src')
def rd(n): return open(os.path.join(S, n), encoding='utf-8').read()
core = rd('core.js'); assert core.count('/*@PV@*/') == 1
specs = ''.join(rd(os.path.basename(f)) for f in sorted(glob.glob(os.path.join(S, 'spec-*.js'))))
out = '// ⚠ 이 파일은 build.py가 만들어요. 고칠 때는 src/ 안 파일을 고치고: python3 build.py\n' + specs + core.replace('/*@PV@*/\n', rd('pv-css.js') + rd('pv-engine.js'))
open(os.path.join(H, 'wishlist.js'), 'w', encoding='utf-8').write(out)
print('wishlist.js', len(out.encode()), 'bytes')
