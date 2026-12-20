'use strict';

/* ════════════════════════════════════════════
   데이터 · 상태
   ════════════════════════════════════════════ */
const STORE_KEY = 'tongdok.v1';
const APP_VERSION = '1.2';
const TOTAL = BOOKS.reduce((s, b) => s + b[1], 0); // 1,189장
const OT_COUNT = 39;
const OT_TOTAL = BOOKS.slice(0, OT_COUNT).reduce((s, b) => s + b[1], 0);
const NT_TOTAL = TOTAL - OT_TOTAL;

// 권 분류: [이름, 시작 권, 끝 권]
const GROUPS = {
  ot: [['모세오경', 1, 5], ['역사서', 6, 17], ['시가서', 18, 22], ['대선지서', 23, 27], ['소선지서', 28, 39]],
  nt: [['복음서', 40, 43], ['역사서', 44, 44], ['바울서신', 45, 57], ['일반서신', 58, 65], ['예언서', 66, 66]],
};
const GROUP_COLORS = ['#4F9578', '#5B8FC9', '#D07FA0', '#D99A4E', '#8C7BC8'];
const LINE_HEIGHTS = { tight: 1.7, normal: 1.9, wide: 2.15 };
const PAPERS = [['default', '기본', ''], ['paper', '종이', '#F7F0E1'], ['sepia', '세피아', '#EADBC0'], ['night', '밤', '#0E0E0D']];

const today = () => toISO(new Date());
function toISO(d) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
function fmtDate(iso, short) {
  const [y, m, d] = iso.split('-').map(Number);
  return short ? `${m}월 ${d}일` : `${y}. ${m}. ${d}.`;
}
function daysBetween(a, b) {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}
function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return toISO(new Date(y, m - 1, d + n));
}

function defaultState() {
  return {
    startDate: null,       // 첫 체크 때 정함
    checked: {},           // "책번호:장" → 체크한 날짜
    completed: 0,          // 완료한 통독 횟수
    history: [],           // [{ start, end }]
    log: {},               // 날짜 → 그날 체크한 장 수 (통독이 바뀌어도 유지)
    lastRead: { b: 1, c: 1 },
    settings: { theme: 'system', style: 'garden', styleChosen: false, fontSize: 19, font: 'serif', lineHeight: 'normal', paper: 'default', name: '', autoNext: true },
  };
}
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY));
    if (!raw) return defaultState();
    const d = defaultState();
    const s = { ...d, ...raw, settings: { ...d.settings, ...(raw.settings || {}) } };
    if (!s.settings.styleChosen) s.settings.style = 'garden'; // 사용자가 직접 고르기 전엔 기본 스타일
    if (!raw.log) { // 이전 버전 기록에서 날짜별 기록 만들기
      for (const day of Object.values(s.checked)) s.log[day] = (s.log[day] || 0) + 1;
    }
    if (!Object.keys(s.checked).length && !raw.log) s.startDate = null;
    return s;
  } catch { return defaultState(); }
}
let S = load();
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch { /* 저장 공간 없음 */ } }

const key = (b, c) => `${b}:${c}`;
const isChecked = (b, c) => !!S.checked[key(b, c)];
const doneCount = () => Object.keys(S.checked).length;
function bookDone(b) {
  let n = 0;
  for (let c = 1; c <= BOOKS[b - 1][1]; c++) if (S.checked[key(b, c)]) n++;
  return n;
}
function rangeDone(from, to) {
  let n = 0;
  for (let b = from; b <= to; b++) n += bookDone(b);
  return n;
}
function rangeTotal(from, to) {
  let n = 0;
  for (let b = from; b <= to; b++) n += BOOKS[b - 1][1];
  return n;
}

/** 체크 상태를 바꾸는 유일한 통로. list: [[b,c],...] */
function applyChecks(list, on) {
  const wasEmpty = doneCount() === 0;
  const t = today();
  let changed = 0;
  for (const [b, c] of list) {
    const k = key(b, c);
    if (on && !S.checked[k]) { S.checked[k] = t; S.log[t] = (S.log[t] || 0) + 1; changed++; }
    else if (!on && S.checked[k]) {
      const d = S.checked[k];
      delete S.checked[k];
      if (S.log[d]) { S.log[d]--; if (!S.log[d]) delete S.log[d]; }
      changed++;
    }
  }
  if (!changed) return;
  if (on && !S.startDate) S.startDate = t;
  save();
  if (on && doneCount() === TOTAL) setTimeout(autoFinish, 450);
  else if (on && wasEmpty) setTimeout(askStart, 350);
}

function askStart() {
  dialog({
    icon: ICON.flag,
    title: `${S.completed + 1}독째 통독을 시작할까요?`,
    text: '첫 장을 체크했어요.\n오늘을 시작일로 할까요? 다른 날로 바꿀 수도 있어요.',
    html: `<input type="date" value="${S.startDate || today()}" max="${today()}">`,
    ok: '이 날짜로 시작',
    cancel: false,
    dismissable: false,
    onOk: dlg => {
      const v = $('input', dlg).value || today();
      S.startDate = v > today() ? today() : v;
      save(); render(); toast('통독을 시작했어요');
    },
  });
}

