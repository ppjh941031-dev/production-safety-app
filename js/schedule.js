// 관리주기 → 기간별 할 일(회차) 계산 (화면 코드 없음)
//
// 규칙: 회차마다 '기한'이 있고, 기한이 보고 있는 기간(일·월·분기) 안에 있으면 그 기간의 할 일이다.
//   매일   : 그날 (주말 제외 선택 가능)          기한 = 그날
//   매주   : 월~일                              기한 = 일요일
//   매월   : 그달                               기한 = 그달 안의 예정일, 없으면 말일
//   분기   : 1~3월 / 4~6월 / 7~9월 / 10~12월    기한 = 그 분기 안의 예정일, 없으면 분기 말일
//   반기   : 상반기 / 하반기                     기한 = 그 반기 안의 예정일, 없으면 반기 말일
//   매년   : 그해                               기한 = 그해 안의 예정일, 없으면 12월 31일
//   2년    : 기한 = 예정일, 없으면 최근 실시일 + 2년 (둘 다 없으면 일정 없음)
//   수시·기타: 예정일이 있을 때만 그날이 기한 (없으면 일정 없음)

'use strict';

const Schedule = (() => {
  const DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const addMonths = (d, n) => {
    const r = new Date(d.getFullYear(), d.getMonth() + n, 1);
    const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
    return new Date(r.getFullYear(), r.getMonth(), Math.min(d.getDate(), last));
  };
  const monthEnd = (y, m0) => new Date(y, m0 + 1, 0);
  const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
  const WEEKDAY = '일월화수목금토';
  const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;

  function isoWeekKey(monday) {
    const thu = addDays(monday, 3);
    const jan4 = new Date(thu.getFullYear(), 0, 4);
    const week = 1 + Math.round((monday - mondayOf(jan4)) / (7 * DAY));
    return `${thu.getFullYear()}-W${pad(week)}`;
  }

  // ── 보는 기간 ───────────────────────────────────────
  function rangeFor(type, anchor) {
    const a = typeof anchor === 'string' ? parse(anchor) : anchor;
    const y = a.getFullYear();
    if (type === 'day') {
      return { type, start: a, end: a, label: `${y}년 ${a.getMonth() + 1}월 ${a.getDate()}일 (${WEEKDAY[a.getDay()]})`, short: `${a.getMonth() + 1}월 ${a.getDate()}일` };
    }
    if (type === 'month') {
      return { type, start: new Date(y, a.getMonth(), 1), end: monthEnd(y, a.getMonth()), label: `${y}년 ${a.getMonth() + 1}월`, short: `${a.getMonth() + 1}월` };
    }
    const q = Math.floor(a.getMonth() / 3) + 1;
    return { type: 'quarter', start: new Date(y, (q - 1) * 3, 1), end: monthEnd(y, q * 3 - 1), label: `${y}년 ${q}분기 (${(q - 1) * 3 + 1}~${q * 3}월)`, short: `${q}분기` };
  }

  function shiftAnchor(type, anchor, dir) {
    const a = typeof anchor === 'string' ? parse(anchor) : anchor;
    if (type === 'day') return addDays(a, dir);
    if (type === 'month') return new Date(a.getFullYear(), a.getMonth() + dir, 1);
    return new Date(a.getFullYear(), a.getMonth() + 3 * dir, 1);
  }

  // ── 주기별 기간(회차 틀) ─────────────────────────────
  function periods(cycle, s, e) {
    const out = [];
    if (cycle === '매일') {
      for (let d = s; d <= e; d = addDays(d, 1)) out.push({ key: `D:${fmt(d)}`, start: d, end: d, label: String(d.getDate()), weekday: d.getDay() });
    } else if (cycle === '매주') {
      for (let m = mondayOf(s); m <= e; m = addDays(m, 7)) {
        out.push({ key: `W:${isoWeekKey(m)}`, start: m, end: addDays(m, 6), label: `${md(m)}주` });
      }
    } else if (cycle === '매월') {
      for (let d = new Date(s.getFullYear(), s.getMonth(), 1); d <= e; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
        out.push({ key: `M:${d.getFullYear()}-${pad(d.getMonth() + 1)}`, start: d, end: monthEnd(d.getFullYear(), d.getMonth()), label: `${d.getMonth() + 1}월` });
      }
    } else if (cycle === '분기') {
      for (let d = new Date(s.getFullYear(), Math.floor(s.getMonth() / 3) * 3, 1); d <= e; d = new Date(d.getFullYear(), d.getMonth() + 3, 1)) {
        const q = d.getMonth() / 3 + 1;
        out.push({ key: `Q:${d.getFullYear()}-Q${q}`, start: d, end: monthEnd(d.getFullYear(), d.getMonth() + 2), label: `${q}분기` });
      }
    } else if (cycle === '반기') {
      for (let d = new Date(s.getFullYear(), s.getMonth() < 6 ? 0 : 6, 1); d <= e; d = new Date(d.getFullYear(), d.getMonth() + 6, 1)) {
        const h = d.getMonth() === 0 ? 1 : 2;
        out.push({ key: `H:${d.getFullYear()}-H${h}`, start: d, end: monthEnd(d.getFullYear(), d.getMonth() + 5), label: h === 1 ? '상반기' : '하반기' });
      }
    } else if (cycle === '매년') {
      for (let y = s.getFullYear(); y <= e.getFullYear(); y++) {
        out.push({ key: `Y:${y}`, start: new Date(y, 0, 1), end: new Date(y, 11, 31), label: `${y}년` });
      }
    }
    return out;
  }

  const PERIODIC = ['매일', '매주', '매월', '분기', '반기', '매년'];
  const isPeriodic = (cycle) => PERIODIC.includes(cycle);

  // 기간 안의 기한을 가진 회차
  function withDeadline(item, p) {
    const due = parse(item.dueDate);
    const deadline = item.cycle !== '매일' && due && due >= p.start && due <= p.end ? due : p.end;
    return { ...p, deadline };
  }

  // 한 번짜리 회차(2년·수시·기타)
  function singleOccurrence(item) {
    const due = parse(item.dueDate);
    if (item.cycle === '2년') {
      const last = parse(item.lastDoneDate);
      const deadline = due || (last ? addMonths(last, 24) : null);
      if (!deadline) return null;
      return { key: `B:${fmt(deadline)}`, start: addDays(addMonths(deadline, -24), 1), end: deadline, deadline, label: `${md(deadline)} 기한` };
    }
    if (!due) return null;
    return { key: `O:${fmt(due)}`, start: new Date(2000, 0, 1), end: due, deadline: due, label: `${md(due)} 기한` };
  }

  // 기한이 [s, e] 안에 있는 회차 목록
  function occurrences(item, s, e, opts = {}) {
    if (isPeriodic(item.cycle)) {
      return periods(item.cycle, s, e)
        .filter((p) => !(item.cycle === '매일' && !opts.includeWeekends && (p.weekday === 0 || p.weekday === 6)))
        .map((p) => withDeadline(item, p))
        .filter((o) => o.deadline >= s && o.deadline <= e);
    }
    const o = singleOccurrence(item);
    return o && o.deadline >= s && o.deadline <= e ? [o] : [];
  }

  // 그날을 포함하는 진행 중 회차 (일별 보기의 '기간 중 남은 일')
  function activeOccurrence(item, day) {
    if (!isPeriodic(item.cycle) || item.cycle === '매일') return null;
    const p = periods(item.cycle, day, day)[0];
    return p ? withDeadline(item, p) : null;
  }

  // ── 회차 상태 ───────────────────────────────────────
  // done: 기한 안에 완료 / late: 기한 지나 완료 / overdue: 기한 지남·미완료 / open: 지금 해야 함 / upcoming: 아직 시작 전
  function status(occ, rec, today) {
    if (rec) return rec.doneDate > fmt(occ.deadline) ? 'late' : 'done';
    if (occ.deadline < today) return 'overdue';
    if (occ.start > today) return 'upcoming';
    return 'open';
  }

  // 완료 기록 찾기 — 직접 체크한 기록, 없으면 관리항목의 '최근 실시일'이 그 회차 기간 안에 있으면 완료로 본다
  // recordedDates: 이 항목의 직접 기록 실시일 모음 — 최근 실시일이 그 기록에서 온 것이면 추정하지 않는다
  function findRecord(item, occ, completions, recordedDates) {
    const rec = completions.get(`${item.id}|${occ.key}`);
    if (rec) return rec;
    // 수시·기타(한 번짜리)는 기간 시작이 없어 오래전 실시일까지 걸리므로 추정하지 않는다
    if (occ.key.startsWith('O:')) return null;
    if (recordedDates && recordedDates.has(item.lastDoneDate)) return null;
    const last = parse(item.lastDoneDate);
    if (last && last >= occ.start && last <= occ.end) {
      return { itemId: item.id, key: occ.key, doneDate: item.lastDoneDate, derived: true };
    }
    return null;
  }

  // ── 기간 보기 데이터 ─────────────────────────────────
  // items: 관리항목, range: rangeFor(...), completions: Map("itemId|key" → 기록)
  function buildView(items, range, completions, opts = {}) {
    const today = opts.today || parse(fmt(new Date()));
    const recordedDates = new Map(); // itemId → Set(실시일)
    for (const r of completions.values()) {
      if (!recordedDates.has(r.itemId)) recordedDates.set(r.itemId, new Set());
      recordedDates.get(r.itemId).add(r.doneDate);
    }
    const rows = [];
    for (const item of items) {
      const occs = occurrences(item, range.start, range.end, opts).map((o) => ({ ...o, section: 'due' }));
      if (range.type === 'day') {
        const act = activeOccurrence(item, range.start);
        if (act && !occs.some((o) => o.key === act.key)) occs.push({ ...act, section: 'period' });
      }
      if (!occs.length) continue;
      const enriched = occs.map((o) => {
        const rec = findRecord(item, o, completions, recordedDates.get(item.id));
        return { ...o, rec, status: status(o, rec, today) };
      })
        // 기록 시작일 이전에 기한이 끝난 회차는 기록이 없으면 집계하지 않는다 (앱 사용 전 기간)
        .filter((o) => o.rec || !opts.trackStart || o.deadline >= opts.trackStart);
      // 일별 보기의 '기간 중' 회차는 아직 안 했거나 그날 한 것만 보여준다
      const visible = enriched.filter((o) => o.section === 'due' || !o.rec || o.rec.doneDate === fmt(range.start));
      if (!visible.length) continue;
      const done = visible.filter((o) => o.status === 'done' || o.status === 'late').length;
      const overdue = visible.filter((o) => o.status === 'overdue').length;
      const open = visible.filter((o) => o.status === 'open').length;
      const upcoming = visible.filter((o) => o.status === 'upcoming').length;
      // 빨강: 기한 지난 회차 있음 / 노랑: 지금 해야 할 회차 있음 / 초록: 지금까지 할 일은 모두 완료 / 회색: 아직 시작 전
      let light = 'gray';
      if (overdue) light = 'red';
      else if (open) light = 'yellow';
      else if (done) light = 'green';
      rows.push({ item, occs: visible, total: visible.length, done, overdue, open, upcoming, light,
        section: visible.every((o) => o.section === 'period') ? 'period' : 'due' });
    }
    const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
    return {
      range,
      rows,
      totals: { items: rows.length, total: sum('total'), done: sum('done'), overdue: sum('overdue'), open: sum('open'), upcoming: sum('upcoming') },
    };
  }

  return { fmt, parse, addDays, rangeFor, shiftAnchor, occurrences, activeOccurrence, status, buildView, isoWeekKey, md, PERIODIC };
})();
