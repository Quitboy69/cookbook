/* fs.js — virtuelles Dateisystem: Verzeichnisse, Dateien, Symlinks, Mounts, Rechte, /proc */
const FS_ERR = {
  ENOENT: 'Datei oder Verzeichnis nicht gefunden',
  EISDIR: 'Ist ein Verzeichnis',
  ENOTDIR: 'Ist kein Verzeichnis',
  EACCES: 'Keine Berechtigung',
  EEXIST: 'Datei existiert bereits',
  ENOTEMPTY: 'Verzeichnis nicht leer',
  EINVAL: 'Ungültiges Argument',
  EBUSY: 'Das Gerät oder die Ressource ist belegt',
  ENODRIVE: 'Das System kann das angegebene Laufwerk nicht finden'
};
class FSErr extends Error {
  constructor(code, path) { super(FS_ERR[code] || code); this.code = code; this.path = path; }
}
const tnow = () => Date.now();
function mkD(c = {}, o = 'root', p = 'rwxr-xr-x') { return { t: 'd', c, o, p, m: tnow() }; }
function mkF(d = '', o = 'root', p = 'rw-r--r--') { return { t: 'f', d, o, p, m: tnow() }; }
function mkL(to, o = 'root') { return { t: 'l', to, o, p: 'rwxrwxrwx', m: tnow() }; }

/* Baut einen Baum aus einer kompakten Beschreibung:
   "text" -> Datei, {..} -> Verzeichnis, {$l:'/ziel'} -> Symlink, {$f:'text',$p:'rwx..'} -> Datei mit Rechten */
function fsBuild(spec, o = 'root') {
  if (typeof spec === 'string') return mkF(spec, o);
  if (spec.$l) return mkL(spec.$l, o);
  if (spec.$f !== undefined) return mkF(spec.$f, spec.$o || o, spec.$p || 'rw-r--r--');
  const own = spec.$o || o, c = {};
  for (const k in spec) if (k[0] !== '$') c[k] = fsBuild(spec[k], own);
  return mkD(c, own, spec.$p || (own === '*' ? 'rwxrwxrwt' : 'rwxr-xr-x'));
}

let FS_ONCHANGE = () => {};

