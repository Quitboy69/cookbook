/* wm.js — Fenstermanager, Prozesstabelle, Dialoge, Kontextmenüs */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
let ZTOP = 20;

class ProcTable {
  constructor(base = []) { this.list = []; this.next = 1; this.listeners = new Set(); base.forEach(p => this.add(p)); this.next = Math.max(this.next, 1200); }
  add(p) {
    const pr = { pid: p.pid || this.next++, user: 'root', cpu: 0, mem: 8, start: Date.now(), tty: '?', ...p };
    if (p.pid) this.next = Math.max(this.next, p.pid + 1);
    this.list.push(pr); this.emit(); return pr;
  }
  get(pid) { return this.list.find(p => p.pid === +pid); }
  remove(pid) { const i = this.list.findIndex(p => p.pid === +pid); if (i >= 0) { this.list.splice(i, 1); this.emit(); } }
  kill(pid, user = 'root') {
    const p = this.get(pid);
    if (!p) return 'ESRCH';
    if (user !== 'root' && p.user !== user) return 'EPERM';
    if (p.onkill) { const r = p.onkill(); if (r === false) return 'EPERM'; }
    this.remove(pid); return 'OK';
  }
  emit() { this.listeners.forEach(f => f()); }
  load(p) { return Math.max(0, p.cpu + (p.cpu ? (Math.random() - 0.5) * p.cpu * 0.8 : (Math.random() < 0.08 ? Math.random() * 0.7 : 0))); }
}

