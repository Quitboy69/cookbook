import { labels } from '../lib/i18n.js';
import { safeFetch } from '../lib/safe-fetch.js';

/**
 * Website-Check: findet heraus, ob eine Firma schon Online-Buchung hat,
 * und listet konkrete Schwaechen ihrer Website (= deine Verkaufsargumente).
 */

// Bekannte Buchungssysteme im DACH-Raum (Domain-Fragmente)
export const BOOKING_PROVIDERS = [
  ['Treatwell', ['treatwell.', 'widget.treatwell']],
  ['Shore', ['shore.com', 'connect.shore']],
  ['Planity', ['planity.com']],
  ['Booksy', ['booksy.com']],
  ['Fresha', ['fresha.com']],
  ['Salonkee', ['salonkee.']],
  ['Studiobookr', ['studiobookr.']],
  ['Salonized', ['salonized.']],
  ['Phorest', ['phorest.']],
  ['Timify', ['timify.com']],
  ['Calendly', ['calendly.com']],
  ['SimplyBook.me', ['simplybook.']],
  ['Acuity', ['acuityscheduling.com', '.as.me/']],
  ['Setmore', ['setmore.com']],
  ['Square Appointments', ['squareup.com/appointments', 'book.squareup.com']],
  ['eTermin', ['etermin.net']],
  ['Terminland', ['terminland.']],
  ['termin2go', ['termin2go.']],
  ['Doctolib', ['doctolib.']],
  ['Jameda', ['jameda.de']],
  ['Doctena', ['doctena.']],
  ['Samedi', ['samedi.de']],
  ['Microsoft Bookings', ['outlook.office365.com/owa/calendar', 'bookings.cloud.microsoft']],
  ['Google Terminplanung', ['calendar.app.google', 'calendar.google.com/calendar/appointments']],
  ['Bookingkit', ['bookingkit.']],
  ['OpenTable', ['opentable.']],
  ['Quandoo', ['quandoo.']],
  ['TheFork', ['thefork.', 'lafourchette.']],
  ['Resmio', ['resmio.']],
  ['Zenchef', ['zenchef.']],
  ['Bookla / Salonbookr', ['bookla.', 'salonbookr.']],
  ['Agendize', ['agendize.']],
  ['Appointlet', ['appointlet.']],
  ['Cituro', ['cituro.']],
  ['Termed', ['termed.de']],
  ['MeinFriseur Online', ['meinfriseur.online']],
];

const BOOKING_WORDS = /(online[-\s]?(termin|buch|reserv)|termin\s*(online\s*)?(buchen|vereinbaren|reservieren)|jetzt\s*buchen|book\s*(now|online)|tisch\s*reservieren)/i;
const BOOKING_LINK_HINT = /(termin|buch|book|reserv|appointment|booking)/i;

// ---------------------------------------------------------------------------
// HTML-Hilfen (bewusst ohne externe Bibliothek)
// ---------------------------------------------------------------------------
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', copy: '©', euro: '€', ndash: '–', mdash: '—' };

export function decodeEntities(s) {
  return s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] ?? m;
  });
}

function parseAttrs(tag) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  const inner = tag.replace(/^<\s*[\w-]+/, '').replace(/\/?>$/, '');
  while ((m = re.exec(inner))) attrs[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? '');
  return attrs;
}

function tags(html, name) {
  const re = new RegExp(`<${name}\\b[^>]*>`, 'gi');
  return (html.match(re) || []).map(parseAttrs);
}

export function extractText(html) {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|section|header|footer)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\n\s*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function links(html, baseUrl) {
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = parseAttrs(`<a ${m[1]}>`);
    if (!attrs.href) continue;
    let abs = attrs.href;
    try {
      abs = new URL(attrs.href, baseUrl).toString();
    } catch {
      /* ungueltige URL ignorieren */
    }
    out.push({ href: attrs.href, url: abs, text: extractText(m[2]).slice(0, 120) });
  }
  return out;
}

export function detectBookingProvider(haystack) {
  const lower = haystack.toLowerCase();
  for (const [name, needles] of BOOKING_PROVIDERS) {
    if (needles.some((n) => lower.includes(n))) return name;
  }
  return null;
}

