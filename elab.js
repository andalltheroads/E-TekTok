/* E-TekTok E-Technik-Lab: Infoseite E-Technik & Sperrfach mit Rechnern + Lernspiele
 * (Ohm-Blitz, Schaltungs-Knacker, Leitungs-Check, Abschalt-Check, Sperrfach-Blitz) und für den IP-Tab den OSI-&-Ports-Blitz.
 * Hängt sich per LAB.register() an lab.js an und nutzt dessen Baukasten (LAB.kit). Rekorde und XP wie im IP-Lab nur lokal.
 * Rechengrundlagen: U0 = 230 V, Drehstrom 400 V, κ(Cu) = 56 m/(Ω·mm²), Ia = 5 · In (B) bzw. 10 · In (C) bzw. 20 · In (D),
 * Spannungsfall max. 3 % (DIN 18015-1), Iz nach IEC 60364-5-52 / DIN VDE 0298-4 (PVC, Cu, 30 °C). */
(function () {
  'use strict';
  if (!window.LAB || !LAB.register) return;
  let K = null; // LAB.kit
  const A = () => K.A, lp = () => K.lp, G = () => K.getG();

  /* ---------- Helfer ---------- */
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };
  const esc = t => String(t).replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
  const sig = (n, k = 3) => { if (!isFinite(n) || n === 0) return n; const d = Math.ceil(Math.log10(Math.abs(n))); const f = 10 ** (k - d); return Math.round(n * f) / f; };
  const fmt = (n, d = 2) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 });
  const nb = s => String(s).replace(/ /g, ' ');
  /* Wert mit Einheit und passender Vorsilbe, 3 gültige Ziffern */
  function q(v, u) {
    let x = v, un = u;
    if (u === 'A' && Math.abs(v) < 1 && v !== 0) { x = v * 1000; un = 'mA'; }
    else if (u === 'V' && Math.abs(v) < 1 && v !== 0) { x = v * 1000; un = 'mV'; }
    else if (u === 'Ω' && Math.abs(v) >= 1e6) { x = v / 1e6; un = 'MΩ'; }
    else if (u === 'Ω' && Math.abs(v) >= 1000) { x = v / 1000; un = 'kΩ'; }
    else if (u === 'W' && Math.abs(v) >= 1000) { x = v / 1000; un = 'kW'; }
    else if (u === 'W' && Math.abs(v) < 1 && v !== 0) { x = v * 1000; un = 'mW'; }
    if (u === '€') return fmt(Math.round(v * 100) / 100, 2) + ' €';
    return fmt(sig(x, 3), 3) + ' ' + un;
  }
  /* Zahl aus Eingabe: 1,5 · 1.000 · 0.5 · 1 500 · Einheiten am Ende werden ignoriert */
  function num(s) {
    s = String(s || '').trim().replace(/[\s ]/g, '').replace(/(mm²|mm2|[a-zA-ZΩµ%€²]+)$/, '');
    if (!s) return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if (!/^-?\d*\.?\d+$/.test(s)) return null;
    return parseFloat(s);
  }
  const close = (v, r) => Math.abs(v - r) <= Math.max(Math.abs(r) * 0.015, 0.006);
  const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
  function e12up(r) { let d = 10 ** Math.floor(Math.log10(r)); let n = E12.find(x => x * d / 10 >= r - 1e-9); if (!n) { n = 10; d *= 10; } return n * d / 10; }
  const S3 = Math.sqrt(3), KAPPA = 56, U0 = 230;

  /* ---------- Tabellen ---------- */
  const AQ = [1.5, 2.5, 4, 6, 10, 16];
  // Strombelastbarkeit Iz in A, PVC-isolierte Kupferleitung, 30 °C (IEC 60364-5-52 Tab. B.52.4/B.52.5 = Grundlage DIN VDE 0298-4)
  const IZ = {
    A1: { 2: [14.5, 19.5, 26, 34, 46, 61], 3: [13.5, 18, 24, 31, 42, 56] },
    B1: { 2: [17.5, 24, 32, 41, 57, 76], 3: [15.5, 21, 28, 36, 50, 68] },
    B2: { 2: [16.5, 23, 30, 38, 52, 69], 3: [15, 20, 27, 34, 46, 62] },
    C: { 2: [19.5, 27, 36, 46, 63, 85], 3: [17.5, 24, 32, 41, 57, 76] }
  };
  const VA = { A1: 'Aderleitungen im Rohr in wärmegedämmter Wand', B1: 'Aderleitungen im Rohr auf der Wand', B2: 'Mantelleitung (NYM) im Rohr auf der Wand', C: 'Mantelleitung (NYM) direkt auf der Wand' };
  const INS = [6, 10, 13, 16, 20, 25, 32, 40, 50, 63];
  const CHAR = { B: 5, C: 10, D: 20 };
  const IP1 = ['kein Schutz', 'Fremdkörper ≥ 50 mm (Handrücken)', 'Fremdkörper ≥ 12,5 mm (Finger)', 'Fremdkörper ≥ 2,5 mm (Werkzeug)', 'Fremdkörper ≥ 1 mm (Draht)', 'staubgeschützt', 'staubdicht'];
  const IP2 = ['kein Schutz', 'senkrecht fallendes Tropfwasser', 'Tropfwasser bis 15° Neigung', 'Sprühwasser bis 60°', 'Spritzwasser von allen Seiten', 'Strahlwasser', 'starkes Strahlwasser', 'zeitweiliges Untertauchen', 'dauerndes Untertauchen'];

  /* ---------- Spiele-Liste ---------- */
  const GAMES = [
    { id: 'ohmblitz', emo: '⚡', h: 'Ohm-Blitz', d: 'U, I, R, P, Energie und Kosten im Kopf oder mit Taschenrechner. 60 Sekunden.', tag: 'Ohm & Leistung' },
    { id: 'schalt', emo: '🔀', h: 'Schaltungs-Knacker', d: 'Reihe, parallel, gemischt, Spannungsteiler, LED. Eintippen, Rechenweg bei Fehlern.', tag: 'Schaltungen', of: 8 },
    { id: 'leitung', emo: '📏', h: 'Leitungs-Check', d: 'Ib rechnen, LS wählen, Querschnitt prüfen: Ib ≤ In ≤ Iz und Spannungsfall. 5 Aufträge.', tag: 'Sperrfach', of: 15 },
    { id: 'abschalt', emo: '⏱️', h: 'Abschalt-Check', d: 'Schleifenimpedanz: Schaltet der LS in 0,4 s ab? 10 Messungen.', tag: 'Sperrfach', of: 10 },
    { id: 'sperr', emo: '🛡️', h: 'Sperrfach-Blitz', d: 'Aderfarben, Schutzklassen, IP-Codes, RCD, Netzsysteme, Prüfwerte. 60 Sekunden.', tag: 'Sperrfach' },
    { id: 'osi', emo: '🧱', h: 'OSI & Ports-Blitz', d: 'Schichten, Geräte, TCP/UDP und die Ports, die du kennen musst. 60 Sekunden.', tag: 'Netzwerk', ipTab: true }
  ];
  const gameById = id => GAMES.find(g => g.id === id);

  /* ---------- Üben-Tab: E-Technik ---------- */
  function panelHTML() {
    const mods = A().MODS().filter(m => m.el), qn = mods.reduce((s, m) => s + m.quiz.length, 0);
    return `<span class="tag">Übungs-Lab</span><h2>E-Technik & Sperrfach üben</h2><p>Rechnen, bis es sitzt. Erst die Infoseite mit Rechnern, dann die Spiele. Alles mit den Werten aus Normen und Tabellenbuch.</p>
    <button class="lb-hero" data-lab="einfo"><span>📗</span><div><b>Infoseite: E-Technik & Sperrfach</b><small>Ohm, Leistung, Schaltungen, Drehstrom, Leitungen, LS, RCD, Abschaltbedingung, Schutzklassen, IP-Codes. Mit 8 Rechnern.</small></div></button>
    <button class="lb-hero q" data-act="run" data-m="el"><span>❓</span><div><b>E-Technik-Quiz</b><small>${qn} Fragen aus allen Rechen- und Sperrfach-Themen · +10 XP pro richtiger Antwort beim ersten Mal</small></div></button>
    <h3 class="grp">Lernspiele</h3><div class="lb-grid">${GAMES.filter(g => !g.ipTab).map(g => `<button class="lb-game" data-lab="${g.id}"><span class="e">${g.emo}</span><i>${g.tag}</i><b>${g.h}</b><small>${g.d}</small><em>${K.bestLabel(g.id)}</em></button>`).join('')}</div>
    <p class="lb-note">XP: 1 pro Treffer (bis ${K.XP_CAP} pro Spiel und Tag), +10 für jeden neuen Rekord.</p>
    <h3 class="grp">Videos & Lernseiten</h3>${mods.map(A().tile).join('')}`;
  }

  /* ================= Multiple-Choice-Blitz (Ohm, Sperrfach, OSI) ================= */
  const BLITZ = { ohmblitz: () => ohmTask(), sperr: () => sperrTask(), osi: () => osiTask() };
  const BLITZ_INTRO = {
    ohmblitz: 'Erst U, I und R, dann Leistung, Energie und Stromkosten. Achte auf mA und kΩ!',
    sperr: 'Fakten, die im Sperrfach sitzen müssen. Falsch kostet 3 Sekunden.',
    osi: 'Welche Schicht, welcher Port, TCP oder UDP? Falsch kostet 3 Sekunden.'
  };
  function blitzStart(id) {
    const g = gameById(id);
    K.frame(g.h, K.startScreen(g, `<p>${BLITZ_INTRO[id]}</p><button class="btn" data-lab="go">Los geht’s</button>`));
    K.setG({ id, score: 0, xp: 0 });
  }
  function blitzGo() {
    const id = G().id;
    K.setG({ id, score: 0, xp: 0, miss: 0, seen: [] });
    K.W().innerHTML = `<div class="lb-time"><span id="lbTime"></span></div><div id="lbQ"></div>`;
    blitzNext(); K.startTimer(60, blitzEnd);
  }
  function blitzNext() {
    const g = G(); let t, n = 0;
    do { t = BLITZ[g.id](g.score); n++; } while (n < 30 && (g.seen.includes(t.key) || new Set(t.opts).size < t.opts.length || !t.opts.includes(t.ok)));
    g.seen.push(t.key); if (g.seen.length > 12) g.seen.shift();
    g.t = t;
    document.getElementById('lbQ').innerHTML = `${t.cat ? `<p class="lb-ask">${t.cat}</p>` : ''}<div class="el-q">${t.q}</div>
    <div class="opts lb-opts">${t.opts.map((x, i) => `<button class="opt${t.mono ? ' mono' : ''}" data-eans="${i}">${x}</button>`).join('')}</div><p class="fb" id="lbFb"></p>`;
  }
  function blitzAns(i, btn) {
    const g = G(); if (!K.alive() || !K.timerOn() || g.lock || !g.t) return;
    const t = g.t, ok = t.opts[i] === t.ok;
    if (ok) { g.score++; g.xp++; btn.classList.add('ok'); K.flash(true); g.lock = true; setTimeout(() => { g.lock = false; if (K.alive() && K.timerOn()) blitzNext(); }, 300); }
    else {
      g.miss++; btn.classList.add('bad'); btn.disabled = true; K.flash(false); g.t0 -= 3000;
      const r = lp().querySelector(`[data-eans="${t.opts.indexOf(t.ok)}"]`); if (r) r.classList.add('ok');
      document.getElementById('lbFb').innerHTML = `<b>−3 s.</b> ${t.why || ''}`; g.lock = true;
      setTimeout(() => { g.lock = false; if (K.alive() && K.timerOn()) blitzNext(); }, 2200);
    }
  }
  function blitzEnd() {
    const g = G(), gm = gameById(g.id), res = K.finish(g.id, g.score, g.xp);
    const more = g.id === 'ohmblitz' && g.miss ? `<p>${g.miss} Fehler. Rechenwege üben? Ab in den <button class="lb-link" data-lab="schalt">Schaltungs-Knacker</button> oder auf die <button class="lb-link" data-lab="einfo">Infoseite</button>.</p>` : g.miss ? `<p>${g.miss} Fehler. Nachlesen: <button class="lb-link" data-lab="${g.id === 'osi' ? 'info' : 'einfo'}">Infoseite</button>.</p>` : '';
    K.W().innerHTML = K.endScreen(g.id, gm.h, g.score, 0, res, g.id, more);
  }
  /* Antwortoptionen aus Werten: richtige + typische Fehler, alles mit Einheit */
  function mcVals(ok, wrongs, u, n = 4) {
    const okS = q(ok, u), set = [okS];
    for (const w of shuffle(wrongs)) { if (set.length >= n) break; if (!isFinite(w) || w <= 0) continue; const s = q(w, u); if (!set.includes(s)) set.push(s); }
    for (const f of [2, 0.5, 10, 0.1, 1.5, 3]) { if (set.length >= n) break; const s = q(ok * f, u); if (!set.includes(s)) set.push(s); }
    return { ok: okS, opts: shuffle(set) };
  }

  /* ---------- Ohm-Blitz ---------- */
  const RS = [10, 22, 47, 100, 150, 220, 330, 470, 680, 1000, 2200, 4700, 10000];
  function ohmTask(score) {
    const lvl = score < 5 ? 0 : score < 12 ? 1 : 2;
    const types = lvl === 0 ? ['U', 'I', 'R', 'conv'] : lvl === 1 ? ['U', 'I', 'R', 'P', 'Ip', 'conv'] : ['I', 'R', 'P', 'Ip', 'Pr', 'Pu', 'W', 'cost'];
    const ty = pick(types);
    if (ty === 'U') {
      const R = pick(RS.slice(0, 10)), I = pick([0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2].filter(i => R * i <= 400 && R * i >= 1)), U = R * I;
      return { key: 'U' + R + I, cat: 'U = R · I', q: `R = ${q(R, 'Ω')}, I = ${q(I, 'A')}. Wie groß ist <b>U</b>?`, ...mcVals(U, [R / I, I / R, U * 1000, U / 1000], 'V'), why: `U = R · I = ${q(R, 'Ω')} · ${q(I, 'A')}${I < 1 ? ' (= ' + fmt(I, 3) + ' A)' : ''} = <b>${q(U, 'V')}</b>` };
    }
    if (ty === 'I') {
      const U = pick([5, 9, 12, 24, 230]), R = pick(RS.filter(r => U / r < 25 && U / r >= 0.001)), I = U / R;
      return { key: 'I' + U + R, cat: 'I = U / R', q: `${q(U, 'V')} an ${q(R, 'Ω')}. Wie groß ist <b>I</b>?`, ...mcVals(I, [U * R, R / U, I * 1000, I / 1000, I * 10], 'A'), why: `I = U / R = ${q(U, 'V')} / ${fmt(R, 0)} Ω = <b>${q(I, 'A')}</b>` };
    }
    if (ty === 'R') {
      const U = pick([5, 12, 24, 230]), I = pick([0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 2]), R = U / I;
      return { key: 'R' + U + I, cat: 'R = U / I', q: `An ${q(U, 'V')} fließen ${q(I, 'A')}. Wie groß ist <b>R</b>?`, ...mcVals(R, [U * I, I / U, R / 1000, R * 1000], 'Ω'), why: `R = U / I = ${q(U, 'V')} / ${fmt(I, 3)} A = <b>${q(R, 'Ω')}</b>` };
    }
    if (ty === 'P') {
      const U = pick([12, 24, 230]), I = pick([0.5, 1, 2, 4, 5, 8, 10]), P = U * I;
      return { key: 'P' + U + I, cat: 'P = U · I', q: `Gerät an ${q(U, 'V')} zieht ${q(I, 'A')}. Wie groß ist <b>P</b>?`, ...mcVals(P, [U / I, P / 1000, P * 2, U + I], 'W'), why: `P = U · I = ${q(U, 'V')} · ${q(I, 'A')} = <b>${q(P, 'W')}</b>` };
    }
    if (ty === 'Ip') {
      const [P, U] = pick([[2300, 230], [3680, 230], [1000, 230], [460, 230], [2000, 230], [60, 12], [36, 12], [120, 24], [48, 24], [3000, 230]]), I = P / U;
      return { key: 'Ip' + P, cat: 'I = P / U', q: `Ein ${q(P, 'W')}-Gerät an ${q(U, 'V')}. Welcher <b>Strom</b> fließt? (cos φ = 1)`, ...mcVals(I, [P * U, U / P, I * 10, I / 10], 'A'), why: `I = P / U = ${fmt(P, 0)} W / ${U} V = <b>${q(I, 'A')}</b>` };
    }
    if (ty === 'Pr') {
      const I = pick([0.1, 0.2, 0.5, 1, 2, 3]), R = pick([4.7, 10, 22, 47, 100]), P = I * I * R;
      return { key: 'Pr' + I + R, cat: 'P = I² · R', q: `${q(I, 'A')} durch ${q(R, 'Ω')}. Welche <b>Leistung</b> wird am Widerstand frei?`, ...mcVals(P, [I * R, I * I / R, P * 1000, 2 * I * R], 'W'), why: `P = I² · R = (${fmt(I, 3)} A)² · ${fmt(R, 1)} Ω = <b>${q(P, 'W')}</b>` };
    }
    if (ty === 'Pu') {
      const [U, R] = pick([[12, 10], [12, 100], [24, 100], [5, 100], [230, 1000], [230, 52.9], [24, 47], [12, 4.7]]), P = U * U / R;
      return { key: 'Pu' + U + R, cat: 'P = U² / R', q: `${q(U, 'V')} an ${q(R, 'Ω')}. Welche <b>Leistung</b>?`, ...mcVals(P, [U / R, U * R, U * U * R, P / 1000], 'W'), why: `P = U² / R = (${U} V)² / ${fmt(R, 1)} Ω = <b>${q(P, 'W')}</b>` };
    }
    if (ty === 'W') {
      const P = pick([60, 150, 300, 450, 800, 2000]), t = pick([2, 4, 8, 10, 24]), W = P * t / 1000;
      const o = mcVals(W, [P * t, P / t / 1000, W * 10, W / 10], 'kWh');
      return { key: 'W' + P + t, cat: 'W = P · t', q: `${q(P, 'W')} laufen ${t} Stunden. Wie viel <b>Energie</b>?`, ...o, why: `W = P · t = ${fmt(P / 1000, 3)} kW · ${t} h = <b>${fmt(W, 3)} kWh</b>` };
    }
    if (ty === 'cost') {
      const P = pick([100, 200, 300, 450, 600]), h = pick([8, 24]), pr = pick([0.3, 0.35, 0.4]), W = P * h * 365 / 1000, C = W * pr;
      return { key: 'c' + P + h + pr, cat: 'Stromkosten', q: `${q(P, 'W')}, ${h} h am Tag, 365 Tage, ${fmt(pr, 2)} € pro kWh. <b>Kosten</b> pro Jahr?`, ...mcVals(C, [C * 1000, C / 10, P * h * 365 * pr, C * 2], '€'), why: `W = ${fmt(P / 1000, 3)} kW · ${h} h · 365 = ${fmt(W, 1)} kWh · ${fmt(pr, 2)} € = <b>${q(C, '€')}</b>` };
    }
    // conv
    const c = pick([[0.25, 'A', 'mA', 1000], [0.02, 'A', 'mA', 1000], [1.5, 'A', 'mA', 1000], [4.7, 'kΩ', 'Ω', 1000], [2200, 'Ω', 'kΩ', 0.001], [350, 'mA', 'A', 0.001], [2.5, 'kW', 'W', 1000], [500, 'mV', 'V', 0.001], [0.47, 'MΩ', 'kΩ', 1000]]);
    const ok = c[0] * c[3], f = v => fmt(sig(v, 4), 4) + ' ' + c[2];
    const set = [...new Set([f(ok), f(ok / 10), f(ok * 10), f(c[0] / c[3])])].slice(0, 4);
    return { key: 'cv' + c[0] + c[1], cat: 'Vorsilben', q: `${fmt(c[0], 3)} ${c[1]} = ? ${c[2]}`, ok: f(ok), opts: shuffle(set), why: `${c[3] > 1 ? 'mal' : 'durch'} 1.000: ${fmt(c[0], 3)} ${c[1]} = <b>${f(ok)}</b>` };
  }

  /* ---------- Sperrfach-Blitz ---------- */
  const RULES5 = ['Freischalten', 'Gegen Wiedereinschalten sichern', 'Spannungsfreiheit feststellen', 'Erden und kurzschließen', 'Benachbarte, unter Spannung stehende Teile abdecken oder abschranken'];
  const FACTS = [
    ['Aderfarben', 'Grün-gelb ist immer …', ['Schutzleiter PE', 'Neutralleiter N', 'Außenleiter L1'], 'Grün-gelb ist <b>nur</b> für den Schutzleiter (PE/PEN) erlaubt.'],
    ['Aderfarben', 'Blau ist in der Regel …', ['Neutralleiter N', 'Schutzleiter PE', 'Außenleiter L3'], 'Blau = <b>Neutralleiter N</b>. Trotzdem: Vor dem Arbeiten immer messen!'],
    ['Aderfarben', 'Welche Farben haben L1, L2, L3?', ['Braun, Schwarz, Grau', 'Schwarz, Braun, Blau', 'Rot, Gelb, Blau'], 'L1 <b>braun</b>, L2 <b>schwarz</b>, L3 <b>grau</b> (DIN EN 60445).'],
    ['Aderfarben', 'Eine NYM-J 3 × 1,5 hat welche Adern?', ['Braun, Blau, Grün-gelb', 'Schwarz, Grau, Braun', 'Braun, Schwarz, Blau'], '„J“ = mit grün-gelbem Schutzleiter: <b>Braun (L), Blau (N), Grün-gelb (PE)</b>.'],
    ['Schutzklassen', 'Schutzklasse I bedeutet …', ['Schutzleiteranschluss am Gehäuse', 'doppelte Isolierung', 'Schutzkleinspannung'], 'SK I: leitfähiges Gehäuse am <b>Schutzleiter</b>. Fehler → LS oder RCD schaltet ab.'],
    ['Schutzklassen', 'Symbol „Quadrat im Quadrat“ steht für …', ['Schutzklasse II', 'Schutzklasse I', 'Schutzklasse III'], 'Doppeltes Quadrat = <b>SK II</b>, Schutzisolierung, kein Schutzleiter.'],
    ['Schutzklassen', 'Schutzklasse III arbeitet mit …', ['Schutzkleinspannung SELV/PELV', 'Schutzleiter', 'doppelter Isolierung'], 'SK III: <b>Kleinspannung</b> (max. 50 V AC / 120 V DC) aus sicherer Quelle.'],
    ['Schutzklassen', 'Laptop-Netzteil mit flachem Eurostecker ist meist …', ['Schutzklasse II', 'Schutzklasse I', 'Schutzklasse III'], 'Eurostecker hat keinen Schutzkontakt → <b>SK II</b> (schutzisoliert).'],
    ['RCD / FI', 'Bemessungsfehlerstrom für zusätzlichen Personenschutz?', ['30 mA', '300 mA', '10 A'], '<b>30 mA</b> für Steckdosen bis 32 A. 300 mA ist Brandschutz.'],
    ['RCD / FI', 'Welcher RCD-Typ erkennt auch glatte Gleichfehlerströme?', ['Typ B', 'Typ A', 'Typ AC'], '<b>Typ B</b> (allstromsensitiv), z. B. für Frequenzumrichter oder Ladetechnik.'],
    ['RCD / FI', 'Was vergleicht ein RCD?', ['Hin- und Rückstrom', 'Spannung und Strom', 'Strom und Zeit'], 'Fließt weniger zurück als hin, fließt der Rest über einen Fehler ab → <b>Auslösen</b>.'],
    ['LS-Schalter', 'Typ B löst magnetisch aus bei …', ['3 bis 5 × In', '5 bis 10 × In', '10 bis 20 × In'], 'B: <b>3–5 × In</b>. C: 5–10 × In. D: 10–20 × In.'],
    ['LS-Schalter', 'Typ C nimmst du für …', ['hohe Einschaltströme (Netzteile, Motoren)', 'lange Leitungen', 'Bad und Küche'], 'C verträgt <b>Einschaltspitzen</b>, braucht aber kleinere Schleifenimpedanz.'],
    ['LS-Schalter', 'Wovor schützt der LS-Schalter?', ['Leitung vor Überlast und Kurzschluss', 'Menschen vor Körperstrom', 'Geräte vor Überspannung'], 'Der LS schützt die <b>Leitung</b>. Personenschutz: RCD.'],
    ['Abschaltung', 'Max. Abschaltzeit TN-System, 230 V, Endstromkreis bis 32 A?', ['0,4 s', '5 s', '0,04 s'], 'Endstromkreise bis 32 A: <b>0,4 s</b>. Verteilerstromkreise: 5 s.'],
    ['Abschaltung', 'Die Abschaltbedingung lautet …', ['Zs · Ia ≤ U0', 'Zs · U0 ≤ Ia', 'Ia · U0 ≤ Zs'], '<b>Zs · Ia ≤ U0</b>, also Zs ≤ U0 / Ia.'],
    ['Netzsysteme', 'Im TN-S-System sind N und PE …', ['getrennt geführt', 'als PEN zusammen', 'nicht vorhanden'], 'TN-S: <b>getrennt</b> ab Einspeisung. Ideal für IT, keine Ausgleichsströme auf Schirmen.'],
    ['Netzsysteme', 'PEN-Leiter gibt es im …', ['TN-C-System', 'TT-System', 'IT-System'], 'TN-C: N und PE als <b>PEN</b> zusammen. Für IT-Anlagen ungünstig.'],
    ['Netzsysteme', 'Im TT-System hängen die Körper am …', ['eigenen Anlagenerder', 'PEN-Leiter', 'Neutralleiter'], 'TT: Körper über <b>eigenen Erder</b>. RCD ist da praktisch Pflicht.'],
    ['Prüfen 0701-0702', 'Schutzleiterwiderstand bis 5 m Leitung höchstens …', ['0,3 Ω', '1 MΩ', '3,5 Ω'], '<b>0,3 Ω</b> bis 5 m, je weitere 7,5 m + 0,1 Ω, max. 1 Ω.'],
    ['Prüfen 0701-0702', 'Isolationswiderstand Schutzklasse I mindestens …', ['1 MΩ', '0,3 Ω', '2 MΩ'], 'SK I: <b>≥ 1 MΩ</b> (mit Heizelementen ≥ 0,3 MΩ). SK II: ≥ 2 MΩ.'],
    ['Prüfen 0701-0702', 'Isolationswiderstand Schutzklasse II mindestens …', ['2 MΩ', '1 MΩ', '0,25 MΩ'], 'SK II: <b>≥ 2 MΩ</b>. SK III: ≥ 0,25 MΩ.'],
    ['Prüfen 0701-0702', 'Berührungsstrom höchstens …', ['0,5 mA', '3,5 mA', '30 mA'], 'Berührungsstrom: <b>0,5 mA</b>. Schutzleiterstrom: 3,5 mA.'],
    ['Prüfen 0701-0702', 'Was kommt bei der Geräteprüfung zuerst?', ['Sichtprüfung', 'Isolationsmessung', 'Funktionsprüfung'], 'Immer zuerst die <b>Sichtprüfung</b>.'],
    ['Spannungen', 'Leiterspannung im Drehstromnetz?', ['400 V', '230 V', '690 V'], 'Zwischen zwei Außenleitern: <b>400 V</b> = √3 · 230 V.'],
    ['Spannungen', 'CEE-Steckdose in Rot heißt …', ['400 V Drehstrom', '230 V', 'Kleinspannung'], 'CEE <b>rot = 400 V</b>, blau = 230 V.'],
    ['Spannungen', 'Kleinspannung (ELV) geht bis …', ['50 V AC / 120 V DC', '230 V AC', '1000 V AC'], 'Kleinspannung: <b>≤ 50 V AC bzw. 120 V DC</b>.'],
    ['Spannungen', 'Spitzenwert der 230-V-Netzspannung?', ['ca. 325 V', '230 V', '400 V'], 'û = 230 V · √2 ≈ <b>325 V</b>.'],
    ['Potentialausgleich', 'Querschnitt Schutzpotentialausgleich an der Haupterdungsschiene mindestens …', ['6 mm² Cu', '1,5 mm² Cu', '50 mm² Cu'], 'Mindestens <b>6 mm² Cu</b>.'],
    ['Messen', 'Spannungsfreiheit feststellen mit …', ['zweipoligem Spannungsprüfer', 'Phasenprüfer', 'Multimeter im Ω-Bereich'], 'Nach Norm: <b>zweipoliger Spannungsprüfer</b>, vorher und nachher testen.'],
    ['Messen', 'Strom misst du …', ['in Reihe', 'parallel', 'spannungsfrei'], 'Strom: <b>in Reihe</b>. Spannung: parallel.'],
    ['Leitungen', 'Was muss für Leitung und LS gelten?', ['Ib ≤ In ≤ Iz', 'In ≤ Ib ≤ Iz', 'Iz ≤ In ≤ Ib'], '<b>Ib ≤ In ≤ Iz</b>: Betriebsstrom ≤ LS ≤ Belastbarkeit.'],
    ['Leitungen', 'Max. Spannungsfall ab Zähler im Wohnbau (DIN 18015-1)?', ['3 %', '10 %', '0,5 %'], '<b>3 %</b> zwischen Zähler und Verbraucher.']
  ];
  function sperrTask() {
    const r = Math.random();
    if (r < 0.14) { // IP-Code
      const a = rnd(2, 6), b = rnd(0, 8), first = Math.random() < 0.5;
      const opts = shuffle([...new Set([first ? IP1[a] : IP2[b], ...shuffle(first ? IP1.filter((_, i) => i !== a && i > 0) : IP2.filter((_, i) => i !== b && i > 0))])].slice(0, 3));
      const ok = first ? IP1[a] : IP2[b];
      if (!opts.includes(ok)) opts[0] = ok;
      return { key: 'ip' + a + b + first, cat: 'IP-Schutzart', q: `<b>IP${a}${b}</b>: Was bedeutet die ${first ? '<b>erste</b> Ziffer (Fremdkörper)' : '<b>zweite</b> Ziffer (Wasser)'}?`, ok, opts: shuffle(opts), why: `IP${a}${b}: ${IP1[a]}, ${IP2[b]}.` };
    }
    if (r < 0.22) { // 5 Regeln
      const n = rnd(0, 4), opts = shuffle([RULES5[n], ...shuffle(RULES5.filter((_, i) => i !== n)).slice(0, 2)]);
      return { key: 'r' + n, cat: '5 Sicherheitsregeln', q: `Welche ist Regel Nr. <b>${n + 1}</b>?`, ok: RULES5[n], opts, why: RULES5.map((x, i) => `${i + 1}. ${x}`).join(' · ') };
    }
    const i = rnd(0, FACTS.length - 1), f = FACTS[i];
    return { key: 'f' + i, cat: f[0], q: f[1], ok: f[2][0], opts: shuffle(f[2]), why: f[3] };
  }

  /* ---------- OSI & Ports ---------- */
  const PORTS = [[21, 'FTP', 'TCP'], [22, 'SSH', 'TCP'], [23, 'Telnet', 'TCP'], [25, 'SMTP', 'TCP'], [53, 'DNS', 'UDP/TCP'], [67, 'DHCP (Server)', 'UDP'], [80, 'HTTP', 'TCP'], [110, 'POP3', 'TCP'], [123, 'NTP', 'UDP'], [143, 'IMAP', 'TCP'], [161, 'SNMP', 'UDP'], [443, 'HTTPS', 'TCP'], [445, 'SMB', 'TCP'], [993, 'IMAPS', 'TCP'], [3389, 'RDP', 'TCP']];
  const LAYERS = ['1 Bitübertragung', '2 Sicherung', '3 Vermittlung', '4 Transport', '5 Sitzung', '6 Darstellung', '7 Anwendung'];
  const OSI = [['Hub', 1], ['Repeater', 1], ['Netzwerkkabel und Stecker', 1], ['Switch', 2], ['MAC-Adresse', 2], ['Ethernet-Frame', 2], ['WLAN-Access-Point (Bridge)', 2], ['Router', 3], ['IP-Adresse', 3], ['ICMP (ping)', 3], ['Paket', 3], ['TCP', 4], ['UDP', 4], ['Portnummer', 4], ['Segment', 4], ['HTTP', 7], ['DNS', 7], ['SMTP', 7], ['DHCP', 7], ['Bits auf der Leitung', 1]];
  const TU = [['Webseite laden (HTTPS)', 'TCP'], ['Videotelefonie, VoIP', 'UDP'], ['DNS-Abfrage (normal)', 'UDP'], ['Datei per SFTP kopieren', 'TCP'], ['Online-Gaming in Echtzeit', 'UDP'], ['E-Mail senden (SMTP)', 'TCP'], ['3-Wege-Handshake', 'TCP'], ['Uhrzeit per NTP', 'UDP']];
  function osiTask() {
    const r = Math.random();
    if (r < 0.4) {
      const p = pick(PORTS), byNum = Math.random() < 0.5, others = shuffle(PORTS.filter(x => x !== p)).slice(0, 3);
      if (byNum) return { key: 'p' + p[0], cat: 'Ports', q: `Port <b>${p[0]}</b> gehört zu …`, ok: p[1], opts: shuffle([p, ...others].map(x => x[1])), why: `Port ${p[0]} = <b>${p[1]}</b> (${p[2]}).` };
      return { key: 'n' + p[0], cat: 'Ports', q: `Welcher Port für <b>${p[1]}</b>?`, ok: String(p[0]), opts: shuffle([p, ...others].map(x => String(x[0]))), why: `${p[1]} = Port <b>${p[0]}</b> (${p[2]}).`, mono: true };
    }
    if (r < 0.8) {
      const o = pick(OSI), ok = LAYERS[o[1] - 1], others = shuffle(LAYERS.filter(x => x !== ok)).slice(0, 3);
      return { key: 'o' + o[0], cat: 'OSI-Modell', q: `Auf welcher Schicht arbeitet/liegt <b>${o[0]}</b>?`, ok, opts: shuffle([ok, ...others]), why: `${o[0]} → Schicht <b>${ok}</b>. Merksatz 1–7: „Please Do Not Throw Salami Pizza Away“.` };
    }
    const t = pick(TU);
    return { key: 't' + t[0], cat: 'TCP oder UDP?', q: `<b>${t[0]}</b> läuft meist über …`, ok: t[1], opts: ['TCP', 'UDP'], why: t[1] === 'TCP' ? '<b>TCP</b>: verbindungsorientiert, mit Handshake und Bestätigung. Nichts geht verloren.' : '<b>UDP</b>: schnell, ohne Verbindungsaufbau. Lieber ein Paket verlieren als warten.' };
  }

  /* ================= Schaltungs-Knacker ================= */
  const SLV = [{ n: 1, h: 'Reihe', d: 'Gesamtwiderstand, Strom, Teilspannungen' }, { n: 2, h: 'Parallel', d: 'Gesamtwiderstand, Teilströme, Gesamtstrom' }, { n: 3, h: 'Gemischt', d: 'R1 in Reihe mit R2 ∥ R3' }, { n: 4, h: 'Profi', d: 'Spannungsteiler, LED-Vorwiderstand, Kirchhoff' }];
  const RV = [10, 22, 33, 47, 68, 100, 150, 220, 330, 470, 680, 1000];
  const par = (...r) => 1 / r.reduce((s, x) => s + 1 / x, 0);
  /* kleines Schaltbild als SVG */
  const W_ = 'fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"';
  const tx = (x, y, t, a, col) => `<text x="${x}" y="${y}" font-size="12.5" font-weight="800" text-anchor="${a || 'middle'}" fill="${col || 'currentColor'}" stroke="none">${t}</text>`;
  const ohm = r => fmt(r, 0) + ' Ω';
  function hBox(x, y, name, val) { return `<rect x="${x - 22}" y="${y - 9}" width="44" height="18" rx="3" fill="var(--bg)" stroke="currentColor" stroke-width="2.5"/>` + tx(x, y - 15, name + (val ? ' = ' + val : '')); }
  function vBox(x, y, name, val) { return `<rect x="${x - 9}" y="${y - 22}" width="18" height="44" rx="3" fill="var(--bg)" stroke="currentColor" stroke-width="2.5"/>` + tx(x + 14, y - 3, name, 'start') + (val ? tx(x + 14, y + 12, val, 'start') : ''); }
  const src = u => `<circle cx="30" cy="85" r="15" fill="var(--bg)" stroke="currentColor" stroke-width="2.5"/>${tx(30, 81, '+')}${tx(30, 97, '−')}${tx(30, 125, u)}`;
  const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="3.2" fill="currentColor"/>`;
  function circuitSVG(t) {
    let g = '';
    if (t.kind === 'reihe') {
      const n = t.R.length, xs = n === 1 ? [175] : n === 2 ? [120, 230] : [95, 180, 265];
      g = `<path d="M30 70V25H315V145H30V100" ${W_}/>` + t.R.map((r, i) => hBox(xs[i], 25, 'R' + (i + 1), ohm(r))).join('');
    } else if (t.kind === 'par') {
      const n = t.R.length, xs = n === 2 ? [140, 245] : [115, 195, 275], L = xs[n - 1];
      g = `<path d="M30 70V25H${L}M30 100V145H${L}" ${W_}/>` + xs.map((x, i) => `<path d="M${x} 25V145" ${W_}/>` + vBox(x, 85, 'R' + (i + 1), ohm(t.R[i])) + (i < n - 1 ? dot(x, 25) + dot(x, 145) : '')).join('');
    } else if (t.kind === 'gem') {
      g = `<path d="M30 70V25H275M30 100V145H275M185 25V145M275 25V145" ${W_}/>` + dot(185, 25) + dot(185, 145) + hBox(100, 25, 'R1', ohm(t.R[0])) + vBox(185, 85, 'R2', ohm(t.R[1])) + vBox(275, 85, 'R3', ohm(t.R[2]));
    } else if (t.kind === 'teiler') {
      g = `<path d="M30 70V25H170V145H30V100M170 85H270M170 145H270" ${W_}/>` + vBox(170, 52, 'R1', ohm(t.R[0])) + vBox(170, 118, 'R2', ohm(t.R[1])) + dot(170, 85) + dot(170, 145) + `<circle cx="270" cy="85" r="4" fill="var(--bg)" stroke="currentColor" stroke-width="2"/><circle cx="270" cy="145" r="4" fill="var(--bg)" stroke="currentColor" stroke-width="2"/><path d="M282 92V136" stroke="var(--water)" stroke-width="2.5" marker-end="url(#ea)"/>` + tx(291, 119, 'U2 ?', 'start', 'var(--water)');
    } else if (t.kind === 'led') {
      g = `<path d="M30 70V25H315V145H30V100" ${W_}/>` + hBox(120, 25, 'R', 'V ?') + `<path d="M215 14V36M215 25 196 14V36Z" fill="var(--bg)" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path d="M206 8l6-6M214 10l6-6" stroke="currentColor" stroke-width="2"/>` + tx(207, 56, 'LED') + tx(207, 72, 'U<tspan font-size="9" dy="3">F</tspan><tspan dy="-3"> = ' + fmt(t.uf, 1) + ' V</tspan>');
      g = g.replace(tx(120, 10, 'R = V ?'), tx(120, 10, 'R<tspan font-size="9" dy="3">V</tspan><tspan dy="-3"> = ?</tspan>'));
    }
    return `<svg class="el-svg" viewBox="0 0 340 165" aria-hidden="true"><defs><marker id="ea" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--water)"/></marker></defs>${g}${src(t.U + ' V')}</svg>`;
  }
  function schaltTask(lvl) {
    const U = pick([9, 12, 24]);
    if (lvl === 1) {
      const n = pick([2, 2, 3]), R = shuffle(RV.slice(0, 10)).slice(0, n), Rg = R.reduce((a, b) => a + b, 0), I = U / Rg, k = rnd(0, n - 1), ask = pick(['Rg', 'I', 'Uk', 'Uk']);
      const base = { kind: 'reihe', U, R };
      const w1 = `R<sub>ges</sub> = ${R.map(r => fmt(r, 0)).join(' + ')} = ${fmt(Rg, 0)} Ω`, w2 = `I = U / R<sub>ges</sub> = ${U} V / ${fmt(Rg, 0)} Ω = ${q(I, 'A')}`;
      if (ask === 'Rg') return { ...base, q: 'Wie groß ist der <b>Gesamtwiderstand</b>?', ans: Rg, unit: 'Ω', way: [w1, 'In Reihe einfach addieren.'] };
      if (ask === 'I') return { ...base, ...ui(I), q: 'Welcher <b>Strom</b> fließt?', way: [w1, w2, 'In Reihe ist der Strom überall gleich.'] };
      const Uk = I * R[k];
      return { ...base, q: `Welche <b>Spannung</b> liegt an R${k + 1}?`, ans: Uk, unit: 'V', way: [w1, w2, `U${k + 1} = I · R${k + 1} = ${q(I, 'A')} · ${fmt(R[k], 0)} Ω = ${q(Uk, 'V')}`, 'Probe: Alle Teilspannungen zusammen ergeben U.'] };
    }
    if (lvl === 2) {
      const n = pick([2, 2, 3]), R = shuffle([10, 22, 33, 47, 68, 100, 150, 220, 330, 470]).slice(0, n), Rg = par(...R), k = rnd(0, n - 1), ask = pick(['Rg', 'Ik', 'Ig']);
      const base = { kind: 'par', U, R };
      const w1 = n === 2 ? `R<sub>ges</sub> = R1 · R2 / (R1 + R2) = ${fmt(R[0], 0)} · ${fmt(R[1], 0)} / ${fmt(R[0] + R[1], 0)} = ${fmt(sig(Rg, 3), 2)} Ω` : `1/R<sub>ges</sub> = ${R.map(r => '1/' + fmt(r, 0)).join(' + ')} → R<sub>ges</sub> = ${fmt(sig(Rg, 3), 2)} Ω`;
      if (ask === 'Rg') return { ...base, q: 'Wie groß ist der <b>Gesamtwiderstand</b>?', ans: Rg, unit: 'Ω', way: [w1, 'Parallel ist R<sub>ges</sub> immer kleiner als der kleinste Einzelwiderstand.'] };
      if (ask === 'Ik') { const Ik = U / R[k]; return { ...base, ...ui(Ik), q: `Welcher <b>Strom</b> fließt durch R${k + 1}?`, way: [`Parallel liegt an jedem Widerstand die volle Spannung U = ${U} V.`, `I${k + 1} = U / R${k + 1} = ${U} V / ${fmt(R[k], 0)} Ω = ${q(Ik, 'A')}`] }; }
      const Ig = U / Rg; return { ...base, ...ui(Ig), q: 'Wie groß ist der <b>Gesamtstrom</b>?', way: [R.map((r, i) => `I${i + 1} = ${U} V / ${fmt(r, 0)} Ω = ${q(U / r, 'A')}`).join(' · '), `I<sub>ges</sub> = Summe der Teilströme = ${q(Ig, 'A')}`, '(oder: I = U / R<sub>ges</sub>)'] };
    }
    if (lvl === 3) {
      const R = [pick([10, 22, 47, 100, 220]), pick([47, 100, 220, 330, 470]), pick([47, 100, 150, 220, 330, 470, 680])], R23 = par(R[1], R[2]), Rg = R[0] + R23, Ig = U / Rg, U1 = Ig * R[0], U23 = U - U1, ask = pick(['Rg', 'Ig', 'U1', 'U23', 'I2']);
      const base = { kind: 'gem', U, R };
      const w1 = `R23 = ${fmt(R[1], 0)} · ${fmt(R[2], 0)} / (${fmt(R[1], 0)} + ${fmt(R[2], 0)}) = ${fmt(sig(R23, 3), 2)} Ω`, w2 = `R<sub>ges</sub> = R1 + R23 = ${fmt(R[0], 0)} + ${fmt(sig(R23, 3), 2)} = ${fmt(sig(Rg, 3), 2)} Ω`, w3 = `I = U / R<sub>ges</sub> = ${U} V / ${fmt(sig(Rg, 3), 2)} Ω = ${q(Ig, 'A')}`;
      if (ask === 'Rg') return { ...base, q: 'Wie groß ist der <b>Gesamtwiderstand</b>?', ans: Rg, unit: 'Ω', way: ['Erst die Parallelschaltung zusammenfassen:', w1, w2] };
      if (ask === 'Ig') return { ...base, ...ui(Ig), q: 'Wie groß ist der <b>Gesamtstrom</b>?', way: [w1, w2, w3] };
      if (ask === 'U1') return { ...base, q: 'Welche <b>Spannung</b> liegt an R1?', ans: U1, unit: 'V', way: [w1, w2, w3, `U1 = I · R1 = ${q(Ig, 'A')} · ${fmt(R[0], 0)} Ω = ${q(U1, 'V')}`] };
      if (ask === 'U23') return { ...base, q: 'Welche <b>Spannung</b> liegt an R2 und R3?', ans: U23, unit: 'V', way: [w1, w2, w3, `U1 = I · R1 = ${q(U1, 'V')}`, `U23 = U − U1 = ${U} V − ${q(U1, 'V')} = ${q(U23, 'V')}`] };
      const I2 = U23 / R[1]; return { ...base, ...ui(I2), q: 'Welcher <b>Strom</b> fließt durch R2?', way: [w1, w2, w3, `U23 = U − I · R1 = ${q(U23, 'V')}`, `I2 = U23 / R2 = ${q(U23, 'V')} / ${fmt(R[1], 0)} Ω = ${q(I2, 'A')}`] };
    }
    const ty = pick(['teiler', 'led', 'knoten', 'masche']);
    if (ty === 'teiler') {
      const R = [pick([1000, 2200, 4700, 10000]), pick([1000, 2200, 3300, 4700, 10000])], Uv = pick([5, 12, 24]), U2 = Uv * R[1] / (R[0] + R[1]);
      return { kind: 'teiler', U: Uv, R, q: 'Unbelasteter <b>Spannungsteiler</b>: Wie groß ist U2?', ans: U2, unit: 'V', way: [`U2 = U · R2 / (R1 + R2)`, `= ${Uv} V · ${fmt(R[1], 0)} / (${fmt(R[0], 0)} + ${fmt(R[1], 0)}) = ${q(U2, 'V')}`, 'Die Spannung teilt sich im Verhältnis der Widerstände.'] };
    }
    if (ty === 'led') {
      const Uv = pick([5, 9, 12, 24]), [col, uf] = pick([['rot', 2], ['grün', 2.2], ['blau', 3], ['weiß', 3.2]]), I = pick([0.01, 0.015, 0.02]), Rv = (Uv - uf) / I;
      return { kind: 'led', U: Uv, uf, q: `${col.charAt(0).toUpperCase() + col.slice(1)}e LED (U<sub>F</sub> = ${fmt(uf, 1)} V, ${q(I, 'A')}) an ${Uv} V. Wie groß muss der <b>Vorwiderstand</b> sein?`, ans: Rv, unit: 'Ω', way: [`Am Widerstand fällt der Rest ab: U<sub>R</sub> = ${Uv} V − ${fmt(uf, 1)} V = ${fmt(Uv - uf, 1)} V`, `R<sub>V</sub> = U<sub>R</sub> / I = ${fmt(Uv - uf, 1)} V / ${fmt(I, 3)} A = ${q(Rv, 'Ω')}`, `Einbauen: nächster Normwert drüber (E12) = ${q(e12up(Rv), 'Ω')}, Leistung ${q((Uv - uf) * I, 'W')}`] };
    }
    if (ty === 'knoten') {
      const I1 = pick([0.5, 1, 1.5, 2, 2.5, 3]), I2 = sig(I1 * pick([0.2, 0.3, 0.4, 0.6]), 2), I3 = I1 - I2;
      return { kind: null, U, q: `In einen Knoten fließen <b>${q(I1, 'A')}</b> hinein. Ein Zweig führt ${q(I2, 'A')} ab. Wie groß ist der Strom im <b>zweiten Zweig</b>?`, ...ui(I3), way: ['Knotenregel (1. Kirchhoff): Was reinfließt, fließt auch raus.', `I3 = ${q(I1, 'A')} − ${q(I2, 'A')} = ${q(I3, 'A')}`] };
    }
    const Uv = pick([12, 24, 230]), U1 = sig(Uv * pick([0.2, 0.25, 0.3]), 2), U2 = sig(Uv * pick([0.15, 0.25, 0.35]), 2), U3 = Uv - U1 - U2;
    return { kind: null, U, q: `Drei Widerstände in Reihe an <b>${Uv} V</b>. An R1 liegen ${q(U1, 'V')}, an R2 ${q(U2, 'V')}. Wie viel liegt an <b>R3</b>?`, ans: U3, unit: 'V', way: ['Maschenregel (2. Kirchhoff): Die Teilspannungen ergeben zusammen die Quellenspannung.', `U3 = ${Uv} V − ${q(U1, 'V')} − ${q(U2, 'V')} = ${q(U3, 'V')}`] };
  }
  const ui = I => I < 1 ? { ans: I * 1000, unit: 'mA' } : { ans: I, unit: 'A' };
  function schaltStart() {
    const g = gameById('schalt'), lv = A().st().schaltLvl || 1;
    K.frame(g.h, K.startScreen(g, `<p>Lies das Schaltbild, rechne, tipp das Ergebnis ein. Taschenrechner erlaubt. Komma oder Punkt, beides geht.</p><div class="lb-levels">${SLV.map(l => `<button class="lb-lvl" data-eslvl="${l.n}"${l.n === lv ? ' style="border-color:var(--volt)"' : ''}><b>Level ${l.n}: ${l.h}</b><small>${l.d}</small></button>`).join('')}</div>`));
    K.setG({ id: 'schalt' });
  }
  function schaltGo(lvl) { A().st().schaltLvl = lvl; A().persist(); K.setG({ id: 'schalt', lvl, score: 0, xp: 0, i: 0 }); K.W().innerHTML = '<div id="lbQ"></div>'; schaltNext(); }
  function schaltNext() {
    const g = G(); g.i++; g.done = false; K.hud(`Aufgabe ${g.i}/8 · ${g.score} ✓`);
    const t = g.t = schaltTask(g.lvl === 4 ? 4 : g.i > 6 && g.lvl < 3 ? g.lvl : g.lvl);
    document.getElementById('lbQ').innerHTML = `<p class="lb-ask">Level ${g.lvl}: ${SLV[g.lvl - 1].h}</p>${t.kind ? circuitSVG(t) : ''}<p class="lb-task">${t.q}</p>
    <form class="lb-form" id="elF" autocomplete="off"><label>Ergebnis in ${t.unit}<input class="lb-in" id="elA" inputmode="decimal" spellcheck="false" placeholder="z. B. 12,5"></label><button class="btn" type="submit">Prüfen</button></form><div id="lbFb"></div>`;
    setTimeout(() => { const i = document.getElementById('elA'); if (i) i.focus(); }, 50);
  }
  function schaltCheck() {
    const g = G(), t = g.t, inp = document.getElementById('elA'); if (!inp || g.done) return;
    const v = num(inp.value); if (v === null) { A().toast('Bitte eine Zahl eingeben'); return; }
    const ok = close(v, t.ans); g.done = true; inp.disabled = true; inp.classList.add(ok ? 'ok' : 'bad');
    if (ok) { g.score++; g.xp += 2; K.flash(true); } else K.flash(false);
    lp().querySelector('#elF button').remove();
    const sol = fmt(sig(t.ans, 3), 3) + ' ' + t.unit;
    document.getElementById('lbFb').innerHTML = `<div class="lb-sol ${ok ? 'ok' : 'bad'}"><b>${ok ? 'Richtig! ' + sol : 'Nicht ganz. Lösung: ' + sol}</b><ol class="lb-steps">${t.way.map(x => `<li>${x}</li>`).join('')}</ol></div><div class="row"><button class="btn" data-lab="enext">${g.i >= 8 ? 'Ergebnis' : 'Weiter'}</button></div>`;
    const nb = lp().querySelector('[data-lab="enext"]'); if (nb) nb.focus();
    K.hud(`Aufgabe ${g.i}/8 · ${g.score} ✓`);
  }
  function schaltNextOrEnd() {
    const g = G();
    if (g.i >= 8) { const res = K.finish('schalt', g.score, g.xp, { level: g.lvl }); K.W().innerHTML = K.endScreen('schalt', 'Schaltungs-Knacker · Level ' + g.lvl + ': ' + SLV[g.lvl - 1].h, g.score, 8, res, 'schalt', g.score >= 6 && g.lvl < 4 ? `<p>Bereit für <button class="lb-link" data-eslvl="${g.lvl + 1}">Level ${g.lvl + 1}</button>?</p>` : ''); K.hud(''); }
    else schaltNext();
  }

  /* ================= Leitungs-Check ================= */
  const LOADS1 = [['Serverschrank', 1, 0.95], ['Netzwerkschrank mit PoE-Switches', 1, 0.95], ['Teeküche (Wasserkocher + Mikrowelle)', 1, 1], ['Arbeitsplatzreihe mit 6 PCs', 1, 0.95], ['Klimagerät', 1, 0.9], ['Werkstatt-Steckdosenkreis', 1, 1]];
  const LOADS3 = [['USV im Serverraum', 3, 0.95], ['Klimaanlage Serverraum', 3, 0.9], ['Drehstrom-Werkstattmaschine', 3, 0.85], ['Wallbox 11 kW', 3, 1]];
  function dU(ph, l, I, cos, a) { const d = (ph === 3 ? S3 : 2) * l * I * cos / (KAPPA * a); return { d, p: d / (ph === 3 ? 400 : U0) * 100 }; }
  function leitTask(i) {
    for (let n = 0; n < 200; n++) {
      const three = i >= 3 && Math.random() < 0.6, L = pick(three ? LOADS3 : LOADS1), ph = L[1], cos = L[2];
      const P = three ? (L[0].startsWith('Wallbox') ? 11000 : pick([5, 6, 7.5, 9, 11, 13, 15]) * 1000) : pick([1.2, 1.5, 1.8, 2.2, 2.5, 3, 3.5, 4, 4.5, 5.5]) * 1000;
      const Ib = P / ((ph === 3 ? S3 * 400 : U0) * cos), In = INS.find(x => x >= Ib - 1e-9);
      if (!In || Ib < 4 || In > 32 || In - Ib < 0.15) continue;
      const va = pick(['A1', 'B1', 'B2', 'C', 'B2', 'C']), ad = ph === 3 ? 3 : 2, l = pick([8, 12, 15, 18, 20, 25, 30, 35, 40, 50, 60]);
      const ok = AQ.findIndex((a, k) => IZ[va][ad][k] >= In && dU(ph, l, Ib, cos, a).p <= 3);
      if (ok < 0) continue;
      return { name: L[0], ph, cos, P, Ib, In, va, ad, l, ok };
    }
  }
  function leitStart() {
    const g = gameById('leitung');
    K.frame(g.h, K.startScreen(g, `<p>Pro Auftrag 3 Schritte: <b>1.</b> Betriebsstrom Ib rechnen. <b>2.</b> LS-Schalter wählen (In ≥ Ib). <b>3.</b> Querschnitt wählen: Iz ≥ In <i>und</i> Spannungsfall ≤ 3 %. Ab Auftrag 4 auch Drehstrom.</p><p class="lb-small">Rechenwerte: κ<sub>Cu</sub> = 56 m/(Ω·mm²), 230 V bzw. 400 V, Iz-Werte stehen in der Aufgabe.</p><button class="btn" data-lab="go">Los geht’s</button>`));
    K.setG({ id: 'leitung' });
  }
  function leitGo() { K.setG({ id: 'leitung', score: 0, xp: 0, i: 0 }); K.W().innerHTML = '<div id="lbQ"></div>'; leitNext(); }
  function leitHead(t) {
    return `<div class="el-card"><b>Auftrag ${G().i}/5: ${t.name}</b><div class="el-kv"><span>Leistung</span><b>${q(t.P, 'W')}</b><span>Netz</span><b>${t.ph === 3 ? '400 V, 3-phasig' : '230 V, 1-phasig'}</b><span>cos φ</span><b>${fmt(t.cos, 2)}</b><span>Länge</span><b>${t.l} m</b><span>Verlegeart</span><b>${t.va}: ${VA[t.va]}</b><span>Belastete Adern</span><b>${t.ad}</b></div></div>`;
  }
  function leitNext() {
    const g = G(); g.i++; g.step = 1; g.t = leitTask(g.i); K.hud(`Auftrag ${g.i}/5 · ${g.score} ✓`);
    const t = g.t;
    document.getElementById('lbQ').innerHTML = `${leitHead(t)}<div id="elStep"></div>`;
    leitStep();
  }
  function leitStep() {
    const g = G(), t = g.t, box = document.getElementById('elStep');
    if (g.step === 1) {
      box.innerHTML = `<p class="lb-task"><b>Schritt 1:</b> Wie groß ist der Betriebsstrom <b>I<sub>b</sub></b>?</p><p class="lb-small">${t.ph === 3 ? 'I = P / (√3 · U · cos φ)' : 'I = P / (U · cos φ)'}</p>
      <form class="lb-form" id="elF" autocomplete="off"><label>I<sub>b</sub> in A<input class="lb-in" id="elA" inputmode="decimal" placeholder="z. B. 12,4"></label><button class="btn" type="submit">Prüfen</button></form><div id="lbFb"></div>`;
      setTimeout(() => { const i = document.getElementById('elA'); if (i) i.focus(); }, 50);
    } else if (g.step === 2) {
      const k = INS.indexOf(t.In), opts = INS.slice(Math.max(0, k - 2), Math.max(0, k - 2) + 5).filter(x => x <= 40);
      box.innerHTML = `<p class="lb-task"><b>Schritt 2:</b> I<sub>b</sub> = ${fmt(t.Ib, 2)} A. Welchen <b>LS-Schalter</b> nimmst du?</p><p class="lb-small">Der kleinste Nennstrom, der nicht unter I<sub>b</sub> liegt.</p>
      <div class="opts lb-opts el-opts2">${opts.map(x => `<button class="opt" data-ein="${x}">B${x}</button>`).join('')}</div><div id="lbFb"></div>`;
    } else {
      const iz = IZ[t.va][t.ad];
      box.innerHTML = `<p class="lb-task"><b>Schritt 3:</b> LS = B${t.In}. Welcher <b>Querschnitt</b> reicht gerade so?</p><p class="lb-small">Bedingungen: I<sub>z</sub> ≥ ${t.In} A <i>und</i> ΔU ≤ 3 %. ΔU = ${t.ph === 3 ? '√3' : '2'} · l · I · cos φ / (κ · A). Iz für Verlegeart ${t.va}, ${t.ad} belastete Adern:</p>
      <div class="opts lb-opts el-opts2">${AQ.map((a, k) => `<button class="opt" data-eaq="${k}"><b>${fmt(a, 1)} mm²</b><small class="el-sm">Iz = ${fmt(iz[k], 1)} A</small></button>`).join('')}</div><div id="lbFb"></div>`;
    }
  }
  function leitFb(ok, html, last) {
    const g = G();
    if (ok) { g.score++; g.xp += 2; K.flash(true); } else K.flash(false);
    document.getElementById('lbFb').innerHTML = `<div class="lb-sol ${ok ? 'ok' : 'bad'}">${html}</div><div class="row"><button class="btn" data-lab="enext">${last ? (g.i >= 5 ? 'Ergebnis' : 'Nächster Auftrag') : 'Weiter'}</button></div>`;
    const nb = lp().querySelector('[data-lab="enext"]'); if (nb) nb.focus();
    K.hud(`Auftrag ${g.i}/5 · ${g.score} ✓`);
  }
  function leitCheck1() {
    const g = G(), t = g.t, inp = document.getElementById('elA'); if (!inp || g.done1) return;
    const v = num(inp.value); if (v === null) { A().toast('Bitte eine Zahl eingeben'); return; }
    const ok = close(v, t.Ib); g.done1 = true; inp.disabled = true; inp.classList.add(ok ? 'ok' : 'bad'); lp().querySelector('#elF button').remove();
    leitFb(ok, `<b>${ok ? 'Richtig!' : 'Nicht ganz.'} I<sub>b</sub> = ${fmt(t.Ib, 2)} A</b><p>${t.ph === 3 ? `I = ${fmt(t.P, 0)} W / (√3 · 400 V · ${fmt(t.cos, 2)}) = ${fmt(t.Ib, 2)} A` : `I = ${fmt(t.P, 0)} W / (230 V · ${fmt(t.cos, 2)}) = ${fmt(t.Ib, 2)} A`}</p>`);
  }
  function leitAnsIn(x, btn) {
    const g = G(), t = g.t; if (g.step !== 2 || g.done2) return; g.done2 = true;
    const ok = x === t.In; lp().querySelectorAll('[data-ein]').forEach(b => { b.disabled = true; if (+b.dataset.ein === t.In) b.classList.add('ok'); }); if (!ok) btn.classList.add('bad');
    leitFb(ok, `<b>${ok ? 'Richtig!' : 'Nicht ganz.'} B${t.In}</b><p>I<sub>b</sub> = ${fmt(t.Ib, 2)} A ≤ I<sub>n</sub> = ${t.In} A. ${x < t.In ? `B${x} wäre kleiner als I<sub>b</sub>: Der LS würde im Betrieb auslösen.` : x > t.In ? `B${x} geht auch, braucht aber eine dickere Leitung (In ≤ Iz). Nimm den kleinsten, der passt.` : ''}</p>`);
  }
  function leitAnsA(k, btn) {
    const g = G(), t = g.t; if (g.step !== 3 || g.done3) return; g.done3 = true;
    const ok = k === t.ok, iz = IZ[t.va][t.ad];
    lp().querySelectorAll('[data-eaq]').forEach(b => { b.disabled = true; if (+b.dataset.eaq === t.ok) b.classList.add('ok'); }); if (!ok) btn.classList.add('bad');
    const rows = AQ.map((a, j) => { const d = dU(t.ph, t.l, t.Ib, t.cos, a), izok = iz[j] >= t.In, dok = d.p <= 3; return j > t.ok + 1 ? '' : `<tr${j === t.ok ? ' class="hl"' : ''}><td>${fmt(a, 1)} mm²</td><td>${fmt(iz[j], 1)} A ${izok ? '✅' : '❌'}</td><td>${fmt(d.d, 2)} V = ${fmt(d.p, 2)} % ${dok ? '✅' : '❌'}</td></tr>`; }).join('');
    leitFb(ok, `<b>${ok ? 'Richtig!' : 'Nicht ganz.'} ${fmt(AQ[t.ok], 1)} mm²</b><p>ΔU = ${t.ph === 3 ? '√3' : '2'} · ${t.l} m · ${fmt(t.Ib, 2)} A · ${fmt(t.cos, 2)} / (56 · A)</p><div class="lb-tbl"><table><tr><th>A</th><th>Iz ≥ ${t.In} A?</th><th>ΔU ≤ 3 %?</th></tr>${rows}</table></div>`, true);
  }
  function leitNextOrEnd() {
    const g = G();
    if (g.step < 3) { g.step++; leitStep(); return; }
    g.done1 = g.done2 = g.done3 = false;
    if (g.i >= 5) { const res = K.finish('leitung', g.score, g.xp); K.W().innerHTML = K.endScreen('leitung', 'Leitungs-Check', g.score, 15, res, 'leitung', `<p>Selbst rechnen mit eigenen Werten: <button class="lb-link" data-lab="einfo" data-ejump="e-lt">Leitungsrechner</button></p>`); K.hud(''); }
    else leitNext();
  }

  /* ================= Abschalt-Check ================= */
  function abTask() {
    const ty = pick(['yn', 'yn', 'yn', 'zmax', 'ik', 'best']), ch = pick(['B', 'B', 'B', 'C']), In = pick([6, 10, 13, 16, 16, 20, 25, 32]), Ia = CHAR[ch] * In, zmax = U0 / Ia;
    if (ty === 'yn') {
      let f; do { f = 0.45 + Math.random() * 0.95; } while (Math.abs(f - 1) < 0.06);
      const zs = Math.round(zmax * f * 100) / 100, ok = zs * Ia <= U0;
      return { ty, ch, In, Ia, zmax, zs, ok, q: `<b>${ch}${In}</b>, TN-System 230 V. Gemessene Schleifenimpedanz <b>Z<sub>s</sub> = ${fmt(zs, 2)} Ω</b>. Ist die Abschaltbedingung erfüllt?`,
        way: [`I<sub>a</sub> = ${CHAR[ch]} · ${In} A = ${Ia} A (Typ ${ch}: sicher magnetisch bei ${CHAR[ch]} × In)`, `Z<sub>s,max</sub> = U<sub>0</sub> / I<sub>a</sub> = 230 V / ${Ia} A = ${fmt(zmax, 2)} Ω`, `${fmt(zs, 2)} Ω ${ok ? '≤' : '>'} ${fmt(zmax, 2)} Ω → <b>${ok ? 'erfüllt' : 'nicht erfüllt'}</b>${ok ? '' : ': größerer Querschnitt, kürzere Leitung, kleinerer LS oder RCD.'}`] };
    }
    if (ty === 'zmax') return { ty, ch, In, Ia, ans: zmax, unit: 'Ω', q: `Wie groß darf <b>Z<sub>s</sub></b> bei einem <b>${ch}${In}</b> höchstens sein? (U<sub>0</sub> = 230 V)`, way: [`I<sub>a</sub> = ${CHAR[ch]} · ${In} A = ${Ia} A`, `Z<sub>s,max</sub> = 230 V / ${Ia} A = ${fmt(zmax, 2)} Ω`] };
    if (ty === 'ik') { const zs = pick([0.4, 0.5, 0.8, 1, 1.15, 1.5, 2, 2.3]), ik = U0 / zs; return { ty, ans: ik, unit: 'A', q: `Gemessen: <b>Z<sub>s</sub> = ${fmt(zs, 2)} Ω</b>. Wie groß ist der <b>Kurzschlussstrom</b> I<sub>k</sub> bei einem Körperschluss? (U<sub>0</sub> = 230 V)`, way: [`I<sub>k</sub> = U<sub>0</sub> / Z<sub>s</sub> = 230 V / ${fmt(zs, 2)} Ω = ${fmt(ik, 0)} A`, `Danach vergleichen: Ist I<sub>k</sub> ≥ I<sub>a</sub> des LS? Dann löst er schnell genug aus.`] }; }
    const zs = pick([0.9, 1.1, 1.3, 1.6, 2.0, 2.5, 3.2]), cand = [10, 13, 16, 20, 25, 32], okIn = cand.filter(x => zs * 5 * x <= U0).pop();
    if (!okIn) return abTask();
    return { ty, zs, okIn, cand, q: `Gemessen: <b>Z<sub>s</sub> = ${fmt(zs, 2)} Ω</b>. Welcher ist der <b>größte B-Automat</b>, der die Abschaltbedingung noch erfüllt?`, way: [`I<sub>a,max</sub> = 230 V / ${fmt(zs, 2)} Ω = ${fmt(U0 / zs, 0)} A`, `Typ B: I<sub>n</sub> ≤ I<sub>a</sub> / 5 = ${fmt(U0 / zs / 5, 1)} A → <b>B${okIn}</b>`] };
  }
  function abStart() {
    const g = gameById('abschalt');
    K.frame(g.h, K.startScreen(g, `<p>Bedingung: <b>Z<sub>s</sub> · I<sub>a</sub> ≤ U<sub>0</sub></b>. Rechne mit U<sub>0</sub> = 230 V, I<sub>a</sub> = 5 × I<sub>n</sub> (Typ B) bzw. 10 × I<sub>n</sub> (Typ C).</p><button class="btn" data-lab="go">Los geht’s</button>`));
    K.setG({ id: 'abschalt' });
  }
  function abGo() { K.setG({ id: 'abschalt', score: 0, xp: 0, i: 0 }); K.W().innerHTML = '<div id="lbQ"></div>'; abNext(); }
  function abNext() {
    const g = G(); g.i++; g.done = false; g.t = abTask(); K.hud(`Messung ${g.i}/10 · ${g.score} ✓`);
    const t = g.t; let body = '';
    if (t.ty === 'yn') body = `<div class="row lb-yn"><button class="btn" data-eyn="1">✅ Ja</button><button class="btn" data-eyn="0">❌ Nein</button></div>`;
    else if (t.ty === 'best') body = `<div class="opts lb-opts el-opts2">${t.cand.map(x => `<button class="opt" data-ebest="${x}">B${x}</button>`).join('')}</div>`;
    else body = `<form class="lb-form" id="elF" autocomplete="off"><label>Ergebnis in ${t.unit}<input class="lb-in" id="elA" inputmode="decimal" placeholder="z. B. 2,87"></label><button class="btn" type="submit">Prüfen</button></form>`;
    document.getElementById('lbQ').innerHTML = `<div class="el-meter"><span>⏱️</span><div><small>Installationstester</small><b>${t.zs ? 'Z<sub>s</sub> ' + fmt(t.zs, 2) + ' Ω' : t.ch ? t.ch + t.In : '—'}</b></div></div><p class="lb-task">${t.q}</p>${body}<div id="lbFb"></div>`;
    if (t.ty === 'zmax' || t.ty === 'ik') setTimeout(() => { const i = document.getElementById('elA'); if (i) i.focus(); }, 50);
  }
  function abFb(ok, head) {
    const g = G(), t = g.t; g.done = true;
    if (ok) { g.score++; g.xp += 2; K.flash(true); } else K.flash(false);
    document.getElementById('lbFb').innerHTML = `<div class="lb-sol ${ok ? 'ok' : 'bad'}"><b>${head}</b><ol class="lb-steps">${t.way.map(x => `<li>${x}</li>`).join('')}</ol></div><div class="row"><button class="btn" data-lab="enext">${g.i >= 10 ? 'Ergebnis' : 'Weiter'}</button></div>`;
    const nb = lp().querySelector('[data-lab="enext"]'); if (nb) nb.focus();
    K.hud(`Messung ${g.i}/10 · ${g.score} ✓`);
  }
  function abYN(v, btn) {
    const g = G(), t = g.t; if (g.done || t.ty !== 'yn') return;
    const ok = (v === '1') === t.ok; lp().querySelectorAll('[data-eyn]').forEach(b => { b.disabled = true; }); btn.classList.add(ok ? 'ok' : 'bad');
    abFb(ok, ok ? 'Richtig!' : 'Nicht ganz.');
  }
  function abBest(x, btn) {
    const g = G(), t = g.t; if (g.done || t.ty !== 'best') return;
    const ok = x === t.okIn; lp().querySelectorAll('[data-ebest]').forEach(b => { b.disabled = true; if (+b.dataset.ebest === t.okIn) b.classList.add('ok'); }); if (!ok) btn.classList.add('bad');
    abFb(ok, ok ? 'Richtig! B' + t.okIn : 'Nicht ganz. Lösung: B' + t.okIn);
  }
  function abCheck() {
    const g = G(), t = g.t, inp = document.getElementById('elA'); if (!inp || g.done) return;
    const v = num(inp.value); if (v === null) { A().toast('Bitte eine Zahl eingeben'); return; }
    const ok = close(v, t.ans); inp.disabled = true; inp.classList.add(ok ? 'ok' : 'bad'); lp().querySelector('#elF button').remove();
    abFb(ok, (ok ? 'Richtig! ' : 'Nicht ganz. Lösung: ') + fmt(sig(t.ans, 3), 2) + ' ' + t.unit);
  }
  function abNextOrEnd() {
    const g = G();
    if (g.i >= 10) { const res = K.finish('abschalt', g.score, g.xp); K.W().innerHTML = K.endScreen('abschalt', 'Abschalt-Check', g.score, 10, res, 'abschalt'); K.hud(''); }
    else abNext();
  }

  /* ================= Infoseite E-Technik ================= */
  const TOC = [['e-grund', 'Grundgrößen'], ['e-ohm', 'Ohm & Leistung'], ['e-rp', 'Reihe & parallel'], ['e-ac', 'Wechsel- & Drehstrom'], ['e-lt', 'Leitungen'], ['e-ls', 'LS & RCD'], ['e-zs', 'Abschaltbedingung'], ['e-sk', 'Schutzklassen & IP'], ['e-farb', 'Farben & Netze'], ['e-pruef', 'Prüfen'], ['e-led', 'LED'], ['e-cheat', 'Spickzettel']];
  const inp = (id, label, val, ph, extra) => `<label>${label}<input class="lb-in" id="${id}" inputmode="decimal" value="${val}" placeholder="${ph || ''}" autocomplete="off" ${extra || ''}></label>`;
  const sel = (id, label, opts, v) => `<label>${label}<select class="lb-in" id="${id}">${opts.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  function infoHTML() {
    return `<div class="lb-info el-info">
    <div class="lb-toc">${TOC.map(([id, t]) => `<a href="#${id}" data-jump="${id}">${t}</a>`).join('')}</div>

    <section id="e-grund"><span class="tag">Grundlagen</span><h2>Die Grundgrößen</h2>
    <div class="lb-tbl"><table><tr><th>Größe</th><th>Zeichen</th><th>Einheit</th><th>Bild im Kopf</th></tr>
    <tr><td>Spannung</td><td>U</td><td>Volt (V)</td><td>Druck in der Wasserleitung</td></tr><tr><td>Strom</td><td>I</td><td>Ampere (A)</td><td>Wassermenge pro Sekunde</td></tr>
    <tr><td>Widerstand</td><td>R</td><td>Ohm (Ω)</td><td>Engstelle im Rohr</td></tr><tr><td>Leistung</td><td>P</td><td>Watt (W)</td><td>Was pro Sekunde umgesetzt wird</td></tr>
    <tr><td>Energie</td><td>W</td><td>kWh, Ws (J)</td><td>Leistung mal Zeit, das zahlst du</td></tr></table></div>
    <h3>Vorsilben: der Fehler Nr. 1</h3>
    <div class="lb-tbl"><table><tr><th>Vorsilbe</th><th>Faktor</th><th>Beispiel</th></tr><tr><td>M (Mega)</td><td>· 1.000.000</td><td>1 MΩ = 1.000.000 Ω</td></tr><tr><td>k (Kilo)</td><td>· 1.000</td><td>4,7 kΩ = 4.700 Ω</td></tr><tr><td>m (Milli)</td><td>/ 1.000</td><td>20 mA = 0,02 A</td></tr><tr><td>µ (Mikro)</td><td>/ 1.000.000</td><td>100 µF = 0,0001 F</td></tr></table></div>
    <div class="lb-ex">Erst alles in Grundeinheiten (V, A, Ω, W) umrechnen, dann in die Formel. Am Ende wieder schön machen: 0,0255 A = 25,5 mA.</div></section>

    <section id="e-ohm"><span class="tag">Ohm & Leistung</span><h2>Ohm-Dreieck und Leistung</h2>
    <div class="lb-formula"><div><b>Spannung</b><span>U = R · I</span></div><div><b>Strom</b><span>I = U / R</span></div><div><b>Widerstand</b><span>R = U / I</span></div><div><b>Leistung</b><span>P = U · I</span></div><div><b>Leistung (I, R)</b><span>P = I² · R</span></div><div><b>Leistung (U, R)</b><span>P = U² / R</span></div><div><b>Energie</b><span>W = P · t</span></div><div><b>Wirkungsgrad</b><span>η = P<sub>ab</sub> / P<sub>zu</sub></span></div></div>
    <p>Trick Ohm-Dreieck: U oben, R und I unten. Gesuchtes abdecken: nebeneinander heißt mal, übereinander heißt geteilt.</p>
    <div class="lb-live"><b>Rechner: Gib zwei Werte ein, der Rest kommt von selbst.</b><div class="lb-form lb-sn">${inp('eU', 'U in V', '12')}${inp('eI', 'I in A', '')}${inp('eR', 'R in Ω', '470')}${inp('eP', 'P in W', '')}</div><div id="eOhmOut"></div></div>
    <div class="lb-live"><b>Rechner: Energie und Kosten</b><div class="lb-form lb-sn">${inp('eWp', 'Leistung in W', '300')}${inp('eWh', 'Stunden pro Tag', '24')}${inp('eWd', 'Tage', '365')}${inp('eWc', 'Preis €/kWh', '0,35')}</div><div id="eWOut"></div></div>
    <div class="row"><button class="btn" data-lab="ohmblitz">⚡ Ohm-Blitz spielen</button></div></section>

    <section id="e-rp"><span class="tag">Schaltungen</span><h2>Reihe, parallel, gemischt</h2>
    <div class="lb-formula"><div><b>Reihe</b><span>R = R1 + R2 + …</span></div><div><b>Parallel</b><span>1/R = 1/R1 + 1/R2 + …</span></div><div><b>2 parallel</b><span>R = R1·R2 / (R1+R2)</span></div><div><b>Spannungsteiler</b><span>U2 = U · R2 / (R1+R2)</span></div></div>
    <p><b>Reihe:</b> Strom überall gleich, Spannungen teilen sich auf. <b>Parallel:</b> Spannung überall gleich, Ströme teilen sich auf. R<sub>ges</sub> ist dann kleiner als der kleinste Einzelwert.</p>
    <p><b>Kirchhoff:</b> Knotenregel: Was in einen Knoten fließt, fließt auch raus. Maschenregel: Die Teilspannungen in einer Masche ergeben zusammen die Quellenspannung.</p>
    <p><b>Gemischt:</b> Immer von innen nach außen. Erst die Parallelgruppe zu einem Widerstand zusammenfassen, dann mit dem Rest addieren.</p>
    <div class="lb-live"><b>Rechner: Widerstände mit Komma oder Semikolon trennen</b><div class="lb-form lb-sn"><label>Widerstände in Ω<input class="lb-in" id="eRs" value="100; 220; 470" autocomplete="off"></label>${inp('eRu', 'Spannung U in V', '12')}</div><div id="eRpOut"></div></div>
    <div class="row"><button class="btn" data-lab="schalt">🔀 Schaltungs-Knacker</button></div></section>

    <section id="e-ac"><span class="tag">Wechsel- & Drehstrom</span><h2>230 V, 400 V und cos φ</h2>
    <p>Die Steckdose liefert 230 V Effektivwert, 50 Hz. Der Spitzenwert ist 230 V · √2 ≈ 325 V. Im Drehstromnetz gibt es drei Außenleiter L1, L2, L3, jeweils 120° verschoben. Zwischen L und N: 230 V. Zwischen zwei Außenleitern: <b>400 V = √3 · 230 V</b>.</p>
    <div class="lb-formula"><div><b>Wirkleistung 1~</b><span>P = U · I · cos φ</span></div><div><b>Wirkleistung 3~</b><span>P = √3 · U · I · cos φ</span></div><div><b>Scheinleistung</b><span>S = U · I (VA)</span></div><div><b>Blindleistung</b><span>Q = √(S² − P²) (var)</span></div></div>
    <p>Bei rein ohmscher Last (Heizung) ist cos φ = 1. Netzteile mit aktiver PFC liegen meist über 0,9. USVs werden oft in VA angegeben: Die Scheinleistung belastet Leitung und Sicherung.</p>
    <div class="lb-live"><b>Rechner: Strom aus Leistung</b><div class="lb-form lb-sn">${inp('eAp', 'Leistung P in W', '11000')}${inp('eAc', 'cos φ', '1')}${sel('eAn', 'Netz', [['1', '230 V, 1-phasig'], ['3', '400 V, 3-phasig']], '3')}</div><div id="eAcOut"></div></div></section>

    <section id="e-lt"><span class="tag">Sperrfach</span><h2>Leitungen dimensionieren</h2>
    <div class="lb-box"><b>Die goldene Regel: I<sub>b</sub> ≤ I<sub>n</sub> ≤ I<sub>z</sub></b><br>Betriebsstrom ≤ Nennstrom der Schutzeinrichtung ≤ Strombelastbarkeit der Leitung. Beim LS-Schalter ist damit auch die zweite Bedingung (I<sub>2</sub> ≤ 1,45 · I<sub>z</sub>) automatisch erfüllt.</div>
    <h3>In 4 Schritten</h3><ol class="lb-steps lg"><li><b>I<sub>b</sub></b> aus der Leistung rechnen.</li><li><b>LS</b> wählen: kleinster Nennstrom ≥ I<sub>b</sub>.</li><li><b>Querschnitt</b> mit I<sub>z</sub> ≥ I<sub>n</sub> aus der Tabelle (Verlegeart, Anzahl belasteter Adern, Temperatur, Häufung).</li><li><b>Spannungsfall</b> prüfen, bei Bedarf größer werden. Am Ende noch die Abschaltbedingung.</li></ol>
    <div class="lb-formula"><div><b>ΔU 1-phasig</b><span>2 · l · I · cos φ / (κ · A)</span></div><div><b>ΔU 3-phasig</b><span>√3 · l · I · cos φ / (κ · A)</span></div><div><b>κ Kupfer</b><span>56 m/(Ω·mm²)</span></div><div><b>Grenze Wohnbau</b><span>3 % ab Zähler</span></div></div>
    <h3>Strombelastbarkeit I<sub>z</sub> (Auszug)</h3>
    <div class="lb-tbl"><table><tr><th>A in mm²</th>${Object.keys(IZ).map(v => `<th>${v}</th>`).join('')}</tr>${AQ.map((a, k) => `<tr><td><b>${fmt(a, 1)}</b></td>${Object.keys(IZ).map(v => `<td>${fmt(IZ[v][2][k], 1)} / ${fmt(IZ[v][3][k], 1)}</td>`).join('')}</tr>`).join('')}</table></div>
    <p class="lb-small">Werte in A für 2 / 3 belastete Adern, PVC-isolierte Kupferleitung, 30 °C Umgebung (IEC 60364-5-52, Grundlage der DIN VDE 0298-4). A1: Aderleitungen im Rohr in wärmegedämmter Wand · B1: Aderleitungen im Rohr auf der Wand · B2: Mantelleitung im Rohr auf der Wand · C: Mantelleitung direkt auf der Wand. Dein Tabellenbuch rechnet nach DIN VDE 0298-4 mit 25 °C, die Werte sind dort etwas höher. In der Prüfung zählt das Tabellenbuch. Häufung und Wärme senken I<sub>z</sub> weiter (Umrechnungsfaktoren).</p>
    <div class="lb-live"><b>Leitungsrechner</b><div class="lb-form lb-sn">${sel('eLn', 'Netz', [['1', '230 V, 1-phasig'], ['3', '400 V, 3-phasig']], '1')}${inp('eLp', 'Leistung P in W', '3000')}${inp('eLc', 'cos φ', '1')}${inp('eLl', 'Länge l in m', '30')}${sel('eLv', 'Verlegeart', Object.keys(IZ).map(v => [v, v + ': ' + VA[v]]), 'C')}${sel('eLa', 'Querschnitt', AQ.map((a, k) => [String(k), fmt(a, 1) + ' mm²']), '1')}</div><div id="eLtOut"></div></div>
    <div class="row"><button class="btn" data-lab="leitung">📏 Leitungs-Check spielen</button></div></section>

    <section id="e-ls"><span class="tag">Schutzeinrichtungen</span><h2>LS-Schalter und RCD (FI)</h2>
    <p><b>LS-Schalter</b> schützen die <b>Leitung</b>: thermisch (Bimetall) bei Überlast, magnetisch bei Kurzschluss in Millisekunden.</p>
    <div class="lb-tbl"><table><tr><th>Typ</th><th>Magnetisch sicher bei</th><th>Einsatz</th></tr><tr><td><b>B</b></td><td>3 bis 5 × I<sub>n</sub></td><td>Steckdosen, Licht, Standard</td></tr><tr><td><b>C</b></td><td>5 bis 10 × I<sub>n</sub></td><td>Hohe Einschaltströme: viele Netzteile, Motoren, Trafos</td></tr><tr><td><b>D</b></td><td>10 bis 20 × I<sub>n</sub></td><td>Sehr hohe Einschaltströme (Schweißgeräte, große Trafos)</td></tr></table></div>
    <p><b>RCD/FI</b> schützt <b>Menschen</b>: Er vergleicht Hin- und Rückstrom. Fehlt etwas, fließt es über einen Fehler (vielleicht über dich) ab. Ab 30 mA Differenz schaltet er in Millisekunden ab.</p>
    <div class="lb-tbl"><table><tr><th>RCD</th><th>Wofür</th></tr><tr><td>30 mA</td><td>Zusätzlicher Personenschutz, Pflicht für Steckdosen bis 32 A</td></tr><tr><td>300 mA</td><td>Brandschutz</td></tr><tr><td>Typ A</td><td>Wechsel- und pulsierende Gleichfehlerströme (Standard)</td></tr><tr><td>Typ B</td><td>zusätzlich glatte Gleichfehlerströme (Frequenzumrichter, Ladetechnik)</td></tr></table></div></section>

    <section id="e-zs"><span class="tag">Sperrfach</span><h2>Abschaltbedingung</h2>
    <div class="lb-box"><b>Z<sub>s</sub> · I<sub>a</sub> ≤ U<sub>0</sub></b> → Z<sub>s</sub> ≤ 230 V / I<sub>a</sub><br>Z<sub>s</sub>: Schleifenimpedanz (L bis PE, mit dem Installationstester gemessen) · I<sub>a</sub>: Strom, bei dem die Schutzeinrichtung in der geforderten Zeit sicher auslöst. TN-System, 230 V, Endstromkreise bis 32 A: <b>0,4 s</b>, Verteilerstromkreise: 5 s.</div>
    <p>Für LS-Schalter nimmst du die obere Grenze des magnetischen Auslösers: B → 5 × I<sub>n</sub>, C → 10 × I<sub>n</sub>. Weil die Leitung im Betrieb warm wird, rechnet man in der Praxis mit Reserve: Der Messwert sollte unter etwa 2/3 von Z<sub>s,max</sub> liegen.</p>
    <div class="lb-live"><b>Zs-Rechner</b><div class="lb-form lb-sn">${sel('eZt', 'Kennlinie', [['B', 'B (5 × In)'], ['C', 'C (10 × In)'], ['D', 'D (20 × In)']], 'B')}${sel('eZi', 'Nennstrom In', INS.map(x => [String(x), x + ' A']), '16')}${inp('eZm', 'Gemessen Zs in Ω (optional)', '1,2')}</div><div id="eZsOut"></div></div>
    <div class="row"><button class="btn" data-lab="abschalt">⏱️ Abschalt-Check spielen</button></div></section>

    <section id="e-sk"><span class="tag">Schutz</span><h2>Schutzklassen und IP-Codes</h2>
    <div class="lb-tbl"><table><tr><th>Klasse</th><th>Prinzip</th><th>Beispiel</th></tr><tr><td><b>I</b> ⏚</td><td>Gehäuse am Schutzleiter, Fehler → Abschaltung</td><td>PC mit Metallgehäuse, Server</td></tr><tr><td><b>II</b> ⧈</td><td>Doppelte oder verstärkte Isolierung, kein PE</td><td>Laptop-Netzteil, Föhn</td></tr><tr><td><b>III</b> ◇</td><td>Schutzkleinspannung (SELV/PELV)</td><td>Geräte an 12 V, 24 V aus Sicherheitstrafo</td></tr></table></div>
    <p><b>IP-Code:</b> erste Ziffer = Schutz gegen Fremdkörper und Berührung (0–6), zweite Ziffer = Schutz gegen Wasser (0–9). Ein X heißt „nicht geprüft“.</p>
    <div class="lb-live"><label>IP-Code entschlüsseln<input class="lb-in mono" id="eIp" value="IP54" autocomplete="off" autocapitalize="characters"></label><div id="eIpOut"></div></div>
    <div class="row"><button class="btn" data-lab="sperr">🛡️ Sperrfach-Blitz</button></div></section>

    <section id="e-farb"><span class="tag">Sperrfach</span><h2>Aderfarben und Netzsysteme</h2>
    <div class="lb-tbl"><table><tr><th>Farbe</th><th>Leiter</th></tr><tr><td>🟢🟡 Grün-gelb</td><td>PE (Schutzleiter), PEN. Nur dafür!</td></tr><tr><td>🔵 Blau</td><td>N (Neutralleiter)</td></tr><tr><td>🟤 Braun</td><td>L1</td></tr><tr><td>⚫ Schwarz</td><td>L2</td></tr><tr><td>⚪ Grau</td><td>L3</td></tr></table></div>
    <p>Farben sind ein Hinweis, kein Beweis. Vor dem Arbeiten: 5 Sicherheitsregeln und mit dem zweipoligen Spannungsprüfer messen.</p>
    <div class="lb-tbl"><table><tr><th>Netz</th><th>Aufbau</th><th>Für IT</th></tr><tr><td>TN-C</td><td>N und PE als PEN zusammen</td><td>ungünstig: Ströme auf Schirmen und Datenleitungen</td></tr><tr><td>TN-C-S</td><td>erst PEN, ab Aufteilung getrennt</td><td>ok ab Aufteilungspunkt</td></tr><tr><td>TN-S</td><td>N und PE getrennt ab Einspeisung</td><td><b>ideal</b></td></tr><tr><td>TT</td><td>Körper über eigenen Anlagenerder</td><td>mit RCD</td></tr><tr><td>IT</td><td>Einspeisung nicht oder hochohmig geerdet</td><td>z. B. OP-Säle: erster Fehler schaltet nicht ab</td></tr></table></div></section>

    <section id="e-pruef"><span class="tag">Sperrfach</span><h2>Geräte prüfen (DIN VDE 0701-0702)</h2>
    <p>Reihenfolge: Sichtprüfung → Schutzleiterwiderstand (SK I) → Isolationswiderstand → Schutzleiter- bzw. Berührungsstrom → Funktionsprüfung → Dokumentation.</p>
    <div class="lb-tbl"><table><tr><th>Messung</th><th>Grenzwert</th></tr><tr><td>Schutzleiterwiderstand</td><td>≤ 0,3 Ω bis 5 m, je weitere 7,5 m + 0,1 Ω, max. 1 Ω</td></tr><tr><td>Isolationswiderstand SK I</td><td>≥ 1 MΩ (mit Heizelementen ≥ 0,3 MΩ)</td></tr><tr><td>Isolationswiderstand SK II</td><td>≥ 2 MΩ</td></tr><tr><td>Isolationswiderstand SK III</td><td>≥ 0,25 MΩ</td></tr><tr><td>Schutzleiterstrom</td><td>≤ 3,5 mA</td></tr><tr><td>Berührungsstrom</td><td>≤ 0,5 mA</td></tr></table></div></section>

    <section id="e-led"><span class="tag">Bauteile</span><h2>LED-Vorwiderstand</h2>
    <div class="lb-formula"><div><b>Vorwiderstand</b><span>R = (U − U<sub>F</sub>) / I</span></div><div><b>Leistung am R</b><span>P = (U − U<sub>F</sub>) · I</span></div></div>
    <p>U<sub>F</sub> grob: rot ≈ 2 V, grün ≈ 2,2 V, blau und weiß ≈ 3 bis 3,2 V. Danach den nächsthöheren Normwert (E12) nehmen.</p>
    <div class="lb-live"><div class="lb-form lb-sn">${inp('eDu', 'Versorgung U in V', '12')}${inp('eDf', 'U<sub>F</sub> in V', '2')}${inp('eDi', 'Strom in mA', '20')}</div><div id="eLedOut"></div></div></section>

    <section id="e-cheat"><span class="tag">Spickzettel</span><h2>Alles auf einen Blick</h2>
    <div class="lb-formula"><div><b>Ohm</b><span>U = R · I</span></div><div><b>Leistung</b><span>P = U · I</span></div><div><b>Drehstrom</b><span>P = √3 · U · I · cos φ</span></div><div><b>Leitung</b><span>Ib ≤ In ≤ Iz</span></div><div><b>Spannungsfall</b><span>2 · l · I · cos φ / (κ · A)</span></div><div><b>Abschaltung</b><span>Zs · Ia ≤ U0</span></div><div><b>Abschaltzeit</b><span>0,4 s (≤ 32 A, 230 V)</span></div><div><b>RCD</b><span>30 mA Personenschutz</span></div></div>
    <div class="row"><button class="btn" data-act="run" data-m="el">❓ E-Technik-Quiz</button><button class="btn ghost" data-lab="home">🎮 Zu den Spielen</button></div></section>
    </div>`;
  }
  function openInfo(jump) {
    K.setG(null); K.stopTimer(); A().st().labTab = 'el';
    K.frame('E-Technik & Sperrfach: Infoseite', infoHTML());
    lp().dataset.mode = 'info';
    calcAll();
    A().ev('learn_open', { topic: 'el-info' });
    if (jump) setTimeout(() => { const s = document.getElementById(jump); if (s) lp().scrollTo({ top: s.offsetTop - 70 }); }, 60);
  }
  const $ = id => document.getElementById(id);
  const v = id => { const e = $(id); return e ? num(e.value) : null; };
  const res = pairs => `<div class="lb-res">${pairs.map(([k, x]) => `<div><small>${k}</small><b>${x}</b></div>`).join('')}</div>`;
  function calcOhm() {
    const o = $('eOhmOut'); if (!o) return;
    let U = v('eU'), I = v('eI'), R = v('eR'), P = v('eP');
    const given = [U, I, R, P].filter(x => x !== null && x > 0).length;
    if (given !== 2) { o.innerHTML = `<p class="lb-small">${given > 2 ? 'Nur zwei Felder ausfüllen, die anderen leer lassen.' : 'Noch ' + (2 - given) + ' Wert(e) eintragen. Die anderen Felder leer lassen.'}</p>`; return; }
    let way = '';
    if (U && I) { R = U / I; P = U * I; way = 'R = U / I, P = U · I'; }
    else if (U && R) { I = U / R; P = U * U / R; way = 'I = U / R, P = U² / R'; }
    else if (U && P) { I = P / U; R = U * U / P; way = 'I = P / U, R = U² / P'; }
    else if (I && R) { U = R * I; P = I * I * R; way = 'U = R · I, P = I² · R'; }
    else if (I && P) { U = P / I; R = P / (I * I); way = 'U = P / I, R = P / I²'; }
    else if (R && P) { U = Math.sqrt(P * R); I = Math.sqrt(P / R); way = 'U = √(P · R), I = √(P / R)'; }
    o.innerHTML = res([['Spannung U', q(U, 'V')], ['Strom I', q(I, 'A')], ['Widerstand R', q(R, 'Ω')], ['Leistung P', q(P, 'W')]]) + `<p class="lb-small">Gerechnet mit ${way}.</p>`;
  }
  function calcW() {
    const o = $('eWOut'); if (!o) return;
    const P = v('eWp'), h = v('eWh'), d = v('eWd'), c = v('eWc');
    if (!(P > 0 && h > 0 && d > 0)) { o.innerHTML = '<p class="lb-small">Leistung, Stunden und Tage eintragen.</p>'; return; }
    const W = P * h * d / 1000;
    o.innerHTML = res([['Energie W', fmt(sig(W, 4), 1) + ' kWh'], ['Kosten', c > 0 ? q(W * c, '€') : '–']]) + `<p class="lb-small">W = ${fmt(P / 1000, 3)} kW · ${fmt(h, 1)} h · ${fmt(d, 0)} = ${fmt(sig(W, 4), 1)} kWh${c > 0 ? ' · ' + fmt(c, 2) + ' €/kWh' : ''}</p>`;
  }
  function calcRp() {
    const o = $('eRpOut'); if (!o) return;
    const rs = String(($('eRs') || {}).value || '').split(/[;\s]+|,(?=\s)/).map(num).filter(x => x > 0), U = v('eRu');
    if (rs.length < 1) { o.innerHTML = '<p class="lb-small">Werte wie „100; 220; 470“ eintragen.</p>'; return; }
    const s = rs.reduce((a, b) => a + b, 0), p = par(...rs);
    o.innerHTML = res([['Reihe R<sub>ges</sub>', q(s, 'Ω')], ['Parallel R<sub>ges</sub>', q(p, 'Ω')], ['Strom Reihe', U > 0 ? q(U / s, 'A') : '–'], ['Strom parallel', U > 0 ? q(U / p, 'A') : '–']])
      + (U > 0 ? `<p class="lb-small">Reihe, Teilspannungen: ${rs.map((r, i) => 'U' + (i + 1) + ' = ' + q(U / s * r, 'V')).join(' · ')}<br>Parallel, Teilströme: ${rs.map((r, i) => 'I' + (i + 1) + ' = ' + q(U / r, 'A')).join(' · ')}</p>` : '');
  }
  function calcAc() {
    const o = $('eAcOut'); if (!o) return;
    const P = v('eAp'), c = v('eAc'), n = +(($('eAn') || {}).value || 1);
    if (!(P > 0 && c > 0 && c <= 1)) { o.innerHTML = '<p class="lb-small">Leistung und cos φ (0 bis 1) eintragen.</p>'; return; }
    const I = n === 3 ? P / (S3 * 400 * c) : P / (U0 * c), S = P / c;
    o.innerHTML = res([['Strom I' + (n === 3 ? ' pro Außenleiter' : ''), q(I, 'A')], ['Scheinleistung S', fmt(sig(S, 4), 0) + ' VA'], ['Blindleistung Q', fmt(sig(Math.sqrt(Math.max(0, S * S - P * P)), 4), 0) + ' var'], ['Passender LS', 'B' + (INS.find(x => x >= I - 1e-9) || '> 63')]])
      + `<p class="lb-small">${n === 3 ? `I = ${fmt(P, 0)} W / (√3 · 400 V · ${fmt(c, 2)})` : `I = ${fmt(P, 0)} W / (230 V · ${fmt(c, 2)})`} = ${fmt(sig(I, 3), 2)} A</p>`;
  }
  function calcLt() {
    const o = $('eLtOut'); if (!o) return;
    const n = +$('eLn').value, P = v('eLp'), c = v('eLc'), l = v('eLl'), va = $('eLv').value, k = +$('eLa').value;
    if (!(P > 0 && c > 0 && c <= 1 && l > 0)) { o.innerHTML = '<p class="lb-small">Leistung, cos φ und Länge eintragen.</p>'; return; }
    const Ib = n === 3 ? P / (S3 * 400 * c) : P / (U0 * c), In = INS.find(x => x >= Ib - 1e-9), iz = IZ[va][n === 3 ? 3 : 2][k], d = dU(n, l, Ib, c, AQ[k]);
    const okI = In && In <= iz, okU = d.p <= 3;
    const better = AQ.findIndex((a, j) => In && IZ[va][n === 3 ? 3 : 2][j] >= In && dU(n, l, Ib, c, a).p <= 3);
    o.innerHTML = res([['Betriebsstrom I<sub>b</sub>', fmt(sig(Ib, 3), 2) + ' A'], ['LS (kleinster passender)', In ? 'B' + In : 'über 63 A'], ['I<sub>z</sub> (' + va + ', ' + (n === 3 ? 3 : 2) + ' Adern)', fmt(iz, 1) + ' A ' + (okI ? '✅' : '❌')], ['Spannungsfall', fmt(d.d, 2) + ' V = ' + fmt(d.p, 2) + ' % ' + (okU ? '✅' : '❌')]])
      + `<p class="lb-sol ${okI && okU ? 'ok' : 'bad'}">${okI && okU ? `Passt: ${fmt(Ib, 2)} A ≤ ${In} A ≤ ${fmt(iz, 1)} A und ΔU ≤ 3 %. Abschaltbedingung noch messen!` : `Passt nicht. ${!okI ? 'I<sub>z</sub> ist kleiner als I<sub>n</sub>. ' : ''}${!okU ? 'Spannungsfall über 3 %. ' : ''}${better >= 0 ? 'Kleinster passender Querschnitt: <b>' + fmt(AQ[better], 1) + ' mm²</b>.' : 'Auch 16 mm² reicht nicht: Leitung kürzen oder Last aufteilen.'}`}</p>`;
  }
  function calcZs() {
    const o = $('eZsOut'); if (!o) return;
    const ch = $('eZt').value, In = +$('eZi').value, Ia = CHAR[ch] * In, zmax = U0 / Ia, zm = v('eZm');
    o.innerHTML = res([['I<sub>a</sub>', CHAR[ch] + ' · ' + In + ' A = ' + Ia + ' A'], ['Z<sub>s,max</sub>', fmt(zmax, 2) + ' Ω'], ['Praxis-Reserve (2/3)', fmt(zmax * 2 / 3, 2) + ' Ω'], ['Kurzschlussstrom', zm > 0 ? fmt(U0 / zm, 0) + ' A' : '–']])
      + (zm > 0 ? `<p class="lb-sol ${zm <= zmax ? 'ok' : 'bad'}">${fmt(zm, 2)} Ω ${zm <= zmax ? '≤' : '>'} ${fmt(zmax, 2)} Ω → Abschaltbedingung <b>${zm <= zmax ? 'erfüllt' : 'nicht erfüllt'}</b>.${zm <= zmax && zm > zmax * 2 / 3 ? ' Aber knapp: Mit warmer Leitung wird es eng.' : ''}</p>` : '');
  }
  function calcIp() {
    const o = $('eIpOut'); if (!o) return;
    const m = String(($('eIp') || {}).value || '').toUpperCase().replace(/\s/g, '').match(/^(?:IP)?([0-6X])([0-9X])K?$/);
    if (!m) { o.innerHTML = '<p class="lb-small">Format: IP54, IP2X, IPX4 …</p>'; return; }
    const a = m[1], b = m[2];
    o.innerHTML = res([['1. Ziffer ' + a + ': Fremdkörper', a === 'X' ? 'nicht geprüft' : IP1[+a]], ['2. Ziffer ' + b + ': Wasser', b === 'X' ? 'nicht geprüft' : b === '9' ? 'Hochdruck- und Dampfstrahl' : IP2[+b]]]);
  }
  function calcLed() {
    const o = $('eLedOut'); if (!o) return;
    const U = v('eDu'), uf = v('eDf'), I = v('eDi');
    if (!(U > 0 && uf > 0 && I > 0)) { o.innerHTML = '<p class="lb-small">Alle drei Werte eintragen.</p>'; return; }
    if (U <= uf) { o.innerHTML = '<p class="lb-sol bad">U muss größer sein als U<sub>F</sub>.</p>'; return; }
    const R = (U - uf) / (I / 1000), Rn = e12up(R), In = (U - uf) / Rn;
    o.innerHTML = res([['Vorwiderstand', q(R, 'Ω')], ['Normwert E12', q(Rn, 'Ω')], ['Strom mit Normwert', q(In, 'A')], ['Leistung am R', q((U - uf) * In, 'W')]]);
  }
  function calcAll() { calcOhm(); calcW(); calcRp(); calcAc(); calcLt(); calcZs(); calcIp(); calcLed(); }
  const CALC = { eU: calcOhm, eI: calcOhm, eR: calcOhm, eP: calcOhm, eWp: calcW, eWh: calcW, eWd: calcW, eWc: calcW, eRs: calcRp, eRu: calcRp, eAp: calcAc, eAc: calcAc, eAn: calcAc, eLn: calcLt, eLp: calcLt, eLc: calcLt, eLl: calcLt, eLv: calcLt, eLa: calcLt, eZt: calcZs, eZi: calcZs, eZm: calcZs, eIp: calcIp, eDu: calcLed, eDf: calcLed, eDi: calcLed };

  /* ---------- Einstieg & Events ---------- */
  const mine = () => { const g = G(); return g && GAMES.some(x => x.id === g.id); };
  const plugin = {
    id: 'el', emo: '⚡', name: 'E-Technik', GAMES,
    panelHTML,
    starts: { einfo: () => openInfo(), ohmblitz: () => blitzStart('ohmblitz'), sperr: () => blitzStart('sperr'), osi: () => blitzStart('osi'), schalt: schaltStart, leitung: leitStart, abschalt: abStart },
    go: { ohmblitz: blitzGo, sperr: blitzGo, osi: blitzGo, leitung: leitGo, abschalt: abGo },
    onClick(e, t) {
      const ej = t.closest('[data-ejump]'); if (ej) { e.preventDefault(); openInfo(ej.dataset.ejump); return true; }
      const ea = t.closest('[data-eans]'); if (ea) { blitzAns(+ea.dataset.eans, ea); return true; }
      const lv = t.closest('[data-eslvl]'); if (lv) { schaltGo(+lv.dataset.eslvl); return true; }
      const ein = t.closest('[data-ein]'); if (ein) { leitAnsIn(+ein.dataset.ein, ein); return true; }
      const eaq = t.closest('[data-eaq]'); if (eaq) { leitAnsA(+eaq.dataset.eaq, eaq); return true; }
      const yn = t.closest('[data-eyn]'); if (yn) { abYN(yn.dataset.eyn, yn); return true; }
      const eb = t.closest('[data-ebest]'); if (eb) { abBest(+eb.dataset.ebest, eb); return true; }
      const nx = t.closest('[data-lab="enext"]'); if (nx && mine()) { const id = G().id; if (id === 'schalt') schaltNextOrEnd(); else if (id === 'leitung') leitNextOrEnd(); else if (id === 'abschalt') abNextOrEnd(); return true; }
      return false;
    },
    onSubmit(e) {
      if (e.target.id !== 'elF') return false; e.preventDefault();
      const g = G(); if (!g) return true;
      if (g.id === 'schalt') schaltCheck(); else if (g.id === 'leitung') leitCheck1(); else if (g.id === 'abschalt') abCheck();
      return true;
    },
    onInput(e) { const f = CALC[e.target.id]; if (f) { f(); return true; } return false; },
    onKey(e) {
      if (!mine()) return false;
      const g = G();
      if ((g.id === 'ohmblitz' || g.id === 'sperr' || g.id === 'osi') && K.timerOn() && /^[1-4]$/.test(e.key)) { const b = lp().querySelectorAll('.lb-opts .opt')[+e.key - 1]; if (b) b.click(); e.preventDefault(); return true; }
      if (e.key === 'Enter' && e.target === document.body) { const n = lp().querySelector('[data-lab="enext"],[data-lab="go"]'); if (n) { n.click(); e.preventDefault(); return true; } }
      return false;
    },
    init(kit) { K = kit; lp().addEventListener('change', e => { const f = CALC[e.target.id]; if (f) f(); }); },
    css: `
