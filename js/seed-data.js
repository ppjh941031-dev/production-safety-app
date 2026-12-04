// 예시 관리항목과 법령 근거 (명세 7절)
// 모든 조항은 국가법령정보센터(law.go.kr) 현행 원문으로 확인했다. 확인일: LEGAL_CHECKED
// 법령이 바뀌면 이 파일의 내용과 LEGAL_CHECKED를 함께 고친다.

'use strict';

// 국가법령정보센터 조문 바로가기 주소
const LAW_URL = (law, article) => `https://www.law.go.kr/법령/${law}/${article}`;

const LEGAL_CHECKED = '2026-12-03';

const LAW = {
  OSHA: '산업안전보건법',
  OSHA_DECREE: '산업안전보건법시행령',
  OSHA_RULE: '산업안전보건법시행규칙',
  OSH_STD: '산업안전보건기준에관한규칙',
  FIRE: '소방시설설치및관리에관한법률',
  SAPA: '중대재해처벌등에관한법률',
  SAPA_DECREE: '중대재해처벌등에관한법률시행령',
};

// ── 1차 예시 항목 (처음 6개) ──────────────────────────
// 이전 버전에서 '확인 필요'로 저장된 같은 이름의 항목에도 이 법령 근거를 채운다 (app.js migrateLegal)
const SEED_LEGAL = {
  '정기 안전보건교육': {
    cycle: '반기',
    legalBasis: '산업안전보건법 제29조제1항, 같은 법 시행규칙 제26조·별표 4',
    legalUrl: LAW_URL(LAW.OSHA, '제29조'),
    legalSummary: '근로자 정기교육. 사무직·판매업무 매반기 6시간 이상, 그 밖의 근로자 매반기 12시간 이상(시행규칙 별표 4).',
  },
  '신규 입사자 안전교육': {
    legalBasis: '산업안전보건법 제29조제2항, 같은 법 시행규칙 제26조·별표 4',
    legalUrl: LAW_URL(LAW.OSHA, '제29조'),
    legalSummary: '채용 시 교육(작업내용 변경 시에도 실시). 교육시간은 근로계약 기간별로 시행규칙 별표 4에 따름(그 밖의 근로자 8시간 이상).',
  },
  '작업 전 설비 안전점검': {
    legalBasis: '산업안전보건기준에 관한 규칙 제35조제2항·제3항, 별표 3',
    legalUrl: LAW_URL(LAW.OSH_STD, '제35조'),
    legalSummary: '작업 시작 전 관리감독자가 별표 3의 사항을 점검. 이상이 발견되면 즉시 수리 등 필요한 조치.',
  },
  '보호구 지급·착용 상태 점검': {
    legalBasis: '산업안전보건기준에 관한 규칙 제32조, 제33조',
    legalUrl: LAW_URL(LAW.OSH_STD, '제32조'),
    legalSummary: '작업조건에 맞는 보호구를 근로자 수 이상 지급하고 착용하도록 함(제32조). 상시 점검해 이상 시 수리·교환(제33조). 매월 점검은 사내 기준.',
  },
  '소화기 점검': {
    legalBasis: '소방시설 설치 및 관리에 관한 법률 제22조, 같은 법 시행규칙 별표 3',
    legalUrl: LAW_URL(LAW.FIRE, '제22조'),
    legalSummary: '소방시설등 자체점검(작동점검·종합점검). 법정 점검 횟수·시기는 시행규칙 별표 3에 따름. 매월 점검은 사내 기준.',
  },
  '위험성평가 실시': {
    legalBasis: '산업안전보건법 제36조, 같은 법 시행규칙 제37조~제37조의4',
    legalUrl: LAW_URL(LAW.OSHA, '제36조'),
    legalSummary: '최초평가(작업 시작 전), 정기평가(매년 1회 이상), 수시평가(새 유해·위험요인 또는 재해 발생 시). 근로자 참여, 결과 3년 보존.',
  },
};

const BASE_ITEMS = [
  { name: '정기 안전보건교육', category: '교육', status: '진행 중' },
  { name: '신규 입사자 안전교육', category: '교육', cycle: '수시', status: '미실시' },
  { name: '작업 전 설비 안전점검', category: '점검', cycle: '매일', status: '완료' },
  { name: '보호구 지급·착용 상태 점검', category: '보호구', cycle: '매월', status: '미실시' },
  { name: '소화기 점검', category: '점검', cycle: '매월', status: '완료' },
  { name: '위험성평가 실시', category: '문서·서류', cycle: '매년', status: '미실시' },
].map((it) => ({ ...it, ...SEED_LEGAL[it.name] }));

