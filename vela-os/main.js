/* main.js — Start, Bootloader, Anmeldung, Desktop-Shell, Wine, virtuelle Maschinen */
{
/* ===== Speicher ===== */
const store = {
  get(k, d) { try { const v = localStorage.getItem('vela.' + k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('vela.' + k, JSON.stringify(v)); return true; } catch (_) { return false; } },
  del(k) { try { localStorage.removeItem('vela.' + k); } catch (_) {} }
};
const DEF_VMS = () => [
  { id: 'win11', name: 'Windows 11 Pro', os: 'win', ram: 4096, cpus: 4, disk: 'Windows 11 Pro.qcow2' },
  { id: 'srv', name: 'Vela Server 24.04', os: 'srv', ram: 1024, cpus: 1, disk: 'Vela Server.qcow2' }
];
window.CFG = Object.assign({ pw: 'vela', display: 'Nutzer', wall: 'daemmerung', theme: 'system', accent: '#4c8dff', host: 'vela', wwall: 'Blüte', clock24: true, winever: 'Windows 10', first: true, vms: DEF_VMS() }, store.get('cfg', {}));
window.saveCfg = () => store.set('cfg', CFG);
const fsData = store.get('fs', null), winData = store.get('win', null);
window.LFS = new VFS(fsData || linuxTree());
window.WFS = new VFS(winData || windowsTree('Windows (Dual-Boot)'), { ci: true, open: true, type: 'ntfs3', label: 'Windows' });
LFS.mount('/mnt/windows', WFS);
if (CFG.winUnmounted) LFS.umount('/mnt/windows');
let saveT = null, lastWarn = 0;
const saveAll = () => { clearTimeout(saveT); saveT = setTimeout(() => { const a = store.set('fs', LFS.root), b = store.set('win', WFS.root); if ((!a || !b) && Date.now() - lastWarn > 20000) { lastWarn = Date.now(); notify('Speicher voll', 'Der Browser-Speicher ist voll – Änderungen werden evtl. nicht gesichert. Große Bilder löschen hilft.'); } }, 400); };
const FS_W = new Set(); let fsT = null;
const diskT = {};
FS_ONCHANGE = fs => {
  if (fs.vmDisk) { clearTimeout(diskT[fs.vmDisk]); diskT[fs.vmDisk] = setTimeout(() => flushDisk(fs), 700); }
  else saveAll();
  clearTimeout(fsT); fsT = setTimeout(() => FS_W.forEach(f => { try { f(); } catch (e) { console.error(e); } }), 120);
};
window.watchFS = fn => { FS_W.add(fn); return () => FS_W.delete(fn); };
const PKG_L = new Set(); window.onPkg = fn => { PKG_L.add(fn); return () => PKG_L.delete(fn); };
PKG_HOOK = (fs) => { if (fs === LFS) { PKG_L.forEach(f => f()); renderDock(); } };
const VM_L = new Set(); window.onVM = fn => { VM_L.add(fn); return () => VM_L.delete(fn); };
window.VM_RUN = {};
window.storageBytes = () => { let n = 0; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('vela.')) n += (localStorage.getItem(k) || '').length * 2; } } catch (_) {} return n; };
/* /proc und /dev dynamisch */
LFS.dyn['/proc'] = () => { const d = mkD({}, 'root', 'r-xr-xr-x'); d.dyn = true; ['cpuinfo', 'meminfo', 'uptime', 'version', 'loadavg', 'mounts'].forEach(k => { d.c[k] = LFS.dyn['/proc/' + k](); }); return d; };
LFS.dyn['/proc/cpuinfo'] = () => mkF(Array.from({ length: 16 }, (_, i) => `processor\t: ${i}\nvendor_id\t: AuthenticAMD\nmodel name\t: ${LSYS.cpu}\ncpu MHz\t\t: ${(1400 + Math.random() * 3700).toFixed(3)}\ncache size\t: 1024 KB\ncpu cores\t: 8\n`).join('\n'), 'root', 'r--r--r--');
LFS.dyn['/proc/meminfo'] = () => { const m = memStats(LSYS); return mkF(`MemTotal:       ${m.total * 1024} kB\nMemFree:        ${Math.round(m.free * 1024)} kB\nMemAvailable:   ${Math.round(m.avail * 1024)} kB\nCached:         ${m.cache * 1024} kB\nSwapTotal:       4194300 kB\nSwapFree:        4194300 kB\n`, 'root', 'r--r--r--'); };
LFS.dyn['/proc/uptime'] = () => mkF(`${((Date.now() - LSYS.boot) / 1000).toFixed(2)} ${((Date.now() - LSYS.boot) / 1000 * 14.2).toFixed(2)}\n`, 'root', 'r--r--r--');
LFS.dyn['/proc/version'] = () => mkF(`Linux version ${LSYS.kernel} (buildd@vela-builder) (gcc 13.2.0) #31-Vela SMP PREEMPT_DYNAMIC\n`, 'root', 'r--r--r--');
LFS.dyn['/proc/loadavg'] = () => mkF(`0.42 0.36 0.30 1/${LP.list.length + 118} ${LP.next}\n`, 'root', 'r--r--r--');
LFS.dyn['/proc/mounts'] = () => mkF(`/dev/nvme0n1p2 / ext4 rw,relatime 0 0\nproc /proc proc rw 0 0\n${LFS.mounts['/mnt/windows'] ? '/dev/nvme0n1p3 /mnt/windows ntfs3 rw,uid=1000 0 0\n' : ''}`, 'root', 'r--r--r--');
LFS.dyn['/dev/random'] = () => mkF('', 'root', 'rw-rw-rw-'); LFS.dyn['/dev/urandom'] = LFS.dyn['/dev/random'];

/* ===== Prozesse & System ===== */
window.LP = new ProcTable();
const baseProcs = () => {
  LP.list.length = 0;
  [[1, 'systemd', '/sbin/init splash', 'root', 0.1, 12], [2, 'kthreadd', '[kthreadd]', 'root', 0, 0], [312, 'systemd-journal', '/usr/lib/systemd/systemd-journald', 'root', 0.1, 24], [348, 'systemd-udevd', '/usr/lib/systemd/systemd-udevd', 'root', 0, 8], [612, 'systemd-resolve', '/usr/lib/systemd/systemd-resolved', 'systemd+', 0, 13], [702, 'NetworkManager', '/usr/sbin/NetworkManager --no-daemon', 'root', 0.1, 21], [705, 'dbus-daemon', '@dbus-daemon --system --address=systemd:', 'messagebus', 0.1, 6], [744, 'wpa_supplicant', '/sbin/wpa_supplicant -u -s -O DIR=/run/wpa_supplicant', 'root', 0, 7], [751, 'cron', '/usr/sbin/cron -f -P', 'root', 0, 3], [890, 'cupsd', '/usr/sbin/cupsd -l', 'root', 0, 12], [1044, 'gdm3', '/usr/sbin/gdm3', 'root', 0, 9], [1288, 'Xwayland', '/usr/bin/Xwayland :0 -rootless', USER, 0.4, 74], [1302, 'vela-shell', '/usr/bin/vela-shell', USER, 2.1, 310], [1340, 'pipewire', '/usr/bin/pipewire', USER, 0.3, 18], [1342, 'wireplumber', '/usr/bin/wireplumber', USER, 0.1, 22], [1390, 'gvfsd', '/usr/libexec/gvfsd', USER, 0, 8], [1455, 'tracker-miner-f', '/usr/libexec/tracker-miner-fs-3', USER, 0.2, 61]]
    .forEach(([pid, name, cmd, user, cpu, mem]) => LP.add({ pid, name, cmd, user, cpu, mem }));
  LP.next = Math.max(LP.next, 2400);
  LP.get(1).onkill = () => { setTimeout(() => panic('Attempted to kill init! exitcode=0x00000009'), 200); };
  LP.get(1302).onkill = () => { setTimeout(() => { notify('Vela Shell abgestürzt', 'Die Sitzung wurde beendet.'); logout(); }, 100); };
};
window.LSYS = {
  host: CFG.host, os: 'Vela Linux 24.04 LTS', kernel: '6.8.0-31-vela', model: 'Vela Laptop 14 (VL14-A)', cpu: 'AMD Ryzen 7 7840U w/ Radeon 780M Graphics', cores: 16, gpu: 'AMD Radeon 780M (RADV PHOENIX)', ramMB: 15688, gui: true, procs: LP, boot: Date.now(), ip: '192.168.178.42', net: true,
  checkPw: p => p === CFG.pw, setPw: p => { CFG.pw = p; saveCfg(); },
  launch: (a, o) => launch(a, o), open: p => openPath(p), wine: (...a) => wineRun(...a), power: a => power(a),
  mountWin: on => { if (on) { LFS.mount('/mnt/windows', WFS); CFG.winUnmounted = false; } else { LFS.umount('/mnt/windows'); CFG.winUnmounted = true; } saveCfg(); },
  log: m => sysLog(m), wiped: () => { CFG.wiped = true; saveCfg(); }
};
function sysLog(m) { const d = new Date(); try { LFS.write('/var/log/syslog', `${MON[d.getMonth()]} ${String(d.getDate()).padStart(2)} ${d.toTimeString().slice(0, 8)} ${LSYS.host} ${m}\n`, { user: 'root', append: true }); const n = LFS.walk('/var/log/syslog'); if (n && n.d.length > 40000) n.d = n.d.slice(-30000); } catch (_) {} }
/* Pakete für die Kommandos in /usr/bin */
(function syncBin() {
  const inst = Pkg.list(LFS);
  for (const n of Object.keys(CMDS)) { const pk = Pkg.owner(n); if (pk && !inst.has(pk)) continue; if (!LFS.exists('/usr/bin/' + n)) try { LFS.write('/usr/bin/' + n, ELF, { mode: 'rwxr-xr-x' }); } catch (_) {} }
})();

