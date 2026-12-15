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
 */
(function () {
  'use strict';
  const ETT = window.ETT = { mode: 'off', ready: false, isOwner: false, event() { }, flush, openDashboard, logout, unclear };
  let sb = null, uid = null, me = null, cfg = null;
  let dirty = false, writing = false, lastSaved = '';
  const APP_KEY = 'etektok1', UID_KEY = 'etektok-uid';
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

  /* ---------- eigener Fortschritt (folgt dem Konto auf andere Geräte) ---------- */
  async function flush() {
    if (ETT.mode !== 'db' || writing) return;
    const a = localStorage.getItem(APP_KEY) || '';
    if (!a || a === lastSaved || a.length > 60000) return;
    writing = true;
    try {
      const { error } = await sb.from('progress').upsert({ user_id: uid, data: JSON.parse(a), updated_at: new Date().toISOString() });
      if (error) throw error; lastSaved = a;
    } catch (e) { console.warn('[ETT] speichern fehlgeschlagen', e); }
    finally { writing = false; }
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
          auth: { persistSession: true, autoRefreshToken: true, storageKey: 'etektok-auth' },
          global: { fetch: (u, o) => fetch(u, Object.assign({}, o, { keepalive: !!(o && typeof o.body === 'string' && o.body.length < 60000) })) }
        });
      } catch (e) { console.warn('[ETT] Supabase nicht ladbar, nur lokal', e); sb = null; }
    }
    if (sb) {
      injectCss();
      let session = null;
      try { session = (await sb.auth.getSession()).data.session; } catch (e) { }
      if (!session) session = await loginScreen();
      await startSession(session.user);
      ETT._sb = sb; ETT._uid = uid;
      document.body.classList.add('ett-db');
      try { await loadScript(base + 'social.js'); } catch (e) { console.warn('[ETT] social.js fehlt', e); }
      if (!ETT.isOwner) ping();
      setInterval(flush, 20000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); else if (!ETT.isOwner) ping(); });
      window.addEventListener('pagehide', flush);
    } else ETT.mode = 'local';
    ETT.ready = true;
    badge();
    document.dispatchEvent(new CustomEvent('ett:ready', { detail: { mode: ETT.mode, isOwner: ETT.isOwner } }));
  }

  async function startSession(u) {
    uid = u.id;
    try { const r = await withTimeout(sb.from('profiles').select('username,display_name,role').eq('id', uid).maybeSingle(), 10000); me = r.data || {}; } catch (e) { me = {}; }
    ETT.isOwner = me.role === 'ausbilder';
    let row = null;
    try { const r = await withTimeout(sb.from('progress').select('data').eq('user_id', uid).maybeSingle(), 10000); if (r.error) throw r.error; row = r.data; }
    catch (e) { console.warn('[ETT] Laden fehlgeschlagen', e); }
    const prev = localStorage.getItem(UID_KEY);
    if (prev !== uid) {
      const local = localStorage.getItem(APP_KEY);
      localStorage.setItem(UID_KEY, uid);
      if (row && row.data) { localStorage.setItem(APP_KEY, JSON.stringify(row.data)); location.reload(); await new Promise(() => { }); }
      else if (prev && local) { localStorage.removeItem(APP_KEY); location.reload(); await new Promise(() => { }); }
      // sonst: erster Login auf diesem Gerät, bisheriger lokaler Fortschritt wird übernommen
    } else if (row && row.data) lastSaved = JSON.stringify(row.data);
    ETT.mode = 'db';
  }

  async function logout() {
    await flush();
    try { await sb.auth.signOut(); } catch (e) { }
    [APP_KEY, UID_KEY].forEach(k => localStorage.removeItem(k));
    location.reload();
  }

  /* ---------- Login / Registrierung ---------- */
  const norm = u => String(u || '').trim().toLowerCase();
  const mail = u => norm(u) + '@' + ((cfg && cfg.emailDomain) || 'azubi.etektok.app');
  function loginScreen() {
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
              : /fetch|network/i.test(m) ? 'Keine Verbindung zum Server. Internet da?' : m;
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
  .ett-b.ett-in{position:static;flex:none;background:rgb(128 128 128/.22);border:0;backdrop-filter:none}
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
    if (ETT.mode !== 'db') return;
    const b = el('button', 'ett-b');
    if (ETT.isOwner) { b.textContent = '📊'; b.title = 'Ausbilder-Bereich'; b.setAttribute('aria-label', 'Ausbilder-Bereich'); b.onclick = openDashboard; }
    else {
      b.textContent = 'ⓘ'; b.title = 'Konto und Datenschutz'; b.setAttribute('aria-label', 'Konto und Datenschutz');
      b.onclick = () => alertBox('Angemeldet als ' + ((me && me.username) || '?') + '. Dein Lernfortschritt wird nur für dich gespeichert, damit er auf jedem Gerät da ist. Dein Ausbilder sieht davon nichts, nur wie viele Azubis die App insgesamt nutzen. Was du mit „Versteh ich nicht“ meldest, sieht er (auf Wunsch anonym). Likes, Kommentare und deinen Vornamen sehen auch die anderen Azubis.', true);
    }
    const top = document.getElementById('top');
    if (top) { b.classList.add('ett-in'); top.insertBefore(b, top.querySelector('.tabs')); } else document.body.appendChild(b);
  }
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
    if (ETT.mode !== 'db') return;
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
      const { error } = await sb.from('unclear').insert({ topic: String(topic || '').slice(0, 60), card_id: card ? String(card).slice(0, 60) : null, note: t.value.trim() || null, user_id: cb.checked ? null : uid });
      if (error) { err.textContent = 'Hat nicht geklappt. Internet da?'; go.disabled = false; return; }
      close();
      const x = document.getElementById('toast'); if (x) { x.textContent = 'Danke! Dein Ausbilder kümmert sich drum.'; x.classList.add('on'); setTimeout(() => x.classList.remove('on'), 1800); }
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
