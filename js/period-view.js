// 기간별 점검 화면 (F12) — 일·월·분기에 해야 할 일과 회차별 완료 기록
// 사용하는 전역값: state, render, escapeHtml, showNotice, askConfirm, $ (app.js), Schedule, ExcelIO, Store

'use strict';

const SETTINGS_KEY = 'prodSafety.settings.v1';
const CHIP_LIMIT = 31; // 회차가 이보다 많으면 칸 대신 진행 막대로 표시

const CYCLE_ORDER = ['매일', '매주', '매월', '분기', '반기', '매년', '2년', '수시', '기타'];
const STATUS_TEXT = { done: '완료', late: '늦게 완료', open: '해야 함', overdue: '기한 지남', upcoming: '예정' };

const pv = {
  tab: 'list',
  type: 'month',
  anchor: null, // Date
  owner: '전체',
  undoneOnly: false,
  includeWeekends: false,
  trackStart: '',
  completions: new Map(), // "itemId|회차키" → { itemId, key, doneDate, memo, recordedAt }
  occIndex: new Map(), // 마지막 화면의 회차 (클릭 처리용)
  dialogTarget: null,
};

const todayDate = () => Schedule.parse(Schedule.fmt(new Date()));

// ── 저장 ────────────────────────────────────────────
function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch { saved = {}; }
  pv.tab = saved.tab === 'period' ? 'period' : 'list';
  pv.type = ['day', 'month', 'quarter'].includes(saved.type) ? saved.type : 'month';
  pv.includeWeekends = !!saved.includeWeekends;
  pv.undoneOnly = !!saved.undoneOnly;
  pv.owner = typeof saved.owner === 'string' ? saved.owner : '전체';
  pv.trackStart = Schedule.parse(saved.trackStart) ? saved.trackStart : Schedule.fmt(new Date());
  if (!saved.trackStart) saveSettings(); // 처음 연 날을 기록 시작일로 고정
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      tab: pv.tab, type: pv.type, includeWeekends: pv.includeWeekends,
      undoneOnly: pv.undoneOnly, owner: pv.owner, trackStart: pv.trackStart,
    }));
  } catch { /* 저장 불가 — 화면 설정만 유지되지 않음 */ }
}

// 관리항목 삭제 시 그 항목의 완료 기록도 지운다 (app.js deleteItem에서 호출)
function onItemDeleted(itemId) {
  const keys = [...pv.completions.keys()].filter((k) => k.startsWith(`${itemId}|`));
  keys.forEach((k) => pv.completions.delete(k));
  if (keys.length) Store.commitCompletions({ remove: keys });
}

// 팀 공유의 기록 시작일이 바뀌었을 때 (store.js에서 호출)
function applyTrackStart(date) {
  if (pv.trackStart === date) return;
  pv.trackStart = date;
  saveSettings();
  renderPeriod();
}

// ── 완료 기록 / 취소 ─────────────────────────────────
function recordDone(item, occ, doneDate, memo) {
  const rec = {
    itemId: item.id, key: occ.key, doneDate, memo: memo.trim(),
    recordedAt: new Date().toISOString(), by: Store.myId || '',
  };
  pv.completions.set(`${item.id}|${occ.key}`, rec);
  Store.commitCompletions({ upsert: [rec] });
  if (!item.lastDoneDate || doneDate > item.lastDoneDate) {
    item.lastDoneDate = doneDate;
    item.updatedAt = new Date().toISOString();
    Store.commitItems({ upsert: [item] });
  }
  render();
}

function removeDone(item, occ) {
  const k = `${item.id}|${occ.key}`;
  const rec = pv.completions.get(k);
  if (!rec) return;
  pv.completions.delete(k);
  Store.commitCompletions({ remove: [k] });
  if (item.lastDoneDate === rec.doneDate) {
    // 최근 실시일을 남은 기록 중 가장 늦은 날로 되돌린다
    const rest = [...pv.completions.values()].filter((r) => r.itemId === item.id).map((r) => r.doneDate).sort();
    item.lastDoneDate = rest.length ? rest[rest.length - 1] : '';
    item.updatedAt = new Date().toISOString();
    Store.commitItems({ upsert: [item] });
  }
  render();
}

