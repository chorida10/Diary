'use strict';
const VERSION = 6; // sw.js의 숫자와 같이 올린다
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view'), sheetEl = $('#sheet'), DOW = '일월화수목금토';
const I = (d) => `<svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  back: I('<path d="M15 5l-7 7 7 7"/>'), next: I('<path d="M9 5l7 7-7 7"/>'), more: I('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3" stroke-linecap="round"/>'),
  grip: I('<path d="M5 9h14M5 15h14"/>'), photo: I('<path d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.500"/>'),
  video: I('<path d="M3 6h12v12H3zM15 10.500l6-3.500v10l-6-3.500"/>'), song: I('<path d="M9 18V5l11-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')
};
const COLORS = [['#5E1526', '와인'], ['#1F3B2F', '진초록'], ['#1B1816', '블랙'], ['#7A6A45', '황동'], ['#22324A', '남색'], ['#4A2A3F', '자두'], ['#6B3A22', '밤색'], ['#4B5148', '이끼']];
const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const first = (m) => m.title?.trim() || m.text.trim() || (m.songs || []).map((s) => '♪ ' + s.title).join(', ') || (m.media?.length ? '사진·영상' : '빈 메모');

/* ---------- 알림과 아래에서 올라오는 창 ---------- */
let toastTimer;
function toast(msg, label, fn) {
  const t = $('#toast'); t.replaceChildren(document.createElement('span')); t.firstChild.textContent = msg;
  if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.replaceChildren(); fn(); }; t.append(b); }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.replaceChildren(), label ? 7000 : 3500);
}
let sheetBack;
function sheet(html, on = {}) {
  if (sheetEl.hidden) sheetBack = document.activeElement;
  sheetEl.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="선택" tabindex="-1">${html}</div>`;
  sheetEl.hidden = false; sheetEl._on = on; sheetEl.classList.remove('clear'); document.body.style.overflow = 'hidden';
  ($('[autofocus]', sheetEl) || sheetEl.firstChild).focus();
  return sheetEl.firstChild;
}
function closeSheet() { if (sheetEl.hidden) return; sheetEl.hidden = true; sheetEl.replaceChildren(); document.body.style.overflow = ''; sheetBack?.focus?.({ preventScroll: true }); }
sheetEl.addEventListener('click', (e) => {
  if (e.target === sheetEl) return closeSheet();
  const b = e.target.closest('[data-do]'); if (!b) return;
  if (b.dataset.do === 'close') return closeSheet();
  guard(() => sheetEl._on[b.dataset.do]?.(b));
});
sheetEl.addEventListener('submit', (e) => { e.preventDefault(); guard(() => sheetEl._on.submit?.(new FormData(e.target))); });
document.addEventListener('keydown', (e) => {
  if (sheetEl.hidden) return;
  if (e.key === 'Escape') closeSheet();
  if (e.key === 'Tab') { const f = $$('button,input,a', sheetEl).filter((x) => !x.disabled), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
});
const opts = (list) => list.filter(Boolean).map(([k, label, cls]) => `<button class="opt ${cls || ''}" data-do="${k}">${label}</button>`).join('') + '<button class="opt soft" data-do="close">닫기</button>';
const menu = (title, list, on) => sheet(`<h2>${esc(title)}</h2>${opts(list)}`, Object.fromEntries(Object.entries(on).map(([k, f]) => [k, async (b) => { closeSheet(); await f(b); }])));
async function guard(fn) { try { return await fn(); } catch (e) { console.error(e); toast(e.name === 'QuotaExceededError' ? '기기 저장 공간이 부족해.' : (e.message || '문제가 생겼어.')); } }
function pick(accept, multiple) {
  return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple; i.style.display = 'none'; document.body.append(i);
    Lock.pause = true; const end = (f) => { Lock.pause = false; i.remove(); ok(f); };
    i.onchange = () => end([...i.files]); i.oncancel = () => end([]); i.click(); });
}
async function hand(blob, name, title, note) {
  const file = new File([blob], name, { type: blob.type }), share = navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] });
  sheet(`<h2>${esc(title)}</h2><p class="soft">${esc(note)}</p><div class="stack"><button class="btn wine" data-do="go">저장하기</button><button class="btn" data-do="close">닫기</button></div>`, { go: async () => {
    if (share) { Lock.pause = true; try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') throw e; return; } finally { Lock.pause = false; } }
    else { const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
    closeSheet();
  } });
}
const fileName = (s) => (s || '책').replace(/[\\/:*?"<>|#&']/g, '').trim().slice(0, 40) || '책';

/* ---------- 화면 이동 ---------- */
let route = [], ed = null, query = '', tag = '';
const go = (h) => { if (location.hash === h) render(); else location.hash = h; };
const swap = (h) => history.replaceState(null, '', h);
const SCREENS = {};
let painting = Promise.resolve();
function render() { painting = painting.then(() => guard(paint)); return painting; }
async function paint() {
  if (ed) { const e = ed; await e.leave(); ed = null; }
  closeSheet();
  const next = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean), same = next.join() === route.join();
  const y = scrollY; route = next;
  const name = SCREENS[route[0]] ? route[0] : 'memos';
  const tab = { memos: 'memos', memo: 'memos', calendar: 'calendar', books: 'books', book: 'books', write: 'books', read: 'books', settings: 'settings', trash: 'settings' }[name];
  // 폰에서는 글 쓰는 화면에서 아래 메뉴를 숨긴다. 노트북에서는 왼쪽 메뉴를 늘 그대로 둬서 화면이 밀리지 않게 한다.
  document.body.className = ['memo', 'write', 'read'].includes(name) ? 'notab' : '';
  $('#tabs').hidden = false;
  $('#tabs').innerHTML = [['memos', '메모장'], ['calendar', '달력'], ['books', '책'], ['settings', '설정']].map(([k, l]) => `<a href="#/${k}" ${k === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('');
  view.className = '';
  await SCREENS[name](route[1], route[2]);
  await hydrate(view);
  scrollTo(0, same ? y : 0);
}
/* data-src(사진·영상), data-bg(배경)에 기기 속 파일을 붙인다. */
async function hydrate(root) {
  await Promise.all($$('[data-src],[data-bg]', root).map(async (n) => {
    const u = await Store.url(n.dataset.src || n.dataset.bg);
    if (!u) return;
    if (n.dataset.src) n.src = u; else n.style.backgroundImage = `url("${u}")`;
  }));
}
const mediaTag = (m, attrs = '') => m.kind === 'video' ? `<video data-src="${esc(m.id)}" playsinline preload="metadata" ${attrs}></video>` : `<img data-src="${esc(m.id)}" alt="" ${attrs}>`;

/* ---------- 메모장 ---------- */
function backupNotice() {
  const n = Sync.pending();
  if (!Sync.linked()) return Store.items.size ? '<a class="notice" href="#/settings" style="text-decoration:none;color:inherit"><span>아직 백업이 연결되지 않았어</span><span class="rose">설정</span></a>' : '';
  if (Sync.busy) return '<div class="notice soft">백업하는 중</div>';
  if (Sync.error) return `<button class="notice" data-act="sync"><span>${esc(Sync.error)}</span><span class="rose">다시 하기</span></button>`;
  return n ? `<button class="notice" data-act="sync"><span>백업 안 된 글 ${n}개</span><span class="rose">백업하기</span></button>` : '';
}
function memoRow(m, still) {
  const d = parseDate(m.date);
  return `<div class="row" data-id="${m.id}"><div class="when">${d.getDate()}<small>${DOW[d.getDay()]}</small></div>
    <a class="body" href="#/memo/${m.id}">${m.title?.trim() ? `<span class="mt">${esc(m.title)}</span>${m.text.trim() ? `<span class="clip soft">${esc(m.text.trim())}</span>` : ''}` : `<span class="clip">${esc(first(m))}</span>`}
    ${m.keywords?.length ? `<span class="meta rose">${m.keywords.map((k) => `<span>#${esc(k)}</span>`).join('')}</span>` : ''}
    ${m.songs?.length && (m.text.trim() || m.title?.trim()) ? `<span class="meta">${m.songs.map((s) => `<span>♪ ${esc(s.title)}</span>`).join('')}</span>` : ''}
    ${m.media?.length || m.banner ? `<span class="thumbs">${[...(m.banner ? [{ id: m.banner, kind: 'image' }] : []), ...(m.media || [])].slice(0, 4).map((x) => mediaTag(x, 'muted')).join('')}</span>` : ''}</a>
    ${still ? '' : `<div class="acts"><button data-act="memo-menu" aria-label="메모 메뉴">${ICON.more}</button><button class="grip" aria-label="끌어서 순서 바꾸기. 위아래 화살표 키로도 옮길 수 있어">${ICON.grip}</button></div>`}</div>`;
}
function memoList() {
  const q = query.trim().toLowerCase(), all = Store.memos();
  if (q || tag) {
    const fit = (i, more) => (!tag || (i.keywords || []).includes(tag)) && ((i.title || '') + ' ' + (i.keywords || []).join(' ') + ' ' + more).toLowerCase().includes(q);
    const hit = all.filter((m) => fit(m, m.text + ' ' + (m.songs || []).map((s) => s.title + ' ' + s.artist).join(' ')));
    const ch = Store.all('chapter').filter((c) => fit(c, htmlText(c.html)));
    return hit.map((m) => memoRow(m, true)).join('') + (ch.length ? '<div class="month">책에서 찾은 글</div>' + ch.map((c) => `<div class="row"><a class="body" href="#/write/${c.id}">${esc(c.title || '제목 없는 편')}<span class="meta">${esc(Store.get(c.bookId)?.title || '제목 없는 책')}</span></a></div>`).join('') : '') || '<div class="empty">찾은 글이 없어</div>';
  }
  return all.length ? all.map((m, i) => { const k = m.date.slice(0, 7), p = all[i - 1]?.date.slice(0, 7); return (i && k !== p ? `<div class="month">${k.replace('-', '년 ').replace(/ 0?/, ' ')}월</div>` : '') + memoRow(m); }).join('') : '<div class="empty">첫 줄을 써볼까?</div>';
}
const kwBar = (on) => { const l = Store.keywords(); return l.length ? `<div class="chips scroll" role="group" aria-label="키워드로 모아 보기">${l.map((k) => `<button type="button" class="chip ${k === on ? 'on' : ''}" data-act="tag" data-k="${esc(k)}" aria-pressed="${k === on}">#${esc(k)}</button>`).join('')}</div>` : ''; };
SCREENS.memos = async () => {
  if (tag && !Store.keywords().includes(tag)) tag = '';
  view.innerHTML = `<div class="head"><h1>메모장</h1></div><div id="notice">${backupNotice()}</div>
    <input class="search" type="search" id="q" aria-label="글 검색" placeholder="글이나 노래 찾기" value="${esc(query)}">${kwBar(tag)}<div id="list">${memoList()}</div>
    <div class="dock"><div><a class="btn wine big" href="#/memo/new">오늘 한 줄 쓰기</a></div></div>`;
  $('#q').oninput = (e) => { query = e.target.value; $('#list').innerHTML = memoList(); hydrate($('#list')); };
  sortable($('#list'), () => Store.memos(), true);
};

/* ---------- 끌어서 순서 바꾸기 ---------- */
function sortable(box, list, desc) {
  const move = async (id, i) => { await Store.moveTo(list(), id, i, desc); await render(); $(`[data-id="${id}"] .grip`, view)?.focus({ preventScroll: true }); };
  box.addEventListener('keydown', (e) => {
    const g = e.target.closest('.grip'); if (!g || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault(); const id = g.closest('.row').dataset.id, i = list().findIndex((x) => x.id === id) + (e.key === 'ArrowUp' ? -1 : 1);
    if (i >= 0 && i < list().length) guard(() => move(id, i));
  });
  box.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.grip'); if (!g || e.button) return;
    e.preventDefault(); g.setPointerCapture(e.pointerId);
    const row = g.closest('.row'), rows = $$('.row', box), from = rows.indexOf(row), h = row.offsetHeight;
    const tops = rows.map((r) => r.getBoundingClientRect().top + scrollY + r.offsetHeight / 2);
    const y0 = e.clientY + scrollY; let y = e.clientY, to = from, raf;
    row.classList.add('drag'); box.classList.add('dragging');
    const step = () => {
      if (y < 90) scrollBy(0, -9); else if (y > innerHeight - 170) scrollBy(0, 9);
      const dy = y + scrollY - y0, c = tops[from] + dy;
      row.style.transform = `translateY(${dy}px)`;
      to = tops.filter((t, i) => i !== from && t < c).length;
      rows.forEach((r, i) => { if (i !== from) r.style.transform = i > from && i <= to ? `translateY(${-h}px)` : i < from && i >= to ? `translateY(${h}px)` : ''; });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const mv = (v) => { y = v.clientY; };
    const end = (v) => {
      cancelAnimationFrame(raf); g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end);
      rows.forEach((r) => { r.style.transform = ''; }); row.classList.remove('drag'); box.classList.remove('dragging');
      if (v.type === 'pointerup' && to !== from) guard(() => move(row.dataset.id, to));
    };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  });
}

/* ---------- 자동 저장 ---------- */
class Draft {
  constructor(item, saved, read, blank) { Object.assign(this, { item, saved, read, blank, chain: Promise.resolve(), dirty: false }); }
  touch() { this.dirty = true; const s = $('#status'); if (s) s.textContent = '저장 중'; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 350); }
  flush() {
    clearTimeout(this.timer);
    this.chain = this.chain.then(async () => {
      if (!this.dirty) return;
      this.dirty = false; Object.assign(this.item, this.read());
      if (!this.saved && this.blank(this.item)) return;
      if (this.saved) await Versions.keep(Store.get(this.item.id));
      try { this.item.updated = (await Store.put({ ...this.item })).updated; } catch (e) { this.dirty = true; const s = $('#status'); if (s) s.textContent = '저장 안 됨'; throw e; }
      if (!this.saved) { this.saved = true; if (route[0] === 'memo' && route[1] === 'new') { if (location.hash.startsWith('#/memo/new')) { route = ['memo', this.item.id]; swap('#/memo/' + this.item.id); } } }
      const s = $('#status'); if (s && !this.dirty) s.textContent = '저장됨';
    });
    const p = this.chain; this.chain = p.catch(() => {}); return p;
  }
  async leave() { await this.flush(); if (this.saved && this.item.type === 'memo' && this.blank(this.item) && Store.get(this.item.id)) await Store.remove(this.item.id); }
}
const grow = (t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };

/* ---------- 메모 쓰기 ---------- */
SCREENS.memo = async (id, where) => {
  let m = Store.get(id), saved = !!m;
  if (!m) {
    if (id !== 'new') { swap('#/memos'); route = []; return SCREENS.memos().then(() => { document.body.className = ''; }); }
    m = Store.make('memo', { date: localDate(), title: '', keywords: [], html: '', text: '', songs: [], media: [] });
    const all = Store.memos(), [how, x] = (where || '').split('_');
    if (how === 'day') { m.date = x; const i = all.findIndex((a) => a.date <= x); m.order = await Store.slot(all, i < 0 ? all.length : i, true); }
    else if (how === 'over' || how === 'under') { const i = all.findIndex((a) => a.id === x); if (i >= 0) { m.date = all[i].date; m.order = await Store.slot(all, how === 'over' ? i : i + 1, true); } }
    else m.order = await Store.slot(all, 0, true);
  }
  m = { title: '', keywords: [], songs: [], media: [], ...m, html: m.html ?? linesHtml(m.text) };
  view.innerHTML = `<div class="top"><a class="icon" href="#/memos" aria-label="메모장으로 돌아가기">${ICON.back}</a><button class="stat soft small" data-act="info" aria-label="글자 수와 글 정보"><span id="status">${saved ? '저장됨' : ''}</span><span id="count"></span></button><a class="end" href="#/memos">완료</a></div>
    <div class="date"><b id="dd"></b><span id="dt" class="soft"></span><input type="date" id="date" aria-label="날짜 바꾸기" value="${m.date}" required></div>
    ${heroEdit(m, 'mt', '제목', true)}<div class="kw" id="kw"></div>
    <div class="prose write" id="memo-text" contenteditable="true" role="textbox" aria-multiline="true" aria-label="메모" style="--ph:'오늘은'">${cleanHtml(m.html) || '<p><br></p>'}</div><div id="songs"></div><div id="media"></div>
    <div class="tools">${fmtPanel()}<div class="trow"><span style="display:flex"><button class="icon aa" data-act="fmt" aria-label="글씨 꾸미기" aria-expanded="false">Aa</button><button class="icon" data-act="memo-photo" aria-label="사진 넣기">${ICON.photo}</button><button class="icon" data-act="memo-video" aria-label="영상 넣기">${ICON.video}</button><button class="icon" data-act="memo-song" aria-label="노래 넣기">${ICON.song}</button><button class="icon spellbtn" data-act="spell" aria-label="맞춤법 검사"><span>가</span></button><button class="icon soft" data-act="memo-del" aria-label="메모 삭제">${ICON.trash}</button></span><button class="btn green" data-act="memo-long">장편으로</button></div></div>`;
  const ta = $('#memo-text'), date = $('#date'), mt = $('#mt');
  ed = new Draft(m, saved, () => { const html = cleanHtml(ta.innerHTML); return { title: mt.value.trim(), sub: $('#sub').value.trim(), html, text: htmlText(html), date: date.value || ed.item.date }; }, (x) => !x.title && !x.text.trim() && !x.songs.length && !x.media.length && !x.keywords.length && !x.banner && !x.sub);
  const showDate = () => { const d = parseDate(date.value || ed.item.date); $('#dd').textContent = d.getDate(); $('#dt').innerHTML = `${d.getFullYear()}년 ${d.getMonth() + 1}월<br>${DOW[d.getDay()]}요일`; };
  showDate(); drawMemoParts();
  attach(ta, mt);
  date.onchange = () => { showDate(); ed.touch(); };
  if (!saved) { ta.focus(); caret(ta.firstElementChild); }
};
/* 제목, 키워드, 본문 꾸미기를 화면에 연결한다. */
function attach(body, title) {
  const r = rich(body, () => { ed.touch(); drawCount(); }), sub = $('#sub');
  for (const [t, next] of [[title, sub], [sub, body]]) {
    grow(t); t.oninput = () => { t.value = t.value.replace(/\n/g, ''); grow(t); ed.touch(); };
    t.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); next.focus(); } };
  }
  drawCount();
  keywordBox($('#kw'), () => ed.item.keywords || [], (l) => { ed.item.keywords = l; ed.touch(); }, () => Store.keywords());
  const p = $('#fmt'); holdFocus($('.tools')); p.onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; const f = b.dataset.f; if (f === 'quote') quoteSheet(r); else if (f === 'line') lineSheet(r); else guard(() => r.fmt(f)); };
  ed.rich = r; return r;
}
function drawMemoParts() {
  $('#songs').innerHTML = ed.item.songs.map((s, i) => `<button class="song" data-act="song-edit" data-i="${i}">${ICON.song}<span>${esc(s.title)}${s.artist ? `<small>${esc(s.artist)}</small>` : ''}</span></button>`).join('');
  $('#media').innerHTML = ed.item.media.map((x, i) => `<figure>${mediaTag(x, x.kind === 'video' ? 'controls' : '')}<button class="ctl" data-act="memo-media" data-i="${i}" aria-label="사진·영상 메뉴">${ICON.more}</button></figure>`).join('');
  return hydrate($('#media'));
}
async function memoParts(fn) { fn(ed.item); await drawMemoParts(); ed.touch(); await ed.flush(); }
function songSheet(i) {
  const s = ed.item.songs[i] || { title: '', artist: '' };
  sheet(`<h2>${i === undefined ? '노래 넣기' : '노래 고치기'}</h2><form class="stack"><label class="field"><span>노래 제목</span><input type="text" name="title" required maxlength="120" autocomplete="off" autofocus value="${esc(s.title)}"></label><label class="field"><span>가수 (안 써도 돼)</span><input type="text" name="artist" maxlength="120" autocomplete="off" value="${esc(s.artist)}"></label><button class="btn wine">${i === undefined ? '넣기' : '저장'}</button>${i === undefined ? '' : '<button type="button" class="btn danger" data-do="del">노래 빼기</button>'}<button type="button" class="btn" data-do="close">닫기</button></form>`, {
    submit: async (f) => { const n = { title: f.get('title').trim(), artist: f.get('artist').trim() }; if (!n.title) return; closeSheet(); await memoParts((m) => { m.songs = i === undefined ? [...m.songs, n] : m.songs.map((x, k) => k === i ? n : x); }); },
    del: async () => { closeSheet(); await memoParts((m) => { m.songs = m.songs.filter((x, k) => k !== i); }); }
  });
}
async function addFiles(accept, multiple, fn) {
  const files = await pick(accept, multiple); if (!files.length) return;
  toast('넣는 중'); const out = [];
  for (const f of files) out.push(await Store.addMedia(f));
  await fn(out); $('#toast').replaceChildren();
}
const swapAt = (a, i, j) => { a = a.slice(); [a[i], a[j]] = [a[j], a[i]]; return a; };
const memoHtml = (m) => (m.text.trim() ? cleanHtml(m.html ?? linesHtml(m.text)) : '') + (m.songs || []).map((s) => `<p>♪ ${esc(s.title)}${s.artist ? ', ' + esc(s.artist) : ''}</p>`).join('') + (m.media || []).map((x) => `<figure data-media="${x.id}" data-kind="${x.kind}"><figcaption></figcaption></figure>`).join('');
const fromMemo = (m) => ({ title: (m.title || '').trim(), sub: m.sub || '', banner: m.banner || '', bannerY: m.bannerY ?? 50, tall: !!m.tall, look: m.look || {}, keywords: m.keywords || [], html: memoHtml(m) });
async function addChapter(bookId, more, index) {
  const list = Store.chapters(bookId);
  return Store.put(Store.make('chapter', { bookId, title: '', keywords: [], html: '', banner: '', ...more, order: await Store.slot(list, index ?? list.length, false) }));
}
const newBook = async () => Store.put(Store.make('book', { title: '', subtitle: '', author: '', color: '#5E1526', cover: '', order: await Store.slot(Store.books(), 0, true) }));
async function removeItem(id, after) { await Store.remove(id); await after?.(); toast('휴지통으로 옮겼어', '되돌리기', () => guard(async () => { await Store.restore(id); await render(); })); }

/* ---------- 달력 ---------- */
SCREENS.calendar = async (day) => {
  const today = localDate(), cur = /^\d{4}-\d\d-\d\d$/.test(day) ? day : today, d = parseDate(cur), y = d.getFullYear(), mo = d.getMonth();
  const has = new Map(); Store.memos().forEach((m) => has.set(m.date, [...(has.get(m.date) || []), m]));
  const jump = (n) => localDate(new Date(y, mo + n, 1)), n = new Date(y, mo + 1, 0).getDate();
  let cells = '<span></span>'.repeat(new Date(y, mo, 1).getDay());
  for (let i = 1; i <= n; i++) { const k = localDate(new Date(y, mo, i)); cells += `<button class="day ${has.has(k) ? 'has' : ''} ${k > today ? 'later' : ''} ${k === today ? 'today' : ''}" data-act="day" data-day="${k}" aria-pressed="${k === cur}" aria-label="${mo + 1}월 ${i}일${has.has(k) ? ', 기록 있음' : ''}">${i}</button>`; }
  const list = has.get(cur) || [];
  view.innerHTML = `<div class="cal"><div class="head"><h1>${mo + 1}월 <small>${y}</small></h1><div><button class="icon" data-act="day" data-day="${jump(-1)}" aria-label="이전 달">${ICON.back}</button><button class="icon" data-act="day" data-day="${jump(1)}" aria-label="다음 달">${ICON.next}</button></div></div>
    <div class="grid7">${[...DOW].map((x) => `<i>${x}</i>`).join('')}${cells}</div></div><div class="head" style="margin-bottom:6px"><b class="rose">${mo + 1}월 ${d.getDate()}일</b></div>
    ${list.map((m) => memoRow(m, true)).join('') || '<p class="soft">아직 쓴 글이 없어.</p>'}<div class="links"><a class="text" style="display:flex;align-items:center" href="#/memo/new/day_${cur}">이 날 일기 쓰기</a></div>`;
};

/* ---------- 책 ---------- */
const coverTag = (b) => `<div class="cover ${b.cover ? 'photo' : ''}" style="background-color:${esc(b.color)}" ${b.cover ? `data-bg="${b.cover}"` : ''}><span class="t">${esc(b.title || '제목 없는 책')}</span><span class="s">${esc(b.subtitle)}</span></div>`;
SCREENS.books = async () => {
  view.innerHTML = `<div class="head"><h1>책</h1></div><div class="shelf">${Store.books().map((b) => `<a href="#/book/${b.id}">${coverTag(b)}<span class="soft small">${Store.chapters(b.id).length}편</span></a>`).join('')}</div>
    ${Store.books().length ? '' : '<div class="empty">메모를 모아 첫 책을 만들어봐</div>'}<div class="dock"><div><button class="btn wine big" data-act="book-new">새 책 만들기</button></div></div>`;
};
SCREENS.book = async (id) => {
  const b = Store.get(id); if (!b) return SCREENS.books();
  const ch = Store.chapters(id);
  view.innerHTML = `<div class="top"><a class="icon" href="#/books" aria-label="책 목록으로">${ICON.back}</a><span id="status" class="soft small">저장됨</span><button class="icon" data-act="book-menu" aria-label="책 메뉴">${ICON.more}</button></div>
    <div class="bookhead"><div id="cover" style="width:138px">${coverTag(b)}</div><div class="stack"><button class="btn line" data-act="cover-photo">${b.cover ? '표지 사진 바꾸기' : '표지 사진'}</button>${b.cover ? '<button class="btn line" data-act="cover-off">사진 빼기</button>' : ''}<button class="btn line" data-act="cover-color">표지 색</button></div></div>
    <div class="stack" style="margin-bottom:32px"><label class="field"><span>책 제목</span><input type="text" id="bt" maxlength="120" value="${esc(b.title)}"></label><label class="field"><span>표지 아래 글</span><input type="text" id="bs" maxlength="120" value="${esc(b.subtitle)}"></label><label class="field"><span>지은이</span><input type="text" id="ba" maxlength="80" value="${esc(b.author)}"></label></div>
    <div class="head" style="margin-bottom:10px"><h2 style="font-size:22px">차례</h2><span class="soft small">${ch.length ? `모두 ${ch.reduce((n, c) => n + chapterSize(c), 0).toLocaleString()}자${ch.some((c) => c.done) ? `, ${ch.length}편 중 ${ch.filter((c) => c.done).length}편 완성` : ''}` : ''}</span></div><div id="list">${ch.map((c, i) => `<div class="row" data-id="${c.id}"><div class="no">${i + 1}</div><a class="body" href="#/write/${c.id}">${esc(c.title || '제목 없는 편')}<span class="meta"><span>${chapterSize(c).toLocaleString()}자</span>${c.done ? '<span class="rose">완성</span>' : ''}</span></a><div class="acts"><button data-act="ch-menu" aria-label="편 메뉴">${ICON.more}</button><button class="grip" aria-label="끌어서 순서 바꾸기. 위아래 화살표 키로도 옮길 수 있어">${ICON.grip}</button></div></div>`).join('') || '<p class="soft">아직 비어 있어.</p>'}</div>
    <div class="links"><button class="text" data-act="ch-new">새 편 넣기</button><button class="text" data-act="from-memo">메모에서 가져오기</button><a class="text" style="display:flex;align-items:center" href="#/read/${id}">책처럼 읽기</a></div>
    <div class="dock"><div><button class="btn green big" data-act="epub" ${ch.length ? '' : 'disabled'}>전자책으로 만들기</button></div></div>`;
  ed = new Draft({ ...b }, true, () => ({ title: $('#bt').value, subtitle: $('#bs').value, author: $('#ba').value }), () => false);
  ['#bt', '#bs', '#ba'].forEach((s) => { $(s).oninput = () => { ed.touch(); $('#cover .t').textContent = $('#bt').value || '제목 없는 책'; $('#cover .s').textContent = $('#bs').value; }; });
  sortable($('#list'), () => Store.chapters(id), false);
};
async function setBook(more) { await ed.flush(); Object.assign(ed.item, more); ed.touch(); await ed.flush(); await render(); }
function memoPicker(bookId, index) {
  const all = Store.memos();
  if (!all.length) return toast('가져올 메모가 아직 없어');
  sheet(`<h2>메모에서 가져오기</h2><p class="soft small">메모장에도 그대로 남아.</p><form>${Store.keywords().length ? `<div class="chips scroll" role="group" aria-label="키워드로 모아 보기">${Store.keywords().map((k) => `<button type="button" class="chip" data-do="tag" data-k="${esc(k)}" aria-pressed="false">#${esc(k)}</button>`).join('')}</div>` : ''}<button type="button" class="text" data-do="all">보이는 메모 모두 고르기</button><div style="max-height:45dvh;overflow:auto;margin-bottom:14px">${all.map((m) => `<label class="opt" data-k="${esc(JSON.stringify(m.keywords || []))}"><input type="checkbox" name="m" value="${m.id}"><span class="clip1"><span class="rose">${m.date.slice(5).replace('-', '.')}</span> ${esc(first(m))}</span></label>`).join('')}</div>
    <div class="stack"><button class="btn wine" type="button" data-do="join">한 편으로 묶기</button><button class="btn green" type="button" data-do="each">메모마다 한 편씩</button><button class="btn" type="button" data-do="close">닫기</button></div></form>`, (() => {
    const chosen = () => { const s = new Set($$('input:checked', sheetEl).map((i) => i.value)); const l = all.filter((m) => s.has(m.id)).sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created); if (!l.length) toast('메모를 먼저 골라줘'); return l; };
    const at = index ?? Store.chapters(bookId).length;
    return {
      tag: (b) => { const on = b.getAttribute('aria-pressed') !== 'true'; $$('.chip', sheetEl).forEach((x) => { x.setAttribute('aria-pressed', on && x === b); x.classList.toggle('on', on && x === b); }); $$('label.opt', sheetEl).forEach((l) => { l.hidden = on && !JSON.parse(l.dataset.k).includes(b.dataset.k); if (l.hidden) $('input', l).checked = false; }); },
      all: () => { const l = $$('label.opt:not([hidden]) input', sheetEl), on = l.some((i) => !i.checked); l.forEach((i) => { i.checked = on; }); },
      join: async () => { const l = chosen(); if (!l.length) return; closeSheet(); await ed?.flush(); const c = await addChapter(bookId, l.length === 1 ? fromMemo(l[0]) : { html: l.map((m) => (m.title?.trim() ? `<h2>${esc(m.title)}</h2>` : '') + memoHtml(m)).join('<hr>'), keywords: [...new Set(l.flatMap((m) => m.keywords || []))].slice(0, 20) }, at); go('#/write/' + c.id); },
      each: async () => { const l = chosen(); if (!l.length) return; closeSheet(); await ed?.flush(); for (let i = 0; i < l.length; i++) { const d = parseDate(l[i].date); await addChapter(bookId, { ...fromMemo(l[i]), title: l[i].title?.trim() || `${d.getMonth() + 1}월 ${d.getDate()}일` }, at + i); } await render(); }
    };
  })());
}

/* ---------- 장편 쓰기 ---------- */
SCREENS.write = async (id) => {
  const c = Store.get(id); if (!c) return SCREENS.books();
  const b = Store.get(c.bookId);
  view.innerHTML = `<nav class="side" aria-label="차례"><a href="#/book/${c.bookId}">${esc(b?.title || '제목 없는 책')}</a>${Store.chapters(c.bookId).map((x, i) => `<a href="#/write/${x.id}" ${x.id === id ? 'aria-current="page"' : ''}><b>${i + 1}</b>${esc(x.title || '제목 없는 편')}</a>`).join('')}</nav>
    <div class="top"><a class="icon" href="#/book/${c.bookId}" aria-label="차례로 돌아가기">${ICON.back}</a><button class="stat soft small" data-act="info" aria-label="글자 수와 글 정보"><span id="status">저장됨</span><span id="count"></span></button><a class="end" href="#/read/${c.bookId}/${c.id}">미리 보기</a></div>
    <div class="bar" role="toolbar" aria-label="글 꾸미기">${[['fmt', '글씨 꾸미기'], ['h2', '소제목'], ['quote', '인용'], ['line', '구분선'], ['photo', '사진'], ['video', '영상'], ['spell', '맞춤법']].map(([k, l]) => `<button data-fmt="${k}">${l}</button>`).join('')}</div>
    ${heroEdit(c, 'ct', '제목')}<div class="kw" id="kw"></div><div class="prose write" id="body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="본문" style="--ph:'여기에 이어서 써'">${cleanHtml(c.html) || '<p><br></p>'}</div><div class="tools only" hidden>${fmtPanel()}</div>`;
  const body = $('#body'), t = $('#ct');
  ed = new Draft({ keywords: [], ...c }, true, () => ({ title: t.value.trim(), sub: $('#sub').value.trim(), html: cleanHtml(body.innerHTML) }), () => false);
  $$('figure', body).forEach(dress);
  const r = attach(body, t);
  const bar = $('.bar'); holdFocus(bar);
  bar.addEventListener('click', (e) => guard(async () => {
    const k = e.target.dataset.fmt; if (!k) return;
    if (k === 'fmt') return ACT.fmt(e.target);
    if (k === 'photo' || k === 'video') return addFiles(k + '/*', k === 'photo', async (l) => { const f = l.map((m) => { const x = document.createElement('figure'); x.dataset.media = m.id; x.dataset.kind = m.kind; x.append(document.createElement('figcaption')); dress(x); return x; }); r.insert(f); await ed.flush(); if (f.length > 1) setTimeout(() => toast(`사진 ${f.length}장을 넣었어`, '나란히 놓기', () => { f.forEach((x) => x.classList.add('w-h')); ed.touch(); })); });
    if (k === 'spell') return spellCheck();
    if (k === 'quote') return quoteSheet(r);
    if (k === 'line') return lineSheet(r);
    r.fmt(k);
  }));
};
function dress(f) {
  f.contentEditable = 'false'; const cap = $('figcaption', f); cap.contentEditable = 'true';
  const m = document.createElement(f.dataset.kind === 'video' ? 'video' : 'img'); m.dataset.src = f.dataset.media;
  if (f.dataset.kind === 'video') { m.controls = true; m.playsInline = true; m.preload = 'metadata'; } else m.alt = '';
  f.prepend(m); const b = document.createElement('button'); b.type = 'button'; b.className = 'ctl'; b.dataset.act = 'fig-menu'; b.setAttribute('aria-label', '사진·영상 메뉴'); b.innerHTML = ICON.more; f.append(b);
  Store.url(f.dataset.media).then((u) => { if (u) m.src = u; });
}

/* ---------- 책처럼 읽기 ---------- */
SCREENS.read = async (id, only) => {
  const b = Store.get(id); if (!b) return SCREENS.books();
  const list = Store.chapters(id).filter((c) => !only || c.id === only);
  const every = Store.chapters(id), me = every.findIndex((c) => c.id === only), near = [every[me - 1], me < 0 ? null : every[me + 1]];
  view.className = 'reader';
  view.innerHTML = `<div class="top"><a class="icon" href="${only ? '#/write/' + only : '#/book/' + id}" aria-label="돌아가기">${ICON.back}</a></div>${only ? '' : `<div style="max-width:320px;margin:20px auto 40px">${coverTag(b)}</div>`}
    ${list.map((c) => `<section>${heroView(c)}<div class="prose">${cleanHtml(c.html)}</div></section>`).join('')}${only ? `<nav class="near" aria-label="다른 편">${[['이전 편', near[0]], ['다음 편', near[1]]].map(([n, c]) => c ? `<a href="#/read/${id}/${c.id}"><span class="soft small">${n}</span>${esc(c.title || '제목 없는 편')}</a>` : '<span></span>').join('')}</nav>` : ''}`;
  $$('figure', view).forEach((f) => { const cap = $('figcaption', f); f.insertAdjacentHTML('afterbegin', mediaTag({ id: f.dataset.media, kind: f.dataset.kind }, f.dataset.kind === 'video' ? 'controls' : '')); if (f.firstChild.nodeName === 'IMG') f.firstChild.alt = cap?.textContent || ''; });
};

/* ---------- 설정 ---------- */
SCREENS.settings = async () => {
  const theme = (await Store.meta('theme')) || 'dark', lk = Lock.data, est = await navigator.storage?.estimate?.().catch(() => null), tn = Store.trash().length;
  view.innerHTML = `<div class="head"><h1>설정</h1></div>
  <section class="set"><h2>화면</h2><div class="seg">${[['dark', '블랙'], ['light', '아이보리'], ['auto', '기기 설정 따라가기']].map(([k, l]) => `<button class="btn" data-act="theme" data-v="${k}" aria-pressed="${k === theme}">${l}</button>`).join('')}</div></section>
  <section class="set"><h2>잠금</h2><p class="soft">앱 화면을 잠그는 기능이야. 저장된 글이 암호로 바뀌는 건 아니야.</p><div class="seg">${lk ? `<button class="btn" data-act="lock-set">비밀번호 바꾸기</button>${Lock.can ? `<button class="btn" data-act="face">${lk.face ? 'Face ID 끄기' : 'Face ID 켜기'}</button>` : ''}<button class="btn" data-act="lock-off">잠금 끄기</button>` : '<button class="btn wine" data-act="lock-set">비밀번호 만들기</button>'}</div></section>
  <section class="set"><h2>구글 드라이브 백업</h2>${Sync.linked() ? `<p>${esc(Sync.email)}<br><span class="soft">${Sync.busy ? '백업하는 중' : Sync.error ? esc(Sync.error) : Sync.last ? '마지막 백업 ' + new Date(Sync.last).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + (Sync.pending() ? `, 안 된 글 ${Sync.pending()}개` : '') : '아직 백업한 적이 없어'}</span></p><div class="seg"><button class="btn wine" data-act="sync" ${Sync.busy ? 'disabled' : ''}>지금 백업하기</button><button class="btn" data-act="days">예전 백업 되살리기</button><button class="btn" data-act="logout">로그아웃</button></div>`
    : `<p class="soft">로그인하면 글, 사진, 영상이 네 구글 드라이브에 백업돼. 노트북에서도 같은 계정으로 이어 쓸 수 있어.</p><div class="seg"><button class="btn wine" data-act="login" ${Sync.clientId ? '' : 'disabled'}>구글로 로그인</button><button class="btn" data-act="client">${Sync.clientId ? '클라이언트 ID 바꾸기' : '클라이언트 ID 넣기'}</button></div>${Sync.clientId ? '' : '<p class="soft small" style="margin-top:12px">처음 한 번은 구글에서 받은 클라이언트 ID를 넣어야 해.</p>'}`}</section>
  <section class="set"><h2>파일로 백업</h2><p class="soft">사진과 영상까지 파일 하나로 저장해. 로그인 없이도 돼.</p><div class="seg"><button class="btn" data-act="export">파일로 내보내기</button><button class="btn" data-act="import">파일에서 불러오기</button></div></section>
  <section class="set"><h2>휴지통</h2><p class="soft">지운 글은 직접 비우기 전까지 여기 남아.</p><a class="btn" href="#/trash">휴지통 열기 ${tn ? `(${tn})` : ''}</a></section>
  <section class="set"><h2>앱 버전 ${VERSION}</h2><button class="btn" data-act="update">새 버전 확인하기</button></section>
  ${est ? `<p class="soft small">이 기기에서 쓰는 공간 ${(est.usage / 1048576).toFixed(1)}MB</p>` : ''}`;
};
SCREENS.trash = async () => {
  const l = Store.trash(), kind = { memo: '메모', book: '책', chapter: '편' };
  view.innerHTML = `<div class="top"><a class="icon" href="#/settings" aria-label="설정으로">${ICON.back}</a>${l.length ? '<button class="end" data-act="purge">모두 비우기</button>' : ''}</div><div class="head"><h1>휴지통</h1></div>
    ${l.map((i) => `<div class="row" data-id="${i.id}"><div class="body"><span class="clip">${esc(i.type === 'memo' ? first(i) : i.title || '제목 없음')}</span><span class="meta">${kind[i.type]}</span></div><button class="text" data-act="untrash">되살리기</button></div>`).join('') || '<div class="empty">비어 있어</div>'}`;
};
async function setTheme(v) { const t = v === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : v; document.documentElement.dataset.theme = t; $('meta[name=theme-color]').content = t === 'light' ? '#F6F1E6' : '#141110'; }

/* ---------- 잠금 ---------- */
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))), un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const Lock = {
  data: null, on: false, can: false, pause: false, fails: 0, until: 0,
  async hash(code, salt) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']); return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 250000 }, k, 256)); },
  async save(d) { this.data = d; await Store.meta('lock', d); },
  async setCode(code) { const salt = crypto.getRandomValues(new Uint8Array(16)); await this.save({ ...(this.data || {}), salt: b64(salt), hash: await this.hash(code, salt) }); },
  async check(code) { return await this.hash(code, un64(this.data.salt)) === this.data.hash; },
  async addFace() {
    this.pause = true;
    try {
      const c = await navigator.credentials.create({ publicKey: { rp: { name: '일기장' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: '일기장', displayName: '일기장' }, challenge: crypto.getRandomValues(new Uint8Array(32)), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, timeout: 60000 } });
      await this.save({ ...this.data, face: b64(c.rawId) });
    } catch (e) { throw new Error(e.name === 'NotAllowedError' ? 'Face ID를 취소했거나 확인하지 못했어.' : 'Face ID를 켜지 못했어.'); } finally { this.pause = false; }
  },
  async face() {
    try {
      const c = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: un64(this.data.face), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
      if (new Uint8Array(c.response.authenticatorData)[32] & 4) return this.open();
    } catch (e) { /* 아래 안내로 */ }
    const m = $('#lock .err'); if (m) m.textContent = '확인하지 못했어. 다시 하거나 비밀번호를 넣어줘.';
  },
  show() {
    if (!this.data || this.on) return; this.on = true; ed?.flush().catch(() => {});
    const el = $('#lock'); view.inert = $('#tabs').inert = sheetEl.inert = true; view.style.visibility = 'hidden'; document.activeElement?.blur();
    el.innerHTML = `<form><h1>일기장</h1><input type="password" inputmode="numeric" autocomplete="off" aria-label="비밀번호" placeholder="비밀번호"><div class="err" role="alert"></div><div class="stack"><button class="btn wine big">열기</button>${this.data.face ? '<button type="button" class="btn big" id="face">Face ID로 열기</button>' : ''}${Sync.linked() && Sync.clientId ? '<button type="button" class="text" style="text-align:center" id="forgot">비밀번호를 잊었어</button>' : ''}</div></form>`;
    el.hidden = false;
    const f = $('form', el), i = $('input', el), er = $('.err', el);
    f.onsubmit = async (e) => {
      e.preventDefault(); const w = Math.ceil((this.until - Date.now()) / 1000);
      if (w > 0) { er.textContent = `${w}초 뒤에 다시 해줘.`; return; }
      if (await this.check(i.value)) return this.open();
      i.value = ''; this.fails++; if (this.fails % 5 === 0) this.until = Date.now() + 30000; er.textContent = '비밀번호가 달라.'; i.focus();
    };
    if ($('#face')) $('#face').onclick = () => this.face(); else i.focus();
    if ($('#forgot')) $('#forgot').onclick = () => { er.textContent = '연결된 구글 계정으로 확인할게.'; setTimeout(() => Sync.login('unlock'), 600); };
  },
  open() { this.on = false; this.fails = 0; this.away = 0; $('#lock').hidden = true; $('#lock').replaceChildren(); view.inert = $('#tabs').inert = sheetEl.inert = false; view.style.visibility = ''; }
};
function codeSheet(reset) {
  const old = Lock.data && !reset;
  sheet(`<h2>${Lock.data ? '비밀번호 바꾸기' : '비밀번호 만들기'}</h2><form class="stack">${old ? '<label class="field"><span>지금 비밀번호</span><input type="password" name="old" required autocomplete="off" autofocus></label>' : ''}<label class="field"><span>새 비밀번호 (4자리 이상)</span><input type="password" name="a" minlength="4" required autocomplete="off" ${old ? '' : 'autofocus'}></label><label class="field"><span>한 번 더</span><input type="password" name="b" minlength="4" required autocomplete="off"></label>${Sync.linked() ? '' : '<p class="soft small">구글 로그인을 연결하기 전에 비밀번호를 잊으면 열 방법이 없어.</p>'}<button class="btn wine">저장</button><button type="button" class="btn" data-do="close">닫기</button></form>`, { submit: async (f) => {
    if (f.get('a') !== f.get('b')) return toast('새 비밀번호 두 개가 서로 달라');
    if (old && !await Lock.check(f.get('old'))) return toast('지금 비밀번호가 달라');
    await Lock.setCode(f.get('a')); closeSheet(); await render(); toast('비밀번호를 저장했어');
  } });
}

/* ---------- 버튼이 하는 일 ---------- */
const rowId = (b) => b.closest('[data-id]').dataset.id;
const ACT = {
  async sync() { await ed?.flush(); if (!Sync.ready()) return Sync.login(); const ok = await Sync.run(); toast(ok ? '백업했어' : Sync.error); },
  'memo-menu'(b) {
    const id = rowId(b), l = Store.memos(), i = l.findIndex((m) => m.id === id), mv = async (k) => { await Store.moveTo(l, id, k, true); await render(); };
    menu(first(l[i]).slice(0, 30), [['over', '이 위에 끼워 넣기'], ['under', '이 아래에 끼워 넣기'], i > 0 && ['up', '위로 옮기기'], i < l.length - 1 && ['down', '아래로 옮기기'], ['long', '장편으로 잇기'], ['del', '삭제', 'danger']], { over: () => go('#/memo/new/over_' + id), under: () => go('#/memo/new/under_' + id), up: () => mv(i - 1), down: () => mv(i + 1), long: () => toLong(l[i]), del: () => removeItem(id, render) });
  },
  look: () => lookSheet(), hero: () => heroSheet(), info: () => infoSheet(), spell: () => spellCheck(),
  fmt(b) { const p = $('#fmt'), open = p.hidden; p.hidden = !open; const o = p.closest('.only'); if (o) o.hidden = !open; b.setAttribute('aria-expanded', open); b.classList.toggle('on', open); document.body.classList.toggle('fmt', open); if (open) ed.rich.mark(); },
  tag(b) { tag = tag === b.dataset.k ? '' : b.dataset.k; return render(); },
  'memo-photo': () => addFiles('image/*', true, (l) => memoParts((m) => { m.media = [...m.media, ...l]; })),
  'memo-video': () => addFiles('video/*', false, (l) => memoParts((m) => { m.media = [...m.media, ...l]; })),
  'memo-song': () => songSheet(), 'song-edit': (b) => songSheet(Number(b.dataset.i)),
  'memo-media'(b) { const i = Number(b.dataset.i), n = ed.item.media.length; menu('사진·영상', [i > 0 && ['up', '위로 옮기기'], i < n - 1 && ['down', '아래로 옮기기'], ['del', '빼기', 'danger']], { up: () => memoParts((m) => { m.media = swapAt(m.media, i, i - 1); }), down: () => memoParts((m) => { m.media = swapAt(m.media, i, i + 1); }), del: () => memoParts((m) => { m.media = m.media.filter((x, k) => k !== i); }) }); },
  async 'memo-del'() { await ed.flush(); const { id } = ed.item, s = ed.saved; ed = null; if (s) await removeItem(id); go('#/memos'); },
  async 'memo-long'() { await ed.flush(); if (!ed.saved) return toast('먼저 한 줄이라도 써줘'); toLong(ed.item); },
  day: (b) => { swap('#/calendar/' + b.dataset.day); return render(); },
  async 'book-new'() { go('#/book/' + (await newBook()).id); },
  'book-menu'() { const id = route[1]; menu('책', [['del', '책 삭제', 'danger']], { del: async () => { await ed.flush(); ed = null; await removeItem(id); go('#/books'); } }); },
  'cover-photo': () => addFiles('image/*', false, ([m]) => setBook({ cover: m.id })), 'cover-off': () => setBook({ cover: '' }),
  'cover-color'() { sheet(`<h2>표지 색</h2><div class="colors">${COLORS.map(([c, n]) => `<button data-do="c" data-c="${c}" style="background:${c}" aria-label="${n}" aria-pressed="${c === ed.item.color}"></button>`).join('')}</div><button class="opt soft" style="margin-top:16px" data-do="close">닫기</button>`, { c: async (b) => { closeSheet(); await setBook({ color: b.dataset.c }); } }); },
  async 'ch-new'() { await ed.flush(); go('#/write/' + (await addChapter(route[1], {})).id); },
  'from-memo': () => memoPicker(route[1]),
  'ch-menu'(b) {
    const id = rowId(b), bid = route[1], l = Store.chapters(bid), i = l.findIndex((c) => c.id === id), mv = async (k) => { await Store.moveTo(l, id, k, false); await render(); };
    const put = async (k) => { await ed.flush(); go('#/write/' + (await addChapter(bid, {}, k)).id); };
    menu(l[i].title || '제목 없는 편', [['over', '이 위에 새 편 끼우기'], ['under', '이 아래에 새 편 끼우기'], ['memo', '이 아래에 메모 가져오기'], i > 0 && ['up', '위로 옮기기'], i < l.length - 1 && ['down', '아래로 옮기기'], ['done', l[i].done ? '쓰는 중으로 바꾸기' : '완성으로 표시하기'], ['del', '삭제', 'danger']], { done: async () => { await Store.put({ ...Store.get(id), done: !l[i].done }); await render(); }, over: () => put(i), under: () => put(i + 1), memo: () => memoPicker(bid, i + 1), up: () => mv(i - 1), down: () => mv(i + 1), del: () => removeItem(id, render) });
  },
  async epub() {
    await ed.flush(); const l = Store.chapters(route[1]), d = l.filter((c) => c.done);
    if (!d.length || d.length === l.length) return ACT.makeBook(l);
    sheet(`<h2>어떤 편을 담을까?</h2><div class="stack"><button class="btn wine" data-do="d">완성한 ${d.length}편만</button><button class="btn" data-do="a">쓰는 중인 것까지 ${l.length}편</button><button class="btn" data-do="close">닫기</button></div>`, { d: () => { closeSheet(); return ACT.makeBook(d); }, a: () => { closeSheet(); return ACT.makeBook(l); } });
  },
  async makeBook(list) { const b = Store.get(route[1]); toast('전자책을 만드는 중'); const r = await makeEpub(b, list, (id) => Store.media(id)); $('#toast').replaceChildren(); await hand(r.blob, fileName(b.title) + '.epub', '전자책이 완성됐어', (r.missing ? `이 기기에 없는 사진·영상 ${r.missing}개는 빠졌어. ` : '') + '아이폰에서는 저장한 파일을 도서 앱으로 열면 돼.'); },
  'fig-menu'(b) { const f = b.closest('figure'), p = f.previousElementSibling, n = f.nextElementSibling, done = () => { if (!$('#body').lastElementChild || $('#body').lastElementChild.nodeName === 'FIGURE') $('#body').append(para()); ed.touch(); }; const w = (c) => () => { f.classList.remove('w-s', 'w-f', 'w-h'); if (c) f.classList.add(c); done(); }; menu('사진·영상', [['full', '화면 가득'], ['mid', '보통 크기'], ['small', '작게'], ['half', '반 크기 (옆 사진과 나란히)'], p && ['up', '위로 옮기기'], n && ['down', '아래로 옮기기'], ['del', '빼기', 'danger']], { full: w('w-f'), mid: w(''), small: w('w-s'), half: w('w-h'), up: () => { p.before(f); done(); }, down: () => { n.after(f); done(); }, del: () => { f.remove(); done(); } }); },
  async theme(b) { await Store.meta('theme', b.dataset.v); await setTheme(b.dataset.v); await render(); },
  'lock-set': () => codeSheet(),
  async face() { if (Lock.data.face) { await Lock.save({ ...Lock.data, face: '' }); } else await Lock.addFace(); await render(); },
  'lock-off'() { sheet('<h2>잠금 끄기</h2><form class="stack"><label class="field"><span>지금 비밀번호</span><input type="password" name="old" required autocomplete="off" autofocus></label><button class="btn wine">잠금 끄기</button><button type="button" class="btn" data-do="close">닫기</button></form>', { submit: async (f) => { if (!await Lock.check(f.get('old'))) return toast('비밀번호가 달라'); await Lock.save(null); closeSheet(); await render(); } }); },
  client() { sheet(`<h2>클라이언트 ID</h2><form class="stack"><label class="field"><span>구글에서 받은 클라이언트 ID</span><input type="text" name="id" required autocomplete="off" autocapitalize="off" spellcheck="false" autofocus value="${esc(Sync.clientId)}"></label><p class="small soft" style="margin:0">구글에 등록할 리디렉션 주소<br><code>${esc(Sync.here())}</code></p><button class="btn wine">저장</button><button type="button" class="btn" data-do="close">닫기</button></form>`, { submit: async (f) => { const v = f.get('id').trim(); if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) return toast('.apps.googleusercontent.com으로 끝나는 값을 넣어줘'); await Sync.set('clientId', v); closeSheet(); await render(); } }); },
  async update() {
    const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) return toast('이 브라우저에서는 확인할 수 없어');
    toast('확인하는 중'); try { await reg.update(); } catch (e) { throw new Error('인터넷 연결을 확인해줘.'); }
    if (!reg.installing && !reg.waiting) toast(`지금이 최신 버전이야 (${VERSION})`); else toast('새 버전을 받는 중이야. 곧 저절로 바뀌어');
  },
  login: () => Sync.login(), async logout() { await Sync.logout(); await render(); toast('로그아웃했어. 글은 이 기기에 그대로 있어'); },
  async days() { if (!Sync.ready()) return Sync.login(); const l = await Sync.days(); if (!l.length) return toast('아직 드라이브에 백업이 없어'); sheet(`<h2>예전 백업 되살리기</h2><p class="soft small">고른 날의 글로 되돌려. 그 뒤에 새로 쓴 글은 그대로 남아.</p>${l.map((f) => `<button class="opt" data-do="d" data-id="${esc(f.id)}">${f.name.slice(4, 14).replace(/-/g, '.')}</button>`).join('')}<button class="opt soft" data-do="close">닫기</button>`, { d: (b) => { const { id } = b.dataset; sheet('<h2>이 날로 되돌릴까?</h2><p class="soft">그 뒤에 고친 내용은 그날 내용으로 바뀌어.</p><div class="stack"><button class="btn wine" data-do="y">되돌리기</button><button class="btn" data-do="close">닫기</button></div>', { y: async () => { closeSheet(); toast('되살리는 중'); const n = await Sync.restoreDay(id); await render(); toast(`${n}개를 되살렸어`); } }); } }); },
  async export() { toast('백업 파일을 만드는 중'); const r = await Store.exportZip(); $('#toast').replaceChildren(); await hand(r.blob, `일기장-백업-${localDate()}.zip`, '백업 파일이 준비됐어', (r.missing ? `이 기기에 없는 사진·영상 ${r.missing}개는 빠졌어. ` : '') + '파일 앱이나 노트북처럼 잃어버리지 않을 곳에 저장해줘.'); },
  async import() { const [f] = await pick('.zip,application/zip'); if (!f) return; sheet(`<h2>백업을 불러올까?</h2><p class="soft">같은 글은 백업 내용으로 바뀌고, 백업에 없는 글은 그대로 남아.</p><div class="stack"><button class="btn wine" data-do="y">불러오기</button><button class="btn" data-do="close">닫기</button></div>`, { y: async () => { closeSheet(); toast('불러오는 중'); const n = await Store.importZip(f); await render(); toast(`${n}개를 불러왔어`); } }); },
  async untrash(b) { await Store.restore(rowId(b)); await render(); },
  purge() { sheet('<h2>휴지통을 비울까?</h2><p class="soft">비우면 이 앱에서 되살릴 수 없어.</p><div class="stack"><button class="btn wine" data-do="y">비우기</button><button class="btn" data-do="close">닫기</button></div>', { y: async () => { closeSheet(); await Store.purge(); await render(); } }); }
};
function toLong(m) {
  const put = async (bid) => { const c = await addChapter(bid, fromMemo(m)); go('#/write/' + c.id); };
  sheet(`<h2>어느 책에 이어 쓸까?</h2><p class="soft small">메모는 메모장에도 그대로 남아.</p>${Store.books().map((b) => `<button class="opt" data-do="b" data-id="${b.id}">${esc(b.title || '제목 없는 책')}</button>`).join('')}<button class="opt rose" data-do="n">새 책 만들기</button><button class="opt soft" data-do="close">닫기</button>`, { b: async (x) => { const { id } = x.dataset; closeSheet(); await put(id); }, n: async () => { closeSheet(); await put((await newBook()).id); } });
}
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-act]'); if (b && !b.disabled) guard(() => ACT[b.dataset.act](b)); });

