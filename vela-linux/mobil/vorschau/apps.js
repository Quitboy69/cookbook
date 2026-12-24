/* Vela Mobile – Vorschau: die Apps. Rechner, Uhr, Kalender, Notizen, Musik, Fotos und Terminal arbeiten wirklich.
   Telefon, Nachrichten, Wetter und Laden zeigen Beispiele, denn hier gibt es weder Netz noch SIM-Karte. */
'use strict';
{
  const { $, $$, esc, ik, stand, sichern, setzeWert, hinweis, melde, oeffne, ebene, takt, app } = Vela;
  const zwei = n => String(n).padStart(2, '0');
  const jetzt = () => new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const schluessel = d => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
  const schalterzeile = (name, text, i, farbe, klein = '') => `<button type="button" role="switch" data-wert="${name}" aria-checked="${!!stand[name]}"><span class="eck" style="background:${farbe}">${ik(i)}</span><span class="mitte">${text}${klein ? `<small>${klein}</small>` : ''}</span><span class="schalter"></span></button>`;
  const schalten = w => { w.addEventListener('click', e => { const b = e.target.closest('[role=switch]'); if (b) setzeWert(b.dataset.wert, !stand[b.dataset.wert]) }) };
  const schalterStand = w => $$('[role=switch]', w).forEach(b => b.setAttribute('aria-checked', !!stand[b.dataset.wert]));
  const reiter = l => `<nav class="reiter">${l.map(([id, t, i], n) => `<button type="button" data-reiter="${id}" aria-pressed="${!n}">${ik(i)}${t}</button>`).join('')}</nav>`;
  const beiReiter = (w, f) => w.addEventListener('click', e => { const b = e.target.closest('[data-reiter]'); if (!b) return; $$('[data-reiter]', w).forEach(r => r.setAttribute('aria-pressed', r === b)); f(b.dataset.reiter) });

  // --- Telefon und Kontakte (erfundene Namen, Nummern aus dem Bereich für Filme und Serien) ---
  const LEUTE = [['Jonas', '0176 04069042', '#c93d78'], ['Mira', '0171 3920017', '#7a4df0'], ['Oma Greta', '040 66969321', '#b9541c'], ['Werkstatt', '030 23125014', '#1f78bd'], ['Zuhause', '089 99998765', '#0f8472']];
  const wer = (n, f) => `<span class="wer" style="background:${f}">${esc(n[0])}</span>`;
  const anrufe = [['Mira', 'Gestern', 1], ['Werkstatt', 'Dienstag', 0], ['Oma Greta', 'Montag', 1]];
  const anrufen = (name, nummer) => {
    if (/^(11[02]|116117|911|999)$/.test(nummer.replace(/\D/g, ''))) { hinweis('Nur eine Vorschau: Im Notfall bitte mit deinem echten Telefon anrufen'); return }
    if (Vela.vorne() !== 'telefon') oeffne('telefon');
    const w = Vela.stapel.find(k => k.id === 'telefon').el, a = document.createElement('section'), p = LEUTE.find(l => l[0] === name), ab = Date.now() + 2600;
    a.className = 'anruf'; a.setAttribute('aria-label', 'Anruf');
    a.innerHTML = `${wer(name, p ? p[2] : '#1f78bd')}<h1></h1><p class="a-zeit">Ruft an …</p><p class="klein">Vorschau, hier klingelt nirgends ein Telefon</p>
      <div class="a-knoepfe"><button type="button" aria-pressed="false"><span>${ik('stumm')}</span>Stumm</button><button type="button" aria-pressed="false"><span>${ik('tasten')}</span>Tasten</button><button type="button" aria-pressed="false"><span>${ik('ton')}</span>Laut</button></div>
      <button type="button" class="gruen rot" aria-label="Auflegen">${ik('auflegen')}</button>`;
    $('h1', a).textContent = name; w.append(a);
    const zeit = () => { const s = Math.floor((Date.now() - ab) / 1000); if (s >= 0) $('.a-zeit', a).textContent = `${zwei(Math.floor(s / 60))}:${zwei(s % 60)}` }; takt.add(zeit);
    a.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('rot')) { takt.delete(zeit); a.remove(); anrufe.unshift([name, jetzt(), 0]); if ($('[data-reiter=anrufe][aria-pressed=true]', w)) $('[data-reiter=anrufe]', w).click() }
      else b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    });
  };
  const leuteListe = () => `<div class="liste">${LEUTE.map(([n, t, f]) => `<button type="button" data-wen="${n}">${wer(n, f)}<span class="mitte"><b>${n}</b><small>${t}</small></span></button>`).join('')}</div>`;
  app('telefon', { name: 'Telefon', auch: 'anrufen anruf call', bau(w) {
    w.innerHTML = `<div class="rolle"></div>${reiter([['anrufe', 'Anrufe', 'uhr'], ['leute', 'Kontakte', 'person'], ['tasten', 'Tasten', 'tasten']])}`;
    const r = $('.rolle', w); let nr = '';
    const zeige = t => {
      if (t === 'anrufe') r.innerHTML = `<h1>Anrufe</h1><div class="liste">${anrufe.map(([n, z, rein]) => { const p = LEUTE.find(l => l[0] === n); return `<button type="button" data-wen="${esc(n)}">${wer(n, p ? p[2] : '#1f78bd')}<span class="mitte"><b>${esc(n)}</b><small>${rein ? 'Angenommen' : 'Gewählt'}</small></span><span class="ende">${esc(z)}</span></button>` }).join('')}</div><p class="probe">Beispiel-Anrufe</p>`;
      if (t === 'leute') r.innerHTML = `<h1>Kontakte</h1>${leuteListe()}<p class="probe">Beispiel-Kontakte</p>`;
      if (t === 'tasten') { r.innerHTML = `<p class="t-nummer" aria-live="polite"></p><div class="t-tasten">${[...'123456789*0#'].map(z => `<button type="button" data-taste="${z}">${z}</button>`).join('')}<button type="button" data-weg aria-label="Letzte Ziffer löschen">${ik('links')}</button><button type="button" class="gruen" data-los aria-label="Anrufen">${ik('hoerer')}</button><span></span></div>`; $('.t-nummer', r).textContent = nr }
    };
    beiReiter(w, zeige); zeige('anrufe');
    r.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.wen) { const p = LEUTE.find(l => l[0] === b.dataset.wen); anrufen(b.dataset.wen, p ? p[1] : b.dataset.wen); return }
      if (b.dataset.taste && nr.length < 16) nr += b.dataset.taste; else if ('weg' in b.dataset) nr = nr.slice(0, -1);
      else if ('los' in b.dataset) { if (nr) anrufen(nr, nr); else hinweis('Tippe zuerst eine Nummer'); return }
      $('.t-nummer', r).textContent = nr;
    });
  } });
  app('kontakte', { name: 'Kontakte', auch: 'adressbuch leute', bau(w) {
    w.innerHTML = `<div class="rolle"><h1>Kontakte</h1>${leuteListe()}<p class="probe">Beispiel-Kontakte</p></div>`;
    w.addEventListener('click', e => {
      const b = e.target.closest('.rolle [data-wen]'); if (!b) return;
      const [n, t, f] = LEUTE.find(l => l[0] === b.dataset.wen);
      const u = ebene(w, n, `<div class="stand">${wer(n, f)}<h1>${n}</h1><p>${t}</p><div class="nav"><button type="button" class="haupt" data-an>${ik('hoerer')}Anrufen</button><button type="button" class="haupt" data-sms>${ik('senden')}Schreiben</button></div></div>`, { zurueck: 'Kontakte' });
      $('[data-an]', u).addEventListener('click', () => anrufen(n, t)); $('[data-sms]', u).addEventListener('click', () => { oeffne('nachrichten'); chatAuf(n) });
    });
  } });

  // --- Nachrichten ---
  const CHATS = {
    Mira: { farbe: '#7a4df0', start: [[0, 'Hast du das neue System schon drauf?'], [1, 'Gerade am Ausprobieren'], [0, 'Und, läuft es?']], antwort: ['Klingt gut!', 'Schick mal ein Foto davon', 'Haha, genau so', 'Bin in zehn Minuten da'] },
    Jonas: { farbe: '#c93d78', start: [[1, 'Kommst du heute noch online?'], [0, 'Ja, nach dem Essen']], antwort: ['Alles klar', 'Welcher Kernel ist das?', 'Ich bin dabei'] },
    'Oma Greta': { farbe: '#b9541c', start: [[0, 'Rufst du am Wochenende an?'], [1, 'Na klar, am Sonntag']], antwort: ['Das ist lieb von dir', 'Zieh dich warm an'] },
  };
  const verlauf = n => stand.chats[n] ||= CHATS[n].start.map(([ich, text]) => ({ ich, text }));
  const blase = m => `<div class="blase${m.ich ? ' ich' : ''}">${esc(m.text)}</div>`;
  let chatListe = () => {}, chatAuf = () => {};
  app('nachrichten', { name: 'Nachrichten', auch: 'sms chat schreiben', bau(w) {
    w.innerHTML = '<div class="rolle"></div>'; const r = $('.rolle', w);
    chatListe = () => { r.innerHTML = `<h1>Nachrichten</h1><div class="liste">${Object.keys(CHATS).map(n => `<button type="button" data-chat="${n}">${wer(n, CHATS[n].farbe)}<span class="mitte"><b>${n}</b><small>${esc(verlauf(n).at(-1).text)}</small></span></button>`).join('')}</div><p class="probe">Beispiel-Chats, die Antworten kommen aus der Vorschau</p>` };
    chatListe(); r.addEventListener('click', e => { const b = e.target.closest('[data-chat]'); if (b) chatAuf(b.dataset.chat) });
    chatAuf = n => {
      if (!CHATS[n]) { hinweis(`Mit ${n} gibt es noch keinen Chat`); return }
      $$('.ebene', w).forEach(e => e.remove());
      const u = ebene(w, n, `<div class="rolle"><div class="chat">${verlauf(n).map(blase).join('')}</div></div><form class="schreib"><input type="text" id="n-text" placeholder="Nachricht" aria-label="Nachricht an ${n}" autocomplete="off" enterkeyhint="send"><button aria-label="Senden">${ik('senden')}</button></form>`, { zurueck: 'Alle', fort: chatListe });
      const roll = $('.rolle', u), chat = $('.chat', u), feld = $('input', u), unten = () => { roll.scrollTop = roll.scrollHeight }; unten();
      $('form', u).addEventListener('submit', e => {
        e.preventDefault(); const text = feld.value.trim(); if (!text) return;
        feld.value = ''; const v = verlauf(n); v.push({ ich: 1, text }); chat.insertAdjacentHTML('beforeend', blase(v.at(-1))); unten(); sichern();
        setTimeout(() => { chat.insertAdjacentHTML('beforeend', '<div class="blase tippt"><i></i><i></i><i></i></div>'); unten() }, 700);
        setTimeout(() => {
          const l = CHATS[n].antwort, m = { ich: 0, text: l[v.filter(m => m.ich).length % l.length] }; v.push(m); sichern(); $('.tippt', chat)?.remove();
          if (u.isConnected && Vela.vorne() === 'nachrichten') { chat.insertAdjacentHTML('beforeend', blase(m)); unten() } else { chatListe(); if (!stand.ruhe) { melde('nachrichten', n, m.text); hinweis(`${n}: ${m.text}`) } }
        }, 2300);
      });
    };
  } });

  // --- Internet ---
  app('internet', { name: 'Internet', auch: 'firefox browser web surfen', bau(w) {
    const l = [['Wikipedia', 'https://de.wikipedia.org/', '#4a5478'], ['Debian', 'https://www.debian.org/', '#b3184a'], ['Mozilla', 'https://www.mozilla.org/de/', '#1f5fd0']];
    w.innerHTML = `<div class="rolle"><h1>Internet</h1><input type="search" id="i-feld" placeholder="Suchen im Netz" aria-label="Suchen im Netz" autocomplete="off"><p class="i-los"><a class="haupt" target="_blank" rel="noopener" href="https://duckduckgo.com/">Bei DuckDuckGo suchen</a></p><h2>Lesezeichen</h2><div class="liste">${l.map(([n, u, f]) => `<a href="${u}" target="_blank" rel="noopener"><span class="eck" style="background:${f}">${n[0]}</span><span class="mitte"><b>${n}</b><small>${u.slice(8, -1)}</small></span>${ik('rechts')}</a>`).join('')}</div><p class="probe">Seiten öffnen sich außerhalb der Vorschau. Im echten System läuft hier Firefox.</p></div>`;
    const feld = $('input', w), los = $('.haupt', w);
    feld.addEventListener('input', () => { los.href = 'https://duckduckgo.com/?q=' + encodeURIComponent(feld.value.trim()) });
    feld.addEventListener('keydown', e => { if (e.key === 'Enter') { feld.blur(); los.click() } });
  } });

  // --- Kamera und Fotos ---
  const LANDSCHAFT = [['nordwind.jpg', 'Nordwind'], ['morgen.jpg', 'Morgenröte'], ['mitternacht.jpg', 'Mitternacht']];
  const fotos = () => [...Vela.bilder.map((u, i) => [u, `Eigenes Bild ${Vela.bilder.length - i}`]), ...LANDSCHAFT];
  app('kamera', { name: 'Kamera', auch: 'foto bild aufnehmen', klasse: 'c-app', dunkel: true, bau(w) {
    w.innerHTML = `<div class="sucher"><i style="background-image:url(morgen.jpg)"></i><em></em><div class="c-zoom">${[[1, '1×'], [2, '2×'], [3, '3×']].map(([z, t]) => `<button type="button" data-zoom="${z}" aria-pressed="${z === 1}">${t}</button>`).join('')}</div></div>
      <p class="c-text">Der Auslöser öffnet deine echte Kamera. Das Bild bleibt auf deinem Gerät.</p>
      <div class="c-fuss"><button type="button" class="c-letztes" aria-label="Letztes Bild"></button><label class="ausloeser"><input type="file" id="c-datei" accept="image/*" capture="environment" aria-label="Foto aufnehmen"></label><span></span></div>`;
    const letztes = () => { $('.c-letztes', w).style.backgroundImage = `url("${fotos()[0][0]}")` }; letztes();
    w.addEventListener('click', e => {
      const z = e.target.closest('[data-zoom]'); if (z) { $$('[data-zoom]', w).forEach(b => b.setAttribute('aria-pressed', b === z)); $('.sucher i', w).style.transform = `scale(${z.dataset.zoom})` }
      if (e.target.closest('.c-letztes')) oeffne('fotos');
    });
    $('input', w).addEventListener('change', e => {
      const d = e.target.files[0]; if (!d || !d.type.startsWith('image/')) return;
      Vela.bilder.unshift(URL.createObjectURL(d)); e.target.value = ''; letztes(); $('.sucher em', w).animate([{ opacity: 1 }, { opacity: 0 }], 350); fotosNeu(); hinweis('Bild liegt jetzt in Fotos');
    });
  } });
  let fotosNeu = () => {};
  app('fotos', { name: 'Fotos', auch: 'bilder galerie', bau(w) {
    w.innerHTML = '<div class="rolle"></div>'; const r = $('.rolle', w);
    fotosNeu = () => { r.innerHTML = `<h1>Fotos</h1><div class="f-gitter">${fotos().map(([u, t], i) => `<button type="button" data-bild="${i}" aria-label="${t}" style="background-image:url(&quot;${u}&quot;)"></button>`).join('')}</div>${Vela.bilder.length ? '' : '<p class="probe">Mach mit der Kamera ein Bild, dann liegt es hier</p>'}` }; fotosNeu();
    r.addEventListener('click', e => {
      const b = e.target.closest('[data-bild]'); if (!b) return;
      const u = ebene(w, 'Fotos', `<div class="strecke" tabindex="0" role="group" aria-label="Bilder, mit den Pfeiltasten blättern">${fotos().map(([u, t]) => `<i role="img" aria-label="${t}" style="background-image:url(&quot;${u}&quot;)"></i>`).join('')}</div>`, { zurueck: 'Alle' }), s = $('.strecke', u);
      s.scrollLeft = +b.dataset.bild * s.clientWidth; Vela.mausbahn(s);
    });
  } });

  // --- Rechner: Punkt vor Strich, Komma, Prozent, Wiederholen mit = ---
  const rechne = teile => {
    const a = [...teile];
    for (let i = 1; i < a.length;) if (a[i] === '×' || a[i] === '÷') a.splice(i - 1, 3, a[i] === '×' ? a[i - 1] * a[i + 1] : a[i - 1] / a[i + 1]); else i += 2;
    let e = a[0]; for (let i = 1; i < a.length; i += 2) e = a[i] === '+' ? e + a[i + 1] : e - a[i + 1];
    return +e.toPrecision(12);
  };
  const zahlText = s => {
    const n = +s; if (!Number.isFinite(n)) return 'Fehler';
    if (n && (Math.abs(n) >= 1e10 || Math.abs(n) < 1e-7)) return n.toExponential(4).replace('.', ',').replace('e+', 'e');
    const t = /e/.test(s) ? n.toFixed(12).replace(/0+$/, '') : s, [ganz, rest] = t.replace('-', '').split('.');
    return (t[0] === '-' ? '−' : '') + ganz.replace(/\B(?=(\d{3})+$)/g, '.') + (rest === undefined ? '' : ',' + rest.slice(0, 9));
  };
  app('rechner', { name: 'Rechner', auch: 'taschenrechner rechnen mathe', klasse: 'r-app', dunkel: true, bau(w) {
    const T = ['C', '±', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', ',', 'weg', '='], NAMEN = { C: 'Löschen', '±': 'Vorzeichen', '%': 'Prozent', '÷': 'Geteilt durch', '×': 'Mal', '−': 'Minus', '+': 'Plus', '=': 'Ist gleich', ',': 'Komma', weg: 'Letzte Ziffer löschen' };
    w.innerHTML = `<p class="r-zahl" aria-live="polite">0</p><div class="r-tasten">${T.map(t => `<button type="button" data-t="${t}" class="${'C±%'.includes(t) ? 'oben' : '÷×−+='.includes(t) ? 'art' : ''}"${NAMEN[t] ? ` aria-label="${NAMEN[t]}"` : ''}>${t === 'weg' ? ik('links') : t}</button>`).join('')}</div>`;
    let ein = '0', teile = [], frisch = true, letzte = null;
    const zeige = () => { const z = $('.r-zahl', w), t = zahlText(ein); z.textContent = t; z.style.fontSize = Math.min(76, 76 * 7.6 / t.length) + 'px'; $$('.art', w).forEach(b => b.setAttribute('aria-pressed', frisch && teile.at(-1) === b.dataset.t)) };
    const taste = t => {
      if (ein === 'NaN' || /Infinity/.test(ein)) { ein = '0'; teile = []; frisch = true; if (t === 'C') { zeige(); return } }
      if (/^\d$/.test(t)) { if (frisch) { ein = t; frisch = false } else if (ein.replace(/\D/g, '').length < 10) ein = ein === '0' ? t : ein === '-0' ? '-' + t : ein + t }
      else if (t === ',') { if (frisch) { ein = '0.'; frisch = false } else if (!ein.includes('.')) ein += '.' }
      else if (t === 'weg') { if (!frisch) { ein = ein.slice(0, -1); if (ein === '' || ein === '-') ein = '0' } }
      else if (t === 'C') { ein = '0'; frisch = true; teile = []; letzte = null }
      else if (t === '±') { ein = ein[0] === '-' ? ein.slice(1) : '-' + ein }
      else if (t === '%') { ein = String(+(+ein / 100).toPrecision(12)); frisch = true; if (teile.length) frisch = false }
      else if (t === '=') {
        if (teile.length) { letzte = [teile.at(-1), +ein]; ein = String(rechne([...teile, +ein])); teile = [] } else if (letzte) ein = String(rechne([+ein, ...letzte]));
        frisch = true;
      } else {
        if (frisch && teile.length) teile[teile.length - 1] = t; else teile.push(+ein, t);
        const zahlen = teile.slice(0, -1); let ab = 0;   // Zwischenergebnis zeigen
        if (t === '×' || t === '÷') for (let i = 1; i < zahlen.length; i += 2) if (zahlen[i] === '+' || zahlen[i] === '−') ab = i + 1;
        ein = String(rechne(zahlen.slice(ab))); frisch = true;
      }
      zeige();
    };
    w.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) taste(b.dataset.t) });
    addEventListener('keydown', e => {
      if (Vela.vorne() !== 'rechner' || e.ctrlKey || e.metaKey) return;
      const t = { '*': '×', '/': '÷', '-': '−', '.': ',', Enter: '=', Backspace: 'weg', Delete: 'C' }[e.key] || e.key; if (T.includes(t)) { e.preventDefault(); taste(t) }
    });
    zeige();
  } });

  // --- Uhr: Zeit, Stoppuhr, Timer ---
  const lauf = { ab: 0, vorher: 0, an: false, runden: [] }, zaehler = { bis: 0, dauer: 0 }; let klang = null;
  const laufText = ms => `${zwei(Math.floor(ms / 60000))}:${zwei(Math.floor(ms / 1000) % 60)},${zwei(Math.floor(ms / 10) % 100)}`;
  const laufMs = () => lauf.vorher + (lauf.an ? Date.now() - lauf.ab : 0);
  const klingeln = () => { if (!klang || stand.ruhe) return; [0, .22, .44, 1, 1.22, 1.44].forEach((t, i) => { const o = klang.createOscillator(), g = klang.createGain(), a = klang.currentTime + t; o.frequency.value = [659, 784, 988][i % 3]; g.gain.setValueAtTime(.16 * stand.ton / 100, a); g.gain.exponentialRampToValueAtTime(.0001, a + .2); o.connect(g).connect(klang.destination); o.start(a); o.stop(a + .21) }) };
  takt.add(() => { if (zaehler.bis && Date.now() >= zaehler.bis) { const m = zaehler.dauer / 60000; zaehler.bis = 0; klingeln(); melde('uhr', 'Timer', `${m} ${m === 1 ? 'Minute ist' : 'Minuten sind'} um`); hinweis('Der Timer ist abgelaufen'); uhrNeu() } });
  let uhrNeu = () => {};
  app('uhr', { name: 'Uhr', auch: 'wecker stoppuhr timer zeit', bau(w) {
    w.innerHTML = `<div class="rolle" tabindex="0" role="region" aria-label="Zeiten"></div>${reiter([['zeit', 'Uhr', 'uhr'], ['stopp', 'Stoppuhr', 'stopp'], ['timer', 'Timer', 'timer']])}`;
    const r = $('.rolle', w); let art = 'zeit', bild = 0;
    const zeiger = () => {
      if (art === 'zeit') { const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, h = d.getHours() % 12 + m / 60; [['h', h * 30], ['m', m * 6], ['s', s * 6]].forEach(([n, g]) => $(`#u-${n}`, w)?.setAttribute('transform', `rotate(${g} 100 100)`)) }
      if (art === 'timer' && zaehler.bis) { const s = Math.max(0, Math.ceil((zaehler.bis - Date.now()) / 1000)), z = $('.u-gross', r); if (z) z.textContent = `${zwei(Math.floor(s / 60))}:${zwei(s % 60)}` }
    };
    const lauefer = () => { cancelAnimationFrame(bild); if (art !== 'stopp' || !lauf.an || Vela.vorne() !== 'uhr') return; const z = $('.u-gross', r); if (z) z.textContent = laufText(laufMs()); bild = requestAnimationFrame(lauefer) };
    uhrNeu = () => {
      if (art === 'zeit') r.innerHTML = `<h1>Uhr</h1><svg class="u-ring" viewBox="0 0 200 200" role="img" aria-label="Zeigeruhr"><circle cx="100" cy="100" r="96" fill="var(--karte)"/>${Array.from({ length: 60 }, (_, i) => `<path d="M100 ${i % 5 ? 10 : 9}V${i % 5 ? 13 : 19}" stroke="var(--${i % 5 ? 'matt' : 'text'})" stroke-width="${i % 5 ? 1.2 : 2.6}" stroke-linecap="round" transform="rotate(${i * 6} 100 100)"/>`).join('')}<path id="u-h" d="M100 106V54" stroke="var(--text)" stroke-width="7" stroke-linecap="round"/><path id="u-m" d="M100 108V28" stroke="var(--text)" stroke-width="5" stroke-linecap="round"/><path id="u-s" d="M100 118V22" stroke="var(--rot)" stroke-width="2" stroke-linecap="round"/><circle cx="100" cy="100" r="4.5" fill="var(--rot)"/></svg><div class="liste">${[['Hier', undefined], ['London', 'Europe/London'], ['New York', 'America/New_York'], ['Tokio', 'Asia/Tokyo']].map(([n, z]) => `<div><span class="mitte">${n}</span><span class="ende">${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: z })} Uhr</span></div>`).join('')}</div>`;
      if (art === 'stopp') { const ms = laufMs(); r.innerHTML = `<h1>Stoppuhr</h1><p class="u-gross">${laufText(ms)}</p><div class="u-knoepfe"><button type="button" data-u="${lauf.an ? 'runde' : 'null'}">${lauf.an ? 'Runde' : 'Null'}</button><button type="button" data-u="${lauf.an ? 'halt' : 'los'}" class="${lauf.an ? 'halt' : 'los'}">${lauf.an ? 'Stopp' : ms ? 'Weiter' : 'Start'}</button></div>${lauf.runden.length ? `<div class="liste">${lauf.runden.map((x, i) => `<div><span class="mitte">Runde ${lauf.runden.length - i}</span><span class="ende">${laufText(x)}</span></div>`).join('')}</div>` : ''}`; lauefer() }
      if (art === 'timer') { const an = zaehler.bis > Date.now(); r.innerHTML = `<h1>Timer</h1><p class="u-gross">${an ? '' : '00:00'}</p>${an ? '<div class="u-knoepfe"><button type="button" class="halt" data-u="aus">Stopp</button></div>' : `<div class="bilder3">${[1, 3, 5, 10, 15, 25].map(m => `<button type="button" class="kurz" data-min="${m}"><b>${m}</b>${m === 1 ? 'Minute' : 'Minuten'}</button>`).join('')}</div>`}` }
      zeiger();
    };
    beiReiter(w, t => { art = t; uhrNeu() }); uhrNeu(); takt.add(() => { if (Vela.vorne() === 'uhr') zeiger() });
    r.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const u = b.dataset.u;
      if (u === 'los') { lauf.ab = Date.now(); lauf.an = true } if (u === 'halt') { lauf.vorher = laufMs(); lauf.an = false } if (u === 'null') { lauf.vorher = 0; lauf.runden = [] } if (u === 'runde') lauf.runden.unshift(laufMs()); if (u === 'aus') zaehler.bis = 0;
      if (b.dataset.min) { zaehler.dauer = b.dataset.min * 60000; zaehler.bis = Date.now() + zaehler.dauer; try { klang ||= new AudioContext(); klang.resume() } catch { /* dann eben ohne Ton */ } }
      uhrNeu();
    });
  }, vor() { uhrNeu() } });

  // --- Kalender: Monat, Feiertage, eigene Termine ---
  const ostern = j => { const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433), n = Math.floor((h + l - 7 * m + 90) / 25); return new Date(j, n - 1, (h + l - 7 * m + 33 * n + 19) % 32) };
  const FEST = { '01-01': 'Neujahr', '05-01': 'Tag der Arbeit', '10-03': 'Tag der Deutschen Einheit', '12-24': 'Heiligabend', '12-25': '1. Weihnachtstag', '12-26': '2. Weihnachtstag', '12-31': 'Silvester' };
  const termine = d => {
    const l = stand.termine.filter(t => t.tag === schluessel(d)).map(t => t.text), f = FEST[schluessel(d).slice(5)]; if (f) l.unshift(f);
    const o = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - ostern(d.getFullYear())) / 864e5), b = { '-2': 'Karfreitag', 0: 'Ostersonntag', 1: 'Ostermontag', 39: 'Christi Himmelfahrt', 49: 'Pfingstsonntag', 50: 'Pfingstmontag' }[o]; if (b) l.unshift(b); return l;
  };
  Vela.naechsterTermin = () => {
    const h = new Date();
    for (let i = 0; i < 90; i++) { const d = new Date(h.getFullYear(), h.getMonth(), h.getDate() + i), t = termine(d)[0]; if (t) return `${i === 0 ? 'Heute' : i === 1 ? 'Morgen' : d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}: ${t}` }
  };
  app('kalender', { name: 'Kalender', auch: 'termin datum feiertag', bau(w, k) {
    let monat = new Date(), tag = new Date(); monat.setDate(1);
    w.innerHTML = `<div class="kopf"><button type="button" data-m="-1" aria-label="Voriger Monat">${ik('links')}</button><b></b><button type="button" data-m="1" aria-label="Nächster Monat">${ik('rechts')}</button></div><div class="rolle"><div class="k-monat"></div><h2></h2><div class="k-tag"></div><form class="schreib frei"><input type="text" id="k-text" placeholder="Neuer Termin" aria-label="Neuer Termin" autocomplete="off" maxlength="60" enterkeyhint="done"><button aria-label="Hinzufügen">${ik('plus')}</button></form></div>`;
    const zeige = k.zeige = () => {
      const j = monat.getFullYear(), m = monat.getMonth(), vor = (new Date(j, m, 1).getDay() + 6) % 7, n = new Date(j, m + 1, 0).getDate(), heute = schluessel(new Date());
      $('.kopf b', w).textContent = monat.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
      $('.k-monat', w).innerHTML = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(t => `<small>${t}</small>`).join('') + '<span></span>'.repeat(vor) + Array.from({ length: n }, (_, i) => { const d = new Date(j, m, i + 1), s = schluessel(d); return `<button type="button" data-tag="${i + 1}" class="${s === heute ? 'heute' : ''}" aria-pressed="${s === schluessel(tag)}"><span>${i + 1}</span>${termine(d).length ? '<i></i>' : ''}</button>` }).join('');
      $('h2', w).textContent = tag.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
      const l = termine(tag); $('.k-tag', w).innerHTML = l.length ? `<div class="liste">${l.map(t => { const eigen = stand.termine.some(x => x.tag === schluessel(tag) && x.text === t); return `<div><span class="mitte">${esc(t)}</span>${eigen ? `<button type="button" class="weg" aria-label="Termin löschen">${ik('muell')}</button>` : '<span class="ende">ganztägig</span>'}</div>` }).join('')}</div>` : '<p>Nichts geplant</p>';
    }; zeige();
    w.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.m) monat = new Date(monat.getFullYear(), monat.getMonth() + +b.dataset.m, 1);
      else if (b.dataset.tag) tag = new Date(monat.getFullYear(), monat.getMonth(), +b.dataset.tag);
      else if (b.classList.contains('weg')) { const t = $('.mitte', b.parentElement).textContent, i = stand.termine.findIndex(x => x.tag === schluessel(tag) && x.text === t); if (i >= 0) stand.termine.splice(i, 1); sichern(); Vela.widgets() } else return;
      zeige();
    });
    $('form', w).addEventListener('submit', e => { e.preventDefault(); const f = $('input', w), t = f.value.trim(); if (!t) return; stand.termine.push({ tag: schluessel(tag), text: t }); f.value = ''; sichern(); zeige(); Vela.widgets() });
  }, vor(w, k) { k.zeige() } });

  // --- Notizen ---
  const notizen = () => stand.notizen ||= [{ text: 'Willkommen bei Vela Mobile\nTippe hier und schreib los. Alles bleibt in diesem Browser gespeichert.', zeit: Date.now() }, { text: 'Einkaufen\nHafermilch\nBananen\nKakao', zeit: Date.now() - 864e5 }];
  app('notizen', { name: 'Notizen', auch: 'text schreiben merken', klasse: 'n-app', bau(w) {
    w.innerHTML = `<div class="kopf"><span></span><button type="button" data-neu>${ik('plus')}Neu</button></div><div class="rolle"></div>`; const r = $('.rolle', w);
    const liste = () => { const l = notizen(); r.innerHTML = `<h1>Notizen</h1>${l.length ? `<div class="liste">${l.map((n, i) => { const [a, ...b] = n.text.split('\n'); return `<button type="button" data-nr="${i}"><span class="mitte"><b>${esc(a || 'Leere Notiz')}</b><small>${new Date(n.zeit).toLocaleDateString('de-DE')} ${esc(b.join(' ').slice(0, 40))}</small></span>${ik('rechts')}</button>` }).join('')}</div>` : '<p>Noch keine Notiz</p>'}` };
    const auf = n => {
      const u = ebene(w, 'Notiz', '<textarea id="n-feld" aria-label="Notiz" placeholder="Schreib los"></textarea>', { zurueck: 'Alle', rechts: `<button type="button" data-loeschen aria-label="Notiz löschen">${ik('muell')}</button>`, fort: () => { if (!n.text.trim()) { const i = notizen().indexOf(n); if (i >= 0) notizen().splice(i, 1) } sichern(); liste() } }), t = $('textarea', u);
      t.value = n.text; t.addEventListener('input', () => { n.text = t.value; n.zeit = Date.now(); sichern() }); if (!n.text) setTimeout(() => t.focus({ preventScroll: true }), 340);
      $('[data-loeschen]', u).addEventListener('click', () => { n.text = ''; u.zu(); hinweis('Notiz gelöscht') });
    };
    liste(); w.addEventListener('click', e => { if (e.target.closest('[data-neu]')) { const n = { text: '', zeit: Date.now() }; notizen().unshift(n); auf(n) } const b = e.target.closest('[data-nr]'); if (b) auf(notizen()[b.dataset.nr]) });
  } });

  // --- Musik ---
  app('musik', { name: 'Musik', auch: 'lied song hören player', bau(w, k) {
    const a = k.ton = new Audio('musik.mp3'); a.preload = 'metadata';
    w.innerHTML = `<div class="rolle"><div class="m-cover"></div><h1>Nordwind</h1><p>Filmmusik zu Vela 27.04</p><div class="lauf"><input type="range" id="m-lauf" min="0" max="1000" value="0" aria-label="Stelle im Lied"><div><span class="m-ist">0:00</span><span class="m-ende"></span></div></div><button type="button" class="m-knopf" aria-label="Abspielen">${ik('play')}</button></div>`;
    const l = $('input', w), knopf = $('.m-knopf', w), t = s => `${Math.floor(s / 60)}:${zwei(Math.floor(s % 60))}`;
    const zeige = () => { const d = a.duration || 0; if (!l.matches(':active')) l.value = d ? a.currentTime / d * 1000 : 0; l.style.setProperty('--w', l.value / 10 + '%'); $('.m-ist', w).textContent = t(a.currentTime); $('.m-ende', w).textContent = d ? t(d) : '' };
    const stand2 = () => { knopf.innerHTML = ik(a.paused ? 'play' : 'pause'); knopf.setAttribute('aria-label', a.paused ? 'Abspielen' : 'Pause') };
    for (const e of ['timeupdate', 'loadedmetadata', 'ended']) a.addEventListener(e, zeige); for (const e of ['play', 'pause', 'ended']) a.addEventListener(e, stand2);
    knopf.addEventListener('click', () => { a.volume = stand.ton / 100; if (a.paused) a.play().catch(() => hinweis('Der Ton ließ sich nicht starten')); else a.pause() });
    l.addEventListener('input', () => { if (a.duration) a.currentTime = l.value / 1000 * a.duration; zeige() });
  }, stand(w, name) { if (name === 'ton') { const k = Vela.stapel.find(k => k.id === 'musik'); if (k) k.ton.volume = stand.ton / 100 } }, ende(w, k) { k.ton.pause() } });

  // --- Wetter (feste Beispielwerte) ---
  const wetter = Vela.wetter = { ort: 'Kiel', jetzt: 3, text: 'Wolkig, frischer Nordwind', hoch: 5, tief: 0 };
  app('wetter', { name: 'Wetter', auch: 'regen sonne temperatur', klasse: 'we-app', dunkel: true, bau(w) {
    const h = new Date().getHours(), S = [[3, 'wolke'], [3, 'wolke'], [2, 'regen'], [2, 'regen'], [1, 'wolke'], [0, 'schnee'], [0, 'schnee'], [1, 'heiter'], [2, 'heiter'], [4, 'sonne']], T = [[0, 5, 'wolke'], [-1, 3, 'schnee'], [-2, 2, 'heiter'], [0, 4, 'sonne'], [2, 6, 'regen'], [3, 7, 'heiter']];
    w.innerHTML = `<div class="rolle" tabindex="0" role="region" aria-label="Wetterbericht"><h1>${wetter.ort}</h1><p class="we-grad">${wetter.jetzt}°</p><p class="we-text">${wetter.text}</p><h2>Nächste Stunden</h2><div class="liste"><div class="we-stunden" tabindex="0" role="group" aria-label="Nächste Stunden">${S.map(([g, i], n) => `<span><span>${n ? zwei((h + n) % 24) : 'Jetzt'}</span>${ik(i)}<span>${g}°</span></span>`).join('')}</div></div><h2>Nächste Tage</h2><div class="liste">${T.map(([a, b, i], n) => { const d = new Date(); d.setDate(d.getDate() + n); return `<div><span class="we-tag">${n ? d.toLocaleDateString('de-DE', { weekday: 'short' }) : 'Heute'}</span>${ik(i)}<span>${a}°</span><span class="we-band"><i style="left:${(a + 2) / 9 * 100}%;right:${(7 - b) / 9 * 100}%"></i></span><span>${b}°</span></div>` }).join('')}</div><p class="probe">Beispielwerte, kein echter Wetterbericht</p></div>`;
  } });

  // --- Dateien ---
  app('dateien', { name: 'Dateien', auch: 'ordner dokumente download', bau(w, k) {
    k.zeige = () => { const n = notizen().length, f = fotos().length; w.innerHTML = `<div class="rolle"><h1>Dateien</h1><div class="liste">${[['Bilder', `${f} Bilder`, 'fotos', '#1f78bd'], ['Musik', '1 Lied', 'musik', '#c93d78'], ['Notizen', `${n} ${n === 1 ? 'Notiz' : 'Notizen'}`, 'notizen', '#a86400'], ['Downloads', 'Leer', '', '#0f8472']].map(([t, u, a, c]) => `<button type="button" data-zu="${a}"><span class="eck" style="background:${c}">${ik('ordner')}</span><span class="mitte"><b>${t}</b><small>${u}</small></span>${ik('rechts')}</button>`).join('')}</div></div>` };
    k.zeige(); w.addEventListener('click', e => { const b = e.target.closest('[data-zu]'); if (!b) return; if (b.dataset.zu) oeffne(b.dataset.zu); else hinweis('Dieser Ordner ist leer') });
  }, vor(w, k) { k.zeige() } });

  // --- Hafen: der App-Laden ---
  const LADEN = {
    linux: ['Eigene Apps für Linux, aus Debian und Flathub.', [['VLC', 'Videos und Musik', '#c4571a'], ['Krita', 'Malen und Zeichnen', '#c93d78'], ['Telegram', 'Nachrichten', '#1f78bd'], ['SuperTuxKart', 'Rennspiel', '#0f8472'], ['LibreOffice', 'Briefe und Tabellen', '#2f7d3a']]],
    android: ['Android-Apps laufen über Waydroid in einem abgeschotteten Bereich. Manche Bank-Apps verweigern dort den Dienst.', [['F-Droid', 'Laden für freie Apps', '#1f78bd'], ['Organic Maps', 'Karten ohne Netz', '#0f8472'], ['AntennaPod', 'Podcasts', '#7a4df0'], ['Tusky', 'Mastodon', '#2b6cb8']]],
    pc: ['Windows-Programme laufen über Wine. Nicht jedes klappt, und auf echten Handys fehlt dafür noch ein Baustein.', [['Notepad++', 'Texte bearbeiten', '#4c7a1e'], ['7-Zip', 'Archive packen', '#4a5478'], ['IrfanView', 'Bilder ansehen', '#b3184a']]],
  };
  app('hafen', { name: 'Hafen', auch: 'app laden store installieren', bau(w) {
    w.innerHTML = '<div class="rolle"><h1>Hafen</h1><div class="wahl">' + [['linux', 'Linux'], ['android', 'Android'], ['pc', 'PC']].map(([a, t], i) => `<button type="button" data-art="${a}" aria-pressed="${!i}">${t}</button>`).join('') + '</div><div class="h-teil"></div><p class="probe">Beispiele, in der Vorschau wird nichts geladen</p></div>';
    let art = 'linux'; const zeige = () => { const [text, l] = LADEN[art]; $('.h-teil', w).innerHTML = `<p>${text}</p><div class="liste">${l.map(([n, u, f]) => `<div><span class="eck" style="background:${f}">${n[0]}</span><span class="mitte"><b>${n}</b><small>${u}</small></span><button type="button" class="holen" data-app-name="${n}">${stand.geladen.includes(n) ? 'Öffnen' : 'Laden'}</button></div>`).join('')}</div>` }; zeige();
    w.addEventListener('click', e => {
      const a = e.target.closest('[data-art]'); if (a) { art = a.dataset.art; $$('[data-art]', w).forEach(b => b.setAttribute('aria-pressed', b === a)); zeige(); return }
      const b = e.target.closest('.holen'); if (!b || b.disabled) return; const n = b.dataset.appName;
      if (stand.geladen.includes(n)) { hinweis(`${n} startet erst im echten System`); return }
      b.disabled = true; let p = 0; const lade = () => { p += 7 + Math.random() * 16; if (p < 100) { b.textContent = Math.floor(p) + ' %'; setTimeout(lade, 140) } else { stand.geladen.push(n); sichern(); b.disabled = false; b.textContent = 'Öffnen' } }; lade();
    });
  } });

  // --- Einstellungen ---
  const BILDER = [['nordwind', 'Nordwind'], ['morgen', 'Morgenröte'], ['mitternacht', 'Mitternacht']];
  const UEBER = `<div class="rolle"><div class="stand kurz-stand"><h1>Vela Mobile</h1><p class="hell">27.04 „Nordwind“</p></div>
    <h2>Das ist schon gebaut</h2><p>Ein eigenes Handy-System auf Debian 13 mit eigenem Aussehen. Im virtuellen Handy startet es, sperrt mit PIN und zeigt Dock, Schalter und die Apps mit diesen Symbolen. Telefon, SMS, Kamera, Internet, Kalender und Laden sind eingebaut.</p>
    <h2>Das zeigt nur die Vorschau</h2><p>Kacheln und seitliches Blättern auf dem Startbildschirm. Im echten System scrollt die App-Übersicht nach unten.</p>
    <h2>Das fehlt noch</h2><p>Ein Abbild für ein echtes Handy. Telefonieren, Kamera und Akku sind deshalb noch auf keinem Gerät getestet.</p>
    <h2>Und das iPhone 14?</h2><p>Es startet nur Systeme, die Apple unterschrieben hat. Vela Mobile braucht darum ein Handy mit offenem Startprogramm, zum Beispiel ein Google Pixel 3a oder ein OnePlus 6. iOS-Apps laufen nur auf iOS, Android-Apps dagegen auch hier.</p></div>`;
  const hintergrundwahl = w => {
    const u = ebene(w, 'Hintergrund', `<div class="rolle"><div class="bilder3">${BILDER.map(([b, n]) => `<button type="button" data-bild="${b}" aria-pressed="${stand.bild === b}"><i style="background-image:url(${b}.jpg)"></i>${n}</button>`).join('')}</div></div>`);
    u.addEventListener('click', e => { const b = e.target.closest('[data-bild]'); if (!b) return; setzeWert('bild', b.dataset.bild); $$('[data-bild]', u).forEach(x => x.setAttribute('aria-pressed', x === b)) });
  };
  app('einstellungen', { name: 'Einstellungen', auch: 'wlan hintergrund design optionen info', bau(w) {
    w.innerHTML = `<div class="rolle"><h1>Einstellungen</h1><div class="liste">${schalterzeile('flug', 'Flugmodus', 'flug', '#b9541c')}${schalterzeile('wlan', 'WLAN', 'wlan', '#1f78bd')}${schalterzeile('funk', 'Mobile Daten', 'funk', '#0f8472')}${schalterzeile('blau', 'Bluetooth', 'blau', '#2a5fd0')}</div>
      <div class="liste"><button type="button" data-seite="bild"><span class="eck" style="background:#7a4df0">${ik('bild')}</span><span class="mitte">Hintergrund</span><span class="ende"><span class="b-name"></span>${ik('rechts')}</span></button>${schalterzeile('hell', 'Helles Design', 'sonne', '#a86400')}${schalterzeile('warm', 'Nachtlicht', 'abend', '#c93d78')}${schalterzeile('namen', 'App-Namen zeigen', 'schrift', '#4a5478')}${schalterzeile('gross', 'Große Symbole', 'raster', '#4a5478')}</div>
      <div class="liste"><button type="button" data-seite="ueber"><span class="eck" style="background:#13307a">${ik('info')}</span><span class="mitte">Über Vela Mobile</span><span class="ende">27.04${ik('rechts')}</span></button><button type="button" data-seite="neu"><span class="eck" style="background:#b3184a">${ik('erneut')}</span><span class="mitte">Vorschau zurücksetzen</span></button></div></div>`;
    schalten(w); this.stand(w);
    w.addEventListener('click', e => {
      const s = e.target.closest('[data-seite]')?.dataset.seite; if (s === 'bild') hintergrundwahl(w); if (s === 'ueber') ebene(w, 'Über Vela Mobile', UEBER);
      if (s === 'neu') { const u = ebene(w, 'Zurücksetzen', '<div class="stand"><h1>Alles auf Anfang?</h1><p>Deine Notizen, Termine und Einstellungen in dieser Vorschau werden gelöscht.</p><button type="button" class="haupt">Ja, zurücksetzen</button></div>'); $('.haupt', u).addEventListener('click', () => { Object.assign(stand, structuredClone(Vela.VORGABE)); sichern(); chatListe(); for (const k of Vela.stapel) Vela.APPS[k.id].stand?.(k.el, ''); Vela.malen(); Vela.widgets(); u.zu(); hinweis('Alles ist wieder wie am Anfang') }) }
    });
  }, stand(w) { schalterStand(w); $('.b-name', w).textContent = BILDER.find(b => b[0] === stand.bild)[1] } });
  app('feinschliff', { name: 'Feinschliff', auch: 'anpassen tweaks', bau(w) {
    w.innerHTML = `<div class="rolle"><h1>Feinschliff</h1><div class="liste">${schalterzeile('gross', 'Große Symbole', 'raster', '#4a5478', 'Für den Startbildschirm')}${schalterzeile('namen', 'App-Namen', 'schrift', '#4a5478', 'Unter den Symbolen')}${schalterzeile('ruhe', 'Nicht stören', 'mond', '#7a4df0', 'Keine Töne, keine Einblendungen')}</div></div>`; schalten(w);
  }, stand: schalterStand });

  // --- Android- und PC-Apps: wie die echten Fenster zum Einrichten ---
  const einrichten = (id, titel, text, schritte, fertig) => app(id, { name: titel, auch: 'apps einrichten wine waydroid windows', bau(w) {
    w.innerHTML = `<div class="stand"><img src="${Vela.symbol(id)}" alt=""><h1>${titel}</h1><p class="e-text">${text}</p><div class="balken" hidden><i></i></div><button type="button" class="haupt">Einrichten</button><p class="probe">Vorschau, es wird nichts installiert</p></div>`;
    const b = $('.haupt', w), t = $('.e-text', w), balken = $('.balken', w);
    b.addEventListener('click', () => {
      if (b.dataset.da) { oeffne('hafen'); $(`#fenster [data-art="${id}"]`)?.click(); return }
      b.hidden = true; balken.hidden = false; let i = 0;
      const weiter = () => { if (i < schritte.length) { t.textContent = schritte[i] + ' …'; $('i', balken).animate([{ transform: `scaleX(${i / schritte.length})` }, { transform: `scaleX(${(i + 1) / schritte.length})` }], { duration: 900, fill: 'forwards' }); i++; setTimeout(weiter, 950) } else { balken.hidden = true; b.hidden = false; b.dataset.da = 1; b.textContent = 'Beispiele ansehen'; t.textContent = fertig } }; weiter();
    });
  } });
  einrichten('android', 'Android', 'Android läuft hier in einem eigenen, abgeschotteten Bereich. Dafür wird einmalig etwa 1 GB geladen.', ['Paketquelle wird eingetragen', 'Waydroid wird geladen', 'Android wird geladen'], 'Fertig eingerichtet.');
  einrichten('pc', 'PC-Apps', 'Windows-Programme laufen hier ohne Windows, mit Wine. Nicht jedes Programm funktioniert.', ['Paketlisten werden geholt', 'Wine wird geladen', 'Wine wird eingerichtet'], 'Fertig eingerichtet.');

  // --- Karten und Mail brauchen Netz ---
  const spaeter = (id, name, auch, text) => app(id, { name, auch, bau(w) { w.innerHTML = `<div class="stand"><img src="${Vela.symbol(id)}" alt=""><h1>${name}</h1><p>${text}</p></div>` } });
  spaeter('karten', 'Karten', 'navigation route', 'Im echten System zeigt diese App die Karten von OpenStreetMap. Die Vorschau hat dafür kein Netz.');
  spaeter('post', 'Mail', 'email e-mail brief', 'Im echten System meldest du dich hier mit deinem Postfach an. Die Vorschau fragt keine Passwörter ab.');

  // --- Terminal ---
  const gestartet = Date.now();
  app('terminal', { name: 'Terminal', auch: 'konsole befehl shell', klasse: 'te-app', dunkel: true, bau(w) {
    w.innerHTML = `<div class="term" role="log"></div><form class="te-zeile"><label for="te-feld">vela $</label><input type="text" id="te-feld" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="Befehl"></form>`;
    const t = $('.term', w), f = $('input', w), alt = []; let nr = 0;
    const aus = (text, fett) => { const z = document.createElement(fett ? 'b' : 'div'); z.textContent = text; t.append(z); if (fett) t.append(document.createElement('br')); t.scrollTop = t.scrollHeight };
    const namen = () => Object.values(Vela.APPS).map(a => a.name.toLowerCase());
    const BEFEHLE = {
      hilfe: () => 'hilfe        diese Liste\ninfo         über dieses System\napps         alle Apps\nöffne NAME   App öffnen\nls, cat DATEI, echo TEXT\ndatum, uptime, clear',
      info: () => 'Vela Mobile 27.04 „Nordwind“\nBasis        Debian 13\nKernel       Linux 6.12\nOberfläche   Phosh mit eigenem Aussehen\nHier         Vorschau im Browser',
      apps: () => namen().sort((a, b) => a.localeCompare(b, 'de')).join('  '), ls: () => 'Bilder  Musik  Downloads  ' + notizen().map((n, i) => `notiz${i + 1}.txt`).join('  '),
      cat: a => { const n = notizen()[+(/^notiz(\d+)\.txt$/.exec(a)?.[1] || 0) - 1]; return n ? n.text : `cat: ${a || '(kein Name)'}: gibt es nicht` }, echo: a => a, datum: () => new Date().toLocaleString('de-DE', { dateStyle: 'full', timeStyle: 'short' }),
      uptime: () => `läuft seit ${Math.max(1, Math.round((Date.now() - gestartet) / 60000))} min`, uname: () => 'Linux vela-mobil 6.12 (Vorschau)', whoami: () => 'vela', pwd: () => '/home/vela', clear: () => { t.textContent = '' },
      öffne: a => { const id = Object.keys(Vela.APPS).find(i => Vela.APPS[i].name.toLowerCase() === a.toLowerCase() || i === a.toLowerCase()); if (!id) return `Diese App kenne ich nicht: ${a}`; setTimeout(() => oeffne(id), 150); return `${Vela.APPS[id].name} wird geöffnet` },
    };
    Object.assign(BEFEHLE, { help: BEFEHLE.hilfe, neofetch: BEFEHLE.info, date: BEFEHLE.datum, oeffne: BEFEHLE.öffne });
    aus('Vela Mobile, Terminal der Vorschau. „hilfe“ zeigt alle Befehle.');
    $('form', w).addEventListener('submit', e => {
      e.preventDefault(); const z = f.value.trim(); f.value = ''; if (!z) return; alt.push(z); nr = alt.length; aus('vela $ ' + z, true);
      const [b, ...a] = z.split(/\s+/), fn = Object.hasOwn(BEFEHLE, b) ? BEFEHLE[b] : null, r = fn ? fn(a.join(' ')) : `${b}: Befehl nicht gefunden`; if (r !== undefined) aus(r);
    });
    f.addEventListener('keydown', e => { if (e.key === 'ArrowUp' && nr > 0) f.value = alt[--nr]; if (e.key === 'ArrowDown' && nr < alt.length) f.value = alt[++nr] || '' }); t.addEventListener('click', () => { if (!getSelection().toString()) f.focus({ preventScroll: true }) });
  } });

  melde('nachrichten', 'Mira', 'Und, läuft es?', 'Beispiel');
  melde('einstellungen', 'Willkommen', 'Wisch hoch und probier alles aus', 'Jetzt');
  Vela.start();
}
