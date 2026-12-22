/* apps.js — Symbole und die Linux-Programme */
function gearPath(cx, cy, r1, r2, n) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a0 = (i / (n * 2)) * Math.PI * 2, a1 = ((i + 1) / (n * 2)) * Math.PI * 2, r = i % 2 ? r1 : r2;
    const x0 = cx + r * Math.cos(a0 + 0.08), y0 = cy + r * Math.sin(a0 + 0.08), x1 = cx + r * Math.cos(a1 - 0.08), y1 = cy + r * Math.sin(a1 - 0.08);
    d += (i ? 'L' : 'M') + x0.toFixed(1) + ' ' + y0.toFixed(1) + 'L' + x1.toFixed(1) + ' ' + y1.toFixed(1);
  }
  return d + 'Z';
}
const SVG = b => `<svg class="ico" viewBox="0 0 48 48" aria-hidden="true">${b}</svg>`;
const tile = (id, c1, c2, g) => SVG(`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect x="3" y="3" width="42" height="42" rx="11" fill="url(#${id})"/><rect x="3.5" y="3.5" width="41" height="41" rx="10.5" fill="none" stroke="#fff" stroke-opacity=".22"/>${g}`);
const ICON = {
  terminal: tile('gt', '#434956', '#1b1d23', '<path d="M13 17l7 6-7 6" stroke="#7cf29c" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M23 31h11" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>'),
  files: tile('gf', '#62a8ff', '#2a68dc', '<path d="M11 16.5a2.5 2.5 0 012.5-2.5h7.5l3 3h10.5a2.5 2.5 0 012.5 2.5v13a2.5 2.5 0 01-2.5 2.5h-21a2.5 2.5 0 01-2.5-2.5z" fill="#fff"/><path d="M11 21h26" stroke="#2a68dc" stroke-opacity=".3" stroke-width="2"/>'),
  editor: tile('ge', '#ffd36e', '#f3a226', '<rect x="14" y="10" width="20" height="28" rx="2.5" fill="#fff"/><path d="M18 17h12M18 22h12M18 27h7" stroke="#f0a020" stroke-width="2.6" stroke-linecap="round"/>'),
  monitor: tile('gm', '#34d9a1', '#0f9469', '<path d="M10 30l7-8 6 5 7-11 8 9" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  settings: tile('gs', '#a3abb9', '#5b6372', `<path d="${gearPath(24, 24, 9.5, 13, 8)}" fill="#fff"/><circle cx="24" cy="24" r="4.5" fill="#6d7584"/>`),
  calc: tile('gc', '#ff9264', '#e4513b', '<rect x="13" y="10" width="22" height="28" rx="3" fill="#fff"/><rect x="16" y="13" width="16" height="6" rx="1.5" fill="#e4513b" fill-opacity=".85"/><g fill="#e4513b" fill-opacity=".6"><circle cx="18.5" cy="25" r="1.8"/><circle cx="24" cy="25" r="1.8"/><circle cx="29.5" cy="25" r="1.8"/><circle cx="18.5" cy="31" r="1.8"/><circle cx="24" cy="31" r="1.8"/><circle cx="29.5" cy="31" r="1.8"/></g>'),
  software: tile('gw', '#ff7aa8', '#d63c78', '<path d="M14 19h20l-1.6 16a2 2 0 01-2 1.8H17.6a2 2 0 01-2-1.8z" fill="#fff"/><path d="M19 22v-4a5 5 0 0110 0v4" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/>'),
  boxes: tile('gb', '#ffb347', '#e77d16', '<path d="M24 10l12 6v14l-12 6-12-6V16z" fill="#fff"/><path d="M12 16l12 6 12-6M24 22v14" stroke="#e77d16" stroke-width="2" fill="none" stroke-linejoin="round"/>'),
  mines: tile('gn', '#86d6ff', '#2a8bd6', '<circle cx="24" cy="25" r="8.5" fill="#1d2633"/><path d="M24 12v4M24 34v4M11 25h4M33 25h4M15 16l3 3M30 31l3 3M33 16l-3 3M18 31l-3 3" stroke="#1d2633" stroke-width="2.6" stroke-linecap="round"/><circle cx="21" cy="22" r="2.4" fill="#fff"/>'),
  viewer: tile('gv', '#5fe3cf', '#0e9a89', '<rect x="11" y="13" width="26" height="22" rx="3" fill="#fff"/><path d="M13 32l7-8 5 5 4-4 6 7z" fill="#0e9a89"/><circle cx="30" cy="19" r="2.6" fill="#ffc94d"/>'),
  wine: tile('gwi', '#d4365f', '#7a0f30', '<path d="M17 11h14l-1 9a6 6 0 01-12 0z" fill="#fff"/><path d="M24 26v8M19 35h10" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/><path d="M18 17h12l-.5 3a5.5 5.5 0 01-11 0z" fill="#d4365f"/>'),
  grid: SVG('<g fill="currentColor">' + [12, 24, 36].map(y => [12, 24, 36].map(x => `<circle cx="${x}" cy="${y}" r="3.6"/>`).join('')).join('') + '</g>'),
  home: tile('gh', '#62a8ff', '#2a68dc', '<path d="M12 23l12-10 12 10v12a2 2 0 01-2 2h-6v-8h-8v8h-6a2 2 0 01-2-2z" fill="#fff"/>'),
  trash: tile('gtr', '#b8c0cc', '#7b8494', '<path d="M15 16h18l-1.5 19a2 2 0 01-2 1.8h-11a2 2 0 01-2-1.8z" fill="#fff"/><path d="M13 15h22M20 15v-2.5h8V15" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/>'),
  folderS: '<svg viewBox="0 0 24 24" class="ico-s"><path d="M2.5 6.5A1.5 1.5 0 014 5h5l2 2h9a1.5 1.5 0 011.5 1.5v9A1.5 1.5 0 0120 19H4a1.5 1.5 0 01-1.5-1.5z" fill="#5b9dff"/></svg>',
  fileS: '<svg viewBox="0 0 24 24" class="ico-s"><path d="M6 2.5h8l4.5 4.5v14a.5.5 0 01-.5.5H6a.5.5 0 01-.5-.5v-18A.5.5 0 016 2.5z" fill="#e9edf3" stroke="#9aa4b2"/><path d="M14 2.5V7h4.5" fill="none" stroke="#9aa4b2"/></svg>'
};
/* Datei-Symbole nach Typ */
function fileIcon(name, n) {
  const lower = name.toLowerCase();
  if (n && n.t === 'd') {
    const sp = { schreibtisch: 'M17 20h14v9H17z', dokumente: 'M19 19h10M19 23h10M19 27h6', downloads: 'M24 18v10M20 24l4 4 4-4', bilder: 'M18 29l4-5 3 3 2-2 4 4z', musik: 'M22 20v9a2 2 0 11-2-2M22 20l7-2v8a2 2 0 11-2-2', öffentlich: 'M20 26a4 4 0 118 0M24 22a2 2 0 100-4 2 2 0 000 4', videos: 'M19 20h10v8H19zM29 22l3-2v8l-3-2', vms: 'M24 18l6 3v6l-6 3-6-3v-6z', windows: 'M18 19h5v5h-5zM25 19h5v5h-5zM18 26h5v5h-5zM25 26h5v5h-5z' }[lower];
    return SVG(`<path d="M5 13a3 3 0 013-3h10l4 4h18a3 3 0 013 3v20a3 3 0 01-3 3H8a3 3 0 01-3-3z" fill="#3f7fe6"/><path d="M5 18a3 3 0 013-3h32a3 3 0 013 3v19a3 3 0 01-3 3H8a3 3 0 01-3-3z" fill="#5d9bff"/>${sp ? `<path d="${sp}" stroke="#fff" stroke-opacity=".9" stroke-width="2.2" fill="${/windows|bilder|vms/.test(lower) ? '#fff' : 'none'}" fill-opacity=".85" stroke-linecap="round" stroke-linejoin="round"/>` : ''}`);
  }
  if (n && n.t === 'l') return fileIcon(name, { t: 'f', d: '' }).replace('</svg>', '<path d="M30 34h8v8" stroke="#2a68dc" stroke-width="2.5" fill="none"/></svg>');
  const d = (n && n.d) || '';
  let col = '#8a94a6', lab = '';
  if (/\.(txt|md|log|conf|cfg|ini)$/.test(lower) || (!/\./.test(lower) && !d.startsWith('\x7fELF'))) { col = '#5b6b82'; lab = lower.endsWith('.md') ? 'MD' : 'TXT'; }
  if (/\.(sh|bash)$/.test(lower)) { col = '#2a9d55'; lab = 'SH'; }
  if (/\.(exe|msi)$/.test(lower) || d.startsWith('MZ')) { col = '#2b6fd6'; lab = 'EXE'; }
  if (/\.(bat|cmd)$/.test(lower)) { col = '#3a4250'; lab = 'BAT'; }
  if (/\.(iso)$/.test(lower)) { col = '#c0392b'; lab = 'ISO'; }
  if (/\.(qcow2|vdi|img)$/.test(lower)) { col = '#e77d16'; lab = 'VM'; }
  if (/\.(html?|css|js|json)$/.test(lower)) { col = '#8e44ad'; lab = lower.split('.').pop().toUpperCase().slice(0, 4); }
  if (d.startsWith('\x7fELF')) { col = '#444c5a'; lab = 'BIN'; }
  if (/\.(png|jpe?g|gif|svg|webp|bmp)$/.test(lower) || d.startsWith('data:image')) {
    if (d.startsWith('data:image') || d.startsWith('<svg')) return `<span class="thumb"><img alt="" src="${esc(d.startsWith('<svg') ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d) : d)}"></span>`;
    col = '#0e9a89'; lab = 'BILD';
  }
  return SVG(`<path d="M11 4h18l10 10v28a2 2 0 01-2 2H11a2 2 0 01-2-2V6a2 2 0 012-2z" fill="#f4f6f9"/><path d="M29 4v8a2 2 0 002 2h8" fill="#d5dbe4"/><path d="M11 4h18l10 10v28a2 2 0 01-2 2H11a2 2 0 01-2-2V6a2 2 0 012-2z" fill="none" stroke="#b9c1cd"/>${lab ? `<rect x="6" y="27" width="${Math.max(18, lab.length * 7 + 8)}" height="11" rx="2.5" fill="${col}"/><text x="${6 + Math.max(18, lab.length * 7 + 8) / 2}" y="35.4" text-anchor="middle" font-size="8" font-weight="700" fill="#fff" font-family="Inter,system-ui,sans-serif">${lab}</text>` : `<path d="M15 20h18M15 25h18M15 30h12" stroke="#c4cbd6" stroke-width="2"/>`}`);
}

/* ===================== Linux-Programme ===================== */
const APPS = {};

/* ---------- Terminal ---------- */
APPS.terminal = {
  name: 'Terminal', icon: 'terminal', w: 760, h: 470, proc: 'vela-terminal', mem: 38,
  mount(win, args) {
    win.body.classList.add('wb-term');
    const term = new Term(win.body);
    const sh = new Shell({ term, fs: LFS, sys: LSYS });
    if (args.cwd && LFS.isDir(args.cwd)) { sh.cwd = args.cwd; sh.env.PWD = args.cwd; }
    sh.onexit = () => win.close(true);
    win.o.onClose = (prev => () => { prev && prev(); sh.alive = false; LP.remove(sh.pid); })(win.o.onClose);
    win.o.onfocus = () => term.focus();
    const upd = () => { const d = sh.cwd === sh.env.HOME ? '~' : sh.cwd.replace(sh.env.HOME, '~'); win.setTitle(`${sh.user}@${LSYS.host}: ${d}`); };
    const o = sh.exec.bind(sh); sh.exec = async (l, c) => { const r = await o(l, c); upd(); return r; };
    upd(); sh.start(); setTimeout(() => term.focus(), 50);
    if (args.run) setTimeout(() => { if (term.reading) { term.inp.value = args.run; term.key({ key: 'Enter', preventDefault() {} }); } }, 300);
  }
};

/* ---------- Dateien ---------- */
let FM_CLIP = null;
APPS.files = {
  name: 'Dateien', icon: 'files', w: 880, h: 560, proc: 'nautilus', mem: 96,
  mount(win, args) {
    const st = { cur: args.path && LFS.isDir(args.path) ? args.path : HOME, back: [], fwd: [], sel: new Set(), view: 'grid', hidden: false, q: '' };
    const B = win.body; B.classList.add('fm');
    B.innerHTML = `<div class="fm-bar">
        <button class="ib fm-back" title="Zurück" aria-label="Zurück">‹</button><button class="ib fm-fwd" title="Vor" aria-label="Vor">›</button><button class="ib fm-up" title="Übergeordneter Ordner" aria-label="Übergeordneter Ordner">↑</button>
        <div class="fm-crumb"></div>
        <input class="fm-q" placeholder="Suchen" aria-label="Im Ordner suchen">
        <button class="ib fm-new" title="Neuer Ordner" aria-label="Neuer Ordner">＋</button>
        <button class="ib fm-view" title="Ansicht wechseln" aria-label="Ansicht wechseln">☰</button></div>
      <div class="fm-main"><nav class="fm-side"></nav><div class="fm-area" tabindex="0"><div class="fm-items"></div><div class="fm-drop" hidden>Dateien hier ablegen, um sie nach <b></b> zu kopieren</div></div></div>
      <div class="fm-status"></div>`;
    const side = $('.fm-side', B), area = $('.fm-area', B), itemsEl = $('.fm-items', B), crumb = $('.fm-crumb', B), status = $('.fm-status', B);
    const places = () => [
      ['Persönlicher Ordner', HOME, 'home'], ['Schreibtisch', HOME + '/Schreibtisch'], ['Dokumente', HOME + '/Dokumente'], ['Downloads', HOME + '/Downloads'], ['Bilder', HOME + '/Bilder'], ['Musik', HOME + '/Musik'], ['Videos', HOME + '/Videos'], ['Öffentlich', HOME + '/Öffentlich'], ['VMs', HOME + '/VMs'],
      '-', [LFS.mounts['/mnt/windows'] ? 'Windows (C:)' : 'Windows (nicht eingehängt)', '/mnt/windows', 'win'], ['Wine C:', HOME + '/.wine/drive_c', 'win'], ['Dateisystem', '/', 'disk']
    ];
    const go = (p, push = true) => {
      const n = LFS.walk(p);
      if (!n || n.t !== 'd') { notify('Ordner nicht gefunden', p); return; }
      if (n.o === 'root' && n.p[8] !== 'x' && n.p[6] !== 'r') { uiDialog(LAYER.modal, { title: 'Ordner kann nicht angezeigt werden', text: `Sie haben keine Berechtigung, den Inhalt von »${VFS.base(p)}« anzuzeigen.` }); return; }
      if (push && p !== st.cur) { st.back.push(st.cur); st.fwd = []; }
      st.cur = p; st.sel.clear(); st.q = ''; $('.fm-q', B).value = ''; render();
    };
    const sel1 = () => [...st.sel][0];
    const pathOf = nm => VFS.norm(nm, st.cur);
    const render = () => {
      if (!B.isConnected) return;
      win.setTitle(st.cur === HOME ? 'Persönlicher Ordner' : st.cur === '/' ? 'Dateisystem' : VFS.base(st.cur));
      side.innerHTML = places().map(pl => pl === '-' ? '<hr>' : `<button class="fm-pl ${st.cur === pl[1] ? 'on' : ''}" data-p="${esc(pl[1])}">${pl[2] === 'home' ? '⌂' : pl[2] === 'win' ? '⊞' : pl[2] === 'disk' ? '◫' : '▸'}<span>${esc(pl[0])}</span></button>`).join('');
      const parts = st.cur.split('/').filter(Boolean); let acc = '';
      crumb.innerHTML = `<button data-p="/">/</button>` + parts.map(p => { acc += '/' + p; return `<button data-p="${esc(acc)}">${esc(p)}</button>`; }).join('<i>›</i>');
      crumb.scrollLeft = 1e5;
      let items = []; try { items = LFS.list(st.cur); } catch (e) { itemsEl.innerHTML = `<p class="fm-empty">${esc(e.message)}</p>`; return; }
      items = items.filter(x => (st.hidden || !x.name.startsWith('.')) && (!st.q || x.name.toLowerCase().includes(st.q.toLowerCase())));
      items.sort((a, b) => ((b.node && b.node.t === 'd') - (a.node && a.node.t === 'd')) || a.name.localeCompare(b.name, 'de', { numeric: true }));
      itemsEl.className = 'fm-items v-' + st.view;
      if (!items.length) { itemsEl.innerHTML = `<p class="fm-empty">${st.q ? 'Keine Treffer' : 'Ordner ist leer'}</p>`; }
      else itemsEl.innerHTML = (st.view === 'list' ? '<div class="fm-lh"><span>Name</span><span>Größe</span><span>Geändert</span></div>' : '') + items.map(x => {
        const n = x.node || LFS.walk(pathOf(x.name)); const isD = n && n.t === 'd';
        return `<button class="fm-it ${st.sel.has(x.name) ? 'sel' : ''}" data-n="${esc(x.name)}" title="${esc(x.name)}"><span class="fm-ic">${fileIcon(x.name, n)}</span><span class="fm-nm">${esc(x.name)}</span>${st.view === 'list' ? `<span class="fm-sz">${isD ? (n.c ? Object.keys(n.c).length + ' Objekte' : '–') : fmtSize(LFS.size(n), true)}</span><span class="fm-dt">${n ? fmtDate(n.m) : ''}</span>` : ''}</button>`;
      }).join('');
      status.textContent = st.sel.size ? `»${sel1()}« ausgewählt${st.sel.size > 1 ? ` (+${st.sel.size - 1})` : ''}` : `${items.length} Objekt${items.length === 1 ? '' : 'e'}`;
      $('.fm-back', B).disabled = !st.back.length; $('.fm-fwd', B).disabled = !st.fwd.length; $('.fm-up', B).disabled = st.cur === '/';
    };
    const doOpen = nm => { const p = pathOf(nm); if (LFS.isDir(p)) go(p); else openPath(p); };
    const newItem = async (dir) => {
      const r = await uiDialog(LAYER.modal, { title: dir ? 'Neuer Ordner' : 'Neues Dokument', input: { value: dir ? 'Neuer Ordner' : 'Neues Dokument.txt' }, buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Erstellen', value: true, primary: true }] });
      if (!r.value || !r.input.trim()) return;
      try { const p = pathOf(r.input.trim()); if (LFS.exists(p)) throw new FSErr('EEXIST'); dir ? LFS.mkdir(p, { user: USER }) : LFS.write(p, '', { user: USER }); st.sel = new Set([r.input.trim()]); render(); }
      catch (e) { uiDialog(LAYER.modal, { title: 'Erstellen fehlgeschlagen', text: e.message }); }
    };
    const rename = async nm => {
      const r = await uiDialog(LAYER.modal, { title: `»${nm}« umbenennen`, input: { value: nm }, buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Umbenennen', value: true, primary: true }] });
      if (!r.value || !r.input.trim() || r.input === nm) return;
      try { if (LFS.exists(pathOf(r.input.trim()))) throw new FSErr('EEXIST'); LFS.move(pathOf(nm), pathOf(r.input.trim()), { user: USER }); st.sel = new Set([r.input.trim()]); render(); }
      catch (e) { uiDialog(LAYER.modal, { title: 'Umbenennen fehlgeschlagen', text: e.message }); }
    };
    const del = async () => {
      const names = [...st.sel]; if (!names.length) return;
      const r = await uiDialog(LAYER.modal, { title: names.length > 1 ? `${names.length} Objekte endgültig löschen?` : `»${names[0]}« endgültig löschen?`, text: 'Gelöschte Dateien können nicht wiederhergestellt werden.', buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Löschen', value: true, primary: true, danger: true }] });
      if (!r.value) return;
      for (const nm of names) { try { LFS.remove(pathOf(nm), { recursive: true, user: USER }); } catch (e) { uiDialog(LAYER.modal, { title: `»${nm}« konnte nicht gelöscht werden`, text: e.message }); break; } }
      st.sel.clear(); render();
    };
    const paste = () => {
      if (!FM_CLIP) return;
      for (const p of FM_CLIP.paths) {
        try { let tgt = VFS.norm(VFS.base(p), st.cur); if (LFS.exists(tgt) && FM_CLIP.op === 'copy') { const m = /^(.*?)(\.[^.]*)?$/.exec(VFS.base(p)); tgt = VFS.norm(`${m[1]} (Kopie)${m[2] || ''}`, st.cur); } FM_CLIP.op === 'cut' ? LFS.move(p, tgt, { user: USER }) : LFS.copy(p, tgt, { recursive: true, user: USER }); }
        catch (e) { uiDialog(LAYER.modal, { title: 'Einfügen fehlgeschlagen', text: e.message }); break; }
      }
      if (FM_CLIP.op === 'cut') FM_CLIP = null; render();
    };
    const props = nm => {
      const p = pathOf(nm), n = LFS.walk(p);
      uiDialog(LAYER.modal, { title: `Eigenschaften von »${nm}«`, html: `<dl class="props"><dt>Typ</dt><dd>${esc(fileType(nm, n))}</dd><dt>Ort</dt><dd>${esc(st.cur)}</dd><dt>Größe</dt><dd>${fmtSize(n.t === 'd' ? LFS.du(n) : LFS.size(n), true)}</dd><dt>Besitzer</dt><dd>${esc(n.o === '*' ? USER : n.o)}</dd><dt>Rechte</dt><dd><code>${n.t === 'd' ? 'd' : '-'}${esc(n.p)}</code></dd><dt>Geändert</dt><dd>${fmtDate(n.m)}</dd></dl>` });
    };
    itemsEl.addEventListener('click', e => {
      const b = e.target.closest('.fm-it'); if (!b) { st.sel.clear(); render(); return; }
      const nm = b.dataset.n; if (e.ctrlKey || e.metaKey) st.sel.has(nm) ? st.sel.delete(nm) : st.sel.add(nm); else st.sel = new Set([nm]);
      render(); area.focus();
      if (window.matchMedia('(pointer:coarse)').matches && !e.ctrlKey) doOpen(nm);
    });
    itemsEl.addEventListener('dblclick', e => { const b = e.target.closest('.fm-it'); if (b) doOpen(b.dataset.n); });
    onContext(area, e => {
      const b = e.target.closest && e.target.closest('.fm-it');
      if (b) {
        const nm = b.dataset.n; if (!st.sel.has(nm)) { st.sel = new Set([nm]); render(); }
        const p = pathOf(nm), isD = LFS.isDir(p);
        ctxMenu(LAYER.menu, e.clientX, e.clientY, [
          { label: 'Öffnen', action: () => doOpen(nm), key: '↵' },
          ...(isD ? [{ label: 'Im Terminal öffnen', action: () => launch('terminal', { cwd: p }) }] : [{ label: 'Mit Texteditor öffnen', action: () => launch('editor', { path: p }) }]),
          ...(/\.(exe)$/i.test(nm) ? [{ label: 'Mit Wine ausführen', action: () => wineRun(p) }] : []),
          '-', { label: 'Ausschneiden', key: 'Strg+X', action: () => { FM_CLIP = { op: 'cut', paths: [...st.sel].map(pathOf) }; } }, { label: 'Kopieren', key: 'Strg+C', action: () => { FM_CLIP = { op: 'copy', paths: [...st.sel].map(pathOf) }; } },
          { label: 'Umbenennen …', key: 'F2', action: () => rename(nm) }, { label: 'Löschen', key: 'Entf', action: del }, '-', { label: 'Eigenschaften', action: () => props(nm) }
        ]);
      } else {
        ctxMenu(LAYER.menu, e.clientX, e.clientY, [
          { label: 'Neuer Ordner …', action: () => newItem(true) }, { label: 'Neues Dokument …', action: () => newItem(false) },
          { label: 'Einfügen', disabled: !FM_CLIP, action: paste }, '-',
          { label: st.hidden ? 'Verborgene Dateien ausblenden' : 'Verborgene Dateien anzeigen', action: () => { st.hidden = !st.hidden; render(); } },
          { label: 'Im Terminal öffnen', action: () => launch('terminal', { cwd: st.cur }) }
        ]);
      }
    });
    area.addEventListener('keydown', e => {
      const nm = sel1();
      if (e.key === 'Enter' && nm) doOpen(nm);
      else if (e.key === 'Delete' && nm) del();
      else if (e.key === 'F2' && nm) rename(nm);
      else if (e.key === 'Backspace') { e.preventDefault(); if (st.back.length) { st.fwd.push(st.cur); go(st.back.pop(), false); } }
      else if (e.ctrlKey && e.key.toLowerCase() === 'h') { e.preventDefault(); st.hidden = !st.hidden; render(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'c' && nm) FM_CLIP = { op: 'copy', paths: [...st.sel].map(pathOf) };
      else if (e.ctrlKey && e.key.toLowerCase() === 'x' && nm) FM_CLIP = { op: 'cut', paths: [...st.sel].map(pathOf) };
      else if (e.ctrlKey && e.key.toLowerCase() === 'v') paste();
      else if (e.ctrlKey && e.key.toLowerCase() === 'a') { e.preventDefault(); LFS.list(st.cur).forEach(x => (st.hidden || !x.name.startsWith('.')) && st.sel.add(x.name)); render(); }
    });
    side.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; if (b.dataset.p === '/mnt/windows' && !LFS.mounts['/mnt/windows']) { authDialog('Zum Einhängen der Windows-Partition ist eine Legitimierung notwendig.').then(ok => { if (ok) { LSYS.mountWin(true); go('/mnt/windows'); } }); return; } go(b.dataset.p); });
    crumb.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) go(b.dataset.p); });
    $('.fm-back', B).onclick = () => { if (st.back.length) { st.fwd.push(st.cur); go(st.back.pop(), false); } };
    $('.fm-fwd', B).onclick = () => { if (st.fwd.length) { st.back.push(st.cur); go(st.fwd.pop(), false); } };
    $('.fm-up', B).onclick = () => go(VFS.dir(st.cur));
    $('.fm-new', B).onclick = () => newItem(true);
    $('.fm-view', B).onclick = () => { st.view = st.view === 'grid' ? 'list' : 'grid'; render(); };
    $('.fm-q', B).addEventListener('input', e => { st.q = e.target.value; render(); });
    /* echte Dateien vom eigenen Rechner hineinziehen */
    const drop = $('.fm-drop', B);
    area.addEventListener('dragover', e => { e.preventDefault(); drop.hidden = false; $('b', drop).textContent = VFS.base(st.cur) || '/'; });
    area.addEventListener('dragleave', e => { if (!area.contains(e.relatedTarget)) drop.hidden = true; });
    area.addEventListener('drop', e => {
      e.preventDefault(); drop.hidden = true;
      [...(e.dataTransfer.files || [])].forEach(f => {
        if (f.size > 2.5e6) { notify('Datei zu groß', `»${f.name}« ist größer als 2,5 MB.`); return; }
        const rd = new FileReader();
        rd.onload = () => { try { LFS.write(pathOf(f.name), rd.result, { user: USER }); notify('Datei importiert', `${f.name} → ${st.cur}`); } catch (er) { notify('Import fehlgeschlagen', er.message); } };
        /^image\//.test(f.type) && f.type !== 'image/svg+xml' ? rd.readAsDataURL(f) : rd.readAsText(f);
      });
    });
    const unwatch = watchFS(render);
    win.o.onClose = (prev => () => { prev && prev(); unwatch(); })(win.o.onClose);
    render(); area.focus();
  }
};

/* ---------- Texteditor ---------- */
APPS.editor = {
  name: 'Texteditor', icon: 'editor', w: 720, h: 520, proc: 'gnome-text-editor', mem: 64,
  mount(win, args) {
    const B = win.body; B.classList.add('ed');
    B.innerHTML = `<div class="ed-bar"><button class="btn ed-open">Öffnen</button><button class="btn ed-new">Neu</button><span class="ed-name"></span><button class="btn pri ed-save">Speichern</button></div>
      <div class="ed-wrap"><div class="ed-gut" aria-hidden="true"></div><textarea class="ed-ta" spellcheck="false" aria-label="Textinhalt"></textarea></div>
      <div class="ed-st"><span class="ed-pos">Z. 1, Sp. 1</span><span>UTF-8</span><span class="ed-lang">Klartext</span></div>`;
    const ta = $('.ed-ta', B), gut = $('.ed-gut', B), nm = $('.ed-name', B);
    let path = null, dirty = false;
    const lang = p => !p ? 'Klartext' : /\.sh$/.test(p) ? 'Shell-Skript' : /\.md$/.test(p) ? 'Markdown' : /\.(html?)$/.test(p) ? 'HTML' : /\.js$/.test(p) ? 'JavaScript' : /\.bat$/i.test(p) ? 'Batch' : /\.(conf|cfg|ini)$/.test(p) ? 'Konfiguration' : 'Klartext';
    const title = () => { const b = path ? VFS.base(path) : 'Unbenanntes Dokument'; nm.innerHTML = `<b>${esc((dirty ? '• ' : '') + b)}</b><small>${esc(path ? VFS.dir(path).replace(HOME, '~') : 'nicht gespeichert')}</small>`; win.setTitle((dirty ? '• ' : '') + b + ' – Texteditor'); $('.ed-lang', B).textContent = lang(path); };
    const gutter = () => { const n = ta.value.split('\n').length; if (gut.childElementCount !== n) gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); gut.scrollTop = ta.scrollTop; };
    const pos = () => { const v = ta.value.slice(0, ta.selectionStart).split('\n'); $('.ed-pos', B).textContent = `Z. ${v.length}, Sp. ${v[v.length - 1].length + 1}`; };
    const load = p => { try { ta.value = LFS.read(p); path = p; dirty = false; title(); gutter(); } catch (e) { uiDialog(LAYER.modal, { title: 'Datei kann nicht geöffnet werden', text: e.message }); } };
    const doSave = async (as) => {
      let p = path;
      if (!p || as) { p = await fileDialog(LAYER.modal, { mode: 'save', adapter: posixAdapter(LFS), start: path ? VFS.dir(path) : HOME + '/Dokumente', name: path ? VFS.base(path) : 'Unbenannt.txt' }); if (!p) return false; }
      try { LFS.write(p, ta.value, { user: USER }); path = p; dirty = false; title(); return true; }
      catch (e) {
        if (e.code !== 'EACCES') { uiDialog(LAYER.modal, { title: 'Speichern fehlgeschlagen', text: e.message }); return false; }
        const ok = await authDialog(`»${VFS.base(p)}« gehört root. Zum Speichern ist eine Legitimierung notwendig.`);
        if (!ok) return false;
        try { LFS.write(p, ta.value, { user: 'root' }); path = p; dirty = false; title(); return true; } catch (e2) { uiDialog(LAYER.modal, { title: 'Speichern fehlgeschlagen', text: e2.message }); return false; }
      }
    };
    ta.addEventListener('input', () => { if (!dirty) { dirty = true; title(); } gutter(); pos(); });
    ta.addEventListener('scroll', () => { gut.scrollTop = ta.scrollTop; });
    ta.addEventListener('keyup', pos); ta.addEventListener('click', pos);
    ta.addEventListener('keydown', e => {
      if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); doSave(e.shiftKey); }
      if (e.ctrlKey && e.key.toLowerCase() === 'o') { e.preventDefault(); $('.ed-open', B).click(); }
      if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
    });
    $('.ed-save', B).onclick = () => doSave(false);
    $('.ed-new', B).onclick = () => launch('editor', {});
    $('.ed-open', B).onclick = async () => { const p = await fileDialog(LAYER.modal, { mode: 'open', adapter: posixAdapter(LFS), start: path ? VFS.dir(path) : HOME + '/Dokumente' }); if (p) load(p); };
    win.o.beforeClose = async () => {
      if (!dirty) return true;
      const r = await uiDialog(LAYER.modal, { title: 'Änderungen speichern?', text: `Das Dokument »${path ? VFS.base(path) : 'Unbenanntes Dokument'}« wurde geändert.`, buttons: [{ label: 'Abbrechen', value: 'c', cancel: true }, { label: 'Verwerfen', value: 'd', danger: true }, { label: 'Speichern', value: 's', primary: true }] });
      if (r.value === 's') return doSave(false);
      return r.value === 'd';
    };
    win.o.onfocus = () => ta.focus();
    if (args.path) load(args.path); else { title(); gutter(); }
    setTimeout(() => ta.focus(), 40);
  }
};

