'use strict';
/* 구글 로그인과 드라이브 백업. 드라이브 안의 이 앱 전용 숨은 폴더만 쓴다.
   diary.json = 지금 상태, day-날짜.json = 그날의 백업, m_아이디 = 사진·영상 */

const Sync = {
  clientId: '', token: '', expires: 0, email: '', last: 0, busy: null, error: '', onstate: () => {}, onmerged: () => {},
  API: 'https://www.googleapis.com/drive/v3/', UP: 'https://www.googleapis.com/upload/drive/v3/files',
  SCOPE: 'https://www.googleapis.com/auth/drive.appdata',

  async load() {
    for (const [k, d] of [['clientId', ''], ['token', ''], ['expires', 0], ['email', ''], ['last', 0]]) this[k] = (await Store.meta(k)) ?? d;
  },
  set(k, v) { this[k] = v; return Store.meta(k, v); },
  ready() { return !!this.token && Date.now() < this.expires - 60000; },
  linked() { return !!this.email; },
  pending() { return [...Store.items.values()].filter((i) => i.updated > this.last).length; },
  here() { return location.origin + location.pathname.replace(/index\.html$/, ''); },

  login(purpose) {
    const state = crypto.randomUUID();
    localStorage.setItem('diary-login', JSON.stringify({ state, purpose: purpose || 'backup', at: Date.now() }));
    const q = new URLSearchParams({ client_id: this.clientId, redirect_uri: this.here(), response_type: 'token', scope: this.SCOPE, state, include_granted_scopes: 'true' });
    if (this.email) q.set('login_hint', this.email); else q.set('prompt', 'select_account');
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
  },
  /* 구글에서 돌아온 주소를 읽고 바로 지운다. */
  async finishLogin() {
    if (!/[#&](access_token|error)=/.test(location.hash)) return null;
    const h = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', this.here());
    let want = null;
    try { want = JSON.parse(localStorage.getItem('diary-login')); } catch (e) { /* 없음 */ }
    localStorage.removeItem('diary-login');
    if (!want || want.state !== h.get('state') || Date.now() - want.at > 15 * 60000) return { error: '로그인을 확인하지 못했어. 다시 해줘.' };
    if (h.get('error')) return { error: h.get('error') === 'access_denied' ? '구글 로그인을 취소했어.' : '구글 로그인에 실패했어. (' + h.get('error').slice(0, 60) + ')' };
    if (!(h.get('scope') || '').split(' ').includes(this.SCOPE)) return { error: '드라이브 권한에 체크해야 백업할 수 있어. 다시 로그인해줘.' };
    const token = h.get('access_token'), expires = Date.now() + Number(h.get('expires_in') || 0) * 1000;
    const r = await fetch(this.API + 'about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) return { error: '구글 계정을 확인하지 못했어.' };
    const email = (await r.json()).user.emailAddress;
    if (want.purpose === 'unlock') {
      if (!this.email || email !== this.email) return { error: '이 일기장에 연결된 구글 계정이 아니야.' };
    } else if (this.email && email !== this.email) await this.set('last', 0);
    await this.set('token', token); await this.set('expires', expires); await this.set('email', email);
    return { purpose: want.purpose };
  },
  async logout() { for (const [k, v] of [['token', ''], ['expires', 0], ['email', ''], ['last', 0]]) await this.set(k, v); this.error = ''; this.onstate(); },

  async call(url, o = {}) {
    const r = await fetch(url, { ...o, headers: { Authorization: 'Bearer ' + this.token, ...(o.headers || {}) } });
    if (r.status === 401) { await this.set('token', ''); throw new Error('로그인이 만료됐어. 한 번 더 로그인해줘.'); }
    if (!r.ok) {
      const t = await r.text();
      if (/storageQuota/i.test(t)) throw new Error('구글 드라이브 용량이 가득 찼어.');
      throw new Error('구글 드라이브가 응답하지 않아. (' + r.status + ')');
    }
    return r;
  },
  async list() {
    const out = []; let page = '';
    do {
      const r = await (await this.call(this.API + 'files?' + new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: 'nextPageToken,files(id,name,createdTime,modifiedTime)', ...(page ? { pageToken: page } : {}) }))).json();
      out.push(...r.files); page = r.nextPageToken;
    } while (page);
    return out;
  },
  read(id) { return this.call(this.API + 'files/' + encodeURIComponent(id) + '?alt=media'); },
  async write(name, blob, id) {
    const r = await this.call(this.UP + (id ? '/' + encodeURIComponent(id) : '') + '?uploadType=resumable', {
      method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': blob.type },
      body: JSON.stringify(id ? {} : { name, parents: ['appDataFolder'] })
    });
    await this.call(r.headers.get('Location'), { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob });
  },
  del(id) { return this.call(this.API + 'files/' + encodeURIComponent(id), { method: 'DELETE' }); },

  run() {
    if (!this.busy) this.busy = this.go().then(() => { this.error = ''; return true; }, (e) => { this.error = e instanceof TypeError ? '인터넷 연결을 확인해줘.' : e.message; return false; })
      .finally(() => { this.busy = null; this.onstate(); });
    this.onstate();
    return this.busy;
  },
  async go() {
    // 드라이브 내용을 먼저 받아서 합친다. 하나라도 못 읽으면 여기서 멈추고 드라이브에 쓰지 않는다.
    const files = await this.list(), mains = files.filter((f) => f.name === 'diary.json');
    const changed = [];
    for (const f of mains) {
      const d = await (await this.read(f.id)).json();
      if (d.app !== 'diary' || !Array.isArray(d.items)) throw new Error('드라이브의 백업을 읽지 못했어. 그대로 두고 멈췄어.');
      changed.push(...await Store.merge(d.items));
    }
    const remote = new Map(files.filter((f) => f.name.startsWith('m_')).map((f) => [f.name.slice(2), f]));
    const local = new Set(await Store.mediaIds()), used = Store.usedMedia();
    for (const id of used) {
      if (local.has(id) && !remote.has(id)) { const m = await Store.media(id); await this.write('m_' + id, m.blob); }
      if (!local.has(id) && remote.has(id)) { await Store.putMedia(id, await (await this.read(remote.get(id).id)).blob()); changed.push(id); }
    }
    const at = Date.now(), body = new Blob([JSON.stringify(Store.snapshot())], { type: 'application/json' });
    await this.write('diary.json', body, mains[0] && mains[0].id);
    const today = 'day-' + localDate() + '.json', days = files.filter((f) => f.name.startsWith('day-')).sort((a, b) => b.name.localeCompare(a.name));
    await this.write(today, body, days.find((f) => f.name === today)?.id);
    for (const f of [...mains.slice(1), ...days.filter((f) => f.name !== today).slice(29)]) await this.del(f.id);
    // 휴지통까지 비운 사진·영상은 하루 지난 뒤 드라이브에서도 지운다.
    for (const [id, f] of remote) if (!used.has(id) && at - Date.parse(f.createdTime) > 86400000) await this.del(f.id);
    await this.set('last', at);
    if (changed.length) this.onmerged(changed);
  },
  async days() { return (await this.list()).filter((f) => /^day-\d{4}-\d\d-\d\d\.json$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name)); },
  async restoreDay(id) {
    const d = await (await this.read(id)).json();
    if (d.app !== 'diary') throw new Error('백업을 읽지 못했어.');
    const n = await Store.restoreFrom(d.items);
    await this.run(); return n;
  }
};
function localDate(d = new Date()) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