function autoFinish() {
  if (doneCount() !== TOTAL) return;
  const start = S.startDate || today();
  const days = daysBetween(start, today()) + 1;
  S.history.push({ start, end: today() });
  S.completed += 1;
  S.checked = {};
  S.startDate = null;
  save();
  confetti();
  dialog({
    icon: '🎉', iconClass: 'gold',
    title: `${S.completed}독 완료!`,
    text: `${fmtDate(start)}부터 ${days}일 동안\n1,189장을 모두 읽었어요.\n\n체크는 비워졌고, 다음 장을 체크하면\n${S.completed + 1}독째가 시작돼요.`,
    ok: '확인', cancel: false,
    onOk: () => render(),
  });
  render();
}

/* ════════════════════════════════════════════
   유틸
   ════════════════════════════════════════════ */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => el.querySelectorAll(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = n => n.toLocaleString('ko-KR');
const pct = (n, t) => (t ? (n / t) * 100 : 0);
const pctText = (n, t) => {
  const p = pct(n, t);
  if (p === 0 || p === 100) return String(p);
  return p < 10 ? p.toFixed(1) : String(Math.floor(p * 10) / 10);
};
function haptic() { if (navigator.vibrate) navigator.vibrate(8); }

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

function confetti() {
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#2E5B4F', '#B48B45', '#E9CF9E', '#7DB4A0', '#D9A066'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = Math.random() * 0.6 + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3600);
}

const ICON = {
  chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7.5 7.5L12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5C7 18 10 18.5 12 20c2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5V20"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
  reset: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/></svg>',
};

function miniRing(n, t) {
  const R = 12, C = 2 * Math.PI * R, full = n === t && t > 0;
  return `<span class="mring ${full ? 'full' : ''}"><svg viewBox="0 0 30 30"><circle class="t" cx="15" cy="15" r="${R}"/>${full ? '' : `<circle class="v" cx="15" cy="15" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - (t ? n / t : 0))}"/>`}</svg><span class="ok">${ICON.check}</span></span>`;
}

/* ════════════════════════════════════════════
   시트 · 다이얼로그
   ════════════════════════════════════════════ */
let overlayOnDismiss = null;
function closeOverlay() {
  $('#sheet-root').innerHTML = '';
  const f = overlayOnDismiss; overlayOnDismiss = null;
  if (f) f();
}

function openSheet(title, bodyHTML, onMount, sub) {
  overlayOnDismiss = null;
  const root = $('#sheet-root');
  root.innerHTML = `
    <div class="scrim"></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="grab"></div>
      <div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="닫기">${ICON.close}</button></div>
      <div class="sheet-body">${sub ? `<div class="sheet-sub">${sub}</div>` : ''}${bodyHTML}</div>
    </div>`;
  $('.scrim', root).onclick = closeOverlay;
  $('[data-close]', root).onclick = closeOverlay;
  onMount && onMount($('.sheet', root));
}

/** opts: { icon, title, text, html, ok, cancel, danger, dismissable, onOk(dialogEl) } */
function dialog(opts) {
  overlayOnDismiss = null;
  const root = $('#sheet-root');
  root.innerHTML = `
    <div class="scrim"></div>
    <div class="dialog" role="alertdialog" aria-modal="true">
      ${opts.icon ? `<div class="badge-ico ${opts.iconClass || ''}">${opts.icon}</div>` : ''}
      <h3>${esc(opts.title)}</h3>
      ${opts.text ? `<p>${esc(opts.text)}</p>` : ''}
      ${opts.html || ''}
      <div class="btns ${opts.cancel === false ? 'one' : ''}">
        ${opts.cancel === false ? '' : `<button class="btn ghost" data-cancel>${esc(opts.cancel || '취소')}</button>`}
        <button class="btn ${opts.danger ? 'danger' : 'primary'}" data-ok>${esc(opts.ok || '확인')}</button>
      </div>
    </div>`;
  const dlg = $('.dialog', root);
  if (opts.dismissable !== false) $('.scrim', root).onclick = closeOverlay;
  const c = $('[data-cancel]', root);
  if (c) c.onclick = closeOverlay;
  $('[data-ok]', root).onclick = () => {
    if (opts.onOk && opts.onOk(dlg) === false) return;
    $('#sheet-root').innerHTML = '';
  };
}

/* ════════════════════════════════════════════
   라우팅
   ════════════════════════════════════════════ */
let tab = 'check';
const ui = { testament: 'ot' };

function go(t) {
  tab = t;
  $$('.tab').forEach(el => {
    const on = el.dataset.tab === t;
    el.classList.toggle('active', on);
    el.setAttribute('aria-selected', on);
  });
  $('#sheet-root').innerHTML = '';
  document.body.classList.toggle('reading', t === 'read');
  document.body.classList.remove('immersive');
  render(true);
  if (t !== 'read') window.scrollTo(0, 0);
}
function render(animate) {
  const v = $('#view');
  v.classList.toggle('enter', !!animate);
  ({ check: renderCheck, read: renderRead, progress: renderProgress, settings: renderSettings })[tab]();
}
$$('.tab').forEach(el => (el.onclick = () => (tab === el.dataset.tab ? window.scrollTo({ top: 0, behavior: 'smooth' }) : go(el.dataset.tab))));

function headerDate() {
  const d = new Date();
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
}

/** 다음에 읽을 장: 마지막으로 읽던 곳부터 체크 안 된 첫 장 */
function nextToRead() {
  let { b, c } = S.lastRead;
  for (let i = 0; i < TOTAL; i++) {
    if (!isChecked(b, c)) return { b, c };
    const n = stepChapter(b, c, 1) || { b: 1, c: 1 };
    b = n.b; c = n.c;
  }
  return S.lastRead;
}