class VFS {
  constructor(root, { ci = false, open = false, label = '', type = 'ext4' } = {}) {
    this.root = root; this.ci = ci; this.open = open; this.label = label; this.type = type;
    this.mounts = {}; this.dyn = {};
  }
  static norm(p, cwd = '/') {
    if (p === undefined || p === null || p === '') p = '.';
    const src = p.startsWith('/') ? p : cwd + '/' + p, out = [];
    for (const s of src.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); }
    return '/' + out.join('/');
  }
  static base(p) { return p === '/' ? '/' : p.slice(p.lastIndexOf('/') + 1); }
  static dir(p) { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
  changed() { FS_ONCHANGE(this); }
  mount(mp, fs) { this.mounts[mp] = fs; this.changed(); }
  umount(mp) { delete this.mounts[mp]; this.changed(); }
  loc(abs) {
    for (const mp of Object.keys(this.mounts).sort((a, b) => b.length - a.length)) {
      if (abs === mp || abs.startsWith(mp + '/')) return this.mounts[mp].loc(VFS.norm(abs.slice(mp.length) || '/'));
    }
    return [this, abs];
  }
  key(d, name, ci) {
    if (Object.prototype.hasOwnProperty.call(d.c, name)) return name;
    if (this.ci || ci) { const lk = name.toLowerCase(); return Object.keys(d.c).find(k => k.toLowerCase() === lk) || null; }
    return null;
  }
  walk(abs, o = {}, depth = 0) {
    if (depth > 24) return null;
    const follow = o.follow !== false;
    const [fs, p] = this.loc(abs);
    if (fs !== this) return fs.walk(p, o, depth);
    if (this.dyn[p]) return this.dyn[p]();
    const parts = p.split('/').filter(Boolean);
    let n = this.root, cur = '';
    for (let i = 0; i < parts.length; i++) {
      if (!n || n.t !== 'd') return null;
      let ch = null; const k = this.key(n, parts[i], o.ci);
      if (k !== null) ch = n.c[k];
      cur += '/' + (k || parts[i]);
      if (!ch && this.dyn[cur]) ch = this.dyn[cur]();
      if (!ch) return null;
      if (ch.t === 'l' && (follow || i < parts.length - 1)) {
        const target = VFS.norm(ch.to, VFS.dir(cur)), rest = parts.slice(i + 1).join('/');
        return this.walk(rest ? target + '/' + rest : target, o, depth + 1);
      }
      n = ch;
    }
    return n;
  }
  /* echter Pfad mit korrekter Groß-/Kleinschreibung (für Windows-Laufwerke) */
  realPath(abs, o = {}) {
    const [fs, p] = this.loc(abs);
    if (fs !== this) { const mp = abs.slice(0, abs.length - (p === '/' ? 0 : p.length)) ; return VFS.norm(mp + fs.realPath(p, o)); }
    let n = this.root, out = '';
    for (const part of p.split('/').filter(Boolean)) {
      if (!n || n.t !== 'd') return abs;
      const k = this.key(n, part, o.ci); if (k === null) return abs;
      out += '/' + k; n = n.c[k];
    }
    return out || '/';
  }
  stat(abs, o = {}) { return this.walk(abs, o); }
  exists(abs, o = {}) { return !!this.walk(abs, o); }
  isDir(abs, o = {}) { const n = this.walk(abs, o); return !!n && n.t === 'd'; }
  canW(node, user) { return this.open || user === 'root' || node.o === user || node.o === '*'; }
  read(abs, o = {}) {
    const n = this.walk(abs, o);
    if (!n) throw new FSErr('ENOENT', abs);
    if (n.t === 'd') throw new FSErr('EISDIR', abs);
    return n.d;
  }
  list(abs, o = {}) {
    const n = this.walk(abs, o);
    if (!n) throw new FSErr('ENOENT', abs);
    if (n.t !== 'd') throw new FSErr('ENOTDIR', abs);
    const names = Object.keys(n.c);
    const [fs, p] = this.loc(abs);
    for (const mp of Object.keys(fs.mounts)) if (VFS.dir(mp) === p && !names.includes(VFS.base(mp))) names.push(VFS.base(mp));
    return names.sort((a, b) => a.localeCompare(b, 'de', { sensitivity: 'base' }))
      .map(k => ({ name: k, node: n.c[k] || this.walk(VFS.norm(k, abs), o) }));
  }
  _parent(abs, o = {}) {
    const [fs, p] = this.loc(abs);
    if (fs !== this) return fs._parent(p, o);
    if (p === '/') throw new FSErr('EBUSY', abs);
    const d = this.walk(VFS.dir(p), o), name = VFS.base(p);
    if (!d) throw new FSErr('ENOENT', abs);
    if (d.t !== 'd') throw new FSErr('ENOTDIR', abs);
    if (d.dyn) throw new FSErr('EACCES', abs);
    return { fs: this, d, name, key: this.key(d, name, o.ci), path: p };
  }
  write(abs, data, o = {}) {
    const user = o.user || 'root';
    if (abs === '/dev/null') return;
    const { fs, d, name, key } = this._parent(abs, o);
    const n = key !== null ? d.c[key] : null;
    if (n && n.t === 'l') return this.write(VFS.norm(n.to, VFS.dir(abs)), data, o);
    if (n) {
      if (n.t === 'd') throw new FSErr('EISDIR', abs);
      if (!fs.canW(n, user)) throw new FSErr('EACCES', abs);
      n.d = o.append ? n.d + data : data; n.m = tnow();
    } else {
      if (!fs.canW(d, user)) throw new FSErr('EACCES', abs);
      d.c[name] = mkF(data, fs.open ? '*' : user, o.mode || 'rw-r--r--');
    }
    d.m = tnow(); fs.changed();
  }
  mkdir(abs, o = {}) {
    const user = o.user || 'root';
    if (o.parents) {
      let cur = '';
      for (const part of abs.split('/').filter(Boolean)) {
        cur += '/' + part;
        const n = this.walk(cur, o);
        if (n) { if (n.t !== 'd') throw new FSErr('ENOTDIR', cur); continue; }
        this.mkdir(cur, { ...o, parents: false });
      }
      return;
    }
    const { fs, d, name, key } = this._parent(abs, o);
    if (key !== null) throw new FSErr('EEXIST', abs);
    if (!fs.canW(d, user)) throw new FSErr('EACCES', abs);
    d.c[name] = mkD({}, fs.open ? '*' : user); d.m = tnow(); fs.changed();
  }
  remove(abs, o = {}) {
    const user = o.user || 'root';
    const [lfs, lp] = this.loc(abs);
    if (lfs.mounts[lp] || this.mounts[abs]) throw new FSErr('EBUSY', abs);
    const { fs, d, key } = this._parent(abs, o);
    if (key === null) throw new FSErr('ENOENT', abs);
    const n = d.c[key];
    if (n.t === 'd' && !o.recursive) {
      if (!o.dirOk) throw new FSErr('EISDIR', abs);
      if (Object.keys(n.c).length) throw new FSErr('ENOTEMPTY', abs);
    }
    if (!fs.canW(d, user)) throw new FSErr('EACCES', abs);
    delete d.c[key]; d.m = tnow(); fs.changed();
  }
  copy(src, dst, o = {}) {
    const user = o.user || 'root';
    const n = this.walk(src, o);
    if (!n) throw new FSErr('ENOENT', src);
    if (n.t === 'd' && !o.recursive) throw new FSErr('EISDIR', src);
    let target = dst;
    if (this.isDir(dst, o)) target = VFS.norm(VFS.base(src), dst);
    if (target === src) throw new FSErr('EEXIST', target);
    if (n.t === 'd' && (target + '/').startsWith(src + '/')) throw new FSErr('EINVAL', target);
    const { fs, d, name, key } = this._parent(target, o);
    if (!fs.canW(d, user)) throw new FSErr('EACCES', target);
    if (key !== null && d.c[key].t === 'd' && n.t !== 'd') throw new FSErr('EISDIR', target);
    const clone = JSON.parse(JSON.stringify(n));
    if (!o.keepOwner) { const own = fs.open ? '*' : user; (function setO(x) { x.o = own; x.m = tnow(); if (x.t === 'd') for (const k in x.c) setO(x.c[k]); })(clone); }
    d.c[key !== null ? key : name] = clone; d.m = tnow(); fs.changed();
    return target;
  }
  move(src, dst, o = {}) {
    let target = dst;
    if (this.isDir(dst, o) && VFS.norm(dst) !== VFS.norm(src)) target = VFS.norm(VFS.base(src), dst);
    if (target === src) return target;
    if ((target + '/').startsWith(src + '/')) throw new FSErr('EINVAL', target);
    const sp = this._parent(src, o);
    if (sp.key === null) throw new FSErr('ENOENT', src);
    if (!sp.fs.canW(sp.d, o.user || 'root')) throw new FSErr('EACCES', src);
    this.copy(src, target, { ...o, recursive: true, keepOwner: true });
    this.remove(src, { ...o, recursive: true });
    return target;
  }
  symlink(to, abs, o = {}) {
    const { fs, d, name, key } = this._parent(abs, o);
    if (key !== null) throw new FSErr('EEXIST', abs);
    if (!fs.canW(d, o.user || 'root')) throw new FSErr('EACCES', abs);
    d.c[name] = mkL(to, o.user || 'root'); fs.changed();
  }
  chmod(abs, mode, o = {}) {
    const n = this.walk(abs, o);
    if (!n) throw new FSErr('ENOENT', abs);
    if (!(this.open || o.user === 'root' || n.o === o.user)) throw new FSErr('EACCES', abs);
    let p = n.p.split('');
    if (/^[0-7]{3,4}$/.test(mode)) {
      p = mode.slice(-3).split('').map(x => { x = +x; return (x & 4 ? 'r' : '-') + (x & 2 ? 'w' : '-') + (x & 1 ? 'x' : '-'); }).join('').split('');
    } else {
      for (const cl of mode.split(',')) {
        const m = /^([ugoa]*)([+\-=])([rwx]+)$/.exec(cl);
        if (!m) throw new FSErr('EINVAL', mode);
        const who = (m[1] || 'a').replace('a', 'ugo');
        for (const w of who) {
          const base = { u: 0, g: 3, o: 6 }[w];
          ['r', 'w', 'x'].forEach((b, i) => {
            if (m[2] === '=') p[base + i] = m[3].includes(b) ? b : '-';
            else if (m[3].includes(b)) p[base + i] = m[2] === '+' ? b : '-';
          });
        }
      }
    }
    n.p = p.join(''); n.m = tnow(); this.changed();
  }
  chown(abs, owner, o = {}) {
    const n = this.walk(abs, o);
    if (!n) throw new FSErr('ENOENT', abs);
    if (o.user !== 'root') throw new FSErr('EACCES', abs);
    n.o = owner; this.changed();
  }
  size(n) {
    if (!n) return 0;
    if (n.t === 'd') return 4096;
    if (n.t === 'l') return n.to.length;
    if (n.sz) return n.sz;
    const d = n.d || '';
    if (d.startsWith('data:')) return Math.round((d.length - d.indexOf(',')) * 0.75);
    return new Blob([d]).size;
  }
  du(n) { if (!n) return 0; if (n.t !== 'd') return this.size(n); let s = 4096; for (const k in n.c) s += this.du(n.c[k]); return s; }
}