// ── 2차 추가 항목: 산업안전보건법 ─────────────────────
const OSHA_ITEMS = [
  {
    name: '산업안전보건위원회 정기회의', category: '관리체계', cycle: '분기',
    legalBasis: '산업안전보건법 제24조, 같은 법 시행령 제34조·제37조',
    legalUrl: LAW_URL(LAW.OSHA, '제24조'),
    legalSummary: '정기회의는 분기마다 위원장이 소집하고 회의록(일시·출석위원·심의·의결 사항)을 작성해 비치. 구성 대상은 시행령 별표 9의 업종·상시근로자 수 기준.',
  },
  {
    name: '안전보건관리규정 작성·변경', category: '문서·서류', cycle: '수시',
    legalBasis: '산업안전보건법 제25조, 같은 법 시행규칙 제25조',
    legalUrl: LAW_URL(LAW.OSHA, '제25조'),
    legalSummary: '작성(변경) 사유가 생긴 날부터 30일 이내에 작성. 관리조직, 안전보건교육, 작업장 안전보건 관리, 사고 조사·대책 포함. 대상 업종·규모는 시행규칙 별표 2.',
  },
  {
    name: '특별교육 (유해·위험작업 종사자)', category: '교육', cycle: '수시',
    legalBasis: '산업안전보건법 제29조제3항, 같은 법 시행규칙 제26조·별표 4·별표 5',
    legalUrl: LAW_URL(LAW.OSHA, '제29조'),
    legalSummary: '유해·위험 작업에 채용하거나 작업을 바꿀 때 추가 교육. 특별교육을 하면 채용 시·작업내용 변경 시 교육을 한 것으로 봄(시행규칙 제26조).',
  },
  {
    name: '안전보건표지 설치·관리', category: '점검', cycle: '매월',
    legalBasis: '산업안전보건법 제37조, 같은 법 시행규칙 제38조·제39조',
    legalUrl: LAW_URL(LAW.OSHA, '제37조'),
    legalSummary: '유해·위험 장소·시설·물질에 쉽게 알아볼 수 있게 설치·부착하고 색도기준 유지. 외국인근로자는 모국어 표지. 매월 점검은 사내 기준.',
  },
  {
    name: '산업재해 발생 보고', category: '문서·서류', cycle: '수시',
    legalBasis: '산업안전보건법 제57조, 같은 법 시행규칙 제73조',
    legalUrl: LAW_URL(LAW.OSHA, '제57조'),
    legalSummary: '사망 또는 3일 이상 휴업이 필요한 재해 발생 시 1개월 이내 산업재해조사표 제출. 발생 원인 등 기록·보존, 은폐 금지.',
  },
  {
    name: '안전검사 대상 기계 검사', category: '설비·기계', cycle: '2년',
    legalBasis: '산업안전보건법 제93조, 같은 법 시행령 제78조, 시행규칙 제126조',
    legalUrl: LAW_URL(LAW.OSHA, '제93조'),
    legalSummary: '프레스·전단기·크레인(2톤 이상)·컨베이어·산업용 로봇·사출성형기 등. 설치 후 3년 이내 최초 검사, 이후 2년마다(공정안전보고서 확인 압력용기는 4년).',
  },
  {
    name: '물질안전보건자료(MSDS) 게시·교육', category: '작업환경', cycle: '수시',
    legalBasis: '산업안전보건법 제114조, 같은 법 시행규칙 제167조·제169조',
    legalUrl: LAW_URL(LAW.OSHA, '제114조'),
    legalSummary: '취급 공정·잘 보이는 곳에 MSDS 게시·비치, 공정별 관리요령 게시. 작업 배치 시, 새 물질 도입 시, 유해성 정보 변경 시 교육.',
  },
  {
    name: '작업환경측정', category: '작업환경', cycle: '반기',
    legalBasis: '산업안전보건법 제125조, 같은 법 시행규칙 제190조',
    legalUrl: LAW_URL(LAW.OSHA, '제125조'),
    legalSummary: '측정 대상이 된 날부터 30일 이내 측정, 이후 반기 1회 이상. 화학적 인자 노출기준 초과 시 3개월 1회 이상. 근로자대표가 요구하면 참석.',
  },
  {
    name: '일반건강진단', category: '보건·건강', cycle: '매년',
    legalBasis: '산업안전보건법 제129조, 같은 법 시행규칙 제197조',
    legalUrl: LAW_URL(LAW.OSHA, '제129조'),
    legalSummary: '생산직 등 그 밖의 근로자 1년에 1회 이상, 사무직 2년에 1회 이상. 실시 시기를 안전보건관리규정·취업규칙에 정하도록 노력.',
  },
  {
    name: '특수건강진단', category: '보건·건강', cycle: '기타',
    legalBasis: '산업안전보건법 제130조, 같은 법 시행규칙 제202조·별표 23',
    legalUrl: LAW_URL(LAW.OSHA, '제130조'),
    legalSummary: '소음·분진·화학물질 등 특수건강진단대상업무 종사자. 시기·주기는 유해인자별로 별표 23. 측정 결과 노출기준 이상 등은 다음 회 주기를 1/2로 단축.',
  },
];

