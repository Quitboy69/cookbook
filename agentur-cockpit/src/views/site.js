// Kunden-Websites (Webdesign-Paket): modernes Design, mobil, Kontaktformular, Karte, SEO, Impressum/Datenschutz.
import { WEEKDAY_LABELS, WEEKDAY_ORDER } from '../lib/dates.js';
import { html, money, raw } from '../lib/html.js';
import { inGerman, labels } from '../lib/i18n.js';

export const SITE_THEMES = labels({
  hell: 'Hell & modern (wie „Local Biz Studio“)',
  elegant: 'Dunkel & elegant mit Gold (wie „The Chesterfield“ / „Aurelian“)',
  kraftvoll: 'Schwarz-Gelb mit Laufband (wie „AXISVART“)',
  frisch: 'Frisch & freundlich in Markenfarbe',
});

const JSON_LD_DAYS = { mo: 'Monday', di: 'Tuesday', mi: 'Wednesday', do: 'Thursday', fr: 'Friday', sa: 'Saturday', so: 'Sunday' };

function jsonLd(d) {
  const hours = [];
  for (const k of WEEKDAY_ORDER) {
    for (const part of String(d.hours[k] || '').split(',').map((x) => x.trim()).filter(Boolean)) {
      const [opens, closes] = part.split('-');
      if (opens && closes) hours.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: JSON_LD_DAYS[k], opens, closes });
    }
  }
  const data = {
    '@context': 'https://schema.org',
    '@type': d.category === 'restaurant' ? 'Restaurant' : 'LocalBusiness',
    name: d.name,
    description: d.seo,
    telephone: d.phone || undefined,
    email: d.email || undefined,
    url: d.url || undefined,
    image: d.heroUrl || undefined,
    address: d.street ? { '@type': 'PostalAddress', streetAddress: d.street, postalCode: d.postcode, addressLocality: d.city } : undefined,
    openingHoursSpecification: hours.length ? hours : undefined,
  };
  // "<" maskieren, damit kein </script> im JSON landen kann
  return raw(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
}

function priceText(p) {
  if (p === null || p === undefined) return 'auf Anfrage';
  if (p === 0) return 'kostenlos';
  return money(p);
}

/**
 * d: { name, categoryLabel, category, city, street, postcode, phone, email, tagline, about, seo, theme, accent,
 *      heroUrl, usps[], trust, services[], hours{}, bookingUrl, botKey, baseUrl, formAction, imprintUrl, privacyUrl,
 *      sent, error, preview, branding, url, ctaLabel }
 */