.el-q{font-size:21px;font-weight:750;line-height:1.4;text-align:center;margin:6px 0 4px}
.el-svg{display:block;width:100%;max-width:420px;margin:6px auto 0;color:var(--ink)}
.el-card{border:2px solid var(--line);border-radius:16px;padding:12px 14px;margin:4px 0 10px}.el-card>b{display:block;font-size:17px;margin-bottom:6px}
.el-kv{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:14px}.el-kv span{color:var(--mute);font-weight:700}
.el-opts2{grid-template-columns:1fr 1fr}.el-opts2 .opt{text-align:center}.el-sm{display:block;font-size:13px;font-weight:650;opacity:.8}
.el-meter{display:flex;gap:12px;align-items:center;border-radius:16px;padding:10px 14px;background:#16181b;color:#9ff5b0;font-family:ui-monospace,monospace;margin-bottom:6px}.el-meter span{font-size:30px}.el-meter small{display:block;color:#7c8a80;font-size:11px;text-transform:uppercase;letter-spacing:.06em}.el-meter b{font-size:24px}
.el-info select.lb-in{font-size:16px;appearance:auto}
.lb-tbl tr.hl td{font-weight:800;background:rgb(19 145 74/.12)}`
  };
  LAB.register(plugin);
  LAB._el = { circuitSVG, ohmTask, sperrTask, osiTask, schaltTask, leitTask, abTask, num, q, dU, IZ, e12up, close };
})();
