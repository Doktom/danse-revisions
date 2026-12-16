// Bibliothèque : sélecteur de danse, onglets de niveau, recherche, cours par mois.

import { blobKeys, getSetting, setSetting } from "./db.js";
import { state, load, courseViews, available } from "./model.js";
import { renderCatalogue } from "./catalogue.js";
import { renderJournal } from "./journal.js";
import { $, $$, esc, DANCES, LEVELS, NO_LEVEL, STATUSES, danceName, levelName, fmtDate, fmtMinutes, asDate, cap, plural } from "./util.js";

const filters = { q: "", due: false, level: "", tab: "cours" };
const TAB_HASH = { cours: "", passes: "#/passes", enchainements: "#/enchainements", journal: "#/journal" };
const PLACEHOLDER = { cours: "Chercher un cours, une passe, une note…", passes: "Chercher une passe, une étiquette, une note…", enchainements: "Chercher un enchaînement…", journal: "Chercher un cours…" };

// Rubrique affichée (Cours, Passes, Enchaînements) : suivie par l'adresse.
export function setTab(tab) {
  if (filters.tab !== tab) { filters.tab = tab; filters.q = ""; $("#search").value = ""; }
}
let lostIds = new Set(); // vidéos dont le fichier n'est plus dans le stockage du navigateur
let danceLoaded = false;

export async function refresh() {
  await load();
  if (!danceLoaded) { state.dance = (await getSetting("dance")) || state.dance; danceLoaded = true; }
  const stored = new Set(await blobKeys());
  lostIds = new Set(state.videos.filter((v) => v.hasVideo && !stored.has(v.id)).map((v) => v.id));
  renderLibrary();
}

export function renderLibrary() {
  // Sélecteur de danse, avec le nombre de cours de chacune
  const counts = Object.fromEntries(DANCES.map((d) => [d.id, courseViews({ dance: d.id }).length]));
  $("#dance-tabs").innerHTML = DANCES.map((d) =>
    `<button role="tab" data-dance="${d.id}" aria-selected="${state.dance === d.id}">${d.name}${counts[d.id] ? ` <small>${counts[d.id]}</small>` : ""}</button>`).join("");

  const all = courseViews({ dance: state.dance });
  const anyVideo = state.videos.some(available);

  // Rubriques
  const section = filters.tab, journal = section === "journal", courses = section === "cours" || journal;
  $$("#main-tabs [data-go]").forEach((b) => b.setAttribute("aria-selected", b.dataset.go === TAB_HASH[section]));
  $("#search").placeholder = PLACEHOLDER[section];
  $("#catalogue").hidden = courses;
  for (const sel of ["#courses", "#level-tabs", "#due-card", "#no-result", "#empty-dance", "#missing"]) if (!courses) $(sel).hidden = true;
  $("#courses").hidden = !courses || journal;
  $("#journal").hidden = !journal;
  if (!courses) {
    $(".filters").hidden = false;
    $("#empty").hidden = true;
    renderCatalogue(section, filters.q);
    return;
  }

  // Onglets de niveau
  const levels = [...LEVELS, NO_LEVEL].filter((l) => all.some((c) => c.level === l));
  if (filters.level && !levels.includes(filters.level)) filters.level = "";
  const tab = (value, text, n) => `<button role="tab" data-level="${esc(value)}" aria-selected="${filters.level === value}">${esc(text)} <small>${n}</small></button>`;
  $("#level-tabs").innerHTML = levels.length < 2 ? "" :
    tab("", "Tous", all.length) + levels.map((l) => tab(l, l === NO_LEVEL ? "À préciser" : l, all.filter((c) => c.level === l).length)).join("");
  $("#level-tabs").hidden = levels.length < 2;

  const inLevel = all.filter((c) => !filters.level || c.level === filters.level);
  const due = inLevel.filter((c) => c.due);
  $("#due-card").hidden = journal || (!due.length && !filters.due);
  $("#due-card").setAttribute("aria-pressed", filters.due);
  $("#due-card").innerHTML = filters.due
    ? `<b>À réviser aujourd'hui</b><span>Afficher tous les cours</span>`
    : `<b>${due.length} cours à réviser aujourd'hui</b><span>Voir la liste ›</span>`;

  const q = filters.q.trim().toLowerCase();
  const shown = inLevel
    .filter((c) => journal || !filters.due || c.due)
    .filter((c) => !q || [c.title, fmtDate(c.date), levelName(c.level), danceName(c.dance), c.course.notes, ...c.videos.flatMap((m) =>
      [m.title, m.notes, m.fileName, ...(m.tags || []), ...(m.marks || []).map((k) => k.label)]),
      ...state.passes.filter((p) => p.clips.some((x) => c.videos.some((m) => m.id === x.videoId))).map((p) => p.name)].join(" ").toLowerCase().includes(q));

  if (journal) renderJournal(shown);
  // Regroupement par mois
  const months = new Map();
  for (const c of shown) {
    const k = c.date ? c.date.slice(0, 7) : "";
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(c);
  }
  if (!journal) $("#courses").innerHTML = [...months].map(([k, list]) => `
    <h3 class="month">${k ? cap(asDate(k + "-15").toLocaleDateString("fr-FR", { month: "long", year: "numeric" })) : "Sans date"}</h3>
    <ul class="list">${list.map(courseCard).join("")}</ul>`).join("");

  $("#no-result").hidden = journal || !all.length || shown.length > 0;
  $("#empty").hidden = anyVideo;
  $("#empty-dance").hidden = !anyVideo || all.length > 0;
  $("#empty-dance").textContent = `Aucun cours de ${danceName(state.dance).toLowerCase()} pour l'instant. Une vidéo nommée « AAAA-MM-JJ ${danceName(state.dance)} Niveau.mp4 » est rangée ici automatiquement ; sinon, changez la danse dans la fiche de la vidéo (✎).`;
  $(".filters").hidden = all.length === 0;
  const missing = state.videos.filter((v) => !available(v)).length;
  $("#missing").hidden = missing === 0;
  $("#missing").textContent = `${plural(missing, "fiche importée", "fiches importées")} sans sa vidéo sur cet appareil : ajoutez les fichiers correspondants avec « + Vidéos ».`;
}

