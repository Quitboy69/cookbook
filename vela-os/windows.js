/* windows.js — Windows-Schicht: Laufwerke, cmd.exe, Explorer, Editor, Paint, Task-Manager, Desktop.
   Läuft in drei Modi: 'wine' (Fenster auf dem Linux-Desktop), 'vm' (in Boxen), 'native' (Dual-Boot). */
const WIN_LOGO = '<svg class="ico" viewBox="0 0 48 48" aria-hidden="true"><rect x="7" y="7" width="16" height="16" rx="1.5" fill="#1a8cff"/><rect x="25" y="7" width="16" height="16" rx="1.5" fill="#1a8cff"/><rect x="7" y="25" width="16" height="16" rx="1.5" fill="#1a8cff"/><rect x="25" y="25" width="16" height="16" rx="1.5" fill="#1a8cff"/></svg>';
const wt = (c1, c2, g) => SVG(`<defs><linearGradient id="w${c1.slice(1)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>${g.replace(/FILL/g, `url(#w${c1.slice(1)})`)}`);
const WICON = {
  notepad: wt('#4aa3ff', '#1f6fd1', '<path d="M12 6h18l8 8v26a2 2 0 01-2 2H12a2 2 0 01-2-2V8a2 2 0 012-2z" fill="FILL"/><path d="M15 18h18M15 24h18M15 30h12" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>'),
  cmd: wt('#3b4250', '#14171c', '<rect x="5" y="9" width="38" height="30" rx="3" fill="FILL"/><path d="M11 18l6 5-6 5" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 30h9" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>'),
  explorer: wt('#ffd25e', '#f0a91c', '<path d="M5 14a3 3 0 013-3h10l4 4h18a3 3 0 013 3v18a3 3 0 01-3 3H8a3 3 0 01-3-3z" fill="FILL"/><path d="M5 20h38" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>'),
  calc: wt('#8a96a8', '#4b5566', '<rect x="11" y="5" width="26" height="38" rx="4" fill="FILL"/><rect x="15" y="9" width="18" height="8" rx="1.5" fill="#dfe6f0"/><g fill="#fff">' + [23, 30, 37].map(y => [17.5, 24, 30.5].map(x => `<circle cx="${x}" cy="${y}" r="2.2"/>`).join('')).join('') + '</g>'),
  paint: wt('#ff9a62', '#e5503a', '<path d="M24 6c10 0 18 7 18 16 0 5-4 7-8 7h-4a3 3 0 00-2 5c1 2 0 4-3 4C14 38 6 31 6 22S14 6 24 6z" fill="FILL"/><circle cx="15" cy="20" r="3" fill="#ffe14d"/><circle cx="22" cy="13" r="3" fill="#3ddc84"/><circle cx="31" cy="14" r="3" fill="#4aa3ff"/><circle cx="35" cy="21" r="3" fill="#b06bff"/>'),
  taskmgr: wt('#3fcf7e', '#178a4c', '<rect x="5" y="8" width="38" height="32" rx="3" fill="FILL"/><path d="M10 30l7-7 5 4 7-10 9 8" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  settings: wt('#7b8aa0', '#46546b', `<path d="${gearPath(24, 24, 11, 15, 8)}" fill="FILL"/><circle cx="24" cy="24" r="5" fill="#fff"/>`),
  winver: wt('#4aa3ff', '#1f6fd1', '<circle cx="24" cy="24" r="18" fill="FILL"/><circle cx="24" cy="15" r="2.6" fill="#fff"/><path d="M24 21v13" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>'),
  mines: wt('#7dd3fc', '#2b8fd8', '<rect x="5" y="5" width="38" height="38" rx="5" fill="FILL"/><circle cx="24" cy="25" r="8" fill="#1d2633"/><path d="M24 12v4M24 34v4M11 25h4M33 25h4" stroke="#1d2633" stroke-width="2.6" stroke-linecap="round"/><circle cx="21" cy="22" r="2.2" fill="#fff"/>'),
  winecfg: wt('#d4365f', '#7a0f30', `<circle cx="24" cy="24" r="18" fill="FILL"/><path d="${gearPath(24, 24, 7, 10, 8)}" fill="#fff"/>`),
  pc: wt('#4aa3ff', '#1f6fd1', '<rect x="6" y="9" width="36" height="24" rx="2.5" fill="FILL"/><path d="M18 39h12M24 33v6" stroke="#5b6b82" stroke-width="3" stroke-linecap="round"/>'),
  recycle: wt('#d6e4f5', '#9fb7d4', '<path d="M13 14h22l-2 26a2 2 0 01-2 2H17a2 2 0 01-2-2z" fill="FILL" stroke="#7c93b3"/><path d="M11 13h26M20 13v-3h8v3" stroke="#7c93b3" stroke-width="2.4" fill="none" stroke-linecap="round"/>'),
  drive: wt('#cfd8e3', '#9aa8ba', '<rect x="5" y="15" width="38" height="18" rx="3" fill="FILL"/><circle cx="36" cy="24" r="2" fill="#3fcf7e"/><path d="M10 24h16" stroke="#6b7a90" stroke-width="2.4" stroke-linecap="round"/>'),
  user: wt('#9aa7b8', '#5f6b7d', '<circle cx="24" cy="24" r="20" fill="FILL"/><circle cx="24" cy="19" r="7" fill="#fff"/><path d="M11 37c3-6 8-8 13-8s10 2 13 8" fill="#fff"/>'),
  search: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
};
const W_FOLDER = '<svg class="ico" viewBox="0 0 48 48" aria-hidden="true"><path d="M4 12a3 3 0 013-3h11l4 4h19a3 3 0 013 3v22a3 3 0 01-3 3H7a3 3 0 01-3-3z" fill="#e8a925"/><path d="M4 18a3 3 0 013-3h34a3 3 0 013 3v20a3 3 0 01-3 3H7a3 3 0 01-3-3z" fill="#ffc83d"/></svg>';
function wFileIcon(name, n) {
  if (n && n.t === 'd') return W_FOLDER;
  const l = name.toLowerCase(), d = (n && n.d) || '';
  const k = Object.keys(EXE_MAP).find(x => l === x + '.exe');
  if (k && WICON[EXE_MAP[k]]) return WICON[EXE_MAP[k]];
  if (/\.(png|jpe?g|bmp|gif)$/.test(l) && d.startsWith('data:image')) return `<span class="thumb"><img alt="" src="${esc(d)}"></span>`;
  return fileIcon(name, n);
}
const EXE_MAP = { notepad: 'notepad', cmd: 'cmd', explorer: 'explorer', calc: 'calc', mspaint: 'paint', taskmgr: 'taskmgr', winver: 'winver', winemine: 'mines', winmine: 'mines', winecfg: 'winecfg', systemsettings: 'settings', control: 'settings', wordpad: 'notepad', wineconsole: 'cmd' };
const exeKey = s => { const b = String(s).replace(/"/g, '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, ''); return EXE_MAP[b] || null; };
const thou = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/* ===== Laufwerke ===== */
class WinDrives {
  constructor(map, user = USER) { this.map = map; this.user = user; this.cwds = {}; }
  parse(p, cwd = 'C:\\') {
    p = String(p ?? '').replace(/\//g, '\\').trim().replace(/^"|"$/g, '');
    let drive, rest; const m = /^([A-Za-z]):(.*)$/.exec(p);
    if (m) { drive = m[1].toUpperCase(); rest = m[2]; if (!rest.startsWith('\\')) rest = (cwd[0].toUpperCase() === drive ? cwd.slice(2) : (this.cwds[drive] || '\\')) + '\\' + rest; }
    else if (p.startsWith('\\')) { drive = cwd[0].toUpperCase(); rest = p; }
    else { drive = cwd[0].toUpperCase(); rest = cwd.slice(2) + '\\' + p; }
    const parts = []; for (const s of rest.split('\\')) { if (!s || s === '.') continue; if (s === '..') parts.pop(); else parts.push(s); }
    return { drive, parts, win: drive + ':\\' + parts.join('\\') };
  }
  res(p, cwd) {
    const r = this.parse(p, cwd), d = this.map[r.drive];
    if (!d) throw new FSErr('ENODRIVE', p);
    return { ...r, fs: d.fs, abs: VFS.norm(d.root + '/' + r.parts.join('/')), d };
  }
  real(p, cwd) { const r = this.res(p, cwd); const rp = r.fs.realPath(r.abs, { ci: true }); const rel = rp.slice(VFS.norm(r.d.root).length).replace(/^\//, ''); return r.drive + ':\\' + rel.split('/').filter(Boolean).join('\\'); }
  stat(p, cwd) { const r = this.res(p, cwd); return r.fs.walk(r.abs, { ci: true }); }
  exists(p, cwd) { try { return !!this.stat(p, cwd); } catch (_) { return false; } }
  isDir(p, cwd) { try { const n = this.stat(p, cwd); return !!n && n.t === 'd'; } catch (_) { return false; } }
  read(p, cwd) { const r = this.res(p, cwd); return r.fs.read(r.abs, { ci: true }); }
  write(p, data, cwd, append) { const r = this.res(p, cwd); r.fs.write(r.abs, data, { ci: true, user: this.user, append }); }
  list(p, cwd) { const r = this.res(p, cwd); return r.fs.list(r.abs, { ci: true }).map(x => ({ name: x.name, node: x.node, dir: !!x.node && x.node.t === 'd' })); }
  mkdir(p, cwd) { const r = this.res(p, cwd); r.fs.mkdir(r.abs, { ci: true, user: this.user, parents: true }); }
  remove(p, cwd, rec) { const r = this.res(p, cwd); r.fs.remove(r.abs, { ci: true, user: this.user, recursive: rec, dirOk: true }); }
  copy(a, b, cwd) { const ra = this.res(a, cwd), rb = this.res(b, cwd); if (ra.fs === rb.fs) return ra.fs.copy(ra.abs, rb.abs, { ci: true, user: this.user, recursive: true }); const n = ra.fs.walk(ra.abs, { ci: true }); if (!n) throw new FSErr('ENOENT'); if (n.t === 'd') throw new FSErr('EISDIR'); let t = rb.abs; if (rb.fs.isDir(t, { ci: true })) t = VFS.norm(VFS.base(ra.abs), t); rb.fs.write(t, n.d, { ci: true, user: this.user }); }
  move(a, b, cwd) { const ra = this.res(a, cwd), rb = this.res(b, cwd); if (ra.fs === rb.fs) return ra.fs.move(ra.abs, rb.abs, { ci: true, user: this.user }); this.copy(a, b, cwd); this.remove(a, cwd, true); }
  free(drive) { const d = this.map[drive]; return d ? Math.max(0, (d.size || 64e9) - (d.used || 22e9) - d.fs.du(d.fs.walk(d.root) || d.fs.root)) : 0; }
}
function winAdapter(D, home) {
  return { home, list: p => D.list(p), join: (p, n) => D.parse(n, p).win, parent: p => D.parse('..', p).win, isDir: p => D.isDir(p), exists: p => D.exists(p), norm: p => D.parse(p, home).win };
}
function posixAdapter(fs) {
  return { home: HOME, list: p => fs.list(p).map(x => ({ name: x.name, dir: !!x.node && x.node.t === 'd' })), join: (p, n) => VFS.norm(n, p), parent: p => VFS.dir(p), isDir: p => fs.isDir(VFS.norm(p)), exists: p => fs.exists(VFS.norm(p)), norm: p => VFS.norm(p) };
}
function winType(name, n) {
  if (n && n.t === 'd') return 'Dateiordner';
  const e = (name.split('.').pop() || '').toLowerCase();
  return { txt: 'Textdokument', bat: 'Windows-Batchdatei', exe: 'Anwendung', png: 'PNG-Datei', jpg: 'JPG-Datei', md: 'MD-Datei', ini: 'Konfigurationseinstellungen', dll: 'Anwendungserweiterung', iso: 'Datenträgerabbilddatei', sh: 'SH-Datei', log: 'Textdokument', reg: 'Registrierungseinträge', sys: 'Systemdatei', html: 'HTML-Dokument' }[e] || (name.includes('.') ? e.toUpperCase() + '-Datei' : 'Datei');
}

/* ===== cmd.exe ===== */
class CmdShell {
  constructor({ term, ctx, cwd }) {
    this.term = term; this.ctx = ctx; this.D = ctx.drives; this.cwd = cwd || ctx.paths.home; this.alive = true; this.echo = true; this.hist = []; this.level = 0;
    this.env = { USERNAME: USER, USERPROFILE: ctx.paths.home, COMPUTERNAME: ctx.host.toUpperCase(), OS: 'Windows_NT', PROCESSOR_ARCHITECTURE: 'AMD64', SYSTEMROOT: 'C:\\Windows', WINDIR: 'C:\\Windows', TEMP: ctx.paths.home + '\\AppData\\Local\\Temp', PATH: 'C:\\Windows\\system32;C:\\Windows;C:\\Windows\\System32\\Wbem', PATHEXT: '.COM;.EXE;.BAT;.CMD', PROMPT: '$P$G', NUMBER_OF_PROCESSORS: String(ctx.cpus || 4) };
  }
  var(k) { const u = k.toUpperCase(); if (u === 'CD') return this.cwd; if (u === 'DATE') return fmtDate(Date.now()).split(' ')[0]; if (u === 'TIME') return new Date().toTimeString().slice(0, 8) + ',00'; if (u === 'ERRORLEVEL') return String(this.level); if (u === 'RANDOM') return String(Math.random() * 32768 | 0); const key = Object.keys(this.env).find(x => x.toUpperCase() === u); return key ? this.env[key] : null; }
  prompt() { return this.echo ? this.cwd + '>' : ''; }
  banner() { this.term.write(this.ctx.mode === 'wine' ? 'Microsoft Windows 10.0.19045\n\n' : `Microsoft Windows [Version 10.0.26100.2314]\n(Simulation – läuft in Vela Linux)\n\n`); }
  async start(banner = true) {
    if (banner) this.banner();
    while (this.alive) {
      const l = await this.term.readLine(this.prompt(), { hist: this.hist, complete: s => this.complete(s) });
      if (l === null) { this.term.write('\n'); continue; }
      if (l === '\x04') continue;
      if (l.trim()) this.hist.push(l);
      try { await this.exec(l); } catch (e) { if (e !== ABORT) this.term.write(e.message + '\n'); }
      if (this.alive && this.echo) this.term.write('\n');
    }
    this.onexit && this.onexit();
  }
  complete(before) {
    const m = /(\S*)$/.exec(before), word = m[1], pre = before.slice(0, before.length - word.length);
    const dir = word.includes('\\') ? word.slice(0, word.lastIndexOf('\\') + 1) : '', base = word.slice(dir.length).toLowerCase();
    let items = []; try { items = this.D.list(dir || '.', this.cwd).filter(x => x.name.toLowerCase().startsWith(base)); } catch (_) {}
    if (!items.length) return {};
    if (items.length === 1) { const nm = items[0].name; return { replace: pre + dir + (nm.includes(' ') ? `"${nm}"` : nm) + (items[0].dir ? '\\' : '') }; }
    return { list: items.map(x => x.name) };
  }
  out(s) { this.term.write(s); }
  split(line) { const out = []; let cur = '', q = false, op = null; for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') q = !q; if (!q && (line.startsWith('&&', i) || line.startsWith('||', i))) { out.push({ t: cur, op }); op = line.slice(i, i + 2); cur = ''; i++; continue; } if (!q && c === '&') { out.push({ t: cur, op }); op = '&'; cur = ''; continue; } cur += c; } out.push({ t: cur, op }); return out.filter(x => x.t.trim()); }
  async exec(line) {
    line = line.replace(/%([^%\s]+)%/g, (m, k) => this.var(k) ?? m);
    for (const sg of this.split(line)) {
      if (sg.op === '&&' && this.level !== 0) continue;
      if (sg.op === '||' && this.level === 0) continue;
      this.level = await this.pipe(sg.t.trim());
      if (!this.alive) break;
    }
  }
  async pipe(seg) {
    if (seg.startsWith('@')) seg = seg.slice(1);
    const parts = []; let cur = '', q = false;
    for (const c of seg) { if (c === '"') q = !q; if (c === '|' && !q) { parts.push(cur); cur = ''; } else cur += c; }
    parts.push(cur);
    let input = null, st = 0;
    for (let i = 0; i < parts.length; i++) {
      let p = parts[i].trim(); const last = i === parts.length - 1;
      let redir = null; const rm = /\s*(>>?)\s*("[^"]+"|\S+)\s*$/.exec(p);
      if (rm && !/^echo\s*$/i.test(p.slice(0, rm.index))) { redir = { app: rm[1] === '>>', file: rm[2].replace(/"/g, '') }; p = p.slice(0, rm.index); }
      let buf = ''; const toTerm = last && !redir;
      const io = { stdin: input, out: toTerm ? s => this.out(s) : s => { buf += s; }, err: s => this.out(s) };
      st = await this.run(p, io);
      if (redir) { try { if (redir.file.toLowerCase() !== 'nul') this.D.write(redir.file, stripAnsi(buf).replace(/\r?\n/g, '\r\n'), this.cwd, redir.app); } catch (e) { this.out('Zugriff verweigert\n'); st = 1; } }
      input = stripAnsi(buf);
    }
    return st;
  }
  args(s) { const out = []; const re = /"([^"]*)"|(\S+)/g; let m; while ((m = re.exec(s))) out.push(m[1] ?? m[2]); return out; }
  notFound(n) { this.out(`Der Befehl "${n}" ist entweder falsch geschrieben oder\nkonnte nicht gefunden werden.\n`); return 9009; }
  async run(line, io) {
    line = line.trim(); if (!line) return 0;
    const dm = /^([a-zA-Z]):\s*$/.exec(line);
    if (dm) { const d = dm[1].toUpperCase(); if (!this.D.map[d]) { io.err('Das System kann das angegebene Laufwerk nicht finden.\n'); return 1; } this.D.cwds[this.cwd[0].toUpperCase()] = this.cwd.slice(2) || '\\'; this.cwd = d + ':' + (this.D.cwds[d] || '\\'); if (this.cwd.length > 3 && this.cwd.endsWith('\\')) this.cwd = this.cwd.slice(0, -1); return 0; }
    let m = /^([^\s/]+)(.*)$/.exec(line); let name = m[1].toLowerCase(), rest = m[2] || '';
    if (/^(cd|echo|dir|md|rd)[.\\]/.test(name)) { rest = name.slice(name.match(/^(cd|echo|dir|md|rd)/)[0].length) + rest; name = name.match(/^(cd|echo|dir|md|rd)/)[0]; }
    const a = this.args(rest), f = a.filter(x => x.startsWith('/')).map(x => x.toLowerCase()), pa = a.filter(x => !x.startsWith('/'));
    const fn = WCMDS[name];
    if (fn) { try { const r = await fn.call(this, { a, f, pa, rest: rest.trim(), io }); return typeof r === 'number' ? r : 0; } catch (e) { if (e === ABORT) return 1; io.err(winErr(e) + '\n'); return 1; } }
    const key = exeKey(name);
    if (key) { this.ctx.launch(key, { path: pa[0] ? this.D.parse(pa[0], this.cwd).win : null, cwd: this.cwd }); return 0; }
    for (const cand of [name, name + '.bat', name + '.cmd']) {
      try { const n = this.D.stat(cand, this.cwd); if (n && n.t === 'f' && /\.(bat|cmd)$/i.test(cand)) return this.batch(n.d, pa); } catch (_) {}
    }
    if (/\.exe$/.test(name) && this.D.exists(name, this.cwd)) { io.err('Diese App kann auf diesem PC nicht ausgeführt werden.\n'); return 1; }
    return this.notFound(m[1]);
  }
  async batch(text, args) {
    const saveEcho = this.echo;
    for (let raw of text.split(/\r?\n/)) {
      let l = raw.trim(); if (!l || /^(rem|::)/i.test(l)) continue;
      l = l.replace(/%(\d)/g, (x, d) => args[+d - 1] ?? '');
      if (/^@?echo\s+off$/i.test(l)) { this.echo = false; continue; }
      if (this.echo && !l.startsWith('@')) this.out(this.cwd + '>' + l + '\n');
      if (/^exit\b/i.test(l)) break;
      await this.exec(l);
    }
    this.echo = saveEcho; return this.level;
  }
}
function winErr(e) { return { ENOENT: 'Das System kann die angegebene Datei nicht finden.', EISDIR: 'Zugriff verweigert', ENOTDIR: 'Der Verzeichnisname ist ungültig.', EACCES: 'Zugriff verweigert', EEXIST: 'Ein Unterverzeichnis oder eine Datei mit dem Namen existiert bereits.', ENOTEMPTY: 'Das Verzeichnis ist nicht leer.', ENODRIVE: 'Das System kann das angegebene Laufwerk nicht finden.', EBUSY: 'Der Prozess kann nicht auf die Datei zugreifen, da sie von einem anderen Prozess verwendet wird.' }[e.code] || e.message; }
const wildRe = p => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
const WCMDS = {
  help({ io }) { io.out('Weitere Informationen zu einem bestimmten Befehl erhalten Sie mit HELP Befehlsname\n' + [['CD', 'Wechselt das Verzeichnis.'], ['CLS', 'Löscht den Bildschirminhalt.'], ['COLOR', 'Legt Vorder- und Hintergrundfarbe fest.'], ['COPY', 'Kopiert Dateien.'], ['DATE', 'Zeigt das Datum an.'], ['DEL', 'Löscht Dateien.'], ['DIR', 'Listet Dateien und Unterverzeichnisse auf.'], ['ECHO', 'Zeigt Meldungen an.'], ['EXIT', 'Beendet CMD.EXE.'], ['FIND', 'Sucht eine Zeichenfolge in Dateien.'], ['HOSTNAME', 'Zeigt den Computernamen an.'], ['IPCONFIG', 'Zeigt die IP-Konfiguration an.'], ['MD', 'Erstellt ein Verzeichnis.'], ['MOVE', 'Verschiebt Dateien.'], ['PING', 'Prüft die Netzwerkverbindung.'], ['RD', 'Entfernt ein Verzeichnis.'], ['REN', 'Benennt Dateien um.'], ['SET', 'Setzt Umgebungsvariablen.'], ['SHUTDOWN', 'Fährt den Computer herunter.'], ['START', 'Startet ein Programm.'], ['SYSTEMINFO', 'Zeigt Systeminformationen an.'], ['TASKKILL', 'Beendet Prozesse.'], ['TASKLIST', 'Listet laufende Prozesse auf.'], ['TIME', 'Zeigt die Uhrzeit an.'], ['TITLE', 'Legt den Fenstertitel fest.'], ['TREE', 'Zeigt die Ordnerstruktur an.'], ['TYPE', 'Zeigt den Inhalt einer Textdatei an.'], ['VER', 'Zeigt die Windows-Version an.'], ['VOL', 'Zeigt die Datenträgerbezeichnung an.'], ['WHOAMI', 'Zeigt den angemeldeten Benutzer an.']].map(([k, v]) => k.padEnd(14) + v).join('\n') + '\n'); },
  cls() { this.term.clear(); },
  echo({ rest, io }) { const r = rest.replace(/^\s/, ''); if (!r) { io.out(`ECHO ist ${this.echo ? 'eingeschaltet (ON)' : 'ausgeschaltet (OFF)'}.\n`); return; } if (/^off$/i.test(r)) { this.echo = false; return; } if (/^on$/i.test(r)) { this.echo = true; return; } io.out(r.replace(/^\./, '') + '\n'); },
  'echo.'({ io }) { io.out('\n'); },
  cd({ pa, f, rest, io }) {
    const t = rest.replace(/\/d/i, '').trim().replace(/"/g, '');
    if (!t) { io.out(this.cwd + '\n'); return; }
    const r = this.D.parse(t, this.cwd);
    if (!this.D.isDir(r.win, this.cwd)) { io.err('Das System kann den angegebenen Pfad nicht finden.\n'); return 1; }
    if (r.drive !== this.cwd[0].toUpperCase() && !f.includes('/d')) { this.D.cwds[r.drive] = r.win.slice(2); return; }
    this.cwd = this.D.real(r.win);
  },
  chdir(x) { return WCMDS.cd.call(this, x); },
  dir({ pa, f, io }) {
    const target = pa[0] || '.'; let dirP = target, pat = null;
    if (/[*?]/.test(target)) { const i = target.lastIndexOf('\\'); dirP = i >= 0 ? target.slice(0, i) || '\\' : '.'; pat = wildRe(target.slice(i + 1)); }
    const r = this.D.parse(dirP, this.cwd); let items;
    try { if (!this.D.isDir(r.win)) { const n = this.D.stat(r.win); if (!n) throw new FSErr('ENOENT'); items = [{ name: r.parts[r.parts.length - 1], node: n }]; dirP = this.D.parse('..', r.win).win; } else items = this.D.list(r.win); }
    catch (e) { io.err('Datei nicht gefunden\n'); return 1; }
    if (pat) items = items.filter(x => pat.test(x.name));
    if (!f.includes('/a')) items = items.filter(x => !x.name.startsWith('.') && !/^(pagefile|swapfile)\.sys$/i.test(x.name));
    if (f.includes('/b')) { items.forEach(x => io.out(x.name + '\n')); return; }
    const dl = this.D.map[r.drive];
    io.out(` Datenträger in Laufwerk ${r.drive} ist ${dl.label || 'Lokaler Datenträger'}\n Volumeseriennummer: ${hashHex(r.drive + (dl.label || ''), 4).toUpperCase()}-${hashHex(dl.label || 'x', 4).toUpperCase()}\n\n Verzeichnis von ${this.D.real(this.D.isDir(r.win) ? r.win : dirP)}\n\n`);
    let nf = 0, nd = 0, bytes = 0;
    const isRoot = !r.parts.length || !this.D.isDir(r.win);
    const now = Date.now(), row = (t, dir, sz, nm) => { const d = fmtDate(t); io.out(`${d.slice(0, 10)}  ${d.slice(11)}    ${dir ? '<DIR>         ' : thou(sz).padStart(14)} ${nm}\n`); };
    if (!isRoot && !pat) { row(now, true, 0, '.'); row(now, true, 0, '..'); nd += 2; }
    items.forEach(x => { const n = x.node || {}; if (n.t === 'd') { nd++; row(n.m, true, 0, x.name); } else { nf++; const s = r.fs ? 0 : 0; const sz = this.D.map[r.drive].fs.size(n); bytes += sz; row(n.m, false, sz, x.name); } });
    io.out(`${String(nf).padStart(16)} Datei(en),${thou(bytes).padStart(15)} Bytes\n${String(nd).padStart(16)} Verzeichnis(se),${thou(this.D.free(r.drive)).padStart(16)} Bytes frei\n`);
    if (!items.length && pat) { io.err('Datei nicht gefunden\n'); return 1; }
  },
  type({ pa, io }) { if (!pa.length) { io.err('Die Syntax für den Dateinamen, Verzeichnisnamen oder die Datenträgerbezeichnung ist falsch.\n'); return 1; } for (const p of pa) { const n = this.D.stat(p, this.cwd); if (!n) throw new FSErr('ENOENT'); if (n.t === 'd') throw new FSErr('EACCES'); io.out(n.d.replace(/\r\n/g, '\n') + (n.d.endsWith('\n') ? '' : '\n')); } },
  md({ pa, io }) { if (!pa.length) { io.err('Die Syntax des Befehls ist falsch.\n'); return 1; } for (const p of pa) { if (this.D.exists(p, this.cwd)) { io.err(`Ein Unterverzeichnis oder eine Datei mit dem Namen "${p}" existiert bereits.\n`); return 1; } this.D.mkdir(p, this.cwd); } },
  mkdir(x) { return WCMDS.md.call(this, x); },
  async rd({ pa, f, io }) {
    for (const p of pa) {
      const n = this.D.stat(p, this.cwd); if (!n || n.t !== 'd') { io.err('Das System kann die angegebene Datei nicht finden.\n'); return 2; }
      if (Object.keys(n.c).length && !f.includes('/s')) { io.err('Das Verzeichnis ist nicht leer.\n'); return 145; }
      if (f.includes('/s') && !f.includes('/q')) { const r = await this.term.readLine(`${p}, Sind Sie sicher (J/N)? `); if (!/^j/i.test(r || '')) continue; }
      if (this.D.parse(p, this.cwd).win.toLowerCase() === this.cwd.toLowerCase()) { io.err('Der Prozess kann nicht auf die Datei zugreifen, da sie von einem anderen Prozess verwendet wird.\n'); return 32; }
      this.D.remove(p, this.cwd, true);
    }
  },
  rmdir(x) { return WCMDS.rd.call(this, x); },
  async del({ pa, f, io }) {
    if (!pa.length) { io.err('Die Syntax des Befehls ist falsch.\n'); return 1; }
    for (const p of pa) {
      let targets = [];
      if (/[*?]/.test(p)) { const i = p.lastIndexOf('\\'), dir = i >= 0 ? p.slice(0, i) || '\\' : '.', re = wildRe(p.slice(i + 1)); if (p.slice(i + 1) === '*' || p.slice(i + 1) === '*.*') { if (!f.includes('/q')) { const r = await this.term.readLine(`${this.D.parse(dir, this.cwd).win}\\*, Sind Sie sicher (J/N)? `); if (!/^j/i.test(r || '')) continue; } } targets = this.D.list(dir, this.cwd).filter(x => !x.dir && re.test(x.name)).map(x => this.D.parse(x.name, this.D.parse(dir, this.cwd).win).win); }
      else { const n = this.D.stat(p, this.cwd); if (!n) { io.err(`Das System kann die angegebene Datei nicht finden.\n${this.D.parse(p, this.cwd).win}\n`); continue; } if (n.t === 'd') { targets = this.D.list(p, this.cwd).filter(x => !x.dir).map(x => this.D.parse(x.name, this.D.parse(p, this.cwd).win).win); } else targets = [p]; }
      if (!targets.length && /[*?]/.test(p)) io.err(`Das System kann die angegebene Datei nicht finden.\n`);
      targets.forEach(t => this.D.remove(t, this.cwd, false));
    }
  },
  erase(x) { return WCMDS.del.call(this, x); },
  copy({ pa, io }) { if (pa.length < 1) { io.err('Die Syntax des Befehls ist falsch.\n'); return 1; } const dst = pa[1] || '.'; this.D.copy(pa[0], dst, this.cwd); io.out('        1 Datei(en) kopiert.\n'); },
  xcopy(x) { return WCMDS.copy.call(this, x); },
  move({ pa, io }) { if (pa.length < 2) { io.err('Die Syntax des Befehls ist falsch.\n'); return 1; } this.D.move(pa[0], pa[1], this.cwd); io.out('        1 Datei(en) verschoben.\n'); },
  ren({ pa, io }) { if (pa.length < 2 || /[\\:]/.test(pa[1])) { io.err('Die Syntax des Befehls ist falsch.\n'); return 1; } const src = this.D.parse(pa[0], this.cwd); if (!this.D.exists(src.win)) throw new FSErr('ENOENT'); const dst = this.D.parse(pa[1], this.D.parse('..', src.win).win).win; if (this.D.exists(dst)) { io.err('Es existiert bereits eine Datei mit gleichem Namen, oder die Datei kann nicht gefunden werden.\n'); return 1; } this.D.move(src.win, dst); },
  rename(x) { return WCMDS.ren.call(this, x); },
  ver({ io }) { io.out(this.ctx.mode === 'wine' ? '\nMicrosoft Windows 10.0.19045 (Wine 9.0)\n' : '\nMicrosoft Windows [Version 10.0.26100.2314]\n'); },
  vol({ pa, io }) { const d = (pa[0] || this.cwd)[0].toUpperCase(); const dl = this.D.map[d]; io.out(` Datenträger in Laufwerk ${d} ist ${dl ? dl.label : '?'}\n Volumeseriennummer: 8C2E-1A4F\n`); },
  whoami({ io }) { io.out(`${this.ctx.host.toLowerCase()}\\${USER}\n`); },
  hostname({ io }) { io.out(this.ctx.host + '\n'); },
  date({ io }) { io.out(fmtDate(Date.now()).split(' ')[0] + '\n'); },
  time({ io }) { io.out(new Date().toTimeString().slice(0, 5) + '\n'); },
  title({ rest }) { if (this.win) this.win.setTitle(rest || 'Eingabeaufforderung'); },
  color({ pa, io }) { const C16 = ['#0c0c0c', '#0037da', '#13a10e', '#3a96dd', '#c50f1f', '#881798', '#c19c00', '#cccccc', '#767676', '#3b78ff', '#16c60c', '#61d6d6', '#e74856', '#b4009e', '#f9f1a5', '#f2f2f2']; const c = (pa[0] || '07').toLowerCase(); if (!/^[0-9a-f]{2}$/.test(c) || c[0] === c[1]) { if (pa[0]) return 1; } const bg = C16[parseInt(c[0] || '0', 16)], fg = C16[parseInt(c[1] || '7', 16)]; this.term.el.style.background = bg; this.term.el.style.color = fg; },
  set({ rest, io }) { const r = rest.trim(); if (!r) { Object.entries(this.env).sort().forEach(([k, v]) => io.out(`${k}=${v}\n`)); return; } const i = r.indexOf('='); if (i < 0) { Object.entries(this.env).filter(([k]) => k.toUpperCase().startsWith(r.toUpperCase())).forEach(([k, v]) => io.out(`${k}=${v}\n`)); return; } this.env[r.slice(0, i)] = r.slice(i + 1); },
  systeminfo({ io }) {
    const c = this.ctx, d = new Date(c.boot || Date.now());
    io.out(`\nHostname:                                      ${c.host}\nBetriebssystemname:                            Microsoft Windows 11 Pro\nBetriebssystemversion:                         10.0.26100 N/A Build 26100\nBetriebssystemhersteller:                      Microsoft Corporation\nBetriebssystemkonfiguration:                   Eigenständige Arbeitsstation\nRegistrierter Benutzer:                        ${USER}\nOrtszeit der Systeminstallation:               02.11.2026, 09:14:02\nSystemstartzeit:                               ${fmtDate(d)}\nSystemhersteller:                              ${c.mode === 'vm' ? 'QEMU' : c.mode === 'wine' ? 'Wine' : 'Vela'}\nSystemmodell:                                  ${c.mode === 'vm' ? 'Standard PC (Q35 + ICH9, 2009)' : c.mode === 'wine' ? 'Wine' : 'Vela Laptop 14'}\nSystemtyp:                                     x64-based PC\nProzessor(en):                                 1 Prozessor(en) installiert.\n                                               [01]: ${c.cpu}\nWindows-Verzeichnis:                           C:\\Windows\nSystemverzeichnis:                             C:\\Windows\\system32\nSystemgebietsschema:                           de;Deutsch (Deutschland)\nZeitzone:                                      (UTC+01:00) Amsterdam, Berlin, Bern, Rom, Stockholm, Wien\nGesamter physischer Speicher:                  ${thou(c.ram || 4096)} MB\nVerfügbarer physischer Speicher:               ${thou((c.ram || 4096) * 0.58)} MB\nNetzwerkkarte(n):                              1 Netzwerkadapter installiert.\n                                               [01]: ${c.mode === 'vm' ? 'Red Hat VirtIO Ethernet Adapter' : 'Intel(R) Wi-Fi 6E AX210 160MHz'}\n`);
  },
  ipconfig({ f, io }) { const ip = this.ctx.mode === 'vm' ? '10.0.2.15' : '192.168.178.42', gw = this.ctx.mode === 'vm' ? '10.0.2.2' : '192.168.178.1'; io.out(`\nWindows-IP-Konfiguration\n\n${f.includes('/all') ? `   Hostname  . . . . . . . . . . . . : ${this.ctx.host}\n   Primäres DNS-Suffix . . . . . . . : \n   Knotentyp . . . . . . . . . . . . : Hybrid\n\n` : ''}Ethernet-Adapter Ethernet:\n\n   Verbindungsspezifisches DNS-Suffix: ${this.ctx.mode === 'vm' ? '' : 'fritz.box'}\n${f.includes('/all') ? `   Beschreibung. . . . . . . . . . . : ${this.ctx.mode === 'vm' ? 'Red Hat VirtIO Ethernet Adapter' : 'Intel(R) Wi-Fi 6E AX210 160MHz'}\n   Physische Adresse . . . . . . . . : 52-54-00-12-34-56\n   DHCP aktiviert. . . . . . . . . . : Ja\n` : ''}   Verbindungslokale IPv6-Adresse  . : fe80::4c1d:9e2a:71b3:8f04%4\n   IPv4-Adresse  . . . . . . . . . . : ${ip}\n   Subnetzmaske  . . . . . . . . . . : 255.255.255.0\n   Standardgateway . . . . . . . . . : ${gw}\n`); },
  async ping({ pa, io }) {
    const host = pa[0]; if (!host) { io.err('Syntax: ping [-t] [-n Anzahl] Zielname\n'); return 1; }
    const ip = /^\d+\.\d+\.\d+\.\d+$/.test(host) ? host : host === 'localhost' ? '127.0.0.1' : [...hashHex(host, 8).match(/../g)].map((x, i) => i ? parseInt(x, 16) : 80 + parseInt(x, 16) % 120).join('.');
    io.out(`\nPing wird ausgeführt für ${host} [${ip}] mit 32 Bytes Daten:\n`); const ts = [];
    for (let i = 0; i < 4; i++) { await sleep(700); const t = Math.max(1, Math.round((host === 'localhost' ? 0.5 : 14) * (0.8 + Math.random() * 0.5))); ts.push(t); io.out(`Antwort von ${ip}: Bytes=32 Zeit=${t}ms TTL=${host === 'localhost' ? 128 : 116}\n`); }
    io.out(`\nPing-Statistik für ${ip}:\n    Pakete: Gesendet = 4, Empfangen = 4, Verloren = 0\n    (0% Verlust),\nCa. Zeitangaben in Millisek.:\n    Minimum = ${Math.min(...ts)}ms, Maximum = ${Math.max(...ts)}ms, Mittelwert = ${Math.round(ts.reduce((a, b) => a + b) / 4)}ms\n`);
  },
  tasklist({ io }) {
    io.out('\nAbbildname                     PID Sitzungsname       Sitz.-Nr. Speichernutzung\n========================= ======== ================ =========== ===============\n');
    this.ctx.procs.list.forEach(p => io.out(`${p.name.slice(0, 25).padEnd(25)} ${String(p.pid).padStart(8)} ${(p.user === 'root' || p.pid < 900 ? 'Services' : 'Console').padEnd(16)} ${String(p.pid < 900 ? 0 : 1).padStart(11)} ${(thou(p.mem * 1024) + ' K').padStart(15)}\n`));
  },
  taskkill({ a, io }) {
    let im = null, pid = null; for (let i = 0; i < a.length; i++) { const x = a[i].toLowerCase(); if (x === '/im') im = a[++i]; else if (x === '/pid') pid = +a[++i]; }
    if (!im && !pid) { io.err('FEHLER: Ungültige Syntax. /IM oder /PID muss angegeben werden.\n'); return 1; }
    const ps = this.ctx.procs.list.filter(p => pid ? p.pid === pid : wildRe(im).test(p.name));
    if (!ps.length) { io.err(`FEHLER: Der Prozess "${im || pid}" wurde nicht gefunden.\n`); return 128; }
    for (const p of ps) { this.ctx.procs.kill(p.pid, 'root'); io.out(`ERFOLGREICH: Der Prozess "${p.name}" mit PID ${p.pid} wurde beendet.\n`); }
  },
  tree({ pa, io }) {
    const root = this.D.parse(pa[0] || '.', this.cwd).win; io.out(`Auflistung der Ordnerpfade\nVolumeseriennummer : 8C2E-1A4F\n${this.D.real(root).toUpperCase()}\n`);
    const walk = (p, pre, depth) => { if (depth > 4) return; const ds = this.D.list(p).filter(x => x.dir); ds.forEach((x, i) => { const last = i === ds.length - 1; io.out(pre + (last ? '└───' : '├───') + x.name + '\n'); walk(this.D.parse(x.name, p).win, pre + (last ? '    ' : '│   '), depth + 1); }); };
    walk(root, '', 0);
  },
  start({ pa }) { const t = pa[0]; if (!t) { this.ctx.launch('cmd', { cwd: this.cwd }); return; } const k = exeKey(t); if (k) { this.ctx.launch(k, { path: pa[1] ? this.D.parse(pa[1], this.cwd).win : null, cwd: this.cwd }); return; } if (this.D.isDir(t, this.cwd)) { this.ctx.launch('explorer', { path: this.D.parse(t, this.cwd).win }); return; } if (this.D.exists(t, this.cwd)) { winOpen(this.ctx, this.D.parse(t, this.cwd).win); return; } return this.notFound(t); },
  explorer({ pa }) { this.ctx.launch('explorer', { path: pa[0] ? this.D.parse(pa[0], this.cwd).win : this.cwd }); },
  find({ a, io }) { const q = (a.find(x => !x.startsWith('/')) || '').replace(/"/g, ''); const ci = a.some(x => x.toLowerCase() === '/i'); const v = a.some(x => x.toLowerCase() === '/v'); const files = a.filter(x => !x.startsWith('/')).slice(1); const src = files.length ? files.map(fl => ({ n: fl, t: this.D.read(fl, this.cwd) })) : [{ n: null, t: this.ctx.stdin ?? io.stdin ?? '' }]; src.forEach(s => { if (s.n) io.out(`\n---------- ${this.D.parse(s.n, this.cwd).win.toUpperCase()}\n`); s.t.split(/\r?\n/).filter(l => l !== '' && ((ci ? l.toLowerCase().includes(q.toLowerCase()) : l.includes(q)) !== v)).forEach(l => io.out(l + '\n')); }); },
  findstr(x) { return WCMDS.find.call(this, x); },
  more({ io }) { io.out(io.stdin || ''); },
  sort({ io }) { io.out((io.stdin || '').split(/\r?\n/).filter(Boolean).sort((a, b) => a.localeCompare(b, 'de')).join('\n') + '\n'); },
  exit() { this.alive = false; },
  cmd({ io }) { this.banner(); },
  pause({ io }) { return this.term.readLine('Drücken Sie eine beliebige Taste . . . ').then(() => 0); },
  wsl({ io }) { if (this.ctx.mode === 'wine') { io.out('Sie sind schon auf Linux :) – Laufwerk Z: ist das Linux-Dateisystem.\n'); return; } io.out('Das Windows-Subsystem für Linux ist nicht installiert. Sie können es mit "wsl.exe --install" installieren.\n'); return 1; },
  shutdown({ f, io }) { if (this.ctx.mode === 'wine') { io.err('Zugriff verweigert.(5)\n'); return 5; } if (f.includes('/s') || f.includes('/p')) { this.ctx.os && this.ctx.os.shutdown(false); return; } if (f.includes('/r')) { this.ctx.os && this.ctx.os.shutdown(true); return; } if (f.includes('/l')) { this.ctx.os && this.ctx.os.signOut(); return; } io.out('Syntax: shutdown [/s | /r | /l] [/t xxx]\n'); }
};
['ls', 'clear', 'pwd', 'cat', 'sudo', 'apt'].forEach(k => { WCMDS[k] = function ({ io }) { const tip = { ls: 'dir', clear: 'cls', pwd: 'cd', cat: 'type' }[k]; this.notFound(k); if (tip) io.out(`Tipp: Unter Windows heißt der Befehl »${tip}«.\n`); return 9009; }; });

/* ===== Gemeinsamer Öffner ===== */
function winOpen(ctx, p) {
  const D = ctx.drives, n = D.stat(p); if (!n) return;
  if (n.t === 'd') return ctx.launch('explorer', { path: p });
  const l = p.toLowerCase(), k = exeKey(p);
  if (/\.exe$/.test(l)) { if (k) return ctx.launch(k, {}); return uiDialog(ctx.layer, { style: 'win', title: VFS.base(p.replace(/\\/g, '/')), text: 'Diese App kann auf dem PC nicht ausgeführt werden.\nWenden Sie sich an den Softwareherausgeber, um eine für Ihren PC geeignete Version zu finden.' }); }
  if (/\.(bat|cmd)$/.test(l)) return ctx.launch('cmd', { bat: p });
  if (/\.(png|jpe?g|bmp|gif)$/.test(l)) return ctx.launch('paint', { path: p });
  if (/\.(iso|dll|sys|qcow2)$/.test(l)) return uiDialog(ctx.layer, { style: 'win', title: 'Wie möchten Sie diese Datei öffnen?', text: `Für ».${l.split('.').pop()}«-Dateien ist keine App installiert.` });
  return ctx.launch('notepad', { path: p });
}
function winLaunch(ctx, key, args = {}) {
  const app = WINAPPS[key]; if (!app) return null;
  if (app.single) { const ex = ctx.wm.wins.find(w => w.app === key); if (ex) { ctx.wm.focus(ex); return ex; } }
  const proc = ctx.procs.add({ name: app.exe, cmd: ctx.mode === 'wine' ? `C:\\windows\\system32\\${app.exe}` : `C:\\Windows\\System32\\${app.exe}`, user: USER, cpu: app.cpu || 0.4, mem: app.mem || 22 });
  const win = ctx.wm.open({ title: app.title, icon: WICON[app.icon || key], app: key, chrome: 'win', w: app.w, h: app.h, resizable: app.resizable, minW: app.minW, minH: app.minH, onClose: () => { ctx.procs.remove(proc.pid); win.cleanup && win.cleanup(); } });
  proc.onkill = () => { win.close(true); };
  win.proc = proc;
  try { app.mount(win.body, ctx, args, win); } catch (e) { console.error(e); win.body.textContent = 'Fehler: ' + e.message; }
  if (ctx.mode === 'wine' && !ctx.procs.list.some(p => p.name === 'wineserver')) {
    ctx.procs.add({ name: 'wineserver', cmd: '/usr/lib/wine/wineserver64', user: USER, cpu: 0.3, mem: 9 });
    ctx.procs.add({ name: 'services.exe', cmd: 'C:\\windows\\system32\\services.exe', user: USER, cpu: 0, mem: 7 });
    ctx.procs.add({ name: 'explorer.exe', cmd: 'C:\\windows\\system32\\explorer.exe /desktop', user: USER, cpu: 0.1, mem: 14 });
  }
  return win;
}

/* ===== Windows-Programme ===== */
const WINAPPS = {
  notepad: {
    title: 'Editor', exe: 'notepad.exe', w: 680, h: 480, mem: 18,
    mount(B, ctx, args, win) {
      B.classList.add('np');
      B.innerHTML = `<div class="np-menu"><button data-m="f">Datei</button><button data-m="e">Bearbeiten</button><button data-m="v">Ansicht</button></div><textarea spellcheck="false" aria-label="Text"></textarea><div class="np-st"><span class="np-pos">Zeile 1, Spalte 1</span><span>100 %</span><span>Windows (CRLF)</span><span>UTF-8</span></div>`;
      const ta = $('textarea', B), D = ctx.drives; let path = null, dirty = false, wrap = true, zoom = 1;
      const title = () => win.setTitle(`${dirty ? '*' : ''}${path ? path.split('\\').pop() : 'Unbenannt'} – Editor`);
      const load = p => { try { ta.value = D.read(p).replace(/\r\n/g, '\n'); path = D.real(p); dirty = false; title(); } catch (e) { uiDialog(ctx.layer, { style: 'win', title: 'Editor', text: `${p}\n${winErr(e)}` }); } };
      const save = async as => {
        let p = path; if (!p || as) { p = await fileDialog(ctx.layer, { style: 'win', mode: 'save', title: 'Speichern unter', adapter: winAdapter(D, ctx.paths.docs), start: path ? D.parse('..', path).win : ctx.paths.docs, name: path ? path.split('\\').pop() : '*.txt' }); if (!p) return false; if (!/\.[a-z0-9]+$/i.test(p)) p += '.txt'; }
        try { D.write(p, ta.value.replace(/\r?\n/g, '\r\n')); path = D.real(p); dirty = false; title(); return true; } catch (e) { uiDialog(ctx.layer, { style: 'win', title: 'Editor', text: `${p}\nZugriff verweigert.` }); return false; }
      };
      const open = async () => { const p = await fileDialog(ctx.layer, { style: 'win', mode: 'open', title: 'Öffnen', adapter: winAdapter(D, ctx.paths.docs), start: path ? D.parse('..', path).win : ctx.paths.docs }); if (p) load(p); };
      const pos = () => { const v = ta.value.slice(0, ta.selectionStart).split('\n'); $('.np-pos', B).textContent = `Zeile ${v.length}, Spalte ${v[v.length - 1].length + 1}`; };
      ta.addEventListener('input', () => { if (!dirty) { dirty = true; title(); } pos(); });
      ta.addEventListener('keyup', pos); ta.addEventListener('click', pos);
      ta.addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); save(e.shiftKey); } if (e.ctrlKey && e.key.toLowerCase() === 'o') { e.preventDefault(); open(); } if (e.key === 'F5') { e.preventDefault(); ta.setRangeText(new Date().toLocaleTimeString('de-DE').slice(0, 5) + ' ' + fmtDate(Date.now()).split(' ')[0], ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } });
      $('.np-menu', B).addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return; const r = b.getBoundingClientRect();
        const items = b.dataset.m === 'f' ? [{ label: 'Neu', key: 'Strg+N', action: () => ctx.launch('notepad', {}) }, { label: 'Öffnen …', key: 'Strg+O', action: open }, { label: 'Speichern', key: 'Strg+S', action: () => save(false) }, { label: 'Speichern unter …', key: 'Strg+Umschalt+S', action: () => save(true) }, '-', { label: 'Beenden', action: () => win.close() }]
          : b.dataset.m === 'e' ? [{ label: 'Alles auswählen', key: 'Strg+A', action: () => { ta.focus(); ta.select(); } }, { label: 'Uhrzeit/Datum', key: 'F5', action: () => { ta.focus(); ta.setRangeText(new Date().toLocaleTimeString('de-DE').slice(0, 5) + ' ' + fmtDate(Date.now()).split(' ')[0], ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } }]
            : [{ label: `${wrap ? '✓ ' : ''}Zeilenumbruch`, action: () => { wrap = !wrap; ta.style.whiteSpace = wrap ? 'pre-wrap' : 'pre'; } }, { label: 'Vergrößern', key: 'Strg+Plus', action: () => { zoom = Math.min(3, zoom + 0.1); ta.style.fontSize = 15 * zoom + 'px'; } }, { label: 'Verkleinern', key: 'Strg+Minus', action: () => { zoom = Math.max(0.6, zoom - 0.1); ta.style.fontSize = 15 * zoom + 'px'; } }];
        ctxMenu(ctx.menuLayer, r.left, r.bottom, items, 'win');
      });
      win.o.beforeClose = async () => { if (!dirty) return true; const r = await uiDialog(ctx.layer, { style: 'win', title: 'Editor', text: `Möchten Sie die Änderungen an „${path ? path.split('\\').pop() : 'Unbenannt'}“ speichern?`, buttons: [{ label: 'Speichern', value: 's', primary: true }, { label: 'Nicht speichern', value: 'n' }, { label: 'Abbrechen', value: 'c', cancel: true }] }); if (r.value === 's') return save(false); return r.value === 'n'; };
      win.o.onfocus = () => ta.focus();
      if (args.path) load(args.path); else title();
      setTimeout(() => ta.focus(), 40);
    }
  },
  cmd: {
    title: 'Eingabeaufforderung', exe: 'cmd.exe', icon: 'cmd', w: 720, h: 440, mem: 6,
    mount(B, ctx, args, win) {
      B.classList.add('wb-term');
      const term = new Term(B, { style: 'win' });
      const sh = new CmdShell({ term, ctx, cwd: args.cwd });
      sh.win = win; sh.onexit = () => win.close(true);
      const conhost = ctx.procs.add({ name: 'conhost.exe', cmd: 'C:\\Windows\\System32\\conhost.exe 0x4', user: USER, cpu: 0, mem: 8 });
      win.cleanup = () => { sh.alive = false; ctx.procs.remove(conhost.pid); };
      win.o.onfocus = () => term.focus();
      const upd = () => win.setTitle(win.title.startsWith('Eingabe') ? (ctx.mode === 'wine' ? 'Wine-Konsole' : 'Eingabeaufforderung') : win.title);
      upd();
      (async () => { if (args.bat) { sh.banner(); sh.cwd = sh.D.parse('..', args.bat).win; await sh.batch(sh.D.read(args.bat), []); term.write('\n'); await sh.start(false); } else sh.start(); })();
      setTimeout(() => term.focus(), 50);
    }
  },
  explorer: {
    title: 'Explorer', exe: 'explorer.exe', w: 860, h: 540, mem: 48,
    mount(B, ctx, args, win) {
      const D = ctx.drives, P = ctx.paths;
      const st = { loc: args.path || P.home, back: [], fwd: [], sel: null, q: '' };
      B.classList.add('xp');
      B.innerHTML = `<div class="xp-nav"><button class="xb x-back" aria-label="Zurück">←</button><button class="xb x-fwd" aria-label="Vor">→</button><button class="xb x-up" aria-label="Nach oben">↑</button><button class="xb x-ref" aria-label="Aktualisieren">⟳</button><input class="xp-addr" spellcheck="false" aria-label="Adresse"><input class="xp-q" placeholder="Suchen" aria-label="Suchen"></div>
        <div class="xp-cmd"><button class="xc x-new">＋ Neu</button><span class="sep"></span><button class="xc x-cut">Ausschneiden</button><button class="xc x-copy">Kopieren</button><button class="xc x-paste">Einfügen</button><button class="xc x-ren">Umbenennen</button><button class="xc x-del">Löschen</button></div>
        <div class="xp-main"><nav class="xp-side"></nav><div class="xp-list" tabindex="0"></div></div><div class="xp-st"></div>`;
      const list = $('.xp-list', B), side = $('.xp-side', B), addr = $('.xp-addr', B); let clip = null;
      const nice = loc => loc === 'PC' ? 'Dieser PC' : loc === 'BIN' ? 'Papierkorb' : loc;
      const go = (loc, push = true) => { if (loc !== 'PC' && loc !== 'BIN') { if (!D.isDir(loc)) { uiDialog(ctx.layer, { style: 'win', title: 'Explorer', text: `„${loc}“ wurde nicht gefunden. Überprüfen Sie die Schreibweise.` }); return; } loc = D.real(loc); } if (push && loc !== st.loc) { st.back.push(st.loc); st.fwd = []; } st.loc = loc; st.sel = null; render(); };
      const render = () => {
        if (!B.isConnected) return;
        win.setTitle((st.loc === 'PC' ? 'Dieser PC' : st.loc === 'BIN' ? 'Papierkorb' : (st.loc.split('\\').filter(Boolean).pop() || st.loc)) + ' – Explorer');
        addr.value = nice(st.loc);
        const quick = [['Start', P.home], ['Desktop', P.desktop], ['Downloads', P.downloads], ['Dokumente', P.docs], ['Bilder', P.pics]].filter(x => D.isDir(x[1]));
        side.innerHTML = quick.map(([l, p]) => `<button data-l="${esc(p)}" class="${st.loc === p ? 'on' : ''}">${W_FOLDER}<span>${l}</span></button>`).join('') + `<hr><button data-l="PC" class="${st.loc === 'PC' ? 'on' : ''}">${WICON.pc}<span>Dieser PC</span></button>` + Object.entries(D.map).map(([k, d]) => `<button data-l="${k}:\\" class="sub ${st.loc === k + ':\\' ? 'on' : ''}">${WICON.drive}<span>${esc(d.label)} (${k}:)</span></button>`).join('');
        if (st.loc === 'PC') {
          list.innerHTML = `<h4 class="xp-h">Geräte und Laufwerke</h4><div class="xp-drives">${Object.entries(D.map).map(([k, d]) => { const tot = d.size || 64e9, free = D.free(k), used = tot - free; return `<button class="xp-drv" data-l="${k}:\\">${WICON.drive}<span><b>${esc(d.label)} (${k}:)</b><i class="meter ${used / tot > .9 ? 'red' : ''}"><span style="width:${(used / tot * 100).toFixed(1)}%"></span></i><small>${(free / 1e9).toFixed(1).replace('.', ',')} GB frei von ${(tot / 1e9).toFixed(0)} GB</small></span></button>`; }).join('')}</div>`;
          $('.xp-st', B).textContent = `${Object.keys(D.map).length} Elemente`; return;
        }
        if (st.loc === 'BIN') { list.innerHTML = '<p class="fm-empty">Der Papierkorb ist leer.</p>'; $('.xp-st', B).textContent = '0 Elemente'; return; }
        let items = []; try { items = D.list(st.loc); } catch (e) { list.innerHTML = `<p class="fm-empty">${esc(winErr(e))}</p>`; return; }
        items = items.filter(x => !x.name.startsWith('.') && (!st.q || x.name.toLowerCase().includes(st.q.toLowerCase()))).sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, 'de', { numeric: true }));
        const fsz = D.res(st.loc).fs;
        list.innerHTML = `<div class="xp-row xp-hd"><span>Name</span><span>Änderungsdatum</span><span>Typ</span><span>Größe</span></div>` + (items.length ? items.map(x => `<button class="xp-row ${st.sel === x.name ? 'sel' : ''}" data-n="${esc(x.name)}"><span class="xp-nm">${wFileIcon(x.name, x.node)}<b>${esc(x.name)}</b></span><span>${x.node ? fmtDate(x.node.m) : ''}</span><span>${winType(x.name, x.node)}</span><span class="num">${x.dir ? '' : thou(Math.max(1, Math.ceil(fsz.size(x.node) / 1024))) + ' KB'}</span></button>`).join('') : '<p class="fm-empty">Dieser Ordner ist leer.</p>');
        $('.xp-st', B).textContent = `${items.length} Element${items.length === 1 ? '' : 'e'}${st.sel ? ' · 1 Element ausgewählt' : ''}`;
        $('.x-back', B).disabled = !st.back.length; $('.x-fwd', B).disabled = !st.fwd.length;
      };
      const full = n => D.parse(n, st.loc).win;
      const open = n => { const p = full(n); if (D.isDir(p)) go(p); else winOpen(ctx, p); };
      const ask = async (title, val) => { const r = await uiDialog(ctx.layer, { style: 'win', title, input: { value: val }, buttons: [{ label: 'OK', value: true, primary: true }, { label: 'Abbrechen', value: false, cancel: true }] }); return r.value ? (r.input || '').trim() : null; };
      const act = async (k) => {
        if (st.loc === 'PC' || st.loc === 'BIN') return;
        try {
          if (k === 'newd') { let nm = 'Neuer Ordner', i = 2; while (D.exists(full(nm))) nm = `Neuer Ordner (${i++})`; D.mkdir(full(nm)); st.sel = nm; render(); const v = await ask('Ordner umbenennen', nm); if (v && v !== nm) { D.move(full(nm), full(v)); st.sel = v; render(); } }
          if (k === 'newf') { let nm = 'Neues Textdokument.txt', i = 2; while (D.exists(full(nm))) nm = `Neues Textdokument (${i++}).txt`; D.write(full(nm), ''); st.sel = nm; render(); }
          if (!st.sel && ['ren', 'del', 'cut', 'copy'].includes(k)) return;
          if (k === 'ren') { const v = await ask('Umbenennen', st.sel); if (v && v !== st.sel) { if (/[\\/:*?"<>|]/.test(v)) { uiDialog(ctx.layer, { style: 'win', title: 'Umbenennen', text: 'Ein Dateiname darf keines der folgenden Zeichen enthalten:\n\\ / : * ? " < > |' }); return; } D.move(full(st.sel), full(v)); st.sel = v; render(); } }
          if (k === 'del') { const r = await uiDialog(ctx.layer, { style: 'win', title: 'Datei löschen', text: `Möchten Sie „${st.sel}“ wirklich endgültig löschen?`, buttons: [{ label: 'Ja', value: true, primary: true }, { label: 'Nein', value: false, cancel: true }] }); if (r.value) { D.remove(full(st.sel), null, true); st.sel = null; render(); } }
          if (k === 'cut' || k === 'copy') clip = { op: k, p: full(st.sel) };
          if (k === 'paste' && clip) { const nm = clip.p.split('\\').pop(); let dst = full(nm); if (D.exists(dst) && clip.op === 'copy') { const m = /^(.*?)(\.[^.]*)?$/.exec(nm); dst = full(`${m[1]} - Kopie${m[2] || ''}`); } clip.op === 'cut' ? D.move(clip.p, dst) : D.copy(clip.p, dst); if (clip.op === 'cut') clip = null; render(); }
        } catch (e) { uiDialog(ctx.layer, { style: 'win', title: 'Explorer', text: winErr(e) }); }
      };
      list.addEventListener('click', e => { const b = e.target.closest('[data-n],[data-l]'); if (!b) { st.sel = null; render(); return; } if (b.dataset.l) return; st.sel = b.dataset.n; render(); list.focus(); if (matchMedia('(pointer:coarse)').matches) open(b.dataset.n); });
      list.addEventListener('dblclick', e => { const b = e.target.closest('[data-n],[data-l]'); if (!b) return; if (b.dataset.l) go(b.dataset.l); else open(b.dataset.n); });
      list.addEventListener('keydown', e => { if (e.key === 'Enter' && st.sel) open(st.sel); if (e.key === 'Delete') act('del'); if (e.key === 'F2') act('ren'); if (e.key === 'Backspace') { e.preventDefault(); $('.x-back', B).click(); } });
      onContext(list, e => {
        const b = e.target.closest && e.target.closest('[data-n]');
        if (b) { st.sel = b.dataset.n; render(); ctxMenu(ctx.menuLayer, e.clientX, e.clientY, [{ label: 'Öffnen', action: () => open(st.sel) }, ...(/\.(txt|bat|ini|log|md)$/i.test(st.sel) ? [{ label: 'Mit Editor bearbeiten', action: () => ctx.launch('notepad', { path: full(st.sel) }) }] : []), '-', { label: 'Ausschneiden', action: () => act('cut') }, { label: 'Kopieren', action: () => act('copy') }, { label: 'Umbenennen', key: 'F2', action: () => act('ren') }, { label: 'Löschen', key: 'Entf', action: () => act('del') }], 'win'); }
        else if (st.loc !== 'PC') ctxMenu(ctx.menuLayer, e.clientX, e.clientY, [{ label: 'Neuer Ordner', action: () => act('newd') }, { label: 'Neues Textdokument', action: () => act('newf') }, { label: 'Einfügen', disabled: !clip, action: () => act('paste') }, '-', { label: 'Aktualisieren', action: render }, { label: 'Im Terminal öffnen', action: () => ctx.launch('cmd', { cwd: st.loc }) }], 'win');
      });
      side.addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (b) go(b.dataset.l); });
      addr.addEventListener('keydown', e => { if (e.key === 'Enter') { const v = addr.value.trim(); go(/^dieser pc$/i.test(v) ? 'PC' : v); } });
      $('.xp-q', B).addEventListener('input', e => { st.q = e.target.value; render(); });
      $('.x-back', B).onclick = () => { if (st.back.length) { st.fwd.push(st.loc); go(st.back.pop(), false); } };
      $('.x-fwd', B).onclick = () => { if (st.fwd.length) { st.back.push(st.loc); go(st.fwd.pop(), false); } };
      $('.x-up', B).onclick = () => { if (st.loc === 'PC' || st.loc === 'BIN') return; const r = D.parse(st.loc); if (!r.parts.length) go('PC'); else go(D.parse('..', st.loc).win); };
      $('.x-ref', B).onclick = render;
      $('.x-new', B).onclick = e => { const r = e.target.getBoundingClientRect(); ctxMenu(ctx.menuLayer, r.left, r.bottom, [{ label: 'Ordner', action: () => act('newd') }, { label: 'Textdokument', action: () => act('newf') }], 'win'); };
      [['x-cut', 'cut'], ['x-copy', 'copy'], ['x-paste', 'paste'], ['x-ren', 'ren'], ['x-del', 'del']].forEach(([c, k]) => $('.' + c, B).onclick = () => act(k));
      const unwatch = watchFS(render); win.cleanup = unwatch;
      go(st.loc, false);
    }
  },
  calc: { title: 'Rechner', exe: 'calc.exe', w: 320, h: 480, mem: 24, mount(B, ctx, a, win) { const c = mountCalc(B, 'win'); win.o.onfocus = c.focus; } },
  mines: { title: 'Minen', exe: 'winmine.exe', w: 380, h: 470, mem: 12, mount(B, ctx, a, win) { const stop = mountMines(B, 'win'); win.cleanup = stop; } },
  paint: {
    title: 'Paint', exe: 'mspaint.exe', w: 900, h: 600, mem: 64,
    mount(B, ctx, args, win) {
      B.classList.add('pt'); const D = ctx.drives;
      const COLS = ['#000000', '#7f7f7f', '#880015', '#ed1c24', '#ff7f27', '#fff200', '#22b14c', '#00a2e8', '#3f48cc', '#a349a4', '#ffffff', '#c3c3c3', '#b97a57', '#ffaec9', '#ffc90e', '#efe4b0', '#b5e61d', '#99d9ea', '#7092be', '#c8bfe7'];
      B.innerHTML = `<div class="pt-bar"><button class="pt-file">Datei</button><span class="sep"></span>${[['brush', 'Pinsel'], ['eraser', 'Radierer'], ['line', 'Linie'], ['rect', 'Rechteck'], ['ellipse', 'Ellipse'], ['fill', 'Füllen']].map(([k, l], i) => `<button class="pt-tool ${i ? '' : 'on'}" data-t="${k}">${l}</button>`).join('')}<span class="sep"></span><label class="pt-size">Größe <input type="range" min="1" max="40" value="4"></label><span class="sep"></span><div class="pt-cols">${COLS.map((c, i) => `<button style="background:${c}" data-c="${c}" class="${i ? '' : 'on'}" aria-label="Farbe ${c}"></button>`).join('')}</div><input type="color" class="pt-pick" value="#000000" aria-label="Eigene Farbe"></div><div class="pt-wrap"><div class="pt-stage"><canvas class="pt-c" width="960" height="600"></canvas><canvas class="pt-o" width="960" height="600"></canvas></div></div><div class="pt-st"><span class="pt-xy"></span><span>960 × 600 px</span></div>`;
      const cv = $('.pt-c', B), ov = $('.pt-o', B), c = cv.getContext('2d'), o = ov.getContext('2d');
      let tool = 'brush', color = '#000000', size = 4, path = null, dirty = false, down = null, last = null; const undo = [];
      c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
      const title = () => win.setTitle(`${dirty ? '*' : ''}${path ? path.split('\\').pop() : 'Unbenannt'} – Paint`);
      const pt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
      const shape = (g, a, b) => { g.strokeStyle = color; g.lineWidth = size; g.lineCap = 'round'; g.beginPath(); if (tool === 'line') { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); } else if (tool === 'rect') g.rect(a.x, a.y, b.x - a.x, b.y - a.y); else if (tool === 'ellipse') g.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2); g.stroke(); };
      const flood = (x, y) => {
        x |= 0; y |= 0; const W = cv.width, H = cv.height, img = c.getImageData(0, 0, W, H), d = img.data, i0 = (y * W + x) * 4, tgt = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
        const rgb = [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
        if (tgt[0] === rgb[0] && tgt[1] === rgb[1] && tgt[2] === rgb[2]) return;
        const same = i => Math.abs(d[i] - tgt[0]) < 24 && Math.abs(d[i + 1] - tgt[1]) < 24 && Math.abs(d[i + 2] - tgt[2]) < 24;
        const stack = [[x, y]];
        while (stack.length) { let [px, py] = stack.pop(); let i = (py * W + px) * 4; while (px >= 0 && same(i)) { px--; i -= 4; } px++; i += 4; let up = false, dn = false; while (px < W && same(i)) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255; if (py > 0) { const u = same(i - W * 4); if (u && !up) { stack.push([px, py - 1]); up = true; } else if (!u) up = false; } if (py < H - 1) { const v = same(i + W * 4); if (v && !dn) { stack.push([px, py + 1]); dn = true; } else if (!v) dn = false; } px++; i += 4; } }
        c.putImageData(img, 0, 0);
      };
      ov.addEventListener('pointerdown', e => {
        ov.setPointerCapture(e.pointerId); const p = pt(e); down = p; last = p;
        undo.push(c.getImageData(0, 0, cv.width, cv.height)); if (undo.length > 20) undo.shift();
        if (tool === 'fill') { flood(p.x, p.y); down = null; dirty = true; title(); }
        else if (tool === 'brush' || tool === 'eraser') { c.fillStyle = tool === 'eraser' ? '#fff' : color; c.beginPath(); c.arc(p.x, p.y, size / 2, 0, Math.PI * 2); c.fill(); }
      });
      ov.addEventListener('pointermove', e => {
        const p = pt(e); $('.pt-xy', B).textContent = `${p.x | 0}, ${p.y | 0} px`;
        if (!down) return;
        if (tool === 'brush' || tool === 'eraser') { c.strokeStyle = tool === 'eraser' ? '#fff' : color; c.lineWidth = tool === 'eraser' ? size * 2.5 : size; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(last.x, last.y); c.lineTo(p.x, p.y); c.stroke(); last = p; }
        else { o.clearRect(0, 0, ov.width, ov.height); shape(o, down, p); }
      });
      ov.addEventListener('pointerup', e => { if (!down) return; if (['line', 'rect', 'ellipse'].includes(tool)) { o.clearRect(0, 0, ov.width, ov.height); shape(c, down, pt(e)); } down = null; dirty = true; title(); });
      $$('.pt-tool', B).forEach(b => b.onclick = () => { tool = b.dataset.t; $$('.pt-tool', B).forEach(x => x.classList.toggle('on', x === b)); });
      $('.pt-cols', B).onclick = e => { const b = e.target.closest('button'); if (!b) return; color = b.dataset.c; $('.pt-pick', B).value = color; $$('.pt-cols button', B).forEach(x => x.classList.toggle('on', x === b)); };
      $('.pt-pick', B).oninput = e => { color = e.target.value; $$('.pt-cols button', B).forEach(x => x.classList.remove('on')); };
      $('.pt-size input', B).oninput = e => size = +e.target.value;
      const load = p => { try { const d = D.read(p); if (!d.startsWith('data:image')) throw new Error('Keine gültige Bilddatei'); const img = new Image(); img.onload = () => { c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, 0, 0); path = D.real(p); dirty = false; title(); }; img.src = d; } catch (e) { uiDialog(ctx.layer, { style: 'win', title: 'Paint', text: 'Diese Datei kann nicht gelesen werden.\n' + winErr(e) }); } };
      const save = async as => { let p = path; if (!p || as) { p = await fileDialog(ctx.layer, { style: 'win', mode: 'save', title: 'Speichern unter', adapter: winAdapter(D, ctx.paths.pics), start: ctx.paths.pics, name: 'Unbenannt.png' }); if (!p) return false; if (!/\.png$/i.test(p)) p += '.png'; } try { D.write(p, cv.toDataURL('image/png')); path = D.real(p); dirty = false; title(); ctx.notify && ctx.notify('Gespeichert', p); return true; } catch (e) { uiDialog(ctx.layer, { style: 'win', title: 'Paint', text: winErr(e) }); return false; } };
      $('.pt-file', B).onclick = e => { const r = e.target.getBoundingClientRect(); ctxMenu(ctx.menuLayer, r.left, r.bottom, [{ label: 'Neu', action: () => { undo.push(c.getImageData(0, 0, cv.width, cv.height)); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); path = null; dirty = false; title(); } }, { label: 'Öffnen …', action: async () => { const p = await fileDialog(ctx.layer, { style: 'win', mode: 'open', title: 'Öffnen', adapter: winAdapter(D, ctx.paths.pics), start: ctx.paths.pics }); if (p) load(p); } }, { label: 'Speichern', key: 'Strg+S', action: () => save(false) }, { label: 'Speichern unter …', action: () => save(true) }, '-', { label: 'Rückgängig', key: 'Strg+Z', action: () => { const u = undo.pop(); if (u) c.putImageData(u, 0, 0); } }], 'win'); };
      B.tabIndex = 0;
      B.addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); const u = undo.pop(); if (u) c.putImageData(u, 0, 0); } if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); save(false); } });
      win.o.beforeClose = async () => { if (!dirty) return true; const r = await uiDialog(ctx.layer, { style: 'win', title: 'Paint', text: `Möchten Sie die Änderungen an „${path ? path.split('\\').pop() : 'Unbenannt'}“ speichern?`, buttons: [{ label: 'Speichern', value: 's', primary: true }, { label: 'Nicht speichern', value: 'n' }, { label: 'Abbrechen', value: 'c', cancel: true }] }); if (r.value === 's') return save(false); return r.value === 'n'; };
      if (args.path) load(args.path); else title();
    }
  },
  taskmgr: {
    title: 'Task-Manager', exe: 'Taskmgr.exe', w: 640, h: 520, mem: 30, cpu: 1.1, single: true,
    mount(B, ctx, args, win) {
      B.classList.add('tm'); let sel = null, iv;
      B.innerHTML = `<div class="tm-head"><b>Prozesse</b><span class="tm-sum"></span><button class="xc tm-run">Neuen Task ausführen</button><button class="xc tm-end" disabled>Task beenden</button></div><div class="tm-tbl"></div>`;
      const tick = () => {
        if (!B.isConnected) return clearInterval(iv);
        const rows = ctx.procs.list.map(p => ({ ...p, c: ctx.procs.load(p) })), totC = Math.min(99, rows.reduce((s, p) => s + p.c, 0)), totM = rows.reduce((s, p) => s + p.mem, 0) + 900;
        $('.tm-sum', B).textContent = `CPU ${totC.toFixed(0)} % · Arbeitsspeicher ${Math.min(96, totM / (ctx.ram || 4096) * 100).toFixed(0)} %`;
        $('.tm-tbl', B).innerHTML = `<table><thead><tr><th>Name</th><th>PID</th><th>Status</th><th class="num">CPU</th><th class="num">Arbeitsspeicher</th></tr></thead><tbody>${rows.sort((a, b) => b.mem - a.mem).map(p => `<tr data-pid="${p.pid}" class="${p.pid === sel ? 'sel' : ''}"><td>${esc(p.name)}</td><td>${p.pid}</td><td>Wird ausgeführt</td><td class="num">${p.c.toFixed(1).replace('.', ',')} %</td><td class="num">${p.mem.toFixed(1).replace('.', ',')} MB</td></tr>`).join('')}</tbody></table>`;
        $('.tm-end', B).disabled = !ctx.procs.get(sel);
      };
      $('.tm-tbl', B).onclick = e => { const tr = e.target.closest('tr[data-pid]'); if (tr) { sel = +tr.dataset.pid; tick(); } };
      $('.tm-end', B).onclick = () => { const p = ctx.procs.get(sel); if (!p) return; ctx.procs.kill(p.pid, 'root'); sel = null; tick(); };
      $('.tm-run', B).onclick = async () => { const r = await uiDialog(ctx.layer, { style: 'win', title: 'Neuen Task erstellen', text: 'Geben Sie den Namen eines Programms, Ordners oder Dokuments ein.', input: { value: 'explorer' }, buttons: [{ label: 'OK', value: true, primary: true }, { label: 'Abbrechen', value: false, cancel: true }] }); if (!r.value) return; const v = r.input.trim(); if (/^explorer(\.exe)?$/i.test(v) && ctx.os && !ctx.procs.list.some(p => p.name === 'explorer.exe')) { ctx.os.startShell(); return; } const k = exeKey(v); if (k) ctx.launch(k, {}); else uiDialog(ctx.layer, { style: 'win', title: v, text: `„${v}“ wurde nicht gefunden. Überprüfen Sie die Schreibweise, und wiederholen Sie den Vorgang.` }); };
      iv = setInterval(tick, 1500); tick(); win.cleanup = () => clearInterval(iv);
    }
  },
  winver: {
    title: 'Info über Windows', exe: 'winver.exe', w: 460, h: 360, resizable: false, mem: 8,
    mount(B, ctx) {
      B.classList.add('wv');
      B.innerHTML = `<div class="wv-logo">${WIN_LOGO}<b>Windows 11</b></div><hr><p>Version 24H2 (Betriebssystembuild 26100.2314)<br>${ctx.mode === 'wine' ? 'Bereitgestellt durch Wine 9.0 unter Vela Linux.' : ctx.mode === 'vm' ? 'Ausgeführt in einer virtuellen Maschine (Vela Boxen, KVM).' : 'Installiert auf /dev/nvme0n1p3 (Dual-Boot mit Vela Linux).'}</p><p>Diese Windows-Oberfläche ist eine Simulation innerhalb von Vela Linux und dient zum Ausprobieren.</p><p>Lizenziert für: <b>${USER}</b></p><div class="wv-b"><button class="xc pri">OK</button></div>`;
      $('button', B).onclick = () => ctx.wm.wins.find(w => w.body === B)?.close();
    }
  },
  settings: {
    title: 'Einstellungen', exe: 'SystemSettings.exe', icon: 'settings', w: 820, h: 560, mem: 70, single: true,
    mount(B, ctx) {
      B.classList.add('ws'); let pg = 'sys';
      const render = () => {
        const os = ctx.os, freeGB = (ctx.drives.free('C') / 1e9).toFixed(1).replace('.', ',');
        B.innerHTML = `<nav class="ws-nav"><div class="ws-me">${WICON.user}<span><b>${USER}</b><small>Lokales Konto</small></span></div>${[['sys', 'System'], ['pers', 'Personalisierung'], ['acc', 'Konten'], ['upd', 'Windows Update']].map(([k, l]) => `<button data-p="${k}" class="${pg === k ? 'on' : ''}">${l}</button>`).join('')}</nav><div class="ws-body">${pg === 'sys' ? `<h2>System › Info</h2><div class="ws-card"><h4>Gerätespezifikationen</h4><dl class="props"><dt>Gerätename</dt><dd>${esc(ctx.host)}</dd><dt>Prozessor</dt><dd>${esc(ctx.cpu)}</dd><dt>Installierter RAM</dt><dd>${((ctx.ram || 4096) / 1024).toFixed(1).replace('.', ',')} GB</dd><dt>Systemtyp</dt><dd>64-Bit-Betriebssystem, x64-basierter Prozessor</dd><dt>Speicher</dt><dd>${freeGB} GB frei auf C:</dd></dl></div><div class="ws-card"><h4>Windows-Spezifikationen</h4><dl class="props"><dt>Edition</dt><dd>Windows 11 Pro (Simulation)</dd><dt>Version</dt><dd>24H2</dd><dt>Betriebssystembuild</dt><dd>26100.2314</dd><dt>Ausgeführt</dt><dd>${ctx.mode === 'vm' ? 'Virtuelle Maschine in Vela Boxen' : ctx.mode === 'native' ? 'Dual-Boot neben Vela Linux' : 'Wine 9.0'}</dd></dl></div>`
          : pg === 'pers' ? `<h2>Personalisierung › Hintergrund</h2><div class="wp-grid">${Object.keys(WWALLS).map(k => `<button class="wp ${os && os.wall === k ? 'on' : ''}" data-w="${k}"><span style="background:${WWALLS[k]}"></span><b>${k}</b></button>`).join('')}</div>${os ? '' : '<p class="hint">Unter Wine gibt es keinen Windows-Desktop – der Linux-Desktop übernimmt.</p>'}`
            : pg === 'acc' ? `<h2>Konten</h2><div class="ws-card usr">${WICON.user}<div><b>${USER}</b><p>Lokales Konto · Administrator</p></div></div>`
              : `<h2>Windows Update</h2><div class="ws-card upd"><b class="ws-up">Sie sind auf dem neuesten Stand.</b><p>Letzte Überprüfung: heute, ${new Date().toTimeString().slice(0, 5)}</p><button class="xc pri ws-check">Nach Updates suchen</button><div class="meter" hidden><span></span></div></div>`}</div>`;
      };
      B.addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.p) { pg = b.dataset.p; render(); }
        if (b.dataset.w && ctx.os) { ctx.os.setWall(b.dataset.w); render(); }
        if (b.classList.contains('ws-check')) { const m = $('.meter', B), s = $('span', m); m.hidden = false; b.disabled = true; $('.ws-up', B).textContent = 'Nach Updates wird gesucht …'; for (let p = 0; p <= 100; p += 4) { s.style.width = p + '%'; await sleep(60); } $('.ws-up', B).textContent = 'Sie sind auf dem neuesten Stand.'; m.hidden = true; b.disabled = false; }
      });
      render();
    }
  },
  winecfg: {
    title: 'Wine-Konfiguration', exe: 'winecfg.exe', w: 460, h: 440, resizable: false, single: true, mem: 16,
    mount(B, ctx, a, win) {
      B.classList.add('wcfg');
      B.innerHTML = `<div class="tabs"><button class="on">Anwendungen</button></div><div class="wcfg-b"><label>Windows-Version<select class="wcfg-v">${['Windows 11', 'Windows 10', 'Windows 8.1', 'Windows 7', 'Windows XP', 'Windows 98'].map(v => `<option ${v === (CFG.winever || 'Windows 10') ? 'selected' : ''}>${v}</option>`).join('')}</select></label><h4>Laufwerke</h4><table><tr><td>C:</td><td><code>../drive_c</code></td></tr><tr><td>Z:</td><td><code>/</code></td></tr></table><h4>Info</h4><p>Wine 9.0 – „Wine Is Not an Emulator“: Windows-Programme laufen direkt auf dem Linux-Kernel, Windows-Systemaufrufe werden übersetzt.</p></div><div class="wv-b"><button class="xc pri">OK</button><button class="xc">Abbrechen</button></div>`;
      $$('.wv-b button', B).forEach((b, i) => b.onclick = () => { if (!i) { CFG.winever = $('.wcfg-v', B).value; saveCfg(); } win.close(); });
    }
  }
};