/* ===== Standard-Dateibäume ===== */
const USER = 'nutzer';
const HOME = '/home/' + USER;

function linuxTree() {
  const t = fsBuild({
    bin: { $l: 'usr/bin' }, sbin: { $l: 'usr/sbin' }, lib: { $l: 'usr/lib' },
    boot: {
      'vmlinuz-6.8.0-31-vela': { $f: '\x7fELF bzImage (Linux-Kernel 6.8.0-31-vela)', $p: 'rw-------' },
      'initrd.img-6.8.0-31-vela': { $f: 'gzip compressed initramfs', $p: 'rw-------' },
      grub: {
        'grub.cfg': `# Automatisch erzeugt von grub-mkconfig\nset default=0\nset timeout=5\n\nmenuentry 'Vela Linux' {\n  linux /boot/vmlinuz-6.8.0-31-vela root=UUID=3f1c2a9e-77b0-4d1e-9c55-0e1d7b6a4f21 ro quiet splash\n  initrd /boot/initrd.img-6.8.0-31-vela\n}\nmenuentry 'Windows Boot Manager (auf /dev/nvme0n1p1)' {\n  chainloader /EFI/Microsoft/Boot/bootmgfw.efi\n}\n`
      }
    },
    dev: { null: '', zero: '', tty: '', nvme0n1: '', nvme0n1p1: '', nvme0n1p2: '', nvme0n1p3: '' },
    etc: {
      hostname: 'vela\n',
      hosts: '127.0.0.1\tlocalhost\n127.0.1.1\tvela\n\n# IPv6\n::1     ip6-localhost ip6-loopback\n',
      'os-release': 'PRETTY_NAME="Vela Linux 24.04 LTS"\nNAME="Vela Linux"\nVERSION_ID="24.04"\nVERSION="24.04 LTS (Nordwind)"\nVERSION_CODENAME=nordwind\nID=vela\nID_LIKE=debian\nHOME_URL="http://vela.local/"\n',
      issue: 'Vela Linux 24.04 LTS \\n \\l\n',
      motd: '\nWillkommen bei Vela Linux 24.04 LTS (GNU/Linux 6.8.0-31-vela x86_64)\n\n * Hilfe: "help" eingeben, Handbuch: "man <befehl>"\n * Software: "sudo apt install <paket>" oder die App "Software"\n * Windows-Programme: "wine notepad" – oder die VM in "Boxen" starten\n\n',
      passwd: `root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\nmessagebus:x:101:102::/nonexistent:/usr/sbin/nologin\n${USER}:x:1000:1000:Nutzer,,,:${HOME}:/bin/bash\n`,
      group: `root:x:0:\nsudo:x:27:${USER}\naudio:x:29:${USER}\n${USER}:x:1000:\n`,
      shadow: { $f: `root:!:19800:0:99999:7:::\n${USER}:$y$j9T$Vela$k8w3lQ...:19800:0:99999:7:::\n`, $p: 'rw-r-----' },
      fstab: '# <Dateisystem>                            <Einhängepunkt> <Typ>  <Optionen>        <dump> <pass>\nUUID=3f1c2a9e-77b0-4d1e-9c55-0e1d7b6a4f21  /               ext4   errors=remount-ro 0      1\nUUID=8C2E-1A4F                             /boot/efi       vfat   umask=0077        0      1\n/dev/nvme0n1p3                             /mnt/windows    ntfs3  uid=1000,gid=1000 0      0\n',
      timezone: 'Europe/Berlin\n',
      'resolv.conf': 'nameserver 127.0.0.53\noptions edns0 trust-ad\nsearch fritz.box\n',
      'bash.bashrc': '# systemweite .bashrc für interaktive Shells\n[ -z "$PS1" ] && return\n',
      apt: { 'sources.list': 'deb http://pakete.vela.local/vela nordwind main restricted universe\ndeb http://pakete.vela.local/vela nordwind-updates main restricted universe\ndeb http://pakete.vela.local/vela nordwind-security main\n' },
      wine: { 'wine.conf': '# Wine 9.0 – Standardeinstellungen\nWindowsVersion=win10\n' },
      sudoers: { $f: 'root    ALL=(ALL:ALL) ALL\n%sudo   ALL=(ALL:ALL) ALL\n', $p: 'r--r-----' }
    },
    home: {
      [USER]: {
        $o: USER,
        Schreibtisch: {
          'Willkommen.txt': `Willkommen bei Vela Linux!\n==========================\n\nDas hier ist ein vollständiges Desktop-System im Browser.\nAlles, was du anlegst, bleibt gespeichert – auch nach einem Neustart.\n\nProbier mal:\n  • Terminal öffnen (Strg+Alt+T) und "neofetch" eingeben\n  • sudo apt install cowsay   (Passwort: vela)\n  • wine notepad              – Windows-Editor direkt unter Linux\n  • Boxen → "Windows 11 Pro" starten – komplette Windows-VM\n  • Neustart → im Bootmenü "Windows Boot Manager" wählen (Dual-Boot)\n  • /mnt/windows – die Windows-Partition, von Linux aus lesbar\n\nViel Spaß!\n`,
          'hallo.sh': { $f: '#!/bin/bash\n# Ein kleines Beispielskript\necho "Hallo $USER! Heute ist $(date +%A), der $(date +%d.%m.%Y)."\necho "Du bist im Verzeichnis: $PWD"\necho "Dateien hier: $(ls | wc -l)"\n', $p: 'rwxr-xr-x' }
        },
        Dokumente: {
          'notizen.md': '# Notizen\n\n- Vela Linux eingerichtet\n- Windows-VM in Boxen ausprobieren\n- Skripte in ~/Dokumente/skripte sammeln\n',
          'einkauf.txt': 'Milch\nBrot\nKaffee\nÄpfel\nNudeln\nKaffee\n',
          skripte: { 'backup.sh': { $f: '#!/bin/bash\n# Sichert Dokumente nach /tmp\nmkdir -p /tmp/backup\ncp -r ~/Dokumente /tmp/backup/\necho "Backup fertig: $(ls /tmp/backup/Dokumente | wc -l) Einträge gesichert."\n', $p: 'rwxr-xr-x' } }
        },
        Downloads: {
          'win11_24H2_German_x64.iso': { $f: 'CD001 ISO 9660 (Windows-Installationsmedium)' },
          'vela-server-24.04-amd64.iso': { $f: 'CD001 ISO 9660 (Vela Server Installer)' }
        },
        Bilder: {},
        Musik: {}, Videos: {}, Vorlagen: {},
        'Öffentlich': { 'LIESMICH.txt': 'Dieser Ordner wird in der Windows-VM als Laufwerk D: freigegeben.\nLege hier Dateien ab, um sie zwischen Linux und Windows zu tauschen.\n' },
        VMs: {},
        '.bashrc': '# ~/.bashrc\nalias ll=\'ls -alF\'\nalias la=\'ls -A\'\nalias l=\'ls -CF\'\nexport EDITOR=nano\n',
        '.profile': '# ~/.profile\nif [ -d "$HOME/.local/bin" ] ; then\n    PATH="$HOME/.local/bin:$PATH"\nfi\n',
        '.wine': {
          'system.reg': 'WINE REGISTRY Version 2\n;; Alle Schlüssel relativ zu \\\\Machine\n',
          'user.reg': 'WINE REGISTRY Version 2\n;; Alle Schlüssel relativ zu \\\\User\\\\S-1-5-21-0-0-0-1000\n',
          drive_c: {
            windows: {
              'notepad.exe': { $f: 'MZ\x90 PE32+ notepad', $p: 'rwxr-xr-x' },
              'explorer.exe': { $f: 'MZ\x90 PE32+ explorer', $p: 'rwxr-xr-x' },
              'regedit.exe': { $f: 'MZ\x90 PE32+ regedit', $p: 'rwxr-xr-x' },
              'winhlp32.exe': { $f: 'MZ\x90 PE32+ winhlp32', $p: 'rwxr-xr-x' },
              'win.ini': '[fonts]\n[extensions]\n[mci extensions]\n[files]\n',
              system32: {
                'cmd.exe': { $f: 'MZ\x90 PE32+ cmd', $p: 'rwxr-xr-x' },
                'notepad.exe': { $f: 'MZ\x90 PE32+ notepad', $p: 'rwxr-xr-x' },
                'taskmgr.exe': { $f: 'MZ\x90 PE32+ taskmgr', $p: 'rwxr-xr-x' },
                'winecfg.exe': { $f: 'MZ\x90 PE32+ winecfg', $p: 'rwxr-xr-x' },
                'winemine.exe': { $f: 'MZ\x90 PE32+ winemine', $p: 'rwxr-xr-x' },
                'winver.exe': { $f: 'MZ\x90 PE32+ winver', $p: 'rwxr-xr-x' },
                'calc.exe': { $f: 'MZ\x90 PE32+ calc', $p: 'rwxr-xr-x' },
                'mspaint.exe': { $f: 'MZ\x90 PE32+ mspaint', $p: 'rwxr-xr-x' },
                drivers: { etc: { hosts: '127.0.0.1 localhost\n' } }
              }
            },
            'Program Files': { 'Common Files': {}, 'Internet Explorer': {} },
            'Program Files (x86)': {},
            ProgramData: {},
            users: { [USER]: { Desktop: { 'hallo.bat': '@echo off\necho Hallo aus einer Batch-Datei unter Wine!\necho Laufwerk Z: ist dein Linux-Dateisystem.\ndir Z:\\home\n' }, Documents: {}, Downloads: {} }, Public: {} }
          }
        }
      }
    },
    mnt: { windows: {} },
    media: {}, opt: {},
    proc: {},
    root: { $p: 'rwx------', '.bashrc': '# root\n' },
    run: {}, srv: {},
    tmp: { $o: '*' },
    usr: {
      bin: {}, sbin: {}, lib: { 'os-release': { $l: '../../etc/os-release' } },
      local: { bin: {} },
      share: {
        doc: {}, backgrounds: { 'daemmerung.svg': '', 'nordlicht.svg': '', 'ozean.svg': '', 'graphit.svg': '' },
        'vela-linux': { 'LIZENZ.txt': 'Vela Linux ist ein Simulationssystem. Alle Komponenten laufen in deinem Browser.\n' }
      }
    },
    var: {
      lib: { vela: { installed: 'base-files\nbash\ncoreutils\nnano\ntree\nneofetch\nbc\ncurl\nwine\nvela-boxes\n' } },
      log: {
        syslog: '',
        'dpkg.log': '2026-11-02 09:12:44 install base-files:amd64 <keine> 13ubuntu10\n2026-11-02 09:13:02 install wine:amd64 <keine> 9.0~repack-4\n',
        'auth.log': ''
      },
      tmp: { $o: '*' }, cache: { apt: {} }
    }
  }, 'root');
  t.p = 'rwxr-xr-x';
  return t;
}

