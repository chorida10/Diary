'use strict';
/* 블로그처럼 쓰기: 제목 배경 사진과 꾸미기, 글자 수, 맞춤법, 예전 내용, 복사 */

/* ---------- 제목 ---------- */
const lookCls = (k) => ['al', 'ff', 'sz', 'cl'].filter((g) => k?.[g]).map((g) => `t${g}-${k[g]}`).join(' ');
const heroCls = (x) => ['hero', x.banner && 'photo', x.banner && x.tall && 'tall', lookCls(x.look)].filter(Boolean).join(' ');
const heroBg = (x) => x.banner ? `data-bg="${x.banner}" style="background-position:center ${x.bannerY ?? 50}%"` : '';
const heroEdit = (x, id, ph, small) => `<div id="hero" class="${heroCls(x)} ${small ? 'small' : ''}" ${heroBg(x)}><div class="hin"><textarea class="title" id="${id}" rows="1" maxlength="200" aria-label="제목" placeholder="${ph}">${esc(x.title)}</textarea><textarea class="sub" id="sub" rows="1" maxlength="200" aria-label="소제목" placeholder="소제목">${esc(x.sub || '')}</textarea></div><div class="heroacts"><button data-act="look">제목 꾸미기</button><button data-act="hero">${x.banner ? '배경 사진 바꾸기' : '배경 사진 넣기'}</button></div></div>`;
const heroView = (x) => `<div class="${heroCls(x)}" ${heroBg(x)}><div class="hin"><h1 class="title">${esc(x.title || '제목 없는 편')}</h1>${x.sub ? `<p class="sub">${esc(x.sub)}</p>` : ''}</div></div>`;
async function drawHero() {
  const h = $('#hero'), x = ed.item; if (!h) return;
  h.className = heroCls(x) + (h.classList.contains('small') ? ' small' : '');
  h.style.backgroundPosition = `center ${x.bannerY ?? 50}%`;
  const u = x.banner ? await Store.url(x.banner) : ''; h.style.backgroundImage = u ? `url("${u}")` : '';
  $('[data-act=hero]', h).textContent = x.banner ? '배경 사진 바꾸기' : '배경 사진 넣기';
  $$('textarea', h).forEach(grow);
}
const LOOK = [['정렬', 'al', [['', '왼쪽'], ['c', '가운데']]], ['글씨체', 'ff', [['', '바탕'], ['g', '고딕'], ['h', '손글씨']]], ['크기', 'sz', [['s', '작게'], ['', '보통'], ['l', '크게']]], ['색', 'cl', [['', '기본'], ['r', '와인'], ['g', '초록'], ['o', '황금'], ['s', '회색']]]];
function lookSheet() {
  sheet(`<h2>제목 꾸미기</h2>${LOOK.map(([n, g, l]) => `<div class="frow" role="group" aria-label="${n}"><span>${n}</span><div>${l.map(([v, t]) => `<button type="button" data-do="lk" data-g="${g}" data-v="${v}" aria-pressed="${(ed.item.look?.[g] || '') === v}">${t}</button>`).join('')}</div></div>`).join('')}<button class="opt soft" style="margin-top:12px" data-do="close">닫기</button>`, {
    lk: async (b) => { ed.item.look = { ...(ed.item.look || {}), [b.dataset.g]: b.dataset.v }; $$(`[data-g=${b.dataset.g}]`, sheetEl).forEach((x) => x.setAttribute('aria-pressed', x === b)); await drawHero(); ed.touch(); }
  });
  sheetEl.classList.add('clear');
}
const heroPhoto = () => addFiles('image/*', false, async ([m]) => { Object.assign(ed.item, { banner: m.id, bannerY: 50 }); ed.touch(); await ed.flush(); await drawHero(); heroSheet(); });
function heroSheet() {
  if (!ed.item.banner) return heroPhoto();
  const card = sheet(`<h2>배경 사진</h2><label class="field"><span>사진 위아래 위치</span><input type="range" id="hy" min="0" max="100" value="${ed.item.bannerY ?? 50}"></label>
    <div class="frow" role="group" aria-label="높이"><span>높이</span><div><button type="button" data-do="t" data-v="" aria-pressed="${!ed.item.tall}">보통</button><button type="button" data-do="t" data-v="1" aria-pressed="${!!ed.item.tall}">크게</button></div></div>
    <button class="opt" data-do="new">다른 사진 고르기</button><button class="opt danger" data-do="off">사진 빼기</button><button class="opt soft" data-do="close">닫기</button>`, {
    t: async (b) => { ed.item.tall = !!b.dataset.v; $$('[data-do=t]', sheetEl).forEach((x) => x.setAttribute('aria-pressed', x === b)); await drawHero(); ed.touch(); },
    new: () => { closeSheet(); return heroPhoto(); },
    off: async () => { closeSheet(); ed.item.banner = ''; await drawHero(); ed.touch(); }
  });
  sheetEl.classList.add('clear');
  $('#hy', card).oninput = (e) => { ed.item.bannerY = Number(e.target.value); $('#hero').style.backgroundPosition = `center ${e.target.value}%`; ed.touch(); };
}

