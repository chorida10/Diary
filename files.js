'use strict';
/* ZIP 읽기·쓰기, 글 정리, 전자책(EPUB) 만들기 */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

// entries: [{name, data: string | Blob}]
async function makeZip(entries, type) {
  const enc = new TextEncoder(), parts = [], central = [];
  let pos = 0;
  const d = new Date();
  const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  for (const e of entries) {
    const name = enc.encode(e.name);
    const blob = typeof e.data === 'string' ? new Blob([e.data]) : e.data;
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const head = (sig, len) => { const b = new DataView(new ArrayBuffer(len)); b.setUint32(0, sig, true); return b; };
    const common = (b, o) => {
      b.setUint16(o, 20, true); b.setUint16(o + 2, 0x0800, true); b.setUint16(o + 4, 0, true);
      b.setUint16(o + 6, tm, true); b.setUint16(o + 8, dt, true); b.setUint32(o + 10, crc, true);
      b.setUint32(o + 14, blob.size, true); b.setUint32(o + 18, blob.size, true); b.setUint16(o + 22, name.length, true);
    };
    const l = head(0x04034b50, 30); common(l, 4);
    const c = head(0x02014b50, 46); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, pos, true);
    parts.push(l.buffer, name, blob);
    central.push(c.buffer, name);
    pos += 30 + name.length + blob.size;
  }
  const size = central.reduce((s, x) => s + x.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true); end.setUint32(16, pos, true);
  return new Blob([...parts, ...central, end.buffer], { type });
}

async function readZip(file) {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer());
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('이 일기장에서 만든 백업 파일이 아니야.');
  const count = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true);
  const cd = new DataView(await file.slice(at, at + size).arrayBuffer());
  const out = new Map(), dec = new TextDecoder();
  let p = 0;
  for (let i = 0; i < count; i++) {
    const method = cd.getUint16(p + 10, true), crc = cd.getUint32(p + 16, true), csize = cd.getUint32(p + 20, true);
    const nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true), lo = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nl));
    const lh = new DataView(await file.slice(lo, lo + 30).arrayBuffer());
    const start = lo + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    let blob = file.slice(start, start + csize);
    if (method === 8) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    else if (method !== 0) throw new Error('읽을 수 없는 압축 방식이야.');
    if (!name.endsWith('/') && crc32(new Uint8Array(await blob.arrayBuffer())) !== crc) throw new Error('백업 파일이 손상됐어.');
    out.set(name, blob);
    p += 46 + nl + xl + cl;
  }
  return out;
}

