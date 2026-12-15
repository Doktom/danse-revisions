// Catalogue : liste des passes et des enchaînements de la danse choisie, fiche d'une passe, fiche d'un enchaînement.

import {
  state, load, passesOf, sequencesOf, sequencesWith, lastSeen, clipVideo, clipOn, courseOf, courseView, videosOf, videoLabel,
  anglesOf, available, savePass, saveSequence, deletePass, deleteSequence, newSequence,
} from "./model.js";
import { ps, backHash } from "./pstate.js";
import { show, playItem } from "./player.js";
import { lengthLabel } from "./passes.js";
import { $, $$, esc, toast, plural, fmtDay, danceName, LEVELS, STATUSES } from "./util.js";

const cf = { level: "", tag: "", sort: "recent" };
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const clipUrl = (c, label) => `#/v/${encodeURIComponent(c.videoId)}?${new URLSearchParams({ start: c.start, end: c.end, label, play: 1 })}`;
const playable = (c) => available(clipVideo(c));
const firstThumb = (p) => p.clips.find((c) => c.thumb)?.thumb || p.clips.map(clipVideo).find((v) => v?.thumb)?.thumb;

// ---------- Listes (dans la bibliothèque) ----------

export function renderCatalogue(tab, q) {
  $("#catalogue").innerHTML = tab === "passes" ? passList(norm(q.trim())) : sequenceList(norm(q.trim()));
}

function passList(q) {
  const all = passesOf(state.dance);
  if (!all.length) return `<div class="empty"><p>Aucune passe de ${danceName(state.dance).toLowerCase()} pour l'instant.</p>
    <p class="muted">Ouvrez une vidéo de cours, onglet <b>Passes</b>, puis <b>+ Passe ici</b> : la passe en cours (ou la boucle) devient une fiche, retrouvable ici.</p></div>`;
  const levels = LEVELS.filter((l) => all.some((p) => p.level === l));
  const tags = [...new Set(all.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b, "fr"));
  if (cf.level && !levels.includes(cf.level)) cf.level = "";
  if (cf.tag && !tags.includes(cf.tag)) cf.tag = "";
  const shown = all
    .filter((p) => !cf.level || p.level === cf.level)
    .filter((p) => !cf.tag || p.tags.includes(cf.tag))
    .filter((p) => !q || norm([p.name, p.level, ...p.tags, p.notes.leader, p.notes.follower,
      ...p.clips.map((c) => { const co = courseOf(clipVideo(c)); return co?.date ? fmtDay(co.date) : ""; })].join(" ")).includes(q))
    .sort(cf.sort === "az" ? (a, b) => a.name.localeCompare(b.name, "fr") : (a, b) => lastSeen(b).localeCompare(lastSeen(a)) || (b.addedAt || "").localeCompare(a.addedAt || ""));
  const chip = (attr, value, text, on) => `<button class="chip" data-${attr}="${esc(value)}" aria-pressed="${on}">${esc(text)}</button>`;
  return `
    <div class="chips cat-filters">
      ${chip("sort", cf.sort === "az" ? "recent" : "az", cf.sort === "az" ? "Tri : A → Z" : "Tri : récentes", false)}
      ${levels.length > 1 ? levels.map((l) => chip("level", l, l, cf.level === l)).join("") : ""}
      ${tags.map((t) => chip("tag", t, `#${t}`, cf.tag === t)).join("")}
    </div>
    ${shown.length ? `<ul class="list">${shown.map(passCard).join("")}</ul>` : `<p class="muted center">Aucune passe ne correspond.</p>`}`;
}

function passCard(p) {
  const thumb = firstThumb(p), seen = lastSeen(p);
  const angles = Math.max(1, ...p.clips.map((c) => anglesOf(clipVideo(c) || {}).length));
  return `<li><a class="card" href="#/p/${encodeURIComponent(p.id)}">
    <div class="thumb">${thumb ? `<img src="${thumb}" alt="" loading="lazy">` : ""}${angles > 1 ? `<span class="angles-tag">🎥 ${angles}</span>` : ""}</div>
    <div class="info">
      <strong class="ellipsis2">${esc(p.name)}</strong>
      <span class="muted small">${esc([p.level, plural(p.clips.length, "extrait"), seen && `vue le ${fmtDay(seen)}`].filter(Boolean).join(" · "))}</span>
      <span class="badges">
        ${p.status !== "a-travailler" ? `<span class="badge st-${p.status}">${STATUSES[p.status]}</span>` : ""}
        ${p.tags.map((t) => `<span class="badge tag">${esc(t)}</span>`).join("")}
        ${p.clips.length && !p.clips.some(playable) ? `<span class="badge lost">Vidéo absente</span>` : ""}
      </span>
    </div>
  </a></li>`;
}

function sequenceList(q) {
  const all = sequencesOf(state.dance);
  const name = (id) => state.passes.find((p) => p.id === id)?.name || "";
  const shown = all.filter((s) => !q || norm([s.name, s.notes, ...s.passIds.map(name)].join(" ")).includes(q))
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  return `
    <div class="row cat-actions"><button id="btn-new-seq" class="primary">+ Enchaînement</button></div>
    ${!all.length ? `<div class="empty"><p>Aucun enchaînement pour l'instant.</p>
      <p class="muted">Un enchaînement est une suite de passes (la chorégraphie d'un cours, une combinaison à retenir), jouée à la suite.
      Dans le lecteur, onglet <b>Passes</b>, « Enchaînement du cours » le crée tout seul.</p></div>`
    : shown.length ? `<ul class="list">${shown.map((s) => `<li><a class="card seq-card" href="#/s/${encodeURIComponent(s.id)}">
      <div class="info">
        <strong class="ellipsis2">${esc(s.name || "Sans nom")}</strong>
        <span class="muted small">${plural(s.passIds.length, "passe")}</span>
        <span class="muted small ellipsis">${esc(s.passIds.map(name).filter(Boolean).join(" → "))}</span>
      </div></a></li>`).join("")}</ul>` : `<p class="muted center">Aucun enchaînement ne correspond.</p>`}`;
}

$("#catalogue").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "btn-new-seq") {
    const s = newSequence({ dance: state.dance, name: "Nouvel enchaînement" });
    await saveSequence(s);
    location.hash = `#/s/${encodeURIComponent(s.id)}`;
    return;
  }
  if (b.dataset.sort) cf.sort = b.dataset.sort;
  if (b.dataset.level != null) cf.level = cf.level === b.dataset.level ? "" : b.dataset.level;
  if (b.dataset.tag != null) cf.tag = cf.tag === b.dataset.tag ? "" : b.dataset.tag;
  renderCatalogue("passes", $("#search").value);
});

