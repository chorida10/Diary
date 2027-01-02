'use strict';
/* 글 꾸미기. 메모와 장편이 같이 쓴다.
   편집 중에는 브라우저가 다루는 태그(font 등)를 쓰고, 저장할 때 cleanHtml이 짧은 이름표로 바꾼다. */

const para = () => { const p = document.createElement('p'); p.append(document.createElement('br')); return p; };
const topOf = (body, n) => { if (!n || !body.contains(n)) return null; if (n === body) return null; while (n.parentNode !== body) n = n.parentNode; return n.nodeType === 1 ? n : null; };
const here = (body) => { const s = getSelection(), n = s.anchorNode; return n === body ? body.children[Math.min(s.anchorOffset, body.children.length - 1)] : topOf(body, n); };
const caret = (n, end) => { const r = document.createRange(); r.selectNodeContents(n); r.collapse(!end); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };

/* 저장된 이름표를 편집용 태그로 되돌린다. */
function liven(root) {
  for (const n of [...root.querySelectorAll('span[class]')]) {
    let out = null, inn = null;
    const wrap = (x) => { if (inn) inn.append(x); else out = x; inn = x; };
    const f = document.createElement('font');
    for (const c of n.classList) {
      const [g, v] = c.split('-');
      if (g === 'hl' && HL[v]) { const s = document.createElement('span'); s.style.backgroundColor = HL[v]; wrap(s); }
      if (g === 'cl' && CL[v]) f.setAttribute('color', CL[v]);
      if (g === 'sz' && SZ[v]) f.setAttribute('size', SZ[v]);
      if (g === 'ff' && FF[v]) f.setAttribute('face', FF[v]);
    }
    if (f.attributes.length) wrap(f);
    if (!out) continue;
    inn.append(...n.childNodes); n.replaceWith(out);
  }
}