/* ---------- 시작 ---------- */
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('diary') : null;
let auto;
function autoSync(ms) { clearTimeout(auto); if (Sync.ready() && navigator.onLine) auto = setTimeout(async () => { await ed?.flush().catch(() => {}); Sync.run(); }, ms); }
const quiet = () => sheetEl.hidden && !Lock.on && !ed;
Store.onchange = () => { bc?.postMessage(1); autoSync(8000); };
if (bc) bc.onmessage = () => guard(async () => { await Store.reload(); if (quiet() && !query) await render(); });
Sync.onstate = () => { const n = $('#notice'); if (n) n.innerHTML = backupNotice(); else if (route[0] === 'settings' && quiet()) render(); };
Sync.onmerged = async (ids) => { bc?.postMessage(1); if (ed && !ed.dirty && ids.includes(ed.item.id)) { ed = null; await render(); } else if (quiet()) await render(); };
addEventListener('hashchange', () => render());
addEventListener('pagehide', () => { ed?.flush(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { ed?.flush().catch(() => {}); Lock.away = Date.now(); }
  else { if (Lock.away && Date.now() - Lock.away > 60000 && !Lock.pause) Lock.show(); Lock.away = 0; autoSync(500); }
});
addEventListener('online', () => autoSync(500));
// 노트북 터치패드에 두 손가락이 스쳐서 확대되는 것만 막는다. Ctrl을 누른 확대와 Ctrl +, -는 그대로 된다.
let ctrl = false;
addEventListener('keydown', (e) => { ctrl = e.ctrlKey || e.metaKey; }); addEventListener('keyup', (e) => { ctrl = e.ctrlKey || e.metaKey; }); addEventListener('blur', () => { ctrl = false; });
addEventListener('wheel', (e) => { if (e.ctrlKey && !ctrl) e.preventDefault(); }, { passive: false });
if (window.visualViewport) { const f = () => { if (visualViewport.scale > 1.02) return; const k = Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop); document.documentElement.style.setProperty('--kb', k + 'px'); document.documentElement.classList.toggle('kb', k > 80); }; visualViewport.addEventListener('resize', f); visualViewport.addEventListener('scroll', f); }