class WM {
  constructor(layer, { chrome = 'linux', reserveBottom = 0, onchange } = {}) {
    this.layer = layer; this.chrome = chrome; this.reserve = reserveBottom; this.wins = []; this.seq = 0;
    this.onchange = onchange || (() => {}); this.active = null;
  }
  narrow() { return this.layer.clientWidth < 700; }
  open(o) {
    const L = { w: this.layer.clientWidth, h: this.layer.clientHeight - this.reserve };
    const chrome = o.chrome || this.chrome;
    const w = { id: ++this.seq, o, title: o.title, app: o.app, min: false, max: false, chrome, wm: this, prev: null };
    const el = h(`<section class="win c-${chrome}" role="dialog" aria-label="${esc(o.title)}">
      <header class="tb"><span class="tb-ico">${o.icon || ''}</span><span class="tb-t">${esc(o.title)}</span><span class="tb-x"></span>
      <span class="tb-b"><button class="b-min" title="Minimieren" aria-label="Minimieren"><i></i></button>${o.resizable === false ? '' : '<button class="b-max" title="Maximieren" aria-label="Maximieren"><i></i></button>'}<button class="b-cls" title="Schließen" aria-label="Schließen"><i></i></button></span></header>
      <div class="wb"></div></section>`);
    if (o.resizable !== false) for (const d of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) el.appendChild(h(`<div class="rz rz-${d}" data-d="${d}"></div>`));
    w.el = el; w.body = $('.wb', el); w.extra = $('.tb-x', el);
    const cw = Math.min(o.w || 760, L.w - 16), ch = Math.min(o.h || 500, L.h - 16);
    const off = ((this.seq - 1) % 7) * 28;
    let x = o.x ?? Math.max(8, Math.round((L.w - cw) / 2 - 60 + off));
    let y = o.y ?? Math.max(8, Math.round((L.h - ch) / 2 - 50 + off));
    x = Math.max(0, Math.min(x, L.w - cw - 8)); y = Math.max(0, Math.min(y, L.h - ch - 8));
    Object.assign(el.style, { left: x + 'px', top: y + 'px', width: cw + 'px', height: ch + 'px' });
    this.layer.appendChild(el);
    this.wins.push(w);
    w.setTitle = t => { w.title = t; $('.tb-t', el).textContent = t; el.setAttribute('aria-label', t); this.onchange(); };
    w.close = force => this.close(w, force);
    w.focus = () => this.focus(w);
    $('.b-min', el).onclick = e => { e.stopPropagation(); this.minimize(w); };
    const bm = $('.b-max', el); if (bm) bm.onclick = e => { e.stopPropagation(); this.toggleMax(w); };
    $('.b-cls', el).onclick = e => { e.stopPropagation(); this.close(w); };
    el.addEventListener('pointerdown', () => this.focus(w), true);
    this.dragging(w); this.resizing(w);
    $('.tb', el).addEventListener('dblclick', e => { if (!e.target.closest('button') && o.resizable !== false) this.toggleMax(w); });
    if ((this.narrow() || o.max) && o.resizable !== false) this.maximize(w);
    this.focus(w);
    return w;
  }
  focus(w) {
    if (!w || !this.wins.includes(w)) return;
    if (w.min) { w.min = false; w.el.hidden = false; }
    w.el.style.zIndex = ++ZTOP;
    this.wins.forEach(x => x.el.classList.toggle('act', x === w));
    if (this.active !== w) { this.active = w; this.onchange(); }
    w.o.onfocus && w.o.onfocus();
  }
  minimize(w) {
    w.min = true; w.el.hidden = true;
    const rest = this.wins.filter(x => !x.min).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex);
    this.active = null; if (rest[0]) this.focus(rest[0]); else { this.wins.forEach(x => x.el.classList.remove('act')); this.onchange(); }
    this.onchange();
  }
  maximize(w) {
    if (w.max) return;
    w.prev = { left: w.el.style.left, top: w.el.style.top, width: w.el.style.width, height: w.el.style.height };
    w.max = true; w.el.classList.add('max');
    Object.assign(w.el.style, { left: '0px', top: '0px', width: '100%', height: `calc(100% - ${this.reserve}px)` });
  }
  restore(w) {
    if (!w.max && !w.snap) return;
    w.max = false; w.snap = false; w.el.classList.remove('max');
    if (w.prev) Object.assign(w.el.style, w.prev);
  }
  toggleMax(w) { if (w.max || w.snap) this.restore(w); else this.maximize(w); }
  snap(w, side) {
    w.prev = w.prev && (w.max || w.snap) ? w.prev : { left: w.el.style.left, top: w.el.style.top, width: w.el.style.width, height: w.el.style.height };
    w.snap = true; w.max = false; w.el.classList.remove('max');
    Object.assign(w.el.style, { left: side === 'l' ? '0px' : '50%', top: '0px', width: '50%', height: `calc(100% - ${this.reserve}px)` });
  }
  async close(w, force) {
    if (!this.wins.includes(w)) return;
    if (!force && w.o.beforeClose) { const ok = await w.o.beforeClose(); if (!ok) return; }
    this.wins.splice(this.wins.indexOf(w), 1);
    w.el.classList.add('closing');
    setTimeout(() => w.el.remove(), 120);
    w.o.onClose && w.o.onClose();
    if (this.active === w) { this.active = null; const top = this.wins.filter(x => !x.min).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0]; if (top) this.focus(top); }
    this.onchange();
  }
  closeAll() { [...this.wins].forEach(w => this.close(w, true)); }
  dragging(w) {
    const tb = $('.tb', w.el);
    tb.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button,input,select,.tb-x *')) return;
      const lr = this.layer.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY;
      let ox = w.el.offsetLeft, oy = w.el.offsetTop, moved = false;
      tb.setPointerCapture(e.pointerId);
      const mv = ev => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        if (!moved && (w.max || w.snap)) {
          const ratio = (sx - lr.left - w.el.offsetLeft) / w.el.offsetWidth;
          this.restore(w);
          ox = Math.round(sx - lr.left - ratio * w.el.offsetWidth); oy = 0;
        }
        moved = true;
        const nx = Math.min(lr.width - 60, Math.max(60 - w.el.offsetWidth, ox + dx));
        const ny = Math.min(lr.height - 40, Math.max(0, oy + dy));
        w.el.style.left = nx + 'px'; w.el.style.top = ny + 'px';
      };
      const up = ev => {
        tb.removeEventListener('pointermove', mv); tb.removeEventListener('pointerup', up); tb.removeEventListener('pointercancel', up);
        if (!moved || w.o.resizable === false) return;
        const px = ev.clientX - lr.left, py = ev.clientY - lr.top;
        if (py <= 2) this.maximize(w);
        else if (px <= 3) this.snap(w, 'l');
        else if (px >= lr.width - 3) this.snap(w, 'r');
      };
      tb.addEventListener('pointermove', mv); tb.addEventListener('pointerup', up); tb.addEventListener('pointercancel', up);
    });
  }
  resizing(w) {
    $$('.rz', w.el).forEach(hd => hd.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const d = hd.dataset.d, sx = e.clientX, sy = e.clientY;
      if (w.max || w.snap) { w.max = false; w.snap = false; w.el.classList.remove('max'); }
      const r0 = { x: w.el.offsetLeft, y: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight };
      const minW = w.o.minW || 300, minH = w.o.minH || 180;
      hd.setPointerCapture(e.pointerId);
      const mv = ev => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy; let { x, y, w: ww, h: hh } = r0;
        if (d.includes('e')) ww = Math.max(minW, r0.w + dx);
        if (d.includes('s')) hh = Math.max(minH, r0.h + dy);
        if (d.includes('w')) { ww = Math.max(minW, r0.w - dx); x = r0.x + r0.w - ww; }
        if (d.includes('n')) { hh = Math.max(minH, r0.h - dy); y = Math.max(0, r0.y + r0.h - hh); }
        Object.assign(w.el.style, { left: x + 'px', top: y + 'px', width: ww + 'px', height: hh + 'px' });
      };
      const up = () => { hd.removeEventListener('pointermove', mv); hd.removeEventListener('pointerup', up); };
      hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', up);
    }));
  }
}