// ---------- Fiches ----------

let sheet = null; // { kind: "pass" | "seq", id }
const body = () => $("#sheet-body");
// Enregistrement au fil de la frappe ; ce qui attend encore est écrit tout de suite si on change de fiche ou si l'appli se ferme.
const pending = new Set();
const debounce = (fn, ms = 400) => {
  let t;
  const run = () => { clearTimeout(t); pending.delete(run); fn(); };
  return () => { clearTimeout(t); pending.add(run); t = setTimeout(run, ms); };
};
const flushAll = () => [...pending].forEach((run) => run());
document.addEventListener("visibilitychange", () => { if (document.hidden) flushAll(); });
addEventListener("pagehide", flushAll);
addEventListener("hashchange", flushAll);

$("#sheet-back").addEventListener("click", () => {
  location.hash = backHash(sheet?.kind === "seq" ? "#/enchainements" : "#/passes");
});

export async function openSheet(kind, id) {
  flushAll();
  await load();
  sheet = { kind, id };
  const rec = (kind === "pass" ? state.passes : state.sequences).find((x) => x.id === id);
  if (!rec) { location.hash = kind === "pass" ? "#/passes" : "#/enchainements"; return; }
  if (kind === "pass") renderPass(rec); else renderSequence(rec);
  show("sheet");
}

// ----- Fiche d'une passe -----

