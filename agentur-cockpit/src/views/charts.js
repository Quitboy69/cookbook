// Kleine SVG-Diagramme ohne Bibliothek (Balken, Linie, Donut, Heatmap, Fortschritt).
import { html, money, raw } from '../lib/html.js';
import { t } from '../lib/i18n.js';

// Farben kommen aus dem Design (admin.css), in fester Reihenfolge. Der Wert hinter dem Komma gilt ohne Stylesheet.
const C = { grid: 'var(--line, #e5e7eb)', text: 'var(--muted, #6b7280)', card: 'var(--card, #fff)' };
export const SERIES_COLORS = ['var(--s1, #7c3aed)', 'var(--s2, #12906a)', 'var(--s3, #c77700)', 'var(--s4, #d02c76)', 'var(--s5, #2a78d6)'];

const num = (n) => Number(n || 0);
const short = (cents) => {
  const e = num(cents) / 100;
  return e >= 10000 ? `${Math.round(e / 1000)}k` : e >= 1000 ? `${(e / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(e));
};

/**
 * Gestapelte Balken: rows = [{ label, values: [..] }], series = ['Abo', 'Einmalig']
 * opts.money: Werte sind Cent-Betraege.
 */
export function barChart(rows, series, { height = 200, isMoney = true, title = '' } = {}) {
  const w = 640;
  const pad = { l: 44, r: 8, t: 12, b: 26 };
  // Mindest-Skala, damit leere Diagramme lesbare Achsen haben (0 / 50 / 100 € bzw. 0 / 1 / 2)
  const max = Math.max(isMoney ? 10000 : 2, ...rows.map((r) => r.values.reduce((s, v) => s + num(v), 0)));
  const bw = (w - pad.l - pad.r) / Math.max(1, rows.length);
  const ih = height - pad.t - pad.b;
  const y = (v) => pad.t + ih - (v / max) * ih;
  const ticks = [0, 0.5, 1].map((f) => max * f);
  let bars = '';
  rows.forEach((r, i) => {
    let acc = 0;
    r.values.forEach((v, k) => {
      const val = num(v);
      if (!val) return;
      const y1 = y(acc + val);
      const h = y(acc) - y1;
      acc += val;
      bars += `<rect x="${(pad.l + i * bw + bw * 0.18).toFixed(1)}" y="${y1.toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="4" fill="${SERIES_COLORS[k]}" stroke="${C.card}" stroke-width="${r.values.length > 1 ? 1.5 : 0}"><title>${esc(r.label)} · ${esc(t(series[k]))}: ${esc(isMoney ? money(val) : val)}</title></rect>`;
    });
    bars += `<text x="${(pad.l + i * bw + bw / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="11" fill="${C.text}">${esc(r.label)}</text>`;
  });
  const grid = ticks
    .map((t) => `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="${C.grid}"/><text x="${pad.l - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${C.text}">${isMoney ? short(t) : Math.round(t)}</text>`)
    .join('');
  return html`<figure class="chart">${title ? html`<figcaption>${title}</figcaption>` : ''}
    ${raw(`<svg viewBox="0 0 ${w} ${height}" role="img" aria-label="${esc(t(title || 'Balkendiagramm'))}">${grid}${bars}</svg>`)}
    ${series.length > 1 ? legend(series) : ''}</figure>`;
}