/* ===== Dialoge (alert/confirm/prompt sind in der Sandbox gesperrt — daher eigene) ===== */
function uiDialog(layer, o) {
  return new Promise(res => {
    const style = o.style || 'linux';
    const btns = o.buttons || [{ label: 'OK', value: true, primary: true }];
    const el = h(`<div class="dlg-wrap d-${style}"><form class="dlg" role="alertdialog" aria-modal="true">
      ${o.title ? `<h3 class="dlg-t">${o.icon ? `<span class="dlg-i">${o.icon}</span>` : ''}${esc(o.title)}</h3>` : ''}
      ${o.text ? `<p class="dlg-p">${esc(o.text).replace(/\n/g, '<br>')}</p>` : ''}
      ${o.html || ''}
      ${o.input ? `<input class="dlg-in" type="${o.input.type || 'text'}" value="${esc(o.input.value || '')}" placeholder="${esc(o.input.placeholder || '')}" autocomplete="off" spellcheck="false">` : ''}
      <p class="dlg-err" hidden></p>
      <div class="dlg-b">${btns.map((b, i) => `<button type="${b.primary ? 'submit' : 'button'}" data-i="${i}" class="${b.primary ? 'pri' : ''} ${b.danger ? 'dan' : ''}">${esc(b.label)}</button>`).join('')}</div>
    </form></div>`);
    layer.appendChild(el);
    const inp = $('.dlg-in', el), form = $('form', el);
    const done = async (b) => {
      if (b && b.validate) { const err = await b.validate(inp ? inp.value : null); if (err) { const pe = $('.dlg-err', el); pe.textContent = err; pe.hidden = false; form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); if (inp) { inp.value = ''; inp.focus(); } return; } }
      el.remove(); res({ value: b ? b.value : null, input: inp ? inp.value : null, el });
    };
    form.addEventListener('submit', e => { e.preventDefault(); done(btns.find(b => b.primary)); });
    $$('.dlg-b button', el).forEach(bt => { if (bt.type === 'button') bt.onclick = () => done(btns[+bt.dataset.i]); });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done(btns.find(b => b.cancel) || null); } });
    o.onmount && o.onmount(el);
    setTimeout(() => { if (inp) { inp.focus(); inp.select(); } else ($('.pri', el) || $('button', el)).focus(); }, 30);
  });
}