// ── 화면 ────────────────────────────────────────────
function setTab(tab) {
  pv.tab = tab;
  saveSettings();
  $('tab-list').hidden = tab !== 'list';
  $('tab-period').hidden = tab !== 'period';
  document.querySelectorAll('.tab').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  renderPeriod();
}

function chipHtml(item, o, today) {
  const isToday = Schedule.fmt(o.deadline) === Schedule.fmt(today) && o.key.startsWith('D:');
  const parts = [`${o.label}`, `기한 ${Schedule.md(o.deadline)}`, STATUS_TEXT[o.status]];
  if (o.rec) parts.push(`실시 ${o.rec.doneDate}${o.rec.derived ? ' (최근 실시일 기준)' : ''}`);
  if (o.rec && o.rec.by && Store.nameOf(o.rec.by)) parts.push(`기록 ${Store.nameOf(o.rec.by)}`);
  if (o.rec && o.rec.memo) parts.push(o.rec.memo);
  const label = o.key.startsWith('D:') ? o.label : (pv.type === 'day' && o.section === 'period' ? `${o.label} · ${Schedule.md(o.deadline)}까지` : o.label);
  return `<button type="button" class="chip chip-${o.status}${isToday ? ' chip-today' : ''}"
    data-k="${escapeHtml(`${item.id}|${o.key}`)}" title="${escapeHtml(parts.join(' · '))}"
    ${o.status === 'upcoming' ? 'disabled' : ''}>${escapeHtml(label)}</button>`;
}

function rowHtml2(row, today) {
  const { item } = row;
  const meta = [item.category, item.cycle, item.owner || '담당자 미지정'].map(escapeHtml).join(' · ');
  const legal = item.legalUrl
    ? `<a class="legal-link" href="${escapeHtml(item.legalUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.legalBasis)} ↗</a>`
    : `<span class="${item.legalBasis === LEGAL_UNKNOWN ? 'legal-unknown' : ''}">${escapeHtml(item.legalBasis)}</span>`;
  let chips;
  if (row.occs.length > CHIP_LIMIT) {
    const pct = Math.round((row.done / row.total) * 100);
    chips = `<div class="mini-progress" title="완료 ${row.done}/${row.total}"><span style="width:${pct}%"></span></div>
      <span class="muted small">회차가 많아 일별·월별 보기에서 체크합니다${row.overdue ? ` · 기한 지남 ${row.overdue}회` : ''}</span>`;
  } else {
    chips = row.occs.map((o) => chipHtml(item, o, today)).join('');
  }
  return `<div class="prow" data-id="${escapeHtml(item.id)}">
    <div class="prow-main">
      <i class="light light-${row.light}" title="${{ green: '지금까지 할 일 모두 완료', red: '기한 지난 회차 있음', gray: '아직 시작 전', yellow: '지금 해야 할 회차 있음' }[row.light]}"></i>
      <div class="prow-text">
        <strong>${escapeHtml(item.name)}</strong>
        <div class="prow-meta">${meta}</div>
        <div class="prow-legal">${legal}</div>
      </div>
    </div>
    <div class="prow-chips">${chips}</div>
    <div class="prow-count"><strong>${row.done}</strong>/${row.total}<span class="muted small">완료</span></div>
  </div>`;
}

function groupRows(rows) {
  if (pv.type === 'day') {
    return [
      { title: '오늘 할 일', hint: '기한이 오늘인 회차', rows: rows.filter((r) => r.section === 'due') },
      { title: '기간 중 남은 일', hint: '이번 주·이번 달·이번 분기 안에 해야 하는 회차', rows: rows.filter((r) => r.section === 'period') },
    ];
  }
  return CYCLE_ORDER.map((c) => ({ title: c, hint: '', rows: rows.filter((r) => r.item.cycle === c) }));
}

function currentView() {
  const range = Schedule.rangeFor(pv.type, pv.anchor);
  const items = state.items.filter((it) => pv.owner === '전체' || (pv.owner === '(미지정)' ? !it.owner : it.owner === pv.owner));
  const view = Schedule.buildView(items, range, pv.completions, {
    includeWeekends: pv.includeWeekends,
    trackStart: Schedule.parse(pv.trackStart),
    today: todayDate(),
  });
  return view;
}

