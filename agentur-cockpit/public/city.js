// Lebendige 3D-Stadt bei Nacht – echte Haeuser und Strassen, eigenes WebGL2 ohne Bibliotheken.
// Buchungen laufen als Lichtwelle durch die Strassen, jeder Betrieb hat seine Lichtsaeule.
// Sparsam: im Leerlauf 30 Bilder pro Sekunde, unsichtbar gar keine; auf schwachen Geraeten sinkt die Aufloesung von selbst.

const MAX_PULSES = 6;
const WIDTH = [0, 16, 13, 11, 9, 6.4, 4, 1.8, 3.6, 20, 4]; // Breite in Metern je Klasse
const COLORS = {
  buchung: [1, 0.3, 0.66],
  gerettet: [0.3, 1, 0.7],
  luecke: [1, 0.66, 0.2],
  storno: [1, 0.4, 0.3],
  blitz: [0.85, 0.45, 1],
  zahlung: [1, 0.82, 0.35],
  anfrage: [0.45, 0.7, 1],
  warteliste: [0.6, 0.6, 1],
};

// ---------------------------------------------------------------- Shader
const COMMON = `#version 300 es
precision highp float;
uniform float uTime, uMotion, uHaze;
uniform vec4 uPulse[${MAX_PULSES}];
uniform vec3 uPulseColor[${MAX_PULSES}];
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 wave(vec2 p) {
  vec3 c = vec3(0.);
  for (int i = 0; i < ${MAX_PULSES}; i++) {
    float t = uTime - uPulse[i].z;
    if (t < 0. || t > 7. || uPulse[i].w <= 0.) continue;
    float d = distance(p, uPulse[i].xy);
    float r = t * 210.;
    float ring = exp(-pow((d - r) / (16. + r * .035), 2.)) * exp(-t * .5);
    float heart = exp(-d / 55.) * exp(-t * .9) * 1.3;
    c += uPulseColor[i] * (ring + heart) * uPulse[i].w;
  }
  return c;
}
vec3 fog(vec3 c, float d) { float f = 1. - exp(-pow(d / uHaze, 2.4)); return mix(c, vec3(.088, .04, .165), f); }
`;

const VS = {
  wall: `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aInfo;
uniform mat4 uVP; uniform vec3 uEye; uniform float uGrow;
out vec3 vPos; out vec2 vN; out float vU, vSeed, vDist;
void main() {
  float g = smoothstep(0., 1., clamp(uGrow * 1.7 - length(aPos.xy) / 1900. * .7, 0., 1.));
  vec3 p = vec3(aPos.xy, aPos.z * g);
  vPos = vec3(aPos.xy, aPos.z); vU = aInfo.x; vN = aInfo.yz; vSeed = aInfo.w; vDist = distance(p, uEye);
  gl_Position = uVP * vec4(p, 1.);
}`,
  roof: `#version 300 es
precision highp float;
layout(location=0) in vec4 aPos;
uniform mat4 uVP; uniform vec3 uEye; uniform float uGrow;
out vec3 vPos; out float vSeed, vDist;
void main() {
  float g = smoothstep(0., 1., clamp(uGrow * 1.7 - length(aPos.xy) / 1900. * .7, 0., 1.));
  vec3 p = vec3(aPos.xy, aPos.z * g);
  vPos = aPos.xyz; vSeed = aPos.w; vDist = distance(p, uEye);
  gl_Position = uVP * vec4(p, 1.);
}`,
  road: `#version 300 es
precision highp float;
layout(location=0) in vec4 aPos;
layout(location=1) in vec3 aInfo;
uniform mat4 uVP; uniform vec3 uEye;
out vec2 vP; out float vSide, vAlong, vDist; flat out float vClass, vSeed;
void main() {
  vP = aPos.xy; vSide = aPos.z; vAlong = aPos.w; vClass = aInfo.x; vSeed = aInfo.y;
  vec3 p = vec3(aPos.xy, aInfo.z); vDist = distance(p, uEye);
  gl_Position = uVP * vec4(p, 1.);
}`,
  flat: `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVP; uniform vec3 uEye;
out vec2 vP; out float vDist;
void main() { vP = aPos.xy; vDist = distance(aPos, uEye); gl_Position = uVP * vec4(aPos, 1.); }`,
  beam: `#version 300 es
precision highp float;
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aShop;
layout(location=2) in vec4 aColor;
uniform mat4 uVP; uniform vec3 uEye; uniform vec2 uRight; uniform float uRing;
out vec2 vQ; out vec4 vColor; out float vSeed, vDist;
void main() {
  vQ = aQuad; vColor = aColor; vSeed = aShop.w;
  vec3 p = uRing > .5
    ? vec3(aShop.xy + aQuad * 46., .8)
    : vec3(aShop.xy + uRight * aQuad.x * (4. + distance(aShop.xy, uEye.xy) * .006), (aQuad.y * .5 + .5) * aShop.z);
  vDist = distance(p, uEye);
  gl_Position = uVP * vec4(p, 1.);
}`,
  full: `#version 300 es
precision highp float;
const vec2 P[3] = vec2[3](vec2(-1., -1.), vec2(3., -1.), vec2(-1., 3.));
out vec2 vUv;
void main() { vec2 p = P[gl_VertexID]; vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`,
};

