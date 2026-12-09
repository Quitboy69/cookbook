// Vela Neon-Stadt – prozeduraler, animierter Hintergrund.
// Geschrieben für GLSL 1.10 / GLSL ES 1.00: keine Bit-Operationen, keine Texturen,
// alle Zahlen als Gleitkomma. Wird von extension.js in einen Cogl-Shader eingebettet
// und von tools/hintergrund-standbild.js für das Standbild benutzt.
//
// vela_szene(p, t, a, px)
//   p  Bildposition 0..1, y zeigt nach unten
//   t  Zeit in Sekunden
//   a  Seitenverhältnis Breite/Höhe
//   px Höhe eines Bildpunkts (1/Bildhöhe)

const float VELA_HORIZONT = 0.64;

// Zufallswerte ohne sin() (stabil auf allen Grafikchips)
float vela_h11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}

float vela_h21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

vec3 vela_himmel(float y) {
    float h = y / VELA_HORIZONT;
    vec3 c = mix(vec3(0.016, 0.014, 0.060), vec3(0.085, 0.028, 0.165), smoothstep(0.0, 0.65, h));
    return mix(c, vec3(0.300, 0.045, 0.290), smoothstep(0.55, 1.0, h));
}

// Digitaler Regen aus Zeichen in einem 6×8-Raster
vec3 vela_regen(float X, float y, float t) {
    float cw = 0.018;
    float ch = 0.028;
    float spalte = floor(X / cw);
    if (vela_h11(spalte * 2.13) < 0.42)
        return vec3(0.0);
    float tempo = 0.06 + 0.16 * vela_h11(spalte * 7.77);
    float kopf = fract(t * tempo + vela_h11(spalte * 3.3)) * 1.5 - 0.25;
    float abstand = kopf - y;
    if (abstand < 0.0 || abstand > 0.5)
        return vec3(0.0);
    float zeile = floor(y / ch);
    vec2 g = floor(fract(vec2(X / cw, y / ch)) * vec2(6.0, 8.0));
    if (g.x < 1.0 || g.x > 4.0 || g.y < 1.0 || g.y > 6.0)
        return vec3(0.0);
    float wechsel = floor(t * 1.7 + vela_h21(vec2(spalte, zeile)) * 9.0);
    float punkt = step(0.48, vela_h21(vec2(spalte * 17.0 + g.x, zeile * 23.0 + g.y) + wechsel * 3.7));
    float spur = exp(-abstand * 7.0);
    vec3 farbe = mix(vec3(0.10, 0.95, 0.75), vec3(0.85, 1.0, 0.95), step(abstand, ch));
    return farbe * punkt * spur;
}

vec3 vela_sonne(vec2 q, float t, vec3 c) {
    float r = 0.22;
    vec2 d = q - vec2(0.0, VELA_HORIZONT - 0.2);
    float dist = length(d);
    float k = clamp((d.y + r) / (2.0 * r), 0.0, 1.0);
    vec3 farbe = mix(vec3(1.0, 0.86, 0.32), vec3(1.0, 0.16, 0.56), k);
    float innen = smoothstep(r, r - 0.003, dist);
    float streifen = 1.0;
    if (d.y > -0.03) {
        float s = fract(d.y * 22.0 - t * 0.35);
        float luecke = clamp((d.y + 0.03) / r, 0.0, 1.0) * 0.6;
        streifen = smoothstep(luecke - 0.02, luecke + 0.02, s);
    }
    c = mix(c, farbe, innen * streifen);
    return c + vec3(1.0, 0.25, 0.6) * exp(-max(dist - r, 0.0) * 9.0) * 0.26;
}

// Eine Häuserreihe: rgb = Farbe, a = Deckung
vec4 vela_haeuser(float X, float y, float t, float breite, float hmin, float hmax,
                  float saat, vec3 koerper, float licht) {
    float x = X / breite;
    float zelle = floor(x);
    float lx = fract(x);
    float r = vela_h11(zelle * 1.37 + saat);
    float h = mix(hmin, hmax, r * r);
    float turm = step(0.86, vela_h11(zelle * 3.1 + saat * 2.0));
    h *= 1.0 + 0.45 * turm;
    float rand = 0.05 + 0.12 * vela_h11(zelle * 5.7 + saat);
    float dach = VELA_HORIZONT - h;

    // Blinklicht auf Türmen
    vec4 aus = vec4(0.0);
    if (turm > 0.5) {
        vec2 ld = vec2((lx - 0.5) * breite, y - dach + 0.006);
        float blink = step(0.55, fract(t * 0.6 + r * 5.0));
        aus = vec4(1.0, 0.15, 0.2, 1.0) * exp(-length(ld) * 400.0) * blink * licht;
    }
    if (lx < rand || lx > 1.0 - rand || y < dach || y > VELA_HORIZONT)
        return aus;

    float bx = (lx - rand) / (1.0 - 2.0 * rand);
    vec3 c = koerper * (1.25 - 0.5 * (y - dach) / h);

    // Neonkante auf dem Dach
    if (y - dach < 0.0025 && vela_h11(zelle * 9.1 + saat) > 0.45)
        c = mix(vec3(0.15, 0.9, 1.0), vec3(1.0, 0.2, 0.75), step(0.5, vela_h11(zelle * 4.4))) * licht;

    // Fenster
    float spalten = floor(3.0 + 4.0 * vela_h11(zelle * 2.9 + saat));
    float fx = bx * spalten;
    float fy = (y - dach) / 0.012;
    vec2 f = fract(vec2(fx, fy));
    if (fy > 1.0 && f.x > 0.22 && f.x < 0.78 && f.y > 0.28 && f.y < 0.72) {
        vec2 id = vec2(zelle * 13.0 + floor(fx) + saat * 31.0, floor(fy));
        float phase = vela_h21(id) * 7.0;
        float an = step(0.64, vela_h21(id + floor(t * 0.05 + phase) * 0.37));
        float art = vela_h21(id * 1.7);
        vec3 lampe = art < 0.55 ? vec3(1.0, 0.72, 0.35) : (art < 0.82 ? vec3(0.3, 0.9, 1.0) : vec3(1.0, 0.3, 0.8));
        float flackern = vela_h21(id * 3.3) > 0.97 ? step(0.4, fract(t * 2.7 + phase)) : 1.0;
        c = mix(c, lampe * licht, an * flackern * 0.9);
    }

    // Senkrechte Leuchtreklame an manchen nahen Häusern
    if (licht > 0.9 && vela_h11(zelle * 6.6 + saat) > 0.72 && abs(bx - 0.5) < 0.06 && y > dach + 0.03 && y < dach + h * 0.6) {
        float tick = step(0.08, fract(t * 0.23 + r * 3.0));
        c = mix(vec3(1.0, 0.2, 0.75), vec3(0.2, 0.9, 1.0), step(0.5, r)) * (0.7 + 0.3 * tick);
    }
    return vec4(c, 1.0);
}

