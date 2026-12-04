// 생산팀 안전관리 웹앱
// 명세: docs/기획서.md  (주석의 F번호·절 번호가 명세와 대응)

'use strict';

// ── 상수 ───────────────────────────────────────────
const STORAGE_KEY = 'prodSafety.items.v1';
const LEGAL_UNKNOWN = '확인 필요';

const CATEGORIES = ['교육', '점검', '보호구', '설비·기계', '작업환경', '보건·건강', '관리체계', '문서·서류', '기타'];
const CYCLES = ['수시', '매일', '매주', '매월', '분기', '반기', '매년', '2년', '기타'];
const STATUSES = ['미실시', '진행 중', '완료'];

// 관련 법 필터 — 법적근거 글자에 포함된 법령명으로 구분
const LAW_FILTERS = [
  { label: '산업안전보건법', match: (b) => b.includes('산업안전보건') },
  { label: '중대재해처벌법', match: (b) => b.includes('중대재해') },
  { label: '소방시설법', match: (b) => b.includes('소방시설') },
  { label: '확인 필요', match: (b) => b === LEGAL_UNKNOWN },
];

// 상태 → 신호등 색 클래스 (명세 5절)
const STATUS_LIGHT = { '미실시': 'light-red', '진행 중': 'light-yellow', '완료': 'light-green' };

// 예시 항목·법령 근거는 js/seed-data.js (SEED_ITEMS, SEED_LEGAL, ADDED_ITEMS, LEGAL_CHECKED)

// 기존 저장 데이터를 한 번만 보정하는 표시
const LEGAL_MIGRATION_KEY = 'prodSafety.migration.legal-2026-12-03';
const ITEMS_MIGRATION_KEY = 'prodSafety.migration.items-osha-sapa-2026-12-03';
const MIGRATION_KEYS = [LEGAL_MIGRATION_KEY, ITEMS_MIGRATION_KEY];

const REQUIRED_FIELDS = ['name', 'category', 'cycle', 'status'];
const SEARCH_FIELDS = ['name', 'category', 'owner', 'legalBasis', 'legalSummary', 'note'];

// ── 상태 ───────────────────────────────────────────
const state = {
  items: [],
  search: '',
  filter: '전체',
  law: '전체',
};

const $ = (id) => document.getElementById(id);

// ── 저장소 (F9) ─────────────────────────────────────
function loadItems() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    showNotice('브라우저 저장소를 사용할 수 없어 데이터가 저장되지 않습니다.');
    return SEED_ITEMS.map(normalizeItem);
  }

  if (raw === null) {
    const seeded = SEED_ITEMS.map(normalizeItem);
    writeStorage(seeded);
    // 새로 시작한 데이터는 이미 최신이므로 보정 작업을 건너뛴다
    try { MIGRATION_KEYS.forEach((k) => localStorage.setItem(k, '1')); } catch { /* 무시 */ }
    return seeded;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('배열 아님');
    return migrateNewItems(migrateLegal(parsed.map(normalizeItem)));
  } catch {
    showNotice('저장된 데이터를 읽을 수 없어 빈 목록으로 시작합니다. 새로 저장하면 기존 데이터를 덮어씁니다.');
    return [];
  }
}

function migrateLegal(items) {
  try {
    if (localStorage.getItem(LEGAL_MIGRATION_KEY)) return items;
  } catch {
    return items;
  }
  let changed = false;
  const result = items.map((it) => {
    const legal = SEED_LEGAL[it.name];
    // 사용자가 직접 법적근거를 입력한 항목은 건드리지 않는다
    if (!legal || it.legalBasis !== LEGAL_UNKNOWN) return it;
    changed = true;
    const cycle = it.name === '정기 안전보건교육' && it.cycle === '분기' ? '반기' : it.cycle;
    return { ...it, ...legal, cycle, legalCheckedDate: LEGAL_CHECKED, updatedAt: new Date().toISOString() };
  });
  if (changed) writeStorage(result);
  try { localStorage.setItem(LEGAL_MIGRATION_KEY, '1'); } catch { /* 저장 불가 시 다음에 다시 시도 */ }
  return result;
}

