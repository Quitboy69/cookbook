/* shell.js — Terminal-Emulator (ANSI), Bash-artige Shell, Coreutils, apt, Vollbild-Programme */
const stripAnsi = s => String(s).replace(/\x1b\[[0-9;]*m/g, '');
const ABORT = { abort: true };
const ELF = '\x7fELF\x02\x01\x01\x00 (ELF 64-bit LSB pie executable, x86-64)';
const C = { r: '\x1b[0m', b: '\x1b[1m', red: '\x1b[31m', grn: '\x1b[32m', yel: '\x1b[33m', blu: '\x1b[34m', mag: '\x1b[35m', cyn: '\x1b[36m', BR: '\x1b[1;31m', BG: '\x1b[1;32m', BY: '\x1b[1;33m', BB: '\x1b[1;34m', BM: '\x1b[1;35m', BC: '\x1b[1;36m', dim: '\x1b[90m' };

/* ===================== Terminal ===================== */
class Term {
  constructor(el, { style = 'linux' } = {}) {
    this.el = el; el.classList.add('term', 't-' + style); el.tabIndex = 0;
    el.innerHTML = '<div class="t-out" aria-live="polite"></div><div class="t-scr" hidden></div>';
    this.out = $('.t-out', el); this.scr = $('.t-scr', el);
    this.inp = h('<input class="t-i" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Terminal-Eingabe">');
    this.line = null; this.st = { fg: 0, bg: 0, b: false };
    this.reading = null; this.onInt = null; this.scrKey = null; this.scrFocus = null;
    this.inp.addEventListener('keydown', e => this.key(e));
    this.inp.addEventListener('input', () => this.scroll());
    el.addEventListener('keydown', e => { if (e.target === this.inp || (e.target.closest && e.target.closest('.t-scr') && e.target !== el)) return; this.bgKey(e); });
    el.addEventListener('mouseup', e => { if (e.target.closest('.t-scr textarea')) return; if (!String(getSelection())) this.focus(); });
  }
  focus() { if (this.scrFocus) return this.scrFocus.focus({ preventScroll: true }); if (this.reading) this.inp.focus({ preventScroll: true }); else this.el.focus({ preventScroll: true }); }
  hasFocus() { const w = this.el.closest('.win'); return !w || w.classList.contains('act'); }
  bgKey(e) {
    if (this.scrKey) { this.scrKey(e); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'c' && !String(getSelection())) { e.preventDefault(); this.onInt && this.onInt(); }
  }
  key(e) {
    const r = this.reading; if (!r) return;
    const inp = this.inp, k = e.key.toLowerCase();
    if (e.key === 'Enter') { e.preventDefault(); const v = inp.value; this.finish(r.hidden ? '' : v); r.res(v); return; }
    if (e.ctrlKey && k === 'c') { if (String(getSelection())) return; e.preventDefault(); this.finish(inp.value + '^C'); r.res(null); return; }
    if (e.ctrlKey && k === 'd') { if (!inp.value) { e.preventDefault(); this.finish(''); r.res('\x04'); } return; }
    if (e.ctrlKey && k === 'l') { e.preventDefault(); const v = inp.value; this.clear(); this.write(r.prompt); this.attach(); inp.value = v; return; }
    if (e.ctrlKey && k === 'u') { e.preventDefault(); inp.value = ''; return; }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && r.hist) {
      e.preventDefault(); const H = r.hist;
      if (r.hi === H.length) r.draft = inp.value;
      r.hi = Math.max(0, Math.min(H.length, r.hi + (e.key === 'ArrowUp' ? -1 : 1)));
      inp.value = r.hi === H.length ? r.draft : H[r.hi];
      setTimeout(() => inp.setSelectionRange(inp.value.length, inp.value.length), 0);
      return;
    }
    if (e.key === 'Tab') { e.preventDefault(); if (r.complete) this.complete(r); }
  }
  attach() { this._ensure(); this.line.classList.add('in'); this.line.appendChild(this.inp); this.scroll(); if (this.hasFocus()) this.inp.focus({ preventScroll: true }); }
  complete(r) {
    const inp = this.inp, pos = inp.selectionStart, v = inp.value, before = v.slice(0, pos), after = v.slice(pos);
    const res = r.complete(before) || {};
    if (res.replace !== undefined) { inp.value = res.replace + after; const c = res.replace.length; inp.setSelectionRange(c, c); }
    if (res.list && res.list.length > 1) {
      inp.remove(); this.line.classList.remove('in'); this._txt(inp.value); this._nl();
      this.write(columns(res.list, this.cols()) + '\n');
      this.write(r.prompt); this.attach();
    }
  }
  finish(text) { this.inp.remove(); if (this.line) this.line.classList.remove('in'); this._txt(text); this._nl(); this.reading = null; this.scroll(); }
  readLine(prompt, o = {}) {
    return new Promise(res => {
      this.write(prompt);
      const inp = this.inp; inp.value = ''; inp.type = o.hidden ? 'password' : 'text';
      inp.autocomplete = o.hidden ? 'new-password' : 'off';
      this.reading = { res, prompt, hidden: o.hidden, hist: o.hist, hi: o.hist ? o.hist.length : 0, draft: '', complete: o.complete };
      this.attach();
    });
  }
  write(s) {
    s = String(s).replace(/\r\n/g, '\n');
    const re = /\x1b\[([0-9;]*)m|\n|\r/g; let last = 0, m;
    while ((m = re.exec(s))) {
      this._txt(s.slice(last, m.index));
      if (m[0] === '\n') this._nl(); else if (m[0] === '\r') { if (this.line) this.line.textContent = ''; } else this._sgr(m[1]);
      last = re.lastIndex;
    }
    this._txt(s.slice(last));
    while (this.out.childElementCount > 1500) this.out.firstElementChild.remove();
    this.scroll();
  }
  _ensure() { if (!this.line) { this.line = document.createElement('div'); this.line.className = 't-l'; this.out.appendChild(this.line); } }
  _nl() { this._ensure(); this.line = null; }
  _sgr(codes) {
    for (const c of (codes || '0').split(';').map(Number)) {
      if (c === 0) this.st = { fg: 0, bg: 0, b: false };
      else if (c === 1) this.st.b = true;
      else if (c === 22) this.st.b = false;
      else if ((c >= 30 && c <= 37) || (c >= 90 && c <= 97)) this.st.fg = c;
      else if (c === 39) this.st.fg = 0;
      else if ((c >= 40 && c <= 47) || (c >= 100 && c <= 107)) this.st.bg = c;
      else if (c === 49) this.st.bg = 0;
    }
  }
  _txt(t) {
    if (!t) return; this._ensure();
    const sp = document.createElement('span'); sp.textContent = t;
    const cl = []; if (this.st.b) cl.push('ab'); if (this.st.fg) cl.push('f' + this.st.fg); if (this.st.bg) cl.push('g' + this.st.bg);
    if (cl.length) sp.className = cl.join(' ');
    if (this.line.contains(this.inp)) this.line.insertBefore(sp, this.inp); else this.line.appendChild(sp);
  }
  scroll() { this.el.scrollTop = this.el.scrollHeight; }
  clear() { this.out.innerHTML = ''; this.line = null; }
  cols() {
    if (!this.cw) { const s = h('<span class="t-l" style="position:absolute;visibility:hidden">MMMMMMMMMM</span>'); this.out.appendChild(s); this.cw = s.getBoundingClientRect().width / 10 || 8.4; s.remove(); }
    return Math.max(20, Math.floor((this.out.clientWidth - 4) / this.cw));
  }
  rows() { return Math.max(10, Math.floor(this.el.clientHeight / 19)); }
  screen() { this.scr.hidden = false; this.scr.innerHTML = ''; this.el.classList.add('fs'); return this.scr; }
  endScreen() { this.scr.hidden = true; this.scr.innerHTML = ''; this.el.classList.remove('fs'); this.scrKey = null; this.scrFocus = null; this.focus(); this.scroll(); }
}

function columns(names, width, color = x => x) {
  if (!names.length) return '';
  const max = Math.max(...names.map(n => n.length)) + 2;
  const cols = Math.max(1, Math.floor(width / max)), rows = Math.ceil(names.length / cols), out = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) { const i = c * rows + r; if (i < names.length) { const n = names[i]; line += color(n, i) + (c < cols - 1 && (c + 1) * rows + r < names.length ? ' '.repeat(max - n.length) : ''); } }
    out.push(line);
  }
  return out.join('\n');
}
const pad = (s, n, right) => { s = String(s); const l = stripAnsi(s).length; return l >= n ? s : right ? ' '.repeat(n - l) + s : s + ' '.repeat(n - l); };
const hsize = b => { if (b < 1024) return String(b); const u = ['K', 'M', 'G', 'T']; let i = -1; do { b /= 1024; i++; } while (b >= 1024 && i < 3); return (b < 10 ? b.toFixed(1).replace('.', ',') : Math.round(b)) + u[i]; };

/* ===================== Pakete ===================== */
const PKGS = {
  'base-files': { v: '13vela10', s: 412, d: 'Basisdateien des Systems', ess: true },
  bash: { v: '5.2.21-2vela4', s: 1864, d: 'GNU Bourne Again SHell', ess: true },
  coreutils: { v: '9.4-3vela6', s: 7208, d: 'GNU-Kernwerkzeuge (ls, cp, mv …)', ess: true },
  nano: { v: '7.2-2build1', s: 868, d: 'Kleiner, freundlicher Texteditor', cmds: ['nano'], cat: 'System' },
  tree: { v: '2.1.1-2', s: 116, d: 'Verzeichnisse als Baum anzeigen', cmds: ['tree'], cat: 'System' },
  neofetch: { v: '7.1.0-4', s: 366, d: 'Systeminfos mit Logo im Terminal', cmds: ['neofetch'], cat: 'System' },
  bc: { v: '1.07.1-3build1', s: 211, d: 'Rechner für die Kommandozeile', cmds: ['bc'], cat: 'System' },
  curl: { v: '8.5.0-2vela10', s: 457, d: 'Daten über URLs übertragen', cmds: ['curl'], cat: 'Netzwerk' },
  wine: { v: '9.0~repack-4build3', s: 312500, d: 'Windows-Programme direkt unter Linux ausführen', cmds: ['wine', 'winecfg', 'wineserver'], cat: 'System' },
  'vela-boxes': { v: '46.1-1', s: 3410, d: 'Virtuelle Maschinen verwalten und starten', cmds: ['boxes'], app: 'boxes', cat: 'System' },
  htop: { v: '3.3.0-4build1', s: 434, d: 'Interaktiver, farbiger Prozessbetrachter', cmds: ['htop'], cat: 'System' },
  cowsay: { v: '3.03+dfsg2-8', s: 93, d: 'Eine konfigurierbare sprechende Kuh', cmds: ['cowsay', 'cowthink'], cat: 'Spaß' },
  figlet: { v: '2.2.5-3', s: 733, d: 'Text in großen ASCII-Buchstaben', cmds: ['figlet'], cat: 'Spaß' },
  sl: { v: '5.02-1', s: 47, d: 'Eine Dampflok für alle, die sich bei „ls“ vertippen', cmds: ['sl'], cat: 'Spaß' },
  cmatrix: { v: '2.0-6', s: 53, d: 'Fallender grüner Code im Terminal', cmds: ['cmatrix'], cat: 'Spaß' },
  'fortune-mod': { v: '1:1.99.1-7.3', s: 198, d: 'Zufällige Sprüche und Weisheiten', cmds: ['fortune'], cat: 'Spaß' },
  'gnome-mines': { v: '1:40.1-1build2', s: 2380, d: 'Minen räumen – das klassische Logikspiel', cmds: ['gnome-mines'], app: 'mines', cat: 'Spiele' },
  'openssh-server': { v: '1:9.6p1-3vela13', s: 1840, d: 'Secure-Shell-Server', cmds: ['sshd'], cat: 'Netzwerk' },
  nginx: { v: '1.24.0-2vela7', s: 1530, d: 'Kleiner, schneller Webserver', cmds: ['nginx'], cat: 'Netzwerk' }
};
let PKG_HOOK = () => {};
const Pkg = {
  list(fs) { try { return new Set(fs.read('/var/lib/vela/installed').split('\n').filter(Boolean)); } catch (_) { return new Set(); } },
  has(fs, n) { return Pkg.list(fs).has(n); },
  save(fs, set) { fs.write('/var/lib/vela/installed', [...set].join('\n') + '\n', { user: 'root' }); },
  log(fs, act, n) { const d = new Date(); try { fs.write('/var/log/dpkg.log', `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${act} ${n}:amd64 ${PKGS[n].v}\n`, { user: 'root', append: true }); } catch (_) {} },
  install(fs, n) {
    const s = Pkg.list(fs); s.add(n); Pkg.save(fs, s);
    for (const c of PKGS[n].cmds || []) try { fs.write('/usr/bin/' + c, ELF, { user: 'root', mode: 'rwxr-xr-x' }); } catch (_) {}
    Pkg.log(fs, 'install', n); PKG_HOOK(fs, n, 'install');
  },
  remove(fs, n) {
    const s = Pkg.list(fs); s.delete(n); Pkg.save(fs, s);
    for (const c of PKGS[n].cmds || []) try { fs.remove('/usr/bin/' + c); } catch (_) {}
    Pkg.log(fs, 'remove', n); PKG_HOOK(fs, n, 'remove');
  },
  owner(cmd) { return Object.keys(PKGS).find(k => (PKGS[k].cmds || []).includes(cmd)); }
};
const kB = s => s >= 1000 ? (s / 1000).toFixed(1).replace('.', ',') + ' MB' : String(s).replace('.', ',') + ' kB';

/* ===================== Boot-Log (auch für dmesg) ===================== */
const KLOG = [
  '[    0.000000] Linux version 6.8.0-31-vela (buildd@vela-builder) (x86_64-linux-gnu-gcc-13 (Vela 13.2.0-23vela4) 13.2.0) #31-Vela SMP PREEMPT_DYNAMIC',
  '[    0.000000] Command line: BOOT_IMAGE=/boot/vmlinuz-6.8.0-31-vela root=UUID=3f1c2a9e-77b0-4d1e-9c55-0e1d7b6a4f21 ro quiet splash',
  '[    0.000000] BIOS-provided physical RAM map:',
  '[    0.000000] x86/fpu: Supporting XSAVE feature 0x001: \'x87 floating point registers\'',
  '[    0.004128] DMI: Vela Laptop 14/VL14-A, BIOS 1.16.0 03/14/2026',
  '[    0.011207] tsc: Detected 3293.796 MHz processor',
  '[    0.084512] smpboot: CPU0: AMD Ryzen 7 7840U w/ Radeon 780M Graphics (family: 0x19, model: 0x74, stepping: 0x1)',
  '[    0.112908] smp: Brought up 1 node, 16 CPUs',
  '[    0.231877] Memory: 15688204K/16441848K available',
  '[    0.402119] ACPI: Interpreter enabled',
  '[    0.611744] nvme nvme0: 16/0/0 default/read/poll queues',
  '[    0.613020]  nvme0n1: p1 p2 p3',
  '[    0.988314] EXT4-fs (nvme0n1p2): mounted filesystem 3f1c2a9e r/w with ordered data mode.',
  '[    1.204557] amdgpu 0000:c4:00.0: amdgpu: SMU is initialized successfully!',
  '[    1.377310] iwlwifi 0000:01:00.0: Detected Intel(R) Wi-Fi 6E AX210 160MHz',
  '[    1.802991] ntfs3: Max link count 4000',
  '[    1.803112] ntfs3: nvme0n1p3: Mounted "Windows" (NTFS 3.1)'
];
const SYSTEMD = [
  'Started systemd-journald.service - Journal Service.',
  'Finished systemd-udev-trigger.service - Coldplug All udev Devices.',
  'Mounted boot-efi.mount - /boot/efi.',
  'Mounted mnt-windows.mount - /mnt/windows (ntfs3).',
  'Reached target local-fs.target - Local File Systems.',
  'Started systemd-timesyncd.service - Network Time Synchronization.',
  'Started dbus.service - D-Bus System Message Bus.',
  'Started NetworkManager.service - Network Manager.',
  'Started wpa_supplicant.service - WPA supplicant.',
  'Started pipewire.service - PipeWire Multimedia Service.',
  'Started cups.service - CUPS Scheduler.',
  'Reached target network-online.target - Network is Online.',
  'Started gdm.service - Vela Display Manager.',
  'Reached target graphical.target - Graphical Interface.'
];

