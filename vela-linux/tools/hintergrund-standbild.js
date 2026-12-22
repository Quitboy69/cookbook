#!/usr/bin/env node
// Rendert ein Standbild eines Live-Hintergrunds (gleicher Shader wie die GNOME-Erweiterung vela-hintergrund).
// Aufruf ohne Argumente: schreibt rootfs/usr/share/backgrounds/vela/nordwind.jpg (2560×1440, Zeitpunkt 12,3 s).
// Alle Hintergründe samt Varianten erzeugt tools/marke.py.
// Eigene Werte: node tools/hintergrund-standbild.js <glsl> <ausgabe.jpg|.png> <breite> <hoehe> <zeit...>
// Braucht Node.js mit Playwright und Chromium.
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const path = require('path');
  const basis = path.join(__dirname, '..', 'rootfs');
  const arg = process.argv.slice(2);
  const [glsl, out, w, h, ...zeiten] = arg.length ? arg : [
    path.join(basis, 'usr/share/gnome-shell/extensions/vela-hintergrund@vela-linux/nordwind.glsl'),
    path.join(basis, 'usr/share/backgrounds/vela/nordwind.jpg'), '2560', '1440', '12.3'];
  const src = fs.readFileSync(glsl, 'utf8');
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h } });
  await p.setContent(`<body style="margin:0"><canvas id=c width=${w} height=${h}></canvas></body>`);
  const fehler = await p.evaluate(src => {
    const gl = document.getElementById('c').getContext('webgl', { preserveDrawingBuffer: true });
    if (!gl) return 'kein WebGL';
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    try {
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){gl_Position=vec4(a,0.,1.);}'));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision highp float; uniform float zeit; uniform vec2 aufl;\n' + src +
        '\nvoid main(){ vec2 p = vec2(gl_FragCoord.x/aufl.x, 1.0-gl_FragCoord.y/aufl.y); gl_FragColor = vec4(vela_szene(p, zeit, aufl.x/aufl.y, 1.0/aufl.y), 1.0); }'));
      gl.linkProgram(pr); gl.useProgram(pr);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      window.zeichne = t => { gl.uniform1f(gl.getUniformLocation(pr, 'zeit'), t); gl.uniform2f(gl.getUniformLocation(pr, 'aufl'), gl.canvas.width, gl.canvas.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.finish(); };
      return null;
    } catch (e) { return String(e); }
  }, src);
  if (fehler) { console.error(fehler); process.exit(1); }
  for (const t of zeiten) {
    await p.evaluate(t => window.zeichne(t), +t);
    const typ = out.endsWith('.jpg') ? 'jpeg' : 'png';
    const datei = zeiten.length > 1 ? out.replace(/(\.\w+)$/, `-${t}$1`) : out;
    await p.screenshot({ path: datei, type: typ, ...(typ === 'jpeg' ? { quality: 92 } : {}) });
    console.log(datei);
  }
  await b.close();
})();