function heroCard() {
  const done = doneCount();
  const nx = nextToRead();
  const started = !!S.startDate;
  return `
    <section class="hero-card">
      <div class="top"><span class="round">${S.completed + 1}독째</span><span>${started ? `${fmtDate(S.startDate)} 시작 · ${daysBetween(S.startDate, today()) + 1}일째` : '시작 전'}</span></div>
      <div class="big num">${pctText(done, TOTAL)}<small>%</small></div>
      <div class="sub num">${fmtN(done)} / ${fmtN(TOTAL)}장 읽음</div>
      <div class="hbar"><i style="width:${pct(done, TOTAL)}%"></i></div>
      <button class="continue" data-continue>
        <b><span>${started ? '이어 읽기' : '첫 장 읽기'}</span>${BOOKS[nx.b - 1][0]} ${nx.c}장</b>${ICON.right}
      </button>
    </section>`;
}

/* ════════════════════════════════════════════
   1) 장 체크
   ════════════════════════════════════════════ */
function renderCheck() {
  const t = ui.testament;
  const ot = t === 'ot';

  const groups = GROUPS[t].map(([gname, from, to], gi) => {
    let rows = '';
    for (let b = from; b <= to; b++) {
      const [name, chs] = BOOKS[b - 1];
      const n = bookDone(b);
      rows += `<button class="book-row ${n === chs ? 'done' : ''}" data-b="${b}">
          ${miniRing(n, chs)}<span class="name">${name}</span><span class="count num">${n === chs ? '완료' : `${n} / ${chs}`}</span>${ICON.chev}
        </button>`;
    }
    return `<div class="section-label"><b><span class="gdot" style="background:${GROUP_COLORS[gi]}"></span>${gname}</b><span class="num">${rangeDone(from, to)} / ${rangeTotal(from, to)}장</span></div>
      <div class="card group-card" data-g="${gi}">${rows}</div>`;
  }).join('');

  $('#view').innerHTML = `
    <header class="page-head"><div><div class="eyebrow">${headerDate()}</div><h1 class="title">성경 통독</h1></div></header>
    ${heroCard()}
    <div class="seg" role="tablist" data-on="${t}">
      <button data-t="ot" class="${ot ? 'on' : ''}">구약 <span class="num">${rangeDone(1, OT_COUNT)}/${OT_TOTAL}</span></button>
      <button data-t="nt" class="${!ot ? 'on' : ''}">신약 <span class="num">${rangeDone(OT_COUNT + 1, 66)}/${NT_TOTAL}</span></button>
    </div>
    <div class="book-groups">${groups}</div>`;

  $('[data-continue]').onclick = () => {
    const nx = nextToRead();
    if (nx.b !== S.lastRead.b || nx.c !== S.lastRead.c) S.lastRead = nx;
    save(); go('read');
  };
  $$('.seg button').forEach(el => (el.onclick = () => {
    if (ui.testament === el.dataset.t) return;
    ui.testament = el.dataset.t;
    renderCheck();
  }));
  $('.book-groups').onclick = e => {
    const row = e.target.closest('.book-row');
    if (row) openChapterSheet(+row.dataset.b);
  };
}

function openChapterSheet(b) {
  const [name, chs] = BOOKS[b - 1];
  const draw = sheet => {
    const n = bookDone(b);
    $('.sheet-sub', sheet).textContent = n === chs ? `${chs}장 모두 읽었어요` : `${chs}장 중 ${n}장 읽음 · 눌러서 체크`;
    $('[data-all]', sheet).textContent = n === chs ? '전체 해제' : '전체 체크';
  };
  let g = '';
  for (let c = 1; c <= chs; c++) g += `<button class="ch num ${isChecked(b, c) ? 'on' : ''}" data-c="${c}" aria-label="${c}장">${c}</button>`;
  openSheet(name, `<div class="ch-grid">${g}</div>
      <div class="sheet-tools">
        <button class="btn plain" data-all></button>
        <button class="btn soft" data-read>${ICON.book} 읽으러 가기</button>
      </div>`, sheet => {
    draw(sheet);
    $('.sheet-body', sheet).onclick = e => {
      const ch = e.target.closest('.ch');
      if (ch) {
        const c = +ch.dataset.c, on = !isChecked(b, c);
        applyChecks([[b, c]], on);
        haptic();
        ch.classList.toggle('on', on);
        draw(sheet);
        return;
      }
      if (e.target.closest('[data-all]')) {
        const allOn = bookDone(b) === chs;
        const list = [];
        for (let c = 1; c <= chs; c++) list.push([b, c]);
        applyChecks(list, !allOn);
        $$('.ch', sheet).forEach(el => el.classList.toggle('on', !allOn));
        draw(sheet);
        return;
      }
      if (e.target.closest('[data-read]')) {
        let c = 1;
        for (let i = 1; i <= chs; i++) if (!isChecked(b, i)) { c = i; break; }
        S.lastRead = { b, c }; save(); go('read');
      }
    };
  }, ' ');
  overlayOnDismiss = () => { if (tab === 'check') renderCheck(); };
}

/* ════════════════════════════════════════════
   2) 성경 읽기
   ════════════════════════════════════════════ */
// 본문은 <script>로 불러와요. 폴더에서 index.html을 바로 열어도(file://) 동작해요.
const loading = {};
function getBook(b) {
  window.__BIBLE = window.__BIBLE || {};
  if (window.__BIBLE[b]) return Promise.resolve(window.__BIBLE[b]);
  if (loading[b]) return loading[b];
  return (loading[b] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `data/bible/${b}.js`;
    s.onload = () => { delete loading[b]; window.__BIBLE[b] ? resolve(window.__BIBLE[b]) : reject(new Error('empty')); };
    s.onerror = () => { delete loading[b]; s.remove(); reject(new Error('load')); };
    document.head.appendChild(s);
  }));
}