// 2차 추가 항목(산업안전보건법·중대재해처벌법)을 기존 데이터에 한 번 추가한다.
// 같은 이름의 항목이 이미 있으면 추가하지 않는다.
function migrateNewItems(items) {
  try {
    if (localStorage.getItem(ITEMS_MIGRATION_KEY)) return items;
  } catch {
    return items;
  }
  const names = new Set(items.map((it) => it.name));
  const additions = ADDED_ITEMS
    .filter((it) => !names.has(it.name))
    .map((it) => normalizeItem({ ...it, legalCheckedDate: LEGAL_CHECKED }));
  const result = additions.length ? [...items, ...additions] : items;
  if (additions.length) {
    writeStorage(result);
    showNotice(`산업안전보건법·중대재해처벌법 관리항목 ${additions.length}건이 추가되었습니다.`);
  }
  try { localStorage.setItem(ITEMS_MIGRATION_KEY, '1'); } catch { /* 저장 불가 시 다음에 다시 시도 */ }
  return result;
}

function writeStorage(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    return true;
  } catch {
    showNotice('저장에 실패했습니다. 브라우저 저장 공간이나 설정을 확인하세요.');
    return false;
  }
}

function saveItems() {
  writeStorage(state.items);
}

// ── 데이터 조작 (F1~F3) ──────────────────────────────
function newId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// 저장 형태를 항상 같게 맞춘다 (누락 필드 보정, 법적근거 빈값 → '확인 필요')
function normalizeItem(src) {
  const now = new Date().toISOString();
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  return {
    id: text(src.id) || newId(),
    name: text(src.name),
    category: text(src.category) || '기타',
    cycle: text(src.cycle) || '기타',
    legalBasis: text(src.legalBasis) || LEGAL_UNKNOWN,
    legalUrl: /^https?:\/\//i.test(text(src.legalUrl)) ? text(src.legalUrl) : '',
    legalSummary: text(src.legalSummary),
    legalCheckedDate: text(src.legalCheckedDate),
    owner: text(src.owner),
    dueDate: text(src.dueDate),
    lastDoneDate: text(src.lastDoneDate),
    status: STATUSES.includes(src.status) ? src.status : '미실시',
    note: text(src.note),
    createdAt: src.createdAt || now,
    updatedAt: src.updatedAt || now,
  };
}

function createItem(fields) {
  const now = new Date().toISOString();
  const item = normalizeItem({ ...fields, id: newId(), createdAt: now, updatedAt: now });
  state.items.push(item);
  Store.commitItems({ upsert: [item] });
}

function updateItem(id, fields) {
  const idx = state.items.findIndex((it) => it.id === id);
  if (idx === -1) return;
  const prev = state.items[idx];
  state.items[idx] = normalizeItem({
    ...fields,
    id: prev.id,
    createdAt: prev.createdAt,
    updatedAt: new Date().toISOString(),
  });
  Store.commitItems({ upsert: [state.items[idx]] });
}

async function deleteItem(id) {
  const item = state.items.find((it) => it.id === id);
  if (!item) return;
  const ok = await askConfirm(`'${item.name}' 항목을 삭제할까요?`, {
    detail: '삭제하면 되돌릴 수 없습니다. 이 항목의 기간별 완료 기록도 함께 지워집니다.',
    okText: '삭제', danger: true,
  });
  if (!ok) return;
  state.items = state.items.filter((it) => it.id !== id);
  Store.commitItems({ remove: [id] });
  if (typeof onItemDeleted === 'function') onItemDeleted(id); // 기간별 점검 완료 기록 정리
  render();
}

// ── 조회 (F6~F8) ────────────────────────────────────
function countByStatus(items) {
  const counts = { '전체': items.length, '미실시': 0, '진행 중': 0, '완료': 0 };
  items.forEach((it) => { counts[it.status] += 1; });
  return counts;
}

function getVisibleItems() {
  const q = state.search.trim().toLowerCase();
  return state.items
    .filter((it) => state.filter === '전체' || it.status === state.filter)
    .filter((it) => {
      if (state.law === '전체') return true;
      const lf = LAW_FILTERS.find((f) => f.label === state.law);
      return lf ? lf.match(it.legalBasis) : true;
    })
    .filter((it) => !q || SEARCH_FIELDS.some((f) => it[f].toLowerCase().includes(q)))
    .sort((a, b) => {
      const byStatus = STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status);
      if (byStatus !== 0) return byStatus;
      // 예정일 빠른 순, 예정일 없는 항목은 뒤로
      if (a.dueDate !== b.dueDate) {
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate < b.dueDate ? -1 : 1;
      }
      return a.name.localeCompare(b.name, 'ko');
    });
}