/* ---------- Bildbetrachter ---------- */
APPS.viewer = {
  name: 'Bildbetrachter', icon: 'viewer', w: 720, h: 520, proc: 'eog', mem: 44,
  mount(win, args) {
    const B = win.body; B.classList.add('iv');
    let d = ''; try { d = LFS.read(args.path); } catch (e) { B.innerHTML = `<p class="fm-empty">${esc(e.message)}</p>`; return; }
    const src = d.startsWith('<svg') || d.startsWith('<?xml') ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d) : d;
    win.setTitle(VFS.base(args.path) + ' – Bildbetrachter');
    B.innerHTML = `<div class="iv-stage"><img alt="${esc(VFS.base(args.path))}" src="${esc(src)}"></div><div class="iv-bar"><button class="ib" data-z="-">−</button><span class="iv-z">100 %</span><button class="ib" data-z="+">＋</button><button class="btn" data-z="0">Einpassen</button></div>`;
    let z = 1; const img = $('img', B), zl = $('.iv-z', B);
    const set = () => { img.style.transform = `scale(${z})`; zl.textContent = Math.round(z * 100) + ' %'; };
    $$('[data-z]', B).forEach(b => b.onclick = () => { const k = b.dataset.z; z = k === '+' ? Math.min(8, z * 1.25) : k === '-' ? Math.max(0.1, z / 1.25) : 1; set(); });
  }
};

