// Besuchstour auf der Karte: Halte mit Nummern, der Weg als Lichtbogen, Start am eigenen Standort.
import { mountCity } from '/assets/city.js';
import { t } from '/assets/worte.js';

const data = JSON.parse(document.getElementById('tour-daten')?.textContent || 'null');
const canvas = document.getElementById('stadt');
if (data && canvas) {
  const stops = data.stops.map((s) => ({ id: s.id, lat: s.lat, lon: s.lon, color: '#ff4fa3', icon: String(s.n), label: s.name, height: 70, dim: document.getElementById(`halt-${s.id}`)?.classList.contains('fertig') }));
  const narrow = innerWidth < 900;
  mountCity(canvas, {
    url: '/api/heute/stadt',
    shops: data.from ? [{ id: 'start', ...data.from, color: '#3fe0a5', icon: '⌂', label: t('Start'), height: 60 }, ...stops] : stops,
    start: { dist: 900, pitch: 0.75 },
    fit: { left: 0.1, right: 0.9, top: 0.14, bottom: 0.9 },
    wheel: !narrow,
    onPick: (s) => {
      const row = s && document.getElementById(`halt-${s.id}`);
      if (!row) return;
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      row.classList.add('an');
      setTimeout(() => row.classList.remove('an'), 2200);
    },
    onLost: () => canvas.parentElement.classList.add('ohne'),
  }).then((city) => {
    if (!city) return canvas.parentElement.classList.add('ohne');
    city.setRoute([...(data.from ? [data.from] : []), ...data.stops]);
    document.querySelectorAll('.tour-liste li').forEach((row, i) => row.addEventListener('pointerenter', () => { const s = data.stops[i]; if (!narrow && s) city.pulse({ id: s.id, kind: 'anfrage', power: 0.7 }); }));
  }).catch(() => canvas.parentElement.classList.add('ohne'));
}

const here = document.getElementById('tour-ort');
const form = document.getElementById('tour-plan');
here?.addEventListener('click', () => {
  if (form.lat.value) { // wieder ohne festen Start
    form.lat.value = form.lon.value = '';
    return form.submit();
  }
  if (!navigator.geolocation) return void (here.textContent = t('Kein Standort verfügbar'));
  here.textContent = t('Standort wird gesucht …');
  navigator.geolocation.getCurrentPosition((p) => {
    form.lat.value = p.coords.latitude.toFixed(5);
    form.lon.value = p.coords.longitude.toFixed(5);
    form.submit();
  }, () => { here.textContent = t('Standort nicht freigegeben'); }, { enableHighAccuracy: true, timeout: 12_000 });
});