const FMT = [
  ['모양', [['b', '<b>굵게</b>'], ['i', '<i>기울임</i>'], ['u', '<u>밑줄</u>'], ['s', '<s>취소선</s>']]],
  ['문단', [['h2', '소제목'], ['quote', '인용'], ['line', '구분선'], ['list', '목록'], ['center', '가운데']]],
  ['형광펜', [['hl:', '없음'], ['hl:y', '노랑'], ['hl:p', '분홍'], ['hl:g', '초록'], ['hl:b', '파랑']]],
  ['글씨색', [['cl:', '기본'], ['cl:r', '와인'], ['cl:g', '초록'], ['cl:o', '황금'], ['cl:s', '회색']]],
  ['크기', [['sz:s', '작게'], ['sz:', '보통'], ['sz:l', '크게'], ['sz:x', '아주 크게']]],
  ['글씨체', [['ff:', '바탕'], ['ff:g', '고딕'], ['ff:h', '손글씨']]]
];
const fmtPanel = () => `<div id="fmt" hidden>${FMT.map(([n, l]) => `<div class="frow" role="group" aria-label="${n}"><span>${n}</span><div>${l.map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="false"><span class="${/^\w+:\w/.test(k) ? k.replace(':', '-') : ''}">${t}</span></button>`).join('')}</div></div>`).join('')}</div>`;

function rich(body, onchange) {
  let range = null, pend = {};
  liven(body);
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* 지원 안 함 */ }
  const blank = () => body.classList.toggle('blank', body.children.length <= 1 && !body.textContent.trim() && !body.querySelector('figure,hr,li'));
  const changed = () => { if (!body.firstElementChild) { body.innerHTML = '<p><br></p>'; caret(body.firstElementChild); } blank(); onchange(); mark(); };
  const back = () => { const s = getSelection(); if (document.activeElement === body && s.rangeCount && body.contains(s.anchorNode) && s.anchorNode !== body) return; if (document.activeElement !== body) body.focus({ preventScroll: true }); if (range && body.contains(range.startContainer) && body.contains(range.endContainer)) { s.removeAllRanges(); s.addRange(range); } else caret(body.lastElementChild, true); };
  const blocks = () => {
    const r = getSelection().getRangeAt(0), a = topOf(body, r.startContainer) || here(body); let z = topOf(body, r.endContainer) || a;
    // 문단 끝까지 고르면 다음 문단 맨 앞까지 잡히는 경우가 있어 뺀다.
    if (z !== a && r.endOffset === 0 && !r.endContainer.previousSibling) z = z.previousElementSibling;
    const out = []; for (let n = a; n; n = n.nextElementSibling) { out.push(n); if (n === z) break; }
    return out.filter((n) => !['FIGURE', 'HR'].includes(n.nodeName));
  };
  const keepCaret = (fn) => {
    const s = getSelection(), p = [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset], first = fn();
    if (body.contains(p[0]) && body.contains(p[2]) && p[0] !== body) s.setBaseAndExtent(...p); else if (first) caret(first, true);
  };
  const as = (tag, from) => { const n = document.createElement(tag); if (from.classList?.contains('al-c')) n.className = 'al-c'; n.append(...from.childNodes); if (!n.hasChildNodes()) n.append(document.createElement('br')); return n; };
  const setBlocks = (kind, cls) => keepCaret(() => {
    let l = blocks(); if (!l.length) return null;
    if (kind === 'center') { const on = l.every((n) => n.classList.contains('al-c')); l.forEach((n) => { n.classList.toggle('al-c', !on); if (!n.className) n.removeAttribute('class'); }); return l[0]; }
    const tag = { h2: 'H2', quote: 'BLOCKQUOTE', list: 'UL' }[kind], off = cls === undefined ? l.every((n) => n.nodeName === tag) : cls === 'off';
    if (kind === 'list' && !off) {
      const ul = document.createElement('ul'); l[0].before(ul);
      l.forEach((n) => { if (n.nodeName === 'UL') ul.append(...n.children); else ul.append(as('li', n)); n.remove(); });
      return ul.firstElementChild;
    }
    l = l.flatMap((n) => { if (n.nodeName !== 'UL') return [n]; const ps = [...n.children].map((li) => as('p', li)); n.replaceWith(...ps); return ps; });
    if (kind === 'list') return l[0];
    return l.map((n) => { const x = as(off ? 'p' : tag, n); if (cls && !off) x.classList.add(cls); n.replaceWith(x); return x; })[0];
  });
  /* 커서만 있을 때 형광펜을 끄면 칠한 글 밖으로 커서를 꺼낸다. 다른 모양은 이어간다. */
  const leaveMark = (ex) => {
    const s = getSelection(); let a = null; const st = { ...styleAt(body, s.focusNode), ...pend };
    for (let n = s.focusNode; n && n !== body; n = n.parentNode) if (n.nodeType === 1 && n.style.backgroundColor) a = n;
    if (!a) return ex('hiliteColor', 'transparent');
    const r = document.createRange(); r.setStart(s.focusNode, s.focusOffset); r.setEndAfter(a);
    const rest = r.extractContents(), z = document.createTextNode('\u200b'); a.after(z, rest); if (!a.textContent) a.remove();
    s.collapse(z, 1);
    for (const [g, c] of [['b', 'bold'], ['i', 'italic'], ['u', 'underline'], ['s', 'strikeThrough']]) if (st[g]) ex(c);
    if (st.cl) ex('foreColor', CL[st.cl]); if (st.sz) ex('fontSize', SZ[st.sz]); if (st.ff) ex('fontName', FF[st.ff]);
  };
  const fmt = (k) => {
    back(); const [g, v] = k.split(':'), ex = (c, x) => { document.execCommand('styleWithCSS', false, false); document.execCommand(c, false, x); };
    const point = getSelection().isCollapsed;
    if (v === undefined && 'bius'.includes(g)) { const was = (pend[g] ?? styleAt(body, getSelection().focusNode)[g]) || ''; ex({ b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' }[g]); if (point) pend[g] = !was; }
    else if (v === undefined || g === 'quote') setBlocks(g, v);
    else {
      if (g === 'hl' && !v && point) leaveMark(ex); else if (g === 'hl') ex('hiliteColor', v ? HL[v] : 'transparent');
      if (g === 'cl') ex('foreColor', v ? CL[v] : CL0);
      if (g === 'sz') ex('fontSize', v ? SZ[v] : '3');
      if (g === 'ff') ex('fontName', v ? FF[v] : 'dx-batang');
      if (point) pend[g] = v;
    }
    const s = getSelection(); if (s.rangeCount) range = s.getRangeAt(0).cloneRange();
    changed();
  };
  const mark = () => {
    const p = document.querySelector('#fmt'); if (!p || p.hidden) return;
    const s = getSelection(), n = body.contains(s.anchorNode) ? (s.isCollapsed ? s.focusNode : range?.startContainer) : range?.startContainer, st = { ...(n && body.contains(n) ? styleAt(body, n) : {}), ...pend }, b = n && topOf(body, n);
    p.querySelectorAll('[data-f]').forEach((x) => { const [g, v] = x.dataset.f.split(':'); const on = v !== undefined ? (st[g] || '') === v : g === 'h2' ? b?.nodeName === 'H2' : g === 'quote' ? b?.nodeName === 'BLOCKQUOTE' : g === 'list' ? b?.nodeName === 'UL' : g === 'center' ? !!b?.classList.contains('al-c') : !!st[g]; x.setAttribute('aria-pressed', on); });
  };
  const insert = (nodes) => {
    back(); let at = here(body) || body.lastElementChild; const old = at, empty = at.nodeName === 'P' && !at.textContent.trim();
    for (const n of nodes) { at.after(n); at = n; }
    if (empty) old.remove();
    let p = at.nextElementSibling; if (!p || p.nodeName !== 'P' || p.textContent.trim()) { p = para(); at.after(p); }
    caret(p); changed();
  };
  body.addEventListener('input', () => { pend = {}; changed(); });
  body.addEventListener('pointerdown', () => { pend = {}; });
  body.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  body.addEventListener('drop', (e) => e.preventDefault());
  body.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    if (getSelection().anchorNode?.parentElement?.closest('figcaption') || e.target.closest?.('figcaption')) { e.preventDefault(); return; }
    const k = here(body), s = getSelection(); if (!k || !['BLOCKQUOTE', 'H2'].includes(k.nodeName)) return;
    const r = document.createRange(); r.selectNodeContents(k); r.setStart(s.focusNode, s.focusOffset);
    if (r.toString()) return;
    e.preventDefault(); const p = para(); k.after(p); caret(p); changed();
  });
  const onsel = () => {
    if (!body.isConnected) return document.removeEventListener('selectionchange', onsel);
    const s = getSelection(); if (s.rangeCount && body.contains(s.anchorNode)) { range = s.getRangeAt(0).cloneRange(); mark(); }
  };
  document.addEventListener('selectionchange', onsel);
  blank();
  const picked = () => range && !range.collapsed && body.contains(range.commonAncestorContainer) ? range.toString() : '';
  return { insert, fmt, mark, back, picked };
}
/* 누를 때 글의 선택이 풀리지 않게 한다. */
function holdFocus(el) { el.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); }

/* ---------- 키워드 칸 ---------- */
function keywordBox(el, get, set, known) {
  el.innerHTML = '<div class="chips"></div><input type="text" aria-label="키워드 넣기" placeholder="# 키워드" maxlength="40" autocomplete="off" enterkeyhint="done"><div class="chips tips" hidden></div>';
  const [box, input, tips] = el.children;
  const draw = () => {
    const have = get(), q = input.value.replace(/^#/, '').trim();
    box.replaceChildren(...have.map((k) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip on'; b.textContent = '#' + k + ' ×'; b.setAttribute('aria-label', k + ' 키워드 빼기'); b.onclick = () => { set(have.filter((x) => x !== k)); draw(); }; return b; }));
    box.hidden = !have.length;
    const more = known().filter((k) => !have.includes(k) && k.includes(q)).slice(0, 8);
    tips.replaceChildren(...more.map((k) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = '+ ' + k; b.onclick = () => { input.value = ''; set([...get(), k]); draw(); }; return b; }));
    tips.hidden = document.activeElement !== input || !more.length;
  };
  const add = () => { const l = input.value.split(/[,#]/).map((x) => x.trim()).filter(Boolean); if (!l.length) return; input.value = ''; set([...new Set([...get(), ...l])].slice(0, 20)); draw(); };
  let enter = false;
  input.onkeydown = (e) => { if (e.key !== 'Enter') return; if (e.isComposing) { enter = true; return; } e.preventDefault(); add(); };
  input.addEventListener('compositionend', () => { if (enter) { enter = false; setTimeout(add); } });
  input.oninput = (e) => { if (!e.isComposing && /[,]/.test(input.value)) add(); else draw(); };
  input.onfocus = draw; input.onblur = () => { add(); draw(); };
  holdFocus(tips); draw();
}
