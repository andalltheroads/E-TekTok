/* E-TekTok Social: Likes, Kommentare, Teilen unter Azubis (Supabase).
 * Wird von tracking.js nach dem Login geladen und registriert window.ETT.social.
 * Die App (index.html) ruft auf:
 *   ETT.social.like(cardId, on)        Like setzen/entfernen ("Gecheckt")
 *   ETT.social.comments(cardId, title) Kommentar-Fenster öffnen
 *   ETT.social.share(cardId, title)    Teilen-Fenster öffnen
 *   ETT.social.label(cardId, kind)     Text für Zähler ('like' | 'cmt')
 * Zähler-Elemente in der App: <span data-lc="cardId"> und <span data-cc="cardId">.
 * Geteilte Videos erscheinen als Banner; "Ansehen" ruft ETT_APP.goCard(cardId).
 */
(function () {
  'use strict';
  const ETT = window.ETT, sb = ETT._sb, uid = ETT._uid, isTrainer = ETT.isOwner;
  const counts = {};           // cardId -> {likes, comments}
  let names = {};              // userId -> {name, role}
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const title = id => { const b = (window.ETT_APP || {}).byId; return (b && b[id] && b[id].h) || id; };
  const nameOf = id => (names[id] && names[id].name) || 'Ehemalige:r Azubi';
  const when = ts => { const d = (Date.now() - new Date(ts)) / 60000; return d < 1 ? 'gerade' : d < 60 ? Math.floor(d) + ' min' : d < 1440 ? Math.floor(d / 60) + ' h' : Math.floor(d / 1440) + ' T'; };
  const short = n => n >= 1000 ? (n / 1000).toFixed(1).replace('.', ',') + 'k' : String(n);
  const toast = t => { const x = document.getElementById('toast'); if (!x) return; x.textContent = t; x.classList.add('on'); setTimeout(() => x.classList.remove('on'), 1500); };
  const errText = e => { const m = String(e && e.message || e); return /kurz warten/.test(m) ? m : /fetch|network/i.test(m) ? 'Keine Verbindung.' : 'Hat nicht geklappt.'; };

  const css = `
  .ss-scrim{position:fixed;inset:0;z-index:110;background:#0008}
  .ss{position:fixed;left:0;right:0;bottom:0;z-index:111;max-width:560px;margin:0 auto;max-height:calc(78vh - env(safe-area-inset-top));display:flex;flex-direction:column;background:#151925;color:#e8eaf0;border-radius:18px 18px 0 0;font:15px/1.4 system-ui,sans-serif;box-shadow:0 -10px 40px #0006}
  .ss *{box-sizing:border-box}.ss-h{display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:1px solid #ffffff12}
  .ss-h b{flex:1;font-size:15px}.ss-h small{color:#9aa3b5;display:block;font-weight:400;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ss-x{background:#ffffff14;color:inherit;border:0;border-radius:50%;width:34px;height:34px;font-size:18px;cursor:pointer}
  .ss-l{overflow:auto;flex:1;padding:6px 16px;min-height:120px}.ss-e{color:#9aa3b5;text-align:center;padding:30px 0}
  .ss-c{padding:10px 0;border-bottom:1px solid #ffffff0d}.ss-c .n{font-weight:700;font-size:13px}.ss-c .n i{font-style:normal;font-weight:400;color:#9aa3b5;margin-left:6px}
  .ss-c .t{margin:2px 0 4px;white-space:pre-wrap;overflow-wrap:anywhere}.ss-c .a{display:flex;gap:12px}
  .ss-c .a button{background:none;border:0;color:#9aa3b5;font:inherit;font-size:12px;padding:0;cursor:pointer}
  .ss-tr{display:inline-block;background:#ffd23f;color:#111;border-radius:6px;padding:0 5px;font-size:11px;margin-left:6px}
  .ss-rep{color:#ff6b6b!important}
  .ss-f{display:flex;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom));border-top:1px solid #ffffff12}
  .ss-f input{flex:1;min-width:0;font:inherit;font-size:16px;padding:10px 12px;border-radius:12px;border:1px solid #ffffff22;background:#0b0d12;color:inherit}
  .ss-go{border:0;border-radius:12px;padding:0 16px;background:#ffd23f;color:#111;font:800 15px system-ui,sans-serif;cursor:pointer}.ss-go:disabled{opacity:.5}
  .ss-p{display:flex;align-items:center;gap:10px;width:100%;padding:10px 4px;background:none;border:0;border-bottom:1px solid #ffffff0d;color:inherit;font:inherit;text-align:left;cursor:pointer}
  .ss-p .av{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:#ffd23f;color:#111;font-weight:800;flex:none}
  .ss-p[aria-pressed=true] .av{background:#46a758;color:#fff}
  .ss-note{color:#9aa3b5;font-size:12px;padding:0 16px 6px}
  .ss-in{position:fixed;left:50%;transform:translateX(-50%);top:calc(62px + env(safe-area-inset-top));z-index:105;width:min(92vw,420px);background:#151925;color:#e8eaf0;border-radius:14px;padding:12px 14px;font:14px/1.35 system-ui,sans-serif;box-shadow:0 8px 30px #0007;display:flex;gap:10px;align-items:center}
  .ss-in div{flex:1}.ss-in small{color:#9aa3b5;display:block}.ss-in button{border:0;border-radius:10px;padding:8px 12px;font:700 13px system-ui,sans-serif;cursor:pointer}
  .ss-in .ss-go{padding:8px 12px}.ss-in .ss-x{width:30px;height:30px;font-size:15px}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  /* ---------- Daten ---------- */
  async function loadNames() {
    const { data } = await sb.from('profiles').select('id,username,display_name,role');
    names = Object.fromEntries((data || []).map(p => [p.id, { name: p.display_name || p.username, user: p.username, role: p.role }]));
  }
  async function loadCounts() {
    const { data, error } = await sb.rpc('card_counts');
    if (error) return;
    for (const k of Object.keys(counts)) delete counts[k];
    (data || []).forEach(r => counts[r.card_id] = { likes: +r.likes, comments: +r.comments, trend: +r.trend || 0 });
    paint();
    document.dispatchEvent(new CustomEvent('ett:counts'));
  }
  function label(id, kind) {
    const c = counts[id] || {};
    if (kind === 'like') return c.likes ? short(c.likes) : 'Gecheckt';
    return c.comments ? short(c.comments) : 'Kommentar';
  }
  const set = (n, t) => { if (n.textContent !== t) n.textContent = t; };   // nur bei Änderung schreiben (kein Observer-Loop)
  function paint(only) {
    document.querySelectorAll('[data-lc]').forEach(s => { if (!only || s.dataset.lc === only) set(s, label(s.dataset.lc, 'like')); });
    document.querySelectorAll('[data-cc]').forEach(s => { if (!only || s.dataset.cc === only) set(s, label(s.dataset.cc, 'cmt')); });
  }
  // App rendert Karten neu -> Zähler wieder eintragen (gebündelt pro Frame)
  let raf = 0;
  const feedEl = document.getElementById('feed') || document.body;
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }).observe(feedEl, { childList: true, subtree: true });

  async function like(id, on) {
    const c = counts[id] || (counts[id] = { likes: 0, comments: 0 });
    c.likes = Math.max(0, c.likes + (on ? 1 : -1)); paint(id);
    const r = on ? await sb.from('likes').upsert({ card_id: id, user_id: uid }, { onConflict: 'card_id,user_id', ignoreDuplicates: true })
      : await sb.from('likes').delete().eq('card_id', id).eq('user_id', uid);
    if (r.error) { c.likes = Math.max(0, c.likes + (on ? -1 : 1)); paint(id); toast(errText(r.error)); }
  }

  /* ---------- Bottom-Sheet ---------- */
  function sheet(head, sub) {
    const scrim = el('div', 'ss-scrim'), s = el('div', 'ss'); s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true');
    const h = el('div', 'ss-h'), b = el('b', null, head), sm = el('small', null, sub || ''); b.appendChild(sm);
    const x = el('button', 'ss-x', '×'); x.setAttribute('aria-label', 'Schließen');
    const prev = document.activeElement;
    const close = () => { scrim.remove(); s.remove(); document.removeEventListener('keydown', esc, true); if (prev && prev.focus) prev.focus(); };
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    x.onclick = close; scrim.onclick = close; document.addEventListener('keydown', esc, true);
    h.append(b, x); const list = el('div', 'ss-l'); s.append(h, list);
    document.body.append(scrim, s); x.focus();
    return { s, list, close };
  }

  /* ---------- Kommentare ---------- */
  async function comments(id, ttl) {
    const { s, list, close } = sheet('Kommentare', ttl || title(id));
    list.appendChild(el('p', 'ss-e', 'Lade …'));
    const f = el('form', 'ss-f'), inp = el('input'), go = el('button', 'ss-go', 'Senden');
    inp.placeholder = 'Frage oder Kommentar …'; inp.maxLength = 300; inp.setAttribute('aria-label', 'Kommentar schreiben'); inp.enterKeyHint = 'send';
    f.append(inp, go); s.appendChild(f);
    s.insertBefore(el('p', 'ss-note', 'Sehen alle Azubis und dein Ausbilder. Bleib fair.'), f);
    const draw = async () => {
      const { data, error } = await sb.from('comments').select('id,user_id,body,reported,created_at').eq('card_id', id).order('created_at', { ascending: true }).limit(200);
      list.textContent = '';
      if (error) { list.appendChild(el('p', 'ss-e', 'Konnte Kommentare nicht laden.')); return; }
      const c = counts[id] || (counts[id] = { likes: 0, comments: 0 }); c.comments = data.length; paint(id);
      if (!data.length) { list.appendChild(el('p', 'ss-e', 'Noch keine Kommentare. Fang an!')); return; }
      if (data.some(r => !names[r.user_id])) await loadNames();
      data.forEach(r => {
        const row = el('div', 'ss-c'), n = el('div', 'n', r.user_id === uid ? 'Du' : nameOf(r.user_id));
        if (names[r.user_id] && names[r.user_id].role === 'ausbilder') n.appendChild(el('span', 'ss-tr', 'Ausbilder'));
        n.appendChild(el('i', null, when(r.created_at)));
        const a = el('div', 'a');
        if (r.user_id === uid || isTrainer) { const d = el('button', null, 'Löschen'); d.onclick = async () => { if (!confirm('Kommentar löschen?')) return; const x = await sb.from('comments').delete().eq('id', r.id); if (x.error) toast(errText(x.error)); draw(); }; a.appendChild(d); }
        if (r.user_id !== uid && !isTrainer) {
          const m = el('button', r.reported ? 'ss-rep' : null, r.reported ? 'Gemeldet' : 'Melden');
          m.onclick = async () => { if (r.reported) return; const x = await sb.rpc('report_comment', { p_id: r.id }); if (x.error) toast(errText(x.error)); else { m.textContent = 'Gemeldet'; m.className = 'ss-rep'; r.reported = true; toast('Danke, dein Ausbilder schaut drüber'); } };
          a.appendChild(m);
        }
        if (isTrainer && r.reported) a.appendChild(el('span', 'ss-rep', 'gemeldet'));
        row.append(n, el('p', 't', r.body), a); list.appendChild(row);
      });
      list.scrollTop = list.scrollHeight;
    };
    f.onsubmit = async e => {
      e.preventDefault(); const body = inp.value.trim(); if (!body) return;
      go.disabled = true;
      const r = await sb.from('comments').insert({ card_id: id, body, user_id: uid });
      go.disabled = false;
      if (r.error) { toast(errText(r.error)); return; }
      inp.value = ''; draw();
    };
    draw();
    return close;
  }

  /* ---------- Teilen ---------- */
  async function share(id, ttl) {
    const { s, list, close } = sheet('Teilen mit …', ttl || title(id));
    list.appendChild(el('p', 'ss-e', 'Lade …'));
    await loadNames();
    const people = Object.entries(names).filter(([k, v]) => k !== uid).sort((a, b) => a[1].name.localeCompare(b[1].name, 'de'));
    const picked = new Set();
    const f = el('form', 'ss-f'), note = el('input'), go = el('button', 'ss-go', 'Schicken');
    note.placeholder = 'Nachricht (optional)'; note.maxLength = 100; note.setAttribute('aria-label', 'Nachricht'); go.disabled = true;
    f.append(note, go); s.appendChild(f);
    list.textContent = '';
    if (!people.length) { list.appendChild(el('p', 'ss-e', 'Noch niemand sonst angemeldet.')); }
    people.forEach(([pid, p]) => {
      const b = el('button', 'ss-p'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      const av = el('span', 'av', (p.name || '?').slice(0, 1).toUpperCase()), t = el('span', null, p.name);
      if (p.role === 'ausbilder') t.appendChild(el('span', 'ss-tr', 'Ausbilder'));
      b.append(av, t);
      b.onclick = () => { picked.has(pid) ? picked.delete(pid) : picked.add(pid); b.setAttribute('aria-pressed', picked.has(pid)); av.textContent = picked.has(pid) ? '✓' : (p.name || '?').slice(0, 1).toUpperCase(); go.disabled = !picked.size; go.textContent = picked.size > 1 ? 'An ' + picked.size + ' schicken' : 'Schicken'; };
      list.appendChild(b);
    });
    f.onsubmit = async e => {
      e.preventDefault(); if (!picked.size) return; go.disabled = true;
      const rows = [...picked].map(to => ({ card_id: id, to_user: to, from_user: uid, note: note.value.trim() || null }));
      const r = await sb.from('shares').insert(rows);
      if (r.error) { toast(errText(r.error)); go.disabled = false; return; }
      close(); toast(picked.size > 1 ? 'An ' + picked.size + ' Leute geschickt' : 'Geschickt an ' + names[[...picked][0]].name);
    };
  }

  /* ---------- Eingang: an mich geteilte Videos ---------- */
  let shown = new Set(), banner = null;
  async function inbox() {
    if (banner || document.visibilityState !== 'visible') return;
    const { data, error } = await sb.from('shares').select('id,card_id,from_user,note,created_at').eq('to_user', uid).eq('seen', false).order('created_at', { ascending: true }).limit(5);
    if (error || !data) return;
    const r = data.find(x => !shown.has(x.id)); if (!r) return;
    shown.add(r.id);
    if (!names[r.from_user]) await loadNames();
    banner = el('div', 'ss-in'); banner.setAttribute('role', 'status');
    const t = el('div'); t.append(el('b', null, nameOf(r.from_user) + ' hat dir was geschickt'), el('small', null, title(r.card_id) + (r.note ? ' · „' + r.note + '“' : '')));
    const go = el('button', 'ss-go', 'Ansehen'), x = el('button', 'ss-x', '×'); x.setAttribute('aria-label', 'Schließen');
    const done = async open => {
      banner.remove(); banner = null;
      await sb.from('shares').update({ seen: true }).eq('id', r.id);
      if (open && window.ETT_APP && ETT_APP.goCard) ETT_APP.goCard(r.card_id);
      setTimeout(inbox, 800);
    };
    go.onclick = () => done(true); x.onclick = () => done(false);
    banner.append(t, go, x); document.body.appendChild(banner);
  }

  /* ---------- Moderation im Ausbilder-Dashboard ---------- */
  async function dashSection(body) {
    const h = el('h3', null, 'Kommentare moderieren'); body.appendChild(h);
    const box = el('div'); body.appendChild(box);
    const draw = async () => {
      const { data, error } = await sb.from('comments').select('id,card_id,user_id,body,reported,created_at').order('reported', { ascending: false }).order('created_at', { ascending: false }).limit(60);
      box.textContent = '';
      if (error) { box.appendChild(el('p', 'ett-m', 'Konnte Kommentare nicht laden.')); return; }
      if (!data.length) { box.appendChild(el('p', 'ett-m', 'Noch keine Kommentare.')); return; }
      await loadNames();
      const wrap = el('div', 'ett-s'), t = el('table'), hr = el('tr');
      ['', 'Wer', 'Video', 'Kommentar', 'Wann', ''].forEach(x => hr.appendChild(el('th', null, x))); t.appendChild(hr);
      data.forEach(r => {
        const tr = el('tr');
        tr.append(el('td', r.reported ? 'ett-bad' : 'ett-m', r.reported ? 'Gemeldet' : ''), el('td', null, nameOf(r.user_id)), el('td', 'ett-m', title(r.card_id)), el('td', null, r.body), el('td', 'ett-m', when(r.created_at)));
        const a = el('td'); a.style.whiteSpace = 'nowrap';
        const d = el('button', 'ett-sm', 'Löschen'); d.onclick = async () => { const x = await sb.from('comments').delete().eq('id', r.id); if (x.error) alert('Ging nicht: ' + x.error.message); draw(); loadCounts(); };
        a.appendChild(d);
        if (r.reported) { const k = el('button', 'ett-sm', 'Ist ok'); k.style.marginLeft = '6px'; k.onclick = async () => { await sb.rpc('clear_report', { p_id: r.id }); draw(); }; a.appendChild(k); }
        tr.appendChild(a); t.appendChild(tr);
      });
      wrap.appendChild(t); box.appendChild(wrap);
    };
    draw();
  }

  const trend = id => (counts[id] && counts[id].trend) || 0;
  ETT.social = { like, comments, share, label, paint, trend, dashSection, reload: loadCounts };
  loadNames().catch(() => { });
  loadCounts();
  setInterval(() => { if (document.visibilityState === 'visible') loadCounts(); }, 60000);
  setTimeout(inbox, 2500); setInterval(inbox, 45000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { inbox(); loadCounts(); } });
})();