const FS = {
  wall: COMMON + `
in vec3 vPos; in vec2 vN; in float vU, vSeed, vDist;
out vec4 o;
void main() {
  vec2 g = vec2(vU / 3., vPos.z / 3.1);
  vec2 id = floor(g), f = fract(g), w = fwidth(g) + .0001;
  float detail = 1. - smoothstep(.22, .62, max(w.x, w.y));
  vec2 a = smoothstep(vec2(.24, .3) - w, vec2(.24, .3) + w, f) * (1. - smoothstep(vec2(.76, .8) - w, vec2(.76, .8) + w, f));
  float win = a.x * a.y;
  float r = hash(id + vSeed * 71.3);
  float share = .16 + .34 * fract(vSeed * 3.7);
  float lit = step(1. - share, r);
  float flip = step(.97, hash(id * 1.7 + floor(uTime * .22 + r * 11.) + vSeed));
  lit = mix(lit, 1. - lit, flip * uMotion);
  vec3 lamp = mix(vec3(1., .66, .3), vec3(1., .86, .6), fract(r * 7.1));
  if (fract(r * 13.7) > .92) lamp = vec3(.66, .58, 1.);
  float side = dot(vN, vec2(-.62, .78));
  vec3 base = mix(vec3(.045, .026, .105), vec3(.13, .08, .27), clamp(vPos.z / 24., 0., 1.));
  base *= .8 + .42 * side;
  base += vec3(.5, .2, .3) * exp(-vPos.z * .5) * .42;
  float hell = fract(vSeed * 9.3);
  float far = (.05 + .16 * hell + .62 * pow(hell, 5.)) * smoothstep(0., 3., vPos.z) * (.5 + .5 * uHaze / 2300.);
  vec3 light = mix(mix(vec3(1., .6, .28), vec3(1., .84, .56), fract(vSeed * 23.)) * far, lamp * win * lit * (.95 + .9 * fract(r * 5.)), detail);
  vec3 c = base + light;
  vec3 wv = wave(vPos.xy);
  c += wv * (.3 + .9 * win * detail);
  o = vec4(fog(c, vDist), 1.);
}`,
  roof: COMMON + `
in vec3 vPos; in float vSeed, vDist;
out vec4 o;
void main() {
  vec3 c = mix(vec3(.062, .04, .14), vec3(.112, .072, .235), fract(vSeed * 5.3));
  c += vec3(.05, .02, .07) * clamp(vPos.z / 40., 0., 1.);
  c += wave(vPos.xy) * .55;
  o = vec4(fog(c, vDist), 1.);
}`,
  edge: COMMON + `
in vec3 vPos; in float vSeed, vDist;
out vec4 o;
void main() {
  vec3 c = vec3(.46, .34, 1.) + wave(vPos.xy) * 2.2;
  o = vec4(c, .1 + .38 * exp(-vDist / 700.));
}`,
  road: COMMON + `
in vec2 vP; in float vSide, vAlong, vDist; flat in float vClass, vSeed;
out vec4 o;
void main() {
  float e = abs(vSide);
  int k = int(vClass + .5);
  float w = float[11](0., 16., 13., 11., 9., 6.4, 4., 1.8, 3.6, 20., 4.)[k];
  float edge = 1. - smoothstep(.72, 1., e);
  vec3 c; float a;
  if (k >= 9) { // Fluss und Bach
    float s = sin(vAlong * .11 - uTime * .9 * uMotion + vP.x * .05) * sin(vAlong * .043 + uTime * .5 * uMotion + vP.y * .07);
    c = mix(vec3(.02, .035, .13), vec3(.07, .16, .46), .4 + .34 * s) + vec3(1., .6, .85) * smoothstep(.8, 1., s) * .5;
    a = edge * .92;
  } else if (k == 8) { // Bahn
    float x = (vAlong - uTime * 26. * uMotion) / 900. + vSeed * 7.;
    float d = (fract(x) - .5) * 900.;
    float train = smoothstep(-95., -88., d) * (1. - smoothstep(0., 4., d)) * step(.45, hash(vec2(floor(x), vSeed)));
    c = vec3(.28, .24, .5) + vec3(1., .85, .55) * train * (.55 + .45 * step(.4, fract(vAlong / 7.)));
    a = edge * (.42 + train * .58);
  } else {
    bool big = k <= 4;
    vec3 tone = big ? vec3(1., .5, .3) : k == 5 ? vec3(.62, .42, 1.) : vec3(.42, .34, .8);
    float power = (k == 1 ? .8 : k == 2 ? .74 : k == 3 ? .64 : k == 4 ? .54 : k == 5 ? .4 : k == 6 ? .26 : .2) * (.4 + .6 * uHaze / 2300.);
    float line = exp(-e * e * (big ? 5.5 : 3.));
    c = tone * power * (.12 + line * .8);
    float lamp = exp(-pow((fract(vAlong / 34. + vSeed) - .5) * 34. / 4., 2.));
    c += vec3(1., .74, .46) * lamp * power * .8 * line;
    a = edge * (big ? .97 : .85);
    if (k <= 5) { // Autos: hin mit weissem, zurueck mit rotem Licht
      float dir = vSide > 0. ? 1. : -1.;
      float speed = k == 1 ? 30. : k == 2 ? 17. : k == 3 ? 14. : k == 4 ? 12. : 8.;
      float gap = k <= 2 ? 62. : k <= 4 ? 90. : 210.;
      float x = (vAlong * dir - uTime * speed * uMotion) / gap + vSeed * 19. + dir * 3.;
      float d = (fract(x) - .5) * gap;
      float on = step(k <= 2 ? .38 : k <= 4 ? .5 : .62, hash(vec2(floor(x), vSeed * 31. + dir)));
      float body = exp(-d * d / 9.) * 1.3 + exp(d / 16.) * step(d, 0.) * .6;
      float lane = exp(-pow((e - .44) * w * .5 / 1.15, 2.));
      c += (dir > 0. ? vec3(1., .94, .78) : vec3(1., .2, .24)) * body * lane * on * 2.2;
    }
  }
  c += wave(vP) * edge * (k >= 9 ? .8 : 1.5);
  o = vec4(fog(c, vDist), a * exp(-pow(vDist / (uHaze * 1.43), 4.)));
}`,
  ground: COMMON + `
in vec2 vP; in float vDist;
out vec4 o;
void main() {
  float r = length(vP) / 1900.;
  vec3 c = mix(vec3(.04, .022, .09), vec3(.028, .015, .07), smoothstep(0., 1., r));
  c += vec3(.13, .05, .1) * exp(-r * r * 7.) * .34;
  c += wave(vP) * .34;
  o = vec4(fog(c, vDist), 1.);
}`,
  green: COMMON + `
in vec2 vP; in float vDist;
out vec4 o;
void main() {
  float n = hash(floor(vP / 7.));
  vec3 c = mix(vec3(.02, .05, .085), vec3(.026, .072, .095), n) + wave(vP) * .4;
  o = vec4(fog(c, vDist), 1.);
}`,
  water: COMMON + `
in vec2 vP; in float vDist;
out vec4 o;
void main() {
  float t = uTime * uMotion;
  float s = sin(vP.x * .06 + t * .7) * sin(vP.y * .075 - t * .5) + .5 * sin((vP.x + vP.y) * .15 + t);
  vec3 c = mix(vec3(.015, .03, .115), vec3(.05, .125, .37), .42 + .28 * s);
  c += vec3(1., .62, .85) * smoothstep(1., 1.4, s) * .55;
  c += wave(vP) * .9;
  o = vec4(fog(c, vDist), 1.);
}`,
  beam: COMMON + `
uniform float uRing;
in vec2 vQ; in vec4 vColor; in float vSeed, vDist;
out vec4 o;
void main() {
  float a;
  if (uRing > .5) {
    float d = length(vQ);
    float t = fract(uTime * .32 * uMotion + vSeed);
    float ring = exp(-pow((d - t) / .035, 2.)) * (1. - t) + exp(-pow((d - .2) / .03, 2.)) * .8;
    a = (ring + exp(-d * 6.5) * .9) * step(d, 1.);
  } else {
    float y = vQ.y * .5 + .5, x = abs(vQ.x);
    a = (pow(1. - x, 3.) * .75 + exp(-x * x * 42.) * 1.5) * pow(1. - y, 1.1);
    a *= .82 + .18 * sin(uTime * 2.1 * uMotion + vSeed * 40. - y * 9.);
  }
  o = vec4(vColor.rgb * a * vColor.a, 1.);
}`,
  sky: COMMON + `
in vec2 vUv; uniform mat4 uInv; uniform vec3 uEye;
out vec4 o;
void main() {
  vec4 h = uInv * vec4(vUv * 2. - 1., 1., 1.);
  vec3 d = normalize(h.xyz / h.w - uEye);
  float y = max(0., d.z);
  vec3 c = mix(vec3(.088, .04, .165), vec3(.022, .012, .07), smoothstep(0., .4, y));
  c += vec3(.85, .24, .5) * exp(-y * 11. + min(0., d.z) * 70.) * .34; // knapp unter dem Horizont schnell ausblenden, dort endet der Boden im Dunst
  vec2 g = vec2(atan(d.y, d.x) * 90., d.z * 150.);
  float s = hash(floor(g));
  vec2 q = fract(g) - .5;
  c += vec3(.85, .8, 1.) * step(.985, s) * exp(-dot(q, q) * 45.) * smoothstep(.05, .25, y) * (.55 + .45 * sin(uTime * 1.3 * uMotion + s * 99.));
  o = vec4(c, 1.);
}`,
  bright: `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uStep; out vec4 o;
void main() {
  vec3 c = vec3(0.);
  for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) c += texture(uTex, vUv + (vec2(x, y) * 2. - 1.) * uStep).rgb;
  c *= .25;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(.42, .95, l), 1.);
}`,
  blur: `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uStep; out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb * .227;
  c += (texture(uTex, vUv + uStep * 1.385).rgb + texture(uTex, vUv - uStep * 1.385).rgb) * .316;
  c += (texture(uTex, vUv + uStep * 3.231).rgb + texture(uTex, vUv - uStep * 3.231).rgb) * .07;
  o = vec4(c, 1.);
}`,
  final: `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex, uGlow; uniform float uAmount, uFade; out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb + texture(uGlow, vUv).rgb * uAmount;
  c = 1. - exp(-c * 1.55);
  c = mix(vec3(dot(c, vec3(.3, .55, .15))), c, 1.12);
  vec2 q = vUv - .5;
  c *= 1. - dot(q, q) * .55;
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.;
  o = vec4(c * uFade, 1.);
}`,
};

