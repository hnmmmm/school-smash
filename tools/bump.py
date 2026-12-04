# 배포 전에 실행: 모든 자바스크립트 import 와 index.html 의 파일 주소에 ?v=버전 을 붙여서
# 브라우저가 예전 파일을 캐시에서 꺼내 새 파일과 섞어 쓰는 일을 막는다.
#   python tools/bump.py
import re, time, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
v = time.strftime('%Y%m%d%H%M%S')
pat = re.compile(r"""(from\s+['"]\./[\w.-]+?\.js)(\?v=\w+)?(['"])""")
for f in (root / 'js').glob('*.js'):
    s = f.read_text(encoding='utf-8')
    s2 = pat.sub(lambda m: f"{m.group(1)}?v={v}{m.group(3)}", s)
    s2 = re.sub(r"""(import\(['"]\./[\w.-]+?\.js)(\?v=\w+)?(['"]\))""", lambda m: f"{m.group(1)}?v={v}{m.group(3)}", s2)
    if s2 != s: f.write_text(s2, encoding='utf-8', newline='\n')
h = root / 'index.html'
s = h.read_text(encoding='utf-8')
s = re.sub(r'(src="js/main\.js)(\?v=\w+)?(")', lambda m: f'{m.group(1)}?v={v}{m.group(3)}', s)
s = re.sub(r'(href="css/style\.css)(\?v=\w+)?(")', lambda m: f'{m.group(1)}?v={v}{m.group(3)}', s)
h.write_text(s, encoding='utf-8', newline='\n')
print('version', v)
