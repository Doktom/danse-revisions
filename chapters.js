// Chapitres automatiques : coupures de montage (image) et reprises de la musique après une pause (son).
// Les vidéos de cours enchaînent souvent deux démos, ou plusieurs prises collées : chaque morceau devient un chapitre.

const MIN_PART = 6;     // s : durée minimale d'un chapitre
const STEP = 0.5;       // s : une image analysée toutes les demi-secondes
const CUT_SIM = 0.5;    // ressemblance (0-1) en dessous de laquelle deux images consécutives forment une coupure

export async function detectChapters(blob, duration, level, onProgress) {
  const cuts = await findCuts(blob, duration, onProgress).catch((err) => { console.warn("Coupures non analysées", err); return []; });
  const pauses = findPauses(level);
  const limits = [];
  for (const t of [...cuts, ...pauses].sort((a, b) => a - b)) {
    if (t < MIN_PART || t > duration - MIN_PART) continue;
    if (limits.length && t - limits[limits.length - 1] < MIN_PART) continue;
    limits.push(Math.round(t * 10) / 10);
  }
  return { limits, cuts, pauses };
}

// Fin de chaque passage calme d'au moins 1,5 s : la musique (ou la démo) reprend.
export function findPauses(level) {
  if (!level || level.values.length < 8) return [];
  const v = level.values, step = level.step;
  const smooth = v.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(v.length - 1, i + 2); k++) { s += v[k]; n++; } return s / n; });
  const sorted = [...smooth].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const quiet = 0.3 * median, out = [];
  let start = -1;
  smooth.forEach((x, i) => {
    if (x < quiet && start < 0) start = i;
    if ((x >= quiet || i === smooth.length - 1) && start >= 0) {
      if ((i - start) * step >= 1.5 && start > 0) out.push(i * step);
      start = -1;
    }
  });
  return out;
}

// Compare chaque image à la précédente (histogramme des couleurs) : une chute brutale = coupure de montage.
async function findCuts(blob, duration, onProgress) {
  const v = document.createElement("video");
  const url = URL.createObjectURL(blob);
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  try {
    await new Promise((ok, ko) => { v.onloadeddata = ok; v.onerror = () => ko(v.error); });
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d", { willReadFrequently: true });
    // Une image qui ne vient pas (vidéo illisible par ce navigateur) : on abandonne vite plutôt que de bloquer.
    let misses = 0;
    const started = performance.now();
    const seekTo = (t) => new Promise((ok, ko) => {
      const done = (hit) => { clearTimeout(timer); v.removeEventListener("seeked", onSeeked); misses = hit ? 0 : misses + 1; ok(); };
      const onSeeked = () => done(true);
      const timer = setTimeout(() => done(false), 1500);
      v.addEventListener("seeked", onSeeked);
      if (v.error) return ko(v.error);
      v.currentTime = t;
    }).then(() => {
      if (v.error || misses >= 3) throw new Error("Vidéo illisible pour l'analyse d'image");
      if (performance.now() - started > 120000) throw new Error("Analyse d'image trop longue");
    });
    const hist = () => {
      g.drawImage(v, 0, 0, 32, 32);
      const d = g.getImageData(0, 0, 32, 32).data, h = new Float32Array(48);
      for (let i = 0; i < d.length; i += 4) { h[d[i] >> 4]++; h[16 + (d[i + 1] >> 4)]++; h[32 + (d[i + 2] >> 4)]++; }
      return h;
    };
    const cuts = [];
    let prev = null;
    for (let t = 0.1; t < duration - 0.1; t += STEP) {
      await seekTo(t);
      const h = hist();
      if (prev && similarity(prev, h) < CUT_SIM) cuts.push(t - STEP / 2);
      prev = h;
      onProgress?.(t / duration);
    }
    return cuts;
  } finally {
    v.removeAttribute("src"); v.load();
    URL.revokeObjectURL(url);
  }
}

// Corrélation de deux histogrammes (1 = identiques).
function similarity(a, b) {
  const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : 1;
}