/* ===== Windows-Desktop (VM und Dual-Boot) ===== */
const WWALLS = {
  Blüte: 'radial-gradient(ellipse 70% 60% at 50% 62%,#a8d4ff 0%,#3d8bff 28%,#1652c9 55%,#0a2b78 80%,#061a4d 100%)',
  Dämmerung: 'radial-gradient(ellipse 80% 70% at 30% 80%,#ffb38a 0%,#e0577f 35%,#5b2a86 70%,#1e1240 100%)',
  Wiese: 'linear-gradient(180deg,#9fd3ff 0%,#cfeaff 45%,#7cc576 46%,#3f8f3c 100%)',
  Nacht: 'radial-gradient(ellipse at 70% 20%,#2b3a67 0%,#0f1730 55%,#05070f 100%)'
};
class WinOS {
  constructor(host, o) {
    this.host = host; this.o = o; this.wall = o.wall || 'Blüte'; this.boot = Date.now();
    host.innerHTML = '';
    host.classList.add('wos-host');
    this.el = h(`<div class="wos"><div class="w-wall"></div><div class="w-icons"></div><div class="w-wins"></div><div class="w-start" hidden></div><div class="w-cal" hidden></div><div class="w-task"></div><div class="w-menu"></div><div class="w-modal"></div><div class="w-toasts"></div><div class="w-over"></div></div>`);
    host.appendChild(this.el);
    this.over = $('.w-over', this.el);
    this.wm = new WM($('.w-wins', this.el), { chrome: 'win', reserveBottom: 48, onchange: () => this.renderTask() });
    const base = [['System', 4, 0.6, 0.1], ['Registry', 108, 0, 24], ['smss.exe', 412, 0, 1], ['csrss.exe', 596, 0.2, 5], ['wininit.exe', 668, 0, 6], ['services.exe', 744, 0.1, 9], ['lsass.exe', 760, 0.1, 18], ['svchost.exe', 880, 0.2, 31], ['svchost.exe', 936, 0.1, 22], ['svchost.exe', 1012, 0.3, 48], ['fontdrvhost.exe', 1060, 0, 4], ['dwm.exe', 1288, 1.1, 92], ['MsMpEng.exe', 3020, 0.4, 210], ['sihost.exe', 4412, 0, 26], ['taskhostw.exe', 4460, 0, 14], ['ctfmon.exe', 4720, 0, 12], ['SearchHost.exe', 5120, 0, 80], ['StartMenuExperienceHost.exe', 5188, 0, 62], ['RuntimeBroker.exe', 5340, 0, 19], ['SecurityHealthSystray.exe', 6012, 0, 9]];
    this.procs = new ProcTable(base.map(([name, pid, cpu, mem]) => ({ name, pid, cpu, mem, user: pid < 4000 ? 'root' : USER })));
    const critical = ['System', 'smss.exe', 'csrss.exe', 'wininit.exe', 'services.exe', 'lsass.exe'];
    this.procs.list.forEach(p => { if (critical.includes(p.name)) p.onkill = () => { setTimeout(() => this.bsod('CRITICAL_PROCESS_DIED'), 300); }; });
    this.ctx = {
      drives: o.drives, wm: this.wm, procs: this.procs, mode: o.mode, host: o.hostName, os: this, boot: this.boot,
      layer: $('.w-modal', this.el), menuLayer: $('.w-menu', this.el), ram: o.ram, cpus: o.cpus, cpu: o.cpu,
      paths: { home: `C:\\Users\\${USER}`, desktop: `C:\\Users\\${USER}\\Desktop`, docs: `C:\\Users\\${USER}\\Dokumente`, downloads: `C:\\Users\\${USER}\\Downloads`, pics: `C:\\Users\\${USER}\\Bilder` },
      launch: (k, a) => winLaunch(this.ctx, k, a), notify: (t, b) => this.toast(t, b)
    };
    this.el.addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'Escape') { e.preventDefault(); this.toggleStart(); } if (e.ctrlKey && e.shiftKey && e.key === 'Escape') { e.preventDefault(); this.ctx.launch('taskmgr'); } });
    this.el.addEventListener('pointerdown', e => { if (!e.target.closest('.w-start,.w-startbtn')) this.toggleStart(false); if (!e.target.closest('.w-cal,.w-clock')) $('.w-cal', this.el).hidden = true; });
    this.unwatch = watchFS(() => this.renderIcons());
    this.clockIv = setInterval(() => this.tickClock(), 1000 * 15);
    this.setWall(this.wall);
  }
  destroy() { clearInterval(this.clockIv); clearInterval(this.lockIv); this.unwatch && this.unwatch(); this.wm.closeAll(); this.host.innerHTML = ''; this.dead = true; }
  setWall(k) { this.wall = k; $('.w-wall', this.el).style.background = WWALLS[k]; if (this.o.onWall) this.o.onWall(k); }
  overlay(html, cls) { this.over.className = 'w-over ' + (cls || ''); this.over.innerHTML = html; this.over.hidden = false; }
  hideOverlay() { this.over.hidden = true; this.over.innerHTML = ''; }
  async start() {
    this.overlay(`<div class="w-boot">${WIN_LOGO}<div class="w-spin">${'<i></i>'.repeat(5)}</div></div>`, 'black');
    await sleep(2300); if (this.dead) return;
    const D = this.o.drives;
    if (!D.exists('C:\\Windows\\setup.done')) {
      this.overlay('<div class="w-oobe"><h1>Hallo!</h1><p>Geräte werden vorbereitet …</p><div class="w-spin">' + '<i></i>'.repeat(5) + '</div></div>', 'oobe');
      await sleep(2200); if (this.dead) return;
      try { D.write('C:\\Windows\\setup.done', 'OOBE abgeschlossen ' + new Date().toISOString()); } catch (_) {}
    }
    this.lock();
  }
  lock() {
    this.toggleStart(false);
    const draw = () => { const d = new Date(); return `<div class="w-lock" style="background:${WWALLS[this.wall]}"><div class="w-lt"><b>${p2(d.getHours())}:${p2(d.getMinutes())}</b><span>${DAYL[d.getDay()]}, ${d.getDate()}. ${MONL[d.getMonth()]}</span></div><p class="w-lhint">Zum Entsperren klicken oder eine Taste drücken</p></div>`; };
    this.overlay(draw(), 'lock'); this.over.tabIndex = 0; setTimeout(() => this.over.focus(), 30);
    clearInterval(this.lockIv); this.lockIv = setInterval(() => { if ($('.w-lock .w-lt', this.over)) $('.w-lock', this.over).outerHTML = draw(); }, 15000);
    const go = () => { this.over.removeEventListener('click', go); this.over.removeEventListener('keydown', go); clearInterval(this.lockIv); this.signIn(); };
    this.over.addEventListener('click', go); this.over.addEventListener('keydown', go);
  }
  signIn() {
    this.overlay(`<div class="w-lock blur" style="background:${WWALLS[this.wall]}"><form class="w-login"><span class="w-av">${WICON.user}</span><b>${USER}</b><button class="xc pri" type="submit">Anmelden</button><small>Lokales Konto ohne Kennwort</small></form></div>`, 'lock');
    const f = $('form', this.over); $('button', f).focus();
    f.addEventListener('submit', async e => {
      e.preventDefault(); f.innerHTML = `<span class="w-av">${WICON.user}</span><b>Willkommen</b><div class="w-spin">${'<i></i>'.repeat(5)}</div>`;
      await sleep(1100); if (this.dead) return; this.hideOverlay(); this.startShell(true);
    });
  }
  startShell(first) {
    if (!this.procs.list.some(p => p.name === 'explorer.exe')) { const ex = this.procs.add({ name: 'explorer.exe', cmd: 'C:\\Windows\\explorer.exe', user: USER, cpu: 0.4, mem: 118 }); ex.onkill = () => { this.el.classList.add('noshell'); this.toggleStart(false); }; }
    this.el.classList.remove('noshell'); this.renderTask(); this.renderIcons();
    if (first && this.o.mode === 'vm') this.toast('Gemeinsamer Ordner verbunden', 'Laufwerk D: = ~/Öffentlich auf dem Linux-Host');
  }
  signOut() { this.wm.closeAll(); this.lock(); }
  async shutdown(restart) {
    this.toggleStart(false); this.wm.closeAll();
    this.overlay(`<div class="w-boot"><div class="w-spin">${'<i></i>'.repeat(5)}</div><p>${restart ? 'Wird neu gestartet' : 'Wird heruntergefahren'}</p></div>`, 'blue');
    await sleep(1800); if (this.dead) return;
    this.o.onPower && this.o.onPower(restart ? 'restart' : 'off');
  }
  async bsod(code) {
    if (this.dead) return; this.wm.closeAll();
    this.overlay(`<div class="w-bsod"><b>:(</b><p>Auf Ihrem PC ist ein Problem aufgetreten. Er muss neu gestartet werden. Es werden einige Fehlerinformationen gesammelt, und dann wird ein Neustart für Sie ausgeführt.</p><p class="w-pct">0 % abgeschlossen</p><small>Stoppcode: ${code}</small></div>`, 'bsod');
    for (let p = 0; p <= 100; p += 20) { if (this.dead) return; $('.w-pct', this.over).textContent = p + ' % abgeschlossen'; await sleep(600); }
    this.o.onPower && this.o.onPower('restart');
  }
  cad() {
    this.overlay(`<div class="w-cad"><button data-a="lock">Sperren</button><button data-a="out">Abmelden</button><button data-a="tm">Task-Manager</button><button data-a="x" class="cancel">Abbrechen</button></div>`, 'cad');
    this.over.onclick = e => { const b = e.target.closest('button'); if (!b) return; this.over.onclick = null; const a = b.dataset.a; this.hideOverlay(); if (a === 'lock') this.lock(); if (a === 'out') this.signOut(); if (a === 'tm') this.ctx.launch('taskmgr'); };
  }
  toast(t, b) { const el = h(`<div class="w-toast"><b>${esc(t)}</b><span>${esc(b || '')}</span></div>`); $('.w-toasts', this.el).appendChild(el); setTimeout(() => el.remove(), 4500); }
  pinned() { return ['explorer', 'notepad', 'cmd', 'paint', 'calc', 'settings']; }
  renderTask() {
    const T = $('.w-task', this.el); if (!T) return;
    const running = this.wm.wins.map(w => w.app), apps = [...new Set([...this.pinned(), ...running])];
    T.innerHTML = `<div class="w-tc"><button class="w-startbtn tbtn" aria-label="Start">${WIN_LOGO}</button><button class="tbtn w-searchbtn" aria-label="Suche">${WICON.search}</button>${apps.map(k => { const w = this.wm.wins.filter(x => x.app === k); return `<button class="tbtn app ${w.length ? 'run' : ''} ${w.includes(this.wm.active) ? 'act' : ''}" data-k="${k}" title="${WINAPPS[k].title}" aria-label="${WINAPPS[k].title}">${WICON[WINAPPS[k].icon || k]}</button>`; }).join('')}</div>
      <div class="w-tray"><span class="w-tri" aria-hidden="true">⌃</span><svg viewBox="0 0 24 24" class="ti"><path d="M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="12" cy="19.5" r="1.4" fill="currentColor"/></svg><svg viewBox="0 0 24 24" class="ti"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg><button class="w-clock" aria-label="Uhr"></button></div>`;
    this.tickClock();
    T.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('w-startbtn') || b.classList.contains('w-searchbtn')) { this.toggleStart(); if (b.classList.contains('w-searchbtn')) setTimeout(() => $('.w-sq', this.el)?.focus(), 30); return; }
      if (b.classList.contains('w-clock')) { this.toggleCal(); return; }
      const k = b.dataset.k; if (!k) return; const ws = this.wm.wins.filter(w => w.app === k);
      if (!ws.length) this.ctx.launch(k, {}); else if (ws.includes(this.wm.active) && !this.wm.active.min) this.wm.minimize(this.wm.active); else this.wm.focus(ws[ws.length - 1]);
    };
  }
  tickClock() { const c = $('.w-clock', this.el); if (!c) return; const d = new Date(); c.innerHTML = `<span>${p2(d.getHours())}:${p2(d.getMinutes())}</span><span>${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}</span>`; }
  toggleCal() {
    const c = $('.w-cal', this.el); c.hidden = !c.hidden; if (c.hidden) return;
    const d = new Date(), y = d.getFullYear(), m = d.getMonth(), first = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
    c.innerHTML = `<b>${DAYL[d.getDay()]}, ${d.getDate()}. ${MONL[d.getMonth()]}</b><div class="w-calg">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(x => `<i>${x}</i>`).join('')}${'<span></span>'.repeat(first)}${Array.from({ length: n }, (_, i) => `<span class="${i + 1 === d.getDate() ? 'on' : ''}">${i + 1}</span>`).join('')}</div>`;
  }
  toggleStart(force) {
    const S = $('.w-start', this.el); if (!S) return;
    const show = force === undefined ? S.hidden : force; S.hidden = !show; if (!show) return;
    const all = ['explorer', 'notepad', 'cmd', 'paint', 'calc', 'settings', 'taskmgr', 'mines', 'winver'];
    let rec = []; try { for (const p of [this.ctx.paths.desktop, this.ctx.paths.docs]) rec.push(...this.o.drives.list(p).filter(x => !x.dir).map(x => ({ ...x, p: p + '\\' + x.name }))); } catch (_) {}
    rec = rec.sort((a, b) => (b.node?.m || 0) - (a.node?.m || 0)).slice(0, 4);
    S.innerHTML = `<input class="w-sq" placeholder="Nach Apps, Einstellungen und Dokumenten suchen" aria-label="Suchen"><div class="w-sh"><b>Angeheftet</b></div><div class="w-sg">${all.map(k => `<button data-k="${k}">${WICON[WINAPPS[k].icon || k]}<span>${WINAPPS[k].title.replace('Info über Windows', 'winver')}</span></button>`).join('')}</div><div class="w-sh"><b>Empfohlen</b></div><div class="w-sr">${rec.map(r => `<button data-p="${esc(r.p)}">${wFileIcon(r.name, r.node)}<span><b>${esc(r.name)}</b><small>${fmtDate(r.node?.m || Date.now())}</small></span></button>`).join('') || '<p class="hint">Keine zuletzt verwendeten Dateien</p>'}</div><div class="w-sf"><span class="w-su">${WICON.user}<b>${USER}</b></span><button class="w-pw" aria-label="Ein/Aus"><svg viewBox="0 0 24 24" class="ti"><path d="M12 3v8M6.3 6.3a8 8 0 1011.4 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg></button></div>`;
    const q = $('.w-sq', S);
    q.addEventListener('input', () => { const v = q.value.toLowerCase(); $$('.w-sg button', S).forEach(b => b.hidden = !!v && !(WINAPPS[b.dataset.k].title + ' ' + WINAPPS[b.dataset.k].exe).toLowerCase().includes(v)); });
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { const v = q.value.trim(); const b = $$('.w-sg button', S).find(x => !x.hidden); const k = exeKey(v) || (b && b.dataset.k); if (k) { this.toggleStart(false); this.ctx.launch(k, {}); } } if (e.key === 'Escape') this.toggleStart(false); });
    S.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) { this.toggleStart(false); this.ctx.launch(b.dataset.k, {}); }
      if (b.dataset.p) { this.toggleStart(false); winOpen(this.ctx, b.dataset.p); }
      if (b.classList.contains('w-pw')) { const r = b.getBoundingClientRect(); ctxMenu(this.ctx.menuLayer, r.left - 120, r.top - 130, [{ label: 'Sperren', action: () => this.lock() }, { label: 'Abmelden', action: () => this.signOut() }, { label: 'Herunterfahren', action: () => this.shutdown(false) }, { label: 'Neu starten', action: () => this.shutdown(true) }], 'win'); }
    };
  }
  renderIcons() {
    const I = $('.w-icons', this.el); if (!I || this.dead) return;
    let files = []; try { files = this.o.drives.list(this.ctx.paths.desktop).filter(x => !x.name.startsWith('.') && x.name.toLowerCase() !== 'desktop.ini'); } catch (_) {}
    I.innerHTML = `<button class="w-ic" data-s="pc">${WICON.pc}<span>Dieser PC</span></button><button class="w-ic" data-s="bin">${WICON.recycle}<span>Papierkorb</span></button>` + files.map(f => `<button class="w-ic" data-n="${esc(f.name)}">${wFileIcon(f.name, f.node)}<span>${esc(f.name)}</span></button>`).join('');
    const open = b => { if (b.dataset.s === 'pc') this.ctx.launch('explorer', { path: 'PC' }); else if (b.dataset.s === 'bin') this.ctx.launch('explorer', { path: 'BIN' }); else winOpen(this.ctx, this.ctx.paths.desktop + '\\' + b.dataset.n); };
    I.ondblclick = e => { const b = e.target.closest('.w-ic'); if (b) open(b); };
    I.onclick = e => { const b = e.target.closest('.w-ic'); $$('.w-ic', I).forEach(x => x.classList.toggle('sel', x === b)); if (b && matchMedia('(pointer:coarse)').matches) open(b); };
    if (!I.dataset.ctx) {
      I.dataset.ctx = 1;
      onContext($('.w-wall', this.el).parentElement.querySelector('.w-icons'), e => {
        if (e.target.closest && e.target.closest('.w-ic')) return;
        const D = this.o.drives, dp = this.ctx.paths.desktop;
        ctxMenu(this.ctx.menuLayer, e.clientX, e.clientY, [
          { label: 'Neuer Ordner', action: () => { let n = 'Neuer Ordner', i = 2; while (D.exists(dp + '\\' + n)) n = `Neuer Ordner (${i++})`; D.mkdir(dp + '\\' + n); } },
          { label: 'Neues Textdokument', action: () => { let n = 'Neues Textdokument.txt', i = 2; while (D.exists(dp + '\\' + n)) n = `Neues Textdokument (${i++}).txt`; D.write(dp + '\\' + n, ''); } },
          '-', { label: 'Aktualisieren', action: () => this.renderIcons() }, { label: 'Anpassen', action: () => this.ctx.launch('settings', {}) }, { label: 'Im Terminal öffnen', action: () => this.ctx.launch('cmd', { cwd: dp }) }
        ], 'win');
      });
    }
  }
}