/* ===================== Shell ===================== */
let SHELL_PIDS = 0;
class Shell {
  constructor({ term, fs, sys, user = USER }) {
    this.term = term; this.fs = fs; this.sys = sys;
    this.login = user; this.uname = user;
    const home = user === 'root' ? '/root' : '/home/' + user;
    this.env = { HOME: home, USER: user, LOGNAME: user, SHELL: '/bin/bash', PATH: '/usr/local/bin:/usr/bin:/bin:/usr/local/games:/usr/games', LANG: 'de_DE.UTF-8', TERM: 'xterm-256color', EDITOR: 'nano', HOSTNAME: sys.host };
    this.cwd = fs.isDir(home) ? home : '/'; this.env.PWD = this.cwd; this.env.OLDPWD = this.cwd;
    this.alias = {}; this.status = 0; this.alive = true; this.aborted = false; this.stack = []; this.sudoAt = 0;
    this.pts = SHELL_PIDS++;
    this.hist = [];
    try { this.hist = this.fs.read(home + '/.bash_history').split('\n').filter(Boolean).slice(-500); } catch (_) {}
    this.proc = sys.procs ? sys.procs.add({ name: 'bash', cmd: '-bash', user, cpu: 0, mem: 5.4, tty: 'pts/' + this.pts }) : { pid: 4242 };
    this.pid = this.proc.pid;
  }
  get user() { return this.uname; }
  abs(p) { return VFS.norm(p, this.cwd); }
  canR(n) { return this.user === 'root' || !n || n.o === this.user || n.o === '*' || n.p[6] === 'r'; }
  canX(n) { return this.user === 'root' || !n || n.o === this.user || n.o === '*' || n.p[8] === 'x' || n.p[8] === 't'; }
  readFile(p) {
    const a = this.abs(p), n = this.fs.walk(a);
    if (!n) throw new FSErr('ENOENT', p);
    if (n.t === 'd') throw new FSErr('EISDIR', p);
    if (!this.canR(n)) throw new FSErr('EACCES', p);
    if (a === '/dev/random' || a === '/dev/urandom') return Array.from({ length: 64 }, () => String.fromCharCode(33 + Math.random() * 90 | 0)).join('');
    return n.d;
  }
  ps1() {
    const home = this.env.HOME; let d = this.cwd;
    if (d === home) d = '~'; else if (d.startsWith(home + '/')) d = '~' + d.slice(home.length);
    return this.user === 'root' ? `${C.BR}root@${this.sys.host}${C.r}:${C.BB}${d}${C.r}# ` : `${C.BG}${this.user}@${this.sys.host}${C.r}:${C.BB}${d}${C.r}$ `;
  }
  loadRc() {
    try {
      for (const l of this.fs.read(this.env.HOME + '/.bashrc').split('\n')) {
        const m = /^\s*alias\s+([\w.-]+)=(['"])(.*)\2\s*$/.exec(l); if (m) this.alias[m[1]] = m[3];
        const e = /^\s*export\s+(\w+)=(.*)$/.exec(l); if (e) this.env[e[1]] = e[2].replace(/^["']|["']$/g, '');
      }
    } catch (_) {}
  }
  saveHist() { try { this.fs.write(this.env.HOME + '/.bash_history', this.hist.slice(-500).join('\n') + '\n', { user: this.user }); } catch (_) {} }
  async start() {
    if (this.sys.motd !== false) { try { this.term.write(this.fs.read('/etc/motd')); } catch (_) {} }
    this.loadRc();
    while (this.alive) {
      let line = await this.term.readLine(this.ps1(), { hist: this.hist, complete: s => this.complete(s) });
      if (line === null) { this.status = 130; continue; }
      if (line === '\x04') { this.term.write('exit\n'); this.exit(); continue; }
      if (/!!/.test(line) && this.hist.length) { line = line.replace(/!!/g, this.hist[this.hist.length - 1]); this.term.write(line + '\n'); }
      if (line.trim() && this.hist[this.hist.length - 1] !== line) { this.hist.push(line); this.saveHist(); }
      try { await this.exec(line); } catch (e) { if (e !== ABORT) this.term.write(`bash: ${e.message}\n`); }
    }
    if (this.sys.procs) this.sys.procs.remove(this.pid);
    this.onexit && this.onexit();
  }
  exit() {
    if (this.stack.length) { const s = this.stack.pop(); this.uname = s.user; this.cwd = s.cwd; this.env = s.env; this.term.write('abgemeldet\n'); return; }
    this.alive = false;
  }
  async exec(line, ctx) {
    ctx = ctx || { out: s => this.term.write(s), tty: true };
    for (const sg of this.split(line)) {
      if (sg.op === '&&' && this.status !== 0) continue;
      if (sg.op === '||' && this.status === 0) continue;
      this.status = await this.runSeg(sg.text, ctx);
      if (!this.alive) break;
    }
    return this.status;
  }
  split(line) {
    const out = []; let cur = '', q = null, depth = 0, op = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { cur += c; if (c === q) q = null; else if (c === '\\' && q === '"' && i + 1 < line.length) cur += line[++i]; continue; }
      if (c === '\\') { cur += c + (line[i + 1] ?? ''); i++; continue; }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if (c === '$' && line[i + 1] === '(') { depth++; cur += '$('; i++; continue; }
      if (c === ')' && depth) { depth--; cur += c; continue; }
      if (!depth) {
        if (line.startsWith('&&', i) || line.startsWith('||', i)) { out.push({ text: cur, op }); op = line.slice(i, i + 2); cur = ''; i++; continue; }
        if (c === ';' || (c === '&' && line[i + 1] !== '>' && line[i - 1] !== '>')) { out.push({ text: cur, op }); op = ';'; cur = ''; continue; }
        if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) break;
      }
      cur += c;
    }
    out.push({ text: cur, op });
    return out.filter(s => s.text.trim());
  }
  async runSeg(text, ctx) {
    const top = !this.term.onInt;
    if (top) { this.aborted = false; this.term.onInt = () => { if (!this.aborted) { this.aborted = true; this.term.write('^C\n'); } }; }
    try {
      const toks = await this.lex(text);
      const cmds = this.parse(toks);
      return await this.runPipe(cmds, ctx);
    } catch (e) {
      if (e === ABORT) return 130;
      this.term.write(`bash: ${e.message}\n`); return 2;
    } finally { if (top) this.term.onInt = null; }
  }
  async lex(src) {
    const toks = []; let w = null; let i = 0;
    const start = () => { if (!w) w = { v: '', g: false }; };
    const end = () => { if (w) { toks.push(w); w = null; } };
    while (i < src.length) {
      const c = src[i];
      if (c === ' ' || c === '\t' || c === '\n') { end(); i++; continue; }
      if (c === '|') { end(); toks.push({ op: '|' }); i++; continue; }
      if (src.startsWith('2>&1', i)) { end(); toks.push({ op: '2>&1' }); i += 4; continue; }
      if (src.startsWith('&>', i)) { end(); toks.push({ op: '&>' }); i += 2; continue; }
      if (!w && src.startsWith('2>>', i)) { toks.push({ op: '2>>' }); i += 3; continue; }
      if (!w && src.startsWith('2>', i)) { toks.push({ op: '2>' }); i += 2; continue; }
      if (src.startsWith('>>', i)) { end(); toks.push({ op: '>>' }); i += 2; continue; }
      if (c === '>') { end(); toks.push({ op: '>' }); i++; continue; }
      if (c === '<') { end(); toks.push({ op: '<' }); i++; continue; }
      if (c === "'") { start(); const j = src.indexOf("'", i + 1), e = j < 0 ? src.length : j; w.v += src.slice(i + 1, e); i = e + 1; continue; }
      if (c === '"') {
        start(); i++;
        while (i < src.length && src[i] !== '"') {
          if (src[i] === '\\' && /["\\$`]/.test(src[i + 1] || '')) { w.v += src[i + 1]; i += 2; continue; }
          if (src[i] === '$') { const r = await this.dollar(src, i); w.v += r.v; i = r.i; continue; }
          w.v += src[i++];
        }
        i++; continue;
      }
      if (c === '\\') { start(); w.v += src[i + 1] ?? ''; i += 2; continue; }
      if (c === '$') { start(); const r = await this.dollar(src, i); w.v += r.v; i = r.i; continue; }
      if (c === '~' && !w && (i + 1 === src.length || /[\/\s]/.test(src[i + 1]))) { start(); w.v += this.env.HOME; i++; continue; }
      if (c === '*' || c === '?') { start(); w.g = true; w.v += c; i++; continue; }
      start(); w.v += c; i++;
    }
    end();
    return toks;
  }
  async dollar(src, i) {
    const n = src[i + 1];
    if (n === '(') {
      let d = 1, j = i + 2, q = null;
      for (; j < src.length; j++) { const ch = src[j]; if (q) { if (ch === q) q = null; continue; } if (ch === '"' || ch === "'") { q = ch; continue; } if (ch === '(') d++; else if (ch === ')') { d--; if (!d) break; } }
      const inner = src.slice(i + 2, j);
      if (/^\(.*\)$/.test(inner)) { try { return { v: String(Math.trunc(calcEval(inner.slice(1, -1).replace(/\$?([A-Za-z_]\w*)/g, (_, k) => this.var(k) || '0')))), i: j + 1 }; } catch (_) { return { v: '0', i: j + 1 }; } }
      const out = await this.capture(inner); return { v: out.replace(/\n+$/, ''), i: j + 1 };
    }
    if (n === '{') { const j = src.indexOf('}', i); return { v: this.var(src.slice(i + 2, j)), i: j + 1 }; }
    if (n === '?') return { v: String(this.status), i: i + 2 };
    if (n === '$') return { v: String(this.pid), i: i + 2 };
    if (n === '#') return { v: String((this.args || []).length), i: i + 2 };
    if (n === '@' || n === '*') return { v: (this.args || []).join(' '), i: i + 2 };
    if (/\d/.test(n || '')) return { v: n === '0' ? 'bash' : ((this.args || [])[+n - 1] ?? ''), i: i + 2 };
    const m = /^[A-Za-z_]\w*/.exec(src.slice(i + 1));
    if (m) return { v: this.var(m[0]), i: i + 1 + m[0].length };
    return { v: '$', i: i + 1 };
  }
  var(k) {
    if (k === 'RANDOM') return String(Math.random() * 32768 | 0);
    if (k === 'PWD') return this.cwd;
    if (k === 'USER') return this.user;
    if (k === 'UID') return this.user === 'root' ? '0' : '1000';
    if (k === 'SECONDS') return String(Math.floor((Date.now() - (this.sys.boot || Date.now())) / 1000));
    if (k === 'USERNAME') return this.user;
    return this.env[k] ?? '';
  }
  async capture(line) { let buf = ''; await this.exec(line, { out: s => { buf += s; }, tty: false }); return stripAnsi(buf); }
  glob(pat) {
    const dirPart = pat.includes('/') ? pat.slice(0, pat.lastIndexOf('/') + 1) : '';
    const basePat = pat.slice(dirPart.length);
    if (/[*?]/.test(dirPart)) return [pat];
    let items; try { items = this.fs.list(VFS.norm(dirPart || '.', this.cwd)); } catch (_) { return [pat]; }
    const re = new RegExp('^' + basePat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
    const m = items.map(x => x.name).filter(n => re.test(n) && (!n.startsWith('.') || basePat.startsWith('.')));
    return m.length ? m.map(n => dirPart + n) : [pat];
  }
  parse(toks) {
    const cmds = []; let c = { argv: [], redir: [] };
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t.op === '|') { if (!c.argv.length) throw new Error('Syntaxfehler beim unerwarteten Symbol »|«'); cmds.push(c); c = { argv: [], redir: [] }; continue; }
      if (t.op === '2>&1') { c.redir.push({ op: '2>&1' }); continue; }
      if (t.op) {
        const nx = toks[++k]; if (!nx || nx.op) throw new Error('Syntaxfehler beim unerwarteten Symbol »newline«');
        if (t.op === '&>') { c.redir.push({ op: '>', file: nx.v }, { op: '2>&1' }); continue; }
        c.redir.push({ op: t.op, file: nx.v }); continue;
      }
      if (t.g) c.argv.push(...this.glob(t.v)); else c.argv.push(t.v);
    }
    cmds.push(c);
    return cmds;
  }
  async runPipe(cmds, ctx) {
    let input = null, status = 0;
    for (let k = 0; k < cmds.length; k++) {
      const c = cmds[k], last = k === cmds.length - 1;
      let buf = '';
      const outR = c.redir.filter(r => r.op === '>' || r.op === '>>');
      const errR = c.redir.filter(r => r.op === '2>' || r.op === '2>>');
      const errToOut = c.redir.some(r => r.op === '2>&1');
      const inR = c.redir.find(r => r.op === '<');
      if (inR) { try { input = this.readFile(inR.file); } catch (e) { this.term.write(`bash: ${inR.file}: ${e.message}\n`); status = 1; input = ''; continue; } }
      const toTerm = last && !outR.length;
      const out = toTerm ? ctx.out : s => { buf += s; };
      let ebuf = '';
      const io = {
        stdin: input, piped: input !== null, tty: toTerm && ctx.tty, sh: this,
        out, err: errR.length ? s => { ebuf += s; } : errToOut ? out : s => this.term.write(s)
      };
      status = await this.run(c.argv, io);
      for (const r of outR) { try { this.fs.write(this.abs(r.file), stripAnsi(buf), { append: r.op === '>>', user: this.user }); } catch (e) { this.term.write(`bash: ${r.file}: ${e.message}\n`); status = 1; } }
      for (const r of errR) { try { this.fs.write(this.abs(r.file), stripAnsi(ebuf), { append: r.op === '2>>', user: this.user }); } catch (e) { this.term.write(`bash: ${r.file}: ${e.message}\n`); } }
      input = outR.length ? '' : stripAnsi(buf);
      if (this.aborted) return 130;
    }
    return status;
  }
  cmdAvail(n) {
    if (!CMDS[n]) return false;
    const pk = Pkg.owner(n);
    if (pk && !Pkg.has(this.fs, pk)) return false;
    if (CMDS[n].gui && !this.sys.gui) return false;
    return true;
  }
  cmdNames() {
    const s = new Set(Object.keys(CMDS).filter(n => this.cmdAvail(n)));
    Object.keys(this.alias).forEach(a => s.add(a));
    for (const d of ['/usr/local/bin', this.env.HOME + '/.local/bin']) { try { this.fs.list(d).forEach(x => s.add(x.name)); } catch (_) {} }
    return [...s].sort();
  }
  async run(argv, io) {
    if (!argv.length) return 0;
    if (argv.length === 1 && /^[A-Za-z_]\w*=/.test(argv[0])) { const i = argv[0].indexOf('='); this.env[argv[0].slice(0, i)] = argv[0].slice(i + 1); return 0; }
    while (argv.length > 1 && /^[A-Za-z_]\w*=/.test(argv[0])) argv = argv.slice(1);
    let name = argv[0];
    if (this.alias[name] && !io.noAlias) { argv = [...this.alias[name].split(/\s+/).filter(Boolean), ...argv.slice(1)]; name = argv[0]; }
    if (name.includes('/')) return this.runPath(name, argv.slice(1), io);
    if (this.cmdAvail(name)) {
      try { const r = await CMDS[name].call(this, argv.slice(1), io, this); return typeof r === 'number' ? r : 0; }
      catch (e) { if (e === ABORT) return 130; io.err(`${name}: ${e.message}\n`); return 1; }
    }
    for (const d of this.env.PATH.split(':')) {
      const p = VFS.norm(name, d), n = this.fs.walk(p);
      if (n && n.t === 'f' && !n.d.startsWith('\x7fELF')) return this.runPath(p, argv.slice(1), io);
    }
    const pk = Pkg.owner(name);
    if (pk && PKGS[pk] && !(CMDS[name] && CMDS[name].gui && !this.sys.gui)) io.err(`Befehl '${name}' nicht gefunden, kann aber installiert werden mit:\n${this.user === 'root' ? '' : 'sudo '}apt install ${pk}\n`);
    else io.err(`${name}: Befehl nicht gefunden\n`);
    return 127;
  }
  async runPath(p, args, io) {
    const a = this.abs(p), n = this.fs.walk(a);
    if (!n) { io.err(`bash: ${p}: Datei oder Verzeichnis nicht gefunden\n`); return 127; }
    if (n.t === 'd') { io.err(`bash: ${p}: Ist ein Verzeichnis\n`); return 126; }
    if (!(this.user === 'root' ? /x/.test(n.p) : n.p[2] === 'x' || n.p[8] === 'x')) { io.err(`bash: ${p}: Keine Berechtigung\n`); return 126; }
    if (n.d.startsWith('\x7fELF')) { const b = VFS.base(a); if (this.cmdAvail(b)) return this.run([b, ...args], { ...io, noAlias: true }); io.err(`bash: ${p}: Kann die Binärdatei nicht ausführen: Fehler im Format der Programmdatei\n`); return 126; }
    if (n.d.startsWith('MZ')) { io.err(`bash: ${p}: Kann die Binärdatei nicht ausführen: Fehler im Format der Programmdatei\n${C.dim}Tipp: Windows-Programme starten mit »wine ${p}«${C.r}\n`); return 126; }
    return this.script(n.d, args, io);
  }
  async script(text, args, io) {
    const saved = this.args; this.args = args;
    const ctx = { out: io.out, tty: io.tty };
    try {
      for (const raw of text.split('\n')) {
        const l = raw.trim(); if (!l || l.startsWith('#')) continue;
        if (l === 'exit' || l.startsWith('exit ')) { this.status = +(l.split(' ')[1] || 0); break; }
        await this.exec(l, ctx);
        if (this.aborted) break;
      }
    } finally { this.args = saved; }
    return this.status;
  }
  async wait(ms) { const end = Date.now() + ms; while (Date.now() < end) { if (this.aborted) throw ABORT; await sleep(Math.min(40, end - Date.now())); } if (this.aborted) throw ABORT; }
  async readStdin(io) {
    if (io.piped) return io.stdin;
    const lines = [];
    while (true) { const l = await this.term.readLine(''); if (l === null) throw ABORT; if (l === '\x04') break; lines.push(l); }
    return lines.length ? lines.join('\n') + '\n' : '';
  }
  complete(before) {
    const word = /(\S*)$/.exec(before)[1], pre = before.slice(0, before.length - word.length);
    const isCmd = !pre.trim() || /(\||;|&&|\|\||sudo|which|man|type)\s*$/.test(pre);
    let cands = [];
    if (isCmd && !word.includes('/')) cands = this.cmdNames().filter(n => n.startsWith(word)).map(n => n + ' ');
    else {
      const wexp = word.startsWith('~') ? this.env.HOME + word.slice(1) : word.replace(/\\ /g, ' ');
      const dirPart = wexp.includes('/') ? wexp.slice(0, wexp.lastIndexOf('/') + 1) : '';
      const basePart = wexp.slice(dirPart.length);
      const disp = word.includes('/') ? word.slice(0, word.lastIndexOf('/') + 1) : '';
      try {
        cands = this.fs.list(VFS.norm(dirPart || '.', this.cwd))
          .filter(x => x.name.startsWith(basePart) && (basePart.startsWith('.') || !x.name.startsWith('.')))
          .map(x => disp + x.name.replace(/ /g, '\\ ') + (this.fs.isDir(VFS.norm(dirPart + x.name, this.cwd)) ? '/' : ' '));
      } catch (_) {}
    }
    if (!cands.length) return {};
    if (cands.length === 1) return { replace: pre + cands[0] };
    const common = cands.reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); });
    if (common.length > word.length) return { replace: pre + common };
    const dl = word.includes('/') ? word.lastIndexOf('/') + 1 : 0;
    return { list: cands.map(c => c.slice(dl).replace(/ $/, '').replace(/\\ /g, ' ')) };
  }
}

