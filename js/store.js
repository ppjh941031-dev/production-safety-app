// 저장소 — 두 가지 방식을 같은 함수로 다룬다 (명세 14절)
//   local : index.html 파일을 직접 열었을 때. 이 브라우저의 localStorage에 저장 (예전 방식)
//   team  : claude.ai 링크로 열었을 때. 팀 공유 db에 저장, 동료의 변경이 실시간으로 반영
//   none  : claude.ai 안이지만 팀 데이터를 쓸 수 없을 때 (로그인 안 됨 등) — 읽기 전용 빈 화면
// db 구조: items/<항목id>, completions/<항목id>~<회차키>, meta/team {trackStart}
// 사용하는 전역값: state, normalizeItem, loadItems, writeStorage, render, showNotice (app.js),
//                 pv, renderPeriod, applyTrackStart (period-view.js)

'use strict';

const Store = (() => {
  const s = {
    mode: 'local',
    db: null,
    user: null,
    myId: null,
    canWrite: true,
    loaded: { items: false, completions: false },
    names: new Map(), // userId → 이름 (화면 표시용 캐시, 저장하지 않음)
    downloads: Promise.resolve(null),
  };

  const hasHost = () => !!(window.claude && typeof window.claude.use === 'function');
  const docId = (itemId, key) => `${itemId}~${key}`;

  // ── 시작 ──────────────────────────────────────────
  async function start() {
    if (!hasHost()) {
      s.mode = 'local';
      state.items = loadItems();
      loadLocalCompletions();
      setBadge();
      render();
      return;
    }

    s.mode = 'team';
    s.downloads = window.claude.use('downloads').catch(() => null);
    setBadge('loading');
    showLoading(true);
    const [db, user] = await Promise.all([
      window.claude.use('db').catch(() => null),
      window.claude.use('user').catch(() => null),
    ]);
    if (!db) {
      s.mode = 'none';
      s.canWrite = false;
      applyWriteState();
      showLoading(false);
      setBadge();
      showNotice('팀 데이터에 연결할 수 없습니다. claude.ai에 로그인한 상태로 이 링크를 열어 주세요.', 'error');
      render();
      return;
    }
    s.db = db;
    s.user = user;
    s.myId = user ? await user.id() : null;
    const can = user ? await user.can('data.write') : null;
    s.canWrite = can !== false; // null = 알려주지 않음 → 일단 허용하고 거절되면 읽기 전용
    applyWriteState();
    subscribe();
  }

  function subscribe() {
    const timer = setTimeout(() => {
      if (!s.loaded.items) {
        showNotice('팀 데이터에 아직 연결되지 않았습니다. 네트워크를 확인하세요. 연결되면 자동으로 표시됩니다.', 'error');
      }
    }, 10000);

    s.db.collection('items').onSnapshot((snap) => {
      state.items = snap.docs.map((d) => normalizeItem({ ...d.data(), id: d.id }));
      if (!snap.metadata.fromCache && !s.loaded.items) {
        s.loaded.items = true;
        clearTimeout(timer);
        showLoading(false);
        setBadge();
      }
      render();
    }, (e) => onListenError(e, timer));

    s.db.collection('completions').onSnapshot((snap) => {
      pv.completions = new Map();
      snap.docs.forEach((d) => {
        const r = d.data();
        if (r && r.itemId && r.key && Schedule.parse(r.doneDate)) pv.completions.set(`${r.itemId}|${r.key}`, r);
      });
      s.loaded.completions = true;
      renderPeriod();
    }, (e) => onListenError(e, timer));

    s.db.doc('meta/team').onSnapshot((snap) => {
      const t = snap.exists ? snap.data() : null;
      if (t && Schedule.parse(t.trackStart)) applyTrackStart(t.trackStart);
    }, () => { /* 기록 시작일은 없어도 동작 */ });
  }

  function onListenError(e, timer) {
    clearTimeout(timer);
    showLoading(false);
    if (e && e.code === 'revoked') { s.canWrite = false; applyWriteState(); return; }
    showNotice('팀 데이터 연결이 끊겼습니다. 페이지를 다시 열어 주세요.', 'error');
  }

  // ── 쓰기 ──────────────────────────────────────────
  async function runWrites(tasks) {
    // 문서가 서로 다르므로 4개씩 나눠 보낸다
    const errors = [];
    for (let i = 0; i < tasks.length; i += 4) {
      const res = await Promise.allSettled(tasks.slice(i, i + 4).map((t) => withRetry(t)));
      res.forEach((r) => { if (r.status === 'rejected') errors.push(r.reason); });
    }
    if (errors.length) handleWriteError(errors[0], errors.length);
    return errors.length === 0;
  }

  async function withRetry(fn) {
    try {
      return await fn();
    } catch (e) {
      if (e && e.code === 'unavailable') {
        await new Promise((r) => setTimeout(r, 400 + Math.random() * 800));
        return fn();
      }
      throw e;
    }
  }

  function handleWriteError(e, count) {
    const code = e && e.code;
    if (code === 'invalid_argument' || code === 'not_granted' || code === 'revoked') {
      s.canWrite = false;
      applyWriteState();
      showNotice('이 링크에서는 보기만 할 수 있어 변경 내용이 저장되지 않았습니다. 수정하려면 링크 공유 권한을 "참여자(Contributor)" 이상으로 받아야 합니다.', 'error');
    } else if (code === 'quota_exceeded') {
      showNotice('팀 데이터 저장 공간이 가득 차 저장하지 못했습니다. 오래된 완료 기록이나 항목을 정리해 주세요.', 'error');
    } else {
      showNotice(`저장하지 못한 변경이 ${count}건 있습니다. 잠시 후 다시 시도해 주세요.`, 'error');
    }
  }

  // 관리항목 저장: state.items는 이미 바뀐 상태로 호출한다
  function commitItems({ upsert = [], remove = [] } = {}) {
    if (s.mode === 'local') { writeStorage(state.items); return Promise.resolve(true); }
    if (s.mode !== 'team') return Promise.resolve(false);
    const tasks = [
      ...upsert.map((it) => () => s.db.doc(`items/${it.id}`).set({ ...it, updatedBy: s.myId || '' })),
      ...remove.map((id) => () => s.db.doc(`items/${id}`).delete()),
    ];
    return runWrites(tasks);
  }

  // 완료 기록 저장: pv.completions는 이미 바뀐 상태로 호출한다. remove는 "itemId|key" 목록
  function commitCompletions({ upsert = [], remove = [] } = {}) {
    if (s.mode === 'local') { saveLocalCompletions(); return Promise.resolve(true); }
    if (s.mode !== 'team') return Promise.resolve(false);
    const tasks = [
      ...upsert.map((r) => () => s.db.doc(`completions/${docId(r.itemId, r.key)}`).set(r)),
      ...remove.map((k) => {
        const [itemId, key] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)];
        return () => s.db.doc(`completions/${docId(itemId, key)}`).delete();
      }),
    ];
    return runWrites(tasks);
  }

  function setTrackStart(date) {
    if (s.mode === 'team') return runWrites([() => s.db.doc('meta/team').set({ trackStart: date })]);
    return Promise.resolve(true); // local은 화면 설정에 함께 저장됨
  }

  // ── 로컬 완료 기록 ─────────────────────────────────
  const COMPLETIONS_KEY = 'prodSafety.completions.v1';
  function loadLocalCompletions() {
    pv.completions = new Map();
    try {
      const arr = JSON.parse(localStorage.getItem(COMPLETIONS_KEY) || '[]');
      if (Array.isArray(arr)) {
        arr.filter((r) => r && r.itemId && r.key && Schedule.parse(r.doneDate))
          .forEach((r) => pv.completions.set(`${r.itemId}|${r.key}`, r));
      }
    } catch {
      showNotice('완료 기록을 읽을 수 없어 빈 기록으로 시작합니다.', 'error');
    }
  }
  function saveLocalCompletions() {
    try {
      localStorage.setItem(COMPLETIONS_KEY, JSON.stringify([...pv.completions.values()]));
    } catch {
      showNotice('완료 기록 저장에 실패했습니다. 브라우저 저장 공간을 확인하세요.', 'error');
    }
  }

  // ── 사람 이름 (팀 모드) ─────────────────────────────
  // ids의 이름을 캐시에 채운다. 새로 알게 된 이름이 있으면 true
  async function resolveNames(ids) {
    if (!s.user) return false;
    const want = [...new Set(ids.filter((id) => id && !s.names.has(id)))];
    if (!want.length) return false;
    const ps = await s.user.profiles(want);
    want.forEach((id) => s.names.set(id, (ps[id] && ps[id].name) || ''));
    return true;
  }
  const nameOf = (id) => (id === s.myId ? '나' : s.names.get(id) || '');

  // ── 파일 저장 ──────────────────────────────────────
  async function saveFile(filename, blob) {
    if (!hasHost()) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      return;
    }
    const dl = await s.downloads;
    if (!dl) {
      showNotice('이 화면에서는 파일 저장을 쓸 수 없습니다. 브라우저의 claude.ai에서 열어 주세요.', 'error');
      return;
    }
    try {
      await dl.save({ filename, data: blob });
    } catch (e) {
      const code = e && e.code;
      if (code === 'declined') return;
      if (code === 'host_unavailable') showNotice('이 앱에서는 파일을 저장할 수 없습니다. 컴퓨터의 브라우저에서 열어 주세요.', 'error');
      else if (code === 'rate_limited') showNotice('저장 확인 창이 이미 열려 있습니다. 잠시 후 다시 눌러 주세요.', 'info');
      else showNotice('파일을 저장하지 못했습니다.', 'error');
    }
  }

  // ── 화면 상태 ──────────────────────────────────────
  function applyWriteState() {
    document.body.classList.toggle('readonly', !s.canWrite);
    if (s.mode !== 'team' || s.loaded.items) setBadge();
  }

  function setBadge(phase) {
    const el = document.getElementById('mode-badge');
    if (!el) return;
    const map = {
      local: ['이 PC에만 저장', '이 브라우저에만 저장됩니다. 동료와 함께 쓰려면 claude.ai 링크로 여세요.'],
      team: [s.canWrite ? '팀 공유 · 실시간' : '팀 공유 · 보기 전용', '링크를 받은 동료와 같은 데이터를 함께 봅니다. 변경은 바로 반영됩니다.'],
      none: ['연결 안 됨', '팀 데이터에 연결할 수 없습니다.'],
    };
    const [text, title] = phase === 'loading' ? ['불러오는 중…', '팀 데이터를 불러오는 중입니다.'] : map[s.mode];
    el.textContent = text;
    el.title = title;
    el.dataset.mode = phase === 'loading' ? 'loading' : s.mode;
  }

  function showLoading(on) {
    const el = document.getElementById('loading');
    if (el) el.hidden = !on;
  }

  return {
    start, commitItems, commitCompletions, setTrackStart, saveFile, resolveNames, nameOf,
    get mode() { return s.mode; },
    get canWrite() { return s.canWrite; },
    get myId() { return s.myId; },
  };
})();
