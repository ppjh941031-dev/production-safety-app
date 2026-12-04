# 생산팀 안전관리 웹앱

- 명세는 `docs/기획서.md`. 기능 번호(F1~F9)와 절 번호를 코드 주석 TODO와 맞춘다.
- 순수 HTML/CSS/JS, 외부 라이브러리·빌드 도구 없음. 사내망 오프라인 동작 유지.
- 화면 문구는 모두 한국어.
- 데이터는 `localStorage` 키 `prodSafety.items.v1`. 구조를 바꾸면 키 버전을 올리고 이전 데이터 변환을 넣는다.
- 법적근거는 국가법령정보센터 원문으로 확인한 조항만 넣고, 확인일(`legalCheckedDate`)을 함께 기록한다. 확인 못 하면 "확인 필요".
- 색상은 `css/style.css`의 `:root` 토큰만 사용.
- 미리보기: `.claude/launch.json`의 `safety-app` (python http.server, 포트 5500).

## 구조
```
index.html          화면 골격
css/style.css       스타일
js/seed-data.js     예시 관리항목·법령 근거 (app.js보다 먼저 로드)
js/store.js         저장소: 파일로 열면 localStorage, claude.ai 링크면 팀 공유 db
tools/build_web.py  index.html → web/index.html (웹 게시용 본문, 직접 고치지 말 것)
js/excel.js         .xlsx·CSV 읽기/쓰기 (ZIP·XML 직접 처리, 라이브러리 없음)
js/app.js           상태·저장·렌더링·기존 데이터 보정(migration)·엑셀 화면 연결
js/excel-mapping.js 엑셀 머리글·값 변환과 가져오기 적용 계획 (화면 코드 없음)
js/schedule.js      관리주기 → 기간별 회차·기한·상태 계산 (화면 코드 없음)
js/period-view.js   [기간별 점검] 탭 화면·완료 기록·기간 보고서
docs/기획서.md       개발 명세서
```

웹 게시(팀 공유)는 명세 14절 — 주소 https://claude.ai/artifact/CKpMFWTEspLffxVtqqt21s. 데이터 쓰기는 반드시 `Store.commitItems`/`Store.commitCompletions`를 거치고, `confirm()`·직접 다운로드 대신 `askConfirm`·`Store.saveFile`을 쓴다(웹에서 동작하지 않음). index.html을 고치면 `python tools/build_web.py` 후 다시 게시.
기간별 점검 규칙은 명세 13절(회차 키 형식을 바꾸면 기존 완료 기록이 끊기므로 변환을 넣는다). 엑셀 규칙은 명세 12절. 열을 추가하면 `EXCEL_COLUMNS`(excel-mapping.js)에도 넣는다.