/* ===== Aussehen ===== */
window.ACCENTS = ['#4c8dff', '#ff6b4a', '#2fbf71', '#b06bff', '#ff4f8b', '#e8a317'];
window.WALLS = {
  daemmerung: { name: 'Dämmerung', sky: ['#120d33', '#3b1d6e', '#a33f7a', '#f5935c'], ridge: ['#7c3d7c', '#5a2b6b', '#3d1d55', '#26133e', '#150a26'], stars: 140, glow: '#ffd29a' },
  nordlicht: { name: 'Nordlicht', sky: ['#020814', '#05203a', '#0a4152', '#155f60'], ridge: ['#16424f', '#0f3341', '#0a2533', '#061925', '#030e17'], stars: 180, glow: '#9dffd8', aurora: true },
  ozean: { name: 'Ozean', sky: ['#0a2a5e', '#1b5da6', '#5fa8e0', '#cfe8f7'], ridge: ['#4f86b8', '#346a9f', '#245385', '#163d69', '#0c2a4f'], stars: 0, glow: '#fff6dc' },
  graphit: { name: 'Graphit', sky: ['#121317', '#1a1c22', '#23252d', '#2c2f38'], ridge: ['#3a3d47', '#30333c', '#262830', '#1d1f26', '#15161b'], stars: 30, glow: '#9aa3b8' }
};
const wallCache = {};
window.wallURL = k => {
  if (wallCache[k]) return wallCache[k];
  const w = WALLS[k] || WALLS.daemmerung; let s = 11 + k.length * 7;
  const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const W = 1600, H = 1000; let stars = '', ridges = '', aur = '';
  for (let i = 0; i < w.stars; i++) stars += `<circle cx="${(rnd() * W) | 0}" cy="${(rnd() * H * 0.55) | 0}" r="${(rnd() * 1.3 + 0.35).toFixed(2)}" fill="#fff" opacity="${(rnd() * 0.7 + 0.2).toFixed(2)}"/>`;
  if (w.aurora) for (let a = 0; a < 3; a++) { let d = `M0 ${300 + a * 50}`; for (let x = 0; x <= W; x += 100) d += ` Q${x + 50} ${200 + a * 60 + rnd() * 140} ${x + 100} ${260 + a * 50 + rnd() * 80}`; aur += `<path d="${d}" stroke="url(#au)" stroke-width="${70 - a * 15}" fill="none" opacity="${0.35 - a * 0.08}" filter="url(#bl)"/>`; }
  w.ridge.forEach((c, i) => {
    const base = H * (0.52 + i * 0.085), amp = 120 - i * 18; let d = `M0 ${H}L0 ${base}`;
    const step = 70 + i * 25; let y = base;
    for (let x = 0; x <= W + step; x += step) { y = base - Math.abs(Math.sin(x / (210 + i * 90) + i * 1.7)) * amp - rnd() * amp * 0.35; d += ` L${x} ${y.toFixed(1)}`; }
    ridges += `<path d="${d} L${W} ${H}Z" fill="${c}"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1">${w.sky.map((c, i) => `<stop offset="${(i / (w.sky.length - 1) * 0.62).toFixed(2)}" stop-color="${c}"/>`).join('')}</linearGradient><radialGradient id="gl"><stop offset="0" stop-color="${w.glow}" stop-opacity=".95"/><stop offset=".25" stop-color="${w.glow}" stop-opacity=".35"/><stop offset="1" stop-color="${w.glow}" stop-opacity="0"/></radialGradient><linearGradient id="au" x1="0" x2="1"><stop offset="0" stop-color="#4dffb5"/><stop offset=".5" stop-color="#7ae8ff"/><stop offset="1" stop-color="#b98cff"/></linearGradient><filter id="bl" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation="22"/></filter></defs><rect width="${W}" height="${H}" fill="url(#sk)"/>${stars}${aur}<circle cx="${W * 0.68}" cy="${H * 0.47}" r="300" fill="url(#gl)"/><circle cx="${W * 0.68}" cy="${H * 0.47}" r="38" fill="${w.glow}" opacity=".9"/>${ridges}</svg>`;
  return (wallCache[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
};
window.SAIL_SVG = '<svg class="ico" viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="vsl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffc06b"/><stop offset="1" stop-color="#ff5b6e"/></linearGradient><linearGradient id="vsj" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cc4ff"/><stop offset="1" stop-color="#3f6dff"/></linearGradient></defs><path d="M25.5 4v30H41z" fill="url(#vsl)"/><path d="M22.5 9v25H8z" fill="url(#vsj)"/><path d="M5 37h38l-4.5 6.5h-29z" fill="#eef2f8"/></svg>';
const themeNow = () => CFG.theme === 'system' ? (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) : CFG.theme;
window.applyLook = () => {
  const r = document.documentElement; r.dataset.os = themeNow(); r.style.setProperty('--acc', CFG.accent);
  const u = `url("${wallURL(CFG.wall)}")`; $$('.v-wall').forEach(el => el.style.backgroundImage = u);
};
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook); new MutationObserver(applyLook).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); } catch (_) {}

/* ===== DOM ===== */
const S = $('#screen');
/* Verläufe der Symbole einmal sichtbar definieren – sonst fehlen sie, wenn das erste Vorkommen ausgeblendet ist */
(() => { const all = [...Object.values(ICON), ...Object.values(WICON), SAIL_SVG, WIN_LOGO].join(''); const defs = [...new Set(all.match(/<defs>[\s\S]*?<\/defs>/g) || [])]; document.body.insertAdjacentHTML('afterbegin', `<svg id="svgdefs" aria-hidden="true" focusable="false">${defs.join('')}</svg>`); })();
$('#splash-logo').innerHTML = SAIL_SVG;
const scr = id => { $$('#screen > .scr').forEach(x => x.hidden = x.id !== id); };
window.LAYER = { modal: $('#modal'), menu: $('#menus') };
/* Fokus auf Elemente am Rand darf den Bildschirm nicht verschieben */
document.addEventListener('scroll', e => { const t = e.target; if (t && t.matches && t.matches('#screen, .scr, #wins, .wos, .w-wins, .vm-scr, .wos-host, .win')) { t.scrollTop = 0; t.scrollLeft = 0; } }, true);
const DESK = $('#desktop');
window.LWM = new WM($('#wins'), { chrome: 'linux', reserveBottom: 0, onchange: () => renderDock() });

/* ===== Benachrichtigungen ===== */
const NOTES = [];
window.notify = (title, body = '', icon) => {
  NOTES.unshift({ title, body, t: Date.now() }); NOTES.length = Math.min(NOTES.length, 20);
  const el = h(`<div class="toast" role="status"><span class="toast-i">${icon || SAIL_SVG}</span><span><b>${esc(title)}</b><small>${esc(body)}</small></span></div>`);
  const box = DESK.hidden ? null : $('#toasts');
  if (!box) return; box.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 4200);
  el.onclick = () => el.remove();
};

