// Passes dans le lecteur : liste des passes du cours (onglet « Passes ») et création d'une passe depuis la vidéo.
// L'extrait se règle par phrases de 8 temps quand la vidéo a une grille de comptes, sinon à la seconde.

import { state, courseOf, videosOf, newPass, newClip, savePass, findPassByName, passesOf, clipOn, phrasesIn, newSequence, saveSequence } from "./model.js";
import { video, ps, loop } from "./pstate.js";
import { setLoop, renderLoop } from "./player.js";
import { blocks } from "./counts.js";
import { chapterAt } from "./marks.js";
import { frame } from "./importer.js";
import { $, esc, toast, fmtTime, plural, LEVELS } from "./util.js";

// ---------- Onglet « Passes » du lecteur ----------

// Extraits des passes pris dans ce cours, vus depuis la vidéo affichée quand c'est possible (même vidéo ou autre angle).
function courseClips() {
  const v = ps.current, ids = new Set(videosOf(v.courseId).map((x) => x.id));
  // Un autre angle qui commence plus tard ou s'arrête plus tôt ne montre pas forcément l'extrait.
  const visible = (r) => r && r.end > 0.3 && (!v.duration || r.start < v.duration - 0.3) ? r : null;
  return state.passes.flatMap((p) => p.clips.filter((c) => ids.has(c.videoId)).map((c) => ({ p, c, here: visible(clipOn(c, v)) })))
    .sort((x, y) => (x.here ? 0 : 1) - (y.here ? 0 : 1) || (x.here?.start ?? x.c.start) - (y.here?.start ?? y.c.start));
}

export function renderPasses() {
  const v = ps.current;
  if (!v) return;
  const list = courseClips();
  $("#pass-list").innerHTML = list.map(({ p, c, here }, i) => `<li>
    <button class="time" data-clip="${i}" title="Boucler cet extrait">${here ? fmtTime(here.start) : "▶"}</button>
    <a class="label-btn ellipsis" href="#/p/${encodeURIComponent(p.id)}">${esc(p.name)}
      <small class="muted">${here ? lengthLabel(v, here.start, here.end) : "autre vidéo du cours"}</small></a>
  </li>`).join("");
  $("#passes-info").textContent = list.length
    ? "Touchez l'heure pour boucler la passe ; son nom ouvre sa fiche."
    : "Aucune passe dans ce cours. Placez-vous sur une passe (ou bouclez-la) puis « + Passe ici ».";
  const passes = new Set(list.map((x) => x.p.id));
  $("#btn-course-seq").hidden = passes.size < 2;
  renderPassBands(list);
}

// Repères des passes sur la barre de défilement.
function renderPassBands(list) {
  const d = isFinite(video.duration) ? video.duration : 0;
  $("#scrub-passes").innerHTML = !d ? "" : list.filter((x) => x.here && x.here.start < d).map(({ here }) =>
    `<i style="left:${(100 * Math.max(0, here.start)) / d}%;width:${(100 * (Math.min(d, here.end) - Math.max(0, here.start))) / d}%"></i>`).join("");
}
video.addEventListener("loadedmetadata", () => { if (ps.current) renderPassBands(courseClips()); });

export const lengthLabel = (v, start, end) => {
  const n = phrasesIn(v, start, end);
  return n ? `${n} × 8 temps` : end - start < 60 ? `${Math.round(end - start)} s` : fmtTime(end - start);
};

$("#pass-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-clip]");
  if (!b) return;
  const { p, c, here } = courseClips()[+b.dataset.clip];
  if (here) { setLoop(here.start, here.end, { label: p.name }); video.play().catch(() => {}); return; }
  location.hash = `#/v/${encodeURIComponent(c.videoId)}?${new URLSearchParams({ start: c.start, end: c.end, label: p.name, play: 1 })}`;
});

// Enchaînement du cours : les passes du cours dans l'ordre où elles apparaissent.
$("#btn-course-seq").addEventListener("click", async () => {
  const v = ps.current, course = courseOf(v);
  const ids = [...new Set(courseClips().filter((x) => x.here).map((x) => x.p.id))];
  if (ids.length < 2) { toast("Il faut au moins deux passes sur cette vidéo"); return; }
  const s = newSequence({ dance: course?.dance, name: `Chorégraphie du ${ps.view.title}` });
  s.passIds = ids;
  await saveSequence(s);
  location.hash = `#/s/${encodeURIComponent(s.id)}`;
});

// ---------- Création d'une passe ----------

const dlg = $("#pass-dialog"), form = $("#pass-form");
form.elements.level.innerHTML = `<option value="">À préciser</option>` + LEVELS.map((l) => `<option>${l}</option>`).join("");
const range = { start: 0, end: 0 };