/* Windows-Partition (Dual-Boot, unter Linux /mnt/windows) und Windows-VM-Festplatten */
function windowsTree(label = 'Windows') {
  const exe = n => ({ $f: 'MZ\x90\x00 PE32+ executable ' + n });
  return fsBuild({
    $o: '*',
    Windows: {
      System32: {
        'cmd.exe': exe('cmd'), 'notepad.exe': exe('notepad'), 'calc.exe': exe('calc'), 'mspaint.exe': exe('mspaint'),
        'Taskmgr.exe': exe('taskmgr'), 'winver.exe': exe('winver'), 'SystemSettings.exe': exe('settings'), 'winmine.exe': exe('winmine'),
        'ntoskrnl.exe': exe('kernel'), 'hal.dll': exe('hal'), 'kernel32.dll': exe('kernel32'), 'user32.dll': exe('user32'),
        drivers: { etc: { hosts: '# Copyright (c) 1993-2009 Microsoft Corp.\n#\n# Dies ist eine HOSTS-Beispieldatei.\n127.0.0.1       localhost\n::1             localhost\n' } },
        config: {}
      },
      'explorer.exe': exe('explorer'), 'win.ini': '; for 16-bit app support\n[fonts]\n[extensions]\n[files]\n',
      Temp: {}, Fonts: {}, Logs: {}
    },
    'Program Files': { 'Common Files': {}, 'Windows NT': { Zubehör: { 'wordpad.exe': exe('wordpad') } } },
    'Program Files (x86)': {},
    ProgramData: {},
    Users: {
      [USER]: {
        Desktop: { 'Notiz.txt': `Hallo aus ${label}!\r\nDiese Datei liegt auf C:\\Users\\${USER}\\Desktop.\r\n`, 'hallo.bat': '@echo off\r\necho Hallo %USERNAME%!\r\necho Heute ist der %DATE%.\r\nver\r\n' },
        Dokumente: { 'Bericht.txt': 'Quartalsbericht\r\n===============\r\n\r\nUmsatz: steigend\r\nNächster Schritt: Präsentation vorbereiten\r\n' },
        Downloads: {}, Bilder: {}, Musik: {}, Videos: {}
      },
      Public: { Dokumente: {} }
    }
  }, '*');
}

