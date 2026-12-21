// Kurze Klaenge, im Browser erzeugt (keine Dateien).
let audio = null;
const TONES = { buchung: [0, 7], gerettet: [0, 4, 7, 12], zahlung: [0, 5, 9, 12], blitz: [7, 12], luecke: [3, 0], storno: [3, -2], anfrage: [5, 9], interessent: [0, 4, 9, 14], warteliste: [2, 7], neukunde: [0, 4, 7, 12, 16], tick: [12] };

/** Bondrucker: der Motor surrt, der Druckkopf rattert */
function print() {
  const t = audio.currentTime + 0.01;
  const noise = audio.createBuffer(1, audio.sampleRate * 0.09, audio.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (0.35 + 0.65 * (Math.sin((i / audio.sampleRate) * 2 * Math.PI * 58) > 0 ? 1 : 0)) * Math.min(1, (data.length - i) / 900);
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = noise;
  filter.type = 'bandpass';
  filter.frequency.value = 2600;
  filter.Q.value = 0.9;
  gain.gain.value = 0.07;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(t);
}

export function klang(kind) {
  audio ||= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume?.();
  if (kind === 'druck') return print();
  (TONES[kind] || TONES.buchung).forEach((step, i) => {
    const t = audio.currentTime + 0.02 + i * 0.11;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(kind === 'tick' ? 0.05 : 0.16, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + (kind === 'tick' ? 0.18 : 0.95));
    gain.connect(audio.destination);
    // Zwei leicht verstimmte Schwingungen klingen waermer als eine
    for (const [type, detune, level] of [['sine', 0, 1], ['triangle', 6, 0.35]]) {
      const osc = audio.createOscillator();
      const part = audio.createGain();
      part.gain.value = level;
      osc.type = type;
      osc.detune.value = detune;
      osc.frequency.value = 523.25 * 2 ** (step / 12);
      osc.connect(part).connect(gain);
      osc.start(t);
      osc.stop(t + 1);
    }
  });
}