// ---------------------------------------------------------------- Mathematik
const norm3 = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function perspective(fov, aspect, near, far, sx, sy) {
  const f = 1 / Math.tan(fov / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[8] = -sx; // Bildmitte verschieben (Platz fuer Bedienfelder)
  m[9] = -sy;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

function lookAt(eye, target) {
  const z = norm3([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = norm3(cross([0, 0, 1], z));
  const y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot3(x, eye), -dot3(y, eye), -dot3(z, eye), 1]);
}

function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}

function invert(m) {
  const inv = new Float64Array(16);
  const s = [
    m[0] * m[5] - m[1] * m[4], m[0] * m[6] - m[2] * m[4], m[0] * m[7] - m[3] * m[4], m[1] * m[6] - m[2] * m[5], m[1] * m[7] - m[3] * m[5], m[2] * m[7] - m[3] * m[6],
  ];
  const c = [
    m[8] * m[13] - m[9] * m[12], m[8] * m[14] - m[10] * m[12], m[8] * m[15] - m[11] * m[12], m[9] * m[14] - m[10] * m[13], m[9] * m[15] - m[11] * m[13], m[10] * m[15] - m[11] * m[14],
  ];
  const d = 1 / (s[0] * c[5] - s[1] * c[4] + s[2] * c[3] + s[3] * c[2] - s[4] * c[1] + s[5] * c[0]);
  inv[0] = (m[5] * c[5] - m[6] * c[4] + m[7] * c[3]) * d;
  inv[1] = (-m[1] * c[5] + m[2] * c[4] - m[3] * c[3]) * d;
  inv[2] = (m[13] * s[5] - m[14] * s[4] + m[15] * s[3]) * d;
  inv[3] = (-m[9] * s[5] + m[10] * s[4] - m[11] * s[3]) * d;
  inv[4] = (-m[4] * c[5] + m[6] * c[2] - m[7] * c[1]) * d;
  inv[5] = (m[0] * c[5] - m[2] * c[2] + m[3] * c[1]) * d;
  inv[6] = (-m[12] * s[5] + m[14] * s[2] - m[15] * s[1]) * d;
  inv[7] = (m[8] * s[5] - m[10] * s[2] + m[11] * s[1]) * d;
  inv[8] = (m[4] * c[4] - m[5] * c[2] + m[7] * c[0]) * d;
  inv[9] = (-m[0] * c[4] + m[1] * c[2] - m[3] * c[0]) * d;
  inv[10] = (m[12] * s[4] - m[13] * s[2] + m[15] * s[0]) * d;
  inv[11] = (-m[8] * s[4] + m[9] * s[2] - m[11] * s[0]) * d;
  inv[12] = (-m[4] * c[3] + m[5] * c[1] - m[6] * c[0]) * d;
  inv[13] = (m[0] * c[3] - m[1] * c[1] + m[2] * c[0]) * d;
  inv[14] = (-m[12] * s[3] + m[13] * s[1] - m[14] * s[0]) * d;
  inv[15] = (m[8] * s[3] - m[9] * s[1] + m[10] * s[0]) * d;
  return new Float32Array(inv);
}

// ---------------------------------------------------------------- Vielecke in Dreiecke zerlegen
const area2 = (p) => {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return a;
};
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const crosses = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;

/** rings: [[ [x,y], ... ], innenhof, ...] -> Punkte je drei fuer ein Dreieck (gegen den Uhrzeigersinn). */
export function triangulate(rings) {
  let poly = area2(rings[0]) < 0 ? rings[0].slice().reverse() : rings[0].slice();
  const holes = rings.slice(1).map((h) => (area2(h) > 0 ? h.slice().reverse() : h.slice())).sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));
  for (const hole of holes) {
    // Innenhof ueber eine Bruecke zum naechsten sichtbaren Eckpunkt anschliessen
    let hi = 0;
    hole.forEach((p, i) => { if (p[0] > hole[hi][0]) hi = i; });
    const h = hole[hi];
    const order = poly.map((p, i) => [(p[0] - h[0]) ** 2 + (p[1] - h[1]) ** 2, i]).sort((a, b) => a[0] - b[0]);
    const clear = (p) => {
      for (const ring of [poly, hole]) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (crosses(h, p, ring[j], ring[i])) return false;
      return true;
    };
    const found = order.find(([, i]) => clear(poly[i]));
    if (!found) continue;
    const at = found[1];
    poly = [...poly.slice(0, at + 1), ...hole.slice(hi), ...hole.slice(0, hi + 1), ...poly.slice(at)];
  }
  const out = [];
  const idx = poly.map((_, i) => i);
  let guard = idx.length * 2;
  let i = 0;
  while (idx.length > 3 && guard > 0) {
    const n = idx.length;
    const a = poly[idx[(i + n - 1) % n]], b = poly[idx[i % n]], c = poly[idx[(i + 1) % n]];
    let ear = turn(a, b, c) > 0;
    if (ear) {
      for (let k = 2; k < n - 1; k++) {
        const p = poly[idx[(i + k) % n]];
        if (p === a || p === b || p === c || (p[0] === a[0] && p[1] === a[1]) || (p[0] === c[0] && p[1] === c[1]) || (p[0] === b[0] && p[1] === b[1])) continue;
        if (turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0) {
          ear = false;
          break;
        }
      }
    }
    if (ear || turn(a, b, c) === 0) {
      if (ear) out.push(a, b, c);
      idx.splice(i % n, 1);
      guard = idx.length * 2;
      if (i >= idx.length) i = 0;
    } else {
      i = (i + 1) % n;
      guard--;
    }
  }
  if (idx.length === 3) out.push(...idx.map((k) => poly[k]));
  return out;
}