function stepChapter(b, c, d) {
  c += d;
  if (c < 1) { if (b === 1) return null; b--; c = BOOKS[b - 1][1]; }
  else if (c > BOOKS[b - 1][1]) { if (b === 66) return null; b++; c = 1; }
  return { b, c };
}
function openChapter(t) {
  if (!t) return;
  S.lastRead = { b: t.b, c: t.c }; save();
  document.body.classList.remove('immersive');
  renderRead(); window.scrollTo(0, 0);
}

async function renderRead() {
  const { b, c } = S.lastRead;
  window.scrollTo(0, 0); lastY = 0;
  const [name] = BOOKS[b - 1];
  const prev = stepChapter(b, c, -1), next = stepChapter(b, c, 1);

  $('#view').innerHTML = `
    <div class="reader-head">
      <button class="icon-btn" data-nav="-1" ${prev ? '' : 'disabled'} aria-label="이전 장">${ICON.left}</button>
      <button class="icon-btn aa" data-aa aria-label="읽기 설정">가</button>
      <button class="picker-btn" data-pick></button>
      <span></span>
      <button class="icon-btn" data-nav="1" ${next ? '' : 'disabled'} aria-label="다음 장">${ICON.right}</button>
      <div class="rprog"><i></i></div>
    </div>
    <div class="chapter-title">
      <div class="book-name">${name}</div>
      <div class="ch-num">${c}<small>장</small></div>
      <div class="orn"><i></i><b></b><i></i></div>
    </div>
    <div class="verses"><div class="loading"><div class="spin"></div>본문을 펼치는 중</div></div>
    <div class="reader-foot"></div>`;
  updatePicker();

  $('[data-pick]').onclick = openBookPicker;
  $('[data-aa]').onclick = openReadSettings;
  $$('[data-nav]').forEach(el => (el.onclick = () => openChapter(stepChapter(b, c, +el.dataset.nav))));

  let data;
  try { data = await getBook(b); }
  catch {
    if (tab === 'read') $('.verses').innerHTML = '<div class="loading">본문을 불러오지 못했어요.<br>잠시 후 다시 열어 주세요.</div>';
    return;
  }
  if (tab !== 'read' || S.lastRead.b !== b || S.lastRead.c !== c) return;

  const vs = data[c - 1] || [];
  $('.verses').innerHTML = vs.map((t, i) => `<p class="verse" data-v="${i + 1}"><sup>${i + 1}</sup>${esc(t)}</p>`).join('');
  renderReadFoot();
  restorePosition();
  onScroll();
  if (next) getBook(next.b).catch(() => {}); // 다음 권 미리 불러오기
}

function updatePicker() {
  const { b, c } = S.lastRead;
  const el = $('.picker-btn');
  if (el) el.innerHTML = `${isChecked(b, c) ? `<span class="tick">${ICON.check}</span>` : ''}${BOOKS[b - 1][0]} ${c}장 ${ICON.down}`;
}

function renderReadFoot() {
  const { b, c } = S.lastRead;
  const on = isChecked(b, c);
  const next = stepChapter(b, c, 1);
  const foot = $('.reader-foot');
  if (!foot) return;
  foot.innerHTML = `
    <div class="card read-done ${on ? 'on' : ''}">
      <div class="seal">${ICON.check}</div>
      <div class="msg">${on ? `${BOOKS[b - 1][0]} ${c}장 읽음` : '이 장을 다 읽으셨나요?'}
        <small>${on ? `${fmtDate(S.checked[key(b, c)])}에 체크 · 다시 누르면 해제` : '체크하면 진행률에 반영돼요'}</small></div>
      <button class="btn ${on ? 'plain' : 'primary'}" data-toggle-read>${on ? '체크 해제' : `${ICON.check} 다 읽었어요`}</button>
    </div>
    ${next ? `<button class="card next-link" data-next><span class="l"><small>다음 장</small><b>${BOOKS[next.b - 1][0]} ${next.c}장</b></span>${ICON.right}</button>` : ''}`;

  $('[data-toggle-read]', foot).onclick = () => {
    const nowOn = !isChecked(b, c);
    applyChecks([[b, c]], nowOn);
    haptic();
    renderReadFoot();
    updatePicker();
    if (nowOn) {
      toast(`${BOOKS[b - 1][0]} ${c}장 읽음`);
      const willPrompt = Object.keys(S.checked).length === 1 || doneCount() === 0;
      if (S.settings.autoNext && next && !willPrompt) {
        setTimeout(() => { if (tab === 'read' && S.lastRead.b === b && S.lastRead.c === c) openChapter(next); }, 650);
      }
    }
  };
  const nx = $('[data-next]', foot);
  if (nx) nx.onclick = () => openChapter(next);
}