/* Datei-Dialog: arbeitet über einen Adapter, damit Linux- und Windows-Programme ihn teilen */
function fileDialog(layer, o) {
  const A = o.adapter; let cur = o.start || A.home;
  return new Promise(res => {
    const el = h(`<div class="dlg-wrap d-${o.style || 'linux'}"><form class="dlg fd">
      <h3 class="dlg-t">${esc(o.title || (o.mode === 'save' ? 'Speichern unter' : 'Öffnen'))}</h3>
      <div class="fd-path"><button type="button" class="fd-up" title="Übergeordneter Ordner">↑</button><input class="fd-dir" spellcheck="false"></div>
      <div class="fd-list" tabindex="0"></div>
      <label class="fd-lbl">${o.mode === 'save' ? 'Dateiname' : 'Datei'}<input class="fd-name" spellcheck="false" value="${esc(o.name || '')}"></label>
      <p class="dlg-err" hidden></p>
      <div class="dlg-b"><button type="button" class="fd-cancel">Abbrechen</button><button type="submit" class="pri">${o.mode === 'save' ? 'Speichern' : 'Öffnen'}</button></div>
    </form></div>`);
    layer.appendChild(el);
    const list = $('.fd-list', el), dir = $('.fd-dir', el), name = $('.fd-name', el), err = $('.dlg-err', el);
    const render = () => {
      dir.value = cur; err.hidden = true;
      let items = [];
      try { items = A.list(cur).filter(x => !x.name.startsWith('.')); } catch (e) { err.textContent = e.message; err.hidden = false; }
      items.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, 'de'));
      list.innerHTML = items.length ? items.map(x => `<button type="button" class="fd-it ${x.dir ? 'dir' : ''}" data-n="${esc(x.name)}" data-d="${x.dir ? 1 : 0}">${x.dir ? ICON.folderS : ICON.fileS}<span>${esc(x.name)}</span></button>`).join('') : '<p class="fd-empty">Ordner ist leer</p>';
    };
    list.addEventListener('click', e => { const b = e.target.closest('.fd-it'); if (!b) return; if (b.dataset.d === '1') return; name.value = b.dataset.n; });
    list.addEventListener('dblclick', e => { const b = e.target.closest('.fd-it'); if (!b) return; if (b.dataset.d === '1') { cur = A.join(cur, b.dataset.n); render(); } else { name.value = b.dataset.n; submit(); } });
    $('.fd-up', el).onclick = () => { cur = A.parent(cur); render(); };
    dir.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); try { if (A.isDir(dir.value)) { cur = A.norm(dir.value); render(); } } catch (_) {} } });
    const submit = () => {
      const n = name.value.trim(); if (!n) { name.focus(); return; }
      const p = A.join(cur, n);
      if (A.isDir(p)) { cur = p; name.value = ''; render(); return; }
      if (o.mode !== 'save' && !A.exists(p)) { err.textContent = 'Datei nicht gefunden: ' + n; err.hidden = false; return; }
      el.remove(); res(p);
    };
    $('form', el).addEventListener('submit', e => { e.preventDefault(); submit(); });
    $('.fd-cancel', el).onclick = () => { el.remove(); res(null); };
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); el.remove(); res(null); } });
    render(); setTimeout(() => name.focus(), 30);
  });
}

