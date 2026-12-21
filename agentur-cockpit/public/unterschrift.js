// Unterschriftenfeld: mit Finger, Stift, Maus oder Trackpad. Ergebnis ist ein SVG-Pfad im Feld 600 x 200.
const NS = 'http://www.w3.org/2000/svg';

export function unterschriftsfeld(box, { onChange = () => {} } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 600 200');
  const path = document.createElementNS(NS, 'path');
  for (const [k, v] of Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) path.setAttribute(k, v);
  svg.append(path);
  box.append(svg);
  let strokes = [];
  let active = null;
  const at = (e) => {
    const r = svg.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 600, ((e.clientY - r.top) / r.height) * 200].map((v, i) => Math.round(Math.min(i ? 198 : 598, Math.max(2, v)) * 10) / 10);
  };
  /** Punkte zu weichen Boegen verbinden. */
  const draw = () => strokes.map((p) => {
    let d = `M${p[0][0]} ${p[0][1]}`;
    if (p.length < 3) return `${d}L${(p[1] || [p[0][0] + 0.1, p[0][1]]).join(' ')}`;
    for (let i = 1; i < p.length - 1; i++) d += `Q${p[i][0]} ${p[i][1]} ${Math.round((p[i][0] + p[i + 1][0]) * 5) / 10} ${Math.round((p[i][1] + p[i + 1][1]) * 5) / 10}`;
    return `${d}L${p.at(-1).join(' ')}`;
  }).join('');
  const update = () => { path.setAttribute('d', draw()); onChange(); };
  svg.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    active = [at(e)];
    strokes.push(active);
    update();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!active) return;
    for (const m of e.getCoalescedEvents?.() || [e]) {
      const p = at(m), last = active.at(-1);
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 2.4) active.push(p);
    }
    update();
  });
  const stop = () => { active = null; };
  svg.addEventListener('pointerup', stop);
  svg.addEventListener('pointercancel', stop);
  return {
    get path() { return draw(); },
    /** Ein Punkt oder ein kurzer Strich ist noch keine Unterschrift. */
    get filled() { return strokes.reduce((sum, p) => sum + p.length, 0) >= 12; },
    clear() { strokes = []; update(); },
  };
}