// ── 화면 그리기 ──────────────────────────────────────
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// 상단 안내. type: 'info' | 'success' | 'error'. details: 아래에 접어서 보여줄 줄 목록
function showNotice(message, type = 'info', details = []) {
  const el = $('notice');
  el.className = `notice notice-${type}`;
  el.innerHTML = `<div class="notice-body"><p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>${
    details.length
      ? `<details><summary>자세히 (${details.length}건)</summary><ul>${details.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul></details>`
      : ''
  }</div><button type="button" class="notice-close" aria-label="안내 닫기">✕</button>`;
  el.hidden = false;
  el.querySelector('.notice-close').addEventListener('click', () => { el.hidden = true; });
}

function cell(label, html, cls = '') {
  return `<td data-label="${label}"${cls ? ` class="${cls}"` : ''}>${html}</td>`;
}

function rowHtml(it) {
  let legal;
  if (it.legalBasis === LEGAL_UNKNOWN) {
    legal = `<span class="legal-unknown">${LEGAL_UNKNOWN}</span>`;
  } else {
    legal = it.legalUrl
      ? `<a class="legal-link" href="${escapeHtml(it.legalUrl)}" target="_blank" rel="noopener noreferrer" title="국가법령정보센터에서 조문 보기">${escapeHtml(it.legalBasis)} ↗</a>`
      : `<span>${escapeHtml(it.legalBasis)}</span>`;
  }
  if (it.legalSummary) legal += `<span class="legal-summary">${escapeHtml(it.legalSummary)}</span>`;
  if (it.legalCheckedDate) legal += `<span class="legal-checked">법령 확인일 ${escapeHtml(it.legalCheckedDate)}</span>`;
  legal = `<div class="legal">${legal}</div>`;
  const dash = (v) => (v ? escapeHtml(v) : '<span class="muted">-</span>');
  return `<tr data-id="${escapeHtml(it.id)}">
    ${cell('상태', `<span class="status"><i class="light ${STATUS_LIGHT[it.status]}"></i>${it.status}</span>`, 'col-status')}
    ${cell('항목명', `<strong>${escapeHtml(it.name)}</strong>`, 'col-name')}
    ${cell('분류', escapeHtml(it.category))}
    ${cell('관리주기', escapeHtml(it.cycle))}
    ${cell('법적근거', legal, 'col-legal')}
    ${cell('담당자', dash(it.owner))}
    ${cell('예정일', dash(it.dueDate))}
    ${cell('최근 실시일', dash(it.lastDoneDate))}
    ${cell('비고', dash(it.note), 'col-note')}
    ${cell('관리', `<button type="button" class="btn btn-sm write-only" data-action="edit">수정</button>
      <button type="button" class="btn btn-sm btn-danger write-only" data-action="delete">삭제</button>`, 'col-actions write-only')}
  </tr>`;
}

function render() {
  const counts = countByStatus(state.items);
  $('count-all').textContent = counts['전체'];
  $('count-todo').textContent = counts['미실시'];
  $('count-doing').textContent = counts['진행 중'];
  $('count-done').textContent = counts['완료'];

  document.querySelectorAll('.summary-card').forEach((card) => {
    const active = card.dataset.filter === state.filter;
    card.classList.toggle('active', active);
    card.setAttribute('aria-pressed', String(active));
  });
  $('filter-status').value = state.filter;

  const visible = getVisibleItems();
  $('item-rows').innerHTML = visible.map(rowHtml).join('');
  $('empty').textContent = state.items.length === 0
    ? '등록된 항목이 없습니다. [+ 항목 등록]으로 추가하세요.'
    : '조건에 맞는 항목이 없습니다.';
  $('empty').hidden = visible.length > 0;

  // 관리항목이 바뀌면 기간별 점검 화면도 다시 계산 (period-view.js)
  if (typeof renderPeriod === 'function') renderPeriod();
}

// ── 입력 폼 (F1, F2) ─────────────────────────────────
function clearErrors(form) {
  form.querySelectorAll('.field-error').forEach((el) => el.remove());
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
}

function openForm(item) {
  if (!Store.canWrite) return;
  const form = $('item-form');
  form.reset();
  clearErrors(form);
  $('dialog-title').textContent = item ? '항목 수정' : '항목 등록';

  const values = item || { status: '미실시', category: CATEGORIES[0], cycle: CYCLES[0] };
  form.elements.id.value = item ? item.id : '';
  ['name', 'category', 'cycle', 'owner', 'dueDate', 'lastDoneDate', 'status', 'note',
    'legalUrl', 'legalSummary', 'legalCheckedDate'].forEach((f) => {
    form.elements[f].value = values[f] || '';
  });
  // '확인 필요'는 입력칸에 채우지 않고 빈칸(=안내문구)으로 보여준다
  form.elements.legalBasis.value = item && item.legalBasis !== LEGAL_UNKNOWN ? item.legalBasis : '';

  $('item-dialog').showModal();
  form.elements.name.focus();
}

function readForm(form) {
  const fd = new FormData(form);
  return Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
}

function validate(form, data) {
  clearErrors(form);
  const missing = REQUIRED_FIELDS.filter((f) => !data[f] || !data[f].trim());
  missing.forEach((f) => {
    const input = form.elements[f];
    input.setAttribute('aria-invalid', 'true');
    const msg = document.createElement('span');
    msg.className = 'field-error';
    msg.textContent = '필수 입력 항목입니다.';
    input.insertAdjacentElement('afterend', msg);
  });
  if (missing.length) form.elements[missing[0]].focus();
  return missing.length === 0;
}

function onSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const data = readForm(form);
  if (!validate(form, data)) return;

  if (data.id) updateItem(data.id, data);
  else createItem(data);

  $('item-dialog').close();
  render();
}