// ---------------------------------------------------------------- Stadtdatei lesen und Netze bauen
export function parseCity(buffer) {
  const headLen = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headLen)));
  const data = new Int16Array(buffer, 4 + headLen);
  const u = head.unit;
  let pos = 0;
  const ring = () => {
    const n = data[pos++];
    const pts = new Array(n);
    let x = 0, y = 0;
    for (let i = 0; i < n; i++) {
      x += data[pos++];
      y += data[pos++];
      pts[i] = [x * u, y * u];
    }
    return pts;
  };
  const out = { head, haus: [], weg: [], wasser: [], gruen: [] };
  let end = head.len.haus;
  while (pos < end) {
    const rings = data[pos++], h = data[pos++] / 10;
    out.haus.push({ h, rings: Array.from({ length: rings }, ring) });
  }
  end += head.len.weg;
  while (pos < end) {
    const cls = data[pos++];
    out.weg.push({ cls, pts: ring() });
  }
  for (const key of ['wasser', 'gruen']) {
    end += head.len[key];
    while (pos < end) {
      const rings = data[pos++];
      out[key].push(Array.from({ length: rings }, ring));
    }
  }
  return out;
}

const seedOf = (x, y) => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

function buildMeshes(city) {
  const wall = [], wallIdx = [], roof = [], edge = [];
  for (const b of city.haus) {
    const [ox, oy] = b.rings[0][0];
    const seed = seedOf(ox, oy);
    const size = Math.abs(area2(b.rings[0])) / 2;
    const r = Math.hypot(ox, oy);
    // Viele Haeuser haben in den Kartendaten keine Hoehe (Standard 5 m) – dann nach Groesse und Lage schaetzen
    const h = b.h > 5.2 ? b.h : (size < 60 ? 3.2 + seed * 1.6 : 6 + seed * 4.5 + Math.max(0, 1 - r / 700) * (4 + seed * 5));
    for (const [k, points] of b.rings.entries()) {
      const ccw = area2(points) > 0;
      const p = ccw === (k === 0) ? points : points.slice().reverse();
      let u = seed * 40;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const a = p[j], c = p[i];
        const dx = c[0] - a[0], dy = c[1] - a[1];
        const len = Math.hypot(dx, dy);
        if (len < 0.2) continue;
        const nx = dy / len, ny = -dx / len;
        const v = wall.length / 7;
        wall.push(a[0], a[1], 0, u, nx, ny, seed, c[0], c[1], 0, u + len, nx, ny, seed, c[0], c[1], h, u + len, nx, ny, seed, a[0], a[1], h, u, nx, ny, seed);
        wallIdx.push(v, v + 1, v + 2, v, v + 2, v + 3);
        edge.push(a[0], a[1], h + 0.05, seed, c[0], c[1], h + 0.05, seed);
        u += len;
      }
    }
    for (const p of triangulate(b.rings)) roof.push(p[0], p[1], h, seed);
  }
  const road = [], roadIdx = [];
  // Kleine Wege zuerst, grosse Strassen darueber
  for (const w of city.weg.slice().sort((a, b) => b.cls - a.cls)) {
    const p = w.pts;
    const half = WIDTH[w.cls] / 2;
    const seed = seedOf(p[0][0], p[0][1]);
    const z = w.cls >= 9 ? 0.25 : 0.4 + (9 - w.cls) * 0.05;
    let along = seed * 300;
    const base = road.length / 7;
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[i], c = p[Math.min(p.length - 1, i + 1)];
      const n1 = norm3([-(b[1] - a[1]), b[0] - a[0], 0]), n2 = norm3([-(c[1] - b[1]), c[0] - b[0], 0]);
      const n = i === 0 ? n2 : i === p.length - 1 ? n1 : norm3([n1[0] + n2[0], n1[1] + n2[1], 0]);
      const ref = i === 0 ? n2 : n1;
      const stretch = half / Math.max(0.5, n[0] * ref[0] + n[1] * ref[1]);
      if (i) along += Math.hypot(b[0] - a[0], b[1] - a[1]);
      road.push(b[0] + n[0] * stretch, b[1] + n[1] * stretch, 1, along, w.cls, seed, z, b[0] - n[0] * stretch, b[1] - n[1] * stretch, -1, along, w.cls, seed, z);
      if (i) {
        const v = base + i * 2;
        roadIdx.push(v - 2, v - 1, v, v, v - 1, v + 1);
      }
    }
  }
  const flat = (list, z) => {
    const out = [];
    for (const rings of list) for (const p of triangulate(rings)) out.push(p[0], p[1], z);
    return new Float32Array(out);
  };
  return {
    wall: new Float32Array(wall), wallIdx: new Uint32Array(wallIdx), roof: new Float32Array(roof), edge: new Float32Array(edge),
    road: new Float32Array(road), roadIdx: new Uint32Array(roadIdx), water: flat(city.wasser, 0.2), green: flat(city.gruen, 0.1),
  };
}