/* 글 꾸미기 이름표. hl 형광펜, cl 글씨색, sz 크기, ff 글씨체 */
const HL = { y: '#f4c850', p: '#e88aa0', g: '#7fb58f', b: '#7fa8d8' }, CL = { r: '#e39aa6', g: '#8fc1a0', o: '#d9c79a', s: '#ada394' }, CL0 = '#010203';
const SZ = { s: '2', l: '5', x: '6' }, FF = { g: 'dx-gothic', h: 'dx-hand' };
const hex = (c) => { const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(c || ''); if (m) return m[4] === '0' ? '' : '#' + m.slice(1, 4).map((x) => Number(x).toString(16).padStart(2, '0')).join(''); return (c || '').toLowerCase(); };
const keyOf = (map, v) => Object.keys(map).find((k) => map[k] === v) || '';
function styleOn(n, st) {
  const t = n.nodeName, o = { ...st }, c = n.style || {};
  if (t === 'B' || t === 'STRONG') o.b = true; if (t === 'I' || t === 'EM') o.i = true; if (t === 'U') o.u = true; if (t === 'S' || t === 'STRIKE' || t === 'DEL') o.s = true;
  if (c.fontWeight) o.b = c.fontWeight === 'bold' || Number(c.fontWeight) >= 600;
  if (c.fontStyle) o.i = c.fontStyle === 'italic';
  const td = c.textDecorationLine || c.textDecoration || ''; if (/underline/.test(td)) o.u = true; if (/line-through/.test(td)) o.s = true;
  if (c.backgroundColor) o.hl = keyOf(HL, hex(c.backgroundColor));
  if (c.color) o.cl = keyOf(CL, hex(c.color));
  if (t === 'FONT') { if (n.hasAttribute('color')) o.cl = keyOf(CL, hex(n.getAttribute('color'))); if (n.hasAttribute('size')) o.sz = keyOf(SZ, n.getAttribute('size')); if (n.hasAttribute('face')) o.ff = keyOf(FF, n.getAttribute('face').replace(/["']/g, '')); }
  if (t === 'SPAN') for (const x of n.classList) { const [g, v] = x.split('-'), m = { hl: HL, cl: CL, sz: SZ, ff: FF }[g]; if (m && Object.hasOwn(m, v)) o[g] = v; }
  return o;
}
function styleAt(body, n) { const up = []; for (; n && n !== body; n = n.parentNode) if (n.nodeType === 1) up.unshift(n); return up.reduce((st, x) => styleOn(x, st), {}); }

/* 허용한 태그만 남긴다. 저장, 불러오기, 전자책이 모두 이 함수를 지난다. */
const KEEP = { P: 'p', DIV: 'p', H1: 'h2', H2: 'h2', H3: 'h2', BLOCKQUOTE: 'blockquote', HR: 'hr', UL: 'ul', OL: 'ul', FIGURE: 'figure' };
const INNER = 'p,div,h1,h2,h3,blockquote,hr,figure,ul,ol';
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'BUTTON', 'IMG', 'VIDEO', 'IFRAME', 'OBJECT', 'SVG', 'MATH']);
const isId = (s) => /^[A-Za-z0-9-]{1,64}$/.test(s || '');

const shape = (to, n, list) => { const c = list.filter((x) => n.classList.contains(x)).join(' '); if (c) to.className = c; };
function cleanHtml(html) {
  const src = new DOMParser().parseFromString('<body>' + (html || ''), 'text/html').body;
  const doc = document.implementation.createHTMLDocument(''), root = doc.createElement('div');
  const bad = (n) => n.nodeType === 1 && (SKIP.has(n.nodeName.toUpperCase()) || n.classList.contains('ctl'));
  const collect = (n, st, out) => {
    if (n.nodeType === 3) { const t = n.data.replace(/\u200b/g, ''); if (t) out.push([t, st]); return; }
    if (n.nodeType !== 1 || bad(n)) return;
    if (n.nodeName === 'BR') { out.push(['\n', null]); return; }
    if (KEEP[n.nodeName] && out.length) out.push(['\n', null]);
    const s2 = styleOn(n, st); for (const c of n.childNodes) collect(c, s2, out);
  };
  /* 글자마다 실제로 걸린 모양을 계산해서 짧게 다시 쓴다. */
  const fill = (to, nodes) => {
    const out = []; for (const n of nodes) collect(n, {}, out);
    let last = null, lastKey = null;
    for (const [t, st] of out) {
      if (!st) { to.append(doc.createElement('br')); lastKey = null; continue; }
      const cls = ['hl', 'cl', 'sz', 'ff'].filter((g) => st[g]).map((g) => g + '-' + st[g]).join(' '), tags = [st.b && 'strong', st.i && 'em', st.u && 'u', st.s && 's'].filter(Boolean), key = cls + '|' + tags;
      if (key === lastKey) { last.append(t); last.normalize(); continue; }
      let n = to;
      if (cls) { const x = doc.createElement('span'); x.className = cls; n.append(x); n = x; }
      for (const g of tags) { const x = doc.createElement(g); n.append(x); n = x; }
      n.append(t); last = n; lastKey = key;
    }
    if (!to.hasChildNodes()) to.append(doc.createElement('br'));
  };
  const block = (from) => {
    let loose = [];
    const flush = () => { if (loose.some((n) => n.nodeType === 1 || n.data.trim())) { const p = doc.createElement('p'); fill(p, loose); root.append(p); } loose = []; };
    for (const n of from.childNodes) {
      if ((n.nodeType !== 1 && n.nodeType !== 3) || bad(n)) continue;
      const t = n.nodeType === 1 ? KEEP[n.nodeName] : null;
      if (t === 'hr') { flush(); const h = doc.createElement('hr'); shape(h, n, ['r-l', 'r-d']); root.append(h); continue; }
      if (t === 'figure') {
        flush(); if (!isId(n.dataset.media)) continue;
        const f = doc.createElement('figure'), c = doc.createElement('figcaption'), cap = n.querySelector('figcaption');
        f.dataset.media = n.dataset.media; f.dataset.kind = n.dataset.kind === 'video' ? 'video' : 'image'; shape(f, n, ['w-s', 'w-f', 'w-h']);
        c.textContent = cap ? cap.textContent.trim() : ''; f.append(c); root.append(f); continue;
      }
      if (t === 'ul') { flush(); const u = doc.createElement('ul'); if (n.classList.contains('al-c')) u.className = 'al-c'; for (const li of n.querySelectorAll('li')) { const x = doc.createElement('li'); fill(x, [...li.childNodes].filter((c) => !['UL', 'OL'].includes(c.nodeName))); u.append(x); } if (u.hasChildNodes()) root.append(u); continue; }
      if (n.nodeType === 1 && t !== 'blockquote' && n.querySelector(INNER)) { flush(); block(n); continue; }
      if (t) { flush(); const x = doc.createElement(t); shape(x, n, t === 'blockquote' ? ['al-c', 'q-m', 'q-l', 'q-b'] : ['al-c']); fill(x, n.childNodes); root.append(x); continue; }
      loose.push(n);
    }
    flush();
  };
  block(src);
  return root.innerHTML;
}
const htmlText = (html) => { const d = new DOMParser().parseFromString(html || '', 'text/html'); d.querySelectorAll('br').forEach((x) => x.replaceWith('\n')); d.querySelectorAll('p,h2,blockquote,figcaption,li').forEach((x) => x.append('\n')); return d.body.textContent.replace(/\n+/g, '\n').trim(); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/* 예전 메모(글자만 있는 것)를 줄 그대로 옮긴다. */
const linesHtml = (t) => String(t || '').split('\n').map((x) => '<p>' + (esc(x) || '<br>') + '</p>').join('');
const mediaIn = (html) => [...(html || '').matchAll(/data-media="([A-Za-z0-9-]+)"/g)].map((m) => m[1]);

function loadImage(blob) {
  return new Promise((ok, no) => {
    const i = new Image(), u = URL.createObjectURL(blob);
    i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 2000); };
    i.onerror = () => { URL.revokeObjectURL(u); no(new Error('이 사진은 열 수 없어.')); };
    i.src = u;
  });
}
async function drawCover(book, photo) {
  const W = 1200, H = 1800, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  await document.fonts.load('96px Gowun', '가').catch(() => {});
  g.fillStyle = book.color || '#5E1526'; g.fillRect(0, 0, W, H);
  if (photo) {
    const img = await loadImage(photo), s = Math.max(W / img.width, H / img.height);
    g.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, W, H);
  } else { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, 60, H); }
  g.fillStyle = '#F6F1E6'; g.textBaseline = 'top'; g.font = '100px Gowun, serif';
  const lines = []; let line = '', y = 200;
  for (const word of (book.title || '제목 없는 책').split(' ')) {
    const joined = line ? line + ' ' + word : word;
    if (g.measureText(joined).width <= 920) { line = joined; continue; }
    if (line) lines.push(line);
    line = '';
    for (const ch of word) { if (g.measureText(line + ch).width > 920) { lines.push(line); line = ''; } line += ch; }
  }
  lines.push(line);
  for (const l of lines.slice(0, 9)) { g.fillText(l, 140, y); y += 150; }
  g.font = '44px Gowun, serif'; g.fillText(book.subtitle || '', 140, H - 220, 920);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