/* ===== Programme starten ===== */
window.launch = (id, args = {}) => {
  const app = APPS[id]; if (!app) return null;
  if (app.pkg && !Pkg.has(LFS, app.pkg)) { notify(`${app.name} ist nicht installiert`, `Installiere »${app.pkg}« über die App Software.`); launch('software'); return null; }
  if (app.single) { const ex = LWM.wins.find(w => w.app === id && w.chrome === 'linux'); if (ex) { LWM.focus(ex); return ex; } }
  const proc = LP.add({ name: app.proc, cmd: '/usr/bin/' + app.proc + (args.path ? ' ' + args.path : ''), user: USER, cpu: app.cpu || 0.4, mem: app.mem || 40 });
  const win = LWM.open({ title: app.name, icon: ICON[app.icon], app: id, w: app.w, h: app.h, resizable: app.resizable, onClose: () => LP.remove(proc.pid) });
  proc.onkill = () => win.close(true);
  win.proc = proc;
  try { app.mount(win, args); } catch (e) { console.error(e); win.body.innerHTML = `<p class="fm-empty">Programmfehler: ${esc(e.message)}</p>`; }
  sysLog(`vela-shell[1302]: Starte ${app.proc} (PID ${proc.pid})`);
  return win;
};
window.openPath = abs => {
  const n = LFS.walk(abs); if (!n) return notify('Datei nicht gefunden', abs);
  if (n.t === 'd') return launch('files', { path: abs });
  const nm = VFS.base(abs).toLowerCase(), d = n.d || '';
  if (/\.exe$/.test(nm) || d.startsWith('MZ')) return wineRun(abs);
  if (/\.(bat|cmd)$/.test(nm)) { if (!Pkg.has(LFS, 'wine')) return notify('Wine fehlt', 'Batch-Dateien brauchen Wine.'); return WINE_CTX.launch('cmd', { bat: linToWin(abs) }); }
  if (/\.(png|jpe?g|gif|svg|webp|bmp)$/.test(nm) || d.startsWith('data:image')) return launch('viewer', { path: abs });
  if (/\.(iso|qcow2)$/.test(nm)) return launch('boxes');
  if (d.startsWith('\x7fELF')) return uiDialog(LAYER.modal, { title: `»${VFS.base(abs)}« ist ein Programm`, text: 'Ausführbare Linux-Programme werden im Terminal gestartet.', buttons: [{ label: 'Schließen', value: false, cancel: true }, { label: 'Im Terminal starten', value: true, primary: true }] }).then(r => r.value && launch('terminal', { run: VFS.base(abs) }));
  return launch('editor', { path: abs });
};

