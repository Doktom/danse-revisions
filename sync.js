// Alignement de deux vidéos par le son : quand plusieurs téléphones filment la même démo, la musique est la même.
// On compare les enveloppes d'attaque (tempo.js) pour tous les décalages possibles et on garde le plus ressemblant.

import { decodeMono, onsetEnvelope, HOP, RATE } from "./tempo.js";

const DT = HOP / RATE;     // ~11,6 ms par pas
const COARSE = 4;          // première recherche par pas de ~46 ms, puis affinage au pas fin
const MIN_OVERLAP = 10;    // s : partie commune minimale pour conclure…
const MIN_SHARE = 0.4;     // … et au moins 40 % de la vidéo la plus courte : deux cours sur la même musique
                           // se ressemblent sur quelques secondes, deux angles d'une même démo sur presque toute leur durée.
// Seuils réglés le 2026-12-15 sur 22 vraies vidéos de cours (231 paires, aucune filmée en même temps : ressemblance ≤ 0,25,
// netteté ≤ 7,5) et sur des seconds angles fabriqués (son filtré, écho, bruit) : décalage retrouvé à 10 ms près.
export const MATCH = { z: 9.5, corr: 0.2, strongCorr: 0.45, strongZ: 4 };

// Enveloppes gardées en mémoire le temps de la visite (le décodage du son prend une à quelques secondes).
const cache = new Map();
export async function envelopeOf(id, blob) {
  if (!cache.has(id)) cache.set(id, decodeMono(blob).then(onsetEnvelope));
  try { return await cache.get(id); } catch (err) { cache.delete(id); throw err; }
}

function downsample(x, f) {
  const out = new Float32Array(Math.floor(x.length / f));
  for (let i = 0; i < out.length; i++) { let s = 0; for (let k = 0; k < f; k++) s += x[i * f + k]; out[i] = s; }
  return out;
}

function prefixes(x) {
  const s = new Float64Array(x.length + 1), s2 = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) { s[i + 1] = s[i] + x[i]; s2[i + 1] = s2[i] + x[i] * x[i]; }
  return { x, s, s2 };
}

// Corrélation (Pearson) entre a[j + k] et b[j] sur leur partie commune.
function corrAt(a, b, k) {
  const j0 = Math.max(0, -k), j1 = Math.min(b.x.length, a.x.length - k), n = j1 - j0;
  if (n < 2) return 0;
  let sab = 0;
  for (let j = j0; j < j1; j++) sab += a.x[j + k] * b.x[j];
  const sa = a.s[j1 + k] - a.s[j0 + k], sa2 = a.s2[j1 + k] - a.s2[j0 + k];
  const sb = b.s[j1] - b.s[j0], sb2 = b.s2[j1] - b.s2[j0];
  const cov = sab - (sa * sb) / n, va = sa2 - (sa * sa) / n, vb = sb2 - (sb * sb) / n;
  return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : 0;
}

// Renvoie le décalage de b par rapport à a (en secondes : le début de b tombe à `offset` dans le temps de a),
// la ressemblance à ce décalage (corr, -1 à 1), la netteté du pic (z) et la durée de la partie commune.
export function align(envA, envB) {
  const A = prefixes(downsample(envA, COARSE)), B = prefixes(downsample(envB, COARSE)), dt = DT * COARSE;
  const shorter = Math.min(A.x.length, B.x.length);
  const minN = Math.max(8, Math.round(Math.max(Math.min(MIN_OVERLAP / dt, shorter * 0.8), shorter * MIN_SHARE)));
  let best = { r: -2, k: 0 }, sum = 0, sum2 = 0, count = 0;
  for (let k = -(B.x.length - minN); k <= A.x.length - minN; k++) {
    const r = corrAt(A, B, k);
    sum += r; sum2 += r * r; count++;
    if (r > best.r) best = { r, k };
  }
  if (!count) return { offset: 0, corr: 0, z: 0, overlap: 0 };
  const mean = sum / count, sd = Math.sqrt(Math.max(1e-9, sum2 / count - mean * mean));

  // Affinage au pas fin autour du meilleur décalage, puis interpolation parabolique.
  const FA = prefixes(envA), FB = prefixes(envB);
  const center = best.k * COARSE, scores = new Map();
  let fine = { r: -2, k: center };
  for (let k = center - 2 * COARSE; k <= center + 2 * COARSE; k++) {
    const r = corrAt(FA, FB, k);
    scores.set(k, r);
    if (r > fine.r) fine = { r, k };
  }
  let k = fine.k;
  const a = scores.get(k - 1), c = scores.get(k + 1);
  if (a != null && c != null) { const d = a - 2 * fine.r + c; if (d < 0) k += (0.5 * (a - c)) / d; }
  const j0 = Math.max(0, -fine.k), j1 = Math.min(envB.length, envA.length - fine.k);
  return { offset: k * DT, corr: fine.r, z: (best.r - mean) / sd, overlap: Math.max(0, j1 - j0) * DT, shorter: shorter * dt };
}

// Même démo filmée en même temps ? Pic net et ressemblance correcte, ou ressemblance forte (vidéos courtes : peu de décalages à comparer).
export const isMatch = (r) =>
  r.overlap >= Math.max(Math.min(MIN_OVERLAP, 0.8 * r.shorter), MIN_SHARE * r.shorter) - 0.5 &&
  ((r.z >= MATCH.z && r.corr >= MATCH.corr) || (r.corr >= MATCH.strongCorr && r.z >= MATCH.strongZ));