/* ===================== Hilfsfunktionen für Befehle ===================== */
function opts(args) {
  const f = {}, a = []; let end = false;
  for (const x of args) {
    if (!end && x === '--') { end = true; continue; }
    if (!end && x.startsWith('--') && x.length > 2) { const i = x.indexOf('='); if (i > 0) f[x.slice(2, i)] = x.slice(i + 1); else f[x.slice(2)] = true; }
    else if (!end && x.startsWith('-') && x.length > 1 && !/^-\d/.test(x)) { for (const ch of x.slice(1)) f[ch] = true; }
    else a.push(x);
  }
  return { f, a };
}
function takeN(args, def = 10) {
  let n = def; const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-n' || args[i] === '-c') n = parseInt(args[++i], 10);
    else if (/^-n\d+$/.test(args[i])) n = parseInt(args[i].slice(2), 10);
    else if (/^-\d+$/.test(args[i])) n = parseInt(args[i].slice(1), 10);
    else rest.push(args[i]);
  }
  return { n: isNaN(n) ? def : n, rest };
}
async function inputs(sh, io, files, name) {
  if (!files.length) return [{ name: '-', text: await sh.readStdin(io) }];
  const out = [];
  for (const f of files) {
    if (f === '-') { out.push({ name: '-', text: io.stdin ?? '' }); continue; }
    try { out.push({ name: f, text: sh.readFile(f) }); } catch (e) { io.err(`${name}: ${f}: ${e.message}\n`); io.fail = true; }
  }
  return out;
}
const lines = t => { const l = t.split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
function lsColor(name, n, sh, abs) {
  if (!n) return name;
  if (n.t === 'l') return C.BC + name + C.r;
  if (n.t === 'd') return (n.o === '*' && n.p.endsWith('t') ? '\x1b[30;42m' : C.BB) + name + C.r;
  if (/\.(png|jpe?g|gif|svg|webp|bmp)$/i.test(name)) return C.BM + name + C.r;
  if (/\.(iso|zip|tar|gz|xz|deb|qcow2|7z)$/i.test(name)) return C.BR + name + C.r;
  if (n.p && n.p[2] === 'x') return C.BG + name + C.r;
  return name;
}
function lsDate(t) { const d = new Date(t), old = Date.now() - t > 182 * 864e5; return `${MON[d.getMonth()]} ${String(d.getDate()).padStart(2)} ${old ? ' ' + d.getFullYear() : p2(d.getHours()) + ':' + p2(d.getMinutes())}`; }
function fileType(name, n) {
  if (!n) return 'kann nicht geöffnet werden';
  if (n.t === 'd') return 'directory';
  if (n.t === 'l') return `symbolic link to ${n.to}`;
  const d = n.d || '';
  if (d.startsWith('\x7fELF')) return 'ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, interpreter /lib64/ld-linux-x86-64.so.2, stripped';
  if (d.startsWith('MZ')) return 'PE32+ executable (GUI) x86-64, for MS Windows, 7 sections';
  if (d.startsWith('QFI')) return 'QEMU QCOW2 Image (v3), 68719476736 bytes (Disk-Image einer virtuellen Maschine)';
  if (d.startsWith('CD001')) return 'ISO 9660 CD-ROM filesystem data (DOS/MBR boot sector) \'BOOTMEDIUM\' (bootable)';
  if (d.startsWith('data:image/png')) return 'PNG image data, 8-bit/color RGBA, non-interlaced';
  if (d.startsWith('data:image/jpeg')) return 'JPEG image data, JFIF standard 1.01';
  if (/^<svg|^<\?xml/.test(d)) return 'SVG Scalable Vector Graphics image';
  if (d.startsWith('#!/bin/bash') || d.startsWith('#!/bin/sh')) return 'Bourne-Again shell script, UTF-8 Unicode text executable';
  if (!d.length) return 'empty';
  if (/\r\n/.test(d)) return 'ASCII text, with CRLF line terminators';
  return /[^\x00-\x7f]/.test(d) ? 'UTF-8 Unicode text' : 'ASCII text';
}
function hashHex(s, len) {
  let out = ''; let hv = 2166136261 >>> 0;
  for (let r = 0; out.length < len; r++) { for (let i = 0; i < s.length; i++) { hv ^= s.charCodeAt(i) + r; hv = Math.imul(hv, 16777619) >>> 0; } out += hv.toString(16).padStart(8, '0'); }
  return out.slice(0, len);
}
const b64e = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64d = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
function uptimeStr(boot) {
  const s = Math.floor((Date.now() - boot) / 1000), m = Math.floor(s / 60), hh = Math.floor(m / 60);
  return hh ? `${hh}:${p2(m % 60)}` : `${m} min`;
}
function memStats(sys) {
  const total = sys.ramMB || 15688;
  const used = Math.min(total - 400, 1450 + (sys.procs ? sys.procs.list.reduce((a, p) => a + (p.mem || 0), 0) : 300));
  const cache = Math.round(total * 0.22), free = Math.max(200, total - used - cache);
  return { total, used, cache, free, avail: total - used, shared: 412 };
}
function procRows(sys) {
  return (sys.procs ? sys.procs.list : []).map(p => ({ ...p, cpuNow: sys.procs.load(p) }));
}

const COW = (msg, think) => {
  const ls = []; const words = msg.split(/\s+/); let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > 38) { ls.push(cur.trim()); cur = w; } else cur += ' ' + w; }
  if (cur.trim()) ls.push(cur.trim());
  if (!ls.length) ls.push('');
  const wd = Math.max(...ls.map(l => l.length));
  const b = think ? ['(', ')', '(', ')', '(', ')'] : ls.length === 1 ? ['<', '>'] : ['/', '\\', '|', '|', '\\', '/'];
  let out = ' ' + '_'.repeat(wd + 2) + '\n';
  ls.forEach((l, i) => {
    let a, z;
    if (ls.length === 1) { a = b[0]; z = b[1]; }
    else if (i === 0) { a = b[0]; z = b[1]; } else if (i === ls.length - 1) { a = b[4]; z = b[5]; } else { a = b[2]; z = b[3]; }
    out += `${a} ${l.padEnd(wd)} ${z}\n`;
  });
  const t = think ? 'o' : '\\';
  return out + ' ' + '-'.repeat(wd + 2) + `\n        ${t}   ^__^\n         ${t}  (oo)\\_______\n            (__)\\       )\\/\\\n                ||----w |\n                ||     ||\n`;
};
/* 5x5-Blockschrift für figlet */
const FONT = { A: '0e1111f1111', B: '1e111e111e', C: '0f1010100f', D: '1e1111111e', E: '1f101e101f', F: '1f101e1010', G: '0f10171111f', H: '11111f1111', I: '0e0404040e', J: '0101010111e', K: '1112141a11', L: '101010101f', M: '111b151111', N: '1119151311', O: '0e1111110e', P: '1e111e1010', Q: '0e11151209', R: '1e111e1211', S: '0f100e011e', T: '1f04040404', U: '111111110e', V: '1111110a04', W: '1111151b11', X: '110a040a11', Y: '110a040404', Z: '1f0204081f', '0': '0e13151910e', '1': '040c04040e', '2': '1e010e101f', '3': '1e010e011e', '4': '11111f0101', '5': '1f101e011e', '6': '0e101e110e', '7': '1f02040808', '8': '0e110e110e', '9': '0e110f010e', ' ': '0000000000', '!': '0404040004', '?': '0e01060004', '.': '0000000004', '-': '00000e0000', ':': '0004000400', 'Ä': '0a0e111f11', 'Ö': '0a0e11110e', 'Ü': '0a1111110e' };
function figlet(txt) {
  const rows = ['', '', '', '', ''];
  for (const ch of txt.toUpperCase()) {
    let code = FONT[ch] || FONT['?']; code = code.slice(-10);
    for (let r = 0; r < 5; r++) { const v = parseInt(code.slice(r * 2, r * 2 + 2), 16); let s = ''; for (let b = 4; b >= 0; b--) s += v & (1 << b) ? '█' : ' '; rows[r] += s + ' '; }
  }
  return rows.map(r => r.replace(/\s+$/, '')).join('\n') + '\n';
}
const FORTUNES = [
  'Wer A sagt, muss nicht B sagen. Er kann auch erkennen, dass A falsch war.',
  'Ein Backup, das nie getestet wurde, ist nur ein Gerücht.',
  'Es gibt 10 Arten von Menschen: die, die Binär verstehen, und die anderen.',
  'Geduld ist die Kunst, nur langsam wütend zu werden.',
  'Der frühe Vogel kann mich mal. — Unbekannter Nachtmensch',
  'rm -rf ist kein Aufräumen, sondern ein Neuanfang.',
  'Erst denken, dann tippen. Dann noch mal denken.',
  'Man soll den Tag nicht vor dem Abend loben – und den Code nicht vor den Tests.',
  'Wer im Glashaus sitzt, sollte nicht mit Steinen werfen. Und keine Server betreiben.',
  'Das Leben ist zu kurz für schlechten Kaffee und lange Kompilierzeiten.',
  'Ordnung ist das halbe Leben. Ich lebe in der anderen Hälfte.'
];
const LOGO = [
  '        ▲        ', '       ╱│╲       ', '      ╱ │ ╲      ', '     ╱  │  ╲     ', '    ╱   │   ╲    ', '   ╱    │    ╲   ',
  '  ╱     │     ╲  ', ' ╱______│______╲ ', ' ╲             ╱ ', '  ╲___________╱  ', '  ~~   ~~   ~~   '
];
const MAN = {
  ls: 'ls [OPTION]... [DATEI]...\n  Listet Verzeichnisinhalte auf.\n  -a  auch versteckte Einträge   -l  ausführliches Format\n  -h  menschenlesbare Größen     -1  ein Eintrag pro Zeile',
  cd: 'cd [VERZEICHNIS]\n  Wechselt das Arbeitsverzeichnis. Ohne Argument: Persönlicher Ordner. "cd -" springt zurück.',
  grep: 'grep [-i] [-v] [-n] [-c] [-r] MUSTER [DATEI]...\n  Durchsucht Text nach einem regulären Ausdruck.',
  apt: 'apt BEFEHL [PAKET]\n  update | upgrade | install | remove | search | show | list [--installed]\n  Verwaltet Softwarepakete (braucht sudo für Änderungen).',
  sudo: 'sudo BEFEHL\n  Führt BEFEHL als root aus. Standardpasswort: vela (ändern mit "passwd").\n  sudo -i  öffnet eine root-Shell.',
  wine: 'wine PROGRAMM [ARGUMENTE]\n  Führt Windows-Programme unter Linux aus.\n  Mitgeliefert: notepad, cmd, explorer, calc, mspaint, taskmgr, winver, winemine, winecfg\n  Laufwerk C: = ~/.wine/drive_c, Laufwerk Z: = Linux-Wurzel /',
  nano: 'nano [DATEI]\n  Einfacher Texteditor. ^O speichert, ^X beendet, ^K schneidet eine Zeile aus.',
  chmod: 'chmod MODUS DATEI\n  Ändert Zugriffsrechte, z. B. chmod +x skript.sh oder chmod 644 datei',
  kill: 'kill [-9] PID...\n  Sendet ein Signal an Prozesse. Fenster lassen sich so beenden (siehe ps aux).',
  find: 'find [PFAD] [-name MUSTER] [-type f|d]\n  Sucht Dateien rekursiv.',
  mount: 'mount [GERÄT EINHÄNGEPUNKT]\n  Ohne Argumente: zeigt eingehängte Dateisysteme. sudo mount -a hängt alles aus /etc/fstab ein.',
  boxes: 'boxes\n  Öffnet die Verwaltung virtueller Maschinen (Windows-11-VM, Server-VM).'
};