/* ===== Wine ===== */
const linToWin = p => { const c = HOME + '/.wine/drive_c'; if (p === c || p.startsWith(c + '/')) return 'C:\\' + p.slice(c.length + 1).replace(/\//g, '\\'); return 'Z:' + p.replace(/\//g, '\\'); };
window.WINE_CTX = {
  drives: new WinDrives({ C: { fs: LFS, root: HOME + '/.wine/drive_c', label: 'Wine', size: 216.8e9, used: 38.2e9 }, Z: { fs: LFS, root: '/', label: 'Linux', size: 216.8e9, used: 38.2e9 } }),
  wm: LWM, procs: LP, mode: 'wine', host: 'VELA', os: null, layer: LAYER.modal, menuLayer: LAYER.menu, ram: 15688, cpus: 16, cpu: LSYS.cpu,
  paths: { home: `C:\\users\\${USER}`, desktop: `C:\\users\\${USER}\\Desktop`, docs: `C:\\users\\${USER}\\Documents`, downloads: `C:\\users\\${USER}\\Downloads`, pics: `C:\\users\\${USER}\\Documents` },
  launch: (k, a) => winLaunch(WINE_CTX, k, a), notify: (t, b) => notify(t, b, ICON.wine)
};
window.wineRun = async (target, args = [], sh, io) => {
  const err = m => { if (io) io.err(m + '\n'); else uiDialog(LAYER.modal, { title: 'Wine', text: m }); };
  if (!Pkg.has(LFS, 'wine')) { err('wine: Wine ist nicht installiert (sudo apt install wine)'); return 127; }
  let abs = null;
  if (target.includes('/') || (sh && /\.exe$/i.test(target) && LFS.exists(sh.abs(target)))) { abs = sh ? sh.abs(target) : target; if (!LFS.exists(abs)) { err(`wine: cannot find L"${linToWin(abs).replace(/\\/g, '\\\\')}"`); return 1; } }
  let key = target === 'winecfg' ? 'winecfg' : exeKey(target);
  if (/^[a-z]:\\/i.test(target)) { try { if (!WINE_CTX.drives.exists(target)) { err(`wine: cannot find L"${target}"`); return 1; } } catch (_) { err('wine: Laufwerk nicht gefunden'); return 1; } }
  if (!key) { err(abs ? `wine: Anwendung konnte nicht gestartet werden: »${VFS.base(abs)}« ist keine gültige Win32-Anwendung.` : `wine: cannot find L"C:\\\\windows\\\\system32\\\\${target}${/\.exe$/i.test(target) ? '' : '.exe'}"`); return 1; }
  if (io) io.err(`${C.dim}0024:fixme:hid:handle_IRP_MN_QUERY_ID Unhandled type 00000005\n0024:fixme:ntdll:NtQuerySystemInformation info_class SYSTEM_PERFORMANCE_INFORMATION${C.r}\n`);
  if (key === 'cmd' && sh && !args.length) {
    const cs = new CmdShell({ term: sh.term, ctx: WINE_CTX, cwd: linToWin(sh.cwd) });
    await cs.start(true); return 0;
  }
  const a = {}; if (args[0]) a.path = /^[a-z]:\\/i.test(args[0]) ? args[0] : linToWin(sh ? sh.abs(args[0]) : args[0]);
  if (key === 'cmd' && args[0] && /^\/[ck]$/i.test(args[0]) && args[1]) { a.path = null; a.bat = linToWin(sh ? sh.abs(args[1]) : args[1]); }
  WINE_CTX.launch(key, a); return 0;
};

/* ===== Legitimierung ===== */
const LOCK_I = '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="5" y="10" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 10V7a4 4 0 018 0v3" stroke="currentColor" stroke-width="2" fill="none"/></svg>';
window.authDialog = async text => {
  const r = await uiDialog(LAYER.modal, { title: 'Legitimierung erforderlich', icon: LOCK_I, text, html: `<p class="dlg-user"><span class="avatar">${esc(CFG.display[0])}</span>${esc(CFG.display)}</p>${CFG.pw === 'vela' ? '<p class="hint">Standardpasswort: <code>vela</code></p>' : ''}`, input: { type: 'password', placeholder: 'Passwort' }, buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Legitimieren', value: true, primary: true, validate: v => v === CFG.pw ? null : 'Das hat leider nicht funktioniert. Bitte versuchen Sie es erneut.' }] });
  return !!r.value;
};
window.changePwDialog = () => {
  let el; uiDialog(LAYER.modal, { title: 'Passwort ändern', html: '<label class="dlg-l">Aktuelles Passwort<input type="password" class="dlg-in" autocomplete="off"></label><label class="dlg-l">Neues Passwort<input type="password" class="dlg-in" autocomplete="new-password"></label><label class="dlg-l">Wiederholen<input type="password" class="dlg-in" autocomplete="new-password"></label>', onmount: e => el = e, buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Ändern', value: true, primary: true, validate: () => { const [a, b, c] = $$('input', el).map(i => i.value); if (a !== CFG.pw) return 'Das aktuelle Passwort ist falsch.'; if (b.length < 4) return 'Das neue Passwort braucht mindestens 4 Zeichen.'; if (b !== c) return 'Die Passwörter stimmen nicht überein.'; CFG.pw = b; saveCfg(); return null; } }] }).then(r => r.value && notify('Passwort geändert', 'Gilt ab sofort für Anmeldung und sudo.'));
};

/* ===== Desktop-Shell ===== */
const DOCK_PIN = ['files', 'terminal', 'editor', 'software', 'boxes', 'monitor', 'settings'];
function renderDock() {
  const D = $('#dock'); if (!D) return;
  const groups = new Map();
  DOCK_PIN.forEach(k => groups.set(k, { key: k, icon: ICON[APPS[k].icon], name: APPS[k].name, wins: [], pinned: true }));
  LWM.wins.forEach(w => {
    const key = w.chrome === 'win' ? 'w:' + w.app : w.app;
    if (!groups.has(key)) groups.set(key, { key, icon: w.chrome === 'win' ? WICON[(WINAPPS[w.app] || {}).icon || w.app] || WIN_LOGO : (w.app && w.app.startsWith('vm:') ? (w.o.icon) : ICON[(APPS[w.app] || {}).icon]) || ICON.terminal, name: w.chrome === 'win' ? (WINAPPS[w.app] || {}).title + ' (Wine)' : w.title, wins: [] });
    groups.get(key).wins.push(w);
  });
  D.innerHTML = [...groups.values()].map(g => `<button class="dk ${g.wins.length ? 'run' : ''} ${g.wins.includes(LWM.active) ? 'act' : ''}" data-k="${esc(g.key)}" title="${esc(g.name)}" aria-label="${esc(g.name)}">${g.icon}${g.wins.length ? `<i class="dots">${'<b></b>'.repeat(Math.min(3, g.wins.length))}</i>` : ''}</button>`).join('') + `<span class="dk-sep"></span><button class="dk dk-grid" title="Alle Programme" aria-label="Alle Programme">${ICON.grid}</button>`;
  D.onclick = e => {
    const b = e.target.closest('.dk'); if (!b) return;
    if (b.classList.contains('dk-grid')) return toggleOverview();
    const g = groups.get(b.dataset.k); if (!g) return;
    if (!g.wins.length) { launch(g.key); return; }
    const act = g.wins.includes(LWM.active) && !LWM.active.min;
    if (act && g.wins.length === 1) LWM.minimize(LWM.active);
    else if (act) { const i = g.wins.indexOf(LWM.active); LWM.focus(g.wins[(i + 1) % g.wins.length]); }
    else LWM.focus(g.wins[g.wins.length - 1]);
  };
  onContextOnce(D, e => {
    const b = e.target.closest && e.target.closest('.dk'); if (!b || b.classList.contains('dk-grid')) return;
    const g = groups.get(b.dataset.k); if (!g) return;
    ctxMenu(LAYER.menu, e.clientX, e.clientY - 80, [...(APPS[g.key] && !APPS[g.key].single ? [{ label: 'Neues Fenster', action: () => launch(g.key) }] : []), ...(g.wins.length ? [{ label: g.wins.length > 1 ? `Alle ${g.wins.length} Fenster schließen` : 'Schließen', action: () => g.wins.forEach(w => w.close()) }] : [])].concat(g.wins.length || (APPS[g.key] && !APPS[g.key].single) ? [] : [{ label: 'Öffnen', action: () => launch(g.key) }]));
  });
}
function onContextOnce(el, fn) { el._ctx = fn; if (!el._ctxBound) { el._ctxBound = true; onContext(el, e => el._ctx(e)); } }

let ovOpen = false;
function toggleOverview(force) {
  const O = $('#overview'); ovOpen = force === undefined ? !ovOpen : force; O.hidden = !ovOpen; $('#act-btn').classList.toggle('on', ovOpen);
  if (!ovOpen) return;
  const apps = Object.entries(APPS).filter(([k, a]) => !a.pkg || Pkg.has(LFS, a.pkg));
  const wineApps = Pkg.has(LFS, 'wine') ? [['notepad', 'Editor (Wine)'], ['cmd', 'Eingabeaufforderung (Wine)'], ['explorer', 'Explorer (Wine)'], ['winecfg', 'Wine-Konfiguration']] : [];
  O.innerHTML = `<input class="ov-q" placeholder="Programme und Fenster suchen …" aria-label="Suchen">${LWM.wins.length ? `<div class="ov-wins">${LWM.wins.map(w => `<button data-w="${w.id}"><span>${w.o.icon || ''}</span><b>${esc(w.title)}</b></button>`).join('')}</div>` : ''}<div class="ov-grid">${apps.map(([k, a]) => `<button data-a="${k}">${ICON[a.icon]}<span>${esc(a.name)}</span></button>`).join('')}${wineApps.map(([k, n]) => `<button data-wa="${k}">${WICON[(WINAPPS[k] || {}).icon || k]}<span>${esc(n)}</span></button>`).join('')}</div>`;
  const q = $('.ov-q', O); setTimeout(() => q.focus(), 30);
  q.addEventListener('input', () => { const v = q.value.toLowerCase(); $$('.ov-grid button, .ov-wins button', O).forEach(b => b.hidden = !!v && !b.textContent.toLowerCase().includes(v)); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $$('.ov-grid button, .ov-wins button', O).find(x => !x.hidden); if (b) b.click(); } if (e.key === 'Escape') toggleOverview(false); });
  O.onclick = e => { const b = e.target.closest('button'); if (!b) { if (e.target === O) toggleOverview(false); return; } toggleOverview(false); if (b.dataset.a) launch(b.dataset.a); if (b.dataset.wa) WINE_CTX.launch(b.dataset.wa, {}); if (b.dataset.w) LWM.focus(LWM.wins.find(w => w.id === +b.dataset.w)); };
}
function renderIcons() {
  const I = $('#icons'); if (!I || DESK.hidden) return;
  let files = []; try { files = LFS.list(HOME + '/Schreibtisch').filter(x => !x.name.startsWith('.')); } catch (_) {}
  I.innerHTML = `<button class="di" data-p="${HOME}"><span>${ICON.home}</span><b>Persönlicher Ordner</b></button>` + files.map(f => `<button class="di" data-p="${esc(HOME + '/Schreibtisch/' + f.name)}"><span>${fileIcon(f.name, f.node)}</span><b>${esc(f.name)}</b></button>`).join('');
}
function deskEvents() {
  const I = $('#icons');
  I.addEventListener('dblclick', e => { const b = e.target.closest('.di'); if (b) openPath(b.dataset.p); });
  I.addEventListener('click', e => { const b = e.target.closest('.di'); $$('.di', I).forEach(x => x.classList.toggle('sel', x === b)); if (b && matchMedia('(pointer:coarse)').matches) openPath(b.dataset.p); });
  I.addEventListener('keydown', e => { const b = e.target.closest('.di'); if (b && e.key === 'Enter') openPath(b.dataset.p); });
  onContext(I, e => {
    const b = e.target.closest && e.target.closest('.di');
    if (b && b.dataset.p !== HOME) {
      const p = b.dataset.p;
      ctxMenu(LAYER.menu, e.clientX, e.clientY, [{ label: 'Öffnen', action: () => openPath(p) }, ...(LFS.isDir(p) ? [] : [{ label: 'Mit Texteditor öffnen', action: () => launch('editor', { path: p }) }]), '-',
        { label: 'Umbenennen …', action: async () => { const r = await uiDialog(LAYER.modal, { title: 'Umbenennen', input: { value: VFS.base(p) }, buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Umbenennen', value: true, primary: true }] }); if (r.value && r.input.trim()) try { LFS.move(p, VFS.norm(r.input.trim(), VFS.dir(p)), { user: USER }); } catch (er) { notify('Fehler', er.message); } } },
        { label: 'Löschen', action: async () => { const r = await uiDialog(LAYER.modal, { title: `»${VFS.base(p)}« löschen?`, buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Löschen', value: true, primary: true, danger: true }] }); if (r.value) try { LFS.remove(p, { recursive: true, user: USER }); } catch (er) { notify('Fehler', er.message); } } }]);
      return;
    }
    const dp = HOME + '/Schreibtisch';
    ctxMenu(LAYER.menu, e.clientX, e.clientY, [
      { label: 'Neuer Ordner', action: () => { let n = 'Neuer Ordner', i = 2; while (LFS.exists(dp + '/' + n)) n = `Neuer Ordner ${i++}`; LFS.mkdir(dp + '/' + n, { user: USER }); } },
      { label: 'Neues Dokument', action: () => { let n = 'Neues Dokument.txt', i = 2; while (LFS.exists(dp + '/' + n)) n = `Neues Dokument ${i++}.txt`; LFS.write(dp + '/' + n, '', { user: USER }); } },
      '-', { label: 'Im Terminal öffnen', action: () => launch('terminal', { cwd: dp }) }, { label: 'Hintergrund ändern …', action: () => launch('settings', { page: 'bg' }) }, { label: 'Einstellungen', action: () => launch('settings', {}) }
    ]);
  });
  $('#act-btn').onclick = () => toggleOverview();
  $('#clock').onclick = e => { e.stopPropagation(); togglePanel('cal'); };
  $('#tray').onclick = e => { e.stopPropagation(); togglePanel('sys'); };
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.panel,#clock,#tray')) togglePanel(null); });
  document.addEventListener('keydown', e => {
    if (DESK.hidden) return;
    if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 't') { e.preventDefault(); launch('terminal'); }
    if (e.key === 'Escape' && ovOpen) toggleOverview(false);
    if (e.altKey && e.key === 'F2') { e.preventDefault(); toggleOverview(true); }
  });
}
let panel = null, battery = { level: 0.87, charging: false };
try { navigator.getBattery && navigator.getBattery().then(b => { const up = () => { battery = { level: b.level, charging: b.charging }; tickClock(); }; up(); b.addEventListener('levelchange', up); b.addEventListener('chargingchange', up); }).catch(() => {}); } catch (_) {}
const SYS = { vol: 70, bright: 100, wifi: true, bt: false, night: false };
function togglePanel(which) {
  $$('.panel').forEach(p => p.remove());
  if (!which || which === panel) { panel = null; return; } panel = which;
  const P = h(`<div class="panel panel-${which}"></div>`); DESK.appendChild(P);
  if (which === 'cal') {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth(), first = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
    P.innerHTML = `<div class="cal-l"><h4>Benachrichtigungen</h4>${NOTES.length ? NOTES.slice(0, 6).map(x => `<div class="nt"><b>${esc(x.title)}</b><small>${esc(x.body)}</small><time>${new Date(x.t).toTimeString().slice(0, 5)}</time></div>`).join('') + '<button class="btn nt-clear">Alle löschen</button>' : '<p class="hint">Keine Benachrichtigungen</p>'}</div><div class="cal-r"><small>${DAYL[d.getDay()]}</small><b>${d.getDate()}. ${MONL[m]} ${y}</b><div class="calg">${DAYS.slice(1).concat('So').map(x => `<i>${x}</i>`).join('')}${'<span></span>'.repeat(first)}${Array.from({ length: n }, (_, i) => `<span class="${i + 1 === d.getDate() ? 'on' : ''}">${i + 1}</span>`).join('')}</div></div>`;
    const c = $('.nt-clear', P); if (c) c.onclick = () => { NOTES.length = 0; togglePanel(null); };
  } else {
    P.innerHTML = `<div class="qs-top"><span class="qs-bat">${Math.round(battery.level * 100)} %${battery.charging ? ' · lädt' : ''}</span><button class="ib" data-a="settings" title="Einstellungen" aria-label="Einstellungen">⚙</button><button class="ib" data-a="lock" title="Sperren" aria-label="Sperren">${LOCK_I}</button><button class="ib" data-a="power" title="Ein/Aus" aria-label="Ein/Aus">⏻</button></div>
      <label class="qs-sl"><span>Lautstärke</span><input type="range" data-s="vol" min="0" max="100" value="${SYS.vol}"></label><label class="qs-sl"><span>Helligkeit</span><input type="range" data-s="bright" min="30" max="100" value="${SYS.bright}"></label>
      <div class="qs-tg">${[['wifi', 'WLAN', 'FRITZ!Box 7590'], ['bt', 'Bluetooth', ''], ['night', 'Nachtlicht', ''], ['dark', 'Dunkler Stil', '']].map(([k, l, sub]) => `<button data-t="${k}" class="${(k === 'dark' ? themeNow() === 'dark' : SYS[k]) ? 'on' : ''}"><b>${l}</b><small>${k === 'wifi' ? (SYS.wifi ? sub : 'Aus') : (k === 'dark' ? (themeNow() === 'dark' ? 'An' : 'Aus') : (SYS[k] ? 'An' : 'Aus'))}</small></button>`).join('')}</div>`;
    P.addEventListener('input', e => { const k = e.target.dataset.s; if (!k) return; SYS[k] = +e.target.value; if (k === 'bright') S.style.filter = SYS.bright < 100 ? `brightness(${SYS.bright / 100})` : ''; });
    P.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.t) { const k = b.dataset.t; if (k === 'dark') { CFG.theme = themeNow() === 'dark' ? 'light' : 'dark'; saveCfg(); applyLook(); } else { SYS[k] = !SYS[k]; if (k === 'wifi') { LSYS.net = SYS.wifi; notify(SYS.wifi ? 'Verbunden' : 'WLAN ausgeschaltet', SYS.wifi ? 'FRITZ!Box 7590' : ''); } if (k === 'night') $('#night').hidden = !SYS.night; } tickClock(); panel = null; togglePanel('sys'); }
      if (b.dataset.a === 'settings') { togglePanel(null); launch('settings'); }
      if (b.dataset.a === 'lock') { togglePanel(null); power('lock'); }
      if (b.dataset.a === 'power') { togglePanel(null); powerMenu(); }
    });
  }
}
async function powerMenu() {
  const r = await uiDialog(LAYER.modal, { title: 'Ausschalten', text: 'Was möchtest du tun?', buttons: [{ label: 'Abbrechen', value: null, cancel: true }, { label: 'Abmelden', value: 'logout' }, { label: 'Neu starten', value: 'reboot' }, { label: 'Ausschalten', value: 'off', primary: true, danger: true }] });
  if (r.value) power(r.value);
}
window.tickClock = () => {
  const c = $('#clock'); if (!c) return; const d = new Date();
  const hh = CFG.clock24 !== false ? p2(d.getHours()) : ((d.getHours() % 12) || 12), ap = CFG.clock24 !== false ? '' : (d.getHours() < 12 ? ' AM' : ' PM');
  c.textContent = `${DAYS[d.getDay()]} ${d.getDate()}. ${MON[d.getMonth()]}  ${hh}:${p2(d.getMinutes())}${ap}`;
  const t = $('#tray'); if (t) t.innerHTML = `${SYS.wifi ? '<svg viewBox="0 0 24 24" class="ti"><path d="M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><circle cx="12" cy="19.5" r="1.5" fill="currentColor"/></svg>' : '<svg viewBox="0 0 24 24" class="ti"><path d="M3 3l18 18M8.5 16a5 5 0 017 0" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>'}<svg viewBox="0 0 24 24" class="ti"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>${SYS.vol ? '<path d="M16 8.5a5 5 0 010 7" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>' : ''}</svg><span class="bat"><i style="width:${Math.round(battery.level * 100)}%"></i></span><span class="batp">${Math.round(battery.level * 100)} %</span>`;
  const lc = $('#login-clock'); if (lc) lc.innerHTML = `<b>${p2(d.getHours())}:${p2(d.getMinutes())}</b><span>${DAYL[d.getDay()]}, ${d.getDate()}. ${MONL[d.getMonth()]}</span>`;
};
setInterval(tickClock, 10000);

/* ===== Energie / Sitzungen ===== */
let session = false;
window.power = async act => {
  if (act === 'lock') { showLogin(true); return; }
  if (act === 'logout') return logout();
  await endSession(act === 'reboot' ? 'Neustart' : 'Ausschalten');
  if (act === 'reboot') toGrub(); else powerOff();
};
function logout() { Object.values(VM_RUN).forEach(r => r.power('off', true)); LWM.closeAll(); session = false; toggleOverview(false); togglePanel(null); sysLog('gdm3: Sitzung von ' + USER + ' beendet'); showLogin(false); }
async function endSession(label) {
  Object.values(VM_RUN).forEach(r => r.power('off', true));
  LWM.closeAll(); session = false; togglePanel(null); toggleOverview(false);
  saveAll();
  scr('bootlog'); const L = $('#bootlog'); L.innerHTML = '';
  const lines = ['Stopping gdm.service - Vela Display Manager...', 'Stopping NetworkManager.service - Network Manager...', 'Stopped target graphical.target - Graphical Interface.', 'Unmounting mnt-windows.mount - /mnt/windows...', 'Stopped systemd-journald.service - Journal Service.', `Reached target ${label === 'Neustart' ? 'reboot.target - System Reboot' : 'poweroff.target - System Power Off'}.`];
  for (const l of lines) { L.insertAdjacentHTML('beforeend', `<div><span class="ok">[  OK  ]</span> ${esc(l)}</div>`); await sleep(160); }
  await sleep(300);
}
function powerOff() {
  scr('off'); const b = $('#off button'); b.focus();
  b.onclick = () => toGrub();
}
async function panic(msg) {
  Object.values(VM_RUN).forEach(r => r.power('off', true)); LWM.closeAll(); session = false;
  scr('bootlog'); const L = $('#bootlog'); L.className = 'scr panic';
  L.innerHTML = `<pre>[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}] Kernel panic - not syncing: ${esc(msg)}\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}] CPU: 3 PID: 1 Comm: systemd Not tainted ${LSYS.kernel} #31-Vela\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}] Hardware name: Vela Laptop 14/VL14-A, BIOS 1.16.0 03/14/2026\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}] Call Trace:\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}]  &lt;TASK&gt;\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}]  dump_stack_lvl+0x48/0x70\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}]  panic+0x339/0x370\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}]  do_exit+0x9a1/0xb30\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}]  do_group_exit+0x35/0x90\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}]  &lt;/TASK&gt;\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}] Kernel Offset: 0x2a600000 from 0xffffffff81000000\n[ ${((Date.now() - LSYS.boot) / 1000).toFixed(6)}] ---[ end Kernel panic - not syncing: ${esc(msg)} ]---\n\nNeustart in 6 Sekunden …</pre>`;
  await sleep(6000); L.className = 'scr'; toGrub();
}
window.factoryReset = () => {
  ['fs', 'win', 'cfg'].forEach(k => store.del(k));
  try { location.reload(); } catch (_) {}
  setTimeout(() => { document.body.innerHTML = '<p style="color:#fff;padding:24px;font:16px system-ui">Zurückgesetzt. Bitte die Seite neu laden.</p>'; }, 800);
};

/* ===== GRUB ===== */
async function toGrub() {
  scr('grub'); const G = $('#grub');
  LSYS.boot = Date.now();
  let menu = 'main', sel = 0, left = 5, timer = null;
  const MENUS = {
    main: ['Vela Linux', 'Erweiterte Optionen für Vela Linux', 'Windows Boot Manager (auf /dev/nvme0n1p1)', 'UEFI-Firmware-Einstellungen'],
    adv: ['Vela Linux, mit Linux 6.8.0-31-vela', 'Vela Linux, mit Linux 6.8.0-31-vela (Wiederherstellungsmodus)', '‹ Zurück'],
    rec: ['resume   Normalen Startvorgang fortsetzen', 'root     In eine root-Shell wechseln', 'fsck     Alle Dateisysteme prüfen', 'factory  Auf Werkseinstellungen zurücksetzen (löscht alles)', '‹ Zurück']
  };
  const draw = () => {
    const items = MENUS[menu];
    G.innerHTML = `<div class="grub-box"><p class="grub-h">${menu === 'rec' ? 'Wiederherstellungsmenü (filesystem state: read-write)' : 'GNU GRUB  Version 2.12'}</p><div class="grub-list" role="listbox">${items.map((t, i) => `<button role="option" class="${i === sel ? 'on' : ''}" data-i="${i}">${i === sel ? '*' : ' '}${esc(t)}</button>`).join('')}</div>
      <p class="grub-f">Verwenden Sie die Tasten ▲ und ▼, um einen Eintrag auszuwählen.<br>Drücken Sie die Eingabetaste, um das markierte System zu starten, „e“ zum Bearbeiten.${timer ? `<br>Der markierte Eintrag wird automatisch in ${left}s ausgeführt.` : ''}</p></div>`;
  };
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
  const choose = async i => {
    stop(); document.removeEventListener('keydown', key);
    const t = MENUS[menu][i];
    if (menu === 'main') {
      if (i === 0) return bootLinux();
      if (i === 1) { menu = 'adv'; sel = 0; draw(); document.addEventListener('keydown', key); return; }
      if (i === 2) return bootWindows();
      if (i === 3) return uefi();
    }
    if (menu === 'adv') {
      if (i === 0) return bootLinux();
      if (i === 1) { menu = 'rec'; sel = 0; draw(); document.addEventListener('keydown', key); return; }
      menu = 'main'; sel = 1; draw(); document.addEventListener('keydown', key); return;
    }
    if (menu === 'rec') {
      if (i === 0) return bootLinux();
      if (i === 1) return recoveryShell();
      if (i === 2) { G.innerHTML = '<pre class="grub-pre">fsck from util-linux 2.39.3\n/dev/nvme0n1p2: sauber, 214783/14450688 Dateien, 10031822/57802240 Blöcke\n/dev/nvme0n1p1: 29 Dateien, 1562/130812 Cluster\nntfs3: /dev/nvme0n1p3: Volume ist sauber.\n\nFertig. Zurück zum Menü …</pre>'; await sleep(2600); draw(); document.addEventListener('keydown', key); return; }
      if (i === 3) { G.innerHTML = '<pre class="grub-pre">Werkseinstellungen werden wiederhergestellt …\nAlle Dateien, Pakete und VMs werden gelöscht.</pre>'; await sleep(1500); return factoryReset(); }
      menu = 'adv'; sel = 1; draw(); document.addEventListener('keydown', key);
    }
  };
  const key = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); stop(); sel = (sel + 1) % MENUS[menu].length; draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); stop(); sel = (sel - 1 + MENUS[menu].length) % MENUS[menu].length; draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
    else if (e.key === 'e') { stop(); draw(); }
  };
  G.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) { stop(); draw(); return; } const i = +b.dataset.i; if (i === sel) choose(i); else { stop(); sel = i; draw(); } };
  G.ondblclick = e => { const b = e.target.closest('[data-i]'); if (b) choose(+b.dataset.i); };
  document.addEventListener('keydown', key);
  timer = setInterval(() => { left--; if (left <= 0) { stop(); choose(sel); } else draw(); }, 1000);
  draw(); G.focus();
}
async function uefi() {
  scr('grub'); const G = $('#grub');
  G.innerHTML = `<div class="uefi"><h2>Vela Laptop 14 – UEFI-Setup</h2><dl class="props"><dt>BIOS-Version</dt><dd>1.16.0 (14.03.2026)</dd><dt>Prozessor</dt><dd>${LSYS.cpu}</dd><dt>Arbeitsspeicher</dt><dd>16384 MB LPDDR5x-7500</dd><dt>Speicher</dt><dd>Samsung SSD 980 PRO 512GB (NVMe)</dd><dt>Secure Boot</dt><dd>Aktiviert</dd><dt>Virtualisierung (AMD-V)</dt><dd>Aktiviert</dd><dt>Bootreihenfolge</dt><dd>1. vela (GRUB) · 2. Windows Boot Manager</dd></dl><button class="btn pri">Speichern und beenden</button></div>`;
  const go = () => { document.removeEventListener('keydown', k); toGrub(); };
  const k = e => { if (e.key === 'Escape' || e.key === 'Enter') go(); };
  document.addEventListener('keydown', k); $('button', G).onclick = go; $('button', G).focus();
}
async function recoveryShell() {
  scr('grub'); const G = $('#grub'); G.innerHTML = '<div class="rec-term"></div>';
  const t = new Term($('.rec-term', G));
  t.write('Drücken Sie Strg+D, um fortzufahren, oder geben Sie „exit“ ein.\n\n');
  const sh = new Shell({ term: t, fs: LFS, sys: { ...LSYS, gui: false, launch: null, open: null, wine: null, motd: false, procs: LP }, user: 'root' });
  sh.cwd = '/root'; sh.env.HOME = '/root';
  sh.onexit = () => toGrub();
  sh.sys.motd = false; sh.start(); setTimeout(() => t.focus(), 50);
}

/* ===== Linux-Boot ===== */
async function bootLinux() {
  if (CFG.wiped || !LFS.exists('/boot/vmlinuz-6.8.0-31-vela') || !LFS.exists('/etc')) {
    const G = $('#grub');
    G.innerHTML = `<div class="grub-box"><pre class="grub-pre">Fehler: Datei »/boot/vmlinuz-6.8.0-31-vela« nicht gefunden.\nFehler: Sie müssen zuerst den Kernel laden.\n\nDas Linux-Dateisystem ist beschädigt oder wurde gelöscht.</pre><div class="row"><button class="btn" data-a="m">Zurück zum Menü</button><button class="btn pri" data-a="r">Vela Linux neu installieren</button></div></div>`;
    G.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'r') factoryReset(); else toGrub(); };
    return;
  }
  scr('bootlog'); const L = $('#bootlog'); L.innerHTML = '';
  LSYS.boot = Date.now(); baseProcs(); LSYS.upgraded = false;
  for (const l of KLOG) { L.insertAdjacentHTML('beforeend', `<div>${esc(l)}</div>`); await sleep(28); }
  for (const l of SYSTEMD) { L.insertAdjacentHTML('beforeend', `<div><span class="ok">[  OK  ]</span> ${esc(l).replace(/^(\S+) ([\w.-]+\.(service|mount|target))/, '$1 <b>$2</b>')}</div>`); L.scrollTop = 1e6; await sleep(55); }
  sysLog('systemd[1]: Reached target graphical.target - Graphical Interface.');
  await sleep(250);
  scr('splash'); await sleep(900);
  showLogin(false);
}
function showLogin(lockMode) {
  scr(lockMode ? 'desktop' : 'login');
  const host = lockMode ? (() => { const o = h('<div class="scr lockover"></div>'); DESK.appendChild(o); return o; })() : $('#login');
  host.innerHTML = `<div class="v-wall lg-bg"></div><div class="lg-top"><span>${esc(LSYS.host)}</span><span id="login-clock-s"></span></div><div id="login-clock" class="lg-clock"></div>
    <form class="lg-form" autocomplete="off"><span class="avatar big">${esc(CFG.display[0])}</span><b class="lg-name">${esc(CFG.display)}</b><div class="lg-in"><input type="password" class="lg-pw" placeholder="Passwort" aria-label="Passwort" autocomplete="current-password"><button class="lg-go" aria-label="Anmelden">→</button></div><p class="lg-err" hidden>Falsches Passwort – bitte erneut versuchen.</p><p class="lg-hint">${lockMode ? 'Gesperrt' : CFG.pw === 'vela' ? 'Passwort: <code>vela</code> &nbsp;·&nbsp; ändern mit <code>passwd</code>' : 'Vela Linux 24.04 LTS'}</p></form>
    ${lockMode ? '' : '<div class="lg-pwr"><button data-p="reboot" title="Neu starten">Neu starten</button><button data-p="off" title="Ausschalten">Ausschalten</button></div>'}`;
  if (lockMode) host.querySelectorAll('#login-clock').forEach(x => x.id = 'login-clock');
  $('#login') && lockMode && ($('#login').innerHTML = '');
  applyLook(); tickClock();
  const f = $('.lg-form', host), pw = $('.lg-pw', host);
  setTimeout(() => pw.focus(), 50);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (pw.value !== CFG.pw) { $('.lg-err', host).hidden = false; f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); pw.value = ''; sysLog('gdm-password]: pam_unix(gdm-password:auth): authentication failure; user=' + USER); return; }
    f.classList.add('ok'); await sleep(lockMode ? 150 : 450);
    if (lockMode) { host.remove(); return; }
    startSession();
  });
  $$('.lg-pwr button', host).forEach(b => b.onclick = () => b.dataset.p === 'off' ? endSession('Ausschalten').then(powerOff) : endSession('Neustart').then(toGrub));
}
function startSession() {
  session = true; LSYS.login = Date.now(); scr('desktop');
  sysLog(`gdm3: Sitzung für Benutzer ${USER} geöffnet`);
  applyLook(); renderDock(); renderIcons(); tickClock();
  if (CFG.first) {
    CFG.first = false; saveCfg();
    setTimeout(() => { const w = launch('terminal', { run: 'neofetch' }); notify('Willkommen bei Vela Linux', 'Tipps stehen in »Willkommen.txt« auf dem Schreibtisch.'); }, 500);
  }
}
watchFS(() => renderIcons());

/* ===== Windows (Dual-Boot) ===== */
function bootWindows() {
  scr('wnative'); const host = $('#wnative'); WFS.vmDisk = null;
  const os = new WinOS(host, {
    mode: 'native', drives: new WinDrives({ C: { fs: WFS, root: '/', label: 'Windows', size: 256e9, used: 71.4e9 } }), hostName: 'DESKTOP-VELA', ram: 15688, cpus: 16, cpu: LSYS.cpu,
    wall: CFG.wwall, onWall: k => { CFG.wwall = k; saveCfg(); },
    onPower: act => { os.destroy(); if (act === 'restart') toGrub(); else powerOff(); }
  });
  os.start();
}

/* ===== Virtuelle Maschinen ===== */
window.vmDiskPath = vm => HOME + '/VMs/' + vm.disk;
window.createDisk = vm => {
  const tree = vm.os === 'win' ? windowsTree(vm.name) : serverTree();
  try { LFS.mkdir(HOME + '/VMs', { user: USER, parents: true }); } catch (_) {}
  LFS.write(vmDiskPath(vm), 'QFI\xfb' + JSON.stringify(tree), { user: USER });
};
CFG.vms.forEach(vm => { if (!LFS.exists(vmDiskPath(vm)) && !CFG.diskInit) createDisk(vm); });
CFG.diskInit = true; saveCfg();
function flushDisk(fs) { if (!fs.vmDisk) return; clearTimeout(diskT[fs.vmDisk]); try { LFS.write(fs.vmDisk, 'QFI\xfb' + JSON.stringify(fs.root), { user: USER }); } catch (_) {} }
window.startVM = vm => {
  if (!vm) return;
  if (VM_RUN[vm.id]) { LWM.focus(VM_RUN[vm.id].win); return; }
  const icon = vm.os === 'win' ? WIN_LOGO : SAIL_SVG;
  const run = { vm, guest: null, disk: null, stopped: false };
  const win = LWM.open({
    title: `${vm.name} – Boxen`, icon, app: 'vm:' + vm.id, w: 1040, h: 690, minW: 420, minH: 300,
    beforeClose: async () => { const r = await uiDialog(LAYER.modal, { title: `»${vm.name}« ausschalten?`, text: 'Die virtuelle Maschine wird sofort ausgeschaltet. Nicht gespeicherte Daten im Gast gehen verloren.', buttons: [{ label: 'Abbrechen', value: false, cancel: true }, { label: 'Ausschalten', value: true, primary: true, danger: true }] }); return r.value; },
    onClose: () => stop()
  });
  win.body.classList.add('vm');
  win.body.innerHTML = `<div class="vm-bar"><span class="vm-st"><i class="dot on"></i>${esc(vm.name)} · ${vm.ram >= 1024 ? vm.ram / 1024 + ' GB' : vm.ram + ' MB'} RAM · ${vm.cpus} vCPU</span>${vm.os === 'win' ? '<button class="btn sm" data-a="cad">Strg+Alt+Entf</button>' : ''}<button class="btn sm" data-a="restart">Neu starten</button><button class="btn sm dan" data-a="off">Ausschalten</button></div><div class="vm-scr"></div>`;
  const scrEl = $('.vm-scr', win.body);
  const proc = LP.add({ name: 'qemu-system-x86_64', cmd: `qemu-system-x86_64 -enable-kvm -machine q35 -cpu host -m ${vm.ram} -smp ${vm.cpus} -drive file=${vmDiskPath(vm)},if=virtio -nic user,model=virtio-net-pci -display vela`, user: USER, cpu: vm.os === 'win' ? 12 : 3, mem: Math.round(vm.ram * 0.8) });
  proc.onkill = () => { notify('VM beendet', `${vm.name} wurde per Signal beendet.`); win.close(true); };
  run.win = win; run.proc = proc; VM_RUN[vm.id] = run; VM_L.forEach(f => f());
  const teardown = () => { if (run.guest && run.guest.destroy) run.guest.destroy(); run.guest = null; if (run.disk) { flushDisk(run.disk); } if (run.con) { run.con.stopped = true; } scrEl.innerHTML = ''; scrEl.className = 'vm-scr'; };
  const stop = () => { if (run.stopped) return; run.stopped = true; teardown(); LP.remove(proc.pid); delete VM_RUN[vm.id]; VM_L.forEach(f => f()); };
  run.power = (a, silent) => {
    if (a === 'restart') { teardown(); boot(); return; }
    teardown(); win.close(true); if (!silent) notify('VM ausgeschaltet', vm.name, icon);
  };
  win.body.querySelector('.vm-bar').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'cad' && run.guest && run.guest.cad) run.guest.cad(); if (b.dataset.a === 'restart') run.power('restart'); if (b.dataset.a === 'off') win.close(); };
  const boot = async () => {
    scrEl.className = 'vm-scr post';
    scrEl.innerHTML = `<pre>Vela BoxVM BIOS 1.16.3-vela (QEMU)\nCPU: ${vm.cpus} x QEMU Virtual CPU version 2.5+   RAM: ${vm.ram} MB\n\nVirtio-Disk: ${esc(vm.disk)}\nBooting from Hard Disk...</pre>`;
    await sleep(1300); if (run.stopped) return;
    const n = LFS.walk(vmDiskPath(vm));
    let tree = null; try { if (n && n.d.startsWith('QFI')) tree = JSON.parse(n.d.slice(4)); } catch (_) {}
    if (!tree) { scrEl.querySelector('pre').textContent += '\nBoot failed: could not read from disk\n\nNo bootable device.'; return; }
    const disk = new VFS(tree, vm.os === 'win' ? { ci: true, open: true, type: 'ntfs' } : {}); disk.vmDisk = vmDiskPath(vm); run.disk = disk;
    scrEl.className = 'vm-scr';
    if (vm.os === 'win') {
      run.guest = new WinOS(scrEl, {
        mode: 'vm', drives: new WinDrives({ C: { fs: disk, root: '/', label: 'Windows', size: 64e9, used: 21.8e9 }, D: { fs: LFS, root: HOME + '/Öffentlich', label: 'Gemeinsam (vela)', size: 216.8e9, used: 38.2e9 } }),
        hostName: 'WIN-' + hashHex(vm.id, 7).toUpperCase(), ram: vm.ram, cpus: vm.cpus, cpu: 'QEMU Virtual CPU version 2.5+', wall: vm.wall, onWall: k => { vm.wall = k; saveCfg(); },
        onPower: act => run.power(act === 'restart' ? 'restart' : 'off')
      });
      run.guest.start();
    } else serverConsole(scrEl, vm, disk, run);
  };
  boot();
};
async function serverConsole(scrEl, vm, disk, run) {
  scrEl.classList.add('vm-con');
  const t = new Term(scrEl); const con = { stopped: false }; run.con = con;
  for (const l of KLOG.slice(0, 6)) { t.write(l.replace('Vela Laptop 14/VL14-A, BIOS 1.16.0', 'QEMU Standard PC (Q35 + ICH9, 2009)') + '\n'); await sleep(40); if (con.stopped) return; }
  for (const l of ['Started systemd-journald.service - Journal Service.', 'Started systemd-networkd.service - Network Configuration.', 'Started ssh.service - OpenBSD Secure Shell server.', 'Started cron.service - Regular background program processing daemon.', 'Reached target multi-user.target - Multi-User System.']) { t.write(`[  ${C.BG}OK${C.r}  ] ${l}\n`); await sleep(90); if (con.stopped) return; }
  const procs = new ProcTable([[1, 'systemd', '/sbin/init', 'root', 0, 11], [214, 'systemd-journal', '/usr/lib/systemd/systemd-journald', 'root', 0, 14], [402, 'systemd-network', '/usr/lib/systemd/systemd-networkd', 'systemd+', 0, 8], [530, 'sshd', 'sshd: /usr/sbin/sshd -D [listener]', 'root', 0, 7], [541, 'cron', '/usr/sbin/cron -f -P', 'root', 0, 3], [612, 'agetty', '/sbin/agetty -o -p -- \\u --noclear tty1 linux', 'root', 0, 2]].map(([pid, name, cmd, user, cpu, mem]) => ({ pid, name, cmd, user, cpu, mem })));
  procs.get(1).onkill = () => { t.write(`\n[ 812.420113] Kernel panic - not syncing: Attempted to kill init! exitcode=0x00000009\n`); setTimeout(() => run.power('restart'), 2500); };
  const sys = { host: 'vela-server', os: 'Vela Server 24.04 LTS', kernel: '6.8.0-31-vela', model: 'QEMU Standard PC (Q35 + ICH9, 2009)', cpu: 'QEMU Virtual CPU version 2.5+', cores: vm.cpus, ramMB: vm.ram, gui: false, procs, boot: Date.now(), ip: '10.0.2.15', server: true, checkPw: p => p === 'admin', power: a => run.power(a === 'reboot' ? 'restart' : 'off'), log: () => {} };
  while (!con.stopped) {
    t.write(`\nVela Server 24.04 LTS vela-server tty1\n\n`);
    const u = await t.readLine('vela-server login: '); if (con.stopped) return; if (u === null || u === '\x04' || !u.trim()) continue;
    const p = await t.readLine('Passwort: ', { hidden: true }); if (con.stopped) return;
    await sleep(500);
    if (u.trim() !== 'admin' || p !== 'admin') { t.write('\nAnmeldung fehlgeschlagen\n'); continue; }
    t.write(`Last login: ${new Date(Date.now() - 3600e3 * 26).toString().slice(0, 24)} from 10.0.2.2 on pts/0\n`);
    const sh = new Shell({ term: t, fs: disk, sys, user: 'admin' });
    await new Promise(res => { sh.onexit = res; sh.start(); });
    if (con.stopped) return; t.clear();
  }
}

/* ===== Start ===== */
deskEvents();
applyLook(); tickClock();
toGrub();
}
