'use strict';
/* 기기 안 저장소. 글은 items, 사진·영상은 media에 둔다.
   item.type: memo | book | chapter. 지운 글은 deleted 시각만 적고 휴지통에 남긴다. */

const Store = {
  db: null, items: new Map(), urls: new Map(), onchange: () => {},

  async open() {
    this.db = await new Promise((ok, no) => {
      const r = indexedDB.open('diary', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('items', { keyPath: 'id' });
        r.result.createObjectStore('media', { keyPath: 'id' });
        r.result.createObjectStore('meta');
      };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
    this.db.onversionchange = () => this.db.close();
    await this.reload();
  },
  async reload() { this.items = new Map((await this.tx('items', 'readonly', (s) => s.getAll())).map((i) => [i.id, i])); },
  tx(store, mode, fn) {
    return new Promise((ok, no) => {
      const t = this.db.transaction(store, mode), r = fn(t.objectStore(store));
      t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('저장하지 못했어.'));
    });
  },
  meta(k, v) { return v === undefined ? this.tx('meta', 'readonly', (s) => s.get(k)) : this.tx('meta', 'readwrite', (s) => { s.put(v, k); }); },

  all(type) { return [...this.items.values()].filter((i) => i.type === type && !i.deleted); },
  get(id) { const i = this.items.get(id); return i && !i.deleted ? i : null; },
  memos() { return this.all('memo').sort((a, b) => b.order - a.order || b.created - a.created); },
  books() { return this.all('book').sort((a, b) => b.order - a.order); },
  chapters(bookId) { return this.all('chapter').filter((c) => c.bookId === bookId).sort((a, b) => a.order - b.order || a.created - b.created); },
  trash() { return [...this.items.values()].filter((i) => i.deleted && !i.purged && !(i.type === 'chapter' && this.items.get(i.bookId)?.deleted === i.deleted)).sort((a, b) => b.deleted - a.deleted); },

  async put(...list) {
    const now = Date.now();
    const next = list.map((i) => ({ ...i, updated: Math.max(now, (this.items.get(i.id)?.updated || 0) + 1) }));
    await this.write(next); this.onchange(); return next[0];
  },
  async write(list) {
    await this.tx('items', 'readwrite', (s) => { list.forEach((i) => s.put(i)); });
    list.forEach((i) => this.items.set(i.id, i));
  },
  make(type, more) { const now = Date.now(); return { id: crypto.randomUUID(), type, created: now, updated: now, order: now, deleted: 0, ...more }; },

  async remove(id) {
    const i = this.items.get(id), now = Date.now();
    const kids = i.type === 'book' ? this.chapters(id) : [];
    await this.put(...[i, ...kids].map((x) => ({ ...x, deleted: now })));
  },
  async restore(id) {
    const i = this.items.get(id), at = i.deleted;
    const kids = i.type === 'book' ? [...this.items.values()].filter((c) => c.bookId === id && c.deleted === at) : [];
    const list = [i, ...kids];
    if (i.type === 'chapter' && !this.get(i.bookId)) {
      const p = this.items.get(i.bookId);
      list.push(p && !p.purged ? p : this.make('book', { id: i.bookId, title: '되살린 책', subtitle: '', author: '', color: '#5E1526', cover: '' }));
    }
    await this.put(...list.map((x) => ({ ...x, deleted: 0 })));
  },
  async purge() {
    const gone = [...this.items.values()].filter((i) => i.deleted && !i.purged);
    if (gone.length) await this.put(...gone.map((i) => ({ id: i.id, type: i.type, created: i.created, order: i.order, deleted: i.deleted, purged: true })));
    await this.tx('meta', 'readwrite', (s) => { gone.forEach((i) => s.delete('ver:' + i.id)); });
    await this.dropLooseMedia();
  },

  /* list: 화면에 보이는 순서, desc: 큰 숫자가 위인지. */
  async moveTo(list, id, index, desc) {
    const order = await this.slot(list.filter((x) => x.id !== id), index, desc);
    await this.put({ ...this.items.get(id), order });
  },
  async slot(list, index, desc) {
    const s = desc ? -1 : 1;
    index = Math.max(0, Math.min(list.length, index));
    if (!list.length) return Date.now();
    if (index === 0) return list[0].order - s * 1000;
    if (index === list.length) return list[list.length - 1].order + s * 1000;
    const a = list[index - 1].order, b = list[index].order;
    if (Math.abs(a - b) > 0.001) return (a + b) / 2;
    const base = list[0].order;
    await this.put(...list.map((x, k) => ({ ...x, order: base + s * k * 1000 })));
    return base + s * (index - 0.5) * 1000;
  },

  async addMedia(file) {
    const video = file.type.startsWith('video/');
    if (!video && !file.type.startsWith('image/')) throw new Error('사진이나 영상만 넣을 수 있어.');
    if (video && file.size > 200 * 1048576) throw new Error('영상이 너무 커. 200MB보다 작게 잘라서 넣어줘.');
    let blob;
    if (!video && file.type !== 'image/gif') {
      const img = await loadImage(file), k = Math.min(1, 2200 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
      if (!blob) throw new Error('이 사진은 넣을 수 없어.');
    } else blob = new Blob([await file.arrayBuffer()], { type: file.type });
    const id = crypto.randomUUID();
    await this.putMedia(id, blob);
    return { id, kind: video ? 'video' : 'image' };
  },
  media(id) { return this.tx('media', 'readonly', (s) => s.get(id)); },
  mediaIds() { return this.tx('media', 'readonly', (s) => s.getAllKeys()); },
  putMedia(id, blob) { return this.tx('media', 'readwrite', (s) => { s.put({ id, blob, created: Date.now() }); }); },
  async url(id) {
    if (!this.urls.has(id)) { const m = await this.media(id); if (!m) return null; this.urls.set(id, URL.createObjectURL(m.blob)); }
    return this.urls.get(id);
  },
  usedMedia() {
    const u = new Set();
    for (const i of this.items.values()) {
      if (i.purged) continue;
      (i.media || []).forEach((m) => u.add(m.id)); if (i.cover) u.add(i.cover); if (i.banner) u.add(i.banner); mediaIn(i.html).forEach((m) => u.add(m));
    }
    return u;
  },
  async dropLooseMedia() {
    const used = this.usedMedia(), ids = (await this.mediaIds()).filter((i) => !used.has(i));
    await this.tx('media', 'readwrite', (s) => { ids.forEach((i) => s.delete(i)); });
  },

  /* 글마다 나중에 고친 쪽을 남긴다. */
  async merge(list) {
    const newer = (list || []).map(safeItem).filter((i) => i && (!this.items.has(i.id) || i.updated > this.items.get(i.id).updated));
    if (newer.length) await this.write(newer);
    return newer.map((i) => i.id);
  },
  /* 예전 백업을 되살린다. 백업 뒤에 새로 쓴 글은 그대로 둔다. */
  async restoreFrom(list) {
    const ok = (list || []).map(safeItem).filter((i) => i && !i.purged && !i.deleted);
    if (ok.length) await this.put(...ok);
    return ok.length;
  },
  keywords() { const n = new Map(); for (const i of [...this.all('memo'), ...this.all('chapter')]) for (const k of i.keywords || []) n.set(k, (n.get(k) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map((x) => x[0]); },
  snapshot() { return { app: 'diary', version: 1, saved: new Date().toISOString(), items: [...this.items.values()] }; },

  async exportZip() {
    const entries = [{ name: 'diary.json', data: JSON.stringify(this.snapshot()) }];
    let missing = 0;
    for (const id of this.usedMedia()) { const m = await this.media(id); if (m) entries.push({ name: 'media/' + id + '.' + (EXT[m.blob.type] || 'bin'), data: m.blob }); else missing++; }
    return { blob: await makeZip(entries, 'application/zip'), missing };
  },
  async importZip(file) {
    const z = await readZip(file), j = z.get('diary.json');
    const data = j ? JSON.parse(await j.text()) : {};
    if (data.app !== 'diary' || !Array.isArray(data.items)) throw new Error('이 일기장에서 만든 백업 파일이 아니야.');
    const types = Object.fromEntries(Object.entries(EXT).map(([a, b]) => [b, a]));
    for (const [name, blob] of z) {
      const m = /^media\/([A-Za-z0-9-]+)\.(\w+)$/.exec(name);
      if (m && types[m[2]]) await this.putMedia(m[1], new Blob([await blob.arrayBuffer()], { type: types[m[2]] }));
    }
    return this.restoreFrom(data.items);
  }
};

/* 밖에서 들어온 글은 모양을 확인하고 정리해서 받는다. */
function safeItem(r) {
  if (!r || !isId(r.id) || !['memo', 'book', 'chapter'].includes(r.type)) return null;
  const n = (x) => Number.isFinite(x) ? x : 0, s = (x) => typeof x === 'string' ? x : '', list = (x) => Array.isArray(x) ? x : [];
  const i = { id: r.id, type: r.type, created: n(r.created), updated: n(r.updated), order: n(r.order), deleted: n(r.deleted) };
  if (r.purged) return { ...i, purged: true };
  const keywords = list(r.keywords).filter((k) => typeof k === 'string' && k.trim()).map((k) => k.trim().slice(0, 40)).slice(0, 20);
  const html = r.type === 'memo' ? cleanHtml(typeof r.html === 'string' ? r.html : linesHtml(s(r.text))) : '';
  const one = (v, l) => l.includes(v) ? v : '', k = r.look || {};
  const top = { sub: s(r.sub), banner: isId(r.banner) ? r.banner : '', bannerY: Math.max(0, Math.min(100, Number.isFinite(r.bannerY) ? r.bannerY : 50)), tall: !!r.tall, look: { al: one(k.al, ['c']), ff: one(k.ff, ['g', 'h']), sz: one(k.sz, ['s', 'l']), cl: one(k.cl, ['r', 'g', 'o', 's']) } };
  if (r.type === 'memo') return { ...i, title: s(r.title), ...top, keywords, html, date: /^\d{4}-\d\d-\d\d$/.test(r.date) ? r.date : '2027-01-01', text: typeof r.html === 'string' ? htmlText(html) : s(r.text),
    songs: list(r.songs).filter((x) => x && s(x.title)).map((x) => ({ title: s(x.title), artist: s(x.artist) })),
    media: list(r.media).filter((m) => m && isId(m.id)).map((m) => ({ id: m.id, kind: m.kind === 'video' ? 'video' : 'image' })) };
  if (r.type === 'book') return { ...i, title: s(r.title), subtitle: s(r.subtitle), author: s(r.author), color: /^#[0-9a-fA-F]{6}$/.test(r.color) ? r.color : '#5E1526', cover: isId(r.cover) ? r.cover : '' };
  if (!isId(r.bookId)) return null;
  return { ...i, bookId: r.bookId, title: s(r.title), keywords, html: cleanHtml(s(r.html)), ...top, done: !!r.done };
}