/* ===================== Befehle ===================== */
const CMDS = {
  /* --- Builtins --- */
  async cd(args, io, sh) {
    let t = args[0];
    if (!t || t === '~') t = sh.env.HOME;
    if (t === '-') { t = sh.env.OLDPWD; io.out(t + '\n'); }
    const a = sh.abs(t), n = sh.fs.walk(a);
    if (!n) { io.err(`bash: cd: ${args[0]}: Datei oder Verzeichnis nicht gefunden\n`); return 1; }
    if (n.t !== 'd') { io.err(`bash: cd: ${args[0]}: Ist kein Verzeichnis\n`); return 1; }
    if (!sh.canX(n)) { io.err(`bash: cd: ${args[0]}: Keine Berechtigung\n`); return 1; }
    sh.env.OLDPWD = sh.cwd; sh.cwd = a; sh.env.PWD = a;
  },
  async pwd(a, io, sh) { io.out(sh.cwd + '\n'); },
  async echo(args, io) {
    let nl = true, e = false;
    while (args[0] && /^-[neE]+$/.test(args[0])) { if (args[0].includes('n')) nl = false; if (args[0].includes('e')) e = true; args = args.slice(1); }
    let s = args.join(' ');
    if (e) s = s.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\e|\\033|\\x1b/g, '\x1b').replace(/\\\\/g, '\\');
    io.out(s + (nl ? '\n' : ''));
  },
  async printf(args, io) {
    if (!args.length) { io.err('printf: Aufruf: printf FORMAT [ARGUMENTE]\n'); return 1; }
    let i = 1; const f = args[0].replace(/\\n/g, '\n').replace(/\\t/g, '\t');
    io.out(f.replace(/%(-?\d*)(\.\d+)?([sdfx%])/g, (m, w, pr, t) => {
      if (t === '%') return '%'; let v = args[i++] ?? '';
      if (t === 'd') v = String(parseInt(v, 10) || 0); else if (t === 'f') v = (parseFloat(v) || 0).toFixed(pr ? +pr.slice(1) : 6); else if (t === 'x') v = (parseInt(v, 10) || 0).toString(16);
      const wn = Math.abs(+w || 0); return w.startsWith('-') ? v.padEnd(wn) : v.padStart(wn);
    }));
  },
  async export(args, io, sh) { if (!args.length) { Object.entries(sh.env).forEach(([k, v]) => io.out(`declare -x ${k}="${v}"\n`)); return; } for (const a of args) { const i = a.indexOf('='); if (i > 0) sh.env[a.slice(0, i)] = a.slice(i + 1); } },
  async unset(args, io, sh) { args.forEach(a => delete sh.env[a]); },
  async alias(args, io, sh) {
    if (!args.length) { Object.entries(sh.alias).forEach(([k, v]) => io.out(`alias ${k}='${v}'\n`)); return; }
    for (const a of args) { const i = a.indexOf('='); if (i > 0) sh.alias[a.slice(0, i)] = a.slice(i + 1); else if (sh.alias[a]) io.out(`alias ${a}='${sh.alias[a]}'\n`); else { io.err(`bash: alias: ${a}: nicht gefunden\n`); return 1; } }
  },
  async unalias(args, io, sh) { args.forEach(a => delete sh.alias[a]); },
  async history(args, io, sh) { if (args[0] === '-c') { sh.hist.length = 0; sh.saveHist(); return; } const start = Math.max(0, sh.hist.length - (parseInt(args[0], 10) || 1000)); sh.hist.slice(start).forEach((l, i) => io.out(`${String(start + i + 1).padStart(5)}  ${l}\n`)); },
  async clear(a, io, sh) { if (io.tty) sh.term.clear(); else io.out('\x1b[H\x1b[2J'); },
  async reset(a, io, sh) { sh.term.clear(); },
  async exit(a, io, sh) { sh.exit(); },
  async logout(a, io, sh) { sh.exit(); },
  async source(args, io, sh) { if (!args[0]) { io.err('bash: source: Dateiname als Argument erforderlich\n'); return 2; } const t = sh.readFile(args[0]); if (/bashrc/.test(args[0])) sh.loadRc(); return sh.script(t, args.slice(1), io); },
  async '.'(args, io, sh) { return CMDS.source(args, io, sh); },
  async bash(args, io, sh) { if (!args.length) { io.err(`${C.dim}(Du bist bereits in einer bash-Shell.)${C.r}\n`); return 0; } if (args[0] === '-c') return sh.exec(args.slice(1).join(' '), { out: io.out, tty: io.tty }); return sh.script(sh.readFile(args[0]), args.slice(1), io); },
  async sh(args, io, sh) { return CMDS.bash(args, io, sh); },
  async true() { return 0; },
  async false() { return 1; },
  async test(args) { return evalTest(args) ? 0 : 1; },
  async '['(args, io) { if (args[args.length - 1] !== ']') { io.err("bash: [: fehlendes »]«\n"); return 2; } return evalTest(args.slice(0, -1)) ? 0 : 1; },
  async read(args, io, sh) { let p = ''; const a = [...args]; const i = a.indexOf('-p'); if (i >= 0) { p = a[i + 1]; a.splice(i, 2); } const v = io.piped ? lines(io.stdin)[0] || '' : await sh.term.readLine(p); if (v === null) throw ABORT; sh.env[a[0] || 'REPLY'] = v === '\x04' ? '' : v; },
  async sleep(args, io, sh) { const s = parseFloat(args[0]); if (isNaN(s)) { io.err('sleep: fehlender Operand\n'); return 1; } await sh.wait(s * 1000); },
  async type(args, io, sh) { for (const a of args) { if (sh.alias[a]) io.out(`${a} ist ein Alias von »${sh.alias[a]}«\n`); else if (['cd', 'echo', 'export', 'alias', 'history', 'exit', 'source', 'pwd', 'read', 'type'].includes(a)) io.out(`${a} ist eine von der Shell mitgelieferte Funktion.\n`); else if (sh.cmdAvail(a)) io.out(`${a} ist /usr/bin/${a}\n`); else { io.err(`bash: type: ${a}: nicht gefunden\n`); return 1; } } },
  async which(args, io, sh) { let r = 0; for (const a of args) { if (sh.cmdAvail(a)) io.out(`/usr/bin/${a}\n`); else r = 1; } return r; },
  async whereis(args, io, sh) { for (const a of args) io.out(`${a}:${sh.cmdAvail(a) ? ` /usr/bin/${a} /usr/share/man/man1/${a}.1.gz` : ''}\n`); },
  async help(a, io) {
    io.out(`${C.b}GNU bash, Version 5.2.21(1)-release (x86_64-pc-linux-gnu)${C.r}
Wichtige Befehle in Vela Linux:

  ${C.BB}Dateien${C.r}     ls cd pwd cat less touch mkdir rm cp mv ln find tree du file stat chmod
  ${C.BB}Text${C.r}        echo grep head tail wc sort uniq cut tr rev nl diff nano base64 sha256sum
  ${C.BB}System${C.r}      ps top htop kill free df lsblk mount uname uptime neofetch dmesg systemctl
  ${C.BB}Benutzer${C.r}    whoami id sudo su passwd who history alias export env
  ${C.BB}Netzwerk${C.r}    ip ifconfig ping curl wget hostname
  ${C.BB}Software${C.r}    apt update | apt install <paket> | apt remove <paket> | apt search <wort>
  ${C.BB}Windows${C.r}     wine notepad | wine cmd | wine explorer | winecfg | boxes (VM)
  ${C.BB}Programme${C.r}   files editor calc settings software monitor boxes xdg-open <datei>
  ${C.BB}Energie${C.r}     reboot  shutdown now  logout

Pipes (|), Umleitungen (> >> < 2>), Verkettung (; && ||), Variablen ($HOME),
$(befehl), Platzhalter (*.txt), Tab-Vervollständigung und ↑/↓-Verlauf funktionieren.
Mehr: man <befehl>
`);
  },
  async man(args, io) {
    if (!args[0]) { io.err('Welche Handbuchseite wollen Sie?\nZ. B. versuchen Sie »man man«.\n'); return 1; }
    const t = MAN[args[0]] || (CMDS[args[0]] ? `${args[0]} – Teil von Vela Linux.\n  Siehe "help" für eine Übersicht.` : null);
    if (!t) { io.err(`Kein Handbucheintrag für ${args[0]} vorhanden\n`); return 16; }
    io.out(`${C.b}${args[0].toUpperCase()}(1)                Vela-Handbuch                ${args[0].toUpperCase()}(1)${C.r}\n\n${C.b}ÜBERSICHT${C.r}\n  ${t.replace(/\n/g, '\n  ')}\n\n`);
  },

  /* --- Dateien --- */
  async ls(args, io, sh) {
    const { f, a } = opts(args);
    const targets = a.length ? a : ['.'];
    let st = 0; const blocks = [];
    const fileTargets = [], dirTargets = [];
    for (const t of targets) {
      const ab = sh.abs(t), n = sh.fs.walk(ab, { follow: !f.l || t.endsWith('/') || ab === sh.cwd });
      if (!n) { io.err(`ls: Zugriff auf '${t}' nicht möglich: Datei oder Verzeichnis nicht gefunden\n`); st = 2; continue; }
      if (n.t === 'd' && !f.d) dirTargets.push({ t, ab, n }); else fileTargets.push({ name: t, n, ab });
    }
    const fmt = (items) => {
      if (f.l) {
        const rows = items.map(({ name, n, ab }) => {
          const own = n.o === '*' ? USER : n.o;
          const sz = sh.fs.size(n);
          const links = n.t === 'd' ? 2 + Object.values(n.c || {}).filter(x => x.t === 'd').length : 1;
          return [(n.t === 'd' ? 'd' : n.t === 'l' ? 'l' : '-') + n.p, links, own, own, f.h ? hsize(sz) : sz, lsDate(n.m), lsColor(name, n, sh, ab) + (n.t === 'l' ? ' -> ' + n.to : '')];
        });
        const w = [0, 1, 2, 3, 4].map(i => Math.max(...rows.map(r => String(r[i]).length), 0));
        return rows.map(r => `${r[0]} ${pad(r[1], w[1], 1)} ${pad(r[2], w[2])} ${pad(r[3], w[3])} ${pad(r[4], w[4], 1)} ${r[5]} ${r[6]}`).join('\n');
      }
      const names = items.map(x => x.name);
      if (!io.tty || f['1']) return names.join('\n');
      return columns(names, sh.term.cols(), (nm, i) => lsColor(nm, items[i].n, sh, items[i].ab));
    };
    if (fileTargets.length) blocks.push(fmt(fileTargets));
    for (const { t, ab, n } of dirTargets) {
      if (!sh.canR(n)) { io.err(`ls: Öffnen von Verzeichnis '${t}' nicht möglich: Keine Berechtigung\n`); st = 2; continue; }
      let items = sh.fs.list(ab).map(x => ({ name: x.name, n: x.node || sh.fs.walk(VFS.norm(x.name, ab)), ab: VFS.norm(x.name, ab) }));
      if (!f.a && !f.A) items = items.filter(x => !x.name.startsWith('.'));
      if (f.a) items = [{ name: '.', n, ab }, { name: '..', n: sh.fs.walk(VFS.dir(ab)) || n, ab: VFS.dir(ab) }, ...items];
      if (f.t) items.sort((x, y) => (y.n?.m || 0) - (x.n?.m || 0));
      if (f.S) items.sort((x, y) => sh.fs.size(y.n) - sh.fs.size(x.n));
      if (f.r) items.reverse();
      let s = '';
      if (targets.length > 1) s += `${t}:\n`;
      if (f.l) s += `insgesamt ${items.reduce((acc, x) => acc + Math.ceil(sh.fs.size(x.n) / 4096) * 4, 0)}\n`;
      s += fmt(items);
      blocks.push(s.replace(/\n$/, ''));
    }
    const outS = blocks.filter(b => b !== '').join('\n\n');
    if (outS) io.out(outS + '\n');
    return st;
  },
  async dir(args, io, sh) { return CMDS.ls(args, { ...io, tty: false }, sh); },
  async cat(args, io, sh) {
    const { f, a } = opts(args); let n = 1;
    for (const x of await inputs(sh, io, a, 'cat')) {
      if (f.n) io.out(lines(x.text).map(l => `${String(n++).padStart(6)}\t${l}`).join('\n') + '\n');
      else io.out(x.text);
    }
    return io.fail ? 1 : 0;
  },
  async tac(args, io, sh) { for (const x of await inputs(sh, io, args, 'tac')) io.out(lines(x.text).reverse().join('\n') + '\n'); },
  async rev(args, io, sh) { for (const x of await inputs(sh, io, args, 'rev')) io.out(lines(x.text).map(l => [...l].reverse().join('')).join('\n') + '\n'); },
  async nl(args, io, sh) { let n = 1; for (const x of await inputs(sh, io, args, 'nl')) io.out(lines(x.text).map(l => l.trim() ? `${String(n++).padStart(6)}\t${l}` : '').join('\n') + '\n'); },
  async less(args, io, sh) { return CMDS.cat(args, io, sh); },
  async more(args, io, sh) { return CMDS.cat(args, io, sh); },
  async touch(args, io, sh) {
    const { a } = opts(args); if (!a.length) { io.err('touch: Fehlender Dateioperand\n'); return 1; }
    let st = 0;
    for (const p of a) { const ab = sh.abs(p), n = sh.fs.walk(ab); try { if (n) { if (!sh.fs.canW(n, sh.user)) throw new FSErr('EACCES'); n.m = Date.now(); sh.fs.changed(); } else sh.fs.write(ab, '', { user: sh.user }); } catch (e) { io.err(`touch: '${p}' kann nicht berührt werden: ${e.message}\n`); st = 1; } }
    return st;
  },
  async mkdir(args, io, sh) {
    const { f, a } = opts(args); if (!a.length) { io.err('mkdir: Fehlender Operand\n'); return 1; }
    let st = 0;
    for (const p of a) { try { sh.fs.mkdir(sh.abs(p), { parents: f.p, user: sh.user }); if (f.v) io.out(`mkdir: Verzeichnis '${p}' angelegt\n`); } catch (e) { io.err(`mkdir: das Verzeichnis »${p}« kann nicht angelegt werden: ${e.message}\n`); st = 1; } }
    return st;
  },
  async rmdir(args, io, sh) { let st = 0; for (const p of opts(args).a) { try { const n = sh.fs.walk(sh.abs(p)); if (n && n.t !== 'd') throw new FSErr('ENOTDIR'); sh.fs.remove(sh.abs(p), { dirOk: true, user: sh.user }); } catch (e) { io.err(`rmdir: konnte '${p}' nicht entfernen: ${e.message}\n`); st = 1; } } return st; },
  async rm(args, io, sh) {
    const { f, a } = opts(args); const rec = f.r || f.R || f.recursive;
    if (!a.length) { if (!f.f) { io.err('rm: Fehlender Operand\n'); return 1; } return 0; }
    let st = 0;
    for (const p of a) {
      const ab = sh.abs(p);
      if (ab === '/' && rec) {
        if (!f['no-preserve-root']) { io.err("rm: es ist gefährlich, rekursiv auf »/« zu arbeiten\nrm: benutzen Sie --no-preserve-root, um diese Schutzmaßnahme zu umgehen\n"); st = 1; continue; }
        if (sh.user !== 'root') { io.err("rm: das Entfernen von '/' ist nicht möglich: Keine Berechtigung\n"); st = 1; continue; }
        for (const x of sh.fs.list('/')) { if (['proc', 'dev', 'mnt'].includes(x.name)) continue; try { sh.fs.remove('/' + x.name, { recursive: true, user: 'root' }); } catch (_) {} }
        sh.sys.wiped && sh.sys.wiped();
        io.err(`rm: das Entfernen von '/proc' ist nicht möglich: Das Gerät oder die Ressource ist belegt\n`);
        continue;
      }
      try {
        const n = sh.fs.walk(ab, { follow: false });
        if (!n) { if (!f.f) { io.err(`rm: das Entfernen von '${p}' ist nicht möglich: Datei oder Verzeichnis nicht gefunden\n`); st = 1; } continue; }
        if (n.t === 'd' && !rec) { io.err(`rm: das Entfernen von '${p}' ist nicht möglich: Ist ein Verzeichnis\n`); st = 1; continue; }
        if (f.i) { const ans = await sh.term.readLine(`rm: ${n.t === 'd' ? 'Verzeichnis' : 'reguläre Datei'} '${p}' entfernen? `); if (!/^[jy]/i.test(ans || '')) continue; }
        sh.fs.remove(ab, { recursive: rec, user: sh.user });
        if (f.v) io.out(`'${p}' wurde entfernt\n`);
      } catch (e) { io.err(`rm: das Entfernen von '${p}' ist nicht möglich: ${e.message}\n`); st = 1; }
    }
    return st;
  },
  async cp(args, io, sh) {
    const { f, a } = opts(args);
    if (a.length < 2) { io.err(a.length ? `cp: Fehlende Zieldatei nach '${a[0]}'\n` : 'cp: Fehlender Dateioperand\n'); return 1; }
    const dst = a.pop(); let st = 0;
    if (a.length > 1 && !sh.fs.isDir(sh.abs(dst))) { io.err(`cp: Ziel '${dst}' ist kein Verzeichnis\n`); return 1; }
    for (const s of a) {
      const n = sh.fs.walk(sh.abs(s));
      if (n && n.t === 'd' && !(f.r || f.R || f.a)) { io.err(`cp: -r nicht angegeben; Verzeichnis '${s}' wird ausgelassen\n`); st = 1; continue; }
      try { const t = sh.fs.copy(sh.abs(s), sh.abs(dst), { recursive: f.r || f.R || f.a, user: sh.user }); if (f.v) io.out(`'${s}' -> '${t}'\n`); }
      catch (e) { io.err(`cp: '${s}' kann nicht kopiert werden: ${e.message}\n`); st = 1; }
    }
    return st;
  },
  async mv(args, io, sh) {
    const { f, a } = opts(args);
    if (a.length < 2) { io.err('cp: Fehlender Dateioperand\n'.replace('cp', 'mv')); return 1; }
    const dst = a.pop(); let st = 0;
    for (const s of a) { try { const t = sh.fs.move(sh.abs(s), sh.abs(dst), { user: sh.user }); if (f.v) io.out(`umbenannt '${s}' -> '${t}'\n`); } catch (e) { io.err(`mv: '${s}' kann nicht nach '${dst}' verschoben werden: ${e.message}\n`); st = 1; } }
    return st;
  },
  async ln(args, io, sh) {
    const { f, a } = opts(args);
    if (!f.s) { io.err('ln: harte Verknüpfungen werden in diesem Dateisystem nicht unterstützt – nutzen Sie ln -s\n'); return 1; }
    if (a.length < 1) { io.err('ln: Fehlender Dateioperand\n'); return 1; }
    const target = a[0]; let link = a[1] || VFS.base(target);
    if (sh.fs.isDir(sh.abs(link))) link = VFS.norm(VFS.base(target), sh.abs(link));
    try { sh.fs.symlink(target, sh.abs(link), { user: sh.user }); } catch (e) { io.err(`ln: Fehler beim Anlegen der symbolischen Verknüpfung '${link}': ${e.message}\n`); return 1; }
  },
  async chmod(args, io, sh) {
    const a = args.filter(x => x !== '-R' && x !== '-v');
    if (a.length < 2) { io.err('chmod: Fehlender Operand\n'); return 1; }
    let st = 0;
    for (const p of a.slice(1)) { try { sh.fs.chmod(sh.abs(p), a[0], { user: sh.user }); } catch (e) { io.err(`chmod: Zugriffsrechte von '${p}' werden geändert: ${e.message}\n`); st = 1; } }
    return st;
  },
  async chown(args, io, sh) {
    const a = args.filter(x => !x.startsWith('-'));
    if (a.length < 2) { io.err('chown: Fehlender Operand\n'); return 1; }
    let st = 0;
    for (const p of a.slice(1)) { try { sh.fs.chown(sh.abs(p), a[0].split(':')[0], { user: sh.user }); } catch (e) { io.err(`chown: Ändern des Eigentümers von '${p}': ${e.code === 'EACCES' ? 'Die Operation ist nicht erlaubt' : e.message}\n`); st = 1; } }
    return st;
  },
  async head(args, io, sh) { const { n, rest } = takeN(args); for (const x of await inputs(sh, io, rest, 'head')) { if (rest.length > 1) io.out(`==> ${x.name} <==\n`); io.out(lines(x.text).slice(0, n).join('\n') + '\n'); } },
  async tail(args, io, sh) { const { n, rest } = takeN(args.filter(a => a !== '-f')); for (const x of await inputs(sh, io, rest, 'tail')) { if (rest.length > 1) io.out(`==> ${x.name} <==\n`); const l = lines(x.text); io.out(l.slice(Math.max(0, l.length - n)).join('\n') + (l.length ? '\n' : '')); } },
  async wc(args, io, sh) {
    const { f, a } = opts(args); const all = !f.l && !f.w && !f.c && !f.m; const tot = [0, 0, 0];
    const xs = await inputs(sh, io, a, 'wc');
    for (const x of xs) {
      const v = [lines(x.text).length + (x.text && !x.text.endsWith('\n') ? 0 : 0), (x.text.match(/\S+/g) || []).length, new Blob([x.text]).size];
      v[0] = (x.text.match(/\n/g) || []).length;
      v.forEach((y, i) => tot[i] += y);
      const parts = []; if (all || f.l) parts.push(v[0]); if (all || f.w) parts.push(v[1]); if (all || f.c || f.m) parts.push(v[2]);
      io.out(parts.map(p => String(p).padStart(xs.length > 1 || all ? 7 : 1)).join(' ') + (x.name !== '-' ? ' ' + x.name : '') + '\n');
    }
    if (xs.length > 1) io.out(tot.map(p => String(p).padStart(7)).join(' ') + ' insgesamt\n');
  },
  async grep(args, io, sh) {
    const { f, a } = opts(args);
    if (!a.length) { io.err('Aufruf: grep [OPTION]… MUSTER [DATEI]…\n„grep --help“ gibt weitere Informationen.\n'); return 2; }
    const pat = a.shift(); let re;
    try { re = new RegExp(f.F ? pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pat, f.i ? 'gi' : 'g'); } catch (_) { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), f.i ? 'gi' : 'g'); }
    let files = a.map(x => ({ name: x }));
    if (f.r || f.R) {
      const out = []; const walk = (p, disp) => { const n = sh.fs.walk(sh.abs(p)); if (!n) return; if (n.t === 'd') { for (const c of sh.fs.list(sh.abs(p))) walk(VFS.norm(c.name, sh.abs(p)), (disp === '.' ? '' : disp + '/') + c.name); } else if (!n.d.startsWith('\x7fELF') && !n.d.startsWith('data:')) out.push({ name: disp, abs: sh.abs(p) }); };
      (a.length ? a : ['.']).forEach(x => walk(x, x)); files = out;
    }
    const multi = files.length > 1 || f.r || f.R; let found = 0;
    const src = files.length ? [] : await inputs(sh, io, [], 'grep');
    for (const fl of files) { try { src.push({ name: fl.name, text: fl.abs ? sh.fs.read(fl.abs) : sh.readFile(fl.name) }); } catch (e) { io.err(`grep: ${fl.name}: ${e.message}\n`); } }
    for (const x of src) {
      let cnt = 0;
      lines(x.text).forEach((l, i) => {
        re.lastIndex = 0; const hit = re.test(l);
        if (hit === !f.v) {
          cnt++; found++;
          if (f.c || f.l) return;
          re.lastIndex = 0;
          const shown = io.tty && !f.v ? l.replace(re, m => `${C.BR}${m}${C.r}`) : l;
          io.out(`${multi ? (io.tty ? C.mag + x.name + C.cyn + ':' + C.r : x.name + ':') : ''}${f.n ? (io.tty ? C.grn + (i + 1) + C.cyn + ':' + C.r : (i + 1) + ':') : ''}${shown}\n`);
        }
      });
      if (f.c) io.out(`${multi ? x.name + ':' : ''}${cnt}\n`);
      if (f.l && cnt) io.out(x.name + '\n');
    }
    return found ? 0 : 1;
  },
  async sort(args, io, sh) {
    const { f, a } = opts(args); let l = [];
    for (const x of await inputs(sh, io, a, 'sort')) l.push(...lines(x.text));
    l.sort(f.n ? (x, y) => parseFloat(x) - parseFloat(y) : (x, y) => x.localeCompare(y, 'de'));
    if (f.r) l.reverse(); if (f.u) l = [...new Set(l)];
    if (l.length) io.out(l.join('\n') + '\n');
  },
  async uniq(args, io, sh) {
    const { f, a } = opts(args); const out = [];
    for (const x of await inputs(sh, io, a, 'uniq')) for (const l of lines(x.text)) { const last = out[out.length - 1]; if (last && last.l === l) last.n++; else out.push({ l, n: 1 }); }
    io.out(out.filter(o => !f.d || o.n > 1).map(o => f.c ? `${String(o.n).padStart(7)} ${o.l}` : o.l).join('\n') + (out.length ? '\n' : ''));
  },
  async cut(args, io, sh) {
    let d = '\t', fl = null, ch = null; const files = [];
    for (let i = 0; i < args.length; i++) { const x = args[i]; if (x === '-d') d = args[++i]; else if (x.startsWith('-d')) d = x.slice(2); else if (x === '-f') fl = args[++i]; else if (x.startsWith('-f')) fl = x.slice(2); else if (x === '-c') ch = args[++i]; else if (x.startsWith('-c')) ch = x.slice(2); else files.push(x); }
    const range = (spec, max) => { const s = new Set(); for (const p of spec.split(',')) { const [a1, b1] = p.split('-'); const from = a1 ? +a1 : 1, to = p.includes('-') ? (b1 ? +b1 : max) : from; for (let k = from; k <= to; k++) s.add(k); } return [...s].sort((x, y) => x - y); };
    if (!fl && !ch) { io.err('cut: Sie müssen eine Liste von Bytes, Zeichen oder Feldern angeben\n'); return 1; }
    for (const x of await inputs(sh, io, files, 'cut')) io.out(lines(x.text).map(l => { if (ch) return range(ch, l.length).map(k => l[k - 1] ?? '').join(''); const parts = l.split(d); if (parts.length === 1) return l; return range(fl, parts.length).map(k => parts[k - 1]).filter(v => v !== undefined).join(d); }).join('\n') + '\n');
  },
  async tr(args, io, sh) {
    const { f, a } = opts(args); const t = await sh.readStdin(io);
    const expand = s => (s || '').replace(/\[:upper:\]/g, 'A-Z').replace(/\[:lower:\]/g, 'a-z').replace(/\[:digit:\]/g, '0-9').replace(/(.)-(.)/g, (m, x, y) => { let r = ''; for (let c = x.charCodeAt(0); c <= y.charCodeAt(0); c++) r += String.fromCharCode(c); return r; }).replace(/\\n/g, '\n');
    const s1 = expand(a[0]), s2 = expand(a[1]);
    if (f.d) { io.out([...t].filter(c => !s1.includes(c)).join('')); return; }
    io.out([...t].map(c => { const i = s1.indexOf(c); return i < 0 ? c : (s2[Math.min(i, s2.length - 1)] ?? c); }).join(''));
  },
  async tee(args, io, sh) {
    const { f, a } = opts(args); const t = await sh.readStdin(io); io.out(t);
    for (const p of a) try { sh.fs.write(sh.abs(p), t, { user: sh.user, append: !!f.a }); } catch (e) { io.err(`tee: ${p}: ${e.message}\n`); io.fail = true; }
    return io.fail ? 1 : 0;
  },
  async sed(args, io, sh) {
    let quiet = false, inplace = false; const scripts = [], files = [];
    for (let i = 0; i < args.length; i++) { const x = args[i]; if (x === '-n') quiet = true; else if (x === '-i') inplace = true; else if (x === '-e') scripts.push(args[++i] || ''); else if (x === '-E' || x === '-r') continue; else if (!scripts.length && !x.startsWith('-')) scripts.push(x); else files.push(x); }
    if (!scripts.length) { io.err('sed: Aufruf: sed [-n] [-i] SKRIPT [DATEI…]\n'); return 1; }
    const cmds = [];
    for (const sc of scripts.join(';').split(/;(?![^/]*\/[^/]*$)/)) {
      const c = sc.trim(); if (!c) continue;
      let m = /^(\d+|\$)?(?:,(\d+|\$))?s(.)(.*?)\3(.*?)\3([gip0-9]*)$/.exec(c);
      if (m) { let re; try { re = new RegExp(m[4].replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/\\\+/g, '+'), m[6].includes('g') ? 'g' + (m[6].includes('i') ? 'i' : '') : (m[6].includes('i') ? 'i' : '')); } catch (e) { io.err(`sed: -e Ausdruck #1: ungültiger regulärer Ausdruck\n`); return 1; } cmds.push({ t: 's', a: m[1], b: m[2], re, rep: m[5].replace(/\\(\d)/g, '$$$1').replace(/&/g, '$$&'), p: m[6].includes('p') }); continue; }
      m = /^(\d+|\$)?(?:,(\d+|\$))?([dp])$/.exec(c);
      if (m) { cmds.push({ t: m[3], a: m[1], b: m[2] }); continue; }
      m = /^\/(.*)\/([dp])$/.exec(c);
      if (m) { cmds.push({ t: m[2], re: new RegExp(m[1]), match: true }); continue; }
      io.err(`sed: -e Ausdruck #1, Zeichen ${c.length}: unbekannter Befehl: »${c[0]}«\n`); return 1;
    }
    const run = text => {
      const L = lines(text), out = [];
      L.forEach((l, i) => {
        const n = i + 1, last = n === L.length; let del = false, extra = [];
        for (const c of cmds) {
          const num = v => v === '$' ? L.length : +v;
          const inR = c.match ? c.re.test(l) : !c.a || (c.b ? n >= num(c.a) && n <= num(c.b) : n === num(c.a) || (c.a === '$' && last));
          if (!inR) continue;
          if (c.t === 's') { const nl = l.replace(c.re, c.rep); if (nl !== l && c.p) extra.push(nl); l = nl; }
          if (c.t === 'd') { del = true; break; }
          if (c.t === 'p') extra.push(l);
        }
        if (!del && !quiet) out.push(l); out.push(...extra);
      });
      return out.length ? out.join('\n') + '\n' : '';
    };
    if (inplace) { for (const f of files) try { sh.fs.write(sh.abs(f), run(sh.readFile(f)), { user: sh.user }); } catch (e) { io.err(`sed: ${f}: ${e.message}\n`); return 4; } return 0; }
    for (const x of await inputs(sh, io, files, 'sed')) io.out(run(x.text));
  },
  async awk(args, io, sh) {
    let fs = /\s+/, prog = null; const files = [];
    for (let i = 0; i < args.length; i++) { const x = args[i]; if (x === '-F') fs = args[++i]; else if (x.startsWith('-F')) fs = x.slice(2); else if (prog === null) prog = x; else files.push(x); }
    if (prog === null) { io.err('awk: Aufruf: awk [-F Trenner] \'{print $1}\' [DATEI…]\n'); return 2; }
    const m = /^\s*(?:\/(.*)\/|NR\s*==\s*(\d+)|(NR\s*>\s*\d+))?\s*\{\s*print\s*(.*?)\s*;?\s*\}\s*$/.exec(prog);
    if (!m) { io.err(`awk: Syntaxfehler im Programm »${prog}« (unterstützt: [/Muster/] {print $1, $2 …})\n`); return 2; }
    const sep = typeof fs === 'string' ? (fs === ' ' ? /\s+/ : fs.length === 1 ? fs : new RegExp(fs)) : fs;
    const gt = m[3] ? +m[3].split('>')[1] : null;
    for (const x of await inputs(sh, io, files, 'awk')) lines(x.text).forEach((l, i) => {
      if (m[1] && !new RegExp(m[1]).test(l)) return; if (m[2] && i + 1 !== +m[2]) return; if (gt !== null && i + 1 <= gt) return;
      const F = (sep instanceof RegExp && sep.source === '\\s+' ? l.trim() : l).split(sep);
      const val = t => { t = t.trim(); if (t === '$0') return l; if (/^\$\d+$/.test(t)) return F[+t.slice(1) - 1] ?? ''; if (t === 'NF') return F.length; if (t === 'NR') return i + 1; if (t === '$NF') return F[F.length - 1]; const q = /^"(.*)"$/.exec(t); return q ? q[1] : t; };
      io.out((m[4] ? m[4].split(',').map(t => t.trim().split(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(val).join('')).join(' ') : l) + '\n');
    });
  },
  async seq(args, io) { const n = args.map(Number); let [a1, st, b] = n.length === 1 ? [1, 1, n[0]] : n.length === 2 ? [n[0], 1, n[1]] : n; const out = []; for (let x = a1; st > 0 ? x <= b : x >= b; x += st) { out.push(x); if (out.length > 100000) break; } io.out(out.join('\n') + '\n'); },
  async yes(args, io, sh) { const s = (args.join(' ') || 'y') + '\n'; if (!io.tty) { io.out(s.repeat(1000)); return; } for (let i = 0; i < 400; i++) { io.out(s.repeat(5)); await sh.wait(25); } },
  async basename(args, io) { if (!args[0]) { io.err('basename: Fehlender Operand\n'); return 1; } let b = VFS.base(args[0].replace(/\/+$/, '') || '/'); if (args[1] && b.endsWith(args[1])) b = b.slice(0, -args[1].length); io.out(b + '\n'); },
  async dirname(args, io) { if (!args[0]) { io.err('dirname: Fehlender Operand\n'); return 1; } const p = args[0].replace(/\/+$/, '') || '/', i = p.lastIndexOf('/'); io.out((i < 0 ? '.' : i === 0 ? '/' : p.slice(0, i)) + '\n'); },
  async realpath(args, io, sh) { for (const a of args.filter(x => !x.startsWith('-'))) io.out(sh.fs.realPath(sh.abs(a)) + '\n'); },
  async readlink(args, io, sh) { const { f, a } = opts(args); for (const p of a) { const n = sh.fs.walk(sh.abs(p), { follow: false }); if (f.f) io.out(sh.abs(p) + '\n'); else if (n && n.t === 'l') io.out(n.to + '\n'); else return 1; } },
  async stat(args, io, sh) {
    for (const p of opts(args).a) {
      const n = sh.fs.walk(sh.abs(p), { follow: false });
      if (!n) { io.err(`stat: Aufruf von stat für '${p}' nicht möglich: Datei oder Verzeichnis nicht gefunden\n`); return 1; }
      const own = n.o === '*' ? USER : n.o, uid = own === 'root' ? 0 : 1000;
      const oct = n.p.match(/.{3}/g).map(t => (t[0] === 'r' ? 4 : 0) + (t[1] === 'w' ? 2 : 0) + (/[xt]/.test(t[2]) ? 1 : 0)).join('');
      const d = new Date(n.m), ds = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}.000000000 +0100`;
      io.out(`  Datei: ${p}${n.t === 'l' ? ' -> ' + n.to : ''}\n  Größe: ${sh.fs.size(n)}\tBlöcke: ${Math.ceil(sh.fs.size(n) / 512)}\tEA Block: 4096   ${n.t === 'd' ? 'Verzeichnis' : n.t === 'l' ? 'symbolische Verknüpfung' : 'reguläre Datei'}\nGerät: 259,2\tInode: ${parseInt(hashHex(sh.abs(p), 6), 16)}\tVerknüpfungen: 1\nZugriff: (0${oct}/${n.t === 'd' ? 'd' : n.t === 'l' ? 'l' : '-'}${n.p})  Uid: (${String(uid).padStart(5)}/${own.padStart(8)})   Gid: (${String(uid).padStart(5)}/${own.padStart(8)})\nZugriff    : ${ds}\nModifiziert: ${ds}\nGeändert   : ${ds}\n Geburt    : -\n`);
    }
  },
  async file(args, io, sh) { for (const p of opts(args).a) io.out(`${p}: ${fileType(p, sh.fs.walk(sh.abs(p), { follow: false }))}\n`); },
  async find(args, io, sh) {
    let start = '.', name = null, iname = null, type = null, maxd = Infinity; const rest = [...args];
    if (rest[0] && !rest[0].startsWith('-')) start = rest.shift();
    for (let i = 0; i < rest.length; i++) { if (rest[i] === '-name') name = rest[++i]; else if (rest[i] === '-iname') iname = rest[++i]; else if (rest[i] === '-type') type = rest[++i]; else if (rest[i] === '-maxdepth') maxd = +rest[++i]; }
    const pr = (p) => { const s = p || name || iname; return s ? new RegExp('^' + s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', iname ? 'i' : '') : null; };
    const re = pr(); let st = 0;
    const walk = (abs, disp, depth) => {
      const n = sh.fs.walk(abs, { follow: depth === 0 }); if (!n) return;
      const nm = VFS.base(disp) || disp;
      if ((!re || re.test(nm)) && (!type || (type === 'd' ? n.t === 'd' : type === 'l' ? n.t === 'l' : n.t === 'f'))) io.out(disp + '\n');
      if (n.t === 'd' && depth < maxd) {
        if (!sh.canR(n)) { io.err(`find: '${disp}': Keine Berechtigung\n`); st = 1; return; }
        if (abs === '/proc' && depth) return;
        for (const c of sh.fs.list(abs)) walk(VFS.norm(c.name, abs), disp.replace(/\/$/, '') + '/' + c.name, depth + 1);
      }
    };
    if (!sh.fs.walk(sh.abs(start))) { io.err(`find: '${start}': Datei oder Verzeichnis nicht gefunden\n`); return 1; }
    walk(sh.abs(start), start, 0); return st;
  },
  async tree(args, io, sh) {
    const { f, a } = opts(args); const start = a[0] || '.'; let dirs = 0, files = 0;
    const root = sh.abs(start); if (!sh.fs.isDir(root)) { io.err(`${start}  [error opening dir]\n`); return 2; }
    let out = (io.tty ? C.BB + start + C.r : start) + '\n';
    const walk = (abs, prefix, depth) => {
      if (depth > 6) return;
      const items = sh.fs.list(abs).filter(x => f.a || !x.name.startsWith('.')).filter(x => !f.d || (x.node && x.node.t === 'd'));
      items.forEach((x, i) => {
        const last = i === items.length - 1, n = x.node || sh.fs.walk(VFS.norm(x.name, abs));
        out += prefix + (last ? '└── ' : '├── ') + (io.tty ? lsColor(x.name, n, sh) : x.name) + (n && n.t === 'l' ? ' -> ' + n.to : '') + '\n';
        if (n && n.t === 'd') { dirs++; walk(VFS.norm(x.name, abs), prefix + (last ? '    ' : '│   '), depth + 1); } else files++;
      });
    };
    walk(root, '', 0);
    io.out(out + `\n${dirs} Verzeichnis${dirs === 1 ? '' : 'se'}${f.d ? '' : `, ${files} Datei${files === 1 ? '' : 'en'}`}\n`);
  },
  async du(args, io, sh) {
    const { f, a } = opts(args); const targets = a.length ? a : ['.'];
    for (const t of targets) {
      const n = sh.fs.walk(sh.abs(t)); if (!n) { io.err(`du: Zugriff auf '${t}' nicht möglich: Datei oder Verzeichnis nicht gefunden\n`); continue; }
      const show = (abs, disp, nn) => { const s = Math.ceil(sh.fs.du(nn) / 1024); io.out(`${f.h ? hsize(s * 1024) : s}\t${disp}\n`); };
      if (!f.s && n.t === 'd') for (const c of sh.fs.list(sh.abs(t))) if (c.node && c.node.t === 'd') show(null, (t === '.' ? '.' : t) + '/' + c.name, c.node);
      show(null, t, n);
    }
  },
  async df(args, io, sh) {
    const { f } = opts(args); const G = 1024 ** 3, used = 38.2 * G + sh.fs.du(sh.fs.root);
    const rows = [['tmpfs', 1.6 * G, 2.3 * 1024 ** 2, '/run'], ['/dev/nvme0n1p2', 216.8 * G, used, '/'], ['tmpfs', 7.7 * G, 0, '/dev/shm'], ['/dev/nvme0n1p1', 511 * 1024 ** 2, 6.1 * 1024 ** 2, '/boot/efi']];
    if (sh.fs.mounts['/mnt/windows']) rows.push(['/dev/nvme0n1p3', 256 * G, 71.4 * G + sh.fs.du(sh.fs.mounts['/mnt/windows'].root), '/mnt/windows']);
    if (sh.sys.server) rows.splice(0, rows.length, ['/dev/vda2', 19.6 * G, 2.3 * G + sh.fs.du(sh.fs.root), '/'], ['tmpfs', 0.5 * G, 0, '/dev/shm']);
    const fm = b => f.h ? hsize(b) : String(Math.round(b / 1024));
    io.out(`${pad('Dateisystem', 15)} ${pad(f.h ? 'Größe' : '1K-Blöcke', 9, 1)} ${pad('Benutzt', 8, 1)} ${pad('Verf.', 8, 1)} Verw% Eingehängt auf\n`);
    for (const r of rows) io.out(`${pad(r[0], 15)} ${pad(fm(r[1]), 9, 1)} ${pad(fm(r[2]), 8, 1)} ${pad(fm(r[1] - r[2]), 8, 1)} ${pad(Math.ceil(r[2] / r[1] * 100) + '%', 5, 1)} ${r[3]}\n`);
  },
  async free(args, io, sh) {
    const { f } = opts(args); const m = memStats(sh.sys);
    const fm = mb => f.h ? (mb >= 1024 ? (mb / 1024).toFixed(1).replace('.', ',') + 'Gi' : Math.round(mb) + 'Mi') : String(Math.round(mb * 1024));
    io.out(`${pad('', 15)}${pad('gesamt', 11, 1)}${pad('benutzt', 12, 1)}${pad('frei', 11, 1)}${pad('gemns.', 11, 1)}${pad('Puffer/Cache', 14, 1)}${pad('verfügbar', 11, 1)}\n`);
    io.out(`${pad('Speicher:', 15)}${pad(fm(m.total), 11, 1)}${pad(fm(m.used), 12, 1)}${pad(fm(m.free), 11, 1)}${pad(fm(m.shared), 11, 1)}${pad(fm(m.cache), 14, 1)}${pad(fm(m.avail), 11, 1)}\n`);
    io.out(`${pad('Swap:', 15)}${pad(fm(sh.sys.server ? 1024 : 4096), 11, 1)}${pad(f.h ? '0B' : '0', 12, 1)}${pad(fm(sh.sys.server ? 1024 : 4096), 11, 1)}\n`);
  },
  async diff(args, io, sh) {
    const a = opts(args).a; if (a.length < 2) { io.err('diff: Fehlender Operand\n'); return 2; }
    const A = lines(sh.readFile(a[0])), B = lines(sh.readFile(a[1])); let diffs = 0;
    const m = A.length, n = B.length, L = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0;
    while (i < m || j < n) {
      if (i < m && j < n && A[i] === B[j]) { i++; j++; continue; }
      if (j < n && (i >= m || L[i][j + 1] >= L[i + 1][j])) { io.out(`${C.grn}> ${B[j]}${C.r}\n`); j++; diffs++; }
      else { io.out(`${C.red}< ${A[i]}${C.r}\n`); i++; diffs++; }
    }
    return diffs ? 1 : 0;
  },
  async sha256sum(args, io, sh) { for (const x of await inputs(sh, io, args, 'sha256sum')) io.out(`${hashHex(x.text, 64)}  ${x.name}\n`); },
  async md5sum(args, io, sh) { for (const x of await inputs(sh, io, args, 'md5sum')) io.out(`${hashHex(x.text + 'md5', 32)}  ${x.name}\n`); },
  async base64(args, io, sh) { const { f, a } = opts(args); const t = (await inputs(sh, io, a, 'base64'))[0]?.text ?? ''; try { io.out(f.d ? b64d(t) : (b64e(t).match(/.{1,76}/g) || ['']).join('\n') + '\n'); } catch (_) { io.err('base64: ungültige Eingabe\n'); return 1; } },

  /* --- Benutzer & System --- */
  async whoami(a, io, sh) { io.out(sh.user + '\n'); },
  async id(a, io, sh) { io.out(sh.user === 'root' ? 'uid=0(root) gid=0(root) Gruppen=0(root)\n' : `uid=1000(${sh.user}) gid=1000(${sh.user}) Gruppen=1000(${sh.user}),4(adm),24(cdrom),27(sudo),29(audio),46(plugdev)\n`); },
  async groups(a, io, sh) { io.out(sh.user === 'root' ? 'root\n' : `${sh.user} adm cdrom sudo audio plugdev\n`); },
  async hostname(args, io, sh) { if (args[0] && !args[0].startsWith('-')) { if (sh.user !== 'root') { io.err('hostname: Sie müssen root sein, um den Rechnernamen zu ändern\n'); return 1; } sh.sys.host = args[0]; sh.env.HOSTNAME = args[0]; sh.fs.write('/etc/hostname', args[0] + '\n'); return; } io.out((args[0] === '-I' ? sh.sys.ip : sh.sys.host) + '\n'); },
  async uname(args, io, sh) {
    const { f } = opts(args); const k = sh.sys.kernel || '6.8.0-31-vela';
    const parts = { s: 'Linux', n: sh.sys.host, r: k, v: '#31-Vela SMP PREEMPT_DYNAMIC Mon Nov  2 10:12:44 UTC 2026', m: 'x86_64', o: 'GNU/Linux' };
    if (f.a) { io.out(`${parts.s} ${parts.n} ${parts.r} ${parts.v} ${parts.m} ${parts.m} ${parts.m} ${parts.o}\n`); return; }
    const sel = ['s', 'n', 'r', 'v', 'm', 'o'].filter(x => f[x]); io.out((sel.length ? sel : ['s']).map(x => parts[x]).join(' ') + '\n');
  },
  async date(args, io) {
    const d = new Date(); const fmt = args.find(a => a.startsWith('+'));
    if (fmt) { io.out(fmt.slice(1).replace(/%([HMSYmdAaBbjyeFTsZz%])/g, (m, c) => ({ H: p2(d.getHours()), M: p2(d.getMinutes()), S: p2(d.getSeconds()), Y: d.getFullYear(), y: String(d.getFullYear()).slice(2), m: p2(d.getMonth() + 1), d: p2(d.getDate()), e: String(d.getDate()).padStart(2), A: DAYL[d.getDay()], a: DAYS[d.getDay()], B: MONL[d.getMonth()], b: MON[d.getMonth()], j: String(Math.ceil((d - new Date(d.getFullYear(), 0, 1)) / 864e5) + 1).padStart(3, '0'), F: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, T: `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`, s: Math.floor(d / 1000), Z: 'CET', z: '+0100', '%': '%' }[c])) + '\n'); return; }
    io.out(`${DAYS[d.getDay()]} ${d.getDate()}. ${MON[d.getMonth()]} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} CET ${d.getFullYear()}\n`);
  },
  async cal(args, io) {
    const d = new Date(), y = +(args[1] || d.getFullYear()), mo = args[0] ? +args[0] - 1 : d.getMonth();
    const first = (new Date(y, mo, 1).getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate();
    const title = `${MONL[mo]} ${y}`;
    let s = ' '.repeat(Math.max(0, Math.floor((20 - title.length) / 2))) + title + '\nMo Di Mi Do Fr Sa So\n' + '   '.repeat(first);
    for (let i = 1; i <= days; i++) {
      const today = io.tty && i === d.getDate() && mo === d.getMonth() && y === d.getFullYear();
      s += (today ? '\x1b[30;47m' : '') + String(i).padStart(2) + (today ? C.r : '') + ((first + i) % 7 ? ' ' : '\n');
    }
    io.out(s.replace(/ $/, '') + '\n');
  },
  async uptime(args, io, sh) { const d = new Date(); io.out(` ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} up ${uptimeStr(sh.sys.boot)},  1 user,  Durchschnittslast: 0,42, 0,36, 0,30\n`); },
  async who(a, io, sh) { const d = new Date(sh.sys.login || sh.sys.boot); io.out(`${USER}   ${sh.sys.server ? 'tty1        ' : 'seat0       '} ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())} (${sh.sys.server ? 'tty1' : 'login screen'})\n`); },
  async w(a, io, sh) { await CMDS.uptime([], io, sh); io.out('USER     TTY      VON              LOGIN@   IDLE   JCPU   PCPU WHAT\n'); io.out(`${USER.padEnd(8)} pts/${sh.pts}    -                ${new Date(sh.sys.boot).toTimeString().slice(0, 5)}    0.00s  0.04s  0.00s w\n`); },
  async env(a, io, sh) { Object.entries(sh.env).forEach(([k, v]) => io.out(`${k}=${v}\n`)); },
  async printenv(args, io, sh) { if (args[0]) { if (sh.env[args[0]] === undefined) return 1; io.out(sh.env[args[0]] + '\n'); } else return CMDS.env(args, io, sh); },
  async ps(args, io, sh) {
    const all = args.some(a => /a|e|x/.test(a.replace(/^-/, '')));
    const rows = procRows(sh.sys); const me = sh.sys.procs ? sh.sys.procs.add({ name: 'ps', cmd: 'ps ' + args.join(' '), user: sh.user, tty: 'pts/' + sh.pts }) : null;
    try {
      if (!all) {
        io.out('    PID TTY          TIME CMD\n');
        [...rows.filter(p => p.tty === 'pts/' + sh.pts), me].filter(Boolean).forEach(p => io.out(`${String(p.pid).padStart(7)} ${p.tty.padEnd(8)} 00:00:00 ${p.name}\n`));
        return;
      }
      const m = memStats(sh.sys);
      io.out('USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND\n');
      [...rows, me && { ...me, cpuNow: 0 }].filter(Boolean).forEach(p => {
        const st = new Date(p.start);
        io.out(`${(p.user === '*' ? USER : p.user).padEnd(10).slice(0, 10)} ${String(p.pid).padStart(5)} ${p.cpuNow.toFixed(1).padStart(4)} ${(p.mem / m.total * 100).toFixed(1).padStart(4)} ${String(Math.round(p.mem * 1024 * 2.6)).padStart(6)} ${String(Math.round(p.mem * 1024)).padStart(5)} ${p.tty.padEnd(8)} ${p.tty === '?' ? 'Ss  ' : 'S+  '} ${p2(st.getHours())}:${p2(st.getMinutes())}   0:${p2(Math.floor((Date.now() - p.start) / 60000 * p.cpuNow / 100) % 60)} ${p.cmd || p.name}\n`);
      });
    } finally { if (me) sh.sys.procs.remove(me.pid); }
  },
  async kill(args, io, sh) {
    if (args[0] === '-l') { io.out(' 1) SIGHUP\t 2) SIGINT\t 3) SIGQUIT\t 9) SIGKILL\t15) SIGTERM\t19) SIGSTOP\n'); return; }
    const pids = args.filter(a => !a.startsWith('-')); if (!pids.length) { io.err('kill: Aufruf: kill [-s Signalname | -n Signalnummer | -Signalname] PID | %Jobspec ...\n'); return 2; }
    let st = 0;
    for (const p of pids) {
      if (!sh.sys.procs) { io.err(`bash: kill: (${p}) - Kein passender Prozess gefunden\n`); st = 1; continue; }
      const r = sh.sys.procs.kill(p, sh.user);
      if (r === 'ESRCH') { io.err(`bash: kill: (${p}) - Kein passender Prozess gefunden\n`); st = 1; }
      else if (r === 'EPERM') { io.err(`bash: kill: (${p}) - Die Operation ist nicht erlaubt\n`); st = 1; }
    }
    return st;
  },
  async killall(args, io, sh) {
    const n = args.filter(a => !a.startsWith('-'))[0]; if (!n) { io.err('killall: Kein Prozessname angegeben\n'); return 1; }
    const ps = sh.sys.procs ? sh.sys.procs.list.filter(p => p.name === n) : [];
    if (!ps.length) { io.err(`${n}: Kein Prozess gefunden\n`); return 1; }
    let st = 0; for (const p of ps) { const r = sh.sys.procs.kill(p.pid, sh.user); if (r === 'EPERM') { io.err(`${n}(${p.pid}): Die Operation ist nicht erlaubt\n`); st = 1; } }
    return st;
  },
  async pkill(args, io, sh) { const n = args.filter(a => !a.startsWith('-'))[0]; const ps = (sh.sys.procs?.list || []).filter(p => (p.cmd || p.name).includes(n)); ps.forEach(p => sh.sys.procs.kill(p.pid, sh.user)); return ps.length ? 0 : 1; },
  async pgrep(args, io, sh) { const n = args.filter(a => !a.startsWith('-'))[0] || ''; const ps = (sh.sys.procs?.list || []).filter(p => p.name.includes(n)); ps.forEach(p => io.out(p.pid + '\n')); return ps.length ? 0 : 1; },
  async top(args, io, sh) { return fullTop(sh, false); },
  async htop(args, io, sh) { return fullTop(sh, true); },
  async sudo(args, io, sh) {
    if (!args.length) { io.err('Aufruf: sudo -h | -K | -k | -V\nAufruf: sudo [-u Benutzer] [-i] Befehl\n'); return 1; }
    if (args[0] === '-k' || args[0] === '-K') { sh.sudoAt = 0; return; }
    if (sh.user !== 'root' && Date.now() - sh.sudoAt > 5 * 60000) {
      if (!sh.sys.checkPw) { io.err(`${sh.user} ist nicht in der sudoers-Datei. Dieser Vorfall wird gemeldet.\n`); return 1; }
      let ok = false;
      for (let t = 0; t < 3 && !ok; t++) {
        const pw = await sh.term.readLine(`[sudo] Passwort für ${sh.user}: `, { hidden: true });
        if (pw === null) throw ABORT;
        if (sh.sys.checkPw(pw, sh.login)) ok = true; else if (t < 2) io.err('Sorry, versuchen Sie es noch einmal.\n');
      }
      if (!ok) { io.err('sudo: 3 falsche Passworteingaben\n'); sh.sys.log && sh.sys.log(`sudo: ${sh.user} : 3 incorrect password attempts ; COMMAND=${args.join(' ')}`); return 1; }
      sh.sudoAt = Date.now();
    }
    sh.sys.log && sh.sys.log(`sudo: ${sh.login} : TTY=pts/${sh.pts} ; PWD=${sh.cwd} ; USER=root ; COMMAND=${args.join(' ')}`);
    if (args[0] === '-i' || args[0] === '-s' || (args[0] === 'su' && args.length <= 2) || (args[0] === 'bash' && args.length === 1)) {
      sh.stack.push({ user: sh.uname, cwd: sh.cwd, env: { ...sh.env } });
      sh.uname = 'root'; sh.env = { ...sh.env, HOME: '/root', USER: 'root', LOGNAME: 'root' }; if (args[0] === '-i') sh.cwd = '/root';
      return;
    }
    const prev = sh.uname; sh.uname = 'root';
    try { return await sh.run(args, io); } finally { sh.uname = prev; }
  },
  async su(args, io, sh) {
    const target = args.filter(a => a !== '-' && a !== '-l')[0] || 'root';
    if (target !== 'root') { io.err(`su: Benutzer ${target} existiert nicht oder der Benutzereintrag enthält kein Passwortfeld\n`); return 1; }
    if (sh.user !== 'root') { const pw = await sh.term.readLine('Passwort: ', { hidden: true }); if (pw === null) throw ABORT; await sh.wait(900); io.err('su: Fehler bei der Authentifizierung\n' + `${C.dim}(Das root-Konto ist gesperrt – nutze »sudo -i«.)${C.r}\n`); return 1; }
  },
  async passwd(args, io, sh) {
    if (!sh.sys.setPw) { io.err('passwd: Authentifizierungstoken-Manipulationsfehler\n'); return 1; }
    io.out(`Passwort für ${sh.login} wird geändert.\n`);
    if (sh.user !== 'root') { const cur = await sh.term.readLine('Aktuelles Passwort: ', { hidden: true }); if (cur === null) throw ABORT; if (!sh.sys.checkPw(cur, sh.login)) { await sh.wait(800); io.err('passwd: Fehler beim Ändern des Authentifizierungstoken\npasswd: Passwort nicht geändert\n'); return 10; } }
    const a = await sh.term.readLine('Neues Passwort: ', { hidden: true }); if (a === null) throw ABORT;
    if (a.length < 4) { io.err('Ungültiges Passwort: Das Passwort ist kürzer als 4 Zeichen\npasswd: Passwort nicht geändert\n'); return 10; }
    const b = await sh.term.readLine('Geben Sie das neue Passwort erneut ein: ', { hidden: true }); if (b === null) throw ABORT;
    if (a !== b) { io.err('Die Passwörter stimmen nicht überein.\npasswd: Fehler beim Ändern des Authentifizierungstoken\npasswd: Passwort nicht geändert\n'); return 10; }
    sh.sys.setPw(a); io.out('passwd: Passwort erfolgreich geändert\n');
  },
  async reboot(a, io, sh) { if (sh.user !== 'root' && sh.sys.server) { io.err('Call to Reboot failed: Interactive authentication required.\n'); return 1; } sh.sys.power && sh.sys.power('reboot'); },
  async poweroff(a, io, sh) { sh.sys.power && sh.sys.power('off'); },
  async shutdown(args, io, sh) {
    const r = args.includes('-r'); if (args.includes('-c')) { io.out('Herunterfahren abgebrochen.\n'); return; }
    if (!args.includes('now') && !args.some(a => /^\+?\d+$/.test(a) || /^\d+:\d+$/.test(a))) { io.out(`Herunterfahren geplant für ${new Date(Date.now() + 60000).toTimeString().slice(0, 5)}, mit »shutdown -c« abbrechen.\n`); await sh.wait(1500); }
    sh.sys.power && sh.sys.power(r ? 'reboot' : 'off');
  },
  async systemctl(args, io, sh) {
    const [cmd, unit] = args.filter(a => !a.startsWith('-'));
    if (cmd === 'reboot' || cmd === 'poweroff' || cmd === 'suspend') { sh.sys.power && sh.sys.power(cmd === 'reboot' ? 'reboot' : cmd === 'suspend' ? 'lock' : 'off'); return; }
    const units = sh.sys.server ? ['ssh.service', 'nginx.service', 'cron.service', 'systemd-journald.service', 'systemd-networkd.service'] : ['NetworkManager.service', 'dbus.service', 'gdm.service', 'pipewire.service', 'cups.service', 'cron.service', 'systemd-journald.service', 'systemd-timesyncd.service', 'bluetooth.service', 'wpa_supplicant.service'];
    if (!cmd || cmd === 'list-units') { io.out('  UNIT                          LOAD   ACTIVE SUB     DESCRIPTION\n'); units.forEach(u => io.out(`  ${u.padEnd(30)}loaded active running ${u.replace('.service', '')}\n`)); io.out(`\n${units.length} geladene Units aufgelistet.\n`); return; }
    if (cmd === 'status') {
      const u = (unit || 'NetworkManager').replace(/(\.service)?$/, '.service');
      const known = units.includes(u) || (u === 'nginx.service' && Pkg.has(sh.fs, 'nginx'));
      if (!known) { io.err(`Unit ${u} could not be found.\n`); return 4; }
      const t = new Date(sh.sys.boot);
      io.out(`${C.BG}●${C.r} ${u} - ${u.replace('.service', '')}\n     Loaded: loaded (/usr/lib/systemd/system/${u}; enabled; preset: enabled)\n     Active: ${C.BG}active (running)${C.r} since ${DAYS[t.getDay()]} ${t.toLocaleString('de-DE')}; ${uptimeStr(sh.sys.boot)} ago\n   Main PID: ${400 + u.length * 7} (${u.replace('.service', '')})\n      Tasks: ${3 + u.length % 5} (limit: 18892)\n     Memory: ${(u.length * 0.9).toFixed(1)}M\n        CPU: ${u.length * 11}ms\n`);
      return;
    }
    if (['start', 'stop', 'restart', 'enable', 'disable'].includes(cmd)) { if (sh.user !== 'root') { io.err(`Failed to ${cmd} ${unit}: Interactive authentication required.\nSee system logs and 'systemctl status ${unit}' for details.\n`); return 1; } return 0; }
    io.err(`Unbekannte Operation '${cmd}'.\n`); return 1;
  },
  async service(args, io, sh) { return CMDS.systemctl([args[1] || 'status', args[0]], io, sh); },
  async dmesg(args, io, sh) { if (sh.user !== 'root') { io.err('dmesg: Lesen des Kernelpuffers fehlgeschlagen: Die Operation ist nicht erlaubt\n'); return 1; } io.out(KLOG.join('\n') + '\n'); },
  async journalctl(args, io, sh) { let t = ''; try { t = sh.fs.read('/var/log/syslog'); } catch (_) {} const l = lines(t); io.out(l.slice(-40).join('\n') + (l.length ? '\n' : '-- No entries --\n')); },
  async lsblk(a, io, sh) {
    if (sh.sys.server) { io.out('NAME   MAJ:MIN RM  SIZE RO TYPE MOUNTPOINTS\nvda    252:0    0   20G  0 disk \n├─vda1 252:1    0    1M  0 part \n└─vda2 252:2    0   20G  0 part /\n'); return; }
    io.out(`NAME        MAJ:MIN RM   SIZE RO TYPE MOUNTPOINTS\nnvme0n1     259:0    0 476,9G  0 disk \n├─nvme0n1p1 259:1    0   512M  0 part /boot/efi\n├─nvme0n1p2 259:2    0 220,4G  0 part /\n└─nvme0n1p3 259:3    0   256G  0 part ${sh.fs.mounts['/mnt/windows'] ? '/mnt/windows' : ''}\n`);
  },
  async mount(args, io, sh) {
    const a = args.filter(x => !x.startsWith('-'));
    if (!args.length) {
      io.out(`/dev/nvme0n1p2 on / type ext4 (rw,relatime,errors=remount-ro)\nproc on /proc type proc (rw,nosuid,nodev,noexec,relatime)\ntmpfs on /run type tmpfs (rw,nosuid,nodev,size=1605120k,mode=755)\n/dev/nvme0n1p1 on /boot/efi type vfat (rw,relatime,fmask=0077,dmask=0077)\n`);
      if (sh.fs.mounts['/mnt/windows']) io.out('/dev/nvme0n1p3 on /mnt/windows type ntfs3 (rw,relatime,uid=1000,gid=1000,iocharset=utf8)\n');
      return;
    }
    if (sh.user !== 'root') { io.err('mount: Nur root kann diese Aktion ausführen.\n'); return 1; }
    if (args.includes('-a') || a.includes('/dev/nvme0n1p3') || a.includes('/mnt/windows')) { if (sh.fs.mounts['/mnt/windows']) { io.err('mount: /mnt/windows: /dev/nvme0n1p3 ist bereits eingehängt.\n'); return 32; } sh.sys.mountWin && sh.sys.mountWin(true); return; }
    io.err(`mount: ${a[0]}: Gerät existiert nicht.\n`); return 32;
  },
  async umount(args, io, sh) {
    const t = args[0]; if (!t) { io.err('umount: Fehlender Operand\n'); return 1; }
    if (sh.user !== 'root') { io.err(`umount: ${t}: Nur root kann diese Aktion ausführen.\n`); return 1; }
    if ((t === '/mnt/windows' || t === '/dev/nvme0n1p3') && sh.fs.mounts['/mnt/windows']) { if (sh.cwd.startsWith('/mnt/windows')) { io.err('umount: /mnt/windows: Das Ziel wird gerade benutzt.\n'); return 32; } sh.sys.mountWin(false); return; }
    if (t === '/') { io.err('umount: /: Das Ziel wird gerade benutzt.\n'); return 32; }
    io.err(`umount: ${t}: nicht eingehängt.\n`); return 32;
  },
  async lscpu(a, io, sh) { io.out(`Architektur:                       x86_64\n  CPU Operationsmodus:             32-bit, 64-bit\n  Adressgrößen:                    48 bits physical, 48 bits virtual\n  Byte-Reihenfolge:                Little Endian\nCPU(s):                            ${sh.sys.cores}\nHersteller-ID:                     ${sh.sys.server ? 'GenuineIntel' : 'AuthenticAMD'}\n  Modellname:                      ${sh.sys.cpu}\n    Thread(s) pro Kern:            ${sh.sys.server ? 1 : 2}\n    Kern(e) pro Sockel:            ${sh.sys.server ? sh.sys.cores : sh.sys.cores / 2}\n    Sockel:                        1\n    Maximale Taktfrequenz der CPU: 5132,0000\nVirtualisierung:                   ${sh.sys.server ? 'VT-x (Gast unter KVM)' : 'AMD-V'}\nCaches (Summe aller):\n  L1d:                             256 KiB (8 Instanzen)\n  L2:                              8 MiB (8 Instanzen)\n  L3:                              16 MiB (1 Instanz)\n`); },
  async lspci(a, io, sh) { io.out(sh.sys.server ? '00:00.0 Host bridge: Intel Corporation 82G33/G31/P35/P31 Express DRAM Controller\n00:01.0 VGA compatible controller: Device 1234:1111 (rev 02)\n00:02.0 Ethernet controller: Red Hat, Inc. Virtio network device\n00:03.0 SCSI storage controller: Red Hat, Inc. Virtio block device\n' : '00:00.0 Host bridge: Advanced Micro Devices, Inc. [AMD] Phoenix Root Complex\n01:00.0 Network controller: Intel Corporation Wi-Fi 6E(802.11ax) AX210/AX1675* 2x2 [Typhoon Peak] (rev 1a)\n02:00.0 Non-Volatile memory controller: Samsung Electronics Co Ltd NVMe SSD Controller PM9A1/PM9A3/980PRO\nc4:00.0 VGA compatible controller: Advanced Micro Devices, Inc. [AMD/ATI] Phoenix1 (rev c4)\nc4:00.1 Audio device: Advanced Micro Devices, Inc. [AMD/ATI] Rembrandt Radeon High Definition Audio Controller\nc4:00.4 USB controller: Advanced Micro Devices, Inc. [AMD] Device 15c0\n'); },
  async lsusb(a, io) { io.out('Bus 001 Device 001: ID 1d6b:0002 Linux Foundation 2.0 root hub\nBus 001 Device 002: ID 8087:0032 Intel Corp. AX210 Bluetooth\nBus 001 Device 003: ID 0c45:6730 Microdia Integrated_Webcam_HD\nBus 002 Device 001: ID 1d6b:0003 Linux Foundation 3.0 root hub\n'); },
  async ip(args, io, sh) {
    const c = args[0] || 'help';
    const ifn = sh.sys.server ? 'enp1s0' : 'wlp1s0', mac = sh.sys.server ? '52:54:00:12:34:56' : 'a4:c3:f0:8e:21:7b';
    if (/^(a|addr|address)$/.test(c)) io.out(`1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000\n    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00\n    inet 127.0.0.1/8 scope host lo\n       valid_lft forever preferred_lft forever\n2: ${ifn}: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc noqueue state ${sh.sys.net === false ? 'DOWN' : 'UP'} group default qlen 1000\n    link/ether ${mac} brd ff:ff:ff:ff:ff:ff\n${sh.sys.net === false ? '' : `    inet ${sh.sys.ip}/24 brd ${sh.sys.ip.replace(/\d+$/, '255')} scope global dynamic noprefixroute ${ifn}\n       valid_lft 863912sec preferred_lft 863912sec\n    inet6 fe80::a6c3:f0ff:fe8e:217b/64 scope link noprefixroute\n       valid_lft forever preferred_lft forever\n`}`);
    else if (/^(r|route)$/.test(c)) io.out(`default via ${sh.sys.ip.replace(/\d+$/, sh.sys.server ? '2' : '1')} dev ${ifn} proto dhcp src ${sh.sys.ip} metric 600\n${sh.sys.ip.replace(/\d+$/, '0')}/24 dev ${ifn} proto kernel scope link src ${sh.sys.ip} metric 600\n`);
    else if (/^(l|link)$/.test(c)) io.out(`1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 state UNKNOWN\n2: ${ifn}: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 state UP\n    link/ether ${mac}\n`);
    else io.out('Aufruf: ip [ OPTIONS ] OBJECT { COMMAND | help }\nOBJECT := { address | link | route | neigh }\n');
  },
  async ifconfig(a, io, sh) { const ifn = sh.sys.server ? 'enp1s0' : 'wlp1s0'; io.out(`${ifn}: flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500\n        inet ${sh.sys.ip}  netmask 255.255.255.0  broadcast ${sh.sys.ip.replace(/\d+$/, '255')}\n        ether a4:c3:f0:8e:21:7b  txqueuelen 1000  (Ethernet)\n        RX packets 182734  bytes 214903882 (214.9 MB)\n        TX packets 51243  bytes 9183342 (9.1 MB)\n\nlo: flags=73<UP,LOOPBACK,RUNNING>  mtu 65536\n        inet 127.0.0.1  netmask 255.0.0.0\n        loop  txqueuelen 1000  (Lokale Schleife)\n`); },
  async ping(args, io, sh) {
    const { a } = opts(args.filter((x, i) => args[i - 1] !== '-c')); const ci = args.indexOf('-c'); const count = ci >= 0 ? +args[ci + 1] : 4;
    const host = a[0]; if (!host) { io.err('ping: Ziel muss angegeben werden\n'); return 1; }
    if (sh.sys.net === false) { io.err(`ping: ${host}: Temporärer Fehler bei der Namensauflösung\n`); return 2; }
    const local = { localhost: '127.0.0.1', [sh.sys.host]: '127.0.1.1' };
    const ip = local[host] || (/^\d+\.\d+\.\d+\.\d+$/.test(host) ? host : [...hashHex(host, 8).match(/../g)].map((x, i) => i === 0 ? 80 + parseInt(x, 16) % 120 : parseInt(x, 16)).join('.'));
    const base = local[host] ? 0.04 : /^192\.168|^10\./.test(ip) ? 2.1 : 9 + parseInt(hashHex(host, 2), 16) % 30;
    io.out(`PING ${host} (${ip}) 56(84) Bytes an Daten.\n`);
    const ts = []; let i = 0;
    try {
      for (; i < count; i++) { const t = base * (0.85 + Math.random() * 0.4); ts.push(t); io.out(`64 Bytes von ${local[host] ? host : ip}: icmp_seq=${i + 1} ttl=${local[host] ? 64 : 116} Zeit=${t.toFixed(t < 1 ? 3 : 1).replace('.', ',')} ms\n`); if (i < count - 1) await sh.wait(1000); }
    } catch (e) { if (e !== ABORT) throw e; }
    const mn = Math.min(...ts), mx = Math.max(...ts), av = ts.reduce((x, y) => x + y, 0) / (ts.length || 1);
    io.out(`\n--- ${host} Ping-Statistiken ---\n${ts.length} Pakete übertragen, ${ts.length} empfangen, 0% Paketverlust, Zeit ${Math.max(0, ts.length - 1) * 1000 + 3}ms\nrtt min/avg/max/mdev = ${[mn, av, mx, (mx - mn) / 3].map(x => x.toFixed(3)).join('/')} ms\n`);
    if (sh.aborted) throw ABORT;
  },
  async curl(args, io, sh) {
    const url = args.filter(a => !a.startsWith('-'))[0]; if (!url) { io.err("curl: try 'curl --help' or 'curl --manual' for more information\n"); return 2; }
    const host = url.replace(/^\w+:\/\//, '').split(/[\/:]/)[0];
    await sh.wait(300);
    if (host === 'localhost' || host === '127.0.0.1') { if (sh.sys.server && Pkg.has(sh.fs, 'nginx')) { io.out(sh.fs.read('/var/www/html/index.html')); return; } io.err(`curl: (7) Failed to connect to ${host} port 80 after 0 ms: Verbindungsaufbau abgelehnt\n`); return 7; }
    io.err(`curl: (7) Failed to connect to ${host} port 443 after 12 ms: Verbindungsaufbau abgelehnt\n${C.dim}(Die Browser-Sandbox blockiert ausgehende HTTP-Verbindungen.)${C.r}\n`); return 7;
  },
  async wget(args, io, sh) { const url = args.filter(a => !a.startsWith('-'))[0]; if (!url) { io.err('wget: URL fehlt\n'); return 1; } const host = url.replace(/^\w+:\/\//, '').split(/[\/:]/)[0]; const d = new Date(); io.out(`--${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${d.toTimeString().slice(0, 8)}--  ${url}\nAuflösen des Hostnamens ${host} (${host})… 93.184.215.14\nVerbindungsaufbau zu ${host} (${host})|93.184.215.14|:443 … `); await sh.wait(700); io.out('fehlgeschlagen: Verbindungsaufbau abgelehnt.\n'); return 4; },
  async ssh(args, io, sh) { const t = args.filter(a => !a.startsWith('-'))[0]; if (!t) { io.err('usage: ssh [-46AaCfGgKkMNnqsTtVvXxYy] destination [command]\n'); return 255; } await sh.wait(1200); io.err(`ssh: connect to host ${t.split('@').pop()} port 22: Connection timed out\n`); return 255; },
  async bc(args, io, sh) {
    const run = l => { try { const v = calcEval(l); io.out((Number.isInteger(v) ? v : +v.toFixed(10)) + '\n'); } catch (e) { io.err(`(standard_in) 1: ${e.message === 'Division durch Null' ? 'Runtime error: divide by zero' : 'syntax error'}\n`); } };
    if (io.piped) { lines(io.stdin).forEach(l => l.trim() && run(l)); return; }
    io.out('bc 1.07.1\nCopyright 1991-1994, 1997, 1998, 2000, 2004, 2006, 2008, 2012-2017 Free Software Foundation, Inc.\nDies ist freie Software ohne JEGLICHE GEWÄHRLEISTUNG.\nZum Beenden "quit" eingeben oder Strg+D.\n');
    while (true) { const l = await sh.term.readLine(''); if (l === null || l === '\x04' || l.trim() === 'quit') break; if (l.trim()) run(l); }
  },
  async expr(args, io) { try { const v = calcEval(args.join(' ').replace(/\\\*/g, '*')); io.out(Math.trunc(v) + '\n'); return v ? 0 : 1; } catch (_) { io.err('expr: Syntaxfehler\n'); return 2; } },
  async neofetch(args, io, sh) {
    const s = sh.sys, m = memStats(s), pk = Pkg.list(sh.fs).size + 1863;
    const info = [
      `${C.BC}${sh.user}${C.r}@${C.BC}${s.host}${C.r}`, '-'.repeat(sh.user.length + s.host.length + 1),
      `${C.BC}OS${C.r}: ${s.os} x86_64`, `${C.BC}Host${C.r}: ${s.model}`, `${C.BC}Kernel${C.r}: ${s.kernel}`, `${C.BC}Uptime${C.r}: ${uptimeStr(s.boot).replace('min', 'Minuten')}`,
      `${C.BC}Pakete${C.r}: ${pk} (dpkg)`, `${C.BC}Shell${C.r}: bash 5.2.21`,
      ...(s.gui ? [`${C.BC}Auflösung${C.r}: ${window.screen.width}x${window.screen.height}`, `${C.BC}DE${C.r}: Vela Shell 46`, `${C.BC}WM${C.r}: Mutter (Wayland)`, `${C.BC}Theme${C.r}: Vela-${document.documentElement.dataset.os === 'light' ? 'Hell' : 'Dunkel'} [GTK3]`, `${C.BC}Terminal${C.r}: vela-terminal`] : []),
      `${C.BC}CPU${C.r}: ${s.cpu} (${s.cores}) @ ${s.server ? '2.900' : '5.132'}GHz`, ...(s.gpu ? [`${C.BC}GPU${C.r}: ${s.gpu}`] : []),
      `${C.BC}Speicher${C.r}: ${Math.round(m.used)}MiB / ${m.total}MiB`, '',
      [40, 41, 42, 43, 44, 45, 46, 47].map(c => `\x1b[${c}m   `).join('') + C.r,
      [100, 101, 102, 103, 104, 105, 106, 107].map(c => `\x1b[${c}m   `).join('') + C.r
    ];
    let out = '';
    if (sh.term && sh.term.cols && sh.term.cols() < 64) { io.out(info.join('\n') + '\n'); return; }
    for (let i = 0; i < Math.max(LOGO.length, info.length); i++) out += `${i < 8 ? C.BC : C.BM}${(LOGO[i] || '').padEnd(18)}${C.r}  ${info[i] || ''}\n`;
    io.out(out);
  },
  async apt(args, io, sh) { return aptCmd(args, io, sh); },
  async 'apt-get'(args, io, sh) { return aptCmd(args, io, sh); },
  async dpkg(args, io, sh) {
    if (args[0] === '-l' || args[0] === '--list') {
      io.out('Gewünscht=Unbekannt/Installieren/R=Entfernen/P=Vollständig Löschen/Halten\n| Status=Nicht/Installiert/Config/U=Entpackt/Fehlgeschl. Konfig.\n||/ Name             Version              Architektur  Beschreibung\n+++-================-====================-============-=================================\n');
      [...Pkg.list(sh.fs)].sort().forEach(n => PKGS[n] && io.out(`ii  ${n.padEnd(16)} ${PKGS[n].v.padEnd(20)} amd64        ${PKGS[n].d}\n`)); return;
    }
    io.err('dpkg: Fehler: Es muss eine Aktion angegeben werden (z. B. -l)\n'); return 2;
  },
  async nano(args, io, sh) { return nanoEdit(sh, args.filter(a => !a.startsWith('-'))[0]); },
  async vi(args, io, sh) { io.err(`${C.dim}vim ist nicht installiert – öffne stattdessen nano.${C.r}\n`); await sh.wait(600); return nanoEdit(sh, args[0]); },
  async vim(args, io, sh) { return CMDS.vi(args, io, sh); },
  async cowsay(args, io, sh) { io.out(COW(args.join(' ') || (await sh.readStdin(io)).trim())); },
  async cowthink(args, io, sh) { io.out(COW(args.join(' ') || (await sh.readStdin(io)).trim(), true)); },
  async figlet(args, io, sh) { io.out(figlet(args.join(' ') || (await sh.readStdin(io)).trim())); },
  async fortune(a, io) { io.out(FORTUNES[Math.random() * FORTUNES.length | 0] + '\n'); },
  async sl(a, io, sh) { return slTrain(sh); },
  async cmatrix(a, io, sh) { return matrix(sh); },
  async wine(args, io, sh) {
    if (!args.length) { io.err('Usage: wine PROGRAM [ARGUMENTS...]   Run the specified program\n       wine --help                   Display this help and exit\n       wine --version                Output version information and exit\n'); return 1; }
    if (args[0] === '--version') { io.out('wine-9.0 (Vela 9.0~repack-4build3)\n'); return; }
    if (!sh.sys.wine) { io.err('wine: Kann Anzeige nicht öffnen – kein grafischer Desktop verfügbar\n'); return 1; }
    return sh.sys.wine(args[0], args.slice(1), sh, io);
  },
  async winecfg(a, io, sh) { return sh.sys.wine('winecfg', [], sh, io); },
  async wineserver(args, io, sh) { if (args.includes('-k')) { (sh.sys.procs?.list || []).filter(p => /\.exe$|wineserver/.test(p.name)).forEach(p => sh.sys.procs.kill(p.pid, 'root')); } },
  async 'xdg-open'(args, io, sh) { if (!args[0]) { io.err('xdg-open: Dateiname oder URL fehlt\n'); return 1; } const a = sh.abs(args[0]); if (!sh.fs.exists(a)) { io.err(`xdg-open: Datei '${args[0]}' existiert nicht\n`); return 2; } sh.sys.open(a); },
  async open(args, io, sh) { return CMDS['xdg-open'](args, io, sh); }
};
/* GUI-Starter */
const GUI = { files: ['files', 'nautilus', 'dateien'], editor: ['editor', 'gedit', 'gnome-text-editor', 'texteditor'], calc: ['calc', 'gnome-calculator', 'rechner'], settings: ['settings', 'gnome-control-center', 'einstellungen'], software: ['software', 'gnome-software'], monitor: ['monitor', 'gnome-system-monitor'], boxes: ['boxes'], mines: ['gnome-mines'], viewer: ['eog', 'viewer', 'bildbetrachter'], terminal: ['vela-terminal', 'gnome-terminal'] };
for (const [app, names] of Object.entries(GUI)) for (const n of names) {
  CMDS[n] = async function (args, io, sh) {
    if (!sh.sys.launch) { io.err(`${n}: Kann Anzeige nicht öffnen: Keine Verbindung zum Wayland-Server\n`); return 1; }
    const a = args.filter(x => !x.startsWith('-'));
    sh.sys.launch(app, { path: a[0] ? sh.abs(a[0]) : (app === 'files' ? sh.cwd : undefined), cwd: sh.cwd });
  };
  CMDS[n].gui = true;
}
function evalTest(a) {
  if (a[0] === '!') return !evalTest(a.slice(1));
  if (a.length === 1) return a[0] !== '';
  if (a.length === 2) { const sh = CUR_SH; const n = sh && sh.fs.walk(sh.abs(a[1])); return { '-n': a[1] !== '', '-z': a[1] === '', '-e': !!n, '-f': !!n && n.t === 'f', '-d': !!n && n.t === 'd', '-x': !!n && /x/.test(n.p), '-s': !!n && sh.fs.size(n) > 0 }[a[0]] ?? false; }
  const [x, op, y] = a;
  return { '=': x === y, '==': x === y, '!=': x !== y, '-eq': +x === +y, '-ne': +x !== +y, '-lt': +x < +y, '-le': +x <= +y, '-gt': +x > +y, '-ge': +x >= +y }[op] ?? false;
}
let CUR_SH = null;
const _origRun = Shell.prototype.run;
Shell.prototype.run = function (argv, io) { CUR_SH = this; return _origRun.call(this, argv, io); };

/* ===================== apt ===================== */
async function aptCmd(args, io, sh) {
  const { f, a } = opts(args); const cmd = a[0]; const yes = f.y || f.yes;
  const lock = () => { io.err(`E: Sperrdatei /var/lib/dpkg/lock-frontend konnte nicht geöffnet werden. - open (13: Keine Berechtigung)\nE: Sperre für die dpkg-Oberfläche (/var/lib/dpkg/lock-frontend) konnte nicht erlangt werden. Sind Sie root?\n`); return 100; };
  const reading = async () => { for (const l of ['Paketlisten werden gelesen…', 'Abhängigkeitsbaum wird aufgebaut…', 'Statusinformationen werden eingelesen…']) { io.out(l + ' '); await sh.wait(220 + Math.random() * 200); io.out('Fertig\n'); } };
  const bar = async (label) => { for (let p = 0; p <= 100; p += 20) { io.out(`\r${C.r}\x1b[42m\x1b[30mFortschritt: [${String(p).padStart(3)}%]${C.r} [${'#'.repeat(p / 5)}${'.'.repeat(20 - p / 5)}] ${label}`); await sh.wait(140); } io.out('\r'); };
  if (!cmd || f.h || f.help) { io.out('apt 2.7.14 (amd64)\nAufruf: apt [Optionen] Befehl\n\nHäufig benutzte Befehle:\n  list – Pakete basierend auf dem Paketnamen auflisten\n  search – in Paketbeschreibungen suchen\n  show – Paketdetails anzeigen\n  install – Pakete installieren\n  remove – Pakete entfernen\n  update – Liste verfügbarer Pakete aktualisieren\n  upgrade – das System durch Installation/Aktualisierung der Pakete hochrüsten\n'); return; }
  if (cmd === 'update') {
    if (sh.user !== 'root') { io.err('Paketlisten werden gelesen… Fertig\nE: Sperrdatei /var/lib/apt/lists/lock konnte nicht geöffnet werden. - open (13: Keine Berechtigung)\nE: Sperren des Verzeichnisses /var/lib/apt/lists/ nicht möglich\n'); return 100; }
    const src = ['nordwind InRelease', 'nordwind-updates InRelease', 'nordwind-security InRelease'];
    for (let i = 0; i < src.length; i++) { await sh.wait(300 + Math.random() * 400); io.out(`${i ? 'Holen' : 'OK'}:${i + 1} http://pakete.vela.local/vela ${src[i]}${i ? ` [${(126 + i * 40).toFixed(0)} kB]` : ''}\n`); }
    await sh.wait(300); io.out(`Es wurden ${(372.4).toString().replace('.', ',')} kB in 1 s geholt (412 kB/s).\n`);
    await reading(); io.out(sh.sys.upgraded ? 'Alle Pakete sind aktuell.\n' : '3 aktualisierte Pakete stehen zur Verfügung. Mit »apt list --upgradable« werden sie angezeigt.\n'); return;
  }
  if (cmd === 'upgrade' || cmd === 'full-upgrade' || cmd === 'dist-upgrade') {
    if (sh.user !== 'root') return lock();
    await reading(); io.out('Paketaktualisierung (Upgrade) wird berechnet… Fertig\n');
    if (sh.sys.upgraded) { io.out('0 aktualisiert, 0 neu installiert, 0 zu entfernen und 0 nicht aktualisiert.\n'); return; }
    io.out('Die folgenden Pakete werden aktualisiert (Upgrade):\n  base-files libc6 vela-shell\n3 aktualisiert, 0 neu installiert, 0 zu entfernen und 0 nicht aktualisiert.\nEs müssen 4.218 kB an Archiven heruntergeladen werden.\n');
    if (!yes) { const r = await sh.term.readLine('Möchten Sie fortfahren? [J/n] '); if (r === null) throw ABORT; if (/^n/i.test(r)) { io.out('Abbruch.\n'); return 1; } }
    for (const [i, p] of ['base-files 13vela11', 'libc6 2.39-0vela8.4', 'vela-shell 46.2-1'].entries()) { await sh.wait(350); io.out(`Holen:${i + 1} http://pakete.vela.local/vela nordwind-updates/main amd64 ${p.replace(' ', ' amd64 ')}\n`); }
    for (const p of ['base-files', 'libc6', 'vela-shell']) { await bar(p); io.out(`Vorbereitung zum Entpacken von …/${p}_amd64.deb …\nEntpacken von ${p} … über (vorherige Version) …\n${p} wird eingerichtet …\n`); }
    sh.sys.upgraded = true; io.out('Trigger für libc-bin (2.39-0vela8.4) werden verarbeitet …\n'); return;
  }
  if (cmd === 'list') {
    if (f.upgradable) { io.out('Auflistung… Fertig\n'); if (!sh.sys.upgraded) io.out('base-files/nordwind-updates 13vela11 amd64 [aktualisierbar von: 13vela10]\nlibc6/nordwind-updates 2.39-0vela8.4 amd64 [aktualisierbar von: 2.39-0vela8.3]\nvela-shell/nordwind-updates 46.2-1 amd64 [aktualisierbar von: 46.1-1]\n'); return; }
    const inst = Pkg.list(sh.fs); io.out('Auflistung… Fertig\n');
    Object.keys(PKGS).sort().filter(n => !f.installed || inst.has(n)).forEach(n => io.out(`${C.grn}${n}${C.r}/nordwind ${PKGS[n].v} amd64${inst.has(n) ? ' [installiert]' : ''}\n`)); return;
  }
  if (cmd === 'search') {
    const q = (a[1] || '').toLowerCase(); io.out('Sortierung… Fertig\nVolltextsuche… Fertig\n');
    Object.keys(PKGS).filter(n => n.includes(q) || PKGS[n].d.toLowerCase().includes(q)).forEach(n => io.out(`${C.grn}${n}${C.r}/nordwind ${PKGS[n].v} amd64${Pkg.has(sh.fs, n) ? ' [installiert]' : ''}\n  ${PKGS[n].d}\n\n`)); return;
  }
  if (cmd === 'show') { const n = a[1], p = PKGS[n]; if (!p) { io.err(`N: Paket ${n} kann nicht gefunden werden\nE: Es wurden keine Pakete gefunden\n`); return 100; } io.out(`Package: ${n}\nVersion: ${p.v}\nPriority: optional\nSection: ${p.cat || 'admin'}\nMaintainer: Vela-Entwickler <dev@vela.local>\nInstalled-Size: ${kB(p.s * 3)}\nDownload-Size: ${kB(p.s)}\nAPT-Sources: http://pakete.vela.local/vela nordwind/main amd64 Packages\nDescription: ${p.d}\n`); return; }
  if (cmd === 'install' || cmd === 'reinstall') {
    const names = a.slice(1); if (!names.length) { io.out('0 aktualisiert, 0 neu installiert, 0 zu entfernen und 0 nicht aktualisiert.\n'); return; }
    if (sh.user !== 'root') return lock();
    await reading();
    const bad = names.find(n => !PKGS[n]); if (bad) { io.err(`E: Paket ${bad} kann nicht gefunden werden.\n`); return 100; }
    const inst = Pkg.list(sh.fs), todo = names.filter(n => !inst.has(n) || cmd === 'reinstall');
    names.filter(n => inst.has(n) && cmd !== 'reinstall').forEach(n => io.out(`${n} ist schon die neueste Version (${PKGS[n].v}).\n`));
    if (!todo.length) { io.out('0 aktualisiert, 0 neu installiert, 0 zu entfernen und 0 nicht aktualisiert.\n'); return; }
    const size = todo.reduce((s, n) => s + PKGS[n].s, 0);
    io.out(`Die folgenden NEUEN Pakete werden installiert:\n  ${todo.join(' ')}\n0 aktualisiert, ${todo.length} neu installiert, 0 zu entfernen und 0 nicht aktualisiert.\nEs müssen ${kB(size)} an Archiven heruntergeladen werden.\nNach dieser Operation werden ${kB(Math.round(size * 3.1))} Plattenplatz zusätzlich benutzt.\n`);
    if (!yes && todo.length && size > 80) { const r = await sh.term.readLine('Möchten Sie fortfahren? [J/n] '); if (r === null) throw ABORT; if (/^n/i.test(r)) { io.out('Abbruch.\n'); return 1; } }
    for (const [i, n] of todo.entries()) { await sh.wait(250 + Math.min(PKGS[n].s, 3000) / 10); io.out(`Holen:${i + 1} http://pakete.vela.local/vela nordwind/universe amd64 ${n} amd64 ${PKGS[n].v} [${kB(PKGS[n].s)}]\n`); }
    io.out(`Es wurden ${kB(size)} in 1 s geholt (${kB(Math.round(size / 1.2) + 90)}/s).\n`);
    for (const n of todo) {
      io.out(`Vormals nicht ausgewähltes Paket ${n} wird gewählt.\n(Lese Datenbank ... ${214783 + Pkg.list(sh.fs).size * 37} Dateien und Verzeichnisse sind derzeit installiert.)\nVorbereitung zum Entpacken von …/${n}_${PKGS[n].v.replace(/^\d+:/, '')}_amd64.deb …\n`);
      await bar(n); io.out(`Entpacken von ${n} (${PKGS[n].v}) …\n`); await sh.wait(200);
      io.out(`${n} (${PKGS[n].v}) wird eingerichtet …\n`); Pkg.install(sh.fs, n);
    }
    io.out('Trigger für man-db (2.12.0-4build2) werden verarbeitet …\n'); return;
  }
  if (cmd === 'remove' || cmd === 'purge' || cmd === 'autoremove') {
    if (cmd === 'autoremove') { if (sh.user !== 'root') return lock(); await reading(); io.out('0 aktualisiert, 0 neu installiert, 0 zu entfernen und 0 nicht aktualisiert.\n'); return; }
    if (sh.user !== 'root') return lock();
    await reading();
    const names = a.slice(1), inst = Pkg.list(sh.fs);
    const ess = names.find(n => PKGS[n] && PKGS[n].ess); if (ess) { io.err(`WARNUNG: Das folgende essenzielle Paket wird entfernt.\nDies sollte NICHT geschehen, außer Sie wissen genau, was Sie tun!\n  ${ess}\nE: Essenzielle Pakete wurden entfernt, aber -y wurde ohne --allow-remove-essential angegeben.\n`); return 100; }
    const todo = names.filter(n => inst.has(n));
    names.filter(n => !inst.has(n)).forEach(n => io.out(PKGS[n] ? `Paket »${n}« ist nicht installiert, wird also auch nicht entfernt.\n` : `E: Paket ${n} kann nicht gefunden werden.\n`));
    if (!todo.length) { io.out('0 aktualisiert, 0 neu installiert, 0 zu entfernen und 0 nicht aktualisiert.\n'); return; }
    io.out(`Die folgenden Pakete werden ENTFERNT:\n  ${todo.join(' ')}\n0 aktualisiert, 0 neu installiert, ${todo.length} zu entfernen und 0 nicht aktualisiert.\nNach dieser Operation werden ${kB(todo.reduce((s, n) => s + PKGS[n].s * 3, 0))} Plattenplatz freigegeben.\n`);
    if (!yes) { const r = await sh.term.readLine('Möchten Sie fortfahren? [J/n] '); if (r === null) throw ABORT; if (/^n/i.test(r)) { io.out('Abbruch.\n'); return 1; } }
    for (const n of todo) { await bar(n); io.out(`Entfernen von ${n} (${PKGS[n].v}) …\n`); Pkg.remove(sh.fs, n); }
    return;
  }
  io.err(`E: Ungültige Operation ${cmd}\n`); return 100;
}

/* ===================== Vollbild-Programme ===================== */
function nanoEdit(sh, file) {
  return new Promise(res => {
    const t = sh.term, scr = t.screen(); const path = file ? sh.abs(file) : null;
    let text = '', isNew = true, ro = false;
    if (path) { const n = sh.fs.walk(path); if (n && n.t === 'd') { t.endScreen(); sh.term.write(`nano: ${file} ist ein Verzeichnis\n`); return res(1); } if (n) { try { text = sh.readFile(file); isNew = false; } catch (e) { ro = true; } } }
    scr.innerHTML = `<div class="nano"><div class="nano-h"><span>GNU nano 7.2</span><span class="nano-f"></span><span class="nano-m"></span></div>
      <textarea spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
      <div class="nano-s"></div>
      <div class="nano-k">${[['^G', 'Hilfe', 'g'], ['^O', 'Speichern', 'o'], ['^F', 'Suchen', 'f'], ['^K', 'Ausschneiden', 'k'], ['^U', 'Einfügen', 'u'], ['^X', 'Beenden', 'x']].map(([k, l, c]) => `<button data-k="${c}"><b>${k}</b> ${l}</button>`).join('')}</div></div>`;
    const ta = $('textarea', scr), st = $('.nano-s', scr), fl = $('.nano-f', scr), mod = $('.nano-m', scr);
    let name = file || '', dirty = false, cut = '', ask = null;
    ta.value = text; t.scrFocus = ta;
    const showName = () => { fl.textContent = name || 'Neuer Puffer'; mod.textContent = dirty ? 'Verändert' : ''; };
    const msg = (m) => { st.innerHTML = m ? `<span>[ ${esc(m)} ]</span>` : ''; };
    showName(); msg(ro ? `Keine Leseberechtigung für ${file}` : isNew && file ? 'Neue Datei' : file ? `${text.split('\n').length - (text.endsWith('\n') ? 1 : 0)} Zeilen gelesen` : '');
    ta.addEventListener('input', () => { if (!dirty) { dirty = true; showName(); } });
    const save = async () => {
      if (!name) { name = await prompt('Dateiname zum Speichern: ', ''); if (!name) { msg('Abgebrochen'); ta.focus(); return false; } }
      const p = sh.abs(name);
      try { sh.fs.write(p, ta.value, { user: sh.user }); dirty = false; showName(); msg(`${ta.value.split('\n').length - (ta.value.endsWith('\n') ? 1 : 0)} Zeilen geschrieben`); return true; }
      catch (e) { msg(`Fehler beim Schreiben von ${p}: ${e.message}`); return false; }
    };
    const prompt = (q, def) => new Promise(r => {
      st.innerHTML = `<label class="nano-q">${esc(q)}<input value="${esc(def)}"></label>`;
      const inp = $('input', st); inp.focus(); t.scrFocus = inp;
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); t.scrFocus = ta; r(inp.value); } else if (e.key === 'Escape' || (e.ctrlKey && e.key.toLowerCase() === 'c')) { e.preventDefault(); t.scrFocus = ta; r(null); } });
    });
    const quit = () => { t.endScreen(); res(0); };
    const exitFlow = async () => {
      if (!dirty) return quit();
      st.innerHTML = '<span class="nano-q">Geänderten Puffer speichern?  <b>J</b> Ja   <b>N</b> Nein   <b>^C</b> Abbrechen</span>';
      ask = async (k) => { ask = null; if (k === 'j' || k === 'y') { if (await save()) quit(); } else if (k === 'n') quit(); else { msg('Abgebrochen'); ta.focus(); } };
    };
    const act = async (k) => {
      if (k === 'o') { const nm = await prompt('Dateiname zum Speichern: ', name); if (nm !== null) { name = nm; await save(); } else msg('Abgebrochen'); ta.focus(); }
      else if (k === 'x') exitFlow();
      else if (k === 'k') { const v = ta.value, p0 = ta.selectionStart; const s = v.lastIndexOf('\n', p0 - 1) + 1; let e = v.indexOf('\n', p0); e = e < 0 ? v.length : e + 1; cut = v.slice(s, e); ta.value = v.slice(0, s) + v.slice(e); ta.setSelectionRange(s, s); dirty = true; showName(); }
      else if (k === 'u') { if (cut) { const p0 = ta.selectionStart; ta.setRangeText(cut, p0, p0, 'end'); dirty = true; showName(); } }
      else if (k === 'f') { const q = await prompt('Suche: ', ''); if (q) { const i = ta.value.indexOf(q, ta.selectionEnd); const j = i >= 0 ? i : ta.value.indexOf(q); if (j >= 0) { ta.focus(); ta.setSelectionRange(j, j + q.length); msg(''); } else msg(`„${q}“ nicht gefunden`); } ta.focus(); }
      else if (k === 'g') msg('Pfeiltasten bewegen den Cursor · ^O speichern · ^X beenden · ^K Zeile ausschneiden · ^U einfügen · ^F suchen');
    };
    ta.addEventListener('keydown', e => {
      if (ask) { e.preventDefault(); ask(e.ctrlKey && e.key.toLowerCase() === 'c' ? 'c' : e.key.toLowerCase()); return; }
      if (e.ctrlKey && 'oxkugfs'.includes(e.key.toLowerCase())) { e.preventDefault(); act(e.key.toLowerCase() === 's' ? 'o' : e.key.toLowerCase()); }
      if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('\t', ta.selectionStart, ta.selectionEnd, 'end'); }
    });
    $$('.nano-k button', scr).forEach(b => b.onclick = () => { if (ask) ask('c'); act(b.dataset.k); });
    setTimeout(() => ta.focus(), 20);
  });
}