// ---------------------------------------------------------------- Ansicht
const STYLE = `
.stadt-marken{position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict}
.stadt-marke{position:absolute;left:0;top:0;display:flex;align-items:center;gap:0;white-space:nowrap;padding:3px;border-radius:99px;background:rgba(20,11,42,.82);border:1px solid color-mix(in srgb,var(--m) 65%,transparent);box-shadow:0 0 18px color-mix(in srgb,var(--m) 45%,transparent);font:650 13px/1 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;color:#fff;transition:opacity .25s}
.stadt-marke b{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;font-size:14px;font-weight:400;background:color-mix(in srgb,var(--m) 30%,#140b2a)}
.stadt-marke span{padding:0 10px 0 7px}
.stadt-marke.eng span{display:none}
.stadt-marke.ruhig{opacity:.5;box-shadow:none}
.stadt-marke.hallo b{animation:stadt-hallo .9s cubic-bezier(.2,1.6,.4,1) 2}
@keyframes stadt-hallo{40%{transform:scale(1.35)}}
.stadt-weg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.stadt-weg path{fill:none;stroke:#ffd28a;stroke-width:3;stroke-linecap:round;stroke-dasharray:2 9;filter:drop-shadow(0 0 7px #ffb03a);animation:stadt-weg 1.1s linear infinite}
@keyframes stadt-weg{to{stroke-dashoffset:-11}}
.stadt-zahl{position:absolute;transform:translate(-50%,-100%);font:800 28px/1 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;color:#ffd1e8;text-shadow:0 0 22px #ff4fa3,0 2px 8px #0008;animation:stadt-zahl 3.5s ease-out both;white-space:nowrap}
.stadt-zahl.gerettet{color:#d3ffe9;text-shadow:0 0 22px #2ee6a0,0 2px 8px #0008}
.stadt-zahl.luecke,.stadt-zahl.zahlung{color:#ffeccb;text-shadow:0 0 22px #ffb03a,0 2px 8px #0008}
.stadt-zahl.storno{color:#ffd9d0;text-shadow:0 0 22px #ff6a4a,0 2px 8px #0008}
@keyframes stadt-zahl{0%{opacity:0;margin-top:26px;scale:.6}12%{opacity:1;scale:1.12}22%{scale:1}75%{opacity:1}100%{opacity:0;margin-top:-58px}}
@media (prefers-reduced-motion:reduce){.stadt-zahl{animation-name:stadt-still}@keyframes stadt-still{0%,85%{opacity:1}100%{opacity:0}}.stadt-marke.hallo b,.stadt-weg path{animation:none}}
`;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Stadt in ein Canvas zeichnen. Rueckgabe: Steuerung oder null, wenn das Geraet kein WebGL2 kann.
 * options: { url, shops, onPick, start: { dist, pitch, azimuth }, fit: { left, right, top, bottom }, interactive, touchAction, wheel, intro, onLost }
 * fit = Bereich des Bildes (0 bis 1), in dem alle Betriebe zu sehen sein sollen; die Kamera pendelt dann, statt die Stadt zu umkreisen.
 * Betrieb: { id, lat, lon, color, icon, label, big, dim }. Das Canvas braucht ein Elternelement mit position: relative.
 */
