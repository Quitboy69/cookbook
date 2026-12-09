#!/usr/bin/env node
/* Erzeugt die Vela-Grafiken (Hintergründe, Logo) als SVG – gleiche Motive wie im Web-Desktop. */
const fs = require('fs'), path = require('path');
const out = process.argv[2] || path.join(__dirname, '..', 'rootfs');
const WALLS = {
  daemmerung: { name: 'Dämmerung', sky: ['#120d33', '#3b1d6e', '#a33f7a', '#f5935c'], ridge: ['#7c3d7c', '#5a2b6b', '#3d1d55', '#26133e', '#150a26'], stars: 140, glow: '#ffd29a' },
  nordlicht: { name: 'Nordlicht', sky: ['#020814', '#05203a', '#0a4152', '#155f60'], ridge: ['#16424f', '#0f3341', '#0a2533', '#061925', '#030e17'], stars: 180, glow: '#9dffd8', aurora: true },
  ozean: { name: 'Ozean', sky: ['#0a2a5e', '#1b5da6', '#5fa8e0', '#cfe8f7'], ridge: ['#4f86b8', '#346a9f', '#245385', '#163d69', '#0c2a4f'], stars: 0, glow: '#fff6dc' },
  graphit: { name: 'Graphit', sky: ['#121317', '#1a1c22', '#23252d', '#2c2f38'], ridge: ['#3a3d47', '#30333c', '#262830', '#1d1f26', '#15161b'], stars: 30, glow: '#9aa3b8' }
};
function wall(k) {
  const w = WALLS[k]; let s = 11 + k.length * 7;
  const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const W = 1600, H = 1000; let stars = '', ridges = '', aur = '';
  for (let i = 0; i < w.stars; i++) stars += `<circle cx="${(rnd() * W) | 0}" cy="${(rnd() * H * 0.55) | 0}" r="${(rnd() * 1.3 + 0.35).toFixed(2)}" fill="#fff" opacity="${(rnd() * 0.7 + 0.2).toFixed(2)}"/>`;
  if (w.aurora) for (let a = 0; a < 3; a++) { let d = `M0 ${300 + a * 50}`; for (let x = 0; x <= W; x += 100) d += ` Q${x + 50} ${200 + a * 60 + rnd() * 140} ${x + 100} ${260 + a * 50 + rnd() * 80}`; aur += `<path d="${d}" stroke="url(#au)" stroke-width="${70 - a * 15}" fill="none" opacity="${0.35 - a * 0.08}" filter="url(#bl)"/>`; }
  w.ridge.forEach((c, i) => {
    const base = H * (0.52 + i * 0.085), amp = 120 - i * 18, step = 70 + i * 25; let d = `M0 ${H}L0 ${base}`;
    for (let x = 0; x <= W + step; x += step) { const y = base - Math.abs(Math.sin(x / (210 + i * 90) + i * 1.7)) * amp - rnd() * amp * 0.35; d += ` L${x} ${y.toFixed(1)}`; }
    ridges += `<path d="${d} L${W} ${H}Z" fill="${c}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="3840" height="2400" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1">${w.sky.map((c, i) => `<stop offset="${(i / (w.sky.length - 1) * 0.62).toFixed(2)}" stop-color="${c}"/>`).join('')}</linearGradient><radialGradient id="gl"><stop offset="0" stop-color="${w.glow}" stop-opacity=".95"/><stop offset=".25" stop-color="${w.glow}" stop-opacity=".35"/><stop offset="1" stop-color="${w.glow}" stop-opacity="0"/></radialGradient><linearGradient id="au" x1="0" x2="1"><stop offset="0" stop-color="#4dffb5"/><stop offset=".5" stop-color="#7ae8ff"/><stop offset="1" stop-color="#b98cff"/></linearGradient><filter id="bl" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation="22"/></filter></defs><rect width="${W}" height="${H}" fill="url(#sk)"/>${stars}${aur}<circle cx="${W * 0.68}" cy="${H * 0.47}" r="300" fill="url(#gl)"/><circle cx="${W * 0.68}" cy="${H * 0.47}" r="38" fill="${w.glow}" opacity=".9"/>${ridges}</svg>\n`;
}
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 48 48"><defs><linearGradient id="vsl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffc06b"/><stop offset="1" stop-color="#ff5b6e"/></linearGradient><linearGradient id="vsj" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cc4ff"/><stop offset="1" stop-color="#3f6dff"/></linearGradient></defs><path d="M25.5 4v30H41z" fill="url(#vsl)"/><path d="M22.5 9v25H8z" fill="url(#vsj)"/><path d="M5 37h38l-4.5 6.5h-29z" fill="#eef2f8"/></svg>\n';
const w = (p, d) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); console.log('  ' + path.relative(out, p)); };
for (const k of Object.keys(WALLS)) w(path.join(out, 'usr/share/backgrounds/vela', k + '.svg'), wall(k));
w(path.join(out, 'usr/share/gnome-background-properties/vela.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE wallpapers SYSTEM "gnome-wp-list.dtd">\n<wallpapers>\n  <wallpaper deleted="false">\n    <name>Vela Neon-Stadt (animiert)</name>\n    <filename>/usr/share/backgrounds/vela/neon-stadt.jpg</filename>\n    <filename-dark>/usr/share/backgrounds/vela/neon-stadt.jpg</filename-dark>\n    <options>zoom</options>\n    <shade_type>solid</shade_type>\n    <pcolor>#07061a</pcolor>\n    <scolor>#3a0d4a</scolor>\n  </wallpaper>\n${Object.entries(WALLS).map(([k, v]) => `  <wallpaper deleted="false">\n    <name>Vela ${v.name}</name>\n    <filename>/usr/share/backgrounds/vela/${k}.svg</filename>\n    <filename-dark>/usr/share/backgrounds/vela/${k}.svg</filename-dark>\n    <options>zoom</options>\n    <shade_type>solid</shade_type>\n    <pcolor>${v.sky[0]}</pcolor>\n    <scolor>${v.sky[1]}</scolor>\n  </wallpaper>`).join('\n')}\n</wallpapers>\n`);
w(path.join(out, 'usr/share/icons/hicolor/scalable/apps/vela-logo.svg'), LOGO);
w(path.join(out, 'usr/share/pixmaps/vela-logo.svg'), LOGO);