// 아이폰은 글 쓰는 칸을 누를 때 화면을 저절로 확대한다. 손가락 확대는 그대로 된다.
if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) $('meta[name=viewport]').content += ', maximum-scale=1';

(async () => {
  try { await Store.open(); } catch (e) { view.textContent = '이 브라우저에서는 저장할 수 없어. 사생활 보호 모드라면 끄고 다시 열어줘.'; return; }
  const theme = (await Store.meta('theme')) || 'dark'; setTheme(theme);
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', async () => setTheme((await Store.meta('theme')) || 'dark'));
  await Sync.load(); Lock.data = (await Store.meta('lock')) || null;
  Lock.can = !!(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false));
  let back = null;
  try { back = await Sync.finishLogin(); } catch (e) { back = { error: '인터넷 연결을 확인하고 다시 로그인해줘.' }; }
  if (back?.purpose !== 'unlock') Lock.show();
  await render();
  if (back?.error) toast(back.error); else if (back?.purpose === 'unlock') codeSheet(true); else if (back) Sync.run().then((ok) => toast(ok ? '백업했어' : Sync.error));
  if (!back) autoSync(1500);
  // 맞춤법 사전을 미리 받아두면 인터넷 없이도 검사할 수 있다.
  setTimeout(() => { if (navigator.serviceWorker?.controller && navigator.onLine) ['ko-dict.bin', 'spell-worker.js'].forEach((f) => fetch(f).catch(() => {})); }, 12000);
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator && isSecureContext) { const had = navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; if (!ed && sheetEl.hidden) return location.reload(); toast('새 버전을 받았어', '새로고침', async () => { await ed?.flush(); location.reload(); }); }); navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch((e) => console.error(e)); }
})();