/* ---------- 인용과 구분선 모양 ---------- */
const quoteSheet = (r) => sheet(`<h2>인용 모양</h2><div class="stack">${[['', '들여쓰기'], ['q-m', '큰따옴표'], ['q-l', '세로선'], ['q-b', '상자']].map(([c, n]) => `<button class="sample" data-do="q" data-c="${c}"><span class="prose"><blockquote class="${c}">${n}</blockquote></span></button>`).join('')}</div><button class="opt" data-do="q" data-c="off">인용 풀기</button><button class="opt soft" data-do="close">닫기</button>`, { q: (b) => { const { c } = b.dataset; closeSheet(); r.fmt('quote:' + c); } });
const lineSheet = (r) => sheet(`<h2>구분선 모양</h2><div class="stack">${[['', '짧은 선'], ['r-l', '긴 선'], ['r-d', '점 세 개']].map(([c, n]) => `<button class="sample" data-do="l" data-c="${c}" aria-label="${n}"><span class="prose"><hr class="${c}"></span></button>`).join('')}</div><button class="opt soft" data-do="close">닫기</button>`, { l: (b) => { const h = document.createElement('hr'); if (b.dataset.c) h.className = b.dataset.c; closeSheet(); r.insert([h]); } });

/* ---------- 글자 수 ---------- */
const size = (s) => { const t = s.replace(/[\n\u200b]/g, ''); return { all: [...t].length, bare: [...t.replace(/\s/g, '')].length }; };
const bodyEl = () => $('#memo-text') || $('#body');
const bodyText = (b) => [...b.childNodes].filter((n) => n.nodeName !== 'FIGURE').map((n) => n.textContent).join('\n');
function drawCount() { const c = $('#count'), b = bodyEl(); if (c && b) c.textContent = size(bodyText(b)).all.toLocaleString() + '자'; }
const chapterSize = (c) => size(htmlText(c.html)).all;
function infoSheet() {
  const b = bodyEl(), n = size(bodyText(b)), sel = ed.rich.picked(), s = sel ? size(sel) : null, memo = ed.item.type === 'memo';
  sheet(`<h2>글 정보</h2><dl class="info"><div><dt>띄어쓰기 포함</dt><dd>${n.all.toLocaleString()}자</dd></div><div><dt>띄어쓰기 빼고</dt><dd>${n.bare.toLocaleString()}자</dd></div>${s ? `<div><dt>선택한 부분</dt><dd>${s.all.toLocaleString()}자</dd></div>` : ''}<div><dt>200자 원고지</dt><dd>약 ${Math.ceil(n.all / 200)}장</dd></div><div><dt>읽는 시간</dt><dd>약 ${Math.max(1, Math.round(n.all / 500))}분</dd></div></dl>
    <button class="opt" data-do="spell">맞춤법 검사하기</button><button class="opt" data-do="copy">블로그에 붙여 넣게 복사하기</button><button class="opt" data-do="old">예전 내용으로 되돌리기</button>${memo ? '' : `<button class="opt" data-do="done">${ed.item.done ? '쓰는 중으로 바꾸기' : '완성으로 표시하기'}</button>`}<button class="opt soft" data-do="close">닫기</button>`, {
    spell: () => { closeSheet(); return spellCheck(); }, copy: () => copyPost(), old: () => { closeSheet(); return Versions.open(); },
    done: () => { closeSheet(); ed.item.done = !ed.item.done; ed.touch(); toast(ed.item.done ? '완성으로 표시했어' : '쓰는 중으로 바꿨어'); }
  });
}
async function copyPost() {
  await ed.flush(); const d = new DOMParser().parseFromString(ed.item.html, 'text/html'), x = ed.item;
  const css = { 'hl-y': 'background-color:#fbe7a8', 'hl-p': 'background-color:#f6ccd5', 'hl-g': 'background-color:#cfe6d5', 'hl-b': 'background-color:#cfdff3', 'cl-r': 'color:#8a2740', 'cl-g': 'color:#2c6a49', 'cl-o': 'color:#7a5f16', 'cl-s': 'color:#6b645b', 'sz-s': 'font-size:13px', 'sz-l': 'font-size:19px', 'sz-x': 'font-size:24px', 'al-c': 'text-align:center' };
  const pics = d.querySelectorAll('figure').length; d.querySelectorAll('figure').forEach((f) => { const p = d.createElement('p'); p.textContent = '[사진] ' + f.textContent; f.replaceWith(p); });
  d.querySelectorAll('[class]').forEach((n) => { const st = [...n.classList].map((c) => css[c]).filter(Boolean).join(';'); n.removeAttribute('class'); if (st) n.setAttribute('style', st); });
  const head = [x.title, x.sub].filter(Boolean), plain = [...head, '', htmlText(d.body.innerHTML)].join('\n').trim();
  const html = (x.title ? `<h1>${esc(x.title)}</h1>` : '') + (x.sub ? `<p>${esc(x.sub)}</p>` : '') + d.body.innerHTML;
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]); } catch (e) { await navigator.clipboard.writeText(plain); }
  closeSheet(); toast(pics ? '복사했어. 사진은 [사진] 자리에 직접 넣어줘' : '복사했어. 블로그에 붙여 넣으면 돼');
}