/** Linie: points = [{ label, value }] (value null = Luecke) */
export function lineChart(points, { height = 180, isMoney = true, title = '', color = SERIES_COLORS[0] } = {}) {
  const w = 640;
  const pad = { l: 44, r: 26, t: 12, b: 26 };
  const vals = points.map((p) => p.value).filter((v) => v !== null && v !== undefined);
  const max = Math.max(isMoney ? 10000 : 2, ...vals.map(num));
  const ih = height - pad.t - pad.b;
  const step = (w - pad.l - pad.r) / Math.max(1, points.length - 1);
  const x = (i) => pad.l + i * step;
  const y = (v) => pad.t + ih - (num(v) / max) * ih;
  let path = '';
  let dots = '';
  points.forEach((p, i) => {
    if (p.value === null || p.value === undefined) return;
    path += `${path ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)} `;
    dots += `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4" fill="${color}" stroke="${C.card}" stroke-width="2"><title>${esc(p.label)}: ${esc(isMoney ? money(p.value) : p.value)}</title></circle>`;
  });
  const labels = points
    .map((p, i) => (points.length > 8 && i % 2 ? '' : `<text x="${x(i).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="11" fill="${C.text}">${esc(p.label)}</text>`))
    .join('');
  const grid = [0, 0.5, 1]
    .map((f) => `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(max * f).toFixed(1)}" y2="${y(max * f).toFixed(1)}" stroke="${C.grid}"/><text x="${pad.l - 6}" y="${(y(max * f) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${C.text}">${isMoney ? short(max * f) : Math.round(max * f)}</text>`)
    .join('');
  const area = path ? `<path d="${path} L${x(points.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(points.findIndex((p) => p.value !== null && p.value !== undefined)).toFixed(1)},${y(0).toFixed(1)} Z" fill="${color}" opacity=".08"/>` : '';
  return html`<figure class="chart">${title ? html`<figcaption>${title}</figcaption>` : ''}
    ${raw(`<svg viewBox="0 0 ${w} ${height}" role="img" aria-label="${esc(t(title || 'Verlauf'))}">${grid}${vals.length > 1 ? area : ''}<path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>${dots}${labels}</svg>`)}</figure>`;
}

/** Donut: parts = [{ label, value, color? }] */
export function donut(all, { title = '', size = 150 } = {}) {
  // Mehr als fuenf Farben kann niemand auseinanderhalten: der Rest wird zusammengefasst
  const parts = all.length > 5 ? [...all.slice(0, 4), { label: 'Weitere', value: all.slice(4).reduce((s, p) => s + num(p.value), 0), color: 'var(--line-strong, #999)' }] : all;
  const total = parts.reduce((s, p) => s + num(p.value), 0);
  const r = 52;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  const segs = total
    ? parts
        .map((p, i) => {
          if (num(p.value) <= 0) return '';
          const len = (num(p.value) / total) * circ;
          const seg = `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${p.color || SERIES_COLORS[i % SERIES_COLORS.length]}" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 70 70)"><title>${esc(t(p.label))}: ${num(p.value)}</title></circle>`;
          offset += len;
          return seg;
        })
        .join('')
    : `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${C.grid}" stroke-width="18"/>`;
  return html`<figure class="chart donut">${title ? html`<figcaption>${title}</figcaption>` : ''}
    <div class="donut-row">${raw(`<svg viewBox="0 0 140 140" width="${size}" height="${size}" role="img" aria-label="${esc(t(title || 'Anteile'))}">${segs}<text x="70" y="76" text-anchor="middle" font-size="20" font-weight="700" fill="currentColor">${total}</text></svg>`)}
    ${legend(parts.map((p) => `${t(p.label)} (${total ? Math.round((num(p.value) / total) * 100) : 0} %)`), parts.map((p, i) => p.color || SERIES_COLORS[i % SERIES_COLORS.length]))}</div></figure>`;
}

/** Heatmap: rows = [{ label, cells: [0..1] }], cols = ['6', '8', ...] */
export function heatmap(rows, cols, { title = '' } = {}) {
  return html`<figure class="chart">${title ? html`<figcaption>${title}</figcaption>` : ''}
  <table class="heat"><thead><tr><th></th>${cols.map((c) => html`<th>${c}</th>`)}</tr></thead><tbody>
  ${rows.map((r) => html`<tr><th>${r.label}</th>${r.cells.map((v) => html`<td style="--v:${(0.04 + v * 0.96).toFixed(2)}" title="${Math.round(v * 100)} %"></td>`)}</tr>`)}
  </tbody></table></figure>`;
}

export function progress(value, max, { label = '', warn = false } = {}) {
  // Budget 0 und trotzdem Ausgaben = ueberzogen
  const pct = num(max) > 0 ? Math.min(100, Math.round((num(value) / num(max)) * 100)) : num(value) > 0 ? 100 : 0;
  return html`<div class="progress ${warn && pct >= 100 ? 'over' : ''}" title="${label}"><i style="width:${pct}%"></i></div>`;
}

function legend(labels, colors = SERIES_COLORS) {
  return html`<div class="legend">${labels.map((l, i) => html`<span><i style="background:${colors[i % colors.length]}"></i>${l}</span>`)}</div>`;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