function fullTop(sh, color) {
  return new Promise(res => {
    const t = sh.term, scr = t.screen(); const pre = h('<pre class="top"></pre>'); scr.appendChild(pre);
    const draw = () => {
      const rows = procRows(sh.sys).sort((a, b) => b.cpuNow - a.cpuNow), m = memStats(sh.sys), d = new Date();
      const tot = Math.min(99, rows.reduce((s, p) => s + p.cpuNow, 0) / (sh.sys.cores / 4));
      let s = '';
      if (color) {
        const half = Math.ceil(sh.sys.cores / 2);
        for (let i = 0; i < half; i++) {
          const bar = (k) => { const v = Math.min(100, Math.max(0, tot * (0.4 + ((k * 37) % 11) / 8) + Math.random() * 6)); const w = 22, f = Math.round(v / 100 * w); return `<b class="f36">${String(k).padStart(3)}</b>[<span class="f32">${'|'.repeat(Math.round(f * .7))}</span><span class="f31">${'|'.repeat(f - Math.round(f * .7))}</span>${' '.repeat(w - f)}<span class="f90">${v.toFixed(1).padStart(5)}%</span>]`; };
          s += bar(i) + '  ' + (i + half < sh.sys.cores ? bar(i + half) : '') + '\n';
        }
        const mf = Math.round(m.used / m.total * 22);
        s += `<b class="f36">Mem</b>[<span class="f32">${'|'.repeat(mf)}</span>${' '.repeat(22 - mf)}<span class="f90">${(m.used / 1024).toFixed(2)}G/${(m.total / 1024).toFixed(1)}G</span>]   Tasks: <b>${rows.length + 118}</b>, 412 thr; <b class="f32">1</b> running\n`;
        s += `<b class="f36">Swp</b>[${' '.repeat(22)}<span class="f90">0K/${sh.sys.server ? '1' : '4'}.00G</span>]   Load average: <b>0.42</b> 0.36 0.30  Uptime: <b>${uptimeStr(sh.sys.boot)}</b>\n\n`;
        s += `<span class="g42 f30">    PID USER       PRI  NI  VIRT   RES S  CPU% MEM%  BEFEHL${' '.repeat(40)}</span>\n`;
      } else {
        s += `top - ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} up ${uptimeStr(sh.sys.boot)},  1 user,  load average: 0,42, 0,36, 0,30\n`;
        s += `Tasks: <b>${rows.length + 118}</b> total,   <b>1</b> running, <b>${rows.length + 117}</b> sleeping,   <b>0</b> stopped,   <b>0</b> zombie\n`;
        s += `%CPU(s):  <b>${(tot * .7).toFixed(1)}</b> us,  <b>${(tot * .3).toFixed(1)}</b> sy,  <b>0,0</b> ni, <b>${(100 - tot).toFixed(1)}</b> id,  <b>0,1</b> wa,  <b>0,0</b> hi,  <b>0,1</b> si,  <b>0,0</b> st\n`;
        s += `MiB Spch : <b>${m.total.toFixed(1)}</b> total, <b>${m.free.toFixed(1)}</b> free,  <b>${m.used.toFixed(1)}</b> used,  <b>${m.cache.toFixed(1)}</b> buff/cache\nMiB Swap:  <b>${sh.sys.server ? '1024,0' : '4096,0'}</b> total,  <b>${sh.sys.server ? '1024,0' : '4096,0'}</b> free,      <b>0,0</b> used. <b>${m.avail.toFixed(1)}</b> avail Spch\n\n`;
        s += `<span class="g47 f30">    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     ZEIT+ BEFEHL${' '.repeat(20)}</span>\n`;
      }
      const max = Math.max(5, t.rows() - (color ? Math.ceil(sh.sys.cores / 2) + 6 : 9));
      rows.slice(0, max).forEach(p => {
        const u = (p.user === '*' ? USER : p.user).slice(0, 9).padEnd(9), cpu = p.cpuNow.toFixed(1).padStart(5), mem = (p.mem / m.total * 100).toFixed(1).padStart(4);
        const nm = esc(color ? (p.cmd || p.name) : p.name);
        s += color ? `${String(p.pid).padStart(7)} ${u}   20   0 ${String(Math.round(p.mem * 2.6)).padStart(4)}M ${String(Math.round(p.mem)).padStart(4)}M S ${cpu} ${mem}  <span class="${p.user === 'root' ? 'f90' : ''}">${nm}</span>\n`
          : `${String(p.pid).padStart(7)} ${u} 20   0 ${String(Math.round(p.mem * 2662)).padStart(7)} ${String(Math.round(p.mem * 1024)).padStart(6)} ${String(Math.round(p.mem * 180)).padStart(6)} S ${cpu}  ${mem}   0:0${(p.pid % 9)}.${p2(p.pid % 60)} ${nm}\n`;
      });
      if (color) s += `\n<span class="g46 f30">F1</span>Hilfe  <span class="g46 f30">F3</span>Suche  <span class="g46 f30">F6</span>Sortieren  <span class="g46 f30">F9</span>Kill  <span class="g46 f30">F10</span>Ende   <span class="f90">(q = beenden)</span>`;
      pre.innerHTML = s;
    };
    draw(); const iv = setInterval(draw, color ? 1500 : 3000);
    const stop = () => { clearInterval(iv); t.endScreen(); res(0); };
    t.scrKey = e => { if (e.key === 'q' || e.key === 'F10' || (e.ctrlKey && e.key.toLowerCase() === 'c')) { e.preventDefault(); stop(); } };
    pre.addEventListener('click', () => t.el.focus());
    t.el.focus();
  });
}

