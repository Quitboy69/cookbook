// Social-Media-Agentur: Redaktionsplan, KI-Ideen, Kennzahlen pro Kunde.
import { all, get, insertRow, run } from '../db.js';
import { german, labels } from '../lib/i18n.js';
import { aiEnabled, generate } from './ai.js';

export const PLATFORMS = labels({ instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', google: 'Google-Profil', youtube: 'YouTube', linkedin: 'LinkedIn' });
export const FORMATS = labels({ reel: 'Reel / Kurzvideo', beitrag: 'Beitrag (Bild)', karussell: 'Karussell', story: 'Story', video: 'Video' });
export const POST_STATUS = labels({ idee: 'Idee', produktion: 'In Produktion', geplant: 'Geplant', veroeffentlicht: 'Veröffentlicht' });

/** Content-Ideen je Branche – Vorlagen, wenn keine KI eingerichtet ist. */
const IDEAS = german({
  _: [
    ['reel', 'Ein Tag bei uns – hinter den Kulissen', 'So sieht ein ganz normaler Arbeitstag bei uns aus 👀'],
    ['beitrag', 'Team vorstellen', 'Die Gesichter hinter unserem Betrieb – sagt Hallo! 👋'],
    ['karussell', '3 Tipps unserer Profis', 'Speichern nicht vergessen 📌'],
    ['reel', 'Vorher / Nachher', 'Der Unterschied spricht für sich ✨'],
    ['beitrag', 'Kundenstimme des Monats', 'Danke für das tolle Feedback ❤️'],
    ['story', 'Umfrage: Was wollt ihr als Nächstes sehen?', 'Stimmt ab!'],
    ['reel', 'Häufigste Frage – kurz beantwortet', 'Diese Frage hören wir jeden Tag …'],
    ['beitrag', 'Jetzt online Termin buchen', 'Ab sofort rund um die Uhr buchbar – Link in der Bio 📅'],
  ],
  friseur: [
    ['reel', 'Transformation: Balayage in 30 Sekunden', 'Von natur zu wow 💇‍♀️'],
    ['karussell', '5 Fehler beim Haare-Föhnen', 'Nr. 3 macht fast jeder 😅'],
    ['reel', 'Trendfrisur der Saison', 'Wer traut sich? ✂️'],
  ],
  restaurant: [
    ['reel', 'Gericht der Woche – frisch aus der Küche', 'Heute neu auf der Karte 🍽️'],
    ['beitrag', 'Unser Mittagsmenü', 'Montag bis Freitag – jetzt Tisch reservieren'],
    ['reel', 'Der Koch verrät sein Geheimrezept', 'Nachkochen erlaubt 👨‍🍳'],
  ],
  fitness: [
    ['reel', 'Übung der Woche', 'Richtig ausgeführt in 15 Sekunden 💪'],
    ['karussell', 'Mitglied-Erfolgsgeschichte', 'Von 0 auf Marathon 🏃'],
  ],
  werkstatt: [
    ['reel', 'Darum leuchtet diese Warnlampe', 'Ignorieren ist teuer 🚗'],
    ['beitrag', 'Reifenwechsel-Saison: jetzt Termin sichern', 'Online buchen geht schneller'],
  ],
});

export function postsForMonth(clientId, month) {
  return all(
    "SELECT * FROM social_posts WHERE client_id = ? AND (substr(planned_date,1,7) = ? OR (planned_date IS NULL AND status = 'idee')) ORDER BY planned_date IS NULL, planned_date, id",
    clientId,
    month,
  );
}

export function monthUsage(clientId, month) {
  return get(
    "SELECT COUNT(*) AS planned, SUM(status = 'veroeffentlicht') AS published FROM social_posts WHERE client_id = ? AND substr(planned_date,1,7) = ?",
    clientId,
    month,
  );
}

export function upcomingPosts(fromDate, days = 14) {
  return all(
    `SELECT p.*, c.name AS client_name FROM social_posts p JOIN clients c ON c.id = p.client_id
     WHERE p.planned_date BETWEEN ? AND date(?, '+' || ? || ' days') AND p.status != 'veroeffentlicht' ORDER BY p.planned_date, p.id`,
    fromDate,
    fromDate,
    days,
  );
}

/** Ideen erzeugen (KI wenn vorhanden, sonst Vorlagen) und als "Idee" speichern. */
export async function generateIdeas(client, count = 6) {
  let ideas = [];
  if (aiEnabled()) {
    try {
      const text = await generate({
        system:
          'Du bist Social-Media-Manager für lokale Betriebe. Antworte NUR mit JSON: [{"format":"reel|beitrag|karussell|story","title":"...","caption":"...","hashtags":"#a #b"}]. Deutsch, konkret, lokal, ohne Übertreibungen.',
        prompt: `Erstelle ${count} Content-Ideen für Instagram/TikTok.\nBetrieb: ${client.name}\nBranche: ${client.category || 'Dienstleister'}\nOrt: ${client.city || ''}\nBesonderheiten: ${String(client.about || '').slice(0, 400)}`,
        temperature: 0.8,
        maxOutputTokens: 1500,
        timeoutMs: 30000,
      });
      const json = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
      ideas = json.filter((i) => i && i.title).map((i) => [FORMATS[i.format] ? i.format : 'beitrag', String(i.title).slice(0, 140), String(i.caption || '').slice(0, 800), String(i.hashtags || '').slice(0, 300)]);
    } catch {
      ideas = [];
    }
  }
  if (!ideas.length) {
    const city = (client.city || '').replace(/\s+/g, '');
    const tags = `#${city || 'lokal'} #${(client.category || 'handwerk').replace(/\W+/g, '')} #supportyourlocal`;
    ideas = [...(IDEAS[client.category] || []), ...IDEAS._].slice(0, count).map(([f, t, c]) => [f, t, c, tags]);
  }
  for (const [format, title, caption, hashtags] of ideas) {
    insertRow('social_posts', { client_id: client.id, platform: 'instagram', format, title, caption, hashtags, status: 'idee' });
  }
  return ideas.length;
}

export function statsFor(clientId) {
  return all('SELECT * FROM social_stats WHERE client_id = ? ORDER BY month DESC, platform LIMIT 48', clientId);
}

/** Wachstum gegenueber dem Vormonat je Plattform. */
export function growth(clientId) {
  const rows = all('SELECT * FROM social_stats WHERE client_id = ? ORDER BY platform, month', clientId);
  const byPlatform = {};
  for (const r of rows) (byPlatform[r.platform] ||= []).push(r);
  return Object.entries(byPlatform).map(([platform, list]) => {
    const last = list[list.length - 1];
    const prev = list[list.length - 2];
    const pct = (a, b) => (a != null && b ? Math.round(((a - b) / b) * 1000) / 10 : null);
    return { platform, last, followersDelta: pct(last.followers, prev?.followers), reachDelta: pct(last.reach, prev?.reach) };
  });
}

/** Kennzahlen eines Monats speichern (null-Werte ueberschreiben nichts). */
export function upsertSocialStats(clientId, month, platform, v) {
  run(
    `INSERT INTO social_stats (client_id, month, platform, followers, reach, impressions, engagement, sentiment_pos, sentiment_neu, sentiment_neg)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(client_id, month, platform) DO UPDATE SET
       followers = COALESCE(excluded.followers, followers), reach = COALESCE(excluded.reach, reach),
       impressions = COALESCE(excluded.impressions, impressions), engagement = COALESCE(excluded.engagement, engagement),
       sentiment_pos = COALESCE(excluded.sentiment_pos, sentiment_pos), sentiment_neu = COALESCE(excluded.sentiment_neu, sentiment_neu),
       sentiment_neg = COALESCE(excluded.sentiment_neg, sentiment_neg)`,
    clientId,
    month,
    platform,
    v.followers ?? null,
    v.reach ?? null,
    v.impressions ?? null,
    v.engagement ?? null,
    v.sentiment_pos ?? null,
    v.sentiment_neu ?? null,
    v.sentiment_neg ?? null,
  );
}

/** Leistung je Format (Reels vs. Karussell vs. Bild) aus veroeffentlichten Beitraegen. */
export function formatPerformance(clientId) {
  return all(
    `SELECT format, COUNT(*) AS n, AVG(reach) AS reach, AVG(likes) AS likes FROM social_posts
     WHERE client_id = ? AND status = 'veroeffentlicht' GROUP BY format ORDER BY reach DESC`,
    clientId,
  );
}

export function topPosts(clientId, limit = 5) {
  return all(
    `SELECT * FROM social_posts WHERE client_id = ? AND status = 'veroeffentlicht' AND (reach IS NOT NULL OR likes IS NOT NULL)
     ORDER BY COALESCE(reach,0) + COALESCE(likes,0) * 10 DESC LIMIT ?`,
    clientId,
    limit,
  );
}

/**
 * Beste Posting-Zeiten: Richtwerte fuer lokale Betriebe (Mittagspause, Feierabend, Wochenende),
 * verfeinert durch die Reichweite eigener veroeffentlichter Beitraege.
 */
export const HEAT_HOURS = ['7', '9', '11', '13', '15', '17', '19', '21'];
const BASE_HEAT = {
  mo: [0.2, 0.3, 0.35, 0.55, 0.35, 0.5, 0.7, 0.5],
  di: [0.25, 0.35, 0.4, 0.6, 0.4, 0.55, 0.75, 0.55],
  mi: [0.25, 0.35, 0.4, 0.65, 0.4, 0.55, 0.8, 0.55],
  do: [0.25, 0.35, 0.45, 0.65, 0.45, 0.6, 0.85, 0.6],
  fr: [0.2, 0.3, 0.45, 0.6, 0.5, 0.65, 0.7, 0.5],
  sa: [0.1, 0.4, 0.6, 0.55, 0.5, 0.45, 0.55, 0.45],
  so: [0.1, 0.35, 0.55, 0.5, 0.45, 0.5, 0.75, 0.6],
};
export function postingHeatmap(clientId) {
  const own = all(
    "SELECT planned_date, planned_time, reach FROM social_posts WHERE client_id = ? AND status = 'veroeffentlicht' AND reach > 0 AND planned_time IS NOT NULL AND planned_date IS NOT NULL",
    clientId,
  );
  const grid = Object.fromEntries(Object.entries(BASE_HEAT).map(([k, v]) => [k, [...v]]));
  if (own.length >= 5) {
    const max = Math.max(...own.map((p) => p.reach));
    const keys = ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa'];
    for (const p of own) {
      const day = keys[new Date(`${p.planned_date}T12:00:00Z`).getUTCDay()];
      const h = Number(String(p.planned_time).slice(0, 2));
      const idx = HEAT_HOURS.reduce((best, x, i) => (Math.abs(Number(x) - h) < Math.abs(Number(HEAT_HOURS[best]) - h) ? i : best), 0);
      grid[day][idx] = Math.min(1, (grid[day][idx] + p.reach / max) / 2 + 0.15);
    }
  }
  return { grid, own: own.length };
}