async function makeEpub(book, chapters, getMedia) {
  const used = new Map();
  let missing = 0;
  const need = async (id) => {
    if (used.has(id)) return used.get(id);
    const m = await getMedia(id);
    if (!m) { missing++; used.set(id, null); return null; }
    const r = { id: 'm' + used.size, href: 'media/' + id + '.' + (EXT[m.blob.type] || 'bin'), type: m.blob.type || 'application/octet-stream', blob: m.blob };
    used.set(id, r); return r;
  };
  const page = (title, body) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="ko" xml:lang="ko"><head><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${body}</body></html>`;
  const strip = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const files = [];
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i], title = strip(ch.title || '제목 없는 편');
    const d = new DOMParser().parseFromString(cleanHtml(ch.html), 'text/html');
    for (const f of [...d.querySelectorAll('figure')]) {
      const m = await need(f.dataset.media), cap = f.querySelector('figcaption'), text = cap ? cap.textContent : '';
      if (!m) { f.remove(); continue; }
      const video = f.dataset.kind === 'video';
      f.removeAttribute('data-media'); f.removeAttribute('data-kind');
      const el = d.createElement(video ? 'video' : 'img');
      el.setAttribute('src', m.href);
      if (video) { el.setAttribute('controls', 'controls'); el.textContent = '이 앱에서는 영상을 볼 수 없어요.'; } else el.setAttribute('alt', text);
      f.prepend(el);
      if (cap && !text) cap.remove();
    }
    const ser = new XMLSerializer();
    const body = strip([...d.body.childNodes].map((n) => ser.serializeToString(n)).join(''));
    const banner = ch.banner ? await need(ch.banner) : null;
    files.push({ id: 'c' + (i + 1), href: `c${i + 1}.xhtml`, title, data: page(title, (banner ? `<div class="banner"><img src="${banner.href}" alt=""/></div>` : '') + `<h1${lookCls(ch.look) ? ` class="${lookCls(ch.look)}"` : ''}>${esc(title)}</h1>` + (ch.sub ? `<p class="sub${ch.look?.al ? ' al-c' : ''}">${esc(strip(ch.sub))}</p>` : '') + body) });
  }
  const photo = book.cover ? await getMedia(book.cover) : null;
  const cover = await drawCover(book, photo && photo.blob);
  const media = [...used.values()].filter(Boolean);
  const nav = page('차례', `<nav epub:type="toc" id="toc"><h1>차례</h1><ol>${files.map((f) => `<li><a href="${f.href}">${esc(f.title)}</a></li>`).join('')}</ol></nav>`);
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid" xml:lang="ko"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bid">urn:uuid:${esc(book.id)}</dc:identifier><dc:title>${esc(strip(book.title || '제목 없는 책'))}</dc:title><dc:language>ko</dc:language>${book.author ? `<dc:creator>${esc(strip(book.author))}</dc:creator>` : ''}<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta><meta name="cover" content="cover-image"/></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>${files.some((f) => /class="[^"]*ff-h/.test(f.data)) ? '<item id="hand" href="hand.woff2" media-type="font/woff2"/>' : ''}<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/><item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>${files.map((f) => `<item id="${f.id}" href="${f.href}" media-type="application/xhtml+xml"/>`).join('')}${media.map((m) => `<item id="${m.id}" href="${m.href}" media-type="${m.type}"/>`).join('')}</manifest>
<spine><itemref idref="cover"/><itemref idref="nav"/>${files.map((f) => `<itemref idref="${f.id}"/>`).join('')}</spine></package>`;
  const hand = files.some((f) => /class="[^"]*ff-h/.test(f.data)) ? await (await fetch('hand.woff2')).blob() : null;
  const css = (hand ? '@font-face{font-family:DiaryHand;src:url(hand.woff2)}' : '') + 'body{font-family:serif;line-height:1.9;margin:5%}h1{font-weight:normal;line-height:1.4;margin:1.5em 0 1em}h2{font-weight:normal;margin:2em 0 .8em}ul{margin:0 0 1.2em;padding-left:1.4em}.al-c{text-align:center}ul.al-c{list-style-position:inside;padding:0}.hl-y{background:#fbe7a8}.hl-p{background:#f6ccd5}.hl-g{background:#cfe6d5}.hl-b{background:#cfdff3}.cl-r{color:#8a2740}.cl-g{color:#2c6a49}.cl-o{color:#7a5f16}.cl-s{color:#6b645b}.sz-s{font-size:.82em}.sz-l{font-size:1.3em}.sz-x{font-size:1.7em}.ff-g{font-family:sans-serif}.ff-h,.tff-h{font-family:DiaryHand,cursive}.tff-g{font-family:sans-serif}.tal-c{text-align:center}.tsz-s{font-size:1.5em}.tsz-l{font-size:2.5em}.tcl-r{color:#8a2740}.tcl-g{color:#2c6a49}.tcl-o{color:#7a5f16}.tcl-s{color:#6b645b}.sub{color:#6b645b;margin-top:-.6em}.q-l{border-left:2px solid #8a2740;padding-left:1em}.q-b{border:1px solid #888;padding:1em}.q-m:before{content:"\\201C";display:block;font-size:2.4em;line-height:1}hr.r-l{width:100%}hr.r-d{border-top:3px dotted #888;width:15px}.w-s{width:60%;margin-left:auto;margin-right:auto}.w-h{display:inline-block;width:48%;margin:.5em 1%;vertical-align:top}p{margin:0 0 1.2em}blockquote{margin:1.5em}hr{width:30%;margin:2.5em auto;border:0;border-top:1px solid #888}figure{margin:1.5em 0;text-align:center}img,video{max-width:100%}figcaption{font-size:.85em}.banner img{width:100%}';
  const blob = await makeZip([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'OEBPS/content.opf', data: opf }, { name: 'OEBPS/nav.xhtml', data: nav }, { name: 'OEBPS/style.css', data: css },
    { name: 'OEBPS/cover.jpg', data: cover }, { name: 'OEBPS/cover.xhtml', data: page(book.title || '표지', '<div class="banner"><img src="cover.jpg" alt="표지"/></div>') },
    ...(hand ? [{ name: 'OEBPS/hand.woff2', data: hand }] : []),
    ...files.map((f) => ({ name: 'OEBPS/' + f.href, data: f.data })),
    ...media.map((m) => ({ name: 'OEBPS/' + m.href, data: m.blob }))
  ], 'application/epub+zip');
  return { blob, missing };
}
