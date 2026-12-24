/* Vela Mobile – Vorschau: die Oberfläche (Sperrbildschirm, Start, Fenster, App-Wechsler, Schalter). Die Apps stehen in apps.js. */
'use strict';
{
  const $ = (s, w = document) => w.querySelector(s), $$ = (s, w = document) => [...w.querySelectorAll(s)];
  const esc = t => String(t).replace(/[&<>"']/g, z => `&#${z.charCodeAt(0)};`);
  const klemme = (w, a, b) => Math.min(b, Math.max(a, w));
  const schirm = $('#schirm'), fenster = $('#fenster'), seiten = $('#seiten'), dock = $('#dock'), sperre = $('#sperre'), finder = $('#finder');
  const wechsler = $('#wechsler'), bahn = $('#w-bahn'), schleier = $('#schleier'), mitteilungen = $('#mitteilungen'), zentrale = $('#zentrale'), strich = $('#strich');
  const ruhig = matchMedia('(prefers-reduced-motion: reduce)'), gerahmt = matchMedia('(min-width: 640px) and (min-height: 480px)');

  // --- Strichsymbole im Raster 24 × 24 ---
  const STRICH = {
    play: 'M8.5 5.5L18.5 12l-10 6.5z', pause: 'M8.5 5.5v13M15.5 5.5v13',
    links: 'M15 5l-7 7 7 7', rechts: 'M9.5 5.5L16 12l-6.5 6.5', plus: 'M12 5v14M5 12h14', haken: 'M5 12.5l4.5 4.5L19 7.5', senden: 'M12 19V5M6 11l6-6 6 6',
    lupe: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.4 15.4L20 20', wlan: 'M2.5 9a14 14 0 0 1 19 0M5.7 12.6a9.3 9.3 0 0 1 12.6 0M9 16.2a4.6 4.6 0 0 1 6 0M12 19.6v.1',
    funk: 'M5 20v-4M10 20v-8M15 20V8M20 20V4', blau: 'M7 7.5l10 9L12 21V3l5 4.5-10 9', lampe: 'M8 3h8v3.5l-2 3.2V20a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V9.7L8 6.5zM8 6.5h8M12 12.5v2',
    flug: 'M12 2.5c1 0 1.6 1 1.6 2.4v4.4l7 4.2v2.1l-7-2.2v4.4l2 1.5V21L12 20l-3.6 1v-1.7l2-1.5v-4.4l-7 2.2v-2.1l7-4.2V4.9c0-1.4.6-2.4 1.6-2.4z',
    mond: 'M20 14.2A8.4 8.4 0 1 1 9.8 4 6.8 6.8 0 0 0 20 14.2z', sonne: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
    abend: 'M3 18h18M7 18a5 5 0 0 1 10 0M12 5v4M4.6 10.6l2 2M19.4 10.6l-2 2M7 21.5h10', bild: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4L15 13l5 5M15.5 8.7v.1', schloss: 'M6 11h12v9.5H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
    ton: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.5a8 8 0 0 1 0 11', stumm: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16',
    tasten: 'M6 5.5v.1M12 5.5v.1M18 5.5v.1M6 12v.1M12 12v.1M18 12v.1M6 18.5v.1M12 18.5v.1M18 18.5v.1', hoerer: 'M6.2 3.8C4.5 4.3 3.5 5.8 3.8 7.7c1 6.6 5.9 11.5 12.5 12.5 1.9.3 3.4-.7 3.9-2.4l-3.8-2.9-2.3 1.8c-2.5-1.2-4.6-3.3-5.8-5.8l1.8-2.3z',
    auflegen: 'M3.2 15.5c-.6-1.4-.4-2.9.8-4 4.6-4 11.4-4 16 0 1.2 1.1 1.4 2.6.8 4l-4.3-.9-.3-2.9a13 13 0 0 0-8.4 0l-.3 2.9z', kamera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 10.3a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z',
    muell: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5', person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5a7.5 7.5 0 0 1 15 0', uhr: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
    timer: 'M12 5.5A7.5 7.5 0 1 0 12 20.5 7.5 7.5 0 0 0 12 5.5zM12 9.5V13M9.5 2.5h5', stopp: 'M12 5.5A7.5 7.5 0 1 0 12 20.5 7.5 7.5 0 0 0 12 5.5zM12 13l3-3M10 2.5h4M18.2 6.3l1.3-1.3',
    ordner: 'M3.5 7A1.5 1.5 0 0 1 5 5.5h4.5l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z', note: 'M9 18V6l10-2v11.5M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
    zettel: 'M6 3.5h12v17H6zM9 8h6M9 12h6M9 16h3.5', info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11.2v4.8M12 7.9v.1', schrift: 'M5 19L10.5 5h1L17 19M7 14.5h8M20 19v-5', raster: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
    wolke: 'M7 18.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 10.7a4 4 0 0 1-.7 7.8z', regen: 'M7 15a4.3 4.3 0 0 1-.4-8.6A6 6 0 0 1 18 7.6a3.8 3.8 0 0 1-.7 7.4zM8.5 18l-.8 2.5M12.5 18l-.8 2.5M16.5 18l-.8 2.5', schnee: 'M7 15a4.3 4.3 0 0 1-.4-8.6A6 6 0 0 1 18 7.6a3.8 3.8 0 0 1-.7 7.4zM8 18.5v.1M12 20.5v.1M16 18.5v.1',
    heiter: 'M9 13.5a4.5 4.5 0 1 1 5.9-6M9.5 2v1.5M3.5 8H2M5.2 3.7l1 1M13.8 3.7l-1 1M10.5 20a3.3 3.3 0 0 1-.2-6.6 4.6 4.6 0 0 1 8.9 1 2.9 2.9 0 0 1-.6 5.6z', erneut: 'M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 3.5v4h-4',
  };
  const ik = n => `<svg class="ik" viewBox="0 0 24 24" aria-hidden="true"><path d="${STRICH[n]}"/></svg>`;
  const symbol = id => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${SYMBOLE[id]}</svg>`);

  // --- Gemerkte Einstellungen, nur in diesem Browser ---
  const VORGABE = { bild: 'nordwind', hell: false, namen: true, gross: false, wlan: true, funk: true, blau: true, flug: false, lampe: false, ruhe: false, warm: false, helligkeit: 100, ton: 70, notizen: null, termine: [], chats: {}, geladen: [] };
  const stand = Object.assign({}, VORGABE);
  try { Object.assign(stand, JSON.parse(localStorage.getItem('vela-mobil') || '{}')) } catch { /* ohne Speicher läuft alles weiter */ }
  const sichern = () => { try { localStorage.setItem('vela-mobil', JSON.stringify(stand)) } catch { /* siehe oben */ } };

  // --- Maße: Am Rechner ist das Gerät verkleinert, darum werden Zeigerwerte umgerechnet ---
  let B = 390, H = 844, mass = 1, gesperrt = true, vorn = null, blatt = null, hoechste = 1;
  const stapel = [], APPS = {}, takt = new Set(), meldungen = [];
  const messen = () => {
    mass = gerahmt.matches ? Math.min(1, (innerHeight - 32) / 868) : 1;
    document.documentElement.style.setProperty('--mass', mass);
    B = schirm.offsetWidth; H = schirm.offsetHeight;
    if (!wechsler.hidden) { bahnMessen(); ordnen() }
  };
  const punkt = e => { const r = schirm.getBoundingClientRect(); return { x: (e.clientX - r.left) / mass, y: (e.clientY - r.top) / mass } };
  const ort = el => {   // Mitte und Breite eines Symbols, ohne laufende Bewegungen
    let x = el.offsetWidth / 2, y = el.offsetHeight / 2;
    for (let e = el; e && e !== schirm; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop }
    return { x: x - (seiten.contains(el) ? seiten.scrollLeft : 0), y, b: el.offsetWidth };
  };

  // --- Bewegung: nur Lage und Deckkraft, jederzeit unterbrechbar ---
  const FEDER = 'cubic-bezier(.22,.9,.28,1)';
  const setze = (el, x, y, s = 1, o = 1) => { el.style.transform = `translate3d(${x}px,${y}px,0) scale(${s})`; el.style.opacity = o };
  const anhalten = el => {
    const l = el.getAnimations().filter(a => a.id === 'flug'); if (!l.length) return;
    const c = getComputedStyle(el), t = c.transform, o = c.opacity; l.forEach(a => a.cancel()); el.style.transform = t; el.style.opacity = o;
  };
  const fliege = (el, ziel, dauer = 380, deckung = null) => {   // deckung: Zeitpunkt (0–1), bis zu dem die Deckkraft wechselt bzw. ab dem sie fällt
    anhalten(el);
    const c = getComputedStyle(el), von = { transform: c.transform === 'none' ? 'translate3d(0,0,0) scale(1)' : c.transform, opacity: c.opacity };
    setze(el, ...ziel);
    const nach = { transform: el.style.transform, opacity: el.style.opacity };
    if (ruhig.matches) return Promise.resolve(true);
    const bilder = deckung === null ? [von, nach] : [von, { opacity: +von.opacity < +nach.opacity ? nach.opacity : von.opacity, offset: deckung }, nach];
    const a = el.animate(bilder, { duration: dauer, easing: FEDER, id: 'flug' });
    return a.finished.then(() => true, () => false);
  };

  // Ziehgeste mit Geschwindigkeit. Wurde gezogen, wird der folgende Klick geschluckt.
  const ohneKlick = ms => { const halt = k => { k.preventDefault(); k.stopPropagation() }; addEventListener('click', halt, { capture: true, once: true }); setTimeout(() => removeEventListener('click', halt, true), ms) };
  const ziehen = (el, { start, weiter, ende }) => el.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary) return;
    const a = punkt(e); if (start && start(a, e) === false) return;
    let l = a, t = e.timeStamp, v = { x: 0, y: 0 }, weit = false;
    const bewegt = e => {
      const p = punkt(e), d = Math.max(1, e.timeStamp - t);
      v = { x: .7 * (p.x - l.x) / d + .3 * v.x, y: .7 * (p.y - l.y) / d + .3 * v.y }; l = p; t = e.timeStamp;
      if (!weit) { if (Math.hypot(p.x - a.x, p.y - a.y) < 8) return; weit = true; try { el.setPointerCapture(e.pointerId) } catch { /* Zeiger schon weg */ } }
      weiter(p.x - a.x, p.y - a.y, p, e);
    };
    const fertig = e => {
      removeEventListener('pointermove', bewegt); removeEventListener('pointerup', fertig); removeEventListener('pointercancel', fertig);
      if (!weit) return;
      if (e.timeStamp - t > 90) v = { x: 0, y: 0 };
      ohneKlick(50);
      ende(l.x - a.x, l.y - a.y, v, e.type === 'pointercancel');
    };
    addEventListener('pointermove', bewegt); addEventListener('pointerup', fertig); addEventListener('pointercancel', fertig);
  });
  // Kurz nach einem schnellen Wisch verschluckt der Browser den nächsten Tipp. Kommt kein Klick an, holen wir ihn nach.
  let tipp = null;
  addEventListener('pointerdown', e => { tipp = e.pointerType === 'touch' && e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp, ziel: e.target.closest?.('button, a, label') } : null }, true);
  addEventListener('click', () => { tipp = null }, true);
  addEventListener('pointerup', e => {
    const t = tipp; if (!t?.ziel || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 8 || e.timeStamp - t.t > 500) return;
    setTimeout(() => { if (tipp !== t) return; tipp = null; if (t.ziel.isConnected) { t.ziel.click(); ohneKlick(300) } }, 60);
  }, true);
  // Seitliche Bahnen lassen sich am Rechner auch mit der Maus ziehen; auf dem Handy macht das der Browser selbst
  const mausbahn = bahn => {
    let von = 0;
    ziehen(bahn, {
      start: (p, e) => { if (e.pointerType !== 'mouse') return false; von = bahn.scrollLeft },
      weiter: dx => { bahn.style.scrollSnapType = 'none'; bahn.scrollLeft = von - dx },
      ende: (dx, dy, v) => {
        const b = bahn.firstElementChild?.offsetWidth || B, ziel = Math.round((bahn.scrollLeft - v.x * 160) / b) * b;
        bahn.scrollTo({ left: ziel, behavior: 'smooth' }); setTimeout(() => { bahn.style.scrollSnapType = '' }, 420);
      },
    });
  };

  // --- Anzeige auf den Stand bringen ---
  const statusbild = () => `<svg viewBox="0 0 66 13" aria-hidden="true">${stand.flug
    ? '<path transform="translate(14 -.8) scale(.6)" d="' + STRICH.flug + '" fill="currentColor"/>'
    : `<g fill="currentColor" opacity="${stand.funk ? 1 : .35}"><rect y="8.5" width="3" height="4" rx="1"/><rect x="4.7" y="6" width="3" height="6.5" rx="1"/><rect x="9.4" y="3.2" width="3" height="9.3" rx="1"/><rect x="14.1" y=".5" width="3" height="12" rx="1"/></g>`}${stand.wlan && !stand.flug
    ? '<path d="M22.5 4.7a9.8 9.8 0 0 1 13 0M25 7.8a6 6 0 0 1 8 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="29" cy="11" r="1.6" fill="currentColor"/>' : ''}
    <rect x="41" y="1" width="22" height="11" rx="3.6" fill="none" stroke="currentColor" stroke-opacity=".5"/><rect x="42.8" y="2.8" width="15.5" height="7.4" rx="2" fill="currentColor"/><path d="M64.8 5.2v2.6" stroke="currentColor" stroke-opacity=".6" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  const malen = () => {
    schirm.dataset.bild = stand.bild;
    for (const [k, an] of [['ohne-namen', !stand.namen], ['gross', stand.gross], ['gesperrt', gesperrt]]) schirm.classList.toggle(k, an);
    schirm.toggleAttribute('data-hell', !!stand.hell);
    const dunkel = !!vorn && stand.hell && !APPS[vorn.id].dunkel && !gesperrt && finder.hidden;
    $('#leiste').classList.toggle('dunkel', dunkel && !blatt); strich.classList.toggle('dunkel', dunkel && !blatt);
    $('#l-rechts').innerHTML = statusbild();
    $('#s-lampe').setAttribute('aria-pressed', !!stand.lampe);
    $('#abdunkeln').style.opacity = (100 - stand.helligkeit) / 100 * .7; $('#waerme').style.opacity = stand.warm ? .15 : 0;
  };
  const setzeWert = (name, wert) => {
    stand[name] = wert; sichern(); malen();
    if (name === 'lampe' && wert) hinweis('Im echten System geht jetzt das Licht an');
    for (const k of stapel) APPS[k.id].stand?.(k.el, name);
    if (blatt === zentrale) zentraleFuellen();
  };
  let hinweisUhr;
  const hinweis = text => { const h = $('#hinweis'); h.textContent = text; h.classList.add('da'); clearTimeout(hinweisUhr); hinweisUhr = setTimeout(() => h.classList.remove('da'), 2600) };

  // --- Startbildschirm ---
  const SEITEN = [['fotos', 'kalender', 'uhr', 'wetter', 'karten', 'musik', 'notizen', 'rechner', 'dateien', 'hafen', 'kontakte', 'einstellungen'], ['post', 'terminal', 'android', 'pc', 'feinschliff']];
  const DOCK = ['telefon', 'nachrichten', 'internet', 'kamera'];
  const appKnopf = id => `<button type="button" class="ap" data-app="${id}"><img src="${symbol(id)}" alt="" width="64" height="64" draggable="false"><span>${APPS[id].name}</span></button>`;
  const startZeichnen = () => {
    seiten.innerHTML = SEITEN.map((s, i) => `<div class="seite" role="group" aria-label="Seite ${i + 1} von ${SEITEN.length}">${i ? '' : '<div id="widgets"></div>'}<div class="raster">${s.map(appKnopf).join('')}</div></div>`).join('');
    dock.innerHTML = DOCK.map(appKnopf).join('');
    $('#suche').innerHTML = `<span>${ik('lupe')}${SEITEN.map((_, i) => `<i${i ? '' : ' class="da"'}></i>`).join('')}</span>`;
    widgets();
  };
  const widgets = () => {
    const d = new Date(), w = Vela.wetter, t = Vela.naechsterTermin?.();
    $('#widgets').innerHTML = `<button type="button" class="w-wetter" data-app="wetter"><small>${w.ort} (Beispiel)</small><b>${w.jetzt}°</b><small class="unten">${w.text}<br>${w.hoch}° bis ${w.tief}°</small></button>
      <button type="button" class="w-kalender" data-app="kalender"><small>${d.toLocaleDateString('de-DE', { weekday: 'long' })}</small><b>${d.getDate()}</b><small class="unten"></small></button>`;
    $('.w-kalender .unten').textContent = t || 'Heute nichts geplant';
  };
  $('#start').addEventListener('click', e => { const b = e.target.closest('[data-app]'); if (b) oeffne(b.dataset.app, $('img', b) || b) });
  seiten.addEventListener('scroll', () => { const n = Math.round(seiten.scrollLeft / B); $$('#suche i').forEach((p, i) => p.classList.toggle('da', i === n)) }, { passive: true });
  mausbahn(seiten);
  ziehen(seiten, { start: (p, e) => e.pointerType !== 'mouse', weiter: () => {}, ende: (dx, dy, v, ab) => { if (!ab && dy > 60 && dy > Math.abs(dx) * 1.4) suchen() } });

  // --- Fenster ---
  const baue = id => {
    const el = document.createElement('section'), k = { id, el };
    el.className = 'app lose ' + (APPS[id].klasse || ''); el.setAttribute('aria-label', APPS[id].name); el.style.visibility = 'hidden';
    fenster.append(el); APPS[id].bau(el, k); return k;
  };
  const ruhelage = k => { if (vorn !== k) return; k.el.classList.remove('lose'); k.el.style.transform = ''; k.el.style.opacity = '' };
  const verstecke = k => { if (vorn !== k && wechsler.hidden) k.el.style.visibility = 'hidden' };
  const pausiere = k => APPS[k.id].weg?.(k.el, k);
  const oeffne = (id, quelle) => {
    if (!APPS[id]) return;
    if (gesperrt) entsperren();
    finder.hidden = true; blattZu(); wechslerZu();
    const alt = vorn; let k = stapel.find(k => k.id === id);
    if (k && k === alt) return;
    if (k) stapel.splice(stapel.indexOf(k), 1); else k = baue(id);
    stapel.push(k); vorn = k; if (alt) pausiere(alt);
    anhalten(k.el); k.el.classList.add('lose'); k.el.style.visibility = 'visible'; k.el.style.zIndex = ++hoechste;
    const z = quelle ? ort(quelle) : null;
    if (z?.b) setze(k.el, z.x - B / 2, z.y - H / 2, z.b / B, 0); else setze(k.el, 0, H * .05, .9, 0);
    malen(); APPS[id].vor?.(k.el, k);
    fliege(k.el, [0, 0, 1, 1], 400, .22).then(ok => { if (!ok) return; ruhelage(k); if (alt) verstecke(alt) });
  };
  const zumSymbol = k => {
    k.el.classList.add('lose');
    const z = $$(`#start [data-app="${k.id}"] img`).map(ort).find(p => p.b && p.x > 0 && p.x < B);
    fliege(k.el, z ? [z.x - B / 2, z.y - H / 2, z.b / B, 0] : [0, H * .08, .3, 0], 360, .5).then(ok => ok && verstecke(k));
  };
  const heim = () => {
    finder.hidden = true; blattZu();
    if (!wechsler.hidden) { wechslerZu(); stapel.forEach(k => fliege(k.el, [0, H * .1, .5, 0], 240).then(ok => ok && verstecke(k))); malen(); return }
    if (!vorn) { seiten.scrollTo({ left: 0, behavior: ruhig.matches ? 'auto' : 'smooth' }); malen(); return }
    const k = vorn; vorn = null; pausiere(k); zumSymbol(k); malen();
  };
  const schliesse = k => { APPS[k.id].ende?.(k.el, k); k.el.remove(); stapel.splice(stapel.indexOf(k), 1); if (vorn === k) vorn = null };
  const nachbar = (k, r) => {   // am Strich zur Seite wischen: zur vorigen oder nächsten App
    const n = stapel[stapel.indexOf(k) - r];
    if (!n) { fliege(k.el, [0, 0, 1, 1], 300).then(ok => ok && ruhelage(k)); return }
    pausiere(k); vorn = n; anhalten(n.el); n.el.classList.add('lose'); n.el.style.visibility = 'visible'; n.el.style.zIndex = ++hoechste;
    setze(n.el, -r * B * 1.04, 0, 1, 1); malen(); APPS[n.id].vor?.(n.el, n);
    fliege(k.el, [r * B * 1.04, 0, 1, 1], 340).then(ok => ok && verstecke(k)); fliege(n.el, [0, 0, 1, 1], 340).then(ok => ok && ruhelage(n));
  };

  // --- App-Wechsler: eine echte Wischbahn, die Karten folgen ihr ---
  const WS = .68, schritt = () => Math.round(B * WS + 16);
  let letzter = -1;
  const bahnMessen = () => { const s = schritt(); bahn.style.paddingInline = `${(B - s) / 2}px`; $$('.w-platz', bahn).forEach(p => { p.style.flexBasis = s + 'px' }) };
  const ordnen = (dauer = 0) => {
    const s = schritt(), m = bahn.scrollLeft; letzter = m;
    stapel.forEach((k, i) => {
      const x = i * s - m, z = [x, -H * .012, WS - Math.min(.05, Math.abs(x) / B * .05), 1];
      k.el.style.visibility = Math.abs(x) < B * 1.7 ? 'visible' : 'hidden';
      if (dauer) fliege(k.el, z, dauer); else { anhalten(k.el); setze(k.el, ...z) }
    });
    const k = stapel[klemme(Math.round(m / s), 0, stapel.length - 1)]; $('#w-name').textContent = k ? APPS[k.id].name : '';
  };
  const plaetze = () => { bahn.innerHTML = stapel.map(k => `<button type="button" class="w-platz" data-id="${k.id}" aria-label="${APPS[k.id].name} öffnen"></button>`).join(''); bahnMessen() };
  const wechslerAuf = () => {
    if (!stapel.length) { hinweis('Noch keine App offen'); return }
    const k = vorn, s = schritt(); if (k) pausiere(k); vorn = null; finder.hidden = true; wechsler.hidden = false;
    plaetze(); bahn.scrollLeft = (k ? stapel.indexOf(k) : stapel.length - 1) * s;
    stapel.forEach((a, i) => { a.el.classList.add('lose'); a.el.style.zIndex = ++hoechste; if (a !== k) { anhalten(a.el); setze(a.el, i * s - bahn.scrollLeft, -H * .012, WS - .1, 0) } });
    ordnen(320); malen();
  };
  const wechslerZu = () => { if (wechsler.hidden) return; wechsler.hidden = true; bahn.innerHTML = '' };
  const ausWechsler = k => {
    wechslerZu(); vorn = k; k.el.style.zIndex = ++hoechste;
    stapel.splice(stapel.indexOf(k), 1); stapel.push(k); malen(); APPS[k.id].vor?.(k.el, k);
    for (const a of stapel) if (a !== k) fliege(a.el, [a.el.getBoundingClientRect().left < k.el.getBoundingClientRect().left ? -B : B, 0, WS, 0], 260).then(ok => ok && verstecke(a));
    fliege(k.el, [0, 0, 1, 1], 340).then(ok => ok && ruhelage(k));
  };
  const karteWeg = k => {
    const i = stapel.indexOf(k), el = k.el; vorn = null;
    fliege(el, [0, -H, WS, 0], 240).then(() => { schliesse(k); if (!stapel.length) { wechslerZu(); malen(); return } const m = bahn.scrollLeft; plaetze(); bahn.scrollLeft = Math.min(m, i * schritt()); ordnen(260) });
  };
  bahn.addEventListener('scroll', () => { if (!wechsler.hidden && Math.abs(bahn.scrollLeft - letzter) > .5) ordnen() }, { passive: true });
  mausbahn(bahn);
  {
    let k = null, x0 = 0;
    ziehen(bahn, {
      start: (p, e) => { k = stapel.find(k => k.id === e.target.dataset?.id); if (!k) return false; x0 = stapel.indexOf(k) * schritt() - bahn.scrollLeft },
      weiter: (dx, dy, p, e) => { if (e.pointerType === 'mouse' && Math.abs(dx) > Math.abs(dy)) return; anhalten(k.el); setze(k.el, x0, Math.min(30, dy) - H * .012, WS, 1) },
      ende: (dx, dy, v, ab) => { if (!ab && dy < -40 && Math.abs(dy) > Math.abs(dx) && (dy < -H * .16 || v.y < -.4)) karteWeg(k); else ordnen(240) },
    });
  }
  bahn.addEventListener('click', e => { const k = stapel.find(k => k.id === e.target.dataset?.id); if (k) ausWechsler(k); else heim() });
  $('#w-alle').addEventListener('click', () => {
    wechslerZu(); vorn = null;
    [...stapel].forEach((k, i) => fliege(k.el, [0, -H, WS, 0], 240 + i * 30).then(() => schliesse(k)));
    malen();
  });

  // --- Der Strich unten: hochwischen, halten, zur Seite ---
  ziehen(strich, {
    start: () => !gesperrt,
    weiter: (dx, dy) => {
      const k = vorn; if (!k || blatt) return;
      const h = Math.min(0, dy), s = klemme(1 + h / (H * 1.25), .32, 1);
      k.el.classList.add('lose'); anhalten(k.el); setze(k.el, dx * .94, h + H / 2 * (1 - s), s, 1);
    },
    ende: (dx, dy, v, ab) => {
      const k = vorn, hoch = -dy;
      if (blatt) { blattZu(); return }
      if (!wechsler.hidden) { if (hoch > 30) heim(); return }
      if (!k) { if (!finder.hidden) heim(); else if (hoch > 50) wechslerAuf(); return }
      if (!ab && (Math.abs(dx) > B * .22 || Math.abs(v.x) > .55) && hoch < 90 && Math.abs(v.x) >= Math.abs(v.y)) nachbar(k, Math.sign(dx) || 1);
      else if (!ab && hoch > H * .11 && Math.abs(v.y) < .3) wechslerAuf();
      else if (!ab && (v.y < -.25 || hoch > H * .4)) heim();
      else fliege(k.el, [0, 0, 1, 1], 300).then(ok => ok && ruhelage(k));
    },
  });
  strich.addEventListener('click', () => { if (blatt) blattZu(); else heim() });

  // --- Suche ---
  const treffer = () => {
    const t = $('#f-feld').value.trim().toLowerCase(), l = Object.keys(APPS).filter(id => !t || `${APPS[id].name} ${APPS[id].auch || ''}`.toLowerCase().includes(t)).sort((a, b) => APPS[a].name.localeCompare(APPS[b].name, 'de'));
    $('#f-treffer').innerHTML = l.length ? l.map(appKnopf).join('') : '<p>Keine App gefunden</p>'; return l;
  };
  const suchen = () => { finder.hidden = false; $('#f-feld').value = ''; treffer(); malen(); finder.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ruhig.matches ? 0 : 160 }); $('#f-feld').focus({ preventScroll: true }) };
  $('#suche').addEventListener('click', suchen); $('#f-feld').addEventListener('input', treffer);
  $('#f-zu').addEventListener('click', () => { finder.hidden = true; malen() });
  $('#f-feld').addEventListener('keydown', e => { if (e.key === 'Enter') { const l = treffer(); if (l.length) { e.target.blur(); oeffne(l[0]) } } });
  $('#f-treffer').addEventListener('click', e => { const b = e.target.closest('[data-app]'); if (b) oeffne(b.dataset.app) });

  // --- Mitteilungen und Schalter ---
  const meldungHtml = m => `<button type="button" class="meldung" data-nr="${m.nr}"><img src="${symbol(m.app)}" alt=""><b>${esc(m.titel)}</b><time>${esc(m.zeit)}</time><span>${esc(m.text)}</span></button>`;
  let nummer = 0;
  const melde = (app, titel, text, zeit) => { meldungen.unshift({ nr: ++nummer, app, titel, text, zeit: zeit || new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) }); meldungenZeichnen() };
  const meldungenZeichnen = () => {
    const l = meldungen.map(meldungHtml).join('');
    $('#s-meldungen').innerHTML = meldungen.slice(0, 3).map(meldungHtml).join('');
    mitteilungen.innerHTML = `<div class="b-kopf"><h2>Mitteilungen</h2>${l ? '<button type="button" data-leeren>Alle löschen</button>' : ''}</div>${l ? `<div class="b-liste">${l}</div>` : '<p class="b-leer">Alles gelesen</p>'}`;
  };
  const meldungAuf = e => {
    if (e.target.closest('[data-leeren]')) { meldungen.length = 0; meldungenZeichnen(); return }
    const b = e.target.closest('.meldung'); if (!b) return;
    const i = meldungen.findIndex(m => m.nr === +b.dataset.nr), m = meldungen[i]; if (!m) return;
    meldungen.splice(i, 1); meldungenZeichnen(); oeffne(m.app);
  };
  $('#s-meldungen').addEventListener('click', meldungAuf); mitteilungen.addEventListener('click', meldungAuf);

  const SCHALTER = [['wlan', 'WLAN', 'wlan'], ['funk', 'Mobile Daten', 'funk'], ['blau', 'Bluetooth', 'blau'], ['flug', 'Flugmodus', 'flug'], ['lampe', 'Taschenlampe', 'lampe'], ['ruhe', 'Nicht stören', 'mond'], ['warm', 'Nachtlicht', 'abend'], ['hell', 'Helles Design', 'sonne']];
  const zentraleFuellen = () => {
    if (!zentrale.firstElementChild) {
      zentrale.innerHTML = `<div class="b-kopf"><h2>Schalter</h2><button type="button" data-app="einstellungen">Einstellungen</button></div>
        <label class="regler">${ik('sonne')}<input type="range" id="z-hell" min="10" max="100" aria-label="Helligkeit"></label><label class="regler">${ik('ton')}<input type="range" id="z-ton" min="0" max="100" aria-label="Lautstärke"></label>
        <div class="kacheln">${SCHALTER.map(([n, t, i]) => `<button type="button" class="kachel" data-wert="${n}">${ik(i)}<span>${t}</span></button>`).join('')}</div><button type="button" class="kachel" data-sperren>${ik('schloss')}<span>Bildschirm sperren</span></button>`;
    }
    $$('[data-wert]', zentrale).forEach(b => b.setAttribute('aria-pressed', !!stand[b.dataset.wert]));
    for (const [i, n] of [['#z-hell', 'helligkeit'], ['#z-ton', 'ton']]) { const r = $(i); r.value = stand[n]; r.style.setProperty('--w', (r.value - r.min) / (r.max - r.min) * 100 + '%') }
  };
  zentrale.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.wert) setzeWert(b.dataset.wert, !stand[b.dataset.wert]);
    else if (b.dataset.app) oeffne(b.dataset.app); else if ('sperren' in b.dataset) sperren();
  });
  zentrale.addEventListener('input', e => setzeWert(e.target.id === 'z-hell' ? 'helligkeit' : 'ton', +e.target.value));

  const blattLage = (b, y) => { setze(b, 0, y); schleier.style.opacity = .6 * klemme(1 + y / b.offsetHeight, 0, 1) };
  const blattZeigen = b => { if (b === zentrale) zentraleFuellen(); blatt = b; b.hidden = false; schleier.hidden = false; malen() };
  const blattAuf = b => { if (blatt && blatt !== b) { blatt.hidden = true } const neu = b.hidden; blattZeigen(b); if (neu) blattLage(b, -b.offsetHeight); fliege(b, [0, 0, 1, 1], 360); schleier.style.opacity = .6 };
  const blattZu = () => {
    const b = blatt; if (!b) return; blatt = null; schleier.style.opacity = 0; malen();
    fliege(b, [0, -b.offsetHeight - 10, 1, 1], 280).then(ok => { if (ok && blatt !== b) { b.hidden = true; if (!blatt) schleier.hidden = true } });
  };
  for (const [knopf, b] of [[$('#l-zeit'), mitteilungen], [$('#l-rechts'), zentrale]]) {
    knopf.addEventListener('click', () => blatt === b ? blattZu() : blattAuf(b));
    ziehen(knopf, {
      weiter: (dx, dy, p) => { if (blatt !== b) { if (blatt) blatt.hidden = true; blattZeigen(b) } anhalten(b); blattLage(b, Math.min(0, p.y - b.offsetHeight + 12)) },
      ende: (dx, dy, v, ab) => { if (!ab && (v.y > .3 || dy > 90 && v.y > -.3)) blattAuf(b); else { blatt = b; blattZu() } },
    });
    ziehen(b, {
      start: (p, e) => !e.target.closest('input'),
      weiter: (dx, dy) => { anhalten(b); blattLage(b, Math.min(0, dy)) },
      ende: (dx, dy, v) => { if (dy < -60 || v.y < -.35) blattZu(); else blattAuf(b) },
    });
  }
  schleier.addEventListener('click', blattZu);

  // --- Sperrbildschirm ---
  const entsperren = () => {
    if (!gesperrt) return; gesperrt = false; malen();
    fliege(sperre, [0, -H - 20, 1, 1], 380).then(ok => { if (ok && !gesperrt) sperre.hidden = true });
  };
  const sperren = () => {
    if (vorn) { const k = vorn; vorn = null; pausiere(k); zumSymbol(k) }
    wechslerZu(); finder.hidden = true; blattZu(); gesperrt = true; sperre.hidden = false; anhalten(sperre); setze(sperre, 0, -H); fliege(sperre, [0, 0, 1, 1], 340); malen();
  };
  ziehen(sperre, {
    weiter: (dx, dy) => { anhalten(sperre); setze(sperre, 0, Math.min(0, dy)) },
    ende: (dx, dy, v, ab) => { if (!ab && (dy < -H * .16 || v.y < -.4)) entsperren(); else fliege(sperre, [0, 0, 1, 1], 300) },
  });
  $('#s-auf').addEventListener('click', entsperren);
  $('#s-lampe').innerHTML = ik('lampe'); $('#s-kamera').innerHTML = ik('kamera');
  $('#s-lampe').addEventListener('click', () => setzeWert('lampe', !stand.lampe)); $('#s-kamera').addEventListener('click', () => oeffne('kamera'));

  // --- Unterseiten in Apps: Zurück per Knopf oder Wisch vom linken Rand ---
  const ebene = (w, titel, inhalt, { zurueck = 'Zurück', rechts = '', klasse = '', fort } = {}) => {
    const e = document.createElement('section'); e.className = 'ebene ' + klasse; e.setAttribute('aria-label', titel);
    e.innerHTML = `<div class="kopf"><button type="button" class="z">${ik('links')}<span></span></button><b></b><span class="r">${rechts}</span></div>${inhalt}<div class="rand"></div>`;
    $('.kopf b', e).textContent = titel; $('.z span', e).textContent = zurueck;
    let weg = false;
    e.zu = () => { if (weg) return; weg = true; e.contains(document.activeElement) && document.activeElement.blur(); fort?.(e); fliege(e, [B, 0, 1, 1], 280).then(() => e.remove()) };
    $('.z', e).addEventListener('click', e.zu);
    ziehen($('.rand', e), { weiter: dx => { anhalten(e); setze(e, Math.max(0, dx), 0) }, ende: (dx, dy, v, ab) => { if (!ab && (dx > B * .35 || v.x > .4)) e.zu(); else fliege(e, [0, 0, 1, 1], 240) } });
    w.append(e); setze(e, B, 0); fliege(e, [0, 0, 1, 1], 320).then(ok => { if (ok && !weg) { e.style.transform = ''; e.style.opacity = '' } });
    return e;
  };

  // --- Uhr, Tastatur, Größe ---
  const uhr = () => {
    const d = new Date(), t = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    if ($('#l-zeit').textContent !== t) { $('#l-zeit').textContent = $('#s-uhr').textContent = t; $('#s-datum').textContent = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }); widgets() }
  };
  const ticken = () => { uhr(); takt.forEach(f => f()); setTimeout(ticken, 1000 - Date.now() % 1000) };
  addEventListener('keydown', e => {
    const feld = e.target.closest?.('input, textarea');
    if (e.key === 'Escape') {
      if (blatt) blattZu(); else if (!finder.hidden) { finder.hidden = true; malen() } else if (!wechsler.hidden) heim();
      else if (vorn) { const u = $$('.ebene', vorn.el).pop(); if (u) u.zu(); else heim() }
    } else if (!feld && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const r = e.key === 'ArrowLeft' ? -1 : 1;
      if (!wechsler.hidden) bahn.scrollBy({ left: r * schritt(), behavior: 'smooth' }); else if (!vorn && !gesperrt) seiten.scrollBy({ left: r * B, behavior: 'smooth' });
    }
  });
  addEventListener('resize', messen); gerahmt.addEventListener('change', messen);
  window.visualViewport?.addEventListener('resize', () => {   // Bildschirmtastatur: Eingabefelder bleiben sichtbar
    const v = window.visualViewport, zu = !gerahmt.matches && innerHeight - v.height > 120, h = $('#halter');
    h.style.height = zu ? v.height + 'px' : ''; h.style.bottom = zu ? 'auto' : ''; if (zu) scrollTo(0, 0); messen();
  });
  addEventListener('contextmenu', e => { if (e.target.closest('#schirm') && !e.target.closest('input, textarea, a')) e.preventDefault() });

  // --- Schnittstelle für apps.js ---
  globalThis.Vela = {
    $, $$, esc, ik, symbol, stand, sichern, setzeWert, hinweis, melde, oeffne, heim, sperren, entsperren, ebene, takt, widgets, malen, mausbahn, APPS, stapel, bilder: [], VORGABE,
    app: (id, def) => { APPS[id] = def }, vorne: () => vorn?.id || '',
    start() {
      const l = { ...APPS }; for (const id of Object.keys(APPS)) delete APPS[id];
      for (const id of [...DOCK, ...SEITEN.flat()]) APPS[id] = l[id];
      startZeichnen(); messen(); meldungenZeichnen(); malen(); ticken();
      const h = window.claude?.hot;
      h?.snapshot?.(() => ({ stand: { ...stand }, offen: stapel.map(k => k.id), vorn: vorn?.id || '', auf: !gesperrt }));
      const weiter = d => {
        if (!d?.stand) return;
        Object.assign(stand, d.stand); malen(); widgets();
        for (const id of d.offen || []) if (APPS[id] && !stapel.some(k => k.id === id)) stapel.push(baue(id));
        if (d.auf) { entsperren(); if (d.vorn) oeffne(d.vorn) }
      };
      if (h?.ready) h.ready(weiter); else weiter(h?.data);
    },
  };
}