function openBookPicker() {
  const cur = S.lastRead.b;
  const grid = (from, to) => {
    let h = '';
    for (let b = from; b <= to; b++) {
      const n = bookDone(b), chs = BOOKS[b - 1][1], done = n === chs;
      h += `<button class="pick-book ${b === cur ? 'cur' : ''} ${done ? 'done' : ''}" data-b="${b}">${done ? '<span class="pdot"></span>' : ''}${BOOKS[b - 1][0]}${n && !done ? `<span class="pbar"><i style="width:${pct(n, chs)}%"></i></span>` : ''}</button>`;
    }
    return `<div class="pick-grid">${h}</div>`;
  };
  openSheet('어디를 읽을까요?', `
    <div class="section-label" style="margin-top:0"><b>구약</b></div>${grid(1, OT_COUNT)}
    <div class="section-label"><b>신약</b></div>${grid(OT_COUNT + 1, 66)}`, sheet => {
    $('.sheet-body', sheet).onclick = e => {
      const el = e.target.closest('.pick-book');
      if (el) openChapterPicker(+el.dataset.b);
    };
    const curEl = $('.pick-book.cur', sheet);
    if (curEl) curEl.scrollIntoView({ block: 'center' });
  });
}
function openChapterPicker(b) {
  let g = '';
  for (let c = 1; c <= BOOKS[b - 1][1]; c++) {
    const cur = S.lastRead.b === b && S.lastRead.c === c;
    g += `<button class="ch num ${isChecked(b, c) ? 'on' : ''} ${cur ? 'cur' : ''}" data-c="${c}">${c}</button>`;
  }
  openSheet(BOOKS[b - 1][0], `<div class="ch-grid">${g}</div>
    <div class="sheet-tools"><button class="btn plain" data-back>${ICON.left} 책 목록</button></div>`, sheet => {
    $('.sheet-body', sheet).onclick = e => {
      if (e.target.closest('[data-back]')) return openBookPicker();
      const el = e.target.closest('.ch');
      if (!el) return;
      $('#sheet-root').innerHTML = '';
      openChapter({ b, c: +el.dataset.c });
    };
  }, '읽을 장을 고르세요');
}

/* ── 읽던 위치 기억 ── */
let lastY = 0;
function headH() { const h = $('.reader-head'); return h ? h.getBoundingClientRect().height : 60; }
function currentVerse() {
  const top = headH() + 8;
  for (const el of $$('.verse')) if (el.getBoundingClientRect().bottom > top) return +el.dataset.v;
  return 1;
}
let posTimer;
function rememberPosition() {
  if (tab !== 'read' || !$('.verse')) return;
  const v = window.scrollY < 120 ? 1 : currentVerse();
  if ((S.lastRead.v || 1) !== v) { S.lastRead.v = v; save(); }
}
function restorePosition() {
  const v = S.lastRead.v || 1;
  if (v <= 1) return;
  const el = $(`.verse[data-v="${v}"]`);
  if (!el) return;
  const y = el.getBoundingClientRect().top + window.scrollY - headH() - 12;
  lastY = y; // 위치 복원으로는 집중 모드가 켜지지 않게
  window.scrollTo(0, y);
  toast(`${v}절부터 이어서 읽어요`);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) rememberPosition(); });
window.addEventListener('pagehide', rememberPosition);

/* ── 읽기 집중 모드: 내려 읽으면 메뉴 숨김, 올리면 다시 보임 ── */

function immersiveOnScroll() {
  if (tab !== 'read' || $('#sheet-root').children.length) return;
  const y = window.scrollY, max = document.documentElement.scrollHeight - innerHeight;
  const body = document.body;
  if (y > lastY + 6 && y > 140 && y < max - 40) body.classList.add('immersive');
  else if (y < lastY - 6 || y >= max - 40 || y < 60) body.classList.remove('immersive');
  lastY = y;
}
document.addEventListener('click', e => {
  if (tab === 'read' && e.target.closest('.verses')) document.body.classList.toggle('immersive');
});

/* ── 읽기 설정 시트 ── */
function rootBg() { return getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#fff'; }
function openReadSettings() {
  const st = S.settings;
  openSheet('읽기 설정', `
    <div class="card" style="padding:0 16px">
      <div class="opt-row"><span>글자 크기</span>
        <div class="stepper"><button data-fs="-1" aria-label="작게">−</button><span class="num">${st.fontSize}</span><button data-fs="1" aria-label="크게">+</button></div></div>
      <div class="opt-row"><span>글꼴</span>${miniSeg('font', [['serif', '명조'], ['sans', '고딕']], st.font)}</div>
      <div class="opt-row"><span>줄 간격</span>${miniSeg('lineHeight', [['tight', '좁게'], ['normal', '보통'], ['wide', '넓게']], st.lineHeight)}</div>
      <div class="opt-row"><span>배경</span><div class="paper-dots">${PAPERS.map(([v, l, c]) => `<button data-paper="${v}" class="${st.paper === v ? 'on' : ''}" aria-label="${l}" style="background:${c || rootBg()}"></button>`).join('')}</div></div>
    </div>`, sheet => bindReadOptions(sheet));
}
function bindReadOptions(root) {
  const st = S.settings;
  $$('[data-fs]', root).forEach(el => (el.onclick = () => {
    st.fontSize = Math.min(28, Math.max(14, st.fontSize + +el.dataset.fs));
    save(); applySettings(); $('.stepper span', root).textContent = st.fontSize;
  }));
  $$('[data-set]', root).forEach(seg => (seg.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const name = seg.dataset.set, v = b.dataset.v;
    st[name] = name === 'autoNext' ? v === 'on' : v;
    if (name === 'style') st.styleChosen = true;
    save(); applySettings();
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  }));
  $$('[data-paper]', root).forEach(el => (el.onclick = () => {
    st.paper = el.dataset.paper; save(); applySettings();
    $$('[data-paper]', root).forEach(x => x.classList.toggle('on', x === el));
  }));
}