// ── 2차 추가 항목: 중대재해 처벌 등에 관한 법률 ────────
// 적용범위: 상시근로자 5명 이상 사업장 (법 제3조)
const SAPA_ITEMS = [
  {
    name: '안전보건 목표·경영방침 설정', category: '관리체계', cycle: '매년',
    legalBasis: '중대재해처벌법 제4조제1항제1호, 같은 법 시행령 제4조제1호',
    legalUrl: LAW_URL(LAW.SAPA_DECREE, '제4조'),
    legalSummary: '사업장의 안전·보건 목표와 경영방침을 설정. 매년 수립·공유는 사내 기준.',
  },
  {
    name: '유해·위험요인 확인·개선 절차 점검', category: '관리체계', cycle: '반기',
    legalBasis: '중대재해처벌법 제4조제1항제1호, 같은 법 시행령 제4조제3호',
    legalUrl: LAW_URL(LAW.SAPA_DECREE, '제4조'),
    legalSummary: '유해·위험요인 확인·개선 절차를 마련하고 반기 1회 이상 점검. 산안법 위험성평가 절차로 실시하고 결과를 보고받으면 점검한 것으로 봄.',
  },
  {
    name: '안전보건 예산 편성·집행', category: '관리체계', cycle: '매년',
    legalBasis: '중대재해처벌법 제4조제1항제1호, 같은 법 시행령 제4조제4호',
    legalUrl: LAW_URL(LAW.SAPA_DECREE, '제4조'),
    legalSummary: '안전·보건 인력·시설·장비, 유해·위험요인 개선 등에 필요한 예산을 편성하고 용도에 맞게 집행.',
  },
  {
    name: '안전보건관리책임자 등 업무수행 평가', category: '관리체계', cycle: '반기',
    legalBasis: '중대재해처벌법 제4조제1항제1호, 같은 법 시행령 제4조제5호',
    legalUrl: LAW_URL(LAW.SAPA_DECREE, '제4조'),
    legalSummary: '안전보건관리책임자·관리감독자 등에게 권한과 예산을 주고, 평가기준을 마련해 반기 1회 이상 평가·관리.',
  },
  {
    name: '종사자 의견청취·개선 이행 점검', category: '관리체계', cycle: '반기',
    legalBasis: '중대재해처벌법 제4조제1항제1호, 같은 법 시행령 제4조제7호',
    legalUrl: LAW_URL(LAW.SAPA_DECREE, '제4조'),
    legalSummary: '종사자 의견청취 절차를 마련하고 개선방안 이행 여부를 반기 1회 이상 점검. 산업안전보건위원회에서 논의·의결하면 의견을 들은 것으로 봄.',
  },
  {
    name: '중대산업재해 대응 매뉴얼 점검', category: '관리체계', cycle: '반기',
    legalBasis: '중대재해처벌법 제4조제1항제1호, 같은 법 시행령 제4조제8호',
    legalUrl: LAW_URL(LAW.SAPA_DECREE, '제4조'),
    legalSummary: '작업중지·근로자 대피·위험요인 제거, 재해자 구호, 추가 피해 방지 조치 매뉴얼을 마련하고 반기 1회 이상 점검.',
  },
  {
    name: '도급·용역·위탁 안전보건 기준 점검', category: '관리체계', cycle: '반기',
    legalBasis: '중대재해처벌법 제4조제1항제1호, 같은 법 시행령 제4조제9호',
    legalUrl: LAW_URL(LAW.SAPA_DECREE, '제4조'),
    legalSummary: '수급인의 산재예방 능력 평가기준·절차와 안전보건 관리비용 기준을 마련하고, 그에 따라 도급 등이 이루어지는지 반기 1회 이상 점검.',
  },
  {
    name: '안전·보건 관계 법령 의무이행 점검', category: '관리체계', cycle: '반기',
    legalBasis: '중대재해처벌법 제4조제1항제4호, 같은 법 시행령 제5조제2항',
    legalUrl: LAW_URL(LAW.SAPA_DECREE, '제5조'),
    legalSummary: '관계 법령 의무 이행 여부와 유해·위험작업 안전보건교육 실시 여부를 각각 반기 1회 이상 점검·보고받고, 미이행 시 인력·예산 등 조치.',
  },
];

// 2차 추가 항목 — 기존 사용자 데이터에도 이름이 없으면 한 번 추가한다 (app.js migrateNewItems)
const ADDED_ITEMS = [...OSHA_ITEMS, ...SAPA_ITEMS].map((it) => ({ ...it, status: '미실시' }));

// 최초 실행 시 넣을 전체 예시 데이터
const SEED_ITEMS = [...BASE_ITEMS, ...ADDED_ITEMS].map((it) => ({ ...it, legalCheckedDate: LEGAL_CHECKED }));