export const renderSite = (d) => inGerman(() => site(d));
function site(d) {
  const theme = SITE_THEMES[d.theme] ? d.theme : 'hell';
  const address = [d.street, [d.postcode, d.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const mapsQuery = address ? `${d.name}, ${address}` : '';
  const cta = d.ctaLabel || (d.category === 'restaurant' ? 'Tisch reservieren' : 'Termin buchen');
  const ctaHref = d.bookingUrl || '#kontakt';
  const title = `${d.name}${d.categoryLabel ? ` – ${d.categoryLabel}` : ''}${d.city ? ` in ${d.city}` : ''}`;
  const usps = (d.usps || []).filter(Boolean);
  return html`<!DOCTYPE html>
<html lang="de"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${d.seo}">
${d.preview ? raw('<meta name="robots" content="noindex, nofollow">') : ''}
${d.url ? html`<link rel="canonical" href="${d.url}">` : ''}
<meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:description" content="${d.seo}">
${d.heroUrl ? html`<meta property="og:image" content="${d.heroUrl}">` : ''}
<link rel="stylesheet" href="${d.baseUrl || ''}/assets/site.css">
<style>:root{--accent:${/^#[0-9a-f]{3,8}$/i.test(d.accent || '') ? d.accent : '#4f46e5'}}</style>
${jsonLd({ ...d, hours: d.hours || {} })}
</head>
<body class="site t-${theme}">
${d.preview ? html`<div class="preview-bar">${d.back ? html`<a href="${d.back}" class="pv-back">← Cockpit</a>` : ''}Vorschau für <strong>${d.name}</strong> – so könnte die neue Website aussehen. Design:
  ${Object.keys(SITE_THEMES).map((k) => html`<a href="?theme=${k}" class="${k === theme ? 'on' : ''}">${k}</a>`)}</div>` : ''}
<nav class="snav"><a class="slogo" href="#top">${d.name}</a>
  <div class="slinks"><a href="#leistungen">Leistungen</a><a href="#zeiten">Öffnungszeiten</a><a href="#kontakt">Kontakt</a></div>
  <a class="sbtn small" href="${ctaHref}">${cta}</a></nav>
<header class="shero" id="top"${d.heroUrl ? raw(` style="--hero:url('${encodeURI(d.heroUrl).replace(/'/g, '%27')}')"`) : ''}>
  <div class="shero-text">
    ${d.trust ? html`<span class="strust">★★★★★ ${d.trust}</span>` : ''}
    <p class="seyebrow">${d.categoryLabel || ''}${d.city ? ` · ${d.city}` : ''}</p>
    <h1>${d.tagline || d.name}</h1>
    ${d.about ? html`<p class="slead">${d.about.length > 220 ? d.about.slice(0, 217) + '…' : d.about}</p>` : ''}
    <div class="sactions"><a class="sbtn" href="${ctaHref}">${cta} →</a>${d.phone ? html`<a class="sbtn ghost" href="tel:${d.phone}">📞 ${d.phone}</a>` : ''}</div>
  </div>
  <div class="shero-card">
    <strong>Heute für Sie da</strong>
    <ul>${WEEKDAY_ORDER.slice(0, 6).map((k) => html`<li><span>${WEEKDAY_LABELS[k].slice(0, 2)}</span><span>${d.hours?.[k] || 'geschlossen'}</span></li>`)}</ul>
    <a class="sbtn small" href="${ctaHref}">${cta}</a>
  </div>
</header>
${usps.length ? html`<div class="sticker" aria-label="Vorteile"><div class="sticker-track">${[...usps, ...usps, ...usps].map((u) => html`<span>${u}</span><b>✳</b>`)}</div></div>` : ''}
<main>
  <section class="ssec" id="leistungen"><h2>Leistungen & Preise</h2>
    <div class="scards">${(d.services || []).map((s) => html`<article class="scard"><h3>${s.name}</h3>${s.description ? html`<p>${s.description}</p>` : ''}
      <div class="smeta">${s.duration_min ? html`<span>${s.duration_min} Min.</span>` : ''}<strong>${priceText(s.price_cents)}</strong></div></article>`)}</div>
    <p class="scenter"><a class="sbtn" href="${ctaHref}">${cta}</a></p>
  </section>
  ${d.about ? html`<section class="ssec salt"><h2>Über uns</h2><p class="sprose">${d.about}</p></section>` : ''}
  <section class="ssec sgrid2" id="zeiten">
    <div><h2>Öffnungszeiten</h2><table class="shours">${WEEKDAY_ORDER.map((k) => html`<tr><td>${WEEKDAY_LABELS[k]}</td><td>${d.hours?.[k] || 'geschlossen'}</td></tr>`)}</table></div>
    <div><h2>So finden Sie uns</h2><p>${address || '–'}</p>
      ${mapsQuery ? html`<div class="smap" data-q="${mapsQuery}"><button type="button" class="sbtn ghost" onclick="loadMap(this)">Karte laden (Google Maps)</button>
        <small>Beim Laden der Karte werden Daten an Google übertragen.</small></div>
        <p><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}" target="_blank" rel="noopener noreferrer">Route planen ↗</a></p>` : ''}
    </div>
  </section>
  <section class="ssec salt" id="kontakt"><h2>Kontakt</h2>
    <div class="sgrid2">
      <div><p>${d.phone ? html`📞 <a href="tel:${d.phone}">${d.phone}</a><br>` : ''}${d.email ? html`✉️ <a href="mailto:${d.email}">${d.email}</a><br>` : ''}${address}</p>
        <p>Schreiben Sie uns – wir melden uns schnellstmöglich. Termine können Sie auch direkt online buchen.</p>
        ${d.bookingUrl ? html`<a class="sbtn" href="${d.bookingUrl}">${cta}</a>` : ''}</div>
      ${d.sent
        ? html`<div class="sform sok"><h3>Danke für Ihre Nachricht!</h3><p>Sie bekommen gleich eine Eingangsbestätigung${d.sentMail ? ' per E-Mail' : ''}. Wir melden uns so schnell wie möglich.</p></div>`
        : html`<form class="sform" method="post" action="${d.formAction || '#'}">
        ${d.error ? html`<p class="serr">${d.error}</p>` : ''}
        <label>Name *<input name="name" required maxlength="120"></label>
        <div class="srow"><label>E-Mail<input type="email" name="email" maxlength="200"></label><label>Telefon<input name="phone" maxlength="60"></label></div>
        <label>Ihre Nachricht *<textarea name="message" rows="5" required maxlength="4000"></textarea></label>
        <label class="shp">Website<input name="website" tabindex="-1" autocomplete="off"></label>
        <label class="scheck"><input type="checkbox" name="consent" value="1" required><span>Ich bin einverstanden, dass meine Angaben zur Bearbeitung der Anfrage gespeichert werden (<a href="${d.privacyUrl}">Datenschutz</a>).</span></label>
        <button class="sbtn"${d.preview ? raw(' disabled title="In der Vorschau deaktiviert"') : ''}>Nachricht senden</button>
      </form>`}
    </div>
  </section>
</main>
<footer class="sfoot">
  <div><strong>${d.name}</strong><br>${address}${d.phone ? html`<br>${d.phone}` : ''}</div>
  <div>${WEEKDAY_ORDER.filter((k) => d.hours?.[k]).map((k) => html`${WEEKDAY_LABELS[k].slice(0, 2)} ${d.hours[k]}<br>`)}</div>
  <div><a href="${d.imprintUrl}">Impressum</a> · <a href="${d.privacyUrl}">Datenschutz</a>${d.branding ? html`<br><small>Website & Buchung: ${d.branding}</small>` : ''}</div>
</footer>
<script>
function loadMap(btn){var box=btn.parentNode;var f=document.createElement('iframe');f.loading='lazy';f.title='Karte';f.referrerPolicy='no-referrer-when-downgrade';
f.src='https://maps.google.com/maps?q='+encodeURIComponent(box.getAttribute('data-q'))+'&output=embed';box.innerHTML='';box.appendChild(f);}
</script>
${d.botKey && !d.preview ? html`<script src="${d.baseUrl}/widget.js" data-key="${d.botKey}" data-source="website" async></script>` : ''}
</body></html>`;
}