/* ---------- 예전 내용. 이 기기에만 글마다 20개까지 남긴다. ---------- */
const Versions = {
  async keep(i, force) {
    if (!i || i.type === 'book') return;
    const k = 'ver:' + i.id, l = (await Store.meta(k)) || [], z = l[l.length - 1], html = i.html ?? linesHtml(i.text);
    if (z && ((!force && Date.now() - z.at < 600000) || (z.html === html && z.title === (i.title || '')))) return;
    if (!htmlText(html) && !i.title) return;
    await Store.meta(k, [...l, { at: Date.now(), title: i.title || '', sub: i.sub || '', html }].slice(-20));
  },
  async open() {
    await ed.flush(); const id = ed.item.id, l = ((await Store.meta('ver:' + id)) || []).slice().reverse();
    if (!l.length) return toast('아직 남아 있는 예전 내용이 없어');
    const when = (t) => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    sheet(`<h2>예전 내용</h2><p class="soft small">이 기기에서 쓴 것만 남아 있어.</p>${l.map((v, i) => `<button class="opt" data-do="v" data-i="${i}"><span class="clip1"><span class="rose">${when(v.at)}</span> ${esc(v.title || htmlText(v.html).slice(0, 40))}</span></button>`).join('')}<button class="opt soft" data-do="close">닫기</button>`, {
      v: (b) => { const v = l[b.dataset.i]; sheet(`<h2>${when(v.at)}</h2><div class="prose peek">${v.title ? `<h2>${esc(v.title)}</h2>` : ''}${cleanHtml(v.html)}</div><div class="stack"><button class="btn wine" data-do="y">이 내용으로 되돌리기</button><button class="btn" data-do="close">닫기</button></div>`, { y: async () => {
        closeSheet(); const cur = Store.get(id); await this.keep(cur, true);
        await Store.put({ ...cur, title: v.title, sub: v.sub, html: cleanHtml(v.html), ...(cur.type === 'memo' ? { text: htmlText(v.html) } : {}) });
        ed = null; await render(); toast('되돌렸어. 방금 내용도 예전 내용에 남아 있어');
      } }); }
    });
  }
};