/* Kontextmenü */
function ctxMenu(layer, x, y, items, style = 'linux') {
  $$('.cm', layer).forEach(m => m.remove());
  const m = h(`<div class="cm cm-${style}" role="menu"></div>`);
  items.forEach(it => {
    if (it === '-') { m.appendChild(h('<hr>')); return; }
    const b = h(`<button role="menuitem" ${it.disabled ? 'disabled' : ''}><span>${esc(it.label)}</span>${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}</button>`);
    b.onclick = e => { e.stopPropagation(); m.remove(); it.action && it.action(); };
    m.appendChild(b);
  });
  layer.appendChild(m);
  const lr = layer.getBoundingClientRect();
  const mx = Math.min(x - lr.left, lr.width - m.offsetWidth - 4), my = Math.min(y - lr.top, lr.height - m.offsetHeight - 4);
  m.style.left = Math.max(4, mx) + 'px'; m.style.top = Math.max(4, my) + 'px';
  const off = ev => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } };
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  return m;
}

/* Long-Press auf Touch als Rechtsklick */
function onContext(el, fn) {
  el.addEventListener('contextmenu', e => { e.preventDefault(); fn(e); });
  let t = null;
  el.addEventListener('touchstart', e => { const tt = e.touches[0]; t = setTimeout(() => fn({ clientX: tt.clientX, clientY: tt.clientY, target: e.target, preventDefault() {} }), 550); }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(ev => el.addEventListener(ev, () => clearTimeout(t), { passive: true }));
}

/* Gemeinsame Formatierer */
const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONL = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const DAYL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const p2 = n => String(n).padStart(2, '0');
function fmtSize(b, si) {
  if (b < 1024) return b + ' B';
  const u = si ? ['kB', 'MB', 'GB', 'TB'] : ['KiB', 'MiB', 'GiB', 'TiB']; let i = -1, k = si ? 1000 : 1024;
  do { b /= k; i++; } while (b >= k && i < 3);
  return b.toFixed(b < 10 ? 1 : 0).replace('.', ',') + ' ' + u[i];
}
function fmtDate(t) { const d = new Date(t); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; }

/* Sicherer Rechenausdruck-Parser (kein eval) – für Rechner, bc, expr */
function calcEval(src) {
  const s = String(src).replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '');
  let i = 0;
  const peek = () => s[i];
  const num = () => { const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); if (!m) throw new Error('Syntaxfehler'); i += m[0].length; return parseFloat(m[0]); };
  const FN = { sqrt: Math.sqrt, sin: x => Math.sin(x), cos: x => Math.cos(x), tan: x => Math.tan(x), ln: Math.log, log: Math.log10, abs: Math.abs };
  function prim() {
    if (peek() === '(') { i++; const v = expr(); if (peek() !== ')') throw new Error('Klammer fehlt'); i++; return v; }
    if (peek() === '-') { i++; return -prim(); }
    if (peek() === '+') { i++; return prim(); }
    if (s.startsWith('√', i)) { i++; return Math.sqrt(prim()); }
    if (s.startsWith('pi', i) || s.startsWith('π', i)) { i += s.startsWith('pi', i) ? 2 : 1; return Math.PI; }
    const fm = /^[a-z]+/.exec(s.slice(i)); if (fm && FN[fm[0]]) { i += fm[0].length; return FN[fm[0]](prim()); }
    return num();
  }
  function post() { let v = prim(); while (peek() === '%' || peek() === '!') { if (peek() === '%') { i++; v = v / 100; } else { i++; let r = 1; for (let k = 2; k <= v; k++) r *= k; v = r; } } return v; }
  function pow() { let v = post(); if (peek() === '^') { i++; v = Math.pow(v, pow()); } return v; }
  function term() { let v = pow(); while (peek() === '*' || peek() === '/') { const op = s[i++]; const r = pow(); if (op === '/' && r === 0) throw new Error('Division durch Null'); v = op === '*' ? v * r : v / r; } return v; }
  function expr() { let v = term(); while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; } return v; }
  if (!s) throw new Error('Leerer Ausdruck');
  const v = expr(); if (i < s.length) throw new Error('Syntaxfehler');
  return Math.round(v * 1e12) / 1e12;
}