export async function mountCity(canvas, options = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: options.idle ? 'low-power' : 'high-performance' });
  if (!gl) return null;
  const res = await fetch(options.url || '/api/heute/stadt');
  if (!res.ok) return null;
  const city = parseCity(await res.arrayBuffer());
  const mesh = buildMeshes(city);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const head = city.head;

  // ---- Programme
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = (vs, fs) => {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS[vs]));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, FS[fs]));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  };
  const P = {
    wall: program('wall', 'wall'), roof: program('roof', 'roof'), edge: program('roof', 'edge'), road: program('road', 'road'), ground: program('flat', 'ground'),
    green: program('flat', 'green'), water: program('flat', 'water'), beam: program('beam', 'beam'), sky: program('full', 'sky'),
    bright: program('full', 'bright'), blur: program('full', 'blur'), final: program('full', 'final'),
  };

  // ---- Netze
  const vao = (data, layout, index = null) => {
    const a = gl.createVertexArray();
    gl.bindVertexArray(a);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = layout.reduce((s, n) => s + n, 0) * 4;
    let off = 0;
    layout.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off);
      off += n * 4;
    });
    if (index) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return { a, count: index ? index.length : data.length / (stride / 4) };
  };
  const R = 9000;
  const M = {
    wall: vao(mesh.wall, [3, 4], mesh.wallIdx), roof: vao(mesh.roof, [4]), edge: vao(mesh.edge, [4]), road: vao(mesh.road, [4, 3], mesh.roadIdx),
    water: vao(mesh.water, [3]), green: vao(mesh.green, [3]), ground: vao(new Float32Array([-R, -R, 0, R, -R, 0, R, R, 0, -R, -R, 0, R, R, 0, -R, R, 0]), [3]),
  };
  const empty = gl.createVertexArray();
  const beam = { a: gl.createVertexArray(), buf: gl.createBuffer(), count: 0 };
  gl.bindVertexArray(beam.a);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, beam.buf);
  for (const [i, off] of [[1, 0], [2, 16]]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, off);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.bindVertexArray(null);

  // ---- Bildpuffer (Kantenglaettung + Leuchten)
  let targets = null;
  let quality = 1;
  let glow = true;
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  const texture = (w, h) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  };
  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1) * quality;
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (targets && targets.w === w && targets.h === h) return;
    canvas.width = w;
    canvas.height = h;
    if (targets) {
      for (const t of [targets.scene, targets.g1, targets.g2]) {
        gl.deleteTexture(t.t);
        gl.deleteFramebuffer(t.f);
      }
      gl.deleteRenderbuffer(targets.color);
      gl.deleteRenderbuffer(targets.depth);
      gl.deleteFramebuffer(targets.ms);
    }
    const ms = gl.createFramebuffer(), color = gl.createRenderbuffer(), depth = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
    gl.bindRenderbuffer(gl.RENDERBUFFER, color);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    const gw = Math.max(2, w >> 2), gh = Math.max(2, h >> 2);
    targets = { w, h, ms, color, depth, scene: texture(w, h), g1: texture(gw, gh), g2: texture(gw, gh) };
    dirty = true;
  }

  // ---- Kamera
  const start = { x: 0, y: 0, dist: 1150, pitch: 0.62, azimuth: -0.6, ...options.start };
  const cam = { ...start };
  let goal = { ...start };
  let flight = null;
  const box = { left: 0.06, right: 0.94, top: 0.16, bottom: 0.62, ...options.fit };
  const shift = options.fit ? [box.left + box.right - 1, 1 - box.top - box.bottom] : [0, 0]; // Bildmitte in die Mitte des freien Bereichs
  const metresLat = 111320;
  const metresLon = 111320 * Math.cos((head.lat * Math.PI) / 180);
  const toXY = (lat, lon) => [(lon - head.lon) * metresLon, (lat - head.lat) * metresLat];
  let vp = null;

  function place(lat, lon) {
    const [x, y] = toXY(lat, lon);
    return Math.hypot(x, y) < head.radius * 1.05 ? [x, y] : null;
  }

  // ---- Betriebe
  let shops = [];
  if (!document.getElementById('stadt-stil')) {
    const style = document.createElement('style');
    style.id = 'stadt-stil';
    style.textContent = STYLE;
    document.head.append(style);
  }
  const marks = document.createElement('div');
  marks.className = 'stadt-marken';
  marks.setAttribute('aria-hidden', 'true');
  canvas.after(marks);
  const rgb = (hex) => (/^#[0-9a-f]{6}$/i.test(hex || '') ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) : [0.55, 0.36, 0.96]);
  /** Dunkle Markenfarben aufhellen, damit sie nachts leuchten. */
  const glowing = (c) => {
    const m = Math.max(...c, 0.01);
    return c.map((v) => 0.25 + (v / m) * 0.75);
  };

  let floats = []; // aufsteigende Zahlen und Texte
  let points = []; // viele kleine Lichter ohne Schild (z. B. offene Leads)
  const fill = () => {
    const rows = [...shops.map((s) => [s, s.dim ? 0.35 : 1]), ...points.map((p) => [p, p.power ?? 0.5])];
    const data = new Float32Array(rows.length * 8);
    rows.forEach(([s, power], i) => data.set([s.at[0], s.at[1], s.top, seedOf(...s.at), ...glowing(rgb(s.color)), power], i * 8));
    gl.bindBuffer(gl.ARRAY_BUFFER, beam.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    beam.count = rows.length;
    dirty = true;
  };
  /** Kleine Lichter: [{ id, lat, lon, color, power (0–1), height }] */
  function setPoints(list) {
    points = list.map((p) => ({ ...p, at: Number.isFinite(p.lat) && Number.isFinite(p.lon) ? place(p.lat, p.lon) : null, top: p.height || 34 })).filter((p) => p.at);
    fill();
  }

  // Weg von Halt zu Halt als leuchtende Boegen
  const NS = 'http://www.w3.org/2000/svg';
  const way = document.createElementNS(NS, 'svg');
  const line = document.createElementNS(NS, 'path');
  way.setAttribute('class', 'stadt-weg');
  way.append(line);
  let route = [];
  function setRoute(list) {
    const stops = list.map((p) => place(p.lat, p.lon)).filter(Boolean);
    route = [];
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1], stops[i]];
      const high = Math.min(120, 26 + Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.16);
      for (let k = i > 1 ? 1 : 0; k <= 14; k++) route.push([a[0] + ((b[0] - a[0]) * k) / 14, a[1] + ((b[1] - a[1]) * k) / 14, Math.sin((Math.PI * k) / 14) * high]);
    }
    if (route.length) marks.prepend(way);
    else way.remove();
    dirty = true;
  }

  function setShops(list) {
    for (const s of shops) s.el.remove();
    shops = list.map((s) => ({ ...s, at: Number.isFinite(s.lat) && Number.isFinite(s.lon) ? place(s.lat, s.lon) : null })).filter((s) => s.at);
    shops.forEach((s) => {
      const c = glowing(rgb(s.color));
      s.top = s.height || (s.big ? 150 : 95 + seedOf(...s.at) * 30);
      const el = document.createElement('div');
      el.className = `stadt-marke${s.dim ? ' ruhig' : ''}`;
      el.style.setProperty('--m', `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`);
      const icon = document.createElement('b');
      icon.textContent = s.icon || '📍';
      el.append(icon);
      if (s.label) {
        const name = document.createElement('span');
        name.textContent = s.label;
        el.append(name);
      }
      marks.append(el);
      s.el = el;
    });
    fill();
  }

  const view = (c) => {
    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    const eye = [c.x - Math.cos(c.azimuth) * cp * c.dist, c.y - Math.sin(c.azimuth) * cp * c.dist, Math.max(18, sp * c.dist)];
    return { eye, vp: multiply(perspective(0.72, canvas.clientWidth / Math.max(1, canvas.clientHeight), 4, 9000, shift[0], shift[1]), lookAt(eye, [c.x, c.y, 14])) };
  };
  const SWING = 0.3; // so weit pendelt die Kamera nach links und rechts
  /** Kleinster Abstand, bei dem alle Betriebe im gewuenschten Bildbereich bleiben – auch waehrend die Kamera pendelt. */
  function fitted() {
    const { left, right, top, bottom } = box;
    const near = shops.filter((s) => Math.hypot(...s.at) < 1600);
    if (!near.length || canvas.clientWidth < 2) return null;
    const mid = [0, 1].map((k) => (Math.min(...near.map((s) => s.at[k])) + Math.max(...near.map((s) => s.at[k]))) / 2);
    let best = null;
    for (let dist = near.length > 1 ? 420 : 620; dist < 2500; dist *= 1.06) {
      const c = { ...start, x: mid[0], y: mid[1], dist };
      let fits = true;
      for (const swing of [0, -SWING, SWING]) {
        const m = view({ ...c, azimuth: start.azimuth + swing }).vp;
        for (const s of near) for (const z of [0, s.top + 30]) {
          const w = m[3] * s.at[0] + m[7] * s.at[1] + m[11] * z + m[15];
          const px = (m[0] * s.at[0] + m[4] * s.at[1] + m[8] * z + m[12]) / w * 0.5 + 0.5, py = 0.5 - (m[1] * s.at[0] + m[5] * s.at[1] + m[9] * z + m[13]) / w * 0.5;
          if (w <= 1 || px < left || px > right || py < top || py > bottom) fits = false;
        }
      }
      best = c;
      if (fits) break;
    }
    return best;
  }

  const project = (x, y, z) => {
    const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (w <= 1) return null;
    return [((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w * 0.5 + 0.5) * canvas.clientWidth, (0.5 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w * 0.5) * canvas.clientHeight, w];
  };

  // ---- Lichtwellen
  const pulses = new Float32Array(MAX_PULSES * 4);
  const pulseColor = new Float32Array(MAX_PULSES * 3);
  let nextPulse = 0;
  let busyUntil = 0;
  function pulse({ id, lat, lon, kind = 'buchung', color, text = '', power = 1 }) {
    const shop = id !== undefined ? shops.find((s) => s.id === id) : null;
    const at = shop?.at || (Number.isFinite(lat) && Number.isFinite(lon) ? place(lat, lon) : null) || [0, 0];
    const c = color ? glowing(rgb(color)) : COLORS[kind] || COLORS.buchung;
    pulses.set([at[0], at[1], clock, power], nextPulse * 4);
    pulseColor.set(c, nextPulse * 3);
    nextPulse = (nextPulse + 1) % MAX_PULSES;
    busyUntil = performance.now() + 5000;
    if (text) {
      const el = document.createElement('div');
      el.className = `stadt-zahl ${kind}`;
      el.textContent = text;
      marks.append(el);
      const float = { el, at, z: (shop?.top || 90) + 34 };
      floats.push(float);
      setTimeout(() => {
        el.remove();
        floats = floats.filter((f) => f !== float);
      }, 3600);
    }
    if (shop?.el) {
      shop.el.classList.remove('hallo');
      void shop.el.offsetWidth;
      shop.el.classList.add('hallo');
    }
    dirty = true;
  }

  function flyTo({ lat, lon, dist = 420, pitch = 0.55, azimuth = null, ms = 3200 }) {
    const at = lat === undefined ? [0, 0] : place(lat, lon);
    if (!at) return Promise.resolve(false);
    const to = { x: at[0], y: at[1], dist, pitch, azimuth: azimuth ?? cam.azimuth + 0.9 };
    if (still || ms <= 0) {
      Object.assign(cam, to);
      goal = { ...to };
      dirty = true;
      return Promise.resolve(true);
    }
    return new Promise((done) => {
      flight?.done(false);
      flight = { from: { ...cam }, to, t0: performance.now(), ms, done };
    });
  }

  // ---- Bedienung: ziehen, zoomen, antippen
  let lastTouch = 0;
  if (options.interactive !== false) {
    const pointers = new Map();
    let moved = 0;
    let pinch = 0;
    canvas.style.touchAction = options.touchAction || 'pan-y';
    canvas.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      canvas.setPointerCapture(e.pointerId);
      moved = 0;
      pinch = 0;
    });
    canvas.addEventListener('pointermove', (e) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      const dx = e.clientX - last[0], dy = e.clientY - last[1];
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved < 5) return;
      flight?.done(false);
      flight = null;
      lastTouch = performance.now();
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) goal.dist = clamp((goal.dist * pinch) / d, 140, 2600);
        pinch = d;
        return;
      }
      if (e.shiftKey || e.buttons === 2) {
        const s = goal.dist / canvas.clientHeight;
        const ca = Math.cos(goal.azimuth), sa = Math.sin(goal.azimuth);
        goal.x = clamp(goal.x + (sa * dx - ca * dy) * -s * -1, -1500, 1500);
        goal.y = clamp(goal.y + (-ca * dx - sa * dy) * -s * -1, -1500, 1500);
      } else {
        goal.azimuth -= dx * 0.005;
        if (e.pointerType === 'mouse') goal.pitch = clamp(goal.pitch + dy * 0.003, 0.14, 1.35);
      }
    });
    const up = (e) => {
      const was = pointers.delete(e.pointerId);
      if (was && e.type === 'pointerup' && moved < 6 && vp) {
        const box = canvas.getBoundingClientRect();
        let best = null;
        for (const s of [...shops, ...points]) {
          const reach = s.el ? 44 : 24;
          for (const z of [s.top, 0]) {
            const p = project(s.at[0], s.at[1], z);
            const d = p ? Math.hypot(p[0] - (e.clientX - box.left), p[1] - (e.clientY - box.top)) * (44 / reach) : 1e9;
            if (d < 44 && (!best || d < best.d)) best = { d, s };
          }
        }
        options.onPick?.(best?.s || null);
      }
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    if (options.wheel) {
      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        lastTouch = performance.now();
        flight?.done(false);
        flight = null;
        goal.dist = clamp(goal.dist * Math.exp(e.deltaY * 0.0012), 140, 2600);
      }, { passive: false });
    }
  }

  // ---- Zeichnen
  let clock = 0;
  let dirty = true;
  let last = 0;
  let dead = false;
  let visible = true;
  let born = 0;
  let tidied = 0;
  let swing = 0;
  const slow = [];
  const use = (prog, eye) => {
    gl.useProgram(prog.p);
    const u = prog.u;
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vp);
    if (u.uEye) gl.uniform3fv(u.uEye, eye);
    if (u.uTime) gl.uniform1f(u.uTime, clock);
    if (u.uMotion) gl.uniform1f(u.uMotion, still ? 0 : 1);
    if (u.uHaze) gl.uniform1f(u.uHaze, Math.max(2300, cam.dist * 2.05)); // von weit weg bleibt die Stadt klar und hell
    if (u.uPulse) gl.uniform4fv(u.uPulse, pulses);
    if (u.uPulseColor) gl.uniform3fv(u.uPulseColor, pulseColor);
    return u;
  };
  const draw = (m, mode = gl.TRIANGLES, indexed = false) => {
    if (!m.count) return;
    gl.bindVertexArray(m.a);
    if (indexed) gl.drawElements(mode, m.count, gl.UNSIGNED_INT, 0);
    else gl.drawArrays(mode, 0, m.count);
  };
  const pass = (prog, target, tex, set) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null);
    gl.viewport(0, 0, target ? target.w : targets.w, target ? target.h : targets.h);
    gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex.t);
    gl.uniform1i(prog.u.uTex, 0);
    set?.(prog.u);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  function frame(now) {
    if (dead) return;
    requestAnimationFrame(frame);
    if (!visible || document.hidden || gl.isContextLost()) return void (last = 0);
    const active = flight || now < busyUntil || now - lastTouch < 1500 || now - born < 3500;
    if (still && !dirty && !active) return;
    if (last && !active && now - last < (options.idle || 30)) return; // Leerlauf: 30 Bilder pro Sekunde schonen Akku und Luefter
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    if (last && active) {
      slow.push(now - last);
      if (slow.length > 40) {
        const avg = slow.reduce((a, b) => a + b, 0) / slow.length;
        slow.length = 0;
        if (avg > 27 && quality > 0.5) quality = Math.max(0.5, quality * 0.8);
        else if (avg > 45) glow = false;
      }
    }
    last = now;
    born ||= now;
    clock += dt;
    dirty = false;
    resize();

    if (flight) {
      const t = clamp((now - flight.t0) / flight.ms, 0, 1);
      const k = ease(t);
      for (const key of ['x', 'y', 'pitch', 'azimuth']) cam[key] = flight.from[key] + (flight.to[key] - flight.from[key]) * k;
      // unterwegs etwas hoeher steigen – fuehlt sich wie ein Flug an
      const hop = Math.sin(Math.PI * t) * Math.min(500, Math.hypot(flight.to.x - flight.from.x, flight.to.y - flight.from.y) * 0.35);
      cam.dist = Math.exp(Math.log(flight.from.dist) + (Math.log(flight.to.dist) - Math.log(flight.from.dist)) * k) + hop;
      goal = { ...cam };
      if (t >= 1) {
        const { done } = flight;
        flight = null;
        done(true);
      }
    } else {
      if (!still && now - lastTouch > 2500) {
        swing += dt * 0.09;
        goal.azimuth += dt * (options.fit ? 0.09 * SWING * Math.cos(swing) : 0.022);
      }
      const k = 1 - Math.exp(-dt * 7);
      for (const key of ['x', 'y', 'dist', 'pitch', 'azimuth']) cam[key] += (goal[key] - cam[key]) * k;
    }

    const seen = view(cam);
    const { eye } = seen;
    vp = seen.vp;
    const grow = options.intro === false || still ? 1 : clamp((now - born) / 2600, 0, 1);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.ms);
    gl.viewport(0, 0, targets.w, targets.h);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const sky = use(P.sky, eye);
    gl.uniformMatrix4fv(sky.uInv, false, invert(vp));
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    use(P.ground, eye);
    draw(M.ground);
    use(P.green, eye);
    draw(M.green);
    use(P.water, eye);
    draw(M.water);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    use(P.road, eye);
    draw(M.road, gl.TRIANGLES, true);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.uniform1f(use(P.wall, eye).uGrow, grow);
    draw(M.wall, gl.TRIANGLES, true);
    gl.uniform1f(use(P.roof, eye).uGrow, grow);
    draw(M.roof);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.uniform1f(use(P.edge, eye).uGrow, grow);
    draw(M.edge, gl.LINES);
    if (beam.count) {
      const u = use(P.beam, eye);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform2f(u.uRight, Math.sin(cam.azimuth), -Math.cos(cam.azimuth));
      gl.bindVertexArray(beam.a);
      gl.disable(gl.DEPTH_TEST); // Ringe und Lichtsaeulen scheinen durch Haeuser durch, damit kein Betrieb verschwindet
      gl.uniform1f(u.uRing, 1);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, beam.count);
      gl.uniform1f(u.uRing, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, beam.count);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    // Kantenglaettung aufloesen, Leuchten berechnen, zusammensetzen
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.ms);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.scene.f);
    gl.blitFramebuffer(0, 0, targets.w, targets.h, 0, 0, targets.w, targets.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    const { scene, g1, g2 } = targets;
    if (glow) {
      pass(P.bright, g1, scene, (u) => gl.uniform2f(u.uStep, 1 / targets.w, 1 / targets.h));
      for (const s of [1, 2.2]) {
        pass(P.blur, g2, g1, (u) => gl.uniform2f(u.uStep, s / g1.w, 0));
        pass(P.blur, g1, g2, (u) => gl.uniform2f(u.uStep, 0, s / g1.h));
      }
    }
    pass(P.final, null, scene, (u) => {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, g1.t);
      gl.uniform1i(u.uGlow, 1);
      gl.uniform1f(u.uAmount, glow ? 1.25 : 0);
      gl.uniform1f(u.uFade, still ? 1 : clamp((now - born) / 900, 0, 1));
    });

    // Marken ueber den Lichtsaeulen
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (route.length) {
      const d = route.map(([x, y, z]) => project(x, y, z));
      line.setAttribute('d', d.every(Boolean) ? d.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') : '');
    }
    for (const f of floats) {
      const p = project(f.at[0], f.at[1], f.z);
      f.el.style.display = p ? '' : 'none';
      if (!p) continue;
      f.el.style.left = `${clamp(p[0], 70, w - 70)}px`;
      f.el.style.top = `${Math.max(64, p[1])}px`;
    }
    for (const s of shops) {
      const p = project(s.at[0], s.at[1], s.top);
      s.seen = p && p[0] > -60 && p[0] < w + 60 && p[1] > -10 && p[1] < h + 40 ? p : null;
      s.el.style.display = s.seen ? '' : 'none';
      if (!s.seen) continue;
      const size = clamp(1100 / p[2], 0.72, 1.05);
      const half = (s.wide || 20) * size + 6;
      const x = p[0] > 0 && p[0] < w ? clamp(p[0], half, Math.max(half, w - half)) : p[0];
      s.el.style.transform = `translate3d(${x.toFixed(1)}px,${p[1].toFixed(1)}px,0) translate(-50%,-100%) scale(${size.toFixed(3)})`;
      s.el.style.zIndex = String(10000 - Math.round(p[2]));
    }
    // Bei Gedraenge behalten die vorderen ihren Namen, dahinter bleibt nur das Zeichen
    if (now - tidied > 260) {
      tidied = now;
      const kept = [];
      for (const s of shops.filter((x) => x.seen).sort((a, b) => Boolean(b.big) - Boolean(a.big) || a.seen[2] - b.seen[2])) {
        const half = 26 + (s.label || '').length * 3.9;
        const tight = kept.some((k) => Math.abs(k[1] - s.seen[1]) < 32 && Math.abs(k[0] - s.seen[0]) < k[2] + half);
        s.el.classList.toggle('eng', tight);
        s.wide = s.el.offsetWidth / 2;
        kept.push([s.seen[0], s.seen[1], tight ? 18 : half]);
      }
    }
  }

  const watch = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  watch.observe(canvas);
  const size = new ResizeObserver(() => { dirty = true; });
  size.observe(canvas);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    dead = true;
    options.onLost?.();
  });
  setShops(options.shops || []);
  const first = options.fit ? fitted() : null;
  if (first) {
    Object.assign(cam, first);
    goal = { ...first };
  }
  requestAnimationFrame(frame);

  return {
    head,
    setShops,
    setPoints,
    setRoute,
    pulse,
    flyTo,
    home(ms = 2600) {
      const to = (options.fit && fitted()) || start;
      swing = 0;
      return flyTo({ lat: head.lat + to.y / metresLat, lon: head.lon + to.x / metresLon, dist: to.dist, pitch: to.pitch, azimuth: to.azimuth, ms });
    },
    get camera() {
      return { ...cam };
    },
    get shops() {
      return shops;
    },
    stats: () => ({ quality, glow, buildings: city.haus.length, streets: city.weg.length }),
    destroy() {
      dead = true;
      watch.disconnect();
      size.disconnect();
      marks.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