function onScroll() {
  immersiveOnScroll();
  clearTimeout(posTimer); posTimer = setTimeout(rememberPosition, 400);
  const bar = $('.rprog i');
  if (!bar) return;
  const max = document.documentElement.scrollHeight - innerHeight;
  bar.style.width = (max > 0 ? Math.min(100, (scrollY / max) * 100) : 0) + '%';
}
window.addEventListener('scroll', onScroll, { passive: true });

// 읽기 화면에서 좌우로 밀어 장 넘기기
(() => {
  let sx = 0, sy = 0, st = 0;
  document.addEventListener('touchstart', e => {
    if (tab !== 'read' || e.touches.length !== 1) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (tab !== 'read' || !st || $('#sheet-root').children.length) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    const fast = Date.now() - st < 500;
    st = 0;
    if (fast && Math.abs(dx) > 80 && Math.abs(dy) < 50 && sx > 24 && sx < innerWidth - 24) {
      const { b, c } = S.lastRead;
      openChapter(stepChapter(b, c, dx < 0 ? 1 : -1));
    }
  }, { passive: true });
})();

/* ════════════════════════════════════════════
   3) 진행률
   ════════════════════════════════════════════ */
function stats() {
  const done = doneCount();
  const started = !!S.startDate;
  const days = started ? Math.max(1, daysBetween(S.startDate, today()) + 1) : 0;
  const perDay = days ? done / days : 0;
  const remain = TOTAL - done;
  const eta = perDay > 0 && remain > 0 ? addDays(today(), Math.ceil(remain / perDay)) : null;
  const todayN = S.log[today()] || 0;
  let streak = 0, d = today();
  if (!S.log[d]) d = addDays(d, -1); // 오늘 아직 안 읽었으면 어제부터
  while (S.log[d] > 0) { streak++; d = addDays(d, -1); }
  return { done, days, perDay, remain, eta, todayN, streak, started };
}

function renderProgress() {
  const st = stats();
  const R = 58, C = 2 * Math.PI * R;
  const p = pct(st.done, TOTAL);

  // 최근 7일
  const week = [];
  for (let i = 6; i >= 0; i--) { const d = addDays(today(), -i); week.push([d, S.log[d] || 0]); }
  const maxW = Math.max(3, ...week.map(w => w[1]));
  const weekHTML = week.map(([d, n], i) => {
    const [, , dd] = d.split('-').map(Number);
    const wd = '일월화수목금토'[new Date(d + 'T00:00').getDay()];
    return `<div class="col ${n ? 'has' : ''} ${i === 6 ? 'today' : ''}"><em class="num">${n || ''}</em><i style="height:${n ? Math.max(10, (n / maxW) * 100) : 6}%"></i><b>${i === 6 ? '오늘' : wd}</b></div>`;
  }).join('');

  // 성경 지도
  const tiles = (from, to) => {
    let h = '';
    for (let b = from; b <= to; b++) {
      const n = bookDone(b), chs = BOOKS[b - 1][1];
      h += `<span class="tile ${n === chs ? 'full' : ''}" title="${BOOKS[b - 1][0]} ${n}/${chs}">${n && n < chs ? `<i style="height:${pct(n, chs)}%"></i>` : ''}</span>`;
    }
    return `<div class="tiles">${h}</div>`;
  };
  const otD = rangeDone(1, OT_COUNT), ntD = st.done - otD;
  const booksDone = BOOKS.filter((_, i) => bookDone(i + 1) === BOOKS[i][1]).length;

  const hist = S.history.slice().reverse().map((h, i) => `
    <div class="h-item"><b>${S.history.length - i}독</b><span class="muted num">${fmtDate(h.start)} – ${fmtDate(h.end)} · ${daysBetween(h.start, h.end) + 1}일</span></div>`).join('');

  $('#view').innerHTML = `
    <header class="page-head"><div><div class="eyebrow">개역한글 · 66권 1,189장</div><h1 class="title">진행률</h1></div></header>

    <section class="hero-card ring-card">
      <div class="ring">
        <svg viewBox="0 0 132 132"><defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--ring-a)"/><stop offset="1" style="stop-color:var(--ring-b)"/></linearGradient></defs>
          <circle class="track" cx="66" cy="66" r="${R}"/>
          <circle class="val" cx="66" cy="66" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
        <div class="center"><div class="pct num">${pctText(st.done, TOTAL)}<small>%</small></div></div>
      </div>
      <div class="ring-side">
        <div class="k">${S.completed + 1}독째 진행 중</div>
        <div class="v num">${fmtN(st.done)}<small>/ ${fmtN(TOTAL)}장</small></div>
        <div class="k">시작일</div>
        <div class="v num" style="font-size:18px">${st.started ? `${fmtDate(S.startDate)}<small>${st.days}일째</small>` : '<small style="margin:0">첫 장을 체크하면 시작</small>'}</div>
      </div>
    </section>

    <div class="stats">
      <div class="card stat"><div class="k"><i class="g"></i>완료한 통독</div><div class="v num">${S.completed}<small>독</small></div><div class="h">${S.completed ? `최근 ${fmtDate(S.history[S.history.length - 1].end)}` : '첫 통독 중'}</div></div>
      <div class="card stat"><div class="k"><i></i>연속 읽기</div><div class="v num">${st.streak}<small>일</small></div><div class="h">오늘 ${st.todayN}장 읽음</div></div>
      <div class="card stat"><div class="k"><i></i>하루 평균</div><div class="v num">${st.perDay.toFixed(1)}<small>장</small></div><div class="h">다 읽은 책 ${booksDone}권</div></div>
      <div class="card stat"><div class="k"><i></i>남은 장</div><div class="v num">${fmtN(st.remain)}<small>장</small></div><div class="h">${st.eta ? `예상 완료 ${fmtDate(st.eta)}` : st.started ? '꾸준히 읽어 봐요' : '아직 시작 전'}</div></div>
    </div>

    <div class="section-label"><b>최근 7일</b><span>읽은 장 수</span></div>
    <div class="card week"><div class="bars">${weekHTML}</div></div>

    <div class="section-label"><b>성경 지도</b><span>${booksDone} / 66권</span></div>
    <div class="card map">
      <h4><span>구약 39권</span><span class="num">${pctText(otD, OT_TOTAL)}%</span></h4>${tiles(1, OT_COUNT)}
      <h4><span>신약 27권</span><span class="num">${pctText(ntD, NT_TOTAL)}%</span></h4>${tiles(OT_COUNT + 1, 66)}
    </div>

    <div class="actions">
      <button class="btn primary block" data-share>${ICON.share} 진행률 공유하기</button>
      <div class="row">
        <button class="btn ghost" data-finish>${ICON.trophy} 통독 완료</button>
        <button class="btn ghost" data-reset>${ICON.reset} 통독 리셋</button>
      </div>
    </div>

    ${hist ? `<div class="section-label"><b>통독 기록</b></div><div class="card history">${hist}</div>` : ''}`;

  requestAnimationFrame(() => requestAnimationFrame(() => {
    const v = $('.ring .val');
    if (v) v.style.strokeDashoffset = C * (1 - p / 100);
  }));

  $('[data-share]').onclick = shareProgress;
  $('[data-finish]').onclick = manualFinish;
  $('[data-reset]').onclick = () => dialog({
    icon: ICON.reset,
    title: '이번 통독을 리셋할까요?',
    text: `체크한 ${fmtN(doneCount())}장과 시작일이 지워지고\n다음 체크부터 ${S.completed + 1}독째를 새로 시작해요.\n완료한 통독 횟수는 그대로예요.`,
    ok: '리셋', danger: true,
    onOk: () => { S.checked = {}; S.startDate = null; save(); renderProgress(); toast('리셋했어요'); },
  });
}