/* ---------- 맞춤법 ---------- */
const jong = (c) => (c.charCodeAt(0) - 0xAC00) % 28;
const FIX = [
  [/됬/g, '됐', "'되었'을 줄인 말은 '됐'이야"], [/되(요|서|도|야)$/, '돼$1', "'되어'로 바꿔 말이 되면 '돼'를 써"], [/^않(되|돼|하)/, '안 $1', "아니라는 뜻이면 '안'을 써"],
  [/뵈요/g, '봬요', "'뵈어요'를 줄인 말이야"], [/^몇일/, '며칠', "'며칠'만 맞는 말이야"], [/^왠만/, '웬만', "'왠'은 '왠지'에만 써"], [/^웬지/, '왠지', "'왜인지'를 줄인 말이야"], [/^왠일/, '웬일', "'왠'은 '왠지'에만 써"], [/^왠$/, '웬', "'왠'은 '왠지'에만 써"],
  [/^금새/, '금세', "'금시에'를 줄인 말이야"], [/^어의(없|가|는)/, '어이$1', "'어이없다'가 맞아"], [/오랫만/, '오랜만', "'오래간만'을 줄인 말이야"], [/^설레임/, '설렘', "'설레다'라서 '설렘'이야"], [/^바래요$/, '바라요', "바란다는 뜻이면 '바라요'야"],
  [/어떻해/, '어떡해', "'어떻게 해'를 줄인 말이야"], [/어떡게/, '어떻게', ''], [/역활/, '역할', ''], [/희안(하|한|해|했)/, '희한$1', ''], [/^(일일|곰곰|틈틈|번번|깨끗|따뜻|느긋|반듯|버젓)히$/, '$1이', "이 말은 '-이'로 적어"], [/^(구지|궂이)$/, '굳이', ''],
  [/^요세$/, '요새', "'요사이'를 줄인 말이야"], [/들어나(다|고|는|지|면|서|기)/, '드러나$1', "겉으로 보인다는 뜻이면 '드러나다'야"], [/건들이/, '건드리', ''], [/통채로/, '통째로', ''], [/^내노라/, '내로라', ''], [/(치뤘|치루었)/, '치렀', "'치르다'가 맞아"], [/담궜/, '담갔', "'담그다'라서 '담갔'이야"], [/잠궜/, '잠갔', "'잠그다'라서 '잠갔'이야"], [/삼가하/, '삼가', ''], [/눈쌀/, '눈살', ''],
  [/([할갈볼올될쓸알살을킬낼])수(있|없)/, '$1 수 $2', "'수'는 앞뒤로 띄어 써"], [/([할갈볼올될쓸알을킬낼])수$/, '$1 수', "'할 수 있다'의 '수'는 띄어 써"], [/(거|것)같/, '$1 같', "'같다'는 띄어 써"], [/뿐만아니라/, '뿐만 아니라', '띄어 써']
];
function fixWord(w) {
  let out = w, why = '';
  for (const [re, to, y] of FIX) { const n = out.replace(re, to); if (n !== out) { out = n; why ||= y; } }
  const m = /^(.*)께(요?)$/.exec(out); // 할께 → 할게. '부모님들께' 같은 높임말은 둔다.
  if (m && m[1] && jong(m[1].slice(-1)) === 8 && !/[들딸늘]$/.test(m[1])) { out = m[1] + '게' + m[2]; why ||= "소리는 '께'여도 '게'로 적어"; }
  return out === w ? null : { sug: [out], why };
}
const Spell = {
  w: null, n: 0, wait: new Map(),
  ask(words) {
    if (!this.w) {
      this.w = new Worker('spell-worker.js');
      this.w.onmessage = (e) => { const p = this.wait.get(e.data.id); this.wait.delete(e.data.id); if (e.data.error) { p?.[1](new Error(e.data.error)); this.stop(); } else p?.[0](e.data.out); };
      this.w.onerror = (e) => { e.preventDefault?.(); this.stop(); };
    }
    return new Promise((ok, no) => { const id = ++this.n; this.wait.set(id, [ok, no]); this.w.postMessage({ id, words }); setTimeout(() => { if (this.wait.has(id)) this.stop(); }, 40000); });
  },
  stop() { this.w?.terminate(); this.w = null; for (const p of this.wait.values()) p[1](new Error('사전')); this.wait.clear(); }
};
const HAN = '가-힣';
/* 글을 문단마다 모은다. 꾸민 글씨 때문에 나뉜 낱말도 하나로 본다. */
function pieces() {
  const body = bodyEl(), out = $$('#hero textarea').map((el) => ({ el, text: el.value }));
  for (const b of $$('p,h2,blockquote,li,figcaption', body)) {
    if (b.querySelector('p,h2,blockquote,li')) continue;
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), nodes = []; let n, text = '';
    while ((n = w.nextNode())) { nodes.push([n, text.length]); text += n.data; }
    if (text) out.push({ nodes, text });
  }
  return out;
}
function swapWord(from, to) {
  const re = new RegExp(`(?<![${HAN}])${from}(?![${HAN}])`, 'g'); let n = 0;
  for (const p of pieces()) {
    if (p.el) { const v = p.text.replace(re, () => { n++; return to; }); if (v !== p.text) { p.el.value = v; grow(p.el); } continue; }
    for (const m of [...p.text.matchAll(re)].reverse()) {
      const at = (k, end) => { let r = p.nodes[0]; for (const x of p.nodes) if (end ? x[1] < k : x[1] <= k) r = x; return [r[0], k - r[1]]; };
      const [a, ai] = at(m.index), [z, zi] = at(m.index + from.length, true), r = document.createRange();
      if (a === z) a.replaceData(ai, zi - ai, to); else { r.setStart(a, ai); r.setEnd(z, zi); r.deleteContents(); a.insertData(ai, to); }
      n++;
    }
  }
  if (n) { ed.touch(); drawCount(); }
  return n;
}
async function spellCheck() {
  const ps = pieces(), known = new Set((await Store.meta('words')) || []), seen = new Map();
  for (const p of ps) for (const m of p.text.matchAll(new RegExp(`[${HAN}]+`, 'g'))) if (!seen.has(m[0]) && !known.has(m[0])) seen.set(m[0], [p.text.slice(Math.max(0, m.index - 12), m.index), p.text.slice(m.index + m[0].length, m.index + m[0].length + 12)]);
  if (!seen.size) return toast('검사할 글이 없어');
  toast('맞춤법을 보는 중'); const found = [], rest = []; let note = '';
  for (const w of seen.keys()) { const f = fixWord(w); if (f) found.push({ w, ...f }); else if (w.length > 1) rest.push(w); }
  try { const out = await Spell.ask(rest); for (const w of Object.keys(out)) found.push({ w, sug: (out[w] || []).filter((s) => s !== w).slice(0, 3), why: '' }); } catch (e) { console.error(e); note = '사전을 열지 못해서 자주 틀리는 말만 봤어. 인터넷에 연결하고 다시 해줘.'; }
  $('#toast').replaceChildren();
  const order = [...seen.keys()]; found.sort((a, b) => order.indexOf(a.w) - order.indexOf(b.w));
  if (!found.length) return sheet(`<h2>맞춤법</h2><p>${note || '틀린 낱말을 못 찾았어.'}</p><p class="soft small">띄어쓰기와 문맥은 다 못 잡으니까 중요한 글은 한 번 더 읽어봐.</p><button class="opt soft" data-do="close">닫기</button>`);
  const close = (b) => { b.closest('.fix').remove(); const n = $$('.fix', sheetEl).length; $('#left').textContent = n ? `${n}개 남았어` : '다 봤어'; };
  sheet(`<h2>맞춤법</h2><p class="soft small"><span id="left">${found.length}개 찾았어</span>. 이름이나 새로 생긴 말도 나올 수 있어. 띄어쓰기는 일부만 잡아.${note ? '<br>' + note : ''}</p>${found.map((f) => { const [a, z] = seen.get(f.w); return `<div class="fix" data-w="${f.w}"><p>${esc(a)}<mark>${f.w}</mark>${esc(z)}</p>${f.why ? `<p class="soft small">${f.why}</p>` : ''}<div class="chips">${f.sug.map((s) => `<button class="chip on" data-do="fix" data-s="${esc(s)}">${esc(s)}</button>`).join('')}<button class="chip" data-do="skip">그대로</button><button class="chip" data-do="know">맞는 말로 기억</button></div></div>`; }).join('')}<button class="opt soft" data-do="close">닫기</button>`, {
    fix: (b) => { swapWord(b.closest('.fix').dataset.w, b.dataset.s); close(b); }, skip: close,
    know: async (b) => { await Store.meta('words', [...new Set([...((await Store.meta('words')) || []), b.closest('.fix').dataset.w])]); close(b); }
  });
}