// Extrait proposé : la boucle en cours (si on est dedans), sinon la phrase de 8 temps en cours (ou le chapitre), sinon 8 secondes.
function initialRange() {
  const t = video.currentTime, d = video.duration || t + 8;
  if (loop.on && t >= loop.a - 0.5 && t <= loop.b + 0.1) return { start: loop.a, end: loop.b };
  const b = blocks().find((x) => t >= x.start - 0.05 && t < x.end);
  if (b) return { start: b.start, end: b.end };
  const ch = chapterAt(t);
  if (ch && ch.end - ch.start < 60) return { start: ch.start, end: ch.end };
  return { start: Math.max(0, t - 1), end: Math.min(d, t + 7) };
}

// Bornes possibles : débuts et fins des phrases de 8 temps (sinon, pas d'une seconde).
function adjust(which, dir) {
  const bounds = [...new Set(blocks().flatMap((b) => [b.start, b.end]).map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
  const cur = range[which];
  let next;
  if (bounds.length) next = dir > 0 ? bounds.find((x) => x > cur + 0.05) : [...bounds].reverse().find((x) => x < cur - 0.05);
  next ??= Math.min(Math.max(0, cur + dir), video.duration || cur + dir);
  if (which === "start" && next >= range.end - 0.3) return;
  if (which === "end" && next <= range.start + 0.3) return;
  range[which] = next;
  preview();
}
function preview() {
  const v = ps.current;
  $("#pd-range").textContent = `${fmtTime(range.start)} → ${fmtTime(range.end)} · ${lengthLabel(v, range.start, range.end)}`;
  $("#pd-help").textContent = blocks().length ? "◀ ▶ avancent d'une phrase de 8 temps. L'extrait tourne en boucle derrière." :
    "◀ ▶ avancent d'une seconde (posez le « 1 » dans l'onglet Comptes pour régler par phrases de 8).";
  $("#pd-help").className = "small muted";
  setLoop(range.start, range.end, { label: "Nouvelle passe" });
  video.play().catch(() => {});
}
form.addEventListener("click", (e) => {
  const b = e.target.closest("[data-adj]");
  if (b) adjust(b.dataset.adj, +b.dataset.d);
});

// Nom d'une passe existante : l'extrait s'y ajoute (une même passe vue à plusieurs cours) et sa fiche est reprise.
form.elements.name.addEventListener("input", () => {
  const f = form.elements, course = courseOf(ps.current), p = findPassByName(course?.dance, f.name.value);
  $("#pd-existing").hidden = !p;
  if (!p) return;
  $("#pd-existing").textContent = `Passe existante (${plural(p.clips.length, "extrait")}) : cet extrait y sera ajouté.`;
  f.level.value = p.level || f.level.value;
  f.tags.value = p.tags.join(", ");
  f.leader.value = p.notes.leader || "";
  f.follower.value = p.notes.follower || "";
});

$("#btn-new-pass").addEventListener("click", () => {
  const v = ps.current, course = courseOf(v), f = form.elements;
  if (!video.duration) { toast("La vidéo n'est pas encore prête"); return; }
  Object.assign(range, initialRange());
  form.reset();
  f.level.value = course?.level || "";
  $("#pass-names").innerHTML = passesOf(course?.dance).map((p) => `<option value="${esc(p.name)}">`).join("");
  $("#pd-existing").hidden = true;
  preview();
  dlg.returnValue = "";
  dlg.showModal();
});

dlg.addEventListener("close", async () => {
  if (dlg.returnValue !== "save") { loop.on = false; renderLoop(); return; }
  const f = form.elements, v = ps.current, course = courseOf(v);
  const name = f.name.value.trim();
  if (!name) return;
  const p = findPassByName(course?.dance, name) || newPass({ dance: course?.dance, name, level: f.level.value });
  const isNew = !p.clips.length && !state.passes.includes(p);
  p.level = f.level.value || p.level;
  p.tags = [...new Set(f.tags.value.split(",").map((t) => t.trim()).filter(Boolean))];
  p.notes = { leader: f.leader.value.trim(), follower: f.follower.value.trim() };
  // Vignette de la passe : l'image affichée au moment d'enregistrer (l'extrait tourne en boucle derrière la fiche).
  p.clips.push({ ...newClip(v.id, range.start, range.end), thumb: frame(video) });
  await savePass(p);
  setLoop(range.start, range.end, { label: p.name });
  renderPasses();
  toast(isNew ? `Passe « ${p.name} » créée` : `Extrait ajouté à « ${p.name} »`);
});
