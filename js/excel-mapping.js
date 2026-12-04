// 엑셀 표 ↔ 관리항목 변환 규칙 (화면 코드 없음)
// 사용하는 전역값: CATEGORIES, CYCLES, STATUSES, LEGAL_UNKNOWN (app.js), ExcelIO (excel.js)

'use strict';

// 엑셀 열 정의 — 내보내기 순서이자 가져오기 머리글 인식 기준
const EXCEL_COLUMNS = [
  { field: 'name', label: '항목명', width: 32, aliases: ['항목', '관리항목', '관리항목명'] },
  { field: 'category', label: '분류', width: 12, aliases: ['구분'] },
  { field: 'cycle', label: '관리주기', width: 10, aliases: ['주기', '점검주기', '실시주기'] },
  { field: 'status', label: '진행현황', width: 10, aliases: ['상태', '진행상태', '진행상황'] },
  { field: 'legalBasis', label: '법적근거', width: 44, aliases: ['법령', '근거법령', '관련법령', '근거'] },
  { field: 'legalUrl', label: '법령 링크', width: 36, aliases: ['조문링크', '링크', 'url'] },
  { field: 'legalSummary', label: '법령 요지', width: 56, aliases: ['요지', '의무내용', '법령내용'] },
  { field: 'legalCheckedDate', label: '법령 확인일', width: 12, date: true, aliases: ['확인일'] },
  { field: 'owner', label: '담당자', width: 10, aliases: ['담당', '책임자'] },
  { field: 'dueDate', label: '예정일', width: 12, date: true, aliases: ['다음예정일', '실시예정일', '예정일자'] },
  { field: 'lastDoneDate', label: '최근 실시일', width: 12, date: true, aliases: ['실시일', '최근실시일자', '최종실시일'] },
  { field: 'note', label: '비고', width: 24, aliases: ['메모'] },
];

const HEADER_SCAN_ROWS = 10; // 위쪽 몇 줄까지 머리글을 찾을지

const normHeader = (s) => String(s ?? '').replace(/[\s*()（）\[\]]|필수/g, '').toLowerCase();
const cellText = (v) => (typeof v === 'number' ? String(v) : String(v ?? '')).trim();

function findHeader(rows) {
  for (const row of rows.slice(0, HEADER_SCAN_ROWS)) {
    const map = {};
    row.cells.forEach((v, ci) => {
      const h = normHeader(v);
      if (!h) return;
      const col = EXCEL_COLUMNS.find((c) => normHeader(c.label) === h || (c.aliases || []).some((a) => normHeader(a) === h));
      if (col && !(col.field in map)) map[col.field] = ci;
    });
    if ('name' in map) return { headerRow: row, map };
  }
  return null;
}

