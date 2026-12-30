/* E-TekTok Konten (Supabase) – bewusst datensparsam, kein Überwachungstool.
 * Gespeichert wird nur:
 *   - Konto (Benutzername, Vorname, Rolle)
 *   - der eigene App-Fortschritt (Tabelle progress, NUR der Azubi selbst kann ihn lesen, auch der Ausbilder nicht)
 *   - Nutzung als Summe: wie viele Azubis an einem Tag aktiv waren (Tabelle usage_daily, ohne Namen)
 *   - freiwillige Meldungen "Versteh ich nicht" (auf Wunsch anonym)
 *   - Likes, Kommentare, Teilen (social.js)
 * ETT.event(...) aus index.html wird nicht mehr ausgewertet (bleibt als leere Schnittstelle).
 * Konfiguration: config.js (wird automatisch geladen), Supabase-Client lokal in vendor/supabase.js.
 * Ohne config.js läuft alles nur lokal im Browser, ohne Login.
 *
 * Datenbank nicht erreichbar (z. B. Supabase-Projekt pausiert, kein Internet):
 *   - Wer sich auf dem Gerät schon mal angemeldet hat, lernt normal weiter (ETT.mode 'offline').
 *   - Fortschritt, Likes und "Versteh ich nicht" bleiben im Gerät und werden nachgeschickt, sobald der Server wieder da ist.
 *   - Mehrere Geräte überschreiben sich nicht: merge() führt lokalen Stand, letzten gemeinsamen Stand und Serverstand zusammen.
 */
