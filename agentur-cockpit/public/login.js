// Anmeldung: Hinter dem Formular zieht die eigene Stadt bei Nacht vorbei – sobald sie einmal geladen wurde.
import { mountCity } from '/assets/city.js';

const canvas = document.getElementById('stadt');
if (canvas) {
  mountCity(canvas, { url: '/api/heute/stadt', interactive: false, start: { dist: 1050, pitch: 0.46 } })
    .then((city) => { if (city) document.body.classList.add('mit-stadt'); })
    .catch(() => { /* ohne Stadt bleibt der ruhige Hintergrund */ });
}