function manualFinish() {
  const left = TOTAL - doneCount();
  dialog({
    icon: ICON.trophy, iconClass: 'gold',
    title: '통독을 완료할까요?',
    text: `아직 ${fmtN(left)}장이 남아 있어요.\n그래도 ${S.completed + 1}독 완료로 기록하고\n체크를 비워 새 통독을 준비할게요.\n\n(마지막 장을 체크하면 자동으로 완료돼요)`,
    ok: '완료로 기록',
    onOk: () => {
      S.history.push({ start: S.startDate || today(), end: today() });
      S.completed += 1;
      S.checked = {};
      S.startDate = null;
      save(); renderProgress(); confetti();
      toast(`${S.completed}독 완료를 축하해요`);
    },
  });
}

async function shareProgress() {
  const st = stats();
  const who = S.settings.name.trim();
  const lines = [
    `📖 ${who ? who + '의 ' : ''}성경 통독 ${S.completed + 1}독째`,
    `${pctText(st.done, TOTAL)}% (${fmtN(st.done)} / ${fmtN(TOTAL)}장)`,
  ];
  if (st.started) lines.push(`${fmtDate(S.startDate)} 시작 · ${st.days}일째`);
  if (st.streak > 1) lines.push(`${st.streak}일 연속 읽는 중`);
  if (S.completed) lines.push(`지금까지 ${S.completed}독 완료`);
  const text = lines.join('\n');
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
    await navigator.clipboard.writeText(text);
    toast('공유 문구를 복사했어요');
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    try { await navigator.clipboard.writeText(text); toast('공유 문구를 복사했어요'); } catch { toast('공유하지 못했어요'); }
  }
}

/* ════════════════════════════════════════════
   4) 설정
   ════════════════════════════════════════════ */