(function () {
  'use strict';
  const ETT = window.ETT = { mode: 'off', ready: false, isOwner: false, event() { }, flush, openDashboard, logout, unclear, queueLike, _merge: merge };
  let sb = null, uid = null, me = null, cfg = null;
  let writing = false, at, needLogin = false, leaving = false, connecting = null, social = false;   // at: updated_at der Serverzeile (undefined = unbekannt, null = keine Zeile)
  const APP_KEY = 'etektok1', UID_KEY = 'etektok-uid', AUTH_KEY = 'etektok-auth', ME_KEY = 'etektok-me',
    BASE_KEY = 'etektok-base', PEND_KEY = 'etektok-pending', OUT_KEY = 'etektok-outbox', STASH = 'etektok-stash-';
  const loadScript = src => new Promise((ok, no) => { const x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = no; document.head.appendChild(x); });
  const base = (() => { const c = document.currentScript; return c ? c.src.replace(/[^/]*$/, '') : ''; })();
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
  // Einladungslink: ...?code=XYZ öffnet direkt die Registrierung mit vorausgefülltem Code
  const invite = (() => {
    try {
      const u = new URL(location.href), c = u.searchParams.get('code');
      if (!c) return sessionStorage.getItem('etektok-invite') || '';
      sessionStorage.setItem('etektok-invite', c);
      u.searchParams.delete('code'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
      return c;
    } catch (e) { return ''; }
  })();
  const inviteLink = code => location.origin + location.pathname + '?code=' + encodeURIComponent(code);
  const titleOf = id => { const a = window.ETT_APP || {}; return (a.modById && a.modById[id] && a.modById[id].h) || (a.byId && a.byId[id] && a.byId[id].h) || id; };

  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn('[ETT] Speicher voll?', e); return false; } };

  /* ---------- Server erreichbar? ---------- */
  // 540 = Supabase-Projekt pausiert, 502-504/52x/544 = Server startet oder hängt. Wie "kein Netz" behandeln,
  // sonst wirft der Supabase-Client bei 540 die gespeicherte Anmeldung weg.
  const DOWN = s => s === 540 || s === 544 || (s >= 502 && s <= 504) || (s >= 520 && s <= 530);
  async function serverFetch(u, o) {
    const r = await fetch(u, o);
    if (DOWN(r.status)) throw new TypeError('Failed to fetch (Server ' + r.status + ')');
    return r;
  }
  const isNetErr = e => /failed to fetch|fetch failed|load failed|networkerror|network|timeout/i.test(String(e && e.message || e));
  async function probe() {
    try { await withTimeout(serverFetch(cfg.supabaseUrl + '/rest/v1/profiles?select=id&limit=1', { headers: { apikey: cfg.supabaseKey }, cache: 'no-store' }), 6000); return true; }
    catch (e) { return false; }
  }

  /* ---------- Stände zusammenführen (b = letzter gemeinsamer Stand, l = Gerät, r = Server) ---------- */
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  function same(a, b) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
    if (!isObj(a) || !isObj(b)) return false;
    const k = Object.keys(a).filter(x => a[x] !== undefined), m = Object.keys(b).filter(x => b[x] !== undefined);
    return k.length === m.length && k.every(x => same(a[x], b[x]));
  }
  function merge(b, l, r) {
    if (!isObj(l)) return r; if (!isObj(r)) return l;
    const base = isObj(b) ? b : null, out = mergeVal('', base || undefined, l, r, base);
    // Dieselbe Frage auf zwei Geräten gelöst: die 10 XP nur einmal zählen
    if (base && !same(l.xp, base.xp) && !same(r.xp, base.xp)) {
      const bx = base.xpq || {}, rx = r.xpq || {};
      out.xp = Math.max(0, out.xp - 10 * Object.keys(l.xpq || {}).filter(q => l.xpq[q] && rx[q] && !bx[q]).length);
    }
    return out;
  }
  function mergeVal(key, b, l, r, hasBase) {
    if (same(l, r)) return l;
    if (key === 'days') return [...new Set([...(l || []), ...(r || [])])].sort().slice(-400);
    if (key === 'best') return Math.max(l || 0, r || 0);
    if (hasBase) { if (same(l, b)) return r; if (same(r, b)) return l; }
    if (l === undefined) return r; if (r === undefined) return l;
    if (key === 'xp' || key === 'plays') return hasBase ? Math.max(0, r + l - (b || 0)) : Math.max(l, r);
    if (key === 'gxp' && isObj(l) && isObj(r) && l.d !== r.d) return l.d > r.d ? l : r;
    if (isObj(l) && isObj(r)) {
      const o = {}, bb = isObj(b) ? b : {};
      new Set([...Object.keys(r), ...Object.keys(l)]).forEach(k => { const v = mergeVal(k, bb[k], l[k], r[k], hasBase); if (v !== undefined) o[k] = v; });
      return o;
    }
    if (Array.isArray(l) && Array.isArray(r)) return r.length > l.length ? r : l;   // Reihenfolge-Aufgaben: weiter gelöster Stand
    return l;
  }

  /* ---------- eigener Fortschritt (folgt dem Konto auf andere Geräte) ---------- */
  const unsaved = () => { const l = read(APP_KEY, null); return (!!l && !same(l, read(BASE_KEY, null))) || myOut().length > 0; };
  function setLocal(d) {   // Speicher und laufende App gemeinsam aktualisieren
    write(APP_KEY, d);
    const a = window.ETT_APP; if (a && a.setState) a.setState(d);
  }
  async function pull() {
    const r = await sb.from('progress').select('data,updated_at').eq('user_id', uid).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) { at = null; return; }
    // Antwort auf den letzten Upload kam nie an, er war aber erfolgreich: dann ist das der gemeinsame Stand
    const p = read(PEND_KEY, null);
    if (p && Date.parse(p.at) === Date.parse(r.data.updated_at)) write(BASE_KEY, p.data);
    const local = read(APP_KEY, null), m = merge(read(BASE_KEY, null), local, r.data.data);
    if (!same(m, local)) setLocal(m);
    write(BASE_KEY, r.data.data); write(PEND_KEY, null); at = r.data.updated_at;
  }
  async function push() {
    for (let i = 0; i < 4; i++) {
      if (at === undefined) await pull();
      const data = read(APP_KEY, null);
      if (!data || (at && same(data, read(BASE_KEY, null)))) return;
      const now = new Date().toISOString(), row = { data, updated_at: now };
      write(PEND_KEY, { at: now, data });
      // Nur schreiben, wenn seit dem letzten Lesen kein anderes Gerät gespeichert hat; sonst neu lesen und zusammenführen
      const r = at === null ? await sb.from('progress').insert(Object.assign({ user_id: uid }, row)).select('updated_at')
        : await sb.from('progress').update(row).eq('user_id', uid).eq('updated_at', at).select('updated_at');
      if (r.error && r.error.code !== '23505') throw r.error;
      if (!r.error && r.data && r.data.length) { at = r.data[0].updated_at; write(BASE_KEY, data); write(PEND_KEY, null); return; }
      at = undefined;
    }
    throw new Error('Konflikt beim Speichern');
  }
  async function flush() {
    if (ETT.mode !== 'db' || writing) return;
    writing = true;
    try { await push(); await sendOut(); }
    catch (e) { at = undefined; console.warn('[ETT] speichern fehlgeschlagen, wird nachgeholt', e); if (isNetErr(e)) goOffline(); }
    finally { writing = false; }
  }

  /* ---------- Ausgang: Likes und Meldungen, die noch nicht beim Server sind ---------- */
  const myOut = () => read(OUT_KEY, []).filter(x => x.uid === uid);
  function queue(x) { const q = read(OUT_KEY, []); q.push(Object.assign({ uid, id: Date.now() + '-' + Math.random().toString(36).slice(2, 8) }, x)); return write(OUT_KEY, q); }
  const unqueue = id => write(OUT_KEY, read(OUT_KEY, []).filter(x => x.id !== id));
  function queueLike(card, on) {
    if (!uid) return;
    write(OUT_KEY, read(OUT_KEY, []).filter(x => !(x.uid === uid && x.like === card)));   // nur der letzte Stand zählt
    queue({ like: card, on: !!on });
  }
  async function sendOut() {
    for (const x of myOut()) {
      const r = x.unclear ? await sb.from('unclear').insert(x.unclear)
        : x.on ? await sb.from('likes').upsert({ card_id: x.like, user_id: uid }, { onConflict: 'card_id,user_id', ignoreDuplicates: true })
          : await sb.from('likes').delete().eq('card_id', x.like).eq('user_id', uid);
      if (r.error) { if (isNetErr(r.error)) throw r.error; console.warn('[ETT] nachschicken fehlgeschlagen', r.error); continue; }
      unqueue(x.id);
    }
  }

  // einmal pro Tag "ich war da" melden -> nur Tagessumme wird gezählt
  async function ping() {
    const d = new Date().toISOString().slice(0, 10), k = 'etektok-ping-' + uid;
    if (localStorage.getItem(k) === d) return;
    const { error } = await sb.rpc('ping');
    if (!error) localStorage.setItem(k, d);
  }

  async function init() {
    try { await loadScript(base + 'config.js'); } catch (e) { }
    cfg = window.ETT_CONFIG;
    if (cfg && cfg.supabaseUrl && cfg.supabaseKey) {
      try {
        await loadScript(base + 'vendor/supabase.js');
        sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
          auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY },
          global: { fetch: (u, o) => serverFetch(u, Object.assign({}, o, { keepalive: !!(o && typeof o.body === 'string' && o.body.length < 60000) })) }
        });
      } catch (e) { console.warn('[ETT] Supabase nicht ladbar, nur lokal', e); sb = null; }
    }
    if (sb) {
      injectCss();
      uid = localStorage.getItem(UID_KEY); me = read(ME_KEY, {});
      sb.auth.onAuthStateChange(ev => {
        if (ev !== 'SIGNED_OUT' || leaving) return;
        if (!localStorage.getItem(UID_KEY)) { if (ETT.ready) location.reload(); return; }   // in anderem Tab abgemeldet
        if (ETT.mode === 'db') askLogin();
      });
      if (uid && !(await probe())) goOffline();
      else await connect(true);
      setInterval(() => { if (ETT.mode === 'db') flush(); }, 20000);
      setInterval(() => { if (document.visibilityState === 'visible') retry(); }, 60000);
      window.addEventListener('online', retry);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); else { retry(); if (ETT.mode === 'db' && !ETT.isOwner) ping(); } });
      window.addEventListener('pagehide', flush);
    } else { ETT.mode = 'local'; announce(); }
  }
  function announce() {
    ETT.ready = true;
    badge();
    document.dispatchEvent(new CustomEvent('ett:ready', { detail: { mode: ETT.mode, isOwner: ETT.isOwner } }));
  }

  /* ---------- Verbinden, Pause, Wiederkommen ---------- */
  function connect(first) { return connecting || (connecting = doConnect(first).finally(() => { connecting = null; })); }
  async function doConnect(first) {
    let session = null;
    try { session = (await sb.auth.getSession()).data.session; } catch (e) { }
    if (!session) {
      if (uid && localStorage.getItem(AUTH_KEY)) return goOffline();   // Anmeldung noch da, Erneuern ging gerade nicht: später nochmal
      if (!first) return askLogin();
      session = await loginScreen();
    }
    await startSession(session.user);
  }
  function goOffline() {
    if (ETT.mode === 'offline') return;
    ETT.mode = 'offline'; at = undefined;
    ETT.isOwner = !!me && me.role === 'ausbilder';
    document.body.classList.add('ett-db');
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => { }); } catch (e) { }   // Browser bitten, den Stand nicht aufzuräumen
    announce();
  }
  async function retry() {
    if (ETT.mode !== 'offline' || needLogin || connecting) return;
    if (await probe()) await connect(false);
  }
  // Server ist da, aber die Anmeldung ist abgelaufen: nicht mitten im Lernen blockieren, nur Bescheid sagen
  function askLogin() {
    const was = needLogin; needLogin = true; goOffline(); badge();
    if (!was) toast('Bitte neu anmelden');
  }
  async function relogin() {
    const s = await loginScreen(true); if (!s) return;
    await startSession(s.user);
  }

  async function startSession(u) {
    const prev = localStorage.getItem(UID_KEY), changed = prev !== u.id;
    if (changed) {
      if (prev) stash(prev);
      const mine = read(STASH + u.id, null);
      if (mine || prev) setLocal(mine ? mine.data : null);
      write(BASE_KEY, mine && mine.base); write(PEND_KEY, mine && mine.pend); write(ME_KEY, null); me = {};
      localStorage.setItem(UID_KEY, u.id); write(STASH + u.id, null);
      if (social) { location.reload(); await new Promise(() => { }); }   // social.js hängt am alten Konto
    }
    uid = u.id; needLogin = false; at = undefined;
    try {
      const r = await withTimeout(sb.from('profiles').select('username,display_name,role').eq('id', uid).maybeSingle(), 10000);
      if (r.error) throw r.error;
      me = r.data || {}; write(ME_KEY, { username: me.username, role: me.role });
      await withTimeout(pull(), 10000);
    } catch (e) {
      console.warn('[ETT] Laden fehlgeschlagen', e);
      if (isNetErr(e)) { goOffline(); badge(); return; }
    }
    ETT.isOwner = me.role === 'ausbilder';
    ETT.mode = 'db'; ETT._sb = sb; ETT._uid = uid;
    document.body.classList.add('ett-db');
    if (!social) { try { await loadScript(base + 'social.js'); social = true; } catch (e) { console.warn('[ETT] social.js fehlt', e); } }
    if (!ETT.isOwner) ping();
    announce();
    flush();
  }

  // Stand eines Kontos auf dem Gerät aufheben, solange er nicht beim Server ist
  function stash(id) {
    const data = read(APP_KEY, null), b = read(BASE_KEY, null);
    return !data || same(data, b) || write(STASH + id, { data, base: b, pend: read(PEND_KEY, null) });
  }
  async function logout() {
    if (ETT.mode === 'db') await withTimeout(flush(), 8000).catch(() => { });
    const warn = (unsaved() ? 'Dein letzter Stand ist noch nicht auf dem Server. Er bleibt auf diesem Gerät und wird gesichert, wenn du dich hier wieder anmeldest. ' : '')
      + (ETT.mode === 'offline' ? 'Solange der Server nicht erreichbar ist, kommst du nach dem Abmelden nicht mehr rein. ' : '');
    if (warn && !confirm(warn + 'Trotzdem abmelden?')) return;
    if (!stash(uid)) { toast('Abmelden geht gerade nicht, dein Stand wäre weg.'); return; }
    leaving = true;
    try { await withTimeout(sb.auth.signOut(), 5000); } catch (e) { }
    [APP_KEY, UID_KEY, AUTH_KEY, ME_KEY, BASE_KEY, PEND_KEY].forEach(k => localStorage.removeItem(k));
    location.reload();
  }

  /* ---------- Login / Registrierung ---------- */
  const norm = u => String(u || '').trim().toLowerCase();
  const mail = u => norm(u) + '@' + ((cfg && cfg.emailDomain) || 'azubi.etektok.app');
  function loginScreen(canSkip) {
    return new Promise(done => {
      const o = el('div', 'ett-o ett-login'), w = el('form', 'ett-card'); o.appendChild(w);
      let reg = !!invite;
      const draw = (msg) => {
        w.textContent = '';
        const h = el('h2'); h.textContent = reg ? 'Konto anlegen' : 'Anmelden';
        const sub = el('p', 'ett-m'); sub.textContent = reg ? 'Den Einladungscode bekommst du von deinem Ausbilder.' : 'E-TekTok: E-Technik in Häppchen.';
        w.append(h, sub);
        const f = (id, label, type, extra) => { const l = el('label'), sp = el('span'), i = el('input'); sp.textContent = label; i.name = id; i.type = type; i.required = true; Object.assign(i, extra || {}); l.append(sp, i); w.appendChild(l); return i; };
        const un = f('user', 'Benutzername', 'text', { autocomplete: 'username', autocapitalize: 'none', spellcheck: false, pattern: '[A-Za-z0-9._\\-]{3,30}', title: '3 bis 30 Zeichen: Buchstaben, Zahlen, Punkt, Strich' });
        let dn = null, code = null;
        if (reg) { dn = f('name', 'Vorname (sieht dein Ausbilder)', 'text', { autocomplete: 'given-name', maxLength: 40 }); }
        const pw = f('pw', 'Passwort', 'password', { autocomplete: reg ? 'new-password' : 'current-password', minLength: 8 });
        if (reg) { code = f('code', 'Einladungscode', 'text', { autocomplete: 'off', autocapitalize: 'none' }); if (invite) code.value = invite; }
        if (reg) { const n = el('p', 'ett-m ett-small'); n.textContent = 'Gespeichert werden Benutzername, Vorname und dein Lernfortschritt. Den Fortschritt siehst nur du, dein Ausbilder sieht nur, wie viele Azubis die App insgesamt nutzen. Likes, Kommentare und deinen Vornamen sehen auch die anderen Azubis. Server in der EU.'; w.appendChild(n); }
        const err = el('p', 'ett-err'); err.setAttribute('role', 'alert'); err.textContent = msg || ''; w.appendChild(err);
        const go = el('button', 'ett-go'); go.type = 'submit'; go.textContent = reg ? 'Konto anlegen' : 'Los geht’s';
        const sw = el('button', 'ett-link'); sw.type = 'button'; sw.textContent = reg ? 'Ich hab schon ein Konto' : 'Neu hier? Konto anlegen';
        sw.onclick = () => { reg = !reg; draw(); };
        w.append(go, sw);
        if (canSkip) { const no = el('button', 'ett-link', 'Später'); no.type = 'button'; no.onclick = () => { o.remove(); done(null); }; w.appendChild(no); }
        w.onsubmit = async e => {
          e.preventDefault(); go.disabled = true; err.textContent = '';
          try {
            let r;
            if (reg) r = await sb.auth.signUp({ email: mail(un.value), password: pw.value, options: { data: { username: norm(un.value), display_name: dn.value.trim(), invite: code.value.trim() } } });
            else r = await sb.auth.signInWithPassword({ email: mail(un.value), password: pw.value });
            if (r.error) throw r.error;
            if (!r.data.session) throw new Error('Kein Login möglich. Bitte Ausbilder fragen (E-Mail-Bestätigung in Supabase ausschalten).');
            try { sessionStorage.removeItem('etektok-invite'); } catch (e) { }
            o.remove(); done(r.data.session);
          } catch (x) {
            const m = String(x && x.message || x);
            err.textContent = /invalid login/i.test(m) ? 'Benutzername oder Passwort falsch.'
              : /already registered|already exists/i.test(m) ? 'Den Benutzernamen gibt es schon.'
              : /database error|invite|einladung/i.test(m) ? 'Einladungscode stimmt nicht.'
              : /password/i.test(m) ? 'Passwort zu schwach: mindestens 8 Zeichen.'
              : isNetErr(m) ? 'Der Server ist gerade nicht erreichbar. Wenn dein Internet geht, macht er Pause: Sag kurz deinem Ausbilder Bescheid.' : m;
            go.disabled = false;
          }
        };
        un.focus();
      };
      draw(); document.body.appendChild(o);
    });
  }

  const css = `
  .ett-b{position:fixed;left:10px;top:10px;z-index:90;font:600 12px/1 system-ui,sans-serif;height:34px;min-width:34px;padding:0 10px;border-radius:999px;border:1px solid #ffffff2a;background:#000a;color:#fff;backdrop-filter:blur(6px);cursor:pointer}
  .ett-b.ett-in{position:static;color:inherit;flex:none;background:rgb(128 128 128/.22);border:0;backdrop-filter:none}
  .ett-b:focus-visible{outline:2px solid #5ef;outline-offset:2px}
  .ett-o{position:fixed;inset:0;z-index:100;background:#0b0d12;color:#e8eaf0;overflow:auto;font:14px/1.45 system-ui,sans-serif}
  .ett-o *{box-sizing:border-box}.ett-w{max-width:1100px;margin:0 auto;padding:0 calc(16px + env(safe-area-inset-right)) calc(60px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left))}
  .ett-h{display:flex;align-items:center;gap:12px;justify-content:space-between;margin-bottom:16px;position:sticky;top:0;z-index:3;background:#0b0d12;padding:calc(14px + env(safe-area-inset-top)) 0 12px}
  .ett-h h2{margin:0;font-size:20px}.ett-x{background:#ffffff14;color:inherit;border:0;border-radius:8px;padding:8px 12px;font:inherit;cursor:pointer}
  .ett-k{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:0 0 18px}
  .ett-k div{background:#151925;border-radius:12px;padding:12px}.ett-k b{display:block;font-size:22px}.ett-k span{color:#9aa3b5;font-size:12px}
  .ett-o h3{font-size:15px;margin:22px 0 8px}.ett-o table{width:100%;border-collapse:collapse;background:#151925;border-radius:12px;overflow:hidden}
  .ett-o th,.ett-o td{text-align:left;padding:8px 10px;border-bottom:1px solid #ffffff10;vertical-align:top}.ett-o th{color:#9aa3b5;font-weight:600;font-size:12px}
  .ett-o tr.ett-r{cursor:pointer}.ett-o tr.ett-r:hover{background:#ffffff08}.ett-n{text-align:right;font-variant-numeric:tabular-nums}
  .ett-bar{height:6px;border-radius:3px;background:#ffffff14;min-width:60px}.ett-bar i{display:block;height:100%;border-radius:3px;background:#e5484d}
  .ett-ok{color:#46a758}.ett-bad{color:#e5484d}.ett-m{color:#9aa3b5}.ett-d{background:#10131b}.ett-d td{padding:12px 16px}
  .ett-s{overflow-x:auto;border-radius:12px}.ett-s>table{min-width:640px}
  .ett-tag{display:inline-block;background:#ffffff12;border-radius:6px;padding:1px 6px;margin:2px 4px 2px 0;font-size:12px}
  .ett-note{color:#9aa3b5;font-size:12px;margin-top:20px}
  .ett-login{display:grid;place-items:center;padding:calc(16px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom))}
  .ett-card{width:100%;max-width:380px;background:#151925;border-radius:18px;padding:22px}
  .ett-card h2{margin:0 0 4px;font-size:24px}.ett-card label{display:block;margin:12px 0 0}.ett-card label span{display:block;font-size:12px;color:#9aa3b5;margin-bottom:4px}
  .ett-card input{width:100%;font:inherit;font-size:16px;padding:11px 12px;border-radius:10px;border:1px solid #ffffff22;background:#0b0d12;color:inherit}
  .ett-card input:focus{outline:2px solid #ffd23f;outline-offset:1px}
  .ett-go{width:100%;margin-top:16px;padding:13px;border:0;border-radius:12px;background:#ffd23f;color:#111;font:800 16px system-ui,sans-serif;cursor:pointer}.ett-go:disabled{opacity:.6}
  .ett-link{display:block;margin:12px auto 0;background:none;border:0;color:#9aa3b5;font:inherit;text-decoration:underline;cursor:pointer}
  .ett-err{color:#ff6b6b;min-height:1.2em;margin:10px 0 0}.ett-small{font-size:12px}
  .ett-sm{background:#ffffff14;color:inherit;border:0;border-radius:8px;padding:6px 10px;font:inherit;font-size:12px;cursor:pointer;margin-top:8px}`;
  let cssDone = false;
  function injectCss() { if (cssDone) return; cssDone = true; const st = document.createElement('style'); st.textContent = css + `
  body:not(.ett-db) .unk{display:none!important}
  .ett-card textarea{width:100%;font:inherit;font-size:16px;padding:11px 12px;border-radius:10px;border:1px solid #ffffff22;background:#0b0d12;color:inherit;min-height:90px;resize:vertical}
  .ett-chk{display:flex!important;gap:8px;align-items:center;margin-top:12px}.ett-chk input{width:auto}
  .ett-days{display:flex;align-items:flex-end;gap:4px;height:90px;background:#151925;border-radius:12px;padding:12px}
  .ett-days div{flex:1;background:#ffd23f;border-radius:3px 3px 0 0;min-height:2px;position:relative}
  .ett-days span{position:absolute;bottom:-18px;left:50%;transform:translateX(-50%);font-size:10px;color:#9aa3b5}
  .ett-li{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:10px 12px;background:#151925;border-radius:10px;margin-bottom:6px}`;
    document.head.appendChild(st); }
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const td = (txt, c) => { const e = el('td', c); if (txt instanceof Node) e.appendChild(txt); else e.textContent = txt; return e; };
  const ago = ts => { if (!ts) return '–'; const d = Math.floor((Date.now() - new Date(ts)) / 86400000); return d <= 0 ? 'heute' : d === 1 ? 'gestern' : 'vor ' + d + ' Tagen'; };

  function badge() {
    document.querySelectorAll('.ett-b').forEach(x => x.remove());
    if (ETT.mode !== 'db' && ETT.mode !== 'offline') return;
    const b = el('button', 'ett-b');
    if (needLogin) { b.textContent = 'Login'; b.title = 'Neu anmelden, damit dein Fortschritt gesichert wird'; b.onclick = relogin; }
    else if (ETT.mode === 'offline') {
      b.textContent = 'Offline'; b.title = 'Server nicht erreichbar'; b.setAttribute('aria-label', 'Offline: Server nicht erreichbar');
      b.onclick = () => alertBox('Der Server ist gerade nicht erreichbar. Du kannst ganz normal weiterlernen: Dein Fortschritt bleibt auf diesem Gerät und wird automatisch gesichert, sobald der Server wieder da ist. Bitte bis dahin nicht die Browserdaten löschen. Kommentare und Teilen gehen gerade nicht.'
        + (ETT.isOwner ? ' Für dich als Ausbilder: Wenn dein Internet geht, ist die Datenbank vermutlich pausiert. In Supabase das Projekt öffnen und auf „Resume project“ klicken.' : ''), true);
    }
    else if (ETT.isOwner) { b.textContent = '📊'; b.title = 'Ausbilder-Bereich'; b.setAttribute('aria-label', 'Ausbilder-Bereich'); b.onclick = openDashboard; }
    else {
      b.textContent = 'ⓘ'; b.title = 'Konto und Datenschutz'; b.setAttribute('aria-label', 'Konto und Datenschutz');
      b.onclick = () => alertBox('Angemeldet als ' + ((me && me.username) || '?') + '. Dein Lernfortschritt wird nur für dich gespeichert, damit er auf jedem Gerät da ist. Dein Ausbilder sieht davon nichts, nur wie viele Azubis die App insgesamt nutzen. Was du mit „Versteh ich nicht“ meldest, sieht er (auf Wunsch anonym). Likes, Kommentare und deinen Vornamen sehen auch die anderen Azubis.', true);
    }
    const top = document.getElementById('top');
    if (top) { b.classList.add('ett-in'); top.insertBefore(b, top.querySelector('.tabs')); } else document.body.appendChild(b);
  }
  function toast(t) { const x = document.getElementById('toast'); if (!x) return; x.textContent = t; x.classList.add('on'); setTimeout(() => x.classList.remove('on'), 2600); }
  function alertBox(text, withLogout) {
    const o = el('div', 'ett-o'); o.style.background = '#000c'; o.style.display = 'grid'; o.style.placeItems = 'center'; o.style.padding = 'env(safe-area-inset-top) 0 env(safe-area-inset-bottom)';
    const w = el('div'); w.style.cssText = 'max-width:380px;background:#151925;border-radius:16px;padding:20px;margin:16px';
    const p = el('p', null, text); p.style.marginTop = '0';
    const x = el('button', 'ett-x', 'Alles klar'); x.onclick = () => o.remove();
    w.append(p, x);
    if (withLogout) { const l = el('button', 'ett-x', 'Abmelden'); l.style.marginLeft = '8px'; l.onclick = logout; w.appendChild(l); }
    o.appendChild(w); document.body.appendChild(o); x.focus();
  }

  /* ---------- "Versteh ich nicht" (freiwillig) ---------- */
  function unclear(topic, card) {
    if (ETT.mode !== 'db' && ETT.mode !== 'offline') return;
    const o = el('div', 'ett-o ett-login'), w = el('form', 'ett-card'); o.appendChild(w);
    const close = () => o.remove();
    w.append(el('h2', null, 'Versteh ich nicht 🤔'), el('p', 'ett-m', titleOf(topic)));
    const l = el('label'), t = el('textarea'); l.append(el('span', null, 'Was genau ist unklar? (optional)'), t); t.maxLength = 500;
    t.placeholder = 'z. B. Warum ist der Gesamtwiderstand parallel kleiner?';
    const cl = el('label', 'ett-chk'), cb = el('input'); cb.type = 'checkbox'; cl.append(cb, el('span', null, 'Anonym senden'));
    const err = el('p', 'ett-err'); err.setAttribute('role', 'alert');
    const go = el('button', 'ett-go', 'An Ausbilder schicken'); go.type = 'submit';
    const no = el('button', 'ett-link', 'Abbrechen'); no.type = 'button'; no.onclick = close;
    w.append(l, cl, err, go, no);
    w.onsubmit = async e => {
      e.preventDefault(); go.disabled = true;
      const row = { topic: String(topic || '').slice(0, 60), card_id: card ? String(card).slice(0, 60) : null, note: t.value.trim() || null, user_id: cb.checked ? null : uid };
      let later = ETT.mode !== 'db', error = null;
      if (!later) { error = (await sb.from('unclear').insert(row)).error; later = !!error && isNetErr(error); }
      if (later) error = queue({ unclear: row }) ? null : true;
      if (error) { err.textContent = 'Hat nicht geklappt. Probier es gleich nochmal.'; go.disabled = false; return; }
      close();
      toast(later ? 'Gemerkt, geht später raus!' : 'Danke! Dein Ausbilder kümmert sich drum.');
    };
    o.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    document.body.appendChild(o); t.focus();
  }

  /* ---------- Ausbilder-Bereich ---------- */
  async function openDashboard() {
    const o = el('div', 'ett-o'), w = el('div', 'ett-w'); o.appendChild(w); document.body.appendChild(o);
    const h = el('div', 'ett-h'), x = el('button', 'ett-x', 'Schließen'), lo = el('button', 'ett-x', 'Abmelden');
    x.onclick = () => o.remove(); lo.onclick = logout;
    const bx = el('div'); bx.style.cssText = 'display:flex;gap:8px'; bx.append(lo, x);
    h.append(el('h2', null, 'Ausbilder-Bereich'), bx); w.appendChild(h);
    const body = el('div', null, 'Lade …'); w.appendChild(body); x.focus();
    o.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented) o.remove(); });
    let use = [], unc = [], prof = [];
    try {
      const [a, b, c] = await Promise.all([
        withTimeout(sb.rpc('usage_stats'), 10000),
        withTimeout(sb.from('unclear').select('id,topic,card_id,note,user_id,done,created_at').order('done', { ascending: true }).order('created_at', { ascending: false }).limit(100), 10000),
        withTimeout(sb.from('profiles').select('id,username,display_name,role,created_at'), 10000)]);
      if (a.error || b.error || c.error) throw (a.error || b.error || c.error);
      use = a.data || []; unc = b.data || []; prof = c.data || [];
    } catch (e) { body.textContent = 'Konnte die Daten nicht laden. Später nochmal probieren.'; return; }
    body.textContent = '';
    const names = Object.fromEntries(prof.map(p => [p.id, p.display_name ? p.display_name + ' (' + p.username + ')' : p.username]));
    const azubis = prof.filter(p => p.role !== 'ausbilder');
    const byDay = Object.fromEntries(use.map(r => [r.day, +r.users]));
    const days = [...Array(14)].map((_, i) => new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10));
    const today = byDay[days[13]] || 0, week = Math.max(0, ...days.slice(7).map(d => byDay[d] || 0));
    const k = el('div', 'ett-k');
    [[azubis.length, 'Azubis registriert'], [today, 'heute aktiv'], [week, 'max. an einem Tag (7 Tage)'], [unc.filter(u => !u.done).length, 'offene „Versteh ich nicht“']]
      .forEach(([v, l]) => { const d = el('div'); d.append(el('b', null, String(v)), el('span', null, l)); k.appendChild(d); });
    body.appendChild(k);

    body.appendChild(el('h3', null, 'Azubis einladen'));
    const inv = el('div', 'ett-li'), it = el('div'), ia = el('div');
    ia.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end';
    inv.append(it, ia); body.appendChild(inv);
    const drawInvite = async () => {
      it.textContent = ''; ia.textContent = '';
      const { data: code, error } = await sb.rpc('get_invite_code');
      if (error) { it.append(el('b', null, 'Einladungslink noch nicht aktiv'), el('div', 'ett-m', 'Einmal supabase/update-einladung.sql im Supabase SQL Editor ausführen.')); return; }
      const link = inviteLink(code);
      const lt = el('div', null, link); lt.style.cssText = 'overflow-wrap:anywhere;font-size:13px';
      it.append(el('b', null, 'Einladungslink (Code ist schon drin)'), lt, el('small', 'ett-m', 'Wer den Link hat, kann ein Konto anlegen. Wenn alle drin sind: Code ändern.'));
      const cp = el('button', 'ett-sm', 'Link kopieren');
      cp.onclick = async () => { try { await navigator.clipboard.writeText(link); cp.textContent = 'Kopiert ✓'; } catch (e) { prompt('Link kopieren:', link); } setTimeout(() => cp.textContent = 'Link kopieren', 2000); };
      ia.appendChild(cp);
      if (navigator.share) { const sh = el('button', 'ett-sm', 'Teilen'); sh.onclick = () => navigator.share({ title: 'E-TekTok', text: 'Hier ist dein Zugang zu E-TekTok, E-Technik in Häppchen:', url: link }).catch(() => { }); ia.appendChild(sh); }
      const ch = el('button', 'ett-sm', 'Code ändern');
      ch.onclick = async () => {
        const n = prompt('Neuer Einladungscode (mind. 6 Zeichen). Der alte Link funktioniert danach nicht mehr:', '');
        if (!n) return;
        const { error } = await sb.rpc('set_invite_code', { p_code: n.trim() });
        if (error) alert('Ging nicht: ' + error.message); else drawInvite();
      };
      ia.appendChild(ch);
    };
    drawInvite();

    body.appendChild(el('h3', null, 'Nutzung: aktive Azubis pro Tag (letzte 14 Tage)'));
    const ch = el('div', 'ett-days'), mx = Math.max(1, ...days.map(d => byDay[d] || 0));
    days.forEach(d => { const b = el('div'); b.style.height = ((byDay[d] || 0) / mx * 100) + '%'; b.title = d.slice(8) + '.' + d.slice(5, 7) + '.: ' + (byDay[d] || 0); b.appendChild(el('span', null, d.slice(8))); ch.appendChild(b); });
    body.appendChild(ch);
    body.appendChild(el('p', 'ett-note', 'Gezählt wird nur, wie viele Azubis an einem Tag die App geöffnet haben. Wer, wie lange und was gelernt wurde, wird nicht gespeichert.'));

    body.appendChild(el('h3', null, '„Versteh ich nicht“-Meldungen'));
    if (!unc.length) body.appendChild(el('p', 'ett-m', 'Noch keine Meldungen.'));
    unc.forEach(u => {
      const r = el('div', 'ett-li'), t = el('div');
      t.append(el('b', null, titleOf(u.topic)), el('div', null, u.note || '(ohne Text)'), el('small', 'ett-m', (u.user_id ? names[u.user_id] || 'gelöschtes Konto' : 'anonym') + ' · ' + ago(u.created_at)));
      if (u.done) r.style.opacity = '.5';
      const a = el('div'); a.style.cssText = 'display:flex;gap:6px;flex:none';
      const d = el('button', 'ett-sm', u.done ? 'Wieder offen' : 'Erledigt');
      d.onclick = async () => { const { error } = await sb.from('unclear').update({ done: !u.done }).eq('id', u.id); if (!error) { u.done = !u.done; d.textContent = u.done ? 'Wieder offen' : 'Erledigt'; r.style.opacity = u.done ? '.5' : '1'; } };
      const del = el('button', 'ett-sm', 'Löschen'); del.onclick = async () => { const { error } = await sb.from('unclear').delete().eq('id', u.id); if (!error) r.remove(); };
      a.append(d, del); r.append(t, a); body.appendChild(r);
    });

    body.appendChild(el('h3', null, 'Azubis'));
    if (!azubis.length) body.appendChild(el('p', 'ett-m', 'Noch niemand registriert.'));
    azubis.sort((a, b) => (names[a.id] || '').localeCompare(names[b.id] || '', 'de')).forEach(p => {
      const r = el('div', 'ett-li'), t = el('div'); t.append(el('b', null, names[p.id]), el('small', 'ett-m', p.created_at ? ' · seit ' + new Date(p.created_at).toLocaleDateString('de-DE') : ''));
      const out = el('span', 'ett-m'); const rb = el('button', 'ett-sm', 'Passwort zurücksetzen');
      rb.onclick = async () => {
        const pw = Math.random().toString(36).slice(2, 6) + '-' + Math.random().toString(36).slice(2, 6);
        rb.disabled = true; const { error } = await sb.rpc('reset_azubi_password', { p_username: p.username, p_password: pw }); rb.disabled = false;
        out.textContent = error ? 'Ging nicht: ' + error.message : 'Neues Passwort: ' + pw;
      };
      t.appendChild(out); r.append(t, rb); body.appendChild(r);
    });
    if (ETT.social && ETT.social.dashSection) ETT.social.dashSection(body);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
