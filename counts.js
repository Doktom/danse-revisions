// Comptes de 8.
// Une « section » commence à un « 1 » posé par l'utilisateur, avec son tempo ; elle dure jusqu'à la section suivante.

import { video, ps, loop, running, save } from "./pstate.js";
import { shareCountsFrom } from "./model.js";
import { setLoop, renderTicks, renderLoopBand } from "./player.js";
import { $, $$, fmtTime } from "./util.js";

const LATENCY = 0.12; // temps de réaction moyen quand on appuie en rythme (en secondes réelles)
const beatLen = (a) => 60 / a.bpm;
// La grille est commune aux angles d'une même démo : chaque modification est recopiée sur les autres angles.
const saveGrid = async () => { await save(); await shareCountsFrom(ps.current); };
const anchors = () => (ps.current?.counts?.anchors || []).slice().sort((x, y) => x.t - y.t);

export function blocks() {
  const list = anchors(), out = [];
  // Durée encore inconnue (certains .webm l'annoncent infinie au début) : pas de blocs jusqu'à la fin.
  const dur = isFinite(video.duration) ? video.duration : 0;
  list.forEach((a, i) => {
    const end = i + 1 < list.length ? list[i + 1].t : dur || a.t;
    const len = 8 * beatLen(a);
    for (let s = a.t; s < end - beatLen(a) / 2; s += len) out.push({ start: s, end: Math.min(s + len, end), n: out.length + 1, anchor: a });
  });
  return out;
}
const blockAt = (t) => { const b = blocks(); for (let i = b.length - 1; i >= 0; i--) if (t >= b[i].start - 0.02) return b[i]; return null; };
export function countAt(t) {
  const b = blockAt(t);
  if (!b || t > b.end + 0.02) return null;
  return { count: Math.min(8, Math.floor((t - b.start) / beatLen(b.anchor) + 0.02) + 1), block: b };
}
export function anchorAt(t) { const list = anchors(); for (let i = list.length - 1; i >= 0; i--) if (t >= list[i].t - 0.3) return list[i]; return list[0]; }

// Pose (ou recale) un « 1 ». Un « 1 » posé à moins de 4 temps d'une section existante la recale au lieu d'en créer une.
async function placeOne(t, bpm) {
  const c = ps.current.counts;
  bpm ||= anchorAt(t)?.bpm || c.bpm || 120;
  if (c.bpm && Math.abs(bpm - c.bpm) < 0.5) { // aligner sur la grille détectée
    const p = 60 / c.bpm, g = c.offset + Math.round((t - c.offset) / p) * p;
    if (Math.abs(g - t) < p / 3) t = g;
  }
  t = Math.max(0, Math.round(t * 1000) / 1000);
  const near = c.anchors.find((a) => Math.abs(a.t - t) < 4 * beatLen(a));
  if (near) Object.assign(near, { t, bpm }); else c.anchors.push({ t, bpm });
  await saveGrid();
  renderCounts();
}

$("#btn-one").addEventListener("click", () => {
  const t = video.currentTime - (video.paused ? 0 : LATENCY * video.playbackRate);
  placeOne(t);
});

// Taper les temps : chaque appui = un temps, en commençant par « un ». Au bout d'1,5 s sans appui, on calcule.
let taps = [], tapTimer;
$("#btn-tap").addEventListener("click", () => {
  if (video.paused) video.play();
  taps.push(video.currentTime - LATENCY * video.playbackRate);
  $("#btn-tap").textContent = `Temps ${((taps.length - 1) % 8) + 1}…`;
  clearTimeout(tapTimer);
  tapTimer = setTimeout(async () => {
    const list = taps; taps = [];
    $("#btn-tap").textContent = "Taper les temps";
    if (list.length < 4) { $("#counts-help").textContent = "Tapez au moins 4 temps à la suite, en commençant sur « un »."; return; }
    const gaps = list.slice(1).map((t, i) => t - list[i]).sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)];
    // Régression linéaire sur les appuis : tempo et position du « un » plus précis qu'avec le premier appui seul.
    const n = list.length, idx = list.map((t) => Math.round((t - list[0]) / median));
    const mx = idx.reduce((s, v) => s + v, 0) / n, my = list.reduce((s, v) => s + v, 0) / n;
    const slope = idx.reduce((s, v, i) => s + (v - mx) * (list[i] - my), 0) / idx.reduce((s, v) => s + (v - mx) ** 2, 0) || median;
    await placeOne(my - slope * mx, Math.round((60 / slope) * 10) / 10);
  }, 1500);
});