// ── 화면 안 확인창 (웹 링크에서는 브라우저 confirm()이 동작하지 않음) ──
let confirmResolve = null;
function askConfirm(message, { detail = '', okText = '확인', danger = false } = {}) {
  if (confirmResolve) closeConfirm(false);
  $('confirm-msg').textContent = message;
  $('confirm-detail').textContent = detail;
  $('confirm-detail').hidden = !detail;
  const ok = $('confirm-ok');
  ok.textContent = okText;
  ok.className = `btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`;
  $('confirm-dialog').showModal();
  ok.focus();
  return new Promise((resolve) => { confirmResolve = resolve; });
}
function closeConfirm(result) {
  const dlg = $('confirm-dialog');
  if (dlg.open) dlg.close();
  const r = confirmResolve;
  confirmResolve = null;
  if (r) r(result);
}

// ── 엑셀 가져오기·내보내기 (F10, F11) ─────────────────
async function importExcelFile(file) {
  if (!Store.canWrite) {
    showNotice('보기 전용이라 엑셀 내용을 적용할 수 없습니다.', 'info');
    return;
  }
  let plan;
  try {
    const table = await ExcelIO.readFile(file);
    plan = buildImportPlan(table, state.items);
  } catch (err) {
    showNotice(`엑셀 파일을 적용하지 못했습니다: ${err.message}`, 'error');
    return;
  }

  const problems = [...plan.errors, ...plan.warnings];
  if (plan.adds.length === 0 && plan.updates.length === 0) {
    showNotice(`'${file.name}'에서 새로 추가하거나 바꿀 내용이 없습니다. (변경 없음 ${plan.unchanged}건)`,
      plan.errors.length ? 'error' : 'info', problems);
    return;
  }

  const summary = [
    `파일: ${file.name} (시트: ${plan.sheetName})`,
    '',
    `추가 ${plan.adds.length}건 · 수정 ${plan.updates.length}건 · 변경 없음 ${plan.unchanged}건`,
    plan.errors.length ? `건너뛴 행 ${plan.errors.length}건` : '',
    plan.warnings.length ? `확인할 내용 ${plan.warnings.length}건 (적용 후 안내에서 볼 수 있음)` : '',
    '',
    '같은 항목명은 엑셀 내용으로 수정하고, 엑셀의 빈 칸은 기존 값을 유지합니다.',
    '엑셀에 없는 기존 항목은 그대로 둡니다.',
  ].filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n');
  if (!(await askConfirm('엑셀 내용을 관리항목에 적용할까요?', { detail: summary, okText: '적용' }))) return;

  const now = new Date().toISOString();
  plan.updates.forEach(({ id, rec }) => {
    const idx = state.items.findIndex((it) => it.id === id);
    if (idx !== -1) state.items[idx] = normalizeItem({ ...state.items[idx], ...rec, updatedAt: now });
  });
  const touched = [];
  plan.updates.forEach(({ id }) => { const it = state.items.find((x) => x.id === id); if (it) touched.push(it); });
  plan.adds.forEach((rec) => {
    const it = normalizeItem({ ...rec, id: newId(), createdAt: now, updatedAt: now });
    state.items.push(it);
    touched.push(it);
  });
  render();
  await Store.commitItems({ upsert: touched });

  const changedNames = [
    ...plan.adds.map((r) => `추가: ${r.name}`),
    ...plan.updates.map((u) => `수정: ${u.rec.name} (${u.changedFields.map((f) => EXCEL_COLUMNS.find((c) => c.field === f).label).join(', ')})`),
  ];
  const tail = [
    plan.errors.length ? `건너뛴 행 ${plan.errors.length}건` : '',
    plan.warnings.length ? `확인할 내용 ${plan.warnings.length}건` : '',
  ].filter(Boolean).join(', ');
  showNotice(
    `엑셀 적용 완료 — 추가 ${plan.adds.length}건, 수정 ${plan.updates.length}건${tail ? `, ${tail}` : ''}`,
    problems.length ? 'info' : 'success',
    [...problems, ...changedNames],
  );
}