function renderPass(p) {
  flushAll();
  $("#sheet-title").textContent = p.name;
  $("#sheet-sub").textContent = [danceName(p.dance), p.level || "Niveau à préciser", plural(p.clips.length, "extrait")].join(" · ");
  const seqs = sequencesOf(p.dance), inSeqs = sequencesWith(p.id);
  body().innerHTML = `
    <div class="panel">
      <label class="field">Nom <input id="pp-name" value="${esc(p.name)}"></label>
      <div class="grid2">
        <label class="field">Niveau <select id="pp-level"><option value="">À préciser</option>${LEVELS.map((l) => `<option${l === p.level ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="field">Étiquettes <input id="pp-tags" value="${esc(p.tags.join(", "))}" placeholder="ex. tour, dip"></label>
      </div>
      <div class="field"><span>Où j'en suis</span>
        <div class="seg" id="pp-status">${Object.entries(STATUSES).map(([k, t]) => `<button data-status="${k}" aria-pressed="${p.status === k}">${t}</button>`).join("")}</div>
      </div>
    </div>

    <h3>Extraits</h3>
    ${p.clips.length ? `<ul class="list">${p.clips.map((c, i) => clipCard(p, c, i)).join("")}</ul>` :
      `<p class="muted small">Aucun extrait : ouvrez une vidéo, onglet Passes, et « + Passe ici » avec ce nom.</p>`}

    <h3 class="gap">Notes</h3>
    <div class="panel">
      <label class="field">Leader <textarea id="pp-leader" rows="4" placeholder="Guidage, préparation, appuis…">${esc(p.notes.leader)}</textarea></label>
      <label class="field">Follower <textarea id="pp-follower" rows="3" placeholder="Pour plus tard, quand l'appli sera partagée">${esc(p.notes.follower)}</textarea></label>
    </div>

    <h3 class="gap">Enchaînements</h3>
    <div class="panel">
      ${inSeqs.length ? `<ul class="marks">${inSeqs.map((s) => `<li><a class="label-btn" href="#/s/${encodeURIComponent(s.id)}">${esc(s.name || "Sans nom")}</a></li>`).join("")}</ul>` :
        `<p class="muted small">Dans aucun enchaînement.</p>`}
      <div class="row"><select id="pp-add-seq">
        <option value="">Ajouter à un enchaînement…</option>
        ${seqs.map((s) => `<option value="${esc(s.id)}">${esc(s.name || "Sans nom")}</option>`).join("")}
        <option value="__new">+ Nouvel enchaînement</option>
      </select></div>
    </div>

    <div class="row gap"><button id="pp-delete" class="danger">Supprimer la passe</button></div>`;

  const [nameEl, tagsEl, leaderEl, followerEl] = ["#pp-name", "#pp-tags", "#pp-leader", "#pp-follower"].map((id) => $(id));
  const saveSoon = debounce(() => {
    p.name = nameEl.value.trim() || p.name;
    p.tags = [...new Set(tagsEl.value.split(",").map((t) => t.trim()).filter(Boolean))];
    p.notes = { leader: leaderEl.value, follower: followerEl.value };
    if (sheet?.id === p.id) $("#sheet-title").textContent = p.name;
    savePass(p);
  });
  for (const el of [nameEl, tagsEl, leaderEl, followerEl]) el.addEventListener("input", saveSoon);
  $("#pp-level").addEventListener("change", async (e) => { p.level = e.target.value; await savePass(p); renderPass(p); });
  $("#pp-status").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-status]");
    if (!b) return;
    p.status = b.dataset.status;
    await savePass(p);
    $$("#pp-status button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  });
  $("#pp-add-seq").addEventListener("change", async (e) => {
    let s = state.sequences.find((x) => x.id === e.target.value);
    if (e.target.value === "__new") {
      const name = prompt("Nom de l'enchaînement", "");
      if (name == null) { e.target.value = ""; return; }
      s = newSequence({ dance: p.dance, name: name.trim() || "Nouvel enchaînement" });
    }
    if (!s) return;
    s.passIds.push(p.id);
    await saveSequence(s);
    toast(`Ajoutée à « ${s.name} »`);
    renderPass(p);
  });
  body().querySelectorAll("[data-angle-for]").forEach((sel) => sel.addEventListener("change", async () => {
    const c = p.clips[+sel.dataset.angleFor], v = state.videos.find((x) => x.id === sel.value), r = v && clipOn(c, v);
    if (!r) return;
    Object.assign(c, { videoId: v.id, ...r });
    await savePass(p);
    renderPass(p);
  }));
  body().querySelectorAll("[data-del-clip]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm("Retirer cet extrait de la passe ? La vidéo n'est pas touchée.")) return;
    p.clips.splice(+b.dataset.delClip, 1);
    await savePass(p);
    renderPass(p);
  }));
  $("#pp-delete").addEventListener("click", async () => {
    if (!confirm(`Supprimer la passe « ${p.name} » ? Ses extraits et notes sont perdus (les vidéos ne sont pas touchées).`)) return;
    await deletePass(p);
    location.hash = "#/passes";
  });
}

function clipCard(p, c, i) {
  const v = clipVideo(c), course = courseOf(v);
  if (!v) return `<li class="card clip"><div class="info"><span class="muted">Vidéo retirée de l'appli</span></div>
    <button class="icon small" data-del-clip="${i}" title="Retirer l'extrait">×</button></li>`;
  const view = course ? courseView(course, videosOf(course.id)) : { videos: [v] };
  const angles = anglesOf(v);
  return `<li class="card clip">
    <a class="thumb small-thumb" href="${clipUrl(c, p.name)}" aria-label="Revoir l'extrait">${c.thumb || v.thumb ? `<img src="${c.thumb || v.thumb}" alt="">` : ""}<span class="play-mini">▶</span></a>
    <div class="info">
      <strong>${esc(course?.date ? fmtDay(course.date) : view.title || "Cours")}${course?.level ? ` · ${esc(course.level)}` : ""}</strong>
      <span class="muted small">${esc(videoLabel(view, v))} · ${lengthLabel(v, c.start, c.end)}${available(v) ? "" : " · <span class='badge lost'>Vidéo absente</span>"}</span>
      ${angles.length > 1 ? `<label class="muted small">Angle conseillé <select data-angle-for="${i}">${angles.map((a) =>
        `<option value="${esc(a.videoId)}"${a.videoId === v.id ? " selected" : ""}>${esc(videoLabel(view, a.video))}</option>`).join("")}</select></label>` : ""}
    </div>
    <button class="icon small" data-del-clip="${i}" title="Retirer l'extrait">×</button>
  </li>`;
}

// ----- Fiche d'un enchaînement -----

function renderSequence(s) {
  flushAll();
  const passes = s.passIds.map((id) => state.passes.find((p) => p.id === id));
  $("#sheet-title").textContent = s.name || "Enchaînement";
  $("#sheet-sub").textContent = `${danceName(s.dance)} · ${plural(s.passIds.length, "passe")}`;
  const others = passesOf(s.dance).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  body().innerHTML = `
    <div class="panel">
      <label class="field">Nom <input id="sq-name" value="${esc(s.name)}"></label>
      <div class="row"><button id="sq-play" class="primary"${passes.some((p) => p?.clips.some(playable)) ? "" : " disabled"}>▶ Jouer à la suite</button></div>
    </div>
    <h3>Passes</h3>
    <div class="panel">
      ${s.passIds.length ? `<ol class="marks seq-list">${passes.map((p, i) => `<li>
        <span class="num">${i + 1}</span>
        ${p ? `<a class="label-btn ellipsis" href="#/p/${encodeURIComponent(p.id)}">${esc(p.name)} <small class="muted">${plural(p.clips.length, "extrait")}</small></a>`
          : `<span class="muted">Passe supprimée</span>`}
        <button class="icon small" data-move="${i}" data-d="-1" title="Monter"${i ? "" : " disabled"}>↑</button>
        <button class="icon small" data-move="${i}" data-d="1" title="Descendre"${i < passes.length - 1 ? "" : " disabled"}>↓</button>
        <button class="icon small" data-remove="${i}" title="Retirer">×</button>
      </li>`).join("")}</ol>` : `<p class="muted small">Ajoutez les passes dans l'ordre où elles s'enchaînent.</p>`}
      <div class="row"><select id="sq-add"><option value="">Ajouter une passe…</option>
        ${others.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></div>
    </div>
    <h3 class="gap">Notes</h3>
    <div class="panel"><textarea id="sq-notes" rows="4" placeholder="Transitions, musique, points à retenir…">${esc(s.notes)}</textarea></div>
    <div class="row gap"><button id="sq-delete" class="danger">Supprimer l'enchaînement</button></div>`;

  const nameEl = $("#sq-name"), notesEl = $("#sq-notes");
  const saveSoon = debounce(() => {
    s.name = nameEl.value.trim();
    s.notes = notesEl.value;
    if (sheet?.id === s.id) $("#sheet-title").textContent = s.name || "Enchaînement";
    saveSequence(s);
  });
  nameEl.addEventListener("input", saveSoon);
  notesEl.addEventListener("input", saveSoon);
  $("#sq-add").addEventListener("change", async (e) => {
    if (!e.target.value) return;
    s.passIds.push(e.target.value);
    await saveSequence(s); renderSequence(s);
  });
  body().querySelector(".seq-list")?.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.remove != null) s.passIds.splice(+b.dataset.remove, 1);
    if (b.dataset.move != null) {
      const i = +b.dataset.move, j = i + +b.dataset.d;
      [s.passIds[i], s.passIds[j]] = [s.passIds[j], s.passIds[i]];
    }
    await saveSequence(s); renderSequence(s);
  });
  $("#sq-play").addEventListener("click", () => {
    // Pour chaque passe : son premier extrait dont la vidéo est sur cet appareil.
    const items = passes.filter(Boolean).flatMap((p) => {
      const c = p.clips.find(playable);
      return c ? [{ videoId: c.videoId, start: c.start, end: c.end, label: p.name }] : [];
    });
    if (!items.length) return;
    if (items.length < passes.length) toast("Certaines passes n'ont pas de vidéo sur cet appareil : elles sont sautées");
    ps.playlist = { title: s.name || "Enchaînement", items, i: 0 };
    playItem(0);
  });
  $("#sq-delete").addEventListener("click", async () => {
    if (!confirm(`Supprimer l'enchaînement « ${s.name} » ? Les passes restent dans le catalogue.`)) return;
    await deleteSequence(s);
    location.hash = "#/enchainements";
  });
}

