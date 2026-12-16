/* E-TekTok Übungs-Lab: Infoseite IP & Subnetting + Lernspiele (Hex/Dez/Bin, Subnetting, Masken, IPv6).
 * Weitere Labs (elab.js: E-Technik & Sperrfach) hängen sich per LAB.register() an und nutzen LAB.kit.
 * Läuft komplett im Browser. Fortschritt (Rekorde, XP) bleibt lokal im Gerät (st.games, st.gxp in localStorage 'etektok1').
 * index.html ruft LAB.init(api) auf; api kommt aus window.ETT_APP-Helfern (st, addXP, persist, toast, ev, tile …). */
(function () {
  'use strict';
  let A = null;                     // API aus index.html
  let lp = null, panel = null;
  let G = null;                     // laufendes Spiel
  let timer = null;

  /* ---------- Helfer ---------- */
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };
  const esc = t => String(t).replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
  const de = n => Number(n).toLocaleString('de-DE');
  const ip2n = s => { const p = String(s).trim().split('.'); if (p.length !== 4) return null; let n = 0; for (const x of p) { if (!/^\d{1,3}$/.test(x) || +x > 255) return null; n = n * 256 + +x; } return n; };
  const n2ip = n => [24, 16, 8, 0].map(s => Math.floor(n / 2 ** s) % 256).join('.');
  const blk = p => 2 ** (32 - p);
  const netOf = (n, p) => Math.floor(n / blk(p)) * blk(p);
  const maskOf = p => n2ip(2 ** 32 - blk(p));
  const hostsOf = p => p >= 31 ? 0 : blk(p) - 2;
  const pfxOfMask = s => { const n = ip2n(s); if (n === null) return null; const b = n.toString(2).padStart(32, '0'); return /^1*0*$/.test(b) ? b.indexOf('0') < 0 ? 32 : b.indexOf('0') : null; };
  const bin = (n, w) => n.toString(2).padStart(w, '0');
  const nib = s => s.replace(/(.{4})(?=.)/g, '$1 ');
  const hex = n => n.toString(16).toUpperCase();
  const octBin = n => n2ip(n).split('.').map(x => bin(+x, 8));
  const interesting = p => p >= 24 ? 4 : p >= 16 ? 3 : p >= 8 ? 2 : 1; // Oktett, in dem die Grenze liegt (bei /24, /16 … ist es das nächste volle)
  const dayKey = () => { const x = new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };

  /* ---------- XP + Rekorde (nur lokal) ---------- */
  const XP_CAP = 40; // pro Spiel und Tag
  function games() { const st = A.st(); return st.games || (st.games = {}); }
  function best(id) { return (games()[id] || {}).best || 0; }
  function finish(id, score, xpPts, extra) {
    const st = A.st(), g = games(), rec = g[id] || (g[id] = { best: 0, plays: 0 });
    const isBest = score > rec.best && score > 0;
    rec.plays++; if (isBest) rec.best = score;
    const d = dayKey(); if (!st.gxp || st.gxp.d !== d) st.gxp = { d, g: {} };
    const used = st.gxp.g[id] || 0, gain = Math.max(0, Math.min(xpPts, XP_CAP - used));
    st.gxp.g[id] = used + gain;
    const bonus = isBest && rec.plays > 1 ? 10 : 0;
    A.persist();
    if (gain + bonus > 0) A.addXP(gain + bonus);
    A.ev('game', Object.assign({ game: id, score }, extra || {}));
    return { isBest, gain, bonus, capped: xpPts > gain, best: rec.best };
  }

  /* ---------- Spiele-Liste ---------- */
  const GAMES = [
    { id: 'bits', emo: '🎛️', h: 'Bit-Flip', d: 'Schalte die 8 Bits, bis die Zahl stimmt. 60 Sekunden.', tag: 'Binär' },
    { id: 'blitz', emo: '⚡', h: 'Zahlen-Blitz', d: 'Hex, Dezimal, Binär: schnell die richtige Umrechnung tippen. 60 Sekunden.', tag: 'Hex · Dez · Bin' },
    { id: 'rechnen', emo: '🧮', h: 'Rechenweg-Trainer', d: 'Selbst eintippen, ohne Zeitdruck. Bei Fehlern siehst du den Rechenweg.', tag: 'Hex · Dez · Bin' },
    { id: 'maske', emo: '🎭', h: 'Masken-Match', d: 'Präfix, Maske, Blockgröße, Hosts: Wer kombiniert am schnellsten? 60 Sekunden.', tag: 'Subnetzmaske' },
    { id: 'subnet', emo: '🧩', h: 'Subnetz-Sprint', d: 'Netzadresse, Broadcast, Hostbereich ausrechnen. 4 Level wie auf den Arbeitsblättern.', tag: 'Subnetting' },
    { id: 'v6', emo: '✂️', h: 'IPv6-Kürzen', d: 'Kürzen, ausschreiben, Adresstyp erkennen. 10 Runden.', tag: 'IPv6' }
  ];
  const LEVELS = [
    { n: 1, h: 'Grundlagen', d: '/24 bis /30, letztes Oktett' },
    { n: 2, h: 'Aufbau', d: '/17 bis /23, auch mit Maske' },
    { n: 3, h: 'Fortgeschritten', d: '/9 bis /16 und „Teilnetz Nr. k“' },
    { n: 4, h: 'Experte', d: 'Gateway-Check, Überlappung, Zusammenfassen' }
  ];
  /* Weitere Labs (z. B. elab.js) melden sich mit LAB.register(plugin) an. */
  const PLUG = [];
  const plugGame = id => { for (const p of PLUG) { const g = (p.GAMES || []).find(x => x.id === id); if (g) return g; } return null; };
  const bestLabel = id => id === 'subnet' ? [1, 2, 3, 4].map(l => best('subnet' + l)).some(Boolean) ? 'Rekorde: ' + [1, 2, 3, 4].map(l => 'L' + l + ' ' + best('subnet' + l) + '/5').join(' · ') : 'Noch kein Rekord'
    : best(id) ? 'Rekord: ' + best(id) + (id === 'v6' || id === 'rechnen' ? '/10' : (plugGame(id) || {}).of ? '/' + plugGame(id).of : '') : 'Noch kein Rekord';

  /* ---------- Üben-Tab ---------- */
  function labTabs(cur) {
    const labs = [...PLUG.map(p => [p.id, p.emo + ' ' + p.name]), ['ip', '🌐 IP & Netze']];
    return `<div class="lb-tabs" role="tablist">${labs.map(([id, t]) => `<button role="tab" data-labtab="${id}" aria-selected="${id === cur}">${t}</button>`).join('')}</div>`;
  }
  function panelHTML() {
    const ids = PLUG.map(p => p.id).concat('ip'); let cur = A.st().labTab; if (!ids.includes(cur)) cur = ids[0];
    const pl = PLUG.find(p => p.id === cur);
    if (pl) return labTabs(cur) + pl.panelHTML(kit);
    const mods = A.MODS().filter(m => m.ip), qn = mods.reduce((s, m) => s + m.quiz.length, 0);
    return `${labTabs(cur)}<span class="tag">Übungs-Lab</span><h2>IP & Netze üben</h2><p>Erst lesen, dann zocken. Alles läuft im Browser, deine Rekorde bleiben auf deinem Gerät.</p>
    <button class="lb-hero" data-lab="info"><span>📘</span><div><b>Infoseite: IPv4, IPv6 & Subnetting</b><small>Alles auf einer Seite: Aufbau, Masken, Blocktrick, VLSM, IPv6, Protokolle. Mit Subnetz-Rechner.</small></div></button>
    <button class="lb-hero q" data-act="run" data-m="ip"><span>❓</span><div><b>IP & Netze-Quiz</b><small>${qn} Fragen aus allen IP-Themen · +10 XP pro richtiger Antwort beim ersten Mal</small></div></button>
    <h3 class="grp">Lernspiele</h3><div class="lb-grid">${GAMES.concat(EXTRA_IP).map(g => `<button class="lb-game" data-lab="${g.id}"><span class="e">${g.emo}</span><i>${g.tag}</i><b>${g.h}</b><small>${g.d}</small><em>${bestLabel(g.id)}</em></button>`).join('')}</div>
    <p class="lb-note">XP: 1 pro Treffer (bis ${XP_CAP} pro Spiel und Tag), +10 für jeden neuen Rekord.</p>
    <h3 class="grp">Videos & Lernseiten</h3>${mods.map(A.tile).join('')}`;
  }

  /* ---------- Rahmen in der Lernseite ---------- */
  function frame(title, body, sub) {
    lp.dataset.mode = 'game'; lp.dataset.qs = ''; lp.dataset.m = '';
    lp.innerHTML = `<header class="lph"><button class="back" data-act="close" aria-label="Zurück">${A.BACK}</button><h3>${esc(title)}</h3><span class="lb-hud" id="lbHud">${sub || ''}</span><span class="bar2" id="lpbar"></span></header><div class="lb-wrap" id="lbW">${body}</div>`;
    if (!lp.classList.contains('on')) { A.pauseAll(); lp.classList.add('on'); }
    lp.scrollTop = 0;
  }
  const W = () => document.getElementById('lbW');
  const hud = t => { const h = document.getElementById('lbHud'); if (h) h.innerHTML = t; };
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function alive() { return G && lp.classList.contains('on') && lp.dataset.mode === 'game'; }
  function startTimer(sec, onEnd) {
    stopTimer(); G.t0 = Date.now(); G.sec = sec;
    timer = setInterval(() => {
      if (!alive()) { stopTimer(); return; }
      const left = Math.max(0, sec - (Date.now() - G.t0) / 1000);
      const b = document.getElementById('lbTime'); if (b) b.style.width = (left / sec * 100) + '%';
      hud(`⏱ ${Math.ceil(left)} s · ${G.score} ✓`);
      if (left <= 0) { stopTimer(); onEnd(); }
    }, 200);
  }
  function startScreen(g, extra) {
    return `<div class="lb-start"><div class="lb-big">${g.emo}</div><h2>${g.h}</h2><p>${g.d}</p>${extra || ''}<p class="lb-rec">${bestLabel(g.id)}</p></div>`;
  }
  function endScreen(id, title, score, of, res, again, more) {
    const msg = of ? (score === of ? 'Perfekt, alles richtig! 🔥' : score >= of * 0.6 ? 'Stark! Da sitzt schon viel.' : 'Dranbleiben. Jede Runde macht dich schneller.')
      : score >= 25 ? 'Absolute Maschine. 🤖' : score >= 15 ? 'Stark! 🔥' : score >= 8 ? 'Gut dabei!' : 'Warm geworden? Gleich nochmal!';
    return `<div class="lb-end"><span class="tag">${esc(title)}</span><div class="qbig">${score}${of ? '<span style="font-size:.45em;opacity:.6"> / ' + of + '</span>' : ''}</div>
    <p>${msg}${res.isBest ? '<br><b>Neuer Rekord!</b>' : '<br>Rekord: ' + res.best + (of ? '/' + of : '')}</p>
    <p class="lb-xp">${res.gain + res.bonus > 0 ? '+' + (res.gain + res.bonus) + ' XP' + (res.bonus ? ' (inkl. 10 Rekord-Bonus)' : '') + (res.capped ? ' · Tageslimit erreicht' : '') : res.capped ? 'Heute schon das XP-Limit für dieses Spiel erreicht. Üben lohnt sich trotzdem!' : 'XP gibt’s für jede richtige Antwort.'}</p>
    ${more || ''}<div class="row"><button class="btn" data-lab="${again}">Nochmal</button><button class="btn ghost" data-lab="home">Andere Spiele</button></div></div>`;
  }

  /* ================= 1. Bit-Flip ================= */
  function bitsStart() {
    const g = GAMES[0];
    frame(g.h, startScreen(g, '<p>Tipp auf die Bits (128, 64, 32 …), bis die Summe zur Zielzahl passt. Erst dezimal, dann kommen Hex-Ziele.</p><button class="btn" data-lab="go">Los geht’s</button>'));
    G = { id: 'bits', score: 0, xp: 0 };
  }
  function bitsGo() {
    G = { id: 'bits', score: 0, xp: 0, bits: 0, skip: 0 };
    W().innerHTML = `<div class="lb-time"><span id="lbTime"></span></div><div id="lbQ"></div>`;
    bitsNext(); startTimer(60, bitsEnd);
  }
  function bitsNext() {
    let t; do { t = rnd(1, 255); } while (t === G.target);
    G.target = t; G.bits = 0; G.hexT = G.score >= 5 && (G.score >= 10 ? Math.random() < 0.5 : true);
    bitsDraw();
  }
  function bitsDraw() {
    const v = G.bits, ok = v === G.target;
    document.getElementById('lbQ').innerHTML = `<p class="lb-ask">Stell diese Zahl ein:</p><div class="lb-target">${G.hexT ? '0x' + hex(G.target).padStart(2, '0') : G.target}</div>
    <div class="lb-bits">${[7, 6, 5, 4, 3, 2, 1, 0].map(i => { const on = (v >> i) & 1; return `<button class="lb-bit${on ? ' on' : ''}" data-bit="${i}" aria-pressed="${!!on}"><b>${on}</b><small>${2 ** i}</small></button>`; }).join('')}</div>
    <div class="lb-sum${ok ? ' ok' : ''}">= ${v} <span>· hex ${hex(v).padStart(2, '0')}</span></div>
    <div class="row"><button class="btn ghost" data-lab="bskip">Überspringen</button></div>`;
  }
  function bitsFlip(i) {
    if (!alive() || G.id !== 'bits' || !timer) return;
    G.bits ^= 1 << i; bitsDraw();
    if (G.bits === G.target) { G.score++; G.xp++; flash(true); setTimeout(() => { if (alive() && timer) bitsNext(); }, 350); }
  }
  function bitsEnd() {
    const res = finish('bits', G.score, G.xp);
    W().innerHTML = endScreen('bits', 'Bit-Flip', G.score, 0, res, 'bits');
  }

  /* ================= 2. Zahlen-Blitz ================= */
  const BMODES = { mix: 'Mix', b2d: 'Binär → Dez', d2b: 'Dez → Binär', h2d: 'Hex → Dez', d2h: 'Dez → Hex', h2b: 'Hex → Binär', b2h: 'Binär → Hex' };
  const fmtIn = (k, n, w) => k === 'b' ? nib(bin(n, w)) : k === 'h' ? hex(n) : String(n);
  function blitzStart() {
    const g = GAMES[1], m = (A.st().blitzMode) || 'mix';
    frame(g.h, startScreen(g, `<p>Wähle, was du üben willst. Es wird mit der Zeit schwerer (4 Bit, 8 Bit, 12 Bit).</p><div class="lb-chips">${Object.entries(BMODES).map(([k, v]) => `<button class="lb-chip" data-bmode="${k}" aria-pressed="${k === m}">${v}</button>`).join('')}</div><button class="btn" data-lab="go">Los geht’s</button>`));
    G = { id: 'blitz', mode: m };
  }
  function blitzTask() {
    const m = G.mode === 'mix' ? pick(['b2d', 'd2b', 'h2d', 'd2h', 'h2b', 'b2h']) : G.mode;
    const from = m[0], to = m[2], lvl = G.score < 4 ? 0 : G.score < 12 ? 1 : 2;
    const w = lvl === 0 ? 4 : lvl === 1 ? 8 : ((from === 'b' || to === 'b') ? 8 : 12);
    const max = 2 ** w - 1, n = rnd(lvl === 0 ? 1 : 16, max);
    const set = new Set([n]), cands = [n + 1, n - 1, n ^ 1, n ^ 2, n ^ 4, n ^ 8, n ^ 16, n ^ 32, n ^ 64, n + 16, n - 16, n + 10, n - 10, n ^ 128, ((n & 15) << 4) | (n >> 4)];
    for (const c of shuffle(cands)) { if (set.size >= 4) break; if (c >= 0 && c <= max) set.add(c); }
    while (set.size < 4) set.add(rnd(0, max));
    const opts = shuffle([...set]);
    return { m, from, to, n, w, opts, q: fmtIn(from, n, w), a: opts.map(o => fmtIn(to, o, w)) };
  }
  function blitzGo() {
    G = { id: 'blitz', mode: G.mode || 'mix', score: 0, xp: 0, miss: 0 };
    W().innerHTML = `<div class="lb-time"><span id="lbTime"></span></div><div id="lbQ"></div>`;
    blitzNext(); startTimer(60, blitzEnd);
  }
  const NAMES = { b: 'binär', d: 'dezimal', h: 'hex' };
  function blitzNext() {
    const t = G.t = blitzTask();
    document.getElementById('lbQ').innerHTML = `<p class="lb-ask">${BMODES[t.m]}</p><div class="lb-target sm">${t.q}<small>${NAMES[t.from]}</small></div><p class="lb-ask">Was ist das ${NAMES[t.to]}?</p>
    <div class="opts lb-opts">${t.a.map((x, i) => `<button class="opt mono" data-bans="${i}">${x}</button>`).join('')}</div><p class="fb" id="lbFb"></p>`;
  }
  function blitzAns(i, btn) {
    if (!alive() || !timer || G.lock) return;
    const t = G.t, ok = t.opts[i] === t.n;
    if (ok) { G.score++; G.xp++; btn.classList.add('ok'); flash(true); G.lock = true; setTimeout(() => { G.lock = false; if (alive() && timer) blitzNext(); }, 300); }
    else {
      G.miss++; btn.classList.add('bad'); btn.disabled = true; flash(false); G.t0 -= 3000;
      const r = lp.querySelector(`[data-bans="${t.opts.indexOf(t.n)}"]`); if (r) r.classList.add('ok');
      document.getElementById('lbFb').innerHTML = `<b>−3 s.</b> ${explainConv(t.from, t.to, t.n, t.w)}`; G.lock = true;
      setTimeout(() => { G.lock = false; if (alive() && timer) blitzNext(); }, 1600);
    }
  }
  function blitzEnd() {
    const res = finish('blitz', G.score, G.xp, { mode: G.mode });
    W().innerHTML = endScreen('blitz', 'Zahlen-Blitz · ' + BMODES[G.mode], G.score, 0, res, 'blitz', G.miss ? `<p>${G.miss} Fehler. Rechenwege üben? Ab in den <button class="lb-link" data-lab="rechnen">Rechenweg-Trainer</button>.</p>` : '');
  }

  /* ---------- Rechenwege erklären ---------- */
  function explainConv(from, to, n, w) {
    const b = bin(n, w), h = hex(n);
    const sumBits = () => { const parts = []; for (let i = w - 1; i >= 0; i--) if ((n >> i) & 1) parts.push(2 ** i); return parts.length ? parts.join(' + ') : '0'; };
    const hexSum = () => h.split('').map((c, i, a) => { const p = a.length - 1 - i; return `${c}${parseInt(c, 16) > 9 ? '(' + parseInt(c, 16) + ')' : ''} · ${16 ** p}`; }).join(' + ');
    const nibs = () => nib(b).split(' ').map(x => `${x} = ${hex(parseInt(x, 2))}`).join(', ');
    if (from === 'b' && to === 'd') return `Stellenwerte der Einsen addieren: ${sumBits()} = <b>${n}</b>.`;
    if (from === 'd' && to === 'b') return `Stellenwerte abziehen: ${n} = ${sumBits()} → <b>${nib(b)}</b>.`;
    if (from === 'h' && to === 'd') return `${hexSum()} = <b>${n}</b>.`;
    if (from === 'd' && to === 'h') { const parts = []; let x = n; while (x > 0) { parts.push(`${x} : 16 = ${Math.floor(x / 16)} Rest ${x % 16}${x % 16 > 9 ? ' (' + hex(x % 16) + ')' : ''}`); x = Math.floor(x / 16); } return `${parts.join(', ')} → Reste von unten lesen: <b>${h}</b>.`; }
    if (from === 'h' && to === 'b') return `Jede Hex-Ziffer = 4 Bit: ${h.split('').map(c => `${c} = ${bin(parseInt(c, 16), 4)}`).join(', ')} → <b>${nib(b)}</b>.`;
    if (from === 'b' && to === 'h') return `In 4er-Päckchen teilen: ${nibs()} → <b>${h}</b>.`;
    return '';
  }

  /* ================= 3. Rechenweg-Trainer ================= */
  function rechnenStart() {
    const g = GAMES[2], m = A.st().rechMode || 'mix';
    frame(g.h, startScreen(g, `<p>10 Aufgaben. Tipp die Lösung ein. Leerzeichen bei Binärzahlen sind egal.</p><div class="lb-chips">${Object.entries(BMODES).map(([k, v]) => `<button class="lb-chip" data-rmode="${k}" aria-pressed="${k === m}">${v}</button>`).join('')}</div><button class="btn" data-lab="go">Los geht’s</button>`));
    G = { id: 'rechnen', mode: m };
  }
  function rechnenGo() { G = { id: 'rechnen', mode: G.mode || 'mix', score: 0, xp: 0, i: 0 }; W().innerHTML = '<div id="lbQ"></div>'; rechnenNext(); }
  function rechnenNext() {
    G.i++; hud(`Aufgabe ${G.i}/10 · ${G.score} ✓`);
    const m = G.mode === 'mix' ? pick(['b2d', 'd2b', 'h2d', 'd2h', 'h2b', 'b2h']) : G.mode;
    const w = G.i <= 3 ? 8 : G.i <= 7 ? 8 : (m.includes('b') ? 8 : 16), n = G.i <= 2 ? rnd(1, 63) : rnd(16, 2 ** w - 1);
    G.t = { m, from: m[0], to: m[2], n, w: m.includes('b') && n > 255 ? 12 : 8 };
    const t = G.t;
    document.getElementById('lbQ').innerHTML = `<p class="lb-ask">${BMODES[m]}</p><div class="lb-target sm">${fmtIn(t.from, n, t.w)}<small>${NAMES[t.from]}</small></div>
    <form class="lb-form" id="lbF" autocomplete="off"><label>Ergebnis ${NAMES[t.to]}<input class="lb-in mono" id="lbA" inputmode="${t.to === 'd' || t.to === 'b' ? 'numeric' : 'text'}" autocapitalize="characters" spellcheck="false" placeholder="${t.to === 'b' ? 'z. B. 1100 1000' : t.to === 'h' ? 'z. B. C8' : 'z. B. 200'}"></label><button class="btn" type="submit">Prüfen</button></form><div id="lbFb"></div>`;
    setTimeout(() => { const i = document.getElementById('lbA'); if (i) i.focus(); }, 50);
  }
  function parseAns(kind, s) {
    s = String(s).trim().replace(/\s+/g, '').replace(/^0x/i, '').replace(/^0b/i, '');
    if (!s) return null;
    if (kind === 'b') return /^[01]+$/.test(s) ? parseInt(s, 2) : null;
    if (kind === 'h') return /^[0-9a-f]+$/i.test(s) ? parseInt(s, 16) : null;
    return /^\d+$/.test(s) ? parseInt(s, 10) : null;
  }
  function rechnenCheck() {
    const t = G.t, inp = document.getElementById('lbA'); if (!inp || G.done) return;
    const v = parseAns(t.to, inp.value);
    if (v === null) { A.toast(t.to === 'b' ? 'Nur 0 und 1' : t.to === 'h' ? 'Nur 0–9 und A–F' : 'Nur Ziffern'); return; }
    const ok = v === t.n; G.done = true; inp.disabled = true; inp.classList.add(ok ? 'ok' : 'bad');
    if (ok) { G.score++; G.xp += 2; flash(true); }
    else flash(false);
    lp.querySelector('#lbF button').remove();
    document.getElementById('lbFb').innerHTML = `<div class="lb-sol ${ok ? 'ok' : 'bad'}"><b>${ok ? 'Richtig!' : 'Nicht ganz. Lösung: ' + fmtIn(t.to, t.n, t.w)}</b><p>${explainConv(t.from, t.to, t.n, t.w)}</p></div><div class="row"><button class="btn" data-lab="next">${G.i >= 10 ? 'Ergebnis' : 'Weiter'}</button></div>`;
    const nb = lp.querySelector('[data-lab="next"]'); if (nb) nb.focus();
    hud(`Aufgabe ${G.i}/10 · ${G.score} ✓`);
  }
  function rechnenNextOrEnd() {
    G.done = false;
    if (G.i >= 10) { const res = finish('rechnen', G.score, G.xp, { mode: G.mode }); W().innerHTML = endScreen('rechnen', 'Rechenweg-Trainer', G.score, 10, res, 'rechnen'); hud(''); }
    else rechnenNext();
  }

  /* ================= 4. Masken-Match ================= */
  function maskeStart() {
    const g = GAMES[3];
    frame(g.h, startScreen(g, '<p>Präfix ↔ Maske ↔ Blockgröße ↔ Hosts. Falsche Antwort kostet 3 Sekunden.</p><button class="btn" data-lab="go">Los geht’s</button>'));
    G = { id: 'maske' };
  }
  function maskeTask() {
    const p = G.score < 5 ? rnd(24, 30) : rnd(16, 30), type = pick(['p2m', 'm2p', 'p2h', 'need', 'p2b', 'm2h']);
    const near = (f, lo = 16, hi = 30) => { const s = new Set([p]); for (const d of shuffle([1, -1, 2, -2, 8, -8, 3])) { if (s.size >= 3) break; if (p + d >= lo && p + d <= hi) s.add(p + d); } return shuffle([...s]).map(f); };
    if (type === 'p2m') return { q: `/${p}`, ask: 'Welche Subnetzmaske?', opts: near(maskOf), ok: maskOf(p), why: `${32 - p} Hostbits → ${maskOf(p)}` };
    if (type === 'm2p') return { q: maskOf(p), ask: 'Welches Präfix?', opts: near(x => '/' + x), ok: '/' + p, why: `Einsen zählen: ${p}` };
    if (type === 'p2h') return { q: `/${p}`, ask: 'Wie viele nutzbare Hosts?', opts: near(x => de(hostsOf(x))), ok: de(hostsOf(p)), why: `2^${32 - p} − 2 = ${de(hostsOf(p))}` };
    if (type === 'm2h') return { q: maskOf(p), ask: 'Wie viele nutzbare Hosts?', opts: near(x => de(hostsOf(x))), ok: de(hostsOf(p)), why: `/${p}: 2^${32 - p} − 2 = ${de(hostsOf(p))}` };
    if (type === 'p2b') { const ib = p >= 24 ? 'letzten' : 'dritten'; return { q: `/${p}`, ask: `Blockgröße im ${ib} Oktett?`, opts: near(x => String(2 ** ((32 - x) % 8 || 8))), ok: String(2 ** ((32 - p) % 8 || 8)), why: `256 − ${256 - 2 ** ((32 - p) % 8 || 8)} = ${2 ** ((32 - p) % 8 || 8)}`, uniq: true }; }
    const need = rnd(Math.floor(hostsOf(Math.min(30, p + 1))) + 1, hostsOf(p));
    return { q: `${de(need)} Hosts`, ask: 'Kleinstes passendes Präfix?', opts: near(x => '/' + x), ok: '/' + p, why: `${de(need)} + 2 = ${de(need + 2)} → Block ${de(blk(p))} = /${p}` };
  }
  function maskeGo() { G = { id: 'maske', score: 0, xp: 0, miss: 0 }; W().innerHTML = `<div class="lb-time"><span id="lbTime"></span></div><div id="lbQ"></div>`; maskeNext(); startTimer(60, maskeEnd); }
  function maskeNext() {
    let t; do { t = maskeTask(); } while (new Set(t.opts).size < t.opts.length || !t.opts.includes(t.ok));
    G.t = t;
    document.getElementById('lbQ').innerHTML = `<div class="lb-target sm">${t.q}</div><p class="lb-ask">${t.ask}</p><div class="opts lb-opts">${t.opts.map((x, i) => `<button class="opt mono" data-mans="${i}">${x}</button>`).join('')}</div><p class="fb" id="lbFb"></p>`;
  }
  function maskeAns(i, btn) {
    if (!alive() || !timer || G.lock) return;
    const t = G.t, ok = t.opts[i] === t.ok;
    if (ok) { G.score++; G.xp++; btn.classList.add('ok'); flash(true); G.lock = true; setTimeout(() => { G.lock = false; if (alive() && timer) maskeNext(); }, 300); }
    else {
      G.miss++; btn.classList.add('bad'); flash(false); G.t0 -= 3000;
      const r = lp.querySelector(`[data-mans="${t.opts.indexOf(t.ok)}"]`); if (r) r.classList.add('ok');
      document.getElementById('lbFb').innerHTML = `<b>−3 s.</b> ${t.why}`; G.lock = true;
      setTimeout(() => { G.lock = false; if (alive() && timer) maskeNext(); }, 1500);
    }
  }
  function maskeEnd() { const res = finish('maske', G.score, G.xp); W().innerHTML = endScreen('maske', 'Masken-Match', G.score, 0, res, 'maske'); }

  /* ================= 5. Subnetz-Sprint ================= */
  const privBase = () => pick([() => ip2n(`192.168.${rnd(0, 255)}.0`), () => ip2n(`10.${rnd(0, 255)}.${rnd(0, 255)}.0`), () => ip2n(`172.${rnd(16, 31)}.${rnd(0, 255)}.0`)])();
  function subnetStart() {
    const g = GAMES[4];
    frame(g.h, startScreen(g, `<p>5 Aufgaben pro Runde. Wie auf den Arbeitsblättern: Netzadresse, Broadcast, erster und letzter Host, nutzbare Hosts.</p><div class="lb-levels">${LEVELS.map(l => `<button class="lb-lvl" data-slvl="${l.n}"><b>Level ${l.n}: ${l.h}</b><small>${l.d}</small><em>Rekord ${best('subnet' + l.n)}/5</em></button>`).join('')}</div>`));
    G = { id: 'subnet' };
  }
  function subnetGo(lvl) { G = { id: 'subnet', lvl, score: 0, xp: 0, i: 0 }; W().innerHTML = '<div id="lbQ"></div>'; subnetNext(); }
  function mkCalc(ipn, p) { const n = netOf(ipn, p), bc = n + blk(p) - 1; return { p, net: n, bc, first: n + 1, last: bc - 1, hosts: hostsOf(p) }; }
  function stepsFor(ipn, p) {
    const o = interesting(p), mask = maskOf(p), mv = +mask.split('.')[o - 1], b = 256 - mv, val = +n2ip(ipn).split('.')[o - 1], s = Math.floor(val / b) * b, r = mkCalc(ipn, p);
    const full = p % 8 === 0;
    return `<ol class="lb-steps"><li>/${p} → Maske <b>${mask}</b>${full ? '' : ` · interessantes Oktett: das ${o}.`}</li>
    ${full ? `<li>/${p} endet genau an einer Oktettgrenze: Die ersten ${p / 8} Oktette bleiben, der Rest ist 0 (Netz) bzw. 255 (Broadcast).</li>` : `<li>Blockgröße = 256 − ${mv} = <b>${b}</b></li><li>${val} liegt zwischen ${s} und ${s + b} → Netz beginnt bei <b>${s}</b>${o < 4 ? ', dahinter Nullen' : ''}</li><li>Broadcast = nächstes Netz (${s + b}) − 1 = <b>${s + b - 1}</b>${o < 4 ? ', dahinter 255' : ''}</li>`}
    <li>Netz ${n2ip(r.net)} · Broadcast ${n2ip(r.bc)} · Hosts ${n2ip(r.first)} bis ${n2ip(r.last)} · 2^${32 - p} − 2 = <b>${de(r.hosts)}</b> nutzbar</li></ol>`;
  }
  function subnetTask(lvl) {
    if (lvl === 4) return pick([taskGw, taskOverlap, taskSum])();
    if (lvl === 3 && Math.random() < 0.5) {
      const p1 = rnd(16, 23), p2 = Math.min(30, p1 + rnd(3, 8)), base = netOf(privBase(), p1), cnt = 2 ** (p2 - p1), k = Math.random() < 0.3 ? cnt : rnd(2, Math.min(cnt - 1, 120));
      const net = base + (k - 1) * blk(p2), r = mkCalc(net, p2), last = k === cnt;
      return { kind: 'calc', q: `${n2ip(base)}/${p1} wird in /${p2}-Teilnetze zerlegt.<br>Bestimme ${last ? 'das <b>letzte</b> Teilnetz' : 'Teilnetz <b>Nr. ' + k + '</b>'} (Zählung ab 1).`, r,
        steps: `<ol class="lb-steps"><li>Blockgröße /${p2}: 2^${32 - p2} = <b>${de(blk(p2))}</b> Adressen, insgesamt 2^${p2 - p1} = ${de(cnt)} Teilnetze</li><li>Teilnetz ${last ? cnt + ' (das letzte)' : k} startet bei (${last ? cnt : k} − 1) · ${de(blk(p2))} = ${de((k - 1) * blk(p2))} Adressen nach ${n2ip(base)}</li><li>Netz <b>${n2ip(r.net)}</b> · Broadcast <b>${n2ip(r.bc)}</b> · Hosts ${n2ip(r.first)} bis ${n2ip(r.last)} · ${de(r.hosts)} nutzbar</li></ol>` };
    }
    const p = lvl === 1 ? rnd(24, 30) : lvl === 2 ? rnd(17, 23) : rnd(9, 16);
    let ipn = lvl === 3 ? ip2n(`${pick([10, 10, 172])}.${rnd(0, 255)}.${rnd(0, 255)}.${rnd(1, 254)}`) : privBase() + rnd(1, 254) + (lvl === 2 ? 0 : 0);
    if (lvl === 2) ipn = ip2n(n2ip(ipn).split('.').slice(0, 2).join('.') + '.' + rnd(0, 255) + '.' + rnd(0, 255));
    if (lvl === 3 && ipn >= ip2n('172.0.0.0') && ipn < ip2n('173.0.0.0')) ipn = ip2n(`172.${rnd(16, 31)}.${rnd(0, 255)}.${rnd(0, 254)}`);
    let r = mkCalc(ipn, p); if (ipn === r.net || ipn === r.bc) { ipn = r.net + Math.max(1, Math.floor(blk(p) / 3)); r = mkCalc(ipn, p); }
    const useMask = lvl >= 2 && Math.random() < 0.4;
    return { kind: 'calc', q: `In welchem Teilnetz liegt <b class="mono">${n2ip(ipn)}${useMask ? ' ' + maskOf(p) : '/' + p}</b>?`, r, steps: stepsFor(ipn, p) };
  }
  function taskGw() {
    const p = rnd(20, 29), base = netOf(privBase() + rnd(0, 4096), p), r = mkCalc(base, p), b = blk(p);
    const kind = pick(['ok', 'ok', 'hostNet', 'hostBc', 'gwOther', 'same']);
    let h = base + rnd(1, b - 2), g = base + 1;
    if (g === h) g = r.last;
    if (kind === 'hostNet') h = base; if (kind === 'hostBc') h = r.bc;
    if (kind === 'gwOther') g = base + b + rnd(1, b - 2);
    if (kind === 'same') g = h;
    const valid = h !== r.net && h !== r.bc && g !== h && netOf(g, p) === base && g !== r.net && g !== r.bc;
    const why = kind === 'hostNet' ? `${n2ip(h)} ist die <b>Netzadresse</b> von ${n2ip(base)}/${p}, kein Host.` : kind === 'hostBc' ? `${n2ip(h)} ist die <b>Broadcast-Adresse</b> (Netz ${n2ip(base)}/${p}).`
      : kind === 'gwOther' ? `Host-Netz ${n2ip(base)}–${n2ip(r.bc)}, das Gateway liegt im <b>Nachbarnetz</b> ${n2ip(netOf(g, p))}/${p}.` : kind === 'same' ? `Host und Gateway haben <b>dieselbe Adresse</b>.`
      : `Netz ${n2ip(base)}/${p} geht bis ${n2ip(r.bc)}. Host und Gateway sind beide nutzbare Adressen darin.`;
    return { kind: 'yn', q: `Host <b class="mono">${n2ip(h)}/${p}</b>, Gateway <b class="mono">${n2ip(g)}</b>.<br>Ist die Konfiguration gültig?`, ans: valid, why };
  }
  function taskOverlap() {
    const p1 = rnd(19, 25), a = netOf(privBase() + rnd(0, 8192), p1), A2 = a + blk(p1) - 1, kind = pick(['inside', 'after', 'gap', 'contains']);
    let p2, b;
    if (kind === 'inside') { p2 = Math.min(30, p1 + rnd(1, 4)); b = a + rnd(0, 2 ** (p2 - p1) - 1) * blk(p2); }
    else if (kind === 'after') { p2 = Math.min(30, p1 + rnd(0, 2)); b = A2 + 1; }
    else if (kind === 'gap') { p2 = Math.min(30, p1 + rnd(0, 2)); b = A2 + 1 + blk(p2) * rnd(1, 3); b = netOf(b, p2); }
    else { p2 = p1 - rnd(1, 2); b = netOf(a, p2); }
    const B2 = b + blk(p2) - 1, ov = b <= A2 && a <= B2;
    const why = ov ? `${n2ip(a)}/${p1} geht von ${n2ip(a)} bis ${n2ip(A2)}, ${n2ip(b)}/${p2} von ${n2ip(b)} bis ${n2ip(B2)}. Die Bereiche <b>überschneiden sich</b>.`
      : `${n2ip(a)}/${p1} endet bei ${n2ip(A2)}, ${n2ip(b)}/${p2} beginnt erst bei ${n2ip(b)}: <b>keine Überlappung</b>.`;
    return { kind: 'yn', q: `Überlappen sich <b class="mono">${n2ip(a)}/${p1}</b> und <b class="mono">${n2ip(b)}/${p2}</b>?`, ans: ov, why };
  }
  function taskSum() {
    const p = rnd(18, 26), j = rnd(1, 2), base = netOf(privBase() + rnd(0, 65535), p);
    let parts = []; for (let i = 0; i < 2 ** j; i++) parts.push([base + i * blk(p + j), p + j]);
    if (j === 2 && Math.random() < 0.5) parts = [parts[0], parts[1], [parts[2][0], p + 1]];
    const r = mkCalc(base, p);
    return { kind: 'sum', q: `Bestimme die kleinste Zusammenfassung von:<br><b class="mono">${parts.map(x => n2ip(x[0]) + '/' + x[1]).join(', ')}</b>`, r,
      steps: `<ol class="lb-steps"><li>Erste Adresse ${n2ip(base)}, letzte Adresse ${n2ip(r.bc)}</li><li>Gemeinsame Anfangsbits zählen: <b>${p}</b> (der Bereich umfasst ${de(blk(p))} Adressen = 2^${32 - p})</li><li>Zusammenfassung: <b>${n2ip(base)}/${p}</b></li></ol>` };
  }
  const FIELDS = [['net', 'Netzadresse'], ['bc', 'Broadcast'], ['first', 'Erster Host'], ['last', 'Letzter Host'], ['hosts', 'Nutzbare Hosts']];
  function subnetNext() {
    G.i++; G.done = false; hud(`Level ${G.lvl} · ${G.i}/5 · ${G.score} ✓`);
    const t = G.t = subnetTask(G.lvl);
    let form = '';
    if (t.kind === 'calc') form = `<form class="lb-form lb-sn" id="lbF" autocomplete="off">${FIELDS.map(([k, l]) => `<label>${l}<input class="lb-in mono" data-f="${k}" inputmode="decimal" spellcheck="false" placeholder="${k === 'hosts' ? 'z. B. 62' : 'a.b.c.d'}"></label>`).join('')}<button class="btn" type="submit">Prüfen</button></form>`;
    if (t.kind === 'sum') form = `<form class="lb-form lb-sn" id="lbF" autocomplete="off"><label>Netzadresse<input class="lb-in mono" data-f="net" inputmode="decimal" placeholder="a.b.c.d"></label><label>Präfix<input class="lb-in mono" data-f="p" inputmode="numeric" placeholder="/x"></label><button class="btn" type="submit">Prüfen</button></form>`;
    if (t.kind === 'yn') form = `<div class="row lb-yn"><button class="btn" data-yn="1">Ja</button><button class="btn" data-yn="0">Nein</button></div>`;
    document.getElementById('lbQ').innerHTML = `<p class="lb-task">${t.q}</p>${form}<div id="lbFb"></div>`;
    setTimeout(() => { const i = lp.querySelector('.lb-in'); if (i) i.focus(); }, 50);
    lp.scrollTop = 0;
  }
  function subnetCheck() {
    const t = G.t; if (G.done) return;
    let ok = true, sol = '';
    if (t.kind === 'calc' || t.kind === 'sum') {
      const vals = {}; lp.querySelectorAll('#lbF .lb-in').forEach(i => vals[i.dataset.f] = i.value.trim());
      if (Object.values(vals).some(v => !v)) { A.toast('Füll alle Felder aus'); return; }
      lp.querySelectorAll('#lbF .lb-in').forEach(i => {
        const k = i.dataset.f, v = vals[k]; let good;
        if (k === 'hosts') good = parseInt(v.replace(/\D/g, ''), 10) === t.r.hosts;
        else if (k === 'p') good = parseInt(v.replace(/\D/g, ''), 10) === t.r.p;
        else good = ip2n(v.replace(/\s/g, '').replace(/,/g, '.')) === t.r[k];
        i.classList.add(good ? 'ok' : 'bad'); i.disabled = true; if (!good) { ok = false; i.insertAdjacentHTML('afterend', `<small class="lb-right">${k === 'hosts' ? de(t.r.hosts) : k === 'p' ? '/' + t.r.p : n2ip(t.r[k])}</small>`); }
      });
      sol = t.steps; const sb = lp.querySelector('#lbF button'); if (sb) sb.remove();
    } else return;
    subnetResult(ok, sol);
  }
  function subnetYN(v) {
    const t = G.t; if (G.done || t.kind !== 'yn') return;
    const ok = (v === '1') === t.ans;
    lp.querySelectorAll('[data-yn]').forEach(b => { b.disabled = true; const isAns = (b.dataset.yn === '1') === t.ans; if (isAns) b.classList.add('ok'); else if (b.dataset.yn === v) b.classList.add('bad'); });
    subnetResult(ok, `<p>${t.ans ? 'Ja' : 'Nein'}: ${t.why}</p>`);
  }
  function subnetResult(ok, sol) {
    G.done = true; if (ok) { G.score++; G.xp += 3; flash(true); } else flash(false);
    document.getElementById('lbFb').innerHTML = `<div class="lb-sol ${ok ? 'ok' : 'bad'}"><b>${ok ? 'Alles richtig! +3' : 'Nicht ganz. So geht’s:'}</b>${sol}</div><div class="row"><button class="btn" data-lab="snext">${G.i >= 5 ? 'Ergebnis' : 'Nächste Aufgabe'}</button></div>`;
    hud(`Level ${G.lvl} · ${G.i}/5 · ${G.score} ✓`);
    const nb = lp.querySelector('[data-lab="snext"]'); if (nb) nb.focus({ preventScroll: true });
  }
  function subnetNextOrEnd() {
    if (G.i >= 5) { const res = finish('subnet' + G.lvl, G.score, G.xp, { level: G.lvl }); W().innerHTML = endScreen('subnet', 'Subnetz-Sprint · Level ' + G.lvl + ': ' + LEVELS[G.lvl - 1].h, G.score, 5, res, 'subnet', G.score === 5 && G.lvl < 4 ? `<p>Bereit für <button class="lb-link" data-slvl="${G.lvl + 1}">Level ${G.lvl + 1}</button>?</p>` : ''); hud(''); }
    else subnetNext();
  }

  /* ================= 6. IPv6-Kürzen ================= */
  function v6Full(blocks) { return blocks.map(b => b.toString(16).padStart(4, '0')).join(':'); }
  function v6Short(blocks) {
    const h = blocks.map(b => b.toString(16));
    let bs = -1, bl = 0;
    for (let i = 0; i < 8;) { if (blocks[i] === 0) { let j = i; while (j < 8 && blocks[j] === 0) j++; if (j - i > bl && j - i >= 2) { bs = i; bl = j - i; } i = j; } else i++; }
    if (bs < 0) return h.join(':');
    return h.slice(0, bs).join(':') + '::' + h.slice(bs + bl).join(':');
  }
  function v6Parse(s) {
    s = String(s).trim().toLowerCase().replace(/\/\d+$/, ''); if (!s) return null;
    if ((s.match(/::/g) || []).length > 1 || /:::/.test(s)) return null;
    let parts;
    if (s.includes('::')) { const [a, b] = s.split('::'); const pa = a ? a.split(':') : [], pb = b ? b.split(':') : []; if (pa.length + pb.length > 7) return null; parts = [...pa, ...Array(8 - pa.length - pb.length).fill('0'), ...pb]; }
    else parts = s.split(':');
    if (parts.length !== 8 || parts.some(p => !/^[0-9a-f]{1,4}$/.test(p))) return null;
    return parts.map(p => parseInt(p, 16));
  }
  function v6Rand() {
    const pre = pick([[0x2001, 0xdb8], [0x2a00, rnd(0x1000, 0xffff)], [0xfe80, 0], [0xfd00 + rnd(0, 255), rnd(0, 0xffff)], [0x2001, rnd(0, 0xfff)]]);
    const b = [...pre, ...Array(6).fill(0)];
    const pattern = pick(['tail', 'mid', 'two', 'none', 'eui']);
    for (let i = 2; i < 8; i++) b[i] = Math.random() < 0.5 ? rnd(0, 0xff) : rnd(0x100, 0xffff);
    if (pattern === 'tail') { const s = rnd(2, 5); for (let i = s; i < 7; i++) b[i] = 0; b[7] = rnd(1, 0xff); }
    if (pattern === 'mid') { b[3] = b[4] = b[5] = 0; }
    if (pattern === 'two') { b[2] = b[3] = 0; b[5] = b[6] = b[7 - 0] === 0 ? 1 : 0; b[5] = 0; b[6] = 0; b[7] = rnd(1, 9); }
    if (pattern === 'eui') { b[2] = b[3] = 0; }
    if (pre[0] === 0xfe80) { b[1] = b[2] = b[3] = 0; }
    return b;
  }
  function v6Wrong(blocks) {
    // Nur Ablenker, die wirklich falsch sind: ungültig oder eine andere Adresse
    const out = new Set(), sh = v6Short(blocks), h = blocks.map(b => b.toString(16)), same = x => { const p = v6Parse(x); return p && p.every((v, i) => v === blocks[i]); };
    const zi = blocks.map((b, i) => b === 0 ? i : -1).filter(i => i >= 0);
    if (zi.length >= 2) { const x = h.slice(); x[zi[0]] = ''; x[zi[zi.length - 1]] = ''; const s = x.join(':').replace(/:{3,}/g, '::'); out.add(s); }   // zwei ::
    out.add(blocks.map(b => b.toString(16).padStart(4, '0').replace(/0+$/, '') || '0').join(':').replace(/(^|:)(0:){2,}/, '$1:'));          // hintere statt vordere Nullen weg
    if (sh.includes('::')) { out.add(sh.replace('::', ':')); out.add(sh.replace(/::.*$/, '::')); }                                         // Block vergessen / Rest weg
    out.add(sh.replace(/[1-9a-f](?=[^1-9a-f]*$)/, c => c === 'f' ? 'e' : (parseInt(c, 16) + 1).toString(16)));                        // Tippfehler
    let res = shuffle([...out].filter(x => x && x !== sh && !same(x))).slice(0, 2), k = 0;
    while (res.length < 2 && k++ < 20) { const i = rnd(0, sh.length - 1), c = sh[i]; if (!/[0-9a-f]/.test(c)) continue; const x = sh.slice(0, i) + (c === '9' ? 'a' : c === 'f' ? '1' : (parseInt(c, 16) + 1).toString(16)) + sh.slice(i + 1); if (!res.includes(x) && !same(x)) res.push(x); }
    return res;
  }
  const V6TYPES = [['Loopback', b => b.slice(0, 7).every(x => x === 0) && b[7] === 1], ['Link-Local', b => (b[0] & 0xffc0) === 0xfe80], ['Unique Local (privat)', b => (b[0] & 0xfe00) === 0xfc00],
    ['Multicast', b => (b[0] & 0xff00) === 0xff00], ['Global Unicast', b => (b[0] & 0xe000) === 0x2000]];
  function v6Type(b) { const t = V6TYPES.find(x => x[1](b)); return t ? t[0] : 'Sonstige'; }
  function v6Start() { const g = GAMES[5]; frame(g.h, startScreen(g, '<p>Regel 1: führende Nullen weg. Regel 2: eine Null-Folge wird zu ::, aber nur einmal.</p><button class="btn" data-lab="go">Los geht’s</button>')); G = { id: 'v6' }; }
  function v6Go() { G = { id: 'v6', score: 0, xp: 0, i: 0 }; W().innerHTML = '<div id="lbQ"></div>'; v6Next(); }
  function v6Next() {
    G.i++; G.done = false; hud(`${G.i}/10 · ${G.score} ✓`);
    const type = pick(['short', 'short', 'long', 'type']); let q, opts, ok, why;
    if (type === 'type') {
      const tb = pick([[0, 0, 0, 0, 0, 0, 0, 1], [0xfe80, 0, 0, 0, rnd(0, 0xffff), rnd(0, 0xffff), rnd(0, 0xffff), rnd(0, 0xffff)], [0xfd00 + rnd(0, 255), rnd(0, 0xffff), rnd(0, 0xffff), 0, 0, 0, 0, rnd(1, 99)],
        [0xff02, 0, 0, 0, 0, 0, 0, pick([1, 2])], [0x2001, 0xdb8, rnd(0, 0xffff), 0, 0, 0, 0, rnd(1, 99)], [0x2a02, rnd(0x100, 0xfff), rnd(0, 0xffff), 0, 0, 0, 0, rnd(1, 0xff)]]);
      q = `<span class="mono">${v6Short(tb)}</span>`; ok = v6Type(tb); opts = shuffle([ok, ...shuffle(V6TYPES.map(x => x[0]).filter(x => x !== ok)).slice(0, 2)]);
      why = { 'Loopback': '::1 ist der eigene Rechner.', 'Link-Local': 'fe80::/10 gilt nur im eigenen Segment.', 'Unique Local (privat)': 'fc00::/7 (meist fd…) ist das private Netz.', 'Multicast': 'ff00::/8 ist Multicast (ff02::1 = alle Knoten im Segment).', 'Global Unicast': '2000::/3 ist im Internet routbar (2001:db8:: ist für Beispiele reserviert).' }[ok];
      G.t = { q, opts, ok, why, ask: 'Was für eine Adresse ist das?' };
    } else {
      const b = v6Rand(), full = v6Full(b), sh = v6Short(b);
      if (type === 'short') { q = `<span class="mono sm">${full}</span>`; ok = sh; opts = shuffle([sh, ...v6Wrong(b)]); G.t = { q, opts, ok, ask: 'Welche Kurzform ist richtig?', why: `Führende Nullen weg, längste Null-Folge zu :: → <b>${sh}</b>` }; }
      else { q = `<span class="mono">${sh}</span>`; ok = full; const w1 = v6Full([...b.slice(1), 0]).replace(/^/, ''), w2 = full.replace(/:0000/, ''); opts = shuffle([...new Set([full, w1 === full ? v6Full([0, ...b.slice(0, 7)]) : w1, w2 === full ? full.replace(/0/, '1') : w2])]); G.t = { q, opts, ok, ask: 'Wie lautet die volle Schreibweise?', why: `:: füllt so viele 0000-Blöcke auf, bis es 8 Blöcke sind → <b class="mono">${full}</b>` }; }
    }
    const t = G.t;
    document.getElementById('lbQ').innerHTML = `<div class="lb-target v6">${t.q}</div><p class="lb-ask">${t.ask}</p><div class="opts lb-opts">${t.opts.map((x, i) => `<button class="opt mono sm" data-vans="${i}">${x}</button>`).join('')}</div><div id="lbFb"></div>`;
  }
  function v6Ans(i, btn) {
    if (G.done) return; G.done = true; const t = G.t, ok = t.opts[i] === t.ok;
    lp.querySelectorAll('[data-vans]').forEach(b => { b.disabled = true; if (t.opts[+b.dataset.vans] === t.ok) b.classList.add('ok'); });
    if (ok) { G.score++; G.xp += 2; flash(true); } else { btn.classList.add('bad'); flash(false); }
    document.getElementById('lbFb').innerHTML = `<p class="fb">${ok ? '<b>Richtig!</b> ' : '<b>Knapp daneben.</b> '}${t.why}</p><div class="row"><button class="btn" data-lab="vnext">${G.i >= 10 ? 'Ergebnis' : 'Weiter'}</button></div>`;
    hud(`${G.i}/10 · ${G.score} ✓`);
  }
  function v6NextOrEnd() { if (G.i >= 10) { const res = finish('v6', G.score, G.xp); W().innerHTML = endScreen('v6', 'IPv6-Kürzen', G.score, 10, res, 'v6'); hud(''); } else v6Next(); }

  /* ---------- Feedback ---------- */
  function flash(ok) { const w = W(); if (!w) return; w.classList.remove('fl-ok', 'fl-bad'); void w.offsetWidth; w.classList.add(ok ? 'fl-ok' : 'fl-bad'); if (navigator.vibrate && !ok) try { navigator.vibrate(60); } catch (e) { } }

  /* ================= Infoseite ================= */
  const CIDR = []; for (let p = 8; p <= 30; p++) CIDR.push(p);
  function infoHTML() {
    const toc = [['i-ip', 'Was ist IP?'], ['i-v4', 'IPv4'], ['i-mask', 'Maske & Präfix'], ['i-calc', 'Rechner'], ['i-sub', 'Subnetting'], ['i-teil', 'Teilnetze & VLSM'], ['i-spec', 'Besondere Adressen'], ['i-v6', 'IPv6'], ['i-proto', 'Protokolle'], ['i-num', 'Zahlensysteme'], ['i-cheat', 'Spickzettel']];
    return `<div class="lb-info">
    <div class="lb-toc">${toc.map(([id, t]) => `<a href="#${id}" data-jump="${id}">${t}</a>`).join('')}</div>

    <section id="i-ip"><span class="tag">Grundlagen</span><h2>Was ist eine IP-Adresse?</h2>
    <p>IP (Internet Protocol) sorgt dafür, dass Datenpakete beim richtigen Gerät ankommen. Es arbeitet auf <b>Schicht 3</b> des OSI-Modells, der Vermittlungsschicht. Darüber liegen TCP und UDP (Schicht 4).</p>
    <p>Eine IP-Adresse ist wie eine Postadresse: Der <b>Netzanteil</b> ist die Straße, der <b>Hostanteil</b> die Hausnummer. Jedes Gerät im Netz (ein „Host“) braucht eine eindeutige Adresse.</p>
    <div class="lb-box"><b>Privat oder öffentlich?</b> Private Adressen gelten nur im lokalen Netz und werden im Internet nicht geroutet. Die <b>öffentliche</b> Adresse bekommt dein Router vom Provider. Per <b>NAT</b> übersetzt er die privaten Adressen in seine öffentliche.</div>
    <p>Ein IP-Paket besteht aus <b>Header</b> (Absender, Ziel, TTL …) und <b>Nutzdaten</b>. Es ist höchstens 65.535 Byte groß.</p></section>

    <section id="i-v4"><span class="tag">IPv4</span><h2>32 Bit, 4 Oktette</h2>
    <p>IPv4 gibt es seit 1981 (RFC 791). Eine Adresse hat <b>32 Bit</b> = 2³² ≈ 4,3 Milliarden Adressen. Die 32 Bit werden in <b>4 Oktette à 8 Bit</b> geteilt, jedes geht von 0 bis 255.</p>
    <div class="lb-live"><label>Tipp eine IPv4-Adresse ein<input class="lb-in mono" id="iIp" value="192.168.4.20" spellcheck="false" inputmode="decimal"></label><div id="iIpOut" class="lb-octs"></div></div>
    <p>Adressen bekommt ein Gerät automatisch per <b>DHCP</b> oder du trägst sie per Hand ein. Findet ein Gerät keinen DHCP-Server, gibt es sich selbst eine Link-Local-Adresse (169.254.x.x).</p>
    <h3>Netzklassen (historisch)</h3>
    <div class="lb-tbl"><table><tr><th>Klasse</th><th>1. Oktett</th><th>Erkennung</th><th>Standard-Maske</th></tr>
    <tr><td>A</td><td>0–127</td><td>0…</td><td>255.0.0.0 (/8)</td></tr><tr><td>B</td><td>128–191</td><td>10…</td><td>255.255.0.0 (/16)</td></tr><tr><td>C</td><td>192–223</td><td>110…</td><td>255.255.255.0 (/24)</td></tr>
    <tr><td>D</td><td>224–239</td><td>1110…</td><td>Multicast</td></tr><tr><td>E</td><td>240–255</td><td>1111…</td><td>reserviert</td></tr></table></div>
    <p class="lb-small">Seit 1993 gilt <b>CIDR</b> (Classless Inter-Domain Routing): Das Präfix darf jede Länge haben. Klassen kommen in Prüfungen trotzdem vor. 127.x.x.x ist für Loopback reserviert, deshalb nutzt Klasse A praktisch 1–126.</p></section>

    <section id="i-mask"><span class="tag">Subnetzmaske</span><h2>Maske und Präfix</h2>
    <p>Die <b>Subnetzmaske</b> legt fest, welche Bits zum Netz gehören: vorne nur Einsen (Netz), hinten nur Nullen (Host). Das <b>Präfix</b> /x zählt einfach die Einsen.</p>
    <div class="lb-box mono">11111111.11111111.11111111.00000000<br>= 255.255.255.0 = /24 → 8 Hostbits</div>
    <div class="lb-formula"><div><b>Hostbits</b><span>H = 32 − Präfix</span></div><div><b>Adressen</b><span>2<sup>H</sup> = Blockgröße</span></div><div><b>Nutzbare Hosts</b><span>2<sup>H</sup> − 2</span></div><div><b>Teilnetze</b><span>2<sup>geliehene Bits</sup></span></div></div>
    <p>Minus 2, weil die erste Adresse (alle Hostbits 0) die <b>Netzadresse</b> ist und die letzte (alle Hostbits 1) die <b>Broadcast-Adresse</b>. Ausnahme: /31 für Punkt-zu-Punkt-Verbindungen, /32 für einen einzelnen Host.</p>
    <h3>CIDR-Tabelle</h3><div class="lb-tbl"><table class="lb-cidr"><tr><th>Präfix</th><th>Maske</th><th>Block</th><th>Nutzbare Hosts</th></tr>
    ${CIDR.map(p => `<tr data-pfx="${p}"${p === 24 || p === 16 ? ' class="hl"' : ''}><td>/${p}</td><td class="mono">${maskOf(p)}</td><td>${p % 8 === 0 && p < 24 ? '1 im ' + (p / 8) + '. Okt.' : de(2 ** ((32 - p) % 8 || 8)) + (p >= 24 ? '' : ' im ' + interesting(p) + '. Okt.')}</td><td>${de(hostsOf(p))}</td></tr>`).join('')}</table></div>
    <p class="lb-small">Tipp: Tipp auf eine Zeile, dann übernimmt der Rechner unten das Präfix.</p></section>

    <section id="i-calc"><span class="tag">Interaktiv</span><h2>Subnetz-Rechner</h2>
    <p>Gib eine Adresse mit Präfix oder Maske ein, z. B. <span class="mono">172.16.77.9/21</span> oder <span class="mono">10.20.100.1 255.255.240.0</span>.</p>
    <div class="lb-live"><input class="lb-in mono" id="iCalc" value="192.168.1.100/26" spellcheck="false"><div id="iCalcOut"></div></div></section>

    <section id="i-sub"><span class="tag">Subnetting</span><h2>Der Blocktrick in 4 Schritten</h2>
    <ol class="lb-steps lg"><li><b>Maske</b> aus dem Präfix bilden und das „interessante“ Oktett finden (weder 255 noch 0).</li><li><b>Blockgröße</b> = 256 − Maskenwert in diesem Oktett.</li><li><b>Netzadresse</b> = größtes Vielfaches der Blockgröße, das nicht über dem IP-Wert liegt. Rechts davon: 0.</li><li><b>Broadcast</b> = nächstes Netz − 1. Rechts davon: 255. Hosts liegen dazwischen.</li></ol>
    <div class="lb-ex"><b>Beispiel 1:</b> 192.168.10.200/28 → Maske 255.255.255.240 → Block 16 → 192 ≤ 200 &lt; 208 → Netz <b>192.168.10.192</b>, Broadcast <b>192.168.10.207</b>, Hosts .193 bis .206, <b>14</b> nutzbar.</div>
    <div class="lb-ex"><b>Beispiel 2:</b> 172.16.77.9/21 → Maske 255.255.248.0 → 3. Oktett, Block 8 → 72 ≤ 77 &lt; 80 → Netz <b>172.16.72.0</b>, Broadcast <b>172.16.79.255</b>, Hosts 172.16.72.1 bis 172.16.79.254, <b>2.046</b> nutzbar.</div>
    <div class="lb-ex"><b>Beispiel 3:</b> 10.77.130.5/12 → Maske 255.240.0.0 → 2. Oktett, Block 16 → 64 ≤ 77 &lt; 80 → Netz <b>10.64.0.0</b>, Broadcast <b>10.79.255.255</b>, <b>1.048.574</b> nutzbar.</div>
    <button class="btn" data-lab="subnet">🧩 Jetzt im Subnetz-Sprint üben</button></section>

    <section id="i-teil"><span class="tag">Teilnetze</span><h2>Gleich groß, VLSM, Zusammenfassen</h2>
    <h3>Gleich große Teilnetze</h3><p>Für n Teilnetze leihst du dir Bits vom Hostanteil: 2<sup>Bits</sup> ≥ n. Neues Präfix = altes + geliehene Bits.</p>
    <div class="lb-ex">192.168.77.0/24 in 4 Teile → 2 Bit → <b>/26</b>: .0–.63, .64–.127, .128–.191, .192–.255 (je 62 Hosts).<br>„Mindestens 5“ aus 192.168.64.0/24 → 3 Bit → /27 = 8 Netze, die ersten 5 vergeben, 3 als <b>Reserve</b>.</div>
    <h3>Teilnetz Nr. k</h3><p>Start = Basisadresse + (k − 1) · Blockgröße. Beispiel: 10.0.0.0/22 in /27 zerlegt, Nr. 13 → 12 · 32 = 384 = 1 · 256 + 128 → <b>10.0.1.128/27</b>.</p>
    <h3>VLSM: jedes Netz so groß wie nötig</h3><ol class="lb-steps"><li>Nach Hostbedarf <b>absteigend sortieren</b> (bei Gleichstand: Reihenfolge der Tabelle).</li><li>Bedarf <b>+ 2</b> (Netz und Broadcast), bei Wachstum vorher z. B. + 20 % aufrunden.</li><li>Auf die nächste <b>Zweierpotenz</b> aufrunden → Präfix.</li><li><b>Lückenlos</b> ab der niedrigsten Adresse vergeben, Rest als Reserve-Blöcke eintragen.</li></ol>
    <div class="lb-ex">Beispiel in 172.16.40.0/23: 180 Hosts → 182 → 256 → /24 = 172.16.40.0/24. Danach 20 Hosts → 22 → 32 → /27 = 172.16.41.0/27 …</div>
    <h3>Routen zusammenfassen</h3><p>Kleinstes Netz, das alle enthält: erste und letzte Adresse nehmen und die gemeinsamen Anfangsbits zählen. 172.16.12.0/24 bis 172.16.15.0/24 → <b>172.16.12.0/22</b>.</p>
    <h3>Überlappung prüfen</h3><p>Liegt die Netzadresse des späteren Netzes vor (oder auf) dem Broadcast des früheren, gibt es gemeinsame Adressen. 10.0.0.0/21 (bis 10.0.7.255) und 10.0.6.0/23 → <b>überlappt</b>. 10.1.1.0/25 (bis .127) und 10.1.1.128/26 → <b>überlappt nicht</b>.</p></section>

    <section id="i-spec"><span class="tag">Merken</span><h2>Besondere IPv4-Adressen</h2>
    <div class="lb-tbl"><table><tr><th>Bereich</th><th>Bedeutung</th></tr><tr><td class="mono">10.0.0.0/8</td><td>privat</td></tr><tr><td class="mono">172.16.0.0/12</td><td>privat (172.16.0.0 bis 172.31.255.255)</td></tr><tr><td class="mono">192.168.0.0/16</td><td>privat</td></tr>
    <tr><td class="mono">127.0.0.0/8</td><td>Loopback (127.0.0.1 = du selbst)</td></tr><tr><td class="mono">169.254.0.0/16</td><td>Link-Local / APIPA (kein DHCP erreicht)</td></tr><tr><td class="mono">100.64.0.0/10</td><td>Carrier-Grade-NAT beim Provider</td></tr>
    <tr><td class="mono">0.0.0.0</td><td>„diese Adresse“ / Standardroute 0.0.0.0/0</td></tr><tr><td class="mono">255.255.255.255</td><td>Broadcast ins lokale Netz</td></tr><tr><td class="mono">224.0.0.0/4</td><td>Multicast</td></tr></table></div></section>

    <section id="i-v6"><span class="tag">IPv6</span><h2>IPv6: 128 Bit in Hex</h2>
    <p>IPv6 (1998, RFC 2460, heute RFC 8200) löst die Adressknappheit: <b>128 Bit</b> = 2¹²⁸ ≈ 3,4 · 10³⁸ Adressen. Geschrieben als <b>8 Blöcke à 16 Bit</b> in Hexadezimal, getrennt durch Doppelpunkte. Eine Hex-Ziffer = 4 Bit.</p>
    <div class="lb-box mono">2001:0db8:85a3:0000:0000:8a2e:0370:7334/64<br><span style="color:var(--water)">Netzpräfix (64 Bit)</span> · <span style="color:var(--ok)">Interface-ID (64 Bit)</span></div>
    <p>Statt Subnetzmaske gibt es nur das <b>Präfix</b>. Standard ist <b>/64</b>. Netze bei /64: 2⁶⁴ ≈ 1,8 · 10¹⁹, Adressen pro Netz ebenfalls 2⁶⁴. Es gibt <b>keinen Broadcast</b> mehr, sondern Multicast.</p>
    <h3>Kürzen: 2 Regeln</h3><ol class="lb-steps"><li>Führende Nullen in jedem Block weglassen: 0db8 → db8, 0000 → 0.</li><li>Eine Folge von Null-Blöcken wird zu <b>::</b>, aber <b>nur einmal</b> pro Adresse (die längste, bei Gleichstand die erste).</li></ol>
    <div class="lb-live"><label>Probier’s aus: IPv6-Adresse eintippen (lang oder kurz)<input class="lb-in mono" id="iV6" value="2001:0db8:0000:0000:0000:0000:0000:0001" spellcheck="false" autocapitalize="off"></label><div id="iV6Out"></div></div>
    <h3>Adresstypen</h3><div class="lb-tbl"><table><tr><th>Präfix</th><th>Typ</th></tr><tr><td class="mono">::1</td><td>Loopback</td></tr><tr><td class="mono">fe80::/10</td><td>Link-Local (jedes Interface, nur lokal)</td></tr><tr><td class="mono">2000::/3</td><td>Global Unicast (Internet)</td></tr><tr><td class="mono">fc00::/7 (fd…)</td><td>Unique Local, „privat“</td></tr><tr><td class="mono">ff00::/8</td><td>Multicast</td></tr><tr><td class="mono">2001:db8::/32</td><td>nur für Doku und Beispiele</td></tr></table></div>
    <h3>IPv4 vs. IPv6</h3><div class="lb-tbl"><table><tr><th></th><th>IPv4</th><th>IPv6</th></tr><tr><td>Länge</td><td>32 Bit</td><td>128 Bit</td></tr><tr><td>Schreibweise</td><td>dezimal, Punkte</td><td>hex, Doppelpunkte</td></tr><tr><td>Netzanteil</td><td>Maske oder Präfix</td><td>nur Präfix</td></tr><tr><td>Broadcast</td><td>ja</td><td>nein (Multicast)</td></tr><tr><td>Autokonfig</td><td>DHCP</td><td>SLAAC (oder DHCPv6)</td></tr><tr><td>MAC finden</td><td>ARP</td><td>NDP</td></tr><tr><td>Header</td><td>20–60 Byte, TTL</td><td>fest 40 Byte, Hop Limit</td></tr></table></div></section>

    <section id="i-proto"><span class="tag">Protokolle</span><h2>Wer macht was?</h2>
    <div class="lb-tbl"><table><tr><th>Protokoll</th><th>IP</th><th>Aufgabe</th></tr>
    <tr><td><b>DHCP</b></td><td>v4</td><td>verteilt IP, Maske, Gateway, DNS automatisch (Discover, Offer, Request, Ack)</td></tr>
    <tr><td><b>NAT</b></td><td>v4</td><td>tauscht private gegen öffentliche Adresse am Router</td></tr>
    <tr><td><b>ARP</b></td><td>v4</td><td>findet zur IP-Adresse die MAC-Adresse</td></tr>
    <tr><td><b>NDP</b></td><td>v6</td><td>findet Nachbarn und Router, prüft Erreichbarkeit (ersetzt ARP)</td></tr>
    <tr><td><b>SLAAC</b></td><td>v6</td><td>Gerät baut sich aus dem Router-Präfix selbst eine Adresse</td></tr>
    <tr><td><b>DAD</b></td><td>v6</td><td>prüft, ob die Adresse schon vergeben ist</td></tr>
    <tr><td><b>IPsec</b></td><td>v4/v6</td><td>verschlüsselt und authentifiziert IP-Verkehr (z. B. VPN)</td></tr>
    <tr><td><b>TCP</b></td><td>beide</td><td>verbindungsorientiert, Drei-Wege-Handshake (SYN, SYN-ACK, ACK), zuverlässig: E-Mail, Web, Backups</td></tr>
    <tr><td><b>UDP</b></td><td>beide</td><td>verbindungslos, schnell: Streaming, Gaming, VoIP, DNS</td></tr></table></div>
    <p class="lb-small">TTL (IPv4) bzw. Hop Limit (IPv6) wird von jedem Router um 1 verringert. Bei 0 wird das Paket verworfen, damit es nicht ewig kreist.</p></section>

    <section id="i-num"><span class="tag">Zahlensysteme</span><h2>Binär, Dezimal, Hex</h2>
    <div class="lb-tbl"><table class="lb-pow"><tr>${[128, 64, 32, 16, 8, 4, 2, 1].map(x => `<th>${x}</th>`).join('')}</tr><tr>${[2 ** 7, 2 ** 6, 2 ** 5, 2 ** 4, 2 ** 3, 2 ** 2, 2, 1].map((x, i) => `<td>2<sup>${7 - i}</sup></td>`).join('')}</tr></table></div>
    <p><b>Binär → Dezimal:</b> Stellenwerte der Einsen addieren. <b>Dezimal → Binär:</b> von links die Stellenwerte abziehen. <b>Hex ↔ Binär:</b> jede Hex-Ziffer = 4 Bit. <b>Hex → Dezimal:</b> Ziffer × 16<sup>Stelle</sup>.</p>
    <div class="lb-live"><div class="lb-conv"><label>Dezimal<input class="lb-in mono" id="cD" value="192" inputmode="numeric"></label><label>Binär<input class="lb-in mono" id="cB" value="1100 0000" inputmode="numeric"></label><label>Hex<input class="lb-in mono" id="cH" value="C0" autocapitalize="characters"></label></div><p class="lb-small" id="cWhy"></p></div>
    <div class="lb-tbl"><table class="lb-hex"><tr><th>Hex</th>${[...Array(16).keys()].map(i => `<td><b>${hex(i)}</b></td>`).join('')}</tr><tr><th>Dez</th>${[...Array(16).keys()].map(i => `<td>${i}</td>`).join('')}</tr><tr><th>Bin</th>${[...Array(16).keys()].map(i => `<td class="mono">${bin(i, 4)}</td>`).join('')}</tr></table></div>
    <div class="row"><button class="btn" data-lab="bits">🎛️ Bit-Flip</button><button class="btn ghost" data-lab="blitz">⚡ Zahlen-Blitz</button></div></section>

    <section id="i-cheat"><span class="tag">Spickzettel</span><h2>Die Formeln auf einen Blick</h2>
    <div class="lb-formula"><div><b>IPv4-Hosts</b><span>2<sup>32 − Präfix</sup> − 2</span></div><div><b>Blockgröße</b><span>256 − Maskenwert</span></div><div><b>Teilnetze</b><span>2<sup>geliehene Bits</sup></span></div><div><b>Broadcast</b><span>nächstes Netz − 1</span></div><div><b>IPv6-Hostbits</b><span>128 − Präfix</span></div><div><b>Magische Zahlen</b><span>128 192 224 240 248 252 254 255</span></div></div>
    <div class="row"><button class="btn" data-act="run" data-m="ip">❓ IP-Quiz starten</button><button class="btn ghost" data-lab="home">🎮 Zu den Spielen</button></div></section>
    </div>`;
  }
  function openInfo() {
    G = null; stopTimer();
    frame('IP & Subnetting: Infoseite', infoHTML());
    lp.dataset.mode = 'info';
    infoIp(); infoCalc(); infoV6(); convFrom('d');
    A.ev('learn_open', { topic: 'ip-info' });
  }
  function infoIp() {
    const v = (document.getElementById('iIp') || {}).value, o = document.getElementById('iIpOut'); if (!o) return;
    const n = ip2n(v);
    o.innerHTML = n === null ? '<p class="lb-small">Vier Zahlen von 0 bis 255, getrennt durch Punkte.</p>' : n2ip(n).split('.').map((x, i) => `<div><b>${x}</b><span class="mono">${bin(+x, 8)}</span><small>Oktett ${i + 1}</small></div>`).join('');
  }
  function parseCalc(s) {
    s = String(s).trim().replace(/\s+/g, ' ');
    let m = s.match(/^([\d.]+)\s*\/\s*(\d{1,2})$/); if (m) { const n = ip2n(m[1]), p = +m[2]; return n === null || p < 1 || p > 32 ? null : { n, p }; }
    m = s.match(/^([\d.]+)\s+([\d.]+)$/); if (m) { const n = ip2n(m[1]), p = pfxOfMask(m[2]); return n === null || p === null ? null : { n, p }; }
    return null;
  }
  function infoCalc() {
    const inp = document.getElementById('iCalc'), o = document.getElementById('iCalcOut'); if (!inp || !o) return;
    const c = parseCalc(inp.value);
    if (!c) { o.innerHTML = '<p class="lb-small">Format: 192.168.1.100/26 oder 192.168.1.100 255.255.255.192</p>'; return; }
    const { n, p } = c, net = netOf(n, p), bc = net + blk(p) - 1, b = bin(n, 32), f = n2ip(n).split('.')[0];
    const cls = +f < 128 ? 'A' : +f < 192 ? 'B' : +f < 224 ? 'C' : +f < 240 ? 'D' : 'E';
    const priv = (n >= ip2n('10.0.0.0') && n <= ip2n('10.255.255.255')) || (n >= ip2n('172.16.0.0') && n <= ip2n('172.31.255.255')) || (n >= ip2n('192.168.0.0') && n <= ip2n('192.168.255.255'));
    const special = +f === 127 ? 'Loopback' : n >= ip2n('169.254.0.0') && n <= ip2n('169.254.255.255') ? 'Link-Local (APIPA)' : priv ? 'privat (RFC 1918)' : +f >= 224 ? 'Multicast/reserviert' : 'öffentlich';
    const bits = b.split('').map((x, i) => `${i && i % 8 === 0 ? '<i>.</i>' : ''}<span class="${i < p ? 'n' : 'h'}">${x}</span>`).join('');
    const role = n === net && p < 31 ? ' · ⚠️ das ist die Netzadresse' : n === bc && p < 31 ? ' · ⚠️ das ist die Broadcast-Adresse' : '';
    o.innerHTML = `<div class="lb-bin mono">${bits}</div><p class="lb-small"><span class="lb-dot n"></span>Netzanteil ${p} Bit · <span class="lb-dot h"></span>Hostanteil ${32 - p} Bit${role}</p>
    <div class="lb-res">${[['Netzadresse', n2ip(net)], ['Broadcast', p >= 31 ? '–' : n2ip(bc)], ['Erster Host', p >= 31 ? n2ip(net) : n2ip(net + 1)], ['Letzter Host', p >= 31 ? n2ip(bc) : n2ip(bc - 1)], ['Maske', maskOf(p) + ' (/' + p + ')'], ['Blockgröße', de(blk(p))], ['Nutzbare Hosts', p === 32 ? '1' : p === 31 ? '2 (Punkt-zu-Punkt)' : de(hostsOf(p))], ['Art', special + ' · Klasse ' + cls]].map(([k, v]) => `<div><small>${k}</small><b class="mono">${v}</b></div>`).join('')}</div>
    ${p < 31 ? stepsFor(n, p) : ''}`;
  }
  function infoV6() {
    const inp = document.getElementById('iV6'), o = document.getElementById('iV6Out'); if (!inp || !o) return;
    const raw = inp.value.trim(), b = v6Parse(raw);
    if (!b) { o.innerHTML = `<p class="lb-sol bad" style="margin-top:8px">${(raw.match(/::/g) || []).length > 1 ? 'Ungültig: <b>::</b> darf nur einmal vorkommen.' : 'Keine gültige IPv6-Adresse. 8 Blöcke à max. 4 Hex-Ziffern (0–9, a–f).'}</p>`; return; }
    o.innerHTML = `<div class="lb-res"><div><small>Kurz</small><b class="mono">${v6Short(b)}</b></div><div><small>Voll ausgeschrieben</small><b class="mono">${v6Full(b)}</b></div><div><small>Typ</small><b>${v6Type(b)}</b></div></div>`;
  }
  function convFrom(k) {
    const d = document.getElementById('cD'), bI = document.getElementById('cB'), h = document.getElementById('cH'), w = document.getElementById('cWhy'); if (!d) return;
    const src = { d, b: bI, h }[k], v = parseAns(k, src.value);
    [d, bI, h].forEach(x => x.classList.remove('bad'));
    if (v === null || v > 0xffffffff) { if (src.value.trim()) src.classList.add('bad'); w.textContent = ''; return; }
    if (k !== 'd') d.value = v; if (k !== 'b') bI.value = nib(bin(v, Math.max(8, Math.ceil(v.toString(2).length / 4) * 4))); if (k !== 'h') h.value = hex(v);
    w.innerHTML = v <= 0xffff ? explainConv(k === 'b' ? 'b' : k === 'h' ? 'h' : 'd', k === 'd' ? 'b' : 'd', v, Math.max(8, Math.ceil(v.toString(2).length / 4) * 4)) : '';
  }

  /* ---------- Einstieg & Events ---------- */
  const STARTS = { bits: bitsStart, blitz: blitzStart, rechnen: rechnenStart, maske: maskeStart, subnet: subnetStart, v6: v6Start };
  const EXTRA_IP = []; // Spiele aus Plugins, die im IP-Tab erscheinen (ipTab: true)
  function open(id) {
    stopTimer();
    if (id === 'info') { A.st().labTab = 'ip'; return openInfo(); }
    if (id === 'home') { A.closeLP(); A.showTab('ueben'); return; }
    let f = STARTS[id]; if (f) A.st().labTab = 'ip';
    if (!f) for (const p of PLUG) if (p.starts && p.starts[id]) { f = p.starts[id]; const g = plugGame(id); if (g && !g.ipTab) { A.st().labTab = p.id; } else if (g && g.ipTab) A.st().labTab = 'ip'; break; }
    if (f) { f(); A.ev('game_open', { game: id }); }
  }
  const plugDo = (fn, e, t) => { for (const p of PLUG) if (p[fn] && p[fn](e, t)) return true; return false; };
  function onClick(e) {
    const t = e.target;
    const jump = t.closest('[data-jump]'); if (jump) { e.preventDefault(); const s = document.getElementById(jump.dataset.jump); if (s) lp.scrollTo({ top: s.offsetTop - 70, behavior: 'smooth' }); return; }
    const row = t.closest('[data-pfx]'); if (row) { const i = document.getElementById('iCalc'); if (i) { const c = parseCalc(i.value); i.value = n2ip(c ? c.n : ip2n('192.168.1.100')) + '/' + row.dataset.pfx; infoCalc(); const s = document.getElementById('i-calc'); lp.scrollTo({ top: s.offsetTop - 70, behavior: 'smooth' }); } return; }
    const bit = t.closest('[data-bit]'); if (bit) return bitsFlip(+bit.dataset.bit);
    const ba = t.closest('[data-bans]'); if (ba) return blitzAns(+ba.dataset.bans, ba);
    const ma = t.closest('[data-mans]'); if (ma) return maskeAns(+ma.dataset.mans, ma);
    const va = t.closest('[data-vans]'); if (va) return v6Ans(+va.dataset.vans, va);
    const yn = t.closest('[data-yn]'); if (yn) return subnetYN(yn.dataset.yn);
    const lv = t.closest('[data-slvl]'); if (lv) return subnetGo(+lv.dataset.slvl);
    const bm = t.closest('[data-bmode]'); if (bm) { G.mode = bm.dataset.bmode; A.st().blitzMode = G.mode; A.persist(); lp.querySelectorAll('[data-bmode]').forEach(x => x.setAttribute('aria-pressed', x === bm)); return; }
    const rm = t.closest('[data-rmode]'); if (rm) { G.mode = rm.dataset.rmode; A.st().rechMode = G.mode; A.persist(); lp.querySelectorAll('[data-rmode]').forEach(x => x.setAttribute('aria-pressed', x === rm)); return; }
    if (plugDo('onClick', e, t)) return;
    const b = t.closest('[data-lab]'); if (!b) return;
    const a = b.dataset.lab;
    if (a === 'go') { const own = { bits: bitsGo, blitz: blitzGo, rechnen: rechnenGo, maske: maskeGo, v6: v6Go }[G && G.id]; if (own) return own(); for (const p of PLUG) if (G && p.go && p.go[G.id]) return p.go[G.id](); return; }
    if (a === 'bskip') { if (timer) bitsNext(); return; }
    if (a === 'next') return rechnenNextOrEnd();
    if (a === 'snext') return subnetNextOrEnd();
    if (a === 'vnext') return v6NextOrEnd();
    open(a);
  }
  function onSubmit(e) {
    if (plugDo('onSubmit', e)) return;
    if (e.target.id !== 'lbF') return; e.preventDefault();
    if (G && G.id === 'rechnen') rechnenCheck(); else if (G && G.id === 'subnet') subnetCheck();
  }
  function onInput(e) {
    if (plugDo('onInput', e)) return;
    const id = e.target.id;
    if (id === 'iIp') infoIp(); else if (id === 'iCalc') infoCalc(); else if (id === 'iV6') infoV6();
    else if (id === 'cD') convFrom('d'); else if (id === 'cB') convFrom('b'); else if (id === 'cH') convFrom('h');
  }
  function onKey(e) {
    if (!G || !alive() || e.target.matches('input')) return;
    if (plugDo('onKey', e)) return;
    if (G.id === 'bits' && timer && /^[1-8]$/.test(e.key)) { bitsFlip(8 - +e.key); e.preventDefault(); }
    if ((G.id === 'blitz' || G.id === 'maske') && timer && /^[1-4]$/.test(e.key)) { const btn = lp.querySelectorAll('.lb-opts .opt')[+e.key - 1]; if (btn) btn.click(); e.preventDefault(); }
    if (e.key === 'Enter') { const n = lp.querySelector('[data-lab="next"],[data-lab="snext"],[data-lab="vnext"],[data-lab="go"]'); if (n && e.target === document.body) { n.click(); e.preventDefault(); } }
  }

  function init(api) {
    A = api; lp = document.getElementById('lp'); panel = document.getElementById('panel');
    lp.addEventListener('click', onClick); lp.addEventListener('submit', onSubmit); lp.addEventListener('input', onInput); document.addEventListener('keydown', onKey);
    panel.addEventListener('click', e => {
      const tb = e.target.closest('[data-labtab]'); if (tb) { e.preventDefault(); A.st().labTab = tb.dataset.labtab; A.persist(); panel.innerHTML = panelHTML(); panel.scrollTop = 0; return; }
      const b = e.target.closest('[data-lab]'); if (b) { e.preventDefault(); open(b.dataset.lab); }
    });
    const css = document.createElement('style'); css.textContent = CSS + PLUG.map(p => p.css || '').join('\n'); document.head.appendChild(css);
    PLUG.forEach(p => p.init && p.init(kit));
  }

  const CSS = `
.lb-hero{display:grid;grid-template-columns:48px minmax(0,1fr);gap:12px;align-items:center;width:100%;text-align:left;border:0;border-radius:20px;padding:14px;margin-top:12px;cursor:pointer;font:inherit;background:var(--cu);color:#fff7ef}
.lb-hero.q{background:var(--volt);color:#16181b}.lb-hero span{font-size:34px;text-align:center}.lb-hero b{display:block;font-size:18px;font-weight:850;line-height:1.2}.lb-hero small{display:block;font-size:14px;opacity:.85;margin-top:3px}
.lb-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
.lb-game{position:relative;text-align:left;border:2px solid var(--line);background:transparent;color:inherit;border-radius:18px;padding:12px;cursor:pointer;font:inherit;display:flex;flex-direction:column;gap:3px;min-height:150px}
.lb-game .e{font-size:30px}.lb-game i{font-style:normal;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:var(--mute)}.lb-game b{font-size:17px;font-weight:850;line-height:1.15}
.lb-game small{font-size:13px;color:var(--mute);line-height:1.3;flex:1}.lb-game em{font-style:normal;font-size:12px;font-weight:750;color:var(--ok)}
.lb-note{font-size:13px;color:var(--mute);margin:10px 2px 0}
.tabs button[data-f=ueben]{position:relative}
.lb-tabs{display:flex;gap:6px;margin:0 0 14px;padding:4px;border-radius:99px;background:rgb(128 128 128/.14)}.lb-tabs button{flex:1;border:0;background:transparent;color:inherit;font:inherit;font-weight:800;font-size:14px;padding:9px 6px;border-radius:99px;cursor:pointer;min-height:40px}.lb-tabs button[aria-selected=true]{background:var(--ink);color:var(--bg)}
.lb-hud{margin-left:auto;font-weight:800;font-size:14px;white-space:nowrap}
.lb-wrap{padding:16px 16px 60px;max-width:560px;margin:0 auto}
.lb-wrap.fl-ok{animation:lbok .35s}.lb-wrap.fl-bad{animation:lbbad .35s}
@keyframes lbok{30%{background:rgb(19 145 74/.18)}}@keyframes lbbad{20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-3px)}30%{background:rgb(215 38 61/.15)}}
.lb-start,.lb-end{text-align:center;padding-top:16px}.lb-big{font-size:72px;line-height:1}.lb-start h2{margin:8px 0}.lb-start .btn,.lb-end .btn{background:var(--ink);color:var(--bg);margin:6px}.lb-end .btn.ghost{background:transparent;color:inherit}
.lb-rec{color:var(--mute);font-size:14px}.lb-xp{font-weight:850;font-size:18px;color:var(--ok)}
.lb-end .row,.lb-start .row{justify-content:center}
.lb-wrap .btn{background:var(--ink);color:var(--bg)}.lb-wrap .btn.ghost{background:transparent;color:inherit}
.lb-chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:12px 0 18px}
.lb-chip{border:2px solid var(--line);background:transparent;color:inherit;border-radius:99px;padding:8px 14px;font:inherit;font-weight:750;font-size:14px;cursor:pointer;min-height:40px}
.lb-chip[aria-pressed=true]{background:var(--volt);border-color:var(--volt);color:#16181b}
.lb-levels{display:grid;gap:10px;text-align:left;margin-top:12px}
.lb-lvl{border:2px solid var(--line);background:transparent;color:inherit;border-radius:16px;padding:12px 14px;font:inherit;cursor:pointer;text-align:left}
.lb-lvl b{display:block;font-size:17px}.lb-lvl small{display:block;color:var(--mute)}.lb-lvl em{font-style:normal;font-size:13px;font-weight:750;color:var(--ok)}
.lb-time{height:8px;border-radius:99px;background:var(--line);overflow:hidden;margin-bottom:10px}.lb-time span{display:block;height:100%;width:100%;background:var(--volt);transition:width .2s linear}
.lb-ask{text-align:center;color:var(--mute);margin:10px 0 4px;font-weight:650}
.lb-target{text-align:center;font-size:64px;font-weight:900;line-height:1.1;font-variant-numeric:tabular-nums;margin:4px 0 8px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;word-break:break-all}
.lb-target.sm{font-size:40px}.lb-target small{display:block;font-size:13px;font-weight:700;color:var(--mute);font-family:inherit;text-transform:uppercase;letter-spacing:.06em}
.lb-target.v6{font-size:20px;padding:12px;border:2px solid var(--line);border-radius:14px}
.lb-bits{display:grid;grid-template-columns:repeat(8,1fr);gap:5px;margin:14px 0}
.lb-bit{border:2px solid var(--line);border-radius:12px;background:transparent;color:inherit;padding:10px 0 6px;cursor:pointer;font:inherit;display:flex;flex-direction:column;align-items:center;min-height:68px}
.lb-bit b{font-size:26px;font-family:ui-monospace,monospace}.lb-bit small{font-size:11px;color:var(--mute);font-weight:700}
.lb-bit.on{background:var(--volt);border-color:var(--volt);color:#16181b}.lb-bit.on small{color:#4d4421}
.lb-sum{text-align:center;font-size:28px;font-weight:850;font-variant-numeric:tabular-nums}.lb-sum span{font-size:15px;color:var(--mute);font-weight:650}.lb-sum.ok{color:var(--ok)}
.lb-opts .opt{border-color:var(--line);text-align:center}.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}.opt.sm{font-size:14px;word-break:break-all}
.lb-opts .opt:not(:disabled):hover{border-color:currentColor}
.lb-form{display:grid;gap:10px;margin:12px 0}.lb-form label{display:grid;gap:4px;font-size:14px;font-weight:700;color:var(--mute)}
.lb-in{width:100%;box-sizing:border-box;font-size:20px;padding:10px 12px;border-radius:12px;border:2px solid var(--line);background:transparent;color:var(--ink);min-height:48px}
.lb-in:focus{border-color:var(--water);outline:none}.lb-in.ok{border-color:var(--ok);background:rgb(19 145 74/.12)}.lb-in.bad{border-color:var(--bad);background:rgb(215 38 61/.1)}
.lb-sn{grid-template-columns:1fr 1fr}.lb-sn .lb-in{font-size:16px;padding:10px 8px}.lb-sn label:last-of-type{grid-column:1/-1}.lb-sn .btn{grid-column:1/-1}
.lb-right{display:block;color:var(--ok);font-weight:800;font-size:15px;font-family:ui-monospace,monospace}
.lb-task{font-size:19px;font-weight:650;line-height:1.45;margin:6px 0 4px}
.lb-sol{border-radius:16px;padding:12px 14px;margin:12px 0}.lb-sol.ok{background:rgb(19 145 74/.14)}.lb-sol.bad{background:rgb(215 38 61/.1)}.lb-sol p{margin:6px 0 0}
.lb-steps{margin:8px 0 0;padding-left:22px;display:grid;gap:4px}.lb-steps.lg{gap:8px;font-size:16px}
.lb-yn{justify-content:center}.lb-yn .btn{min-width:120px}.lb-yn .btn.ok{background:var(--ok);color:#fff}.lb-yn .btn.bad{background:var(--bad);color:#fff}
.lb-link{border:0;background:none;color:var(--water);font:inherit;font-weight:800;text-decoration:underline;cursor:pointer;padding:0}
.lb-info section{padding:18px 0 6px;border-bottom:1px solid var(--line)}.lb-info h2{margin:8px 0 10px;font-size:26px}.lb-info h3{margin:18px 0 6px;font-size:18px}.lb-info p{line-height:1.55}
.lb-toc{position:sticky;top:calc(58px + env(safe-area-inset-top));z-index:2;display:flex;gap:6px;overflow-x:auto;padding:8px 0;background:var(--bg);scrollbar-width:none}.lb-toc::-webkit-scrollbar{display:none}
.lb-toc a{flex:none;font-size:13px;font-weight:750;padding:6px 12px;border-radius:99px;border:1px solid var(--line);color:inherit;text-decoration:none}
.lb-box{border-radius:14px;padding:12px 14px;background:rgb(128 128 128/.12);margin:10px 0;line-height:1.5;word-break:break-word}
.lb-ex{border-left:4px solid var(--volt);padding:8px 12px;margin:10px 0;background:rgb(255 210 63/.1);border-radius:0 12px 12px 0;line-height:1.5}
.lb-small{font-size:14px;color:var(--mute)}
.lb-tbl{overflow-x:auto;margin:10px 0}.lb-tbl table{border-collapse:collapse;width:100%;font-size:14px}.lb-tbl th,.lb-tbl td{border-bottom:1px solid var(--line);padding:7px 8px;text-align:left;vertical-align:top}
.lb-tbl th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--mute)}.lb-cidr tr[data-pfx]{cursor:pointer}.lb-cidr tr.hl td{font-weight:800}.lb-cidr tr[data-pfx]:hover td{background:rgb(255 210 63/.15)}
.lb-pow th,.lb-pow td,.lb-hex td,.lb-hex th{text-align:center;padding:6px 4px}.lb-hex td{font-size:13px}
.lb-formula{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0}.lb-formula div{border:2px solid var(--line);border-radius:14px;padding:10px}.lb-formula b{display:block;font-size:13px;color:var(--mute)}.lb-formula span{font-size:18px;font-weight:850}
.lb-live{border:2px dashed var(--volt);border-radius:16px;padding:12px;margin:12px 0}.lb-live label{display:grid;gap:6px;font-size:14px;font-weight:700;color:var(--mute)}
.lb-octs{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:10px}.lb-octs div{text-align:center;border-radius:12px;background:rgb(128 128 128/.12);padding:8px 2px}.lb-octs b{display:block;font-size:22px}.lb-octs span{font-size:12px;letter-spacing:.02em}.lb-octs small{display:block;font-size:11px;color:var(--mute)}
.lb-bin{font-size:15px;letter-spacing:.02em;margin:12px 0 4px;word-break:break-all;line-height:1.6}.lb-bin .n{color:var(--water);font-weight:800}.lb-bin .h{color:var(--ok);font-weight:800}.lb-bin i{font-style:normal;color:var(--mute)}
.lb-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin:0 4px 0 6px;vertical-align:middle}.lb-dot.n{background:var(--water)}.lb-dot.h{background:var(--ok)}
.lb-res{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0}.lb-res div{border-radius:12px;background:rgb(128 128 128/.12);padding:8px 10px;min-width:0}.lb-res small{display:block;font-size:12px;color:var(--mute);font-weight:700}.lb-res b{font-size:15px;word-break:break-all}
.lb-conv{display:grid;gap:8px}
@media(max-width:400px){.tabs button{padding:8px 6px;font-size:14px}.lb-target{font-size:52px}.lb-target.sm{font-size:32px}.lb-bit b{font-size:22px}}
`;

  /* Baukasten für weitere Labs */
  const kit = {
    get A() { return A; }, get lp() { return lp; }, setG: g => { G = g; }, getG: () => G, timerOn: () => !!timer,
    frame, W, hud, startTimer, stopTimer, alive, startScreen, endScreen, finish, flash, bestLabel, best,
    rnd, pick, shuffle, esc, de, XP_CAP, open
  };
  function register(p) { PLUG.push(p); (p.GAMES || []).filter(g => g.ipTab).forEach(g => EXTRA_IP.push(g)); }
  window.LAB = { init, open, panelHTML, GAMES, register, kit, _t: { ip2n, n2ip, mkCalc, v6Short, v6Parse, v6Full, parseCalc, pfxOfMask, explainConv, subnetTask, maskeTask, blitzTask, v6Wrong, v6Rand } };
})();