function serverTree() {
  return fsBuild({
    bin: { $l: 'usr/bin' },
    etc: {
      hostname: 'vela-server\n',
      'os-release': 'PRETTY_NAME="Vela Server 24.04 LTS"\nNAME="Vela Server"\nVERSION_ID="24.04"\nID=vela\n',
      motd: '\nWillkommen bei Vela Server 24.04 LTS (GNU/Linux 6.8.0-31-vela x86_64)\n\n  Systemlast:  0.08            Prozesse:   97\n  Festplatte:  12% von 19,6 GB  Benutzer:   1\n  Speicher:    18%             IPv4 enp1s0: 10.0.2.15\n\n',
      passwd: 'root:x:0:0:root:/root:/bin/bash\nadmin:x:1000:1000:Admin:/home/admin:/bin/bash\n',
      hosts: '127.0.0.1 localhost\n127.0.1.1 vela-server\n',
      nginx: { 'nginx.conf': 'user www-data;\nworker_processes auto;\n\nhttp {\n    server {\n        listen 80;\n        root /var/www/html;\n    }\n}\n' }
    },
    home: { admin: { $o: 'admin', '.bashrc': "alias ll='ls -alF'\n", 'README.txt': 'Server-VM in Boxen.\nKein Desktop – nur Konsole. Probier: neofetch, df -h, ip a, systemctl status\n' } },
    proc: {}, root: { $p: 'rwx------' }, tmp: { $o: '*' },
    usr: { bin: {}, sbin: {}, local: { bin: {} } },
    var: { lib: { vela: { installed: 'base-files\nbash\ncoreutils\nnano\ntree\nneofetch\nbc\ncurl\nopenssh-server\n' } }, log: { syslog: '' }, www: { html: { 'index.html': '<h1>Es funktioniert!</h1>\n' } } }
  }, 'root');
}