/** Wertet eine geladene HTML-Seite aus (ohne Netzwerk – gut testbar). */
export function analyzeHtml(html, { url = '', finalUrl = url, responseMs = null, bytes = null, status = 200 } = {}) {
  const base = finalUrl || url;
  const metas = tags(html, 'meta');
  const meta = (name) => metas.find((m) => (m.name || m.property || '').toLowerCase() === name)?.content?.trim() || '';
  const title = decodeEntities((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s+/g, ' ').trim();
  const h1 = (html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi) || []).map((h) => extractText(h)).filter(Boolean);
  const htmlTag = tags(html, 'html')[0] || {};
  const allLinks = links(html, base);
  const scripts = tags(html, 'script');
  const iframes = tags(html, 'iframe');
  const imgs = tags(html, 'img');
  const text = extractText(html);
  const lowerHtml = html.toLowerCase();
  const year = new Date().getFullYear();

  const srcs = [...scripts.map((s) => s.src || ''), ...iframes.map((s) => s.src || ''), ...allLinks.map((l) => l.url)].join(' ');
  const provider = detectBookingProvider(srcs) || detectBookingProvider(lowerHtml.slice(0, 2_000_000));

  const copyrightYears = [...text.matchAll(/(?:©|\(c\)|copyright)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/gi)].map((m) => Number(m[1]));
  const copyrightYear = copyrightYears.length ? Math.max(...copyrightYears.filter((y) => y > 1995 && y <= year + 1), 0) || null : null;

  const hasLink = (re) => allLinks.some((l) => re.test(l.href) || re.test(l.text));
  const socials = {
    instagram: allLinks.find((l) => /instagram\.com\//i.test(l.url))?.url || null,
    facebook: allLinks.find((l) => /facebook\.com\//i.test(l.url))?.url || null,
    tiktok: allLinks.find((l) => /tiktok\.com\//i.test(l.url))?.url || null,
    whatsapp: allLinks.find((l) => /(wa\.me|api\.whatsapp\.com|whatsapp:\/\/)/i.test(l.url))?.url || null,
  };

  let host = '';
  try {
    host = new URL(base).hostname;
  } catch {
    /* egal */
  }
  const bookingCandidates = allLinks
    .filter((l) => (BOOKING_LINK_HINT.test(l.href) || BOOKING_LINK_HINT.test(l.text)) && /^https?:/i.test(l.url))
    .filter((l) => {
      try {
        return new URL(l.url).hostname === host;
      } catch {
        return false;
      }
    })
    .map((l) => l.url.split('#')[0])
    .filter((u, i, arr) => u !== base && arr.indexOf(u) === i)
    .slice(0, 2);

  return {
    reachable: status < 400,
    status,
    finalUrl: base,
    https: base.startsWith('https://'),
    responseMs,
    bytes,
    title,
    description: meta('description'),
    h1: h1.slice(0, 3),
    lang: htmlTag.lang || '',
    viewport: Boolean(meta('viewport')),
    generator: meta('generator'),
    openGraph: Boolean(meta('og:title') || meta('og:image')),
    favicon: tags(html, 'link').some((l) => /icon/i.test(l.rel || '')),
    structuredData: /application\/ld\+json/i.test(html) && /(LocalBusiness|HairSalon|BeautySalon|HealthAndBeautyBusiness|Organization|Restaurant|Store)/i.test(html),
    phoneLink: hasLink(/^tel:/i),
    emailLink: hasLink(/^mailto:/i),
    phoneInText: /(\+\d{2}[\s\d/()-]{6,}|\b0\d{2,5}[\s/-]?\d{3,})/.test(text),
    impressum: hasLink(/impressum|imprint/i) || /\bimpressum\b/i.test(text),
    datenschutz: hasLink(/datenschutz|privacy/i) || /datenschutzerkl[äa]rung/i.test(text),
    openingHours: /(öffnungszeiten|opening hours|montag|mo\.?\s*[-–]\s*fr|mo\s*-\s*fr)/i.test(text),
    prices: /(preis|preise|€|eur\b)/i.test(text),
    socials,
    googleFonts: /fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(html),
    googleMapsEmbed: iframes.some((f) => /google\.[a-z.]+\/maps/i.test(f.src || '')),
    cookieBanner: /(cookiebot|usercentrics|borlabs|complianz|cookieyes|onetrust|klaro|cookie-?consent|cookie-?banner|consentmanager|iubenda|real-cookie-banner)/i.test(html),
    images: imgs.length,
    imagesWithoutAlt: imgs.filter((i) => !('alt' in i) || !i.alt.trim()).length,
    scripts: scripts.length,
    copyrightYear,
    booking: {
      detected: Boolean(provider),
      provider,
      mentionsBooking: BOOKING_WORDS.test(text),
    },
    bookingCandidates,
    wordCount: text.split(/\s+/).filter(Boolean).length,
    textSample: text.slice(0, 4000),
  };
}

// ---------------------------------------------------------------------------
// Bewertung
// ---------------------------------------------------------------------------
const WEIGHT = { kritisch: 20, wichtig: 8, tipp: 3, chance: 0 };

export function buildFindings(a) {
  const f = [];
  const finding = (level, title, detail, pitch) => f.push({ level, title, detail, pitch });
  const year = new Date().getFullYear();

  if (!a.hasWebsite) {
    finding('chance', 'Keine eigene Website',
      'Kund:innen finden den Betrieb nur über Google Maps, Instagram oder Mundpropaganda.',
      'Wir stellen eine fertige Buchungsseite mit Leistungen, Preisen und Öffnungszeiten bereit – ohne Aufwand für Sie.');
  } else if (!a.reachable) {
    finding('kritisch', 'Website nicht erreichbar',
      `Die Seite lädt nicht${a.error ? ` (${a.error})` : ''}. Interessierte springen sofort ab.`,
      'Wir liefern eine zuverlässige Buchungsseite, die rund um die Uhr erreichbar ist.');
  }

  if (a.booking && !a.booking.detected) {
    finding('chance', 'Keine Online-Terminbuchung',
      a.socials?.whatsapp
        ? 'Termine laufen offenbar per Telefon oder WhatsApp – das kostet täglich Zeit und unterbricht die Arbeit.'
        : 'Termine gehen nur per Telefon. Wer abends oder am Wochenende buchen will, landet bei der Konkurrenz.',
      'Der Buchungsassistent nimmt 24/7 Termine an, verhindert Doppelbuchungen und erinnert Kund:innen automatisch.');
  }

  if (a.hasWebsite && a.reachable) {
    if (!a.https) finding('kritisch', 'Keine sichere Verbindung (HTTPS)', 'Browser zeigen „Nicht sicher“ an – das schreckt ab und schadet dem Google-Ranking.', 'Unsere Seiten laufen ausschließlich verschlüsselt.');
    if (!a.viewport) finding('kritisch', 'Nicht für Smartphones optimiert', 'Die meisten Besucher kommen mit dem Handy – ohne responsives Design ist die Seite dort schwer bedienbar.', 'Buchungsseite und Assistent sind für das Handy gebaut.');
    if (!a.impressum) finding('kritisch', 'Kein Impressum auf der Startseite verlinkt', 'Das Impressum muss von jeder Seite aus leicht erreichbar sein – fehlt der Link, ist das abmahnfähig.', 'Wir achten auf die Pflichtangaben.');
    if (!a.datenschutz) finding('kritisch', 'Keine Datenschutzerklärung auf der Startseite verlinkt', 'Ohne leicht auffindbare Datenschutzerklärung drohen Abmahnungen (DSGVO).', 'Wir achten auf die Pflichtangaben.');
    if (a.wordCount !== undefined && a.wordCount < 80) finding('wichtig', 'Sehr wenig Text auf der Startseite', 'Google kann kaum erkennen, was angeboten wird – schlecht für die Suche nach „Friseur in der Nähe“.', 'Klare Inhalte: Leistungen, Preise, Öffnungszeiten.');
    if (a.responseMs && a.responseMs > 3000) finding('wichtig', `Langsame Ladezeit (${(a.responseMs / 1000).toFixed(1)} s)`, 'Ab 3 Sekunden springen viele Besucher ab.', 'Schlanke, schnelle Seiten.');
    if (a.bytes && a.bytes > 2_500_000) finding('wichtig', 'Sehr große Seite', `Die Startseite ist ${(a.bytes / 1_000_000).toFixed(1)} MB groß – langsam im mobilen Netz.`, '');
    if (!a.title) finding('wichtig', 'Kein Seitentitel', 'Google zeigt keinen sinnvollen Titel an.', 'Saubere Grundlagen für lokale Google-Suche.');
    if (!a.description) finding('wichtig', 'Keine Seitenbeschreibung (Meta-Description)', 'In den Google-Ergebnissen erscheint ein zufälliger Textausschnitt.', 'Saubere Grundlagen für lokale Google-Suche.');
    if (!a.phoneLink) finding('wichtig', 'Telefonnummer nicht antippbar', 'Auf dem Handy kann man nicht direkt anrufen.', 'Anruf- und Buchungsknopf mit einem Fingertipp.');
    if (!a.openingHours) finding('wichtig', 'Öffnungszeiten nicht gefunden', 'Eine der häufigsten Fragen bleibt unbeantwortet.', 'Der Assistent beantwortet solche Fragen automatisch.');
    if (a.copyrightYear && a.copyrightYear < year - 2) finding('wichtig', `Wirkt veraltet (© ${a.copyrightYear})`, 'Ein altes Jahr im Fußbereich lässt vermuten, dass sich niemand um die Seite kümmert.', 'Wir halten Inhalte aktuell.');
    if (a.googleFonts) finding('wichtig', 'Google Fonts werden extern geladen', 'Das überträgt IP-Adressen an Google – deswegen gab es bereits Abmahnwellen.', 'Unsere Seiten laden keine externen Schriften.');
    if (a.googleMapsEmbed && !a.cookieBanner) finding('wichtig', 'Google Maps ohne Einwilligung eingebunden', 'Datenschutzrechtlich riskant.', '');
    if (!a.prices) finding('tipp', 'Keine Preise sichtbar', 'Viele Kund:innen möchten vor der Buchung wissen, was es kostet.', 'Leistungen mit Preisen direkt in der Buchung.');
    if (!a.structuredData) finding('tipp', 'Keine strukturierten Daten für Google', 'Google versteht Adresse und Öffnungszeiten schlechter (lokale Suche).', '');
    if (!a.openGraph) finding('tipp', 'Keine Vorschau für WhatsApp/Facebook', 'Geteilte Links sehen ohne Bild und Titel unattraktiv aus.', '');
    if (a.images > 3 && a.imagesWithoutAlt / a.images > 0.5) finding('tipp', 'Bilder ohne Beschreibung (Alt-Text)', 'Schlecht für Barrierefreiheit und Google-Bildersuche.', '');
    if (a.socials && !a.socials.instagram && !a.socials.facebook) finding('tipp', 'Keine Social-Media-Verlinkung', 'Gerade für Beauty-Betriebe ist Instagram ein wichtiger Vertrauensfaktor.', '');
  }
  return f;
}

export function scoreFindings(findings) {
  let score = 100;
  for (const f of findings) score -= WEIGHT[f.level] ?? 0;
  return Math.max(0, Math.min(100, score));
}

/** Wie lohnend ist der Lead? (0–100, hoeher = besser) */
export function computeLeadScore(lead, a) {
  if (a.booking?.detected) return 10; // hat schon ein Buchungssystem
  let score;
  if (!a.hasWebsite) score = 75;
  else if (!a.reachable) score = 80;
  else score = 55 + Math.round((100 - (a.webScore ?? 100)) * 0.35);
  if (a.socials?.whatsapp) score += 5;
  if (lead.phone) score += 5;
  if (lead.email) score += 3;
  return Math.max(0, Math.min(100, score));
}

/** Vollstaendige Analyse inkl. Laden der Seite (und bis zu 2 "Termin"-Unterseiten). */
export async function analyzeWebsite(url, { fetcher = safeFetch } = {}) {
  const result = { version: 1, analyzedAt: new Date().toISOString(), inputUrl: url || '', hasWebsite: Boolean(url) };
  if (!url) {
    Object.assign(result, { reachable: false, booking: { detected: false, provider: null } });
    result.findings = buildFindings(result);
    result.webScore = 0;
    return result;
  }
  let page;
  let target = url;
  if (!/^https?:\/\//i.test(target)) target = 'https://' + target;
  try {
    page = await fetcher(target);
  } catch (err) {
    // https fehlgeschlagen? -> http probieren
    if (target.startsWith('https://')) {
      try {
        page = await fetcher(target.replace(/^https:/, 'http:'));
      } catch {
        /* unten behandelt */
      }
    }
    if (!page) {
      Object.assign(result, { reachable: false, error: shortError(err), booking: { detected: false, provider: null } });
      result.findings = buildFindings(result);
      result.webScore = 0;
      return result;
    }
  }
  if (!page.ok || !/html|xml|text/i.test(page.contentType || 'text/html')) {
    Object.assign(result, { reachable: false, status: page.status, error: `HTTP ${page.status}`, booking: { detected: false, provider: null } });
    result.findings = buildFindings(result);
    result.webScore = 0;
    return result;
  }
  Object.assign(result, analyzeHtml(page.body, { url: target, finalUrl: page.finalUrl, responseMs: page.ms, bytes: page.bytes, status: page.status }));

  // Buchungssystem auf Unterseiten suchen (z.B. /termin-buchen)
  if (!result.booking.detected) {
    for (const sub of result.bookingCandidates) {
      try {
        const p = await fetcher(sub);
        if (!p.ok) continue;
        const subA = analyzeHtml(p.body, { url: sub, finalUrl: p.finalUrl });
        if (subA.booking.detected) {
          result.booking = { ...subA.booking, viaPage: sub };
          break;
        }
        if (subA.booking.mentionsBooking) result.booking.mentionsBooking = true;
      } catch {
        /* Unterseite ignorieren */
      }
    }
  }
  result.findings = buildFindings(result);
  result.webScore = scoreFindings(result.findings);
  return result;
}

function shortError(err) {
  const code = err?.cause?.code || err?.code;
  if (code === 'ENOTFOUND') return labels('Domain existiert nicht');
  if (code === 'ECONNREFUSED') return labels('Verbindung abgelehnt');
  if (err?.name === 'AbortError' || err?.name === 'TimeoutError') return labels('Zeitüberschreitung');
  if (/certificate|SSL|TLS/i.test(String(err?.message) + String(err?.cause?.message))) return labels('SSL-Zertifikat fehlerhaft');
  return String(err?.message || err).slice(0, 120);
}