/* ---------- Systemmonitor ---------- */
APPS.monitor = {
  name: 'Systemmonitor', icon: 'monitor', w: 780, h: 540, proc: 'gnome-system-monitor', mem: 72, cpu: 1.2,
  mount(win) {
    const B = win.body; B.classList.add('mon');
    B.innerHTML = `<div class="tabs" role="tablist"><button class="on" data-t="p">Prozesse</button><button data-t="r">Ressourcen</button><button data-t="f">Dateisysteme</button></div>
      <div class="mon-p"><div class="mon-tbl"></div><div class="mon-act"><span class="mon-sum"></span><button class="btn dan mon-kill" disabled>Prozess beenden</button></div></div>
      <div class="mon-r" hidden><h4>CPU-Verlauf <span class="mon-cpuv"></span></h4><div class="mon-graph"><canvas></canvas></div>
        <h4>Speicher und Auslagerung</h4><div class="mon-mem"></div>
        <h4>Netzwerk</h4><div class="mon-net"></div></div>
      <div class="mon-f" hidden></div>`;
    let tab = 'p', selPid = null, sortK = 'cpu', hist = Array(60).fill(0), sel;
    const tbl = $('.mon-tbl', B), kill = $('.mon-kill', B), cv = $('canvas', B);
    $$('.tabs button', B).forEach(b => b.onclick = () => { tab = b.dataset.t; $$('.tabs button', B).forEach(x => x.classList.toggle('on', x === b)); $('.mon-p', B).hidden = tab !== 'p'; $('.mon-r', B).hidden = tab !== 'r'; $('.mon-f', B).hidden = tab !== 'f'; tick(); });
    const tick = () => {
      if (!B.isConnected) return clearInterval(iv);
      const rows = procRows(LSYS), m = memStats(LSYS);
      const tot = Math.min(99, 2 + rows.reduce((s, p) => s + p.cpuNow, 0) / 4);
      hist.push(tot); hist.shift();
      if (tab === 'p') {
        rows.sort((a, b) => sortK === 'cpu' ? b.cpuNow - a.cpuNow : sortK === 'mem' ? b.mem - a.mem : sortK === 'pid' ? a.pid - b.pid : a.name.localeCompare(b.name));
        tbl.innerHTML = `<table><thead><tr>${[['name', 'Prozessname'], ['user', 'Benutzer'], ['cpu', '% CPU'], ['mem', 'Speicher'], ['pid', 'PID']].map(([k, l]) => `<th data-k="${k}" class="${sortK === k ? 'on' : ''}">${l}</th>`).join('')}</tr></thead><tbody>${rows.map(p => `<tr data-pid="${p.pid}" class="${p.pid === selPid ? 'sel' : ''}"><td>${esc(p.name)}</td><td>${esc(p.user === '*' ? USER : p.user)}</td><td class="num">${p.cpuNow.toFixed(1).replace('.', ',')}</td><td class="num">${p.mem >= 1024 ? (p.mem / 1024).toFixed(1).replace('.', ',') + ' GB' : Math.round(p.mem) + ' MB'}</td><td class="num">${p.pid}</td></tr>`).join('')}</tbody></table>`;
        $('.mon-sum', B).textContent = `${rows.length} Prozesse · CPU ${tot.toFixed(0)} % · Speicher ${(m.used / 1024).toFixed(1).replace('.', ',')} von ${(m.total / 1024).toFixed(1).replace('.', ',')} GB`;
        sel = rows.find(p => p.pid === selPid); kill.disabled = !sel;
      }
      if (tab === 'r') {
        $('.mon-cpuv', B).textContent = tot.toFixed(1).replace('.', ',') + ' %';
        const W = cv.width = cv.parentElement.clientWidth * devicePixelRatio, H = cv.height = cv.parentElement.clientHeight * devicePixelRatio, c = cv.getContext('2d');
        const acc = getComputedStyle(B).getPropertyValue('--acc').trim() || '#4c8dff', line = getComputedStyle(B).getPropertyValue('--wl').trim();
        c.strokeStyle = line; c.lineWidth = 1; for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(0, H * i / 4); c.lineTo(W, H * i / 4); c.stroke(); }
        c.beginPath(); hist.forEach((v, i) => { const x = i / (hist.length - 1) * W, y = H - v / 100 * H; i ? c.lineTo(x, y) : c.moveTo(x, y); });
        c.strokeStyle = acc; c.lineWidth = 2 * devicePixelRatio; c.stroke(); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.globalAlpha = .18; c.fillStyle = acc; c.fill(); c.globalAlpha = 1;
        $('.mon-mem', B).innerHTML = `<div class="meter"><span style="width:${(m.used / m.total * 100).toFixed(1)}%"></span></div><p>Arbeitsspeicher: <b>${(m.used / 1024).toFixed(1).replace('.', ',')} GB</b> (${(m.used / m.total * 100).toFixed(0)} %) von ${(m.total / 1024).toFixed(1).replace('.', ',')} GB · Cache ${(m.cache / 1024).toFixed(1).replace('.', ',')} GB</p><div class="meter"><span style="width:0%"></span></div><p>Auslagerung: <b>0 Bytes</b> von 4,0 GB</p>`;
        const rx = (180 + Math.random() * 60).toFixed(1).replace('.', ','), tx = (12 + Math.random() * 9).toFixed(1).replace('.', ',');
        $('.mon-net', B).innerHTML = `<p>Empfangen: <b>${rx} KiB/s</b> · Gesamt 214,9 MB</p><p>Gesendet: <b>${tx} KiB/s</b> · Gesamt 9,2 MB</p>`;
      }
      if (tab === 'f') {
        const G = 1024 ** 3, rows2 = [['/dev/nvme0n1p2', '/', 'ext4', 216.8 * G, 38.2 * G + LFS.du(LFS.root)], ['/dev/nvme0n1p1', '/boot/efi', 'vfat', 0.5 * G, 0.006 * G]];
        if (LFS.mounts['/mnt/windows']) rows2.push(['/dev/nvme0n1p3', '/mnt/windows', 'ntfs3', 256 * G, 71.4 * G + LFS.du(WFS.root)]);
        $('.mon-f', B).innerHTML = `<table><thead><tr><th>Gerät</th><th>Verzeichnis</th><th>Typ</th><th>Gesamt</th><th>Belegt</th><th style="width:30%"></th></tr></thead><tbody>${rows2.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td class="num">${fmtSize(r[3], true)}</td><td class="num">${fmtSize(r[4], true)}</td><td><div class="meter"><span style="width:${(r[4] / r[3] * 100).toFixed(1)}%"></span></div></td></tr>`).join('')}</tbody></table>`;
      }
    };
    tbl.addEventListener('click', e => { const th = e.target.closest('th'); if (th) { sortK = th.dataset.k; tick(); return; } const tr = e.target.closest('tr[data-pid]'); if (tr) { selPid = +tr.dataset.pid; tick(); } });
    kill.onclick = async () => {
      if (!sel) return;
      const r = await uiDialog(LAYER.modal, { title: `»${sel.name}« beenden?`, text: 'Nicht gespeicherte Daten des Prozesses gehen möglicherweise verloren.', buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Prozess beenden', value: true, primary: true, danger: true }] });
      if (!r.value) return;
      let res = LP.kill(sel.pid, USER);
      if (res === 'EPERM') { if (await authDialog(`Zum Beenden von »${sel.name}« (Besitzer: root) ist eine Legitimierung notwendig.`)) res = LP.kill(sel.pid, 'root'); }
      selPid = null; tick();
    };
    const iv = setInterval(tick, 1500); tick();
  }
};

/* ---------- Rechner (auch für Windows) ---------- */
function mountCalc(B, style) {
  B.classList.add('calc', 'calc-' + style);
  B.innerHTML = `<div class="calc-d"><div class="calc-h"></div><input class="calc-in" value="0" aria-label="Eingabe" inputmode="decimal"></div><div class="calc-k">${['C', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '(', '0', ',', '='].map(k => `<button data-k="${k}" class="${/[÷×−+=]/.test(k) ? 'op' : ''} ${k === '=' ? 'eq' : ''}">${k}</button>`).join('')}</div>`;
  const inp = $('.calc-in', B), hist = $('.calc-h', B); let fresh = true;
  const press = k => {
    if (k === 'C') { inp.value = '0'; hist.textContent = ''; fresh = true; return; }
    if (k === '⌫') { inp.value = inp.value.length > 1 ? inp.value.slice(0, -1) : '0'; return; }
    if (k === '=') { try { const r = calcEval(inp.value.replace(/\(/g, '(').replace(/\)/g, ')')); hist.textContent = inp.value + ' ='; inp.value = String(r).replace('.', ','); fresh = true; } catch (e) { hist.textContent = e.message; } return; }
    if (k === '(') { const o = (inp.value.match(/\(/g) || []).length, c = (inp.value.match(/\)/g) || []).length; k = o > c && /[\d)]$/.test(inp.value) ? ')' : '('; }
    if (fresh && /[\d,(]/.test(k)) inp.value = '';
    fresh = false; inp.value += k;
  };
  $('.calc-k', B).addEventListener('click', e => { const b = e.target.closest('button'); if (b) press(b.dataset.k); });
  inp.addEventListener('keydown', e => {
    const map = { Enter: '=', '=': '=', Escape: 'C', Backspace: '⌫', '*': '×', '/': '÷', '-': '−', '+': '+', '.': ',', ',': ',', '%': '%', '(': '(', ')': ')' };
    if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); } else if (map[e.key]) { e.preventDefault(); if (e.key === ')') { inp.value += ')'; fresh = false; } else press(map[e.key]); }
  });
  setTimeout(() => inp.focus(), 40);
  return { focus: () => inp.focus() };
}
APPS.calc = { name: 'Rechner', icon: 'calc', w: 320, h: 470, proc: 'gnome-calculator', mem: 40, resizable: true, mount(win) { const c = mountCalc(win.body, 'linux'); win.o.onfocus = c.focus; } };

/* ---------- Minen (auch für Windows/Wine) ---------- */
function mountMines(B, style) {
  B.classList.add('mines', 'mines-' + style);
  const LV = { Leicht: [9, 9, 10], Mittel: [16, 16, 40] };
  let lv = 'Leicht', W, H, M, cells, first, over, flags, t0, tm;
  B.innerHTML = `<div class="mn-bar"><select class="mn-lv" aria-label="Schwierigkeit">${Object.keys(LV).map(k => `<option>${k}</option>`).join('')}</select><span class="mn-left">💣 10</span><button class="mn-face" aria-label="Neues Spiel">🙂</button><span class="mn-time">⏱ 0</span></div><div class="mn-wrap"><div class="mn-grid"></div></div><p class="mn-tip">Linksklick: aufdecken · Rechtsklick/langes Drücken: Flagge</p>`;
  const grid = $('.mn-grid', B), face = $('.mn-face', B);
  const reset = () => {
    [W, H, M] = LV[lv]; first = true; over = false; flags = 0; clearInterval(tm); t0 = 0; $('.mn-time', B).textContent = '⏱ 0';
    cells = Array.from({ length: W * H }, () => ({ m: false, o: false, f: false, n: 0 }));
    grid.style.gridTemplateColumns = `repeat(${W}, var(--mc))`; face.textContent = '🙂'; draw();
  };
  const nb = i => { const x = i % W, y = (i / W) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H) r.push(ny * W + nx); } return r; };
  const plant = safe => { const ban = new Set([safe, ...nb(safe)]); let k = 0; while (k < M) { const i = Math.random() * W * H | 0; if (!cells[i].m && !ban.has(i)) { cells[i].m = true; k++; } } cells.forEach((c, i) => c.n = nb(i).filter(j => cells[j].m).length); };
  const open = i => { const c = cells[i]; if (c.o || c.f) return; c.o = true; if (c.m) return; if (!c.n) nb(i).forEach(open); };
  const draw = () => {
    grid.innerHTML = cells.map((c, i) => `<button data-i="${i}" class="mc ${c.o ? 'o' : ''} ${c.o && c.m ? 'boom' : ''} n${c.n}" aria-label="Feld">${c.f && !c.o ? '🚩' : c.o ? (c.m ? '💣' : c.n || '') : ''}</button>`).join('');
    $('.mn-left', B).textContent = '💣 ' + (M - flags);
  };
  const check = () => { if (cells.every(c => c.m || c.o)) { over = true; clearInterval(tm); face.textContent = '😎'; cells.forEach(c => { if (c.m) c.f = true; }); flags = M; } };
  grid.addEventListener('click', e => {
    const b = e.target.closest('.mc'); if (!b || over) return; const i = +b.dataset.i;
    if (first) { plant(i); first = false; t0 = Date.now(); tm = setInterval(() => $('.mn-time', B).textContent = '⏱ ' + Math.floor((Date.now() - t0) / 1000), 500); }
    const c = cells[i];
    if (c.o && c.n) { const fl = nb(i).filter(j => cells[j].f).length; if (fl === c.n) nb(i).forEach(open); }
    else open(i);
    if (cells.some(x => x.o && x.m)) { over = true; clearInterval(tm); face.textContent = '😵'; cells.forEach(x => { if (x.m) x.o = true; }); }
    else check();
    draw();
  });
  onContext(grid, e => { const b = e.target.closest && e.target.closest('.mc'); if (!b || over) return; const c = cells[+b.dataset.i]; if (c.o) return; c.f = !c.f; flags += c.f ? 1 : -1; draw(); });
  face.onclick = reset; $('.mn-lv', B).onchange = e => { lv = e.target.value; reset(); };
  reset();
  return () => clearInterval(tm);
}
APPS.mines = { name: 'Minen', icon: 'mines', w: 380, h: 470, proc: 'gnome-mines', mem: 58, pkg: 'gnome-mines', mount(win) { const stop = mountMines(win.body, 'linux'); win.o.onClose = (p => () => { p && p(); stop(); })(win.o.onClose); } };

/* ---------- Einstellungen ---------- */
APPS.settings = {
  name: 'Einstellungen', icon: 'settings', w: 820, h: 560, proc: 'gnome-control-center', mem: 88, single: true,
  mount(win, args) {
    const B = win.body; B.classList.add('set');
    const pages = [['bg', 'Hintergrund'], ['look', 'Darstellung'], ['user', 'Benutzer'], ['wine', 'Windows & Wine'], ['about', 'Info'], ['reset', 'System']];
    let page = args.page || 'bg';
    B.innerHTML = `<nav class="set-nav">${pages.map(([k, l]) => `<button data-p="${k}">${l}</button>`).join('')}</nav><div class="set-body"></div>`;
    const body = $('.set-body', B);
    const render = () => {
      $$('.set-nav button', B).forEach(b => b.classList.toggle('on', b.dataset.p === page));
      if (page === 'bg') body.innerHTML = `<h2>Hintergrund</h2><div class="wp-grid">${Object.keys(WALLS).map(k => `<button class="wp ${CFG.wall === k ? 'on' : ''}" data-w="${k}" aria-label="${WALLS[k].name}"><span style="background-image:url('${wallURL(k)}')"></span><b>${WALLS[k].name}</b></button>`).join('')}</div><p class="hint">Eigene Bilder: in den Ordner »Bilder« ziehen und im Bildbetrachter öffnen.</p>`;
      if (page === 'look') body.innerHTML = `<h2>Darstellung</h2><h4>Stil</h4><div class="seg">${[['system', 'Wie System'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([k, l]) => `<button data-th="${k}" class="${CFG.theme === k ? 'on' : ''}">${l}</button>`).join('')}</div><h4>Akzentfarbe</h4><div class="acc-row">${ACCENTS.map(a => `<button class="acc ${CFG.accent === a ? 'on' : ''}" data-a="${a}" style="--c:${a}" aria-label="Akzentfarbe ${a}"></button>`).join('')}</div><h4>Dock</h4><label class="sw"><input type="checkbox" class="set-hot" ${CFG.clock24 !== false ? 'checked' : ''}> 24-Stunden-Uhr</label>`;
      if (page === 'user') body.innerHTML = `<h2>Benutzer</h2><div class="usr"><span class="avatar big">${esc((CFG.display || 'Nutzer')[0])}</span><div><label>Anzeigename<input class="set-name" value="${esc(CFG.display || 'Nutzer')}"></label><p class="hint">Benutzername: <code>${USER}</code> · Gruppen: sudo, audio, plugdev</p></div></div><h4>Passwort</h4><button class="btn set-pw">Passwort ändern …</button><p class="hint">Das Passwort gilt für die Anmeldung, sudo und Legitimierungsdialoge.</p>`;
      if (page === 'wine') body.innerHTML = `<h2>Windows & Wine</h2><div class="cards"><div class="card"><h4>Wine 9.0</h4><p>Startet Windows-Programme direkt auf diesem Desktop. Laufwerk C: liegt in <code>~/.wine/drive_c</code>, Laufwerk Z: ist das gesamte Linux-Dateisystem.</p><div class="row"><button class="btn" data-run="notepad">Editor</button><button class="btn" data-run="cmd">Eingabeaufforderung</button><button class="btn" data-run="explorer">Explorer</button><button class="btn" data-run="winecfg">winecfg</button></div></div><div class="card"><h4>Windows-11-VM</h4><p>Ein komplettes Windows mit Desktop, Startmenü und eigener Festplatte in <code>~/VMs</code>. Der Ordner »Öffentlich« erscheint dort als Laufwerk D:.</p><button class="btn pri" data-vm="1">Boxen öffnen</button></div><div class="card"><h4>Dual-Boot</h4><p>Beim Neustart im Bootmenü »Windows Boot Manager« wählen. Die Windows-Partition ist unter Linux in <code>/mnt/windows</code> eingehängt.</p><button class="btn" data-reboot="1">Jetzt neu starten …</button></div></div>`;
      if (page === 'about') { const m = memStats(LSYS); body.innerHTML = `<h2>Info</h2><div class="about"><div class="about-logo">${SAIL_SVG}</div><dl class="props"><dt>Gerätename</dt><dd>${esc(LSYS.host)}</dd><dt>Betriebssystem</dt><dd>${LSYS.os} (64-Bit)</dd><dt>Kernel</dt><dd>Linux ${LSYS.kernel}</dd><dt>Desktop</dt><dd>Vela Shell 46 (Wayland)</dd><dt>Hardware-Modell</dt><dd>${LSYS.model}</dd><dt>Prozessor</dt><dd>${LSYS.cpu} × ${LSYS.cores}</dd><dt>Arbeitsspeicher</dt><dd>${(m.total / 1024).toFixed(1).replace('.', ',')} GiB</dd><dt>Grafik</dt><dd>${LSYS.gpu}</dd><dt>Datenträger</dt><dd>512,1 GB (Samsung SSD 980 PRO)</dd><dt>Gespeichert</dt><dd>${fmtSize(storageBytes(), true)} im Browser</dd></dl></div>`; }
      if (page === 'reset') body.innerHTML = `<h2>System</h2><div class="card"><h4>Auf Werkseinstellungen zurücksetzen</h4><p>Löscht alle Dateien, installierten Pakete, Einstellungen und VM-Festplatten. Das System startet danach neu.</p><button class="btn dan set-reset">Alles zurücksetzen …</button></div><div class="card"><h4>Energie</h4><div class="row"><button class="btn" data-pw="lock">Sperren</button><button class="btn" data-pw="logout">Abmelden</button><button class="btn" data-pw="reboot">Neu starten</button><button class="btn" data-pw="off">Ausschalten</button></div></div>`;
    };
    $('.set-nav', B).onclick = e => { const b = e.target.closest('button'); if (b) { page = b.dataset.p; render(); } };
    body.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.w) { CFG.wall = t.dataset.w; saveCfg(); applyLook(); render(); }
      if (t.dataset.th) { CFG.theme = t.dataset.th; saveCfg(); applyLook(); render(); }
      if (t.dataset.a) { CFG.accent = t.dataset.a; saveCfg(); applyLook(); render(); }
      if (t.dataset.run) wineRun(t.dataset.run);
      if (t.dataset.vm) launch('boxes');
      if (t.dataset.reboot) power('reboot');
      if (t.dataset.pw) power(t.dataset.pw);
      if (t.classList.contains('set-pw')) changePwDialog();
      if (t.classList.contains('set-reset')) {
        const r = await uiDialog(LAYER.modal, { title: 'Wirklich alles zurücksetzen?', text: 'Alle Daten in diesem Browser werden gelöscht.', buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Zurücksetzen', value: true, primary: true, danger: true }] });
        if (r.value) factoryReset();
      }
    });
    body.addEventListener('change', e => {
      if (e.target.classList.contains('set-name')) { CFG.display = e.target.value.trim() || 'Nutzer'; saveCfg(); render(); }
      if (e.target.classList.contains('set-hot')) { CFG.clock24 = e.target.checked; saveCfg(); tickClock(); }
    });
    render();
  }
};

/* ---------- Software ---------- */
APPS.software = {
  name: 'Software', icon: 'software', w: 860, h: 580, proc: 'gnome-software', mem: 140, single: true,
  mount(win) {
    const B = win.body; B.classList.add('sw-app');
    let cat = 'Alle', q = ''; const busy = {};
    B.innerHTML = `<div class="sw-head"><div><h2>Software</h2><p>Programme aus den Vela-Paketquellen installieren und entfernen</p></div><input class="sw-q" placeholder="Pakete durchsuchen" aria-label="Pakete durchsuchen"></div><div class="seg sw-cats"></div><div class="sw-grid"></div>`;
    const PIC = { cowsay: '🐄', figlet: 'Aa', sl: '🚂', cmatrix: '⌗', 'fortune-mod': '🔮', htop: '▤', 'gnome-mines': '💣', neofetch: '⛵', tree: '🌲', bc: '±', curl: '⇅', wine: '🍷', 'vela-boxes': '▣', nano: '✎', 'openssh-server': '🔑', nginx: '🌐' };
    const list = () => Object.keys(PKGS).filter(n => !PKGS[n].ess && PKGS[n].cat);
    const render = () => {
      if (!B.isConnected) return;
      const inst = Pkg.list(LFS), cats = ['Alle', 'Installiert', ...new Set(list().map(n => PKGS[n].cat))];
      $('.sw-cats', B).innerHTML = cats.map(c => `<button class="${c === cat ? 'on' : ''}" data-c="${c}">${c}</button>`).join('');
      const items = list().filter(n => (cat === 'Alle' || (cat === 'Installiert' ? inst.has(n) : PKGS[n].cat === cat)) && (!q || (n + PKGS[n].d).toLowerCase().includes(q)));
      $('.sw-grid', B).innerHTML = items.map(n => { const p = PKGS[n], on = inst.has(n), b = busy[n]; return `<article class="sw-card"><span class="sw-pic">${PIC[n] || '▦'}</span><div class="sw-txt"><h4>${esc(n)}</h4><p>${esc(p.d)}</p><small>${esc(p.v)} · ${kB(p.s)}</small></div><div class="sw-btns">${b ? `<div class="meter"><span style="width:${b}%"></span></div>` : on ? `${p.app || (p.cmds && !['wine'].includes(n)) ? `<button class="btn" data-open="${n}">Öffnen</button>` : ''}<button class="btn dan" data-rm="${n}">Entfernen</button>` : `<button class="btn pri" data-in="${n}">Installieren</button>`}</div></article>`; }).join('') || '<p class="fm-empty">Keine Pakete gefunden</p>';
    };
    const run = async (n, rm) => {
      if (!(await authDialog(`Zum ${rm ? 'Entfernen' : 'Installieren'} von »${n}« ist eine Legitimierung notwendig.`))) return;
      for (let p = 5; p <= 100; p += 9 + Math.random() * 14) { busy[n] = Math.min(100, p); render(); await sleep(130 + Math.min(PKGS[n].s, 4000) / 40); }
      delete busy[n]; rm ? Pkg.remove(LFS, n) : Pkg.install(LFS, n);
      notify(rm ? 'Software entfernt' : 'Software installiert', `${n} ${PKGS[n].v}`); render();
    };
    B.addEventListener('click', e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.c) { cat = t.dataset.c; render(); }
      if (t.dataset.in) run(t.dataset.in, false);
      if (t.dataset.rm) run(t.dataset.rm, true);
      if (t.dataset.open) { const p = PKGS[t.dataset.open]; if (p.app) launch(p.app); else launch('terminal', { run: p.cmds[0] === 'cowsay' ? 'cowsay "Muuuh! Hallo aus Vela Linux"' : p.cmds[0] === 'figlet' ? 'figlet Vela' : p.cmds[0] }); }
    });
    $('.sw-q', B).addEventListener('input', e => { q = e.target.value.toLowerCase(); render(); });
    const off = onPkg(render); win.o.onClose = (p => () => { p && p(); off(); })(win.o.onClose);
    render();
  }
};

/* ---------- Boxen: virtuelle Maschinen ---------- */
APPS.boxes = {
  name: 'Boxen', icon: 'boxes', w: 860, h: 560, proc: 'gnome-boxes', mem: 120, single: true, pkg: 'vela-boxes',
  mount(win) {
    const B = win.body; B.classList.add('bx');
    let selId = CFG.vms[0] && CFG.vms[0].id;
    const render = () => {
      if (!B.isConnected) return;
      const vm = CFG.vms.find(v => v.id === selId) || CFG.vms[0]; if (vm) selId = vm.id;
      const disk = vm ? LFS.walk(vmDiskPath(vm)) : null, run = vm && VM_RUN[vm.id];
      B.innerHTML = `<aside class="bx-list"><div class="bx-lh"><b>Virtuelle Maschinen</b><button class="ib bx-new" title="Neue VM" aria-label="Neue VM">＋</button></div>${CFG.vms.map(v => `<button class="bx-it ${v.id === selId ? 'on' : ''}" data-id="${v.id}"><span class="bx-os os-${v.os}">${v.os === 'win' ? WIN_LOGO : SAIL_SVG}</span><span><b>${esc(v.name)}</b><small>${VM_RUN[v.id] ? '<i class="dot on"></i>Läuft' : '<i class="dot"></i>Ausgeschaltet'}</small></span></button>`).join('')}</aside>
      <section class="bx-main">${vm ? `
        <div class="bx-hero os-${vm.os}"><div class="bx-scr">${run ? '<span class="bx-live">Läuft – Fenster öffnen</span>' : vm.os === 'win' ? WIN_LOGO : SAIL_SVG}</div>
          <div><h2>${esc(vm.name)}</h2><p>${vm.os === 'win' ? 'Windows 11 Pro 24H2 · 64-Bit' : 'Vela Server 24.04 LTS · Konsole ohne Desktop'}</p>
          <div class="row"><button class="btn pri bx-start">${run ? 'Anzeigen' : 'Starten'}</button>${run ? '<button class="btn dan bx-stop">Ausschalten</button>' : ''}</div></div></div>
        <div class="bx-set">
          <label>Arbeitsspeicher <b class="bx-ramv">${vm.ram >= 1024 ? vm.ram / 1024 + ' GB' : vm.ram + ' MB'}</b><input type="range" class="bx-ram" min="512" max="8192" step="512" value="${vm.ram}" ${run ? 'disabled' : ''}></label>
          <label>Prozessoren <b class="bx-cpuv">${vm.cpus}</b><input type="range" class="bx-cpu" min="1" max="8" value="${vm.cpus}" ${run ? 'disabled' : ''}></label>
          <dl class="props"><dt>Festplatte</dt><dd><code>${esc(vmDiskPath(vm).replace(HOME, '~'))}</code> · ${disk ? fmtSize(LFS.size(disk), true) + ' belegt von 64 GB' : '<b class="err">fehlt!</b>'}</dd>
          ${vm.os === 'win' ? `<dt>Freigabe</dt><dd>~/Öffentlich → Laufwerk D:</dd>` : `<dt>Anmeldung</dt><dd><code>admin</code> / Passwort <code>admin</code></dd>`}
          <dt>Netzwerk</dt><dd>NAT (10.0.2.15)</dd><dt>Beschleunigung</dt><dd>KVM (AMD-V)</dd></dl>
          <div class="row"><button class="btn bx-reinst" ${run ? 'disabled' : ''}>Festplatte neu installieren …</button><button class="btn dan bx-del" ${run ? 'disabled' : ''}>VM löschen …</button></div>
        </div>` : '<p class="fm-empty">Keine virtuellen Maschinen. Mit ＋ eine neue anlegen.</p>'}</section>`;
    };
    B.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      const vm = CFG.vms.find(v => v.id === selId);
      if (t.dataset.id) { selId = t.dataset.id; render(); }
      if (t.classList.contains('bx-start')) startVM(vm);
      if (t.classList.contains('bx-stop')) VM_RUN[vm.id] && VM_RUN[vm.id].power('off');
      if (t.classList.contains('bx-new')) {
        const r = await uiDialog(LAYER.modal, { title: 'Neue virtuelle Maschine', html: `<label class="dlg-l">Betriebssystem<select class="nv-os"><option value="win">Windows 11 Pro (aus win11_24H2_German_x64.iso)</option><option value="srv">Vela Server 24.04 (aus vela-server-24.04-amd64.iso)</option></select></label>`, input: { value: 'Neue VM', placeholder: 'Name' }, buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Erstellen', value: true, primary: true }], onmount: el => { $('.nv-os', el).onchange = ev => { $('.dlg-in', el).value = ev.target.value === 'win' ? 'Windows 11 (2)' : 'Vela Server (2)'; }; } });
        if (!r.value) return;
        const os = $('.nv-os', r.el).value, name = (r.input || '').trim() || 'Neue VM';
        const vmn = { id: 'vm' + Date.now().toString(36), name, os, ram: os === 'win' ? 4096 : 1024, cpus: os === 'win' ? 4 : 1, disk: name.replace(/[\/\\]/g, '-') + '.qcow2' };
        CFG.vms.push(vmn); saveCfg(); createDisk(vmn); selId = vmn.id; render(); notify('VM erstellt', `${name} – Festplatte in ~/VMs angelegt`);
      }
      if (t.classList.contains('bx-reinst')) { const r = await uiDialog(LAYER.modal, { title: `»${vm.name}« neu installieren?`, text: 'Die virtuelle Festplatte wird gelöscht und frisch installiert.', buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Neu installieren', value: true, primary: true, danger: true }] }); if (r.value) { createDisk(vm); render(); } }
      if (t.classList.contains('bx-del')) { const r = await uiDialog(LAYER.modal, { title: `»${vm.name}« löschen?`, text: 'Die VM und ihre Festplatte werden entfernt.', buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Löschen', value: true, primary: true, danger: true }] }); if (r.value) { try { LFS.remove(vmDiskPath(vm), { user: USER }); } catch (_) {} CFG.vms = CFG.vms.filter(v => v !== vm); saveCfg(); selId = CFG.vms[0] && CFG.vms[0].id; render(); } }
    });
    B.addEventListener('input', e => {
      const vm = CFG.vms.find(v => v.id === selId); if (!vm) return;
      if (e.target.classList.contains('bx-ram')) { vm.ram = +e.target.value; $('.bx-ramv', B).textContent = vm.ram >= 1024 ? vm.ram / 1024 + ' GB' : vm.ram + ' MB'; saveCfg(); }
      if (e.target.classList.contains('bx-cpu')) { vm.cpus = +e.target.value; $('.bx-cpuv', B).textContent = vm.cpus; saveCfg(); }
    });
    const off = onVM(render), off2 = watchFS(() => { if (!B.querySelector('input:active')) render(); });
    win.o.onClose = (p => () => { p && p(); off(); off2(); })(win.o.onClose);
    render();
  }
};