function applySettings() {
  const st = S.settings;
  const dark = st.theme === 'dark' || (st.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.style = st.style;
  document.documentElement.style.setProperty('--read-lh', LINE_HEIGHTS[st.lineHeight] || 1.9);
  document.body.dataset.paper = st.paper;
  document.documentElement.style.setProperty('--read-size', st.fontSize + 'px');
  document.documentElement.style.setProperty('--read-font', st.font === 'sans' ? 'var(--font)' : 'var(--serif)');
  requestAnimationFrame(() => {
    const bg = getComputedStyle(document.body).backgroundColor;
    $$('meta[name="theme-color"]').forEach(m => m.setAttribute('content', bg));
  });
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applySettings);

function miniSeg(name, opts, cur) {
  return `<div class="mini-seg" data-set="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}

function renderSettings() {
  const st = S.settings;
  $('#view').innerHTML = `
    <header class="page-head"><div><div class="eyebrow">${headerDate()}</div><h1 class="title">설정</h1></div></header>

    <div class="card app-card"><img src="icons/icon-192.png" alt=""><div><b>통독</b><span>개역한글 성경 통독 · 버전 ${APP_VERSION}</span></div></div>

    <div class="section-label"><b>디자인</b></div>
    <div class="card group">
      <div class="item"><span>스타일</span>${miniSeg('style', [['garden', '정원'], ['warm', '따뜻한'], ['classic', '클래식']], st.style)}</div>
      <div class="item"><span>화면 모드</span>${miniSeg('theme', [['system', '자동'], ['light', '밝게'], ['dark', '어둡게']], st.theme)}</div>
    </div>

    <div class="section-label"><b>읽기 화면</b></div>
    <div class="card group">
      <div class="item"><span>글자 크기</span>
        <div class="stepper"><button data-fs="-1" aria-label="작게">−</button><span class="num">${st.fontSize}</span><button data-fs="1" aria-label="크게">+</button></div></div>
      <div class="item"><span>본문 글꼴</span>${miniSeg('font', [['serif', '명조'], ['sans', '고딕']], st.font)}</div>
      <div class="item"><span>줄 간격</span>${miniSeg('lineHeight', [['tight', '좁게'], ['normal', '보통'], ['wide', '넓게']], st.lineHeight)}</div>
      <div class="item"><span>읽기 배경</span><div class="paper-dots">${PAPERS.map(([v, l, c]) => `<button data-paper="${v}" class="${st.paper === v ? 'on' : ''}" aria-label="${l}" style="background:${c || rootBg()}"></button>`).join('')}</div></div>
      <div class="item"><span>체크하면 다음 장으로</span>${miniSeg('autoNext', [['on', '켬'], ['off', '끔']], st.autoNext ? 'on' : 'off')}</div>
    </div>
    <div class="card" style="margin-top:10px"><div class="preview-text"><sup>1</sup>태초에 하나님이 천지를 창조하시니라</div></div>

    <div class="section-label"><b>공유</b></div>
    <div class="card group">
      <label class="item"><span>공유할 때 이름</span><input class="text-in" id="name-in" maxlength="20" placeholder="선택 사항" value="${esc(st.name)}"></label>
    </div>

    <div class="section-label"><b>통독 기록</b></div>
    <div class="card group">
      <button class="item" data-count><span>완료한 통독 횟수</span><span class="val num">${S.completed}독 ${ICON.chev}</span></button>
      <button class="item" data-offline><span>본문 전체 미리 받기</span><span class="val" id="off-val">${ICON.chev}</span></button>
    </div>

    <div class="section-label"><b>백업</b></div>
    <div class="card group">
      <button class="item" data-export><span>백업 파일 내보내기</span>${ICON.chev}</button>
      <button class="item" data-import><span>백업 파일에서 복원</span>${ICON.chev}</button>
      <button class="item danger" data-wipe><span>모든 기록 지우기</span></button>
    </div>
    <input type="file" id="file-in" accept="application/json,.json" hidden>

    <p class="foot-note">본문: 성경전서 개역한글판 (대한성서공회)<br>기록은 이 기기에만 저장돼요. 가끔 백업해 주세요.<br><span class="made-by">made by aaron_ep_</span></p>`;

  bindReadOptions($('#view'));
  $('#name-in').oninput = e => { st.name = e.target.value; save(); };

  $('[data-count]').onclick = () => dialog({
    title: '완료한 통독 횟수',
    text: '이전에 읽은 횟수를 직접 맞출 수 있어요.',
    html: `<input type="number" min="0" max="999" inputmode="numeric" value="${S.completed}">`,
    ok: '저장',
    onOk: dlg => {
      const n = parseInt($('input', dlg).value, 10);
      if (!(n >= 0)) return false;
      S.completed = n;
      if (S.history.length > n) S.history = S.history.slice(S.history.length - n);
      save(); renderSettings();
    },
  });
  $('[data-offline]').onclick = downloadAll;
  $('[data-export]').onclick = exportBackup;
  $('[data-import]').onclick = () => $('#file-in').click();
  $('#file-in').onchange = importBackup;
  $('[data-wipe]').onclick = () => dialog({
    title: '모든 기록을 지울까요?',
    text: '체크, 통독 횟수, 기록, 설정이 모두 지워지고\n되돌릴 수 없어요.',
    ok: '모두 지우기', danger: true,
    onOk: () => { S = defaultState(); save(); applySettings(); renderSettings(); toast('초기화했어요'); },
  });
}

async function downloadAll() {
  const el = $('#off-val');
  let n = 0;
  for (let b = 1; b <= 66; b++) {
    try { await getBook(b); n++; } catch { /* 계속 */ }
    if (el) el.textContent = `${Math.round((b / 66) * 100)}%`;
  }
  if (el) el.textContent = n === 66 ? '완료' : '일부 실패';
  toast(n === 66 ? '66권을 모두 받았어요' : '일부를 받지 못했어요');
}

function exportBackup() {
  const blob = new Blob([JSON.stringify({ app: 'tongdok', v: 1, savedAt: new Date().toISOString(), data: S }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `통독-백업-${today()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function importBackup(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    const d = j && j.app === 'tongdok' ? j.data : null;
    if (!d || typeof d.checked !== 'object') throw new Error('bad');
    dialog({
      title: '백업에서 복원할까요?',
      text: `${fmtN(Object.keys(d.checked).length)}장 체크, ${d.completed || 0}독 완료 기록이에요.\n지금 기록은 이 백업으로 바뀌어요.`,
      ok: '복원',
      onOk: () => {
        localStorage.setItem(STORE_KEY, JSON.stringify(d));
        S = load(); save(); applySettings(); renderSettings(); toast('복원했어요');
      },
    });
  } catch { toast('백업 파일을 읽지 못했어요'); }
}

/* ════════════════════════════════════════════
   시작
   ════════════════════════════════════════════ */
applySettings();
go(location.hash === '#read' ? 'read' : location.hash === '#progress' ? 'progress' : location.hash === '#settings' ? 'settings' : 'check');

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
