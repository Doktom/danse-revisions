// Détection du tempo et de la grille des temps à partir du son de la vidéo.
// On mesure les attaques (musique, appuis, voix qui compte), puis on cherche la période qui se répète le mieux.
// Le « 1 » ne peut pas être deviné : c'est l'utilisateur qui le pose (« Le 1 est ici »).
// Renvoie aussi le volume sonore au fil de la vidéo (level), utilisé pour les chapitres.

export const RATE = 11025;   // échantillonnage réduit : suffisant pour le rythme, léger en mémoire
export const HOP = 128;      // ~11,6 ms par pas d'analyse
const MIN_BPM = 70, MAX_BPM = 170;

// Son de la vidéo en mono, rééchantillonné à RATE.
export async function decodeMono(blob) {
  const ctx = new OfflineAudioContext(1, RATE, RATE);
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  return audio.getChannelData(0);
}

// Enveloppe d'attaque : hausse de l'énergie (log) d'un pas à l'autre, moyenne locale (~0,5 s) retirée pour garder les pics.
export function onsetEnvelope(x) {
  const frames = Math.floor(x.length / HOP);
  const energy = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let s = 0;
    for (let i = f * HOP, end = i + HOP * 2; i < end && i < x.length; i++) s += x[i] * x[i];
    energy[f] = Math.log1p(1000 * s);
  }
  const onset = new Float32Array(frames);
  for (let f = 1; f < frames; f++) onset[f] = Math.max(0, energy[f] - energy[f - 1]);
  const w = 22, smooth = movingAverage(onset, w);
  for (let f = 0; f < frames; f++) onset[f] = Math.max(0, onset[f] - smooth[f]);
  return onset;
}

export async function detectTempo(blob) {
  const x = await decodeMono(blob);
  const onset = onsetEnvelope(x);
  const frames = onset.length;

  // Autocorrélation sur les périodes possibles, pondérée autour de 120 BPM (tempo courant en bachata).
  const dt = HOP / RATE;
  let best = { score: -1, lag: 0 };
  const scores = [];
  for (let lag = Math.floor(60 / MAX_BPM / dt); lag <= Math.ceil(60 / MIN_BPM / dt); lag++) {
    let s = 0;
    for (let f = 0; f + lag < frames; f++) s += onset[f] * onset[f + lag];
    s /= frames - lag;
    const bpm = 60 / (lag * dt);
    const weight = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.6) ** 2);
    scores.push({ lag, s: s * weight });
    if (s * weight > best.score) best = { score: s * weight, lag };
  }
  // Affiner la période par interpolation parabolique autour du maximum.
  const i = scores.findIndex((o) => o.lag === best.lag);
  let lag = best.lag;
  if (i > 0 && i < scores.length - 1) {
    const [a, b, c] = [scores[i - 1].s, scores[i].s, scores[i + 1].s];
    const d = a - 2 * b + c;
    if (d < 0) lag += (0.5 * (a - c)) / d;
  }
  const period = lag * dt;

  // Phase : décalage qui fait tomber le plus d'attaques sur la grille.
  const steps = Math.round(period / dt);
  let bestPhase = { s: -1, k: 0 };
  for (let k = 0; k < steps; k++) {
    let s = 0;
    for (let f = k; f < frames; f += period / dt) s += onset[Math.round(f)] || 0;
    if (s > bestPhase.s) bestPhase = { s, k };
  }

  // Confiance : contraste du pic d'autocorrélation par rapport à la moyenne.
  const mean = scores.reduce((t, o) => t + o.s, 0) / scores.length;
  const confidence = Math.min(1, Math.max(0, (best.score / mean - 1) / 3));

  // Volume sonore par quart de seconde, pour repérer les pauses de musique (chapitres).
  const win = RATE / 4, values = [];
  for (let s = 0; s < x.length; s += win) {
    let e = 0;
    const end = Math.min(x.length, s + win);
    for (let i = s; i < end; i++) e += x[i] * x[i];
    values.push(Math.sqrt(e / Math.max(1, end - s)));
  }

  return {
    bpm: Math.round((60 / period) * 10) / 10, offset: bestPhase.k * dt, confidence: Math.round(confidence * 100) / 100,
    level: { step: 0.25, values },
  };
}

function movingAverage(a, w) {
  const out = new Float32Array(a.length);
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i];
    if (i >= w) s -= a[i - w];
    out[i] = s / Math.min(i + 1, w);
  }
  return out;
}