function matrix(sh) {
  return new Promise(res => {
    const t = sh.term, scr = t.screen(); const cv = h('<canvas class="mx"></canvas>'); scr.appendChild(cv);
    const ctx = cv.getContext('2d'); let W, H, cols, drops;
    const size = () => { W = cv.width = scr.clientWidth; H = cv.height = scr.clientHeight; cols = Math.floor(W / 14); drops = Array.from({ length: cols }, () => Math.random() * -50); };
    size();
    const chars = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ0123456789VELA';
    const iv = setInterval(() => {
      ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(0, 0, W, H); ctx.font = '15px monospace';
      drops.forEach((y, i) => { const ch = chars[Math.random() * chars.length | 0]; ctx.fillStyle = Math.random() < 0.06 ? '#dfffdf' : '#22e55a'; ctx.fillText(ch, i * 14, y * 16); drops[i] = y * 16 > H && Math.random() > 0.97 ? 0 : y + 1; });
    }, 50);
    const p = sh.sys.procs && sh.sys.procs.add({ name: 'cmatrix', cmd: 'cmatrix', user: sh.user, cpu: 9, mem: 3, tty: 'pts/' + sh.pts });
    const stop = () => { clearInterval(iv); if (p) sh.sys.procs.remove(p.pid); t.endScreen(); res(0); };
    t.scrKey = e => { if (e.key === 'q' || e.key === 'Escape' || (e.ctrlKey && e.key.toLowerCase() === 'c')) { e.preventDefault(); stop(); } };
    t.el.focus();
  });
}

