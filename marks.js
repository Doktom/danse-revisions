// Chapitres d'une vidéo et analyse automatique (tempo, chapitres, vignette).
// Un chapitre commence à son repère et dure jusqu'au suivant. Les chapitres trouvés automatiquement sont marqués « auto ».

import { getBlob, getMeta } from "./db.js";
import { detectTempo } from "./tempo.js";
import { detectChapters } from "./chapters.js";
import { snapshot } from "./importer.js";
import { video, ps, running, save } from "./pstate.js";
import { setLoop, renderTicks, renderSiblings } from "./player.js";
import { renderCounts } from "./counts.js";
import { $, esc, fmtTime } from "./util.js";

const sortedMarks = () => ps.current.marks.slice().sort((a, b) => a.t - b.t);

export function chapterAt(t) {
  const list = sortedMarks();
  if (!list.length) return null;
  let i = list.length - 1;
  while (i >= 0 && t < list[i].t - 0.3) i--;
  if (i < 0) return { start: 0, end: list[0].t, label: "Début" };
  return { start: list[i].t, end: list[i + 1]?.t ?? video.duration, label: list[i].label, i };
}

$("#btn-mark").addEventListener("click", async () => {
  const v = ps.current, t = Math.round(video.currentTime * 10) / 10;
  const label = prompt("Nom du chapitre (ex. « Démo lente », « Passe du dip »)", `Chapitre à ${fmtTime(t)}`);
  if (label == null) return;
  if (!v.marks.length && t > 1) v.marks.push({ t: 0, label: "Début" });
  v.marks.push({ t, label: label.trim() || `Chapitre à ${fmtTime(t)}` });
  v.marks.sort((a, b) => a.t - b.t);
  await save(v);
  renderMarks();
});

export function renderMarks() {
  const v = ps.current, list = sortedMarks();
  v.marks = list;
  $("#marks").innerHTML = list.map((k, i) => `
    <li>
      <button class="time" data-go="${i}">${fmtTime(k.t)}</button>
      <button class="label-btn ellipsis" data-rename="${i}" title="Renommer">${esc(k.label)}${k.auto ? ` <small class="muted">auto</small>` : ""}</button>
      <button class="icon small" data-loop="${i}" title="Boucler ce chapitre">↻</button>
      <button class="icon small" data-del="${i}" title="Supprimer">×</button>
    </li>`).join("");
  const c = v.chapters;
  $("#marks-info").textContent = running.chapters.has(v.id) ? "Recherche des chapitres… (quelques secondes)" :
    !list.length ? (c.done ? "Une seule partie trouvée. Ajoutez un chapitre au début de chaque passe pour y revenir d'un geste." :
      "Ajoutez un chapitre au début de chaque passe pour y revenir d'un geste.") :
    list.some((k) => k.auto) ? "Chapitres trouvés automatiquement : appuyez sur un nom pour le renommer." : "";
  $("#chapter-chip").hidden = !list.length;
  renderTicks();
  if (ps.view) renderSiblings();
}

$("#marks").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const v = ps.current, list = v.marks;
  if (b.dataset.go) { video.currentTime = list[+b.dataset.go].t; video.play(); }
  if (b.dataset.loop) {
    const i = +b.dataset.loop;
    setLoop(list[i].t, list[i + 1]?.t ?? video.duration, { label: list[i].label });
    video.play();
  }
  if (b.dataset.rename) {
    const k = list[+b.dataset.rename];
    const label = prompt("Nom du chapitre", k.label);
    if (label == null || !label.trim()) return;
    k.label = label.trim(); delete k.auto;
    await save(v); renderMarks();
  }
  if (b.dataset.del) {
    list.splice(+b.dataset.del, 1);
    if (list.length === 1 && list[0].t < 1) list.length = 0; // un seul chapitre « Début » n'a pas de sens
    await save(v); renderMarks();
  }
});

$("#btn-redetect").addEventListener("click", async () => {
  const v = ps.current;
  if (running.chapters.has(v.id)) return;
  v.marks = v.marks.filter((k) => !k.auto);
  v.chapters.done = false;
  await save(v);
  renderMarks();
  analyse(v, await getBlob(v.id));
});

// Analyse en arrière-plan, une seule fois par vidéo : tempo, chapitres, vignette.
// Les résultats sont appliqués à la fiche la plus récente (l'utilisateur a pu la modifier entre-temps).
async function patchVideo(id, fn) {
  const live = ps.current?.id === id ? ps.current : await getMeta(id);
  if (!live) return;
  fn(live);
  await save(live);
  if (ps.current?.id === id && !$("#player").hidden) { renderCounts(); renderMarks(); }
}

export async function analyse(meta, blob) {
  if (!blob) return;
  const id = meta.id;
  const needTempo = !meta.counts.bpm && !running.tempo.has(id);
  const needChapters = !meta.chapters.done && !running.chapters.has(id);
  if ((meta.thumbV || 0) < 2) snapshot(blob).then(({ thumb }) => thumb && patchVideo(id, (m) => { m.thumb = thumb; m.thumbV = 2; }));
  if (!needTempo && !needChapters) return;
  if (needTempo) running.tempo.add(id);
  if (needChapters) running.chapters.add(id);
  renderCounts(); renderMarks();
  let level = null;
  try {
    const r = await detectTempo(blob);
    level = r.level;
    running.tempo.delete(id);
    if (needTempo) await patchVideo(id, (m) => Object.assign(m.counts, { bpm: r.bpm, offset: r.offset, confidence: r.confidence }));
  } catch (err) { console.warn("Analyse du son impossible", err); }
  running.tempo.delete(id);
  if (needChapters) {
    let limits = [];
    try {
      const duration = meta.duration || (await snapshot(blob, 0)).duration;
      ({ limits } = await detectChapters(blob, duration, level));
    } catch (err) { console.warn("Chapitres non détectés", err); }
    running.chapters.delete(id);
    await patchVideo(id, (m) => {
      m.chapters = { done: true };
      if (limits.length && !m.marks.length) m.marks = [0, ...limits].map((t, i) => ({ t, label: `Partie ${i + 1}`, auto: true }));
    });
  }
  if (ps.current?.id === id) { renderCounts(); renderMarks(); }
}