vec3 vela_boden(float y, float X0, float t, float px) {
    float dy = y - VELA_HORIZONT;
    float z = 0.35 / dy;
    float gx = X0 * z * 3.5;
    float gz = z * 3.0 + t * 1.2;
    float wx = px * z * 3.5 * 1.3;
    float wz = px * z * z / 0.35 * 3.0 * 1.3;
    float dx = abs(fract(gx + 0.5) - 0.5);
    float dz = abs(fract(gz + 0.5) - 0.5);
    float lx = 1.0 - smoothstep(0.0, wx * 1.5, dx) + exp(-dx / (wx * 5.0)) * 0.35;
    float lz = 1.0 - smoothstep(0.0, wz * 1.5, dz) + exp(-dz / (wz * 5.0)) * 0.35;
    float nebel = 1.0 - smoothstep(0.12, 0.6, max(wx, wz));
    vec3 c = vec3(0.025, 0.004, 0.05) + vec3(0.12, 0.02, 0.14) * exp(-dy * 9.0);
    c += vec3(1.0, 0.22, 0.75) * lx * nebel * 0.8;
    c += vec3(0.2, 0.85, 1.0) * lz * nebel * 0.65;
    c += vec3(1.0, 0.3, 0.65) * exp(-abs(X0) * 5.0) * exp(-dy * 6.0) * 0.22;
    return c;
}

vec3 vela_bild(vec2 p, float t, float a, float px) {
    float X = p.x * a;
    float X0 = X - 0.5 * a;
    vec3 c;
    if (p.y < VELA_HORIZONT) {
        c = vela_himmel(p.y);
        c += vela_regen(X, p.y, t) * (1.0 - 0.6 * p.y / VELA_HORIZONT) * 0.55;
        c = vela_sonne(vec2(X0, p.y), t, c);
        vec4 fern = vela_haeuser(X + t * 0.004, p.y, t, 0.055, 0.05, 0.19, 3.0, vec3(0.10, 0.05, 0.19), 0.45);
        c = mix(c, fern.rgb, fern.a);
        vec4 nah = vela_haeuser(X + t * 0.010 + 7.0, p.y, t, 0.10, 0.08, 0.30, 11.0, vec3(0.030, 0.015, 0.060), 1.0);
        c = mix(c, nah.rgb, nah.a);
    } else {
        c = vela_boden(p.y, X0, t, px);
    }
    return c + vec3(1.0, 0.22, 0.7) * exp(-abs(p.y - VELA_HORIZONT) * 70.0) * 0.45;
}

vec3 vela_szene(vec2 p, float t, float a, float px) {
    // Kurze Bildstörungen: Streifen verrutschen, Farben laufen auseinander
    float slot = floor(t / 2.7);
    float glitch = step(0.55, vela_h11(slot * 1.7)) * step(fract(t / 2.7), 0.06);
    vec3 c;
    float band = floor(p.y * 14.0) + floor(t * 30.0);
    if (glitch > 0.5 && vela_h11(band * 3.7 + slot) > 0.6) {
        vec2 q = vec2(p.x + (vela_h11(band + slot * 9.1) - 0.5) * 0.06, p.y);
        c.r = vela_bild(q + vec2(0.004, 0.0), t, a, px).r;
        c.g = vela_bild(q, t, a, px).g;
        c.b = vela_bild(q - vec2(0.004, 0.0), t, a, px).b;
    } else {
        c = vela_bild(p, t, a, px);
    }
    // Bildröhren-Zeilen und ein langsam durchlaufender heller Streifen
    c *= 1.0 - 0.07 * step(fract(p.y / px / 3.0), 0.34);
    c += vec3(0.035, 0.02, 0.05) * smoothstep(0.05, 0.0, abs(fract(p.y - t * 0.06) - 0.5));
    // Dunkle Ränder
    vec2 v = (p - 0.5) * vec2(1.1, 1.3);
    return c * (1.0 - 0.45 * dot(v, v));
}
