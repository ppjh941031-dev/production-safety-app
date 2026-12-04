"""index.html → web/index.html (claude.ai 링크 게시용)

게시 환경은 doctype/html/head/body 틀을 스스로 씌우므로, 본문 내용만 남긴다.
css/·js/ 파일은 게시할 때 같은 경로로 함께 올린다 (Artifact files 매핑).

사용: python tools/build_web.py
"""
import io
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = io.open(ROOT / "index.html", encoding="utf-8").read()

title = re.search(r"<title>(.*?)</title>", src, re.S).group(1).strip()
links = re.findall(r'<link rel="stylesheet"[^>]*>', src)
body = re.search(r"<body[^>]*>(.*)</body>", src, re.S).group(1).strip()

out = "\n".join([
    f"<title>{title}</title>",
    *links,
    "<!-- 이 파일은 tools/build_web.py가 index.html에서 만든다. 직접 고치지 말 것. -->",
    body,
    "",
])
dest = ROOT / "web" / "index.html"
dest.parent.mkdir(exist_ok=True)
io.open(dest, "w", encoding="utf-8", newline="\n").write(out)
print(f"wrote {dest} ({len(out):,} chars)")
