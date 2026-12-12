// Vela Nordwind – fließende Lichtbänder über der Polarnacht (Standard-Hintergrund).
// Geschrieben für GLSL 1.10 / GLSL ES 1.00: keine Bit-Operationen, keine Texturen,
// alle Zahlen als Gleitkomma. Wird von extension.js in einen Cogl-Shader eingebettet
// und von tools/hintergrund-standbild.js für die Standbilder benutzt.
//
// vela_szene(p, t, a, px)
//   p  Bildposition 0..1, y zeigt nach unten
//   t  Zeit in Sekunden (0..1800, danach von vorn)
//   a  Seitenverhältnis Breite/Höhe
//   px Höhe eines Bildpunkts (1/Bildhöhe)
//
// Alle Bewegungen sind ganzzahlige Vielfache von NW_W: Nach 1800 s steht jedes Band wieder
// genau dort, wo es angefangen hat, der Zeitsprung der Erweiterung ist also nicht zu sehen.

const float NW_W = 0.00349066;                       // 2π / 1800 s
const vec3 NW_TIEF   = vec3(0.016, 0.022, 0.052);     // #04060D
const vec3 NW_NACHT  = vec3(0.043, 0.059, 0.135);     // #0B0F22
const vec3 NW_EIS    = vec3(0.47, 0.88, 1.00);        // #78E0FF
const vec3 NW_IRIS   = vec3(0.48, 0.38, 1.00);        // #7B61FF
const vec3 NW_ORCHID = vec3(0.80, 0.42, 1.00);        // #CC6BFF

float nw_h21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

// Farbe entlang eines Bandes: Eis → Iris → Orchidee
vec3 nw_farbe(float s) {
    s = clamp(s, 0.0, 1.0);
    return mix(mix(NW_EIS, NW_IRIS, s * 2.0), mix(NW_IRIS, NW_ORCHID, s * 2.0 - 1.0), step(0.5, s));
}

// Ein Lichtband. q: gedrehte Koordinaten, k: Zeit als Vielfaches von NW_W.
// Liefert Helligkeit (Hülle mit feinen Fäden und einer hellen Oberkante).
float nw_band(vec2 q, float k, float basis, float amp, float freq, float phase,
              float n1, float n2, float n3, float breite) {
    float x = q.x;
    float y = basis
        + amp * sin(x * freq + phase + k * n1)
        + amp * 0.42 * sin(x * freq * 2.3 - phase * 1.7 - k * n2)
        + amp * 0.16 * sin(x * freq * 5.1 + phase * 0.6 + k * n3);
    float w = breite * (0.62 + 0.38 * sin(x * freq * 0.7 + phase * 2.0 + k * n2));
    float d = (q.y - y) / w;
    float huelle = exp(-d * d);
    float faden = 0.5 + 0.5 * cos(d * 8.0 + x * 2.6 + phase + k * n1);
    faden *= faden * faden;
    float kante = exp(-(d + 0.9) * (d + 0.9) * 9.0);
    float schein = exp(-d * d * 0.10);              // weiter, weicher Lichthof
    return huelle * (0.30 + 0.70 * faden) + kante * 1.9 * huelle + schein * 0.22;
}

vec3 vela_szene(vec2 p, float t, float a, float px) {
    float k = t * NW_W;

    // Himmel: oben etwas heller, unten fast schwarz, dazu zwei weiche Lichtwolken
    vec3 col = mix(NW_NACHT, NW_TIEF, smoothstep(0.0, 1.0, p.y));
    vec2 l1 = (p - vec2(0.80, 0.18)) * vec2(a, 1.0);
    vec2 l2 = (p - vec2(0.10, 0.92)) * vec2(a, 1.0);
    col += NW_IRIS * 0.20 * exp(-dot(l1, l1) * 2.2);
    col += NW_EIS * 0.06 * exp(-dot(l2, l2) * 3.0);

    // Sterne, oben dichter, leise funkelnd
    vec2 g = vec2(p.x * a, p.y) * 85.0;
    vec2 id = floor(g);
    float r = nw_h21(id);
    vec2 o = vec2(nw_h21(id + 7.13), nw_h21(id + 3.71)) - 0.5;
    float ds = length(fract(g) - 0.5 - o * 0.7);
    float funkeln = 0.55 + 0.45 * sin(k * (140.0 + floor(r * 400.0)) + r * 50.0);
    float stern = step(0.978, r) * smoothstep(0.09, 0.0, ds) * funkeln;
    col += vec3(0.82, 0.88, 1.0) * stern * (1.0 - smoothstep(0.15, 0.75, p.y)) * 1.3;

    // Lichtbänder: von links unten nach rechts oben, wie Wind in einem Segel
    vec2 c = vec2((p.x - 0.5) * a, p.y - 0.5);
    float ca = 0.946, sa = 0.326;                    // Drehung um etwa 19 Grad
    vec2 q = vec2(c.x * ca - c.y * sa, c.x * sa + c.y * ca);
    float s = q.x / a + 0.5;

    float b1 = nw_band(q, k, 0.06, 0.085, 2.6, 0.0, 17.0, 11.0, 29.0, 0.060);
    float b2 = nw_band(q, k, 0.17, 0.070, 3.1, 2.1, 13.0, 19.0, 23.0, 0.045);
    float b3 = nw_band(q, k, -0.07, 0.060, 2.2, 4.3, 9.0, 15.0, 31.0, 0.040);
    col += nw_farbe(s * 0.95 + 0.02) * b1 * 0.95;
    col += nw_farbe(s * 0.85 + 0.10) * b2 * 0.55;
    col += nw_farbe(s * 0.90 - 0.05) * b3 * 0.36;

    // weiche Belichtung, Randabdunklung, feines Korn gegen Farbstufen
    col = 1.0 - exp(-col * 1.35);
    vec2 v = (p - 0.5) * vec2(1.0, 1.15);
    col *= 1.0 - 0.38 * dot(v, v) * 2.0;
    col += (nw_h21(vec2(p.x * a, p.y) / px) - 0.5) * (2.0 / 255.0);
    return clamp(col, 0.0, 1.0);
}