function renderPeriod() {
  if (pv.tab !== 'period' || !pv.anchor) return;
  const today = todayDate();

  // 담당자 목록은 항목이 바뀔 수 있으므로 매번 갱신
  const owners = [...new Set(state.items.map((it) => it.owner).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  const ownerOpts = ['전체', ...owners, ...(state.items.some((it) => !it.owner) ? ['(미지정)'] : [])];
  if (!ownerOpts.includes(pv.owner)) pv.owner = '전체';
  $('period-owner').innerHTML = ownerOpts.map((o) => `<option${o === pv.owner ? ' selected' : ''}>${escapeHtml(o)}</option>`).join('');
  $('period-undone').checked = pv.undoneOnly;
  $('period-weekends').checked = pv.includeWeekends;
  $('period-trackstart').value = pv.trackStart;
  document.querySelectorAll('.seg').forEach((b) => {
    const on = b.dataset.period === pv.type;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });

  const view = currentView();
  const { range, totals } = view;
  $('period-label').textContent = range.label;

  const rate = totals.total ? Math.round((totals.done / totals.total) * 100) : 0;
  const remain = totals.open + totals.upcoming;
  const when = pv.type === 'day' ? range.short : range.label;
  $('period-summary').innerHTML = totals.items === 0
    ? `<p class="ps-lead">${escapeHtml(when)}에 해야 할 항목이 없습니다.</p>`
    : `<p class="ps-lead"><strong>${escapeHtml(when)}</strong>에 해야 할 항목 <strong>${totals.items}개</strong>, 점검 회차 <strong>${totals.total}회</strong> 중 <strong>${totals.done}회 완료 (${rate}%)</strong></p>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${rate}"><span style="width:${rate}%"></span></div>
      <div class="ps-stats">
        <span class="ps-stat"><i class="light light-green"></i>완료 <strong>${totals.done}</strong></span>
        <span class="ps-stat"><i class="light light-red"></i>기한 지남 <strong>${totals.overdue}</strong></span>
        <span class="ps-stat"><i class="light light-yellow"></i>지금 해야 함 <strong>${totals.open}</strong></span>
        <span class="ps-stat"><i class="light light-gray"></i>예정 <strong>${totals.upcoming}</strong></span>
        <span class="muted small">남은 회차 ${remain}회</span>
      </div>`;

  pv.occIndex = new Map();
  view.rows.forEach((r) => r.occs.forEach((o) => pv.occIndex.set(`${r.item.id}|${o.key}`, { item: r.item, occ: o })));

  const rows = pv.undoneOnly ? view.rows.filter((r) => r.done < r.total) : view.rows;
  const html = groupRows(rows).filter((g) => g.rows.length).map((g) => `
    <section class="pgroup">
      <h3>${escapeHtml(g.title)} <span class="muted small">${g.rows.length}개 항목${g.hint ? ` · ${escapeHtml(g.hint)}` : ''}</span></h3>
      ${g.rows.map((r) => rowHtml2(r, today)).join('')}
    </section>`).join('');
  // 일정을 계산할 수 없는 항목(수시·기타·2년인데 예정일·최근 실시일 없음) 안내
  const unscheduled = state.items.filter((it) => !Schedule.PERIODIC.includes(it.cycle)
    && !it.dueDate && !(it.cycle === '2년' && it.lastDoneDate));
  const note = unscheduled.length
    ? `<p class="muted small period-note">수시·기타·2년 항목 중 ${unscheduled.length}개는 예정일이 없어 기간별 점검에 나오지 않습니다. 관리항목에서 예정일을 넣으면 그 기간에 표시됩니다.
        <span title="${escapeHtml(unscheduled.map((it) => it.name).join(', '))}">(항목 보기)</span></p>`
    : '';
  const byIds = [...new Set(view.rows.flatMap((r) => r.occs.map((o) => o.rec && o.rec.by).filter(Boolean)))];
  if (byIds.length) Store.resolveNames(byIds).then((changed) => { if (changed) renderPeriod(); });
  $('period-trackstart').disabled = !Store.canWrite;
  $('period-list').innerHTML = (html || `<p class="empty">${pv.undoneOnly ? '미완료 항목이 없습니다. 모두 완료했습니다.' : '이 기간에 해야 할 항목이 없습니다.'}</p>`) + note;
}

// ── 완료 기록 창 ─────────────────────────────────────
function openDoneDialog(item, occ) {
  const form = $('done-form');
  form.reset();
  form.querySelectorAll('.field-error').forEach((el) => el.remove());
  pv.dialogTarget = { item, occ };
  const today = Schedule.fmt(new Date());
  const rec = occ.rec;
  $('done-title').textContent = rec ? '완료 기록 보기' : '완료 기록';
  const occName = occ.key.startsWith('D:') ? `${Schedule.md(occ.deadline)} 점검` : `${occ.label} 회차`;
  $('done-info').innerHTML = `<strong>${escapeHtml(item.name)}</strong><br>${escapeHtml(occName)} · 기한 ${escapeHtml(Schedule.fmt(occ.deadline))} · ${escapeHtml(STATUS_TEXT[occ.status])}`;
  const dateInput = form.elements.doneDate;
  dateInput.max = today;
  dateInput.min = occ.key.startsWith('O:') ? '' : Schedule.fmt(occ.start);
  dateInput.value = rec ? rec.doneDate : '';
  form.elements.memo.value = rec && rec.memo ? rec.memo : '';

  const derived = !!(rec && rec.derived);
  $('done-derived').hidden = !derived;
  $('done-derived').textContent = derived
    ? `관리항목의 '최근 실시일'(${rec.doneDate})로 완료 처리된 회차입니다. 바꾸려면 관리항목 탭에서 최근 실시일을 고치세요.`
    : '';
  if (rec && !derived && rec.by) {
    const who = Store.nameOf(rec.by) || '팀원';
    $('done-info').insertAdjacentHTML('beforeend', `<br><span class="muted small">기록: ${escapeHtml(who)} · ${escapeHtml((rec.recordedAt || '').slice(0, 10))}</span>`);
  }
  const locked = derived || !Store.canWrite;
  dateInput.disabled = locked;
  form.elements.memo.disabled = locked;
  $('done-save').hidden = locked;
  $('done-remove').hidden = !rec || locked;
  $('done-dialog').showModal();
  if (!locked) dateInput.focus();
}

function onDoneSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const { item, occ } = pv.dialogTarget || {};
  if (!item) return;
  const date = form.elements.doneDate.value;
  const input = form.elements.doneDate;
  form.querySelectorAll('.field-error').forEach((el) => el.remove());
  let msg = '';
  if (!Schedule.parse(date)) msg = '실시일을 입력하세요.';
  else if (date > Schedule.fmt(new Date())) msg = '미래 날짜는 입력할 수 없습니다.';
  else if (input.min && date < input.min) msg = `이 회차 기간(${input.min} 이후)의 날짜를 입력하세요.`;
  if (msg) {
    const span = document.createElement('span');
    span.className = 'field-error';
    span.textContent = msg;
    input.insertAdjacentElement('afterend', span);
    input.focus();
    return;
  }
  recordDone(item, occ, date, form.elements.memo.value);
  $('done-dialog').close();
}

function onChipClick(e) {
  const chip = e.target.closest('.chip[data-k]');
  if (!chip || chip.disabled) return;
  const hit = pv.occIndex.get(chip.dataset.k);
  if (!hit) return;
  const { item, occ } = hit;
  const live = state.items.find((it) => it.id === item.id);
  if (!live) return;
  if (occ.rec) { openDoneDialog(live, occ); return; }
  if (!Store.canWrite) { showNotice('보기 전용이라 완료를 기록할 수 없습니다.', 'info'); return; }
  if (occ.status === 'open') {
    // 지금 기간의 회차는 한 번 누르면 오늘 날짜로 완료
    recordDone(live, occ, Schedule.fmt(new Date()), '');
    return;
  }
  if (occ.status === 'overdue') openDoneDialog(live, occ); // 지난 회차는 실제 실시일을 입력받는다
}

// ── 엑셀 보고서 ──────────────────────────────────────
function exportPeriod() {
  const view = currentView();
  const headers = [
    { label: '항목명', width: 32 }, { label: '분류', width: 11 }, { label: '관리주기', width: 9 },
    { label: '담당자', width: 12 }, { label: '해야 할 회차', width: 11 }, { label: '완료', width: 7 },
    { label: '기한 지남', width: 9 }, { label: '남음', width: 7 }, { label: '완료율', width: 8 },
    { label: '미완료 회차 (기한)', width: 40 }, { label: '최근 실시일', width: 12 }, { label: '법적근거', width: 44 },
  ];
  const ordered = [...view.rows].sort((a, b) =>
    CYCLE_ORDER.indexOf(a.item.cycle) - CYCLE_ORDER.indexOf(b.item.cycle) || a.item.name.localeCompare(b.item.name, 'ko'));
  const rows = ordered.map((r) => {
    const undone = r.occs.filter((o) => !o.rec)
      .map((o) => (o.key.startsWith('D:') ? Schedule.md(o.deadline) : `${o.label}(${Schedule.md(o.deadline)})`));
    return [
      r.item.name, r.item.category, r.item.cycle, r.item.owner || '',
      String(r.total), String(r.done), String(r.overdue), String(r.open + r.upcoming),
      `${Math.round((r.done / r.total) * 100)}%`,
      undone.length > 12 ? `${undone.slice(0, 12).join(', ')} 외 ${undone.length - 12}회` : undone.join(', '),
      r.item.lastDoneDate || '', r.item.legalBasis,
    ];
  });
  const t = view.totals;
  rows.push(['합계', '', '', '', String(t.total), String(t.done), String(t.overdue), String(t.open + t.upcoming),
    t.total ? `${Math.round((t.done / t.total) * 100)}%` : '0%', '', '', '']);
  const name = view.range.label.replace(/[\\/?*[\]:]/g, '').slice(0, 31);
  const blob = ExcelIO.writeXlsx(name, headers, rows);
  Store.saveFile(`생산팀_기간별점검_${view.range.label.replace(/[\s()~]/g, '')}${pv.owner !== '전체' ? `_${pv.owner}` : ''}.xlsx`, blob);
}

// ── 초기화 ──────────────────────────────────────────
function initPeriodView() {
  loadSettings();
  pv.anchor = todayDate();

  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  document.querySelectorAll('.seg').forEach((b) => b.addEventListener('click', () => {
    pv.type = b.dataset.period;
    saveSettings();
    renderPeriod();
  }));
  $('period-prev').addEventListener('click', () => { pv.anchor = Schedule.shiftAnchor(pv.type, pv.anchor, -1); renderPeriod(); });
  $('period-next').addEventListener('click', () => { pv.anchor = Schedule.shiftAnchor(pv.type, pv.anchor, 1); renderPeriod(); });
  $('period-today').addEventListener('click', () => { pv.anchor = todayDate(); renderPeriod(); });
  $('period-owner').addEventListener('change', (e) => { pv.owner = e.target.value; saveSettings(); renderPeriod(); });
  $('period-undone').addEventListener('change', (e) => { pv.undoneOnly = e.target.checked; saveSettings(); renderPeriod(); });
  $('period-weekends').addEventListener('change', (e) => { pv.includeWeekends = e.target.checked; saveSettings(); renderPeriod(); });
  $('period-trackstart').addEventListener('change', (e) => {
    if (Schedule.parse(e.target.value)) {
      pv.trackStart = e.target.value;
      saveSettings();
      Store.setTrackStart(pv.trackStart); // 팀 공유면 모두에게 같은 기록 시작일
    }
    renderPeriod();
  });
  $('period-export').addEventListener('click', exportPeriod);
  $('period-list').addEventListener('click', onChipClick);

  $('done-form').addEventListener('submit', onDoneSubmit);
  $('done-close').addEventListener('click', () => $('done-dialog').close());
  $('done-remove').addEventListener('click', async () => {
    const { item, occ } = pv.dialogTarget || {};
    if (!item) return;
    const occName = occ.key.startsWith('D:') ? `${Schedule.md(occ.deadline)} 점검` : `${occ.label} 회차`;
    $('done-dialog').close();
    const ok = await askConfirm(`'${item.name}' ${occName}의 완료 기록을 취소할까요?`, { okText: '완료 취소', danger: true });
    if (ok) removeDone(item, occ);
  });

  setTab(pv.tab);
}

document.addEventListener('DOMContentLoaded', initPeriodView);