function courseCard(c) {
  const first = c.videos.find((v) => v.thumb) || c.videos[0];
  const n = c.videos.length;
  return `
    <li><a class="card" href="#/v/${encodeURIComponent(c.videos[0].id)}">
      <div class="thumb">${first.thumb ? `<img src="${first.thumb}" alt="" loading="lazy">` : ""}${c.angles > 1 ? `<span class="angles-tag" title="Même démo filmée sous ${c.angles} angles">🎥 ${c.angles}</span>` : ""}${n > 1 ? `<span class="count">${n}</span>` : ""}</div>
      <div class="info">
        <strong class="ellipsis2">${esc(c.title)}</strong>
        <span class="muted small">${esc([c.level === NO_LEVEL ? "" : c.level, plural(n, "vidéo"), c.duration ? fmtMinutes(c.duration) : ""].filter(Boolean).join(" · "))}</span>
        <span class="badges">
          ${c.videos.some((v) => lostIds.has(v.id)) ? `<span class="badge lost">Vidéo absente</span>` : ""}
          ${c.level === NO_LEVEL ? `<span class="badge warn">Niveau ?</span>` : ""}
          ${c.due ? `<span class="badge due">${c.review?.last ? "À réviser" : "Nouveau"}</span>` : ""}
          ${c.review?.last || c.status !== "a-travailler" ? `<span class="badge st-${c.status}">${STATUSES[c.status]}</span>` : ""}
          ${c.angles > 1 ? `<span class="badge angles">🎥 ${c.angles} angles</span>` : ""}
          ${c.chapters ? `<span class="badge">${plural(c.chapters, "chapitre")}</span>` : ""}
        </span>
      </div>
    </a></li>`;
}

$("#main-tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]");
  if (b) location.hash = b.dataset.go;
});
$("#dance-tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-dance]");
  if (!b || b.dataset.dance === state.dance) return;
  state.dance = b.dataset.dance;
  filters.level = ""; filters.due = false;
  setSetting("dance", state.dance);
  renderLibrary();
});
$("#level-tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-level]");
  if (!b) return;
  filters.level = b.dataset.level;
  renderLibrary();
});
$("#due-card").addEventListener("click", () => { filters.due = !filters.due; renderLibrary(); });
$("#search").addEventListener("input", (e) => { filters.q = e.target.value; renderLibrary(); });