$$("[data-bpm]").forEach((b) => b.addEventListener("click", async () => {
  const a = anchorAt(video.currentTime);
  if (!a) return;
  a.bpm = Math.round((a.bpm + +b.dataset.bpm) * 10) / 10;
  await saveGrid(); renderCounts();
}));
$$("[data-nudge]").forEach((b) => b.addEventListener("click", async () => {
  const a = anchorAt(video.currentTime);
  if (!a) return;
  a.t = Math.max(0, Math.round((a.t + +b.dataset.nudge) * 1000) / 1000);
  await saveGrid(); renderCounts();
}));

export function jumpBlock(dir) {
  const list = blocks(), cur = blockAt(video.currentTime);
  if (!list.length) return;
  let i = cur ? cur.n - 1 : -1;
  if (dir < 0 && cur && video.currentTime - cur.start > 0.6) i += 1; // d'abord revenir au début du bloc en cours
  const target = list[Math.min(list.length - 1, Math.max(0, i + dir))];
  if (loop.by8) setLoop(target.start, target.end, { by8: true });
  else video.currentTime = target.start;
}
$("#btn-prev8").addEventListener("click", () => jumpBlock(-1));
$("#btn-next8").addEventListener("click", () => jumpBlock(1));
$("#btn-loop8").addEventListener("click", () => {
  if (loop.by8 && loop.on) { setLoop(null, null); return; }
  const b = blockAt(video.currentTime) || blocks()[0];
  if (b) { setLoop(b.start, b.end, { by8: true }); video.play(); }
});
$("#blocks").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-block]");
  if (!chip) return;
  const b = blocks()[+chip.dataset.block];
  if (loop.by8 && loop.on) setLoop(b.start, b.end, { by8: true }); else video.currentTime = b.start;
});
$("#sections").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const list = anchors(), a = list[+(b.dataset.go ?? b.dataset.del)];
  if (b.dataset.go) video.currentTime = a.t;
  if (b.dataset.del) { ps.current.counts.anchors.splice(ps.current.counts.anchors.indexOf(a), 1); await saveGrid(); renderCounts(); }
});

export function renderCounts() {
  const v = ps.current;
  if (!v) return;
  const c = v.counts, list = anchors(), bl = blocks();
  $("#bpm-info").textContent = c.bpm ? `· musique à ${Math.round(c.bpm)} BPM` : "";
  $("#counts-tools").hidden = list.length === 0;
  $("#count-overlay").hidden = list.length === 0;
  $("#counts-help").textContent = running.tempo.has(v.id) ? "Analyse du rythme…" : list.length
    ? "Le compte s'affiche sur la vidéo. Si les temps ne tombent pas juste, ouvrez « Ajuster la grille »."
    : "Lancez la vidéo et appuyez sur « Le 1 est ici » quand le prof dit « un » (ou tapez chaque temps). La vidéo est alors découpée en blocs de 8 temps.";
  const a = anchorAt(video.currentTime);
  $("#bpm-val").textContent = a ? `${Math.round(a.bpm)} BPM` : "";
  $("#blocks").innerHTML = bl.map((b, i) => `<button class="chip" data-block="${i}">${b.n}</button>`).join("");
  $("#sections").innerHTML = list.length > 1 || (list[0] && list[0].t > 1) ? list.map((s, i) => `
    <li><button class="time" data-go="${i}">${fmtTime(s.t)}</button><span>« 1 » à ${Math.round(s.bpm)} BPM</span>
    <button class="icon small" data-del="${i}" title="Supprimer ce « 1 »">×</button></li>`).join("") : "";
  $("#count-dots").innerHTML = "<i></i>".repeat(8);
  ps.lastShown = {};
  renderTicks(); renderLoopBand();
}