function toDate(v) {
  if (typeof v === 'number') return v > 0 ? ExcelIO.serialToDate(v) : null;
  const s = cellText(v);
  if (!s) return '';
  const m = s.match(/^(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

const CYCLE_ALIASES = {
  '매일': ['일', '일일', '매일1회', '일1회', '작업전', '작업시작전'],
  '매주': ['주', '주1회', '매주1회'],
  '매월': ['월', '월1회', '매월1회'],
  '분기': ['매분기', '분기1회', '분기별', '3개월'],
  '반기': ['매반기', '반기1회', '반기별', '6개월'],
  '매년': ['연', '년', '연1회', '년1회', '매년1회', '1년', '연간'],
  '2년': ['격년', '2년1회', '2년마다'],
  '수시': ['필요시', '수시로', '발생시'],
};

function toCycle(v) {
  const s = cellText(v).replace(/\s/g, '');
  if (!s) return '';
  const direct = CYCLES.find((c) => c.replace(/\s/g, '') === s);
  if (direct) return direct;
  const alias = Object.entries(CYCLE_ALIASES).find(([, list]) => list.includes(s));
  return alias ? alias[0] : null;
}

function toCategory(v) {
  const s = cellText(v).replace(/\s/g, '');
  if (!s) return '';
  const direct = CATEGORIES.find((c) => c === s || c.replace('·', '') === s);
  if (direct) return direct;
  const part = CATEGORIES.find((c) => c.includes('·') && c.split('·').includes(s));
  return part || null;
}

function toStatus(v) {
  const s = cellText(v).replace(/\s/g, '');
  if (!s) return '';
  if (['미실시', '미완료', '미착수', '대기', '예정'].includes(s)) return '미실시';
  if (['진행중', '진행', '실시중'].includes(s)) return '진행 중';
  if (['완료', '실시완료', '완료됨', '종료', 'o', 'O', '○'].includes(s)) return '완료';
  return null;
}

// 엑셀 표 → 적용 계획. 기존 항목과 '항목명'이 같으면 수정, 없으면 추가.
// 엑셀의 빈 칸은 기존 값을 지우지 않는다. 엑셀에 없는 기존 항목은 그대로 둔다.
function buildImportPlan(table, items) {
  const found = findHeader(table.rows);
  if (!found) {
    throw new Error(`머리글에서 '항목명' 열을 찾지 못했습니다. 첫 ${HEADER_SCAN_ROWS}줄 안에 '항목명' 머리글이 있어야 합니다.`);
  }
  const { headerRow, map } = found;
  const warnings = [];
  const errors = [];
  const byName = new Map(); // 같은 파일 안 중복 항목명은 아래 행이 우선

  for (const row of table.rows) {
    if (row.rowNum <= headerRow.rowNum) continue;
    const raw = (field) => (field in map ? row.cells[map[field]] : '');
    if (EXCEL_COLUMNS.every((c) => cellText(raw(c.field)) === '')) continue; // 빈 줄

    const rec = {};
    const name = cellText(raw('name'));
    if (!name) {
      errors.push(`${row.rowNum}행: 항목명이 비어 있어 건너뜀`);
      continue;
    }
    rec.name = name;

    for (const col of EXCEL_COLUMNS) {
      if (col.field === 'name' || !(col.field in map)) continue;
      const v = raw(col.field);
      if (cellText(v) === '') continue;
      if (col.date) {
        const d = toDate(v);
        if (d === null) warnings.push(`${row.rowNum}행 ${col.label}: '${cellText(v)}'은(는) 날짜로 읽을 수 없어 비움`);
        else rec[col.field] = d;
      } else if (col.field === 'cycle') {
        const c = toCycle(v);
        if (c === null) { rec.cycle = '기타'; warnings.push(`${row.rowNum}행 관리주기: '${cellText(v)}' → '기타'로 저장`); } else rec.cycle = c;
      } else if (col.field === 'category') {
        const c = toCategory(v);
        if (c === null) { rec.category = '기타'; warnings.push(`${row.rowNum}행 분류: '${cellText(v)}' → '기타'로 저장`); } else rec.category = c;
      } else if (col.field === 'status') {
        const s = toStatus(v);
        if (s === null) warnings.push(`${row.rowNum}행 진행현황: '${cellText(v)}'은(는) 알 수 없어 반영하지 않음`);
        else rec.status = s;
      } else if (col.field === 'legalUrl') {
        const u = cellText(v);
        if (/^https?:\/\//i.test(u)) rec.legalUrl = u;
        else warnings.push(`${row.rowNum}행 법령 링크: http(s) 주소가 아니어서 비움`);
      } else {
        rec[col.field] = cellText(v);
      }
    }
    if (byName.has(name)) warnings.push(`${row.rowNum}행: 항목명 '${name}'이(가) 파일 안에 중복 — 아래 행 내용으로 적용`);
    byName.set(name, { ...(byName.get(name) || {}), ...rec });
  }

  const existing = new Map(items.map((it) => [it.name, it]));
  const adds = [];
  const updates = [];
  let unchanged = 0;
  for (const rec of byName.values()) {
    const cur = existing.get(rec.name);
    if (!cur) {
      adds.push(rec);
      continue;
    }
    const changedFields = Object.keys(rec).filter((f) => f !== 'name' && rec[f] !== cur[f]);
    if (changedFields.length) updates.push({ id: cur.id, rec, changedFields });
    else unchanged += 1;
  }
  const missingCols = EXCEL_COLUMNS.filter((c) => !(c.field in map)).map((c) => c.label);
  return { sheetName: table.sheetName, adds, updates, unchanged, warnings, errors, missingCols };
}

// 관리항목 → 엑셀 행
function itemsToRows(items) {
  return items.map((it) => EXCEL_COLUMNS.map((c) => it[c.field] || ''));
}