function exportExcel() {
  const items = [...state.items].sort((a, b) =>
    CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.name.localeCompare(b.name, 'ko'));
  const blob = ExcelIO.writeXlsx('안전관리대장', EXCEL_COLUMNS, itemsToRows(items));
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  Store.saveFile(`생산팀_안전관리대장_${ymd}.xlsx`, blob);
}

function setupExcel() {
  const input = $('excel-file');
  $('btn-import').addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    if (input.files[0]) importExcelFile(input.files[0]);
    input.value = ''; // 같은 파일을 다시 골라도 동작하도록
  });
  $('btn-export').addEventListener('click', exportExcel);

  // 화면에 파일을 끌어다 놓아도 적용
  let depth = 0;
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
  document.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    depth += 1;
    document.body.classList.add('dragging');
  });
  document.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) document.body.classList.remove('dragging');
  });
  document.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    document.body.classList.remove('dragging');
    const file = e.dataTransfer.files[0];
    if (file) importExcelFile(file);
  });
}

// ── 초기화 ──────────────────────────────────────────
function fillSelect(select, options) {
  select.innerHTML = options.map((v) => `<option value="${v}">${v}</option>`).join('');
}

function setFilter(value) {
  state.filter = value;
  render();
}

function init() {
  const form = $('item-form');
  fillSelect(form.elements.category, CATEGORIES);
  fillSelect(form.elements.cycle, CYCLES);
  fillSelect(form.elements.status, STATUSES);

  $('btn-add').addEventListener('click', () => openForm(null));
  setupExcel();
  $('btn-cancel').addEventListener('click', () => $('item-dialog').close());
  form.addEventListener('submit', onSubmit);

  $('search').addEventListener('input', (e) => {
    state.search = e.target.value;
    render();
  });
  $('filter-status').addEventListener('change', (e) => setFilter(e.target.value));
  fillSelect($('filter-law'), ['전체', ...LAW_FILTERS.map((f) => f.label)]);
  $('filter-law').addEventListener('change', (e) => {
    state.law = e.target.value;
    render();
  });
  document.querySelectorAll('.summary-card').forEach((card) => {
    card.addEventListener('click', () => setFilter(card.dataset.filter));
  });

  $('item-rows').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.closest('tr').dataset.id;
    if (btn.dataset.action === 'edit') openForm(state.items.find((it) => it.id === id));
    if (btn.dataset.action === 'delete') deleteItem(id);
  });

  $('confirm-ok').addEventListener('click', () => closeConfirm(true));
  $('confirm-cancel').addEventListener('click', () => closeConfirm(false));
  $('confirm-dialog').addEventListener('cancel', (e) => { e.preventDefault(); closeConfirm(false); });

  // 다른 탭에서 수정한 내용 반영 (파일로 연 경우만 — 팀 공유는 실시간으로 반영됨)
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY && Store.mode === 'local') {
      state.items = loadItems();
      render();
    }
  });

  render(); // 저장소 연결 전 빈 화면
  Store.start();
}

document.addEventListener('DOMContentLoaded', init);