function slTrain(sh) {
  return new Promise(res => {
    const t = sh.term, scr = t.screen(); const pre = h('<pre class="sl"></pre>'); scr.appendChild(pre);
    const art = [
      '      ====        ________                ___________ ',
      '  _D _|  |_______/        \\__I_I_____===__|_________| ',
      '   |(_)---  |   H\\________/ |   |        =|___ ___|   ',
      '   /     |  |   H  |  |     |   |         ||_| |_||   ',
      '  |      |  |   H  |__--------------------| [___] |   ',
      '  | ________|___H__/__|_____/[][]~\\_______|       |   ',
      '  |/ |   |-----------I_____I [][] []  D   |=======|__ ',
      '__/ =| o |=-~~\\  /~~\\  /~~\\  /~~\\ ____Y___________|__ ',
      ' |/-=|___|=    ||    ||    ||    |_____/~\\___/        ',
      '  \\_/      \\O=====O=====O=====O_/      \\_/            '
    ];
    const cols = t.cols(); let x = cols; t.scrKey = e => e.preventDefault();
    const smoke = ['   (  )  (@@)  ( )', '  (@@@)  (  )  (@@@)', ' (   )   ( @ )   (   )'];
    const iv = setInterval(() => {
      const off = Math.max(0, x), cut = Math.max(0, -x);
      const s = [...smoke.map((l, i) => ' '.repeat(off + 6) + l.slice(cut)), ...art.map(l => ' '.repeat(off) + l.slice(cut))].map(l => l.slice(0, cols)).join('\n');
      pre.textContent = '\n\n' + s; x -= 2;
      if (x < -art[0].length) { clearInterval(iv); t.endScreen(); res(0); }
    }, 45);
    t.el.focus();
  });
}
