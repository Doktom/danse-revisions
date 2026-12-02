import { allMeta, getMeta, putMeta, getBlob, putBlob, removeVideo, newMeta, videoId } from "./db.js";
import { detectTempo } from "./tempo.js";

const STYLES = ["Bachata", "Kizomba", "Salsa", "Autre"];
const LEVELS = ["Débutant", "Inter", "Avancé", "Stage"];
const NO_LEVEL = "__aucun";
const STATUSES = { "a-travailler": "À travailler", "en-cours": "En cours", "acquise": "Acquise" };

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Dates au format AAAA-MM-JJ, en heure locale (pas UTC : après minuit en France, on est déjà le lendemain).
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => isoLocal(new Date());
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoLocal(d); };
const fmtDate = (iso) => iso ? new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "";
const fmtTime = (t) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, "0")}`; };
const isDue = (m) => !m.review.last || m.review.due <= today();
// Titre affiché : celui saisi, sinon « Inter · 13 oct. 2026 · vidéo 2 ».
const displayTitle = (m) => m.title || [m.level || "Cours", fmtDate(m.date) || m.fileName, m.part ? `vidéo ${m.part}` : ""].filter(Boolean).join(" · ");
const levelOf = (m) => m.level || NO_LEVEL;

let metas = [];
const filters = { q: "", due: false, style: "", level: "", status: "" };

// ---------- Bibliothèque ----------

async function refresh() {
  metas = await allMeta();
  renderLibrary();
}

function chipRow(el, label, values, key, counts) {
  el.innerHTML = `<span class="label">${label}</span>` + values.map((v) =>
    `<button class="chip" data-key="${key}" data-value="${esc(v.value)}" aria-pressed="${filters[key] === v.value}">${esc(v.text)}${counts ? ` <small>${counts[v.value] || 0}</small>` : ""}</button>`).join("");
}

function renderLibrary() {
  const present = metas.filter((m) => m.hasVideo);
  const count = (key) => present.reduce((o, m) => ((o[m[key]] = (o[m[key]] || 0) + 1), o), {});

  const dueCount = present.filter(isDue).length;
  $("#chips-due").innerHTML = `<button class="chip due" data-key="due" aria-pressed="${filters.due}">À réviser aujourd'hui <small>${dueCount}</small></button>`;
  const styles = STYLES.filter((s) => present.some((m) => m.style === s));
  const levels = [...LEVELS, NO_LEVEL].filter((l) => present.some((m) => levelOf(m) === l));
  chipRow($("#chips-style"), "Style", styles.map((s) => ({ value: s, text: s })), "style", count("style"));
  const levelCount = present.reduce((o, m) => ((o[levelOf(m)] = (o[levelOf(m)] || 0) + 1), o), {});
  chipRow($("#chips-level"), "Niveau", levels.map((l) => ({ value: l, text: l === NO_LEVEL ? "À préciser" : l })), "level", levelCount);
  chipRow($("#chips-status"), "État", Object.entries(STATUSES).map(([value, text]) => ({ value, text })), "status", count("status"));
  $("#chips-style").hidden = styles.length < 2;
  $("#chips-level").hidden = levels.length === 0;

  const q = filters.q.trim().toLowerCase();
  const shown = present
    .filter((m) => !filters.due || isDue(m))
    .filter((m) => !filters.style || m.style === filters.style)
    .filter((m) => !filters.level || levelOf(m) === filters.level)
    .filter((m) => !filters.status || m.status === filters.status)
    .filter((m) => !q || [displayTitle(m), m.notes, m.fileName, m.level, m.style, ...m.tags, ...m.marks.map((k) => k.label)].join(" ").toLowerCase().includes(q))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.part || 0) - (a.part || 0) || b.addedAt.localeCompare(a.addedAt));

  $("#list").innerHTML = shown.map((m) => `
    <li><a class="card" href="#/v/${encodeURIComponent(m.id)}">
      <div class="thumb">${m.thumb ? `<img src="${m.thumb}" alt="">` : ""}<span class="dur">${m.duration ? fmtTime(m.duration) : ""}</span></div>
      <div class="info">
        <strong class="ellipsis2">${esc(displayTitle(m))}</strong>
        <span class="muted small">${(m.title ? [m.style, m.level, fmtDate(m.date)] : [m.style]).filter(Boolean).map(esc).join(" · ")}</span>
        <span class="badges">
          <span class="badge st-${m.status}">${STATUSES[m.status]}</span>
          ${m.level ? "" : `<span class="badge warn">Niveau ?</span>`}
          ${isDue(m) ? `<span class="badge due">${m.review.last ? "À réviser" : "Nouvelle"}</span>` : ""}
          ${m.marks.length ? `<span class="badge">${m.marks.length} repère${m.marks.length > 1 ? "s" : ""}</span>` : ""}
          ${m.tags.map((t) => `<span class="badge tag">${esc(t)}</span>`).join("")}
        </span>
      </div>
    </a></li>`).join("");

  $("#empty").hidden = present.length > 0;
  $(".filters").hidden = present.length === 0;
  const missing = metas.length - present.length;
  $("#missing").hidden = missing === 0;
  $("#missing").textContent = `${missing} fiche${missing > 1 ? "s" : ""} importée${missing > 1 ? "s" : ""} sans sa vidéo sur cet appareil : ajoutez les fichiers correspondants avec « + Vidéos ».`;
}

document.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  const key = chip.dataset.key;
  if (key === "due") filters.due = !filters.due;
  else filters[key] = filters[key] === chip.dataset.value ? "" : chip.dataset.value;
  renderLibrary();
});
$("#search").addEventListener("input", (e) => { filters.q = e.target.value; renderLibrary(); });

// ---------- Import des vidéos ----------

$("#btn-import").addEventListener("click", () => $("#file-input").click());
$("#file-input").addEventListener("change", (e) => { importFiles([...e.target.files]); e.target.value = ""; });
$("#folder-input").addEventListener("change", (e) => { importFiles([...e.target.files]); e.target.value = ""; });

async function importFiles(all) {
  const files = all.filter((f) => f.type.startsWith("video/") || /.(mp4|mov|m4v|webm)$/i.test(f.name));
  if (!files.length) return;
  $("#menu").hidden = true;
  const banner = $("#import-progress");
  banner.hidden = false;
  let added = 0, skipped = 0, failed = 0;
  for (const [i, file] of files.entries()) {
    banner.textContent = `Import ${i + 1}/${files.length} : ${file.name}…`;
    try {
      const id = videoId(file);
      const existing = await getMeta(id);
      if (existing && existing.hasVideo) { skipped++; continue; }
      await putBlob(id, file);
      const { thumb, duration } = await snapshot(file);
      const meta = existing ? { ...existing, hasVideo: true } : newMeta(file);
      meta.thumb ||= thumb;
      meta.duration ||= duration;
      await putMeta(meta);
      added++;
    } catch (err) {
      console.error(err);
      failed++;
    }
  }
  banner.textContent = [`${added} vidéo${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}`,
    skipped && `${skipped} déjà présente${skipped > 1 ? "s" : ""}`,
    failed && `${failed} en échec (espace plein ?)`].filter(Boolean).join(", ") + ".";
  setTimeout(() => (banner.hidden = true), 5000);
  if (navigator.storage?.persist) navigator.storage.persist();
  refresh();
}

// Vignette et durée, sans bloquer si le navigateur refuse de décoder hors lecture.
function snapshot(blob) {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(blob);
    let duration = 0;
    const done = (thumb = "") => { clearTimeout(timer); URL.revokeObjectURL(url); v.removeAttribute("src"); resolve({ thumb, duration }); };
    const timer = setTimeout(() => done(), 8000);
    v.muted = true; v.playsInline = true; v.preload = "auto";
    v.onloadedmetadata = () => { duration = v.duration || 0; v.currentTime = Math.min(2, duration / 3); };
    v.onseeked = () => done(frame(v));
    v.onerror = () => done();
    v.src = url;
  });
}

function frame(v) {
  try {
    if (!v.videoWidth) return "";
    const w = 240, h = Math.round((w * v.videoHeight) / v.videoWidth);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(v, 0, 0, w, h);
    return c.toDataURL("image/jpeg", 0.7);
  } catch { return ""; }
}

// ---------- Lecteur ----------

const video = $("#video");
let current = null, objectUrl = "";
const loop = { a: null, b: null, on: false, by8: false };
let saveTimer;

async function openPlayer(id) {
  current = await getMeta(id);
  if (!current) { location.hash = ""; return; }
  const blob = await getBlob(id);
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = blob ? URL.createObjectURL(blob) : "";
  video.src = objectUrl;
  Object.assign(loop, { a: null, b: null, on: false, by8: false });
  setSpeed(1);
  current.counts ||= { bpm: 0, offset: 0, confidence: 0, anchors: [] };
  $("#p-title").textContent = displayTitle(current);
  $("#notes").value = current.notes;
  $("#mark-form").hidden = true;
  renderLoop(); renderMarks(); renderStatus(); renderCounts();
  show("player");
  if (!current.counts.bpm) analyseTempo(current, blob);
}

function save(meta = current) {
  meta.updatedAt = new Date().toISOString();
  return putMeta(meta);
}

function show(view) {
  $("#library").hidden = view !== "library";
  $("#player").hidden = view !== "player";
  if (view === "library") { video.pause(); refresh(); }
  window.scrollTo(0, 0);
}

function route() {
  const m = location.hash.match(/^#\/v\/(.+)$/);
  if (m) openPlayer(decodeURIComponent(m[1]));
  else show("library");
}
window.addEventListener("hashchange", route);
$("#btn-back").addEventListener("click", () => { location.hash = ""; });

// Lecture, déplacements, vitesse, miroir
const togglePlay = () => (video.paused ? video.play() : video.pause());
$("#btn-play").addEventListener("click", togglePlay);
video.addEventListener("click", togglePlay);
video.addEventListener("play", () => { $("#btn-play").textContent = "Pause"; keepAwake(true); });
video.addEventListener("pause", () => { $("#btn-play").textContent = "Lecture"; keepAwake(false); });
video.addEventListener("loadeddata", async () => {
  if (current && !current.thumb) { current.thumb = frame(video); current.duration ||= video.duration; await save(); }
});
$$("[data-seek]").forEach((b) => b.addEventListener("click", () => seek(+b.dataset.seek)));
const seek = (d) => { video.currentTime = Math.min(Math.max(0, video.currentTime + d), video.duration || 0); };

function setSpeed(r) {
  video.playbackRate = r;
  $$("#speeds button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.speed === r));
}
$$("#speeds button").forEach((b) => b.addEventListener("click", () => setSpeed(+b.dataset.speed)));

function setMirror(on) {
  video.classList.toggle("mirror", on);
  $("#btn-mirror").setAttribute("aria-pressed", on);
  localStorage.setItem("mirror", on ? "1" : "");
}
$("#btn-mirror").addEventListener("click", () => setMirror(!video.classList.contains("mirror")));
setMirror(!!localStorage.getItem("mirror"));

// Boucle A-B
function renderLoop() {
  $("#btn-a").textContent = loop.a == null ? "A" : `A ${fmtTime(loop.a)}`;
  $("#btn-b").textContent = loop.b == null ? "B" : `B ${fmtTime(loop.b)}`;
  $("#btn-loop").setAttribute("aria-pressed", loop.on);
  $("#loop-info").textContent = loop.on ? "" : loop.a != null && loop.b != null ? "" : "Posez A et B";
  $("#btn-loop8").setAttribute("aria-pressed", loop.on && loop.by8);
  renderLoopBand();
}
function setLoop(a, b, by8 = false) {
  if (a != null && b != null && b < a) [a, b] = [b, a];
  Object.assign(loop, { a, b, on: a != null && b != null && b - a > 0.3, by8 });
  renderLoop();
  if (loop.on) video.currentTime = loop.a;
}
$("#btn-a").addEventListener("click", () => setLoop(video.currentTime, loop.b));
$("#btn-b").addEventListener("click", () => setLoop(loop.a ?? 0, video.currentTime));
$("#btn-loop").addEventListener("click", () => {
  if (loop.a == null || loop.b == null) return;
  loop.on = !loop.on;
  loop.by8 = false;
  renderLoop();
});
function checkLoop() {
  if (loop.on && !video.paused && (video.currentTime >= loop.b || video.currentTime < loop.a - 0.5)) video.currentTime = loop.a;
}

// Repères
let pendingMark = 0;
$("#btn-mark").addEventListener("click", () => {
  pendingMark = video.currentTime;
  $("#mark-form").hidden = false;
  $("#mark-label").value = "";
  $("#mark-label").placeholder = `Passe à ${fmtTime(pendingMark)}`;
  $("#mark-label").focus();
});
$("#mark-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  current.marks.push({ t: Math.round(pendingMark * 10) / 10, label: $("#mark-label").value.trim() || `Passe à ${fmtTime(pendingMark)}` });
  current.marks.sort((a, b) => a.t - b.t);
  $("#mark-form").hidden = true;
  await save();
  renderMarks();
});
function renderMarks() {
  $("#marks").innerHTML = current.marks.map((k, i) => `
    <li>
      <button class="time" data-go="${i}">${fmtTime(k.t)}</button>
      <span class="ellipsis">${esc(k.label)}</span>
      <button class="icon small" data-loop="${i}" title="Boucler ce passage">↻</button>
      <button class="icon small" data-del="${i}" title="Supprimer">×</button>
    </li>`).join("");
  $("#marks-empty").hidden = current.marks.length > 0;
  renderTicks();
}
$("#marks").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.go) { video.currentTime = current.marks[+b.dataset.go].t; video.play(); }
  if (b.dataset.loop) {
    const i = +b.dataset.loop, next = current.marks[i + 1];
    setLoop(current.marks[i].t, next ? next.t : video.duration);
    video.play();
  }
  if (b.dataset.del) { current.marks.splice(+b.dataset.del, 1); await save(); renderMarks(); }
});

// Notes
$("#notes").addEventListener("input", () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { current.notes = $("#notes").value; save(); }, 400);
});

// État et révision espacée : Difficile → demain, Ça va → intervalle doublé, Facile → triplé.
function renderStatus() {
  $$("#status button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.status === current.status));
  const r = current.review;
  $("#review-info").textContent = r.last
    ? `Révisée ${r.count} fois, dernière le ${fmtDate(r.last)}. Prochaine : ${r.due <= today() ? "aujourd'hui" : `le ${fmtDate(r.due)}`}.`
    : "Pas encore révisée.";
}
$$("#status button").forEach((b) => b.addEventListener("click", async () => {
  current.status = b.dataset.status; await save(); renderStatus();
}));
$$("[data-review]").forEach((b) => b.addEventListener("click", async () => {
  const r = current.review, kind = b.dataset.review;
  r.interval = kind === "hard" ? 1 : kind === "ok" ? Math.max(2, r.interval * 2) : Math.max(4, r.interval * 3);
  r.count++; r.last = today(); r.due = addDays(r.last, r.interval);
  if (kind === "easy" && current.status === "a-travailler") current.status = "en-cours";
  await save(); renderStatus();
}));

// ---------- Barre de défilement ----------

const scrub = $("#scrub");
let dragging = false;
scrub.addEventListener("pointerdown", () => (dragging = true));
window.addEventListener("pointerup", () => (dragging = false));
scrub.addEventListener("input", () => {
  const t = +scrub.value;
  if (video.fastSeek && dragging) video.fastSeek(t); else video.currentTime = t;
  $("#t-cur").textContent = fmtTime(t);
});
video.addEventListener("loadedmetadata", () => {
  scrub.max = video.duration || 1;
  $("#t-dur").textContent = fmtTime(video.duration);
  renderTicks(); renderCounts();
});
const pct = (t) => `${(100 * t) / (video.duration || 1)}%`;

function renderTicks() {
  if (!current || !video.duration) return;
  $("#scrub-ticks").innerHTML = current.marks.map((k) => `<i style="left:${pct(k.t)}"></i>`).join("");
  $("#scrub-bands").innerHTML = blocks().map((b) =>
    `<i class="${b.n % 2 ? "odd" : ""}" style="left:${pct(b.start)};width:${pct(b.end - b.start)}"></i>`).join("");
}
function renderLoopBand() {
  const band = $("#scrub-loop");
  band.hidden = !loop.on;
  if (loop.on) Object.assign(band.style, { left: pct(loop.a), width: pct(loop.b - loop.a) });
}

// ---------- Comptes de 8 ----------
// Une « section » commence à un « 1 » posé par l'utilisateur, avec son tempo ; elle dure jusqu'à la section suivante.

const LATENCY = 0.12; // temps de réaction moyen quand on appuie en rythme (en secondes réelles)
const beatLen = (a) => 60 / a.bpm;
const anchors = () => (current?.counts?.anchors || []).slice().sort((x, y) => x.t - y.t);

function blocks() {
  const list = anchors(), out = [];
  list.forEach((a, i) => {
    const end = i + 1 < list.length ? list[i + 1].t : video.duration || a.t;
    const len = 8 * beatLen(a);
    for (let s = a.t; s < end - beatLen(a) / 2; s += len) out.push({ start: s, end: Math.min(s + len, end), n: out.length + 1, anchor: a });
  });
  return out;
}
const blockAt = (t) => { const b = blocks(); for (let i = b.length - 1; i >= 0; i--) if (t >= b[i].start - 0.02) return b[i]; return null; };
function countAt(t) {
  const b = blockAt(t);
  if (!b || t > b.end + 0.02) return null;
  return { count: Math.min(8, Math.floor((t - b.start) / beatLen(b.anchor) + 0.02) + 1), block: b };
}
function anchorAt(t) { const list = anchors(); for (let i = list.length - 1; i >= 0; i--) if (t >= list[i].t - 0.3) return list[i]; return list[0]; }

// Pose (ou recale) un « 1 ». Un « 1 » posé à moins de 4 temps d'une section existante la recale au lieu d'en créer une.
async function placeOne(t, bpm) {
  const c = current.counts;
  bpm ||= anchorAt(t)?.bpm || c.bpm || 120;
  if (c.bpm && Math.abs(bpm - c.bpm) < 0.5) { // aligner sur la grille détectée
    const p = 60 / c.bpm, g = c.offset + Math.round((t - c.offset) / p) * p;
    if (Math.abs(g - t) < p / 3) t = g;
  }
  t = Math.max(0, Math.round(t * 1000) / 1000);
  const near = c.anchors.find((a) => Math.abs(a.t - t) < 4 * beatLen(a));
  if (near) Object.assign(near, { t, bpm }); else c.anchors.push({ t, bpm });
  await save();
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
    const n = list.length, idx = list.map((t, i) => Math.round((t - list[0]) / median));
    const mx = idx.reduce((s, v) => s + v, 0) / n, my = list.reduce((s, v) => s + v, 0) / n;
    const slope = idx.reduce((s, v, i) => s + (v - mx) * (list[i] - my), 0) / idx.reduce((s, v) => s + (v - mx) ** 2, 0) || median;
    await placeOne(my - slope * mx, Math.round((60 / slope) * 10) / 10);
  }, 1500);
});

$$("[data-bpm]").forEach((b) => b.addEventListener("click", async () => {
  const a = anchorAt(video.currentTime);
  if (!a) return;
  a.bpm = Math.round((a.bpm + +b.dataset.bpm) * 10) / 10;
  await save(); renderCounts();
}));
$$("[data-nudge]").forEach((b) => b.addEventListener("click", async () => {
  const a = anchorAt(video.currentTime);
  if (!a) return;
  a.t = Math.max(0, Math.round((a.t + +b.dataset.nudge) * 1000) / 1000);
  await save(); renderCounts();
}));

function jumpBlock(dir) {
  const list = blocks(), cur = blockAt(video.currentTime);
  if (!list.length) return;
  let i = cur ? cur.n - 1 : -1;
  if (dir < 0 && cur && video.currentTime - cur.start > 0.6) i += 1; // d'abord revenir au début du bloc en cours
  const target = list[Math.min(list.length - 1, Math.max(0, i + dir))];
  if (loop.by8) setLoop(target.start, target.end, true);
  else video.currentTime = target.start;
}
$("#btn-prev8").addEventListener("click", () => jumpBlock(-1));
$("#btn-next8").addEventListener("click", () => jumpBlock(1));
$("#btn-loop8").addEventListener("click", () => {
  if (loop.by8) { setLoop(null, null); return; }
  const b = blockAt(video.currentTime) || blocks()[0];
  if (b) { setLoop(b.start, b.end, true); video.play(); }
});
$("#blocks").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-block]");
  if (!chip) return;
  const b = blocks()[+chip.dataset.block];
  if (loop.by8) setLoop(b.start, b.end, true); else video.currentTime = b.start;
});
$("#sections").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const list = anchors(), a = list[+(b.dataset.go ?? b.dataset.del)];
  if (b.dataset.go) video.currentTime = a.t;
  if (b.dataset.del) { current.counts.anchors.splice(current.counts.anchors.indexOf(a), 1); await save(); renderCounts(); }
});

function renderCounts() {
  if (!current) return;
  const c = current.counts, list = anchors(), bl = blocks();
  $("#bpm-info").textContent = c.analysing ? "Analyse du rythme…" : c.bpm ? `Tempo détecté : ${Math.round(c.bpm)} BPM` : "";
  $("#counts-tools").hidden = list.length === 0;
  $("#count-overlay").hidden = list.length === 0;
  $("#counts-help").textContent = list.length ? "" :
    "Lancez la vidéo et appuyez sur « Le 1 est ici » quand le prof dit « un » (ou tapez chaque temps). La vidéo est alors découpée en blocs de 8 temps.";
  const a = anchorAt(video.currentTime);
  $("#bpm-val").textContent = a ? `${Math.round(a.bpm)} BPM` : "";
  $("#blocks").innerHTML = bl.map((b, i) => `<button class="chip" data-block="${i}">${b.n}</button>`).join("");
  $("#sections").innerHTML = list.length > 1 || (list[0] && list[0].t > 1) ? list.map((s, i) => `
    <li><button class="time" data-go="${i}">${fmtTime(s.t)}</button><span>« 1 » · ${Math.round(s.bpm)} BPM</span>
    <button class="icon small" data-del="${i}" title="Supprimer cette section">×</button></li>`).join("") : "";
  $("#count-dots").innerHTML = "<i></i>".repeat(8);
  lastShown = {};
  renderTicks(); renderLoopBand();
}

async function analyseTempo(meta, blob) {
  if (!blob || meta.counts.analysing) return;
  meta.counts.analysing = true;
  renderCounts();
  try {
    const r = await detectTempo(blob);
    Object.assign(meta.counts, { bpm: r.bpm, offset: r.offset, confidence: r.confidence });
  } catch (err) {
    console.warn("Analyse du rythme impossible", err);
  }
  delete meta.counts.analysing;
  await save(meta);
  if (current && current.id === meta.id) renderCounts();
}

// ---------- Boucle d'affichage (position, compte en cours, boucle A-B) ----------

let lastShown = {};
(function tick() {
  if (!$("#player").hidden && current) {
    checkLoop();
    const t = video.currentTime;
    if (!dragging) scrub.value = t;
    const label = fmtTime(t);
    if (lastShown.label !== label) { $("#t-cur").textContent = label; lastShown.label = label; }
    const c = countAt(t);
    const key = c ? `${c.block.n}-${c.count}` : "";
    if (key !== lastShown.count) {
      lastShown.count = key;
      $("#count-overlay").classList.toggle("off", !c);
      $("#count-num").textContent = c ? c.count : "";
      $$("#count-dots i").forEach((d, i) => d.classList.toggle("on", !!c && i < c.count));
      $$("#blocks .chip").forEach((ch) => ch.setAttribute("aria-pressed", !!c && +ch.dataset.block === c.block.n - 1));
      const a = anchorAt(t);
      $("#bpm-val").textContent = a ? `${Math.round(a.bpm)} BPM` : "";
    }
  }
  requestAnimationFrame(tick);
})();

// Écran allumé pendant la lecture
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) wakeLock = await navigator.wakeLock.request("screen");
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}

// Raccourcis clavier (PC)
document.addEventListener("keydown", (e) => {
  if ($("#player").hidden || e.target.closest("input, textarea, select, dialog")) return;
  const keys = {
    " ": togglePlay, ArrowLeft: () => seek(e.shiftKey ? -5 : -1), ArrowRight: () => seek(e.shiftKey ? 5 : 1),
    m: () => $("#btn-mirror").click(), u: () => $("#btn-one").click(), t: () => $("#btn-tap").click(),
    ArrowUp: () => jumpBlock(1), ArrowDown: () => jumpBlock(-1), a: () => $("#btn-a").click(), b: () => $("#btn-b").click(), l: () => $("#btn-loop").click(),
  };
  if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
});

// ---------- Fiche ----------

const dlg = $("#edit"), form = $("#edit-form");
form.elements.style.innerHTML = STYLES.map((s) => `<option>${s}</option>`).join("");
form.elements.level.innerHTML = `<option value="">—</option>` + LEVELS.map((l) => `<option>${l}</option>`).join("");

$("#btn-edit").addEventListener("click", () => {
  const f = form.elements;
  f.title.value = current.title; f.title.placeholder = displayTitle({ ...current, title: "" }); f.style.value = current.style; f.level.value = current.level;
  f.date.value = current.date; f.tags.value = current.tags.join(", ");
  $("#edit-file").textContent = current.fileName;
  dlg.showModal();
});
dlg.addEventListener("close", async () => {
  if (dlg.returnValue !== "save") return;
  const f = form.elements;
  Object.assign(current, {
    title: f.title.value.trim(), style: f.style.value, level: f.level.value, date: f.date.value,
    tags: f.tags.value.split(",").map((t) => t.trim()).filter(Boolean),
  });
  await save();
  $("#p-title").textContent = displayTitle(current);
});
$("#btn-delete").addEventListener("click", async () => {
  if (!confirm(`Supprimer « ${displayTitle(current)} » de l'appli ? Le fichier d'origine n'est pas touché, mais les repères et notes sont perdus.`)) return;
  await removeVideo(current.id);
  dlg.close();
  location.hash = "";
});

// ---------- Menu : export / import des notes ----------

$("#btn-menu").addEventListener("click", async () => {
  const menu = $("#menu");
  menu.hidden = !menu.hidden;
  if (!menu.hidden && navigator.storage?.estimate) {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    const persisted = await navigator.storage.persisted?.();
    $("#storage-info").textContent = `Espace utilisé : ${(usage / 1e6).toFixed(0)} Mo sur ${(quota / 1e9).toFixed(1)} Go disponibles.` +
      (persisted ? " Stockage protégé." : " Stockage non protégé : le navigateur peut l'effacer s'il manque de place.");
  }
});
$("#menu").addEventListener("click", (e) => {
  const action = e.target.dataset.action;
  if (action === "export") exportData();
  if (action === "import-data") $("#data-input").click();
  if (action === "import-folder") $("#folder-input").click();
});

async function exportData() {
  const data = { app: "danse-revisions", version: 1, exportedAt: new Date().toISOString(), videos: (await allMeta()).map(({ hasVideo, ...m }) => m) };
  const file = new File([JSON.stringify(data, null, 1)], `danse-revisions-${today()}.json`, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ files: [file], title: "Mes notes de danse" }); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Fusion : pour chaque vidéo, la fiche modifiée le plus récemment l'emporte.
$("#data-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== "danse-revisions" || !Array.isArray(data.videos)) throw new Error("format");
    let updated = 0;
    for (const v of data.videos) {
      const existing = await getMeta(v.id);
      if (existing && (existing.updatedAt || "") >= (v.updatedAt || "")) continue;
      await putMeta({ ...v, thumb: existing?.thumb || v.thumb || "", hasVideo: !!existing?.hasVideo });
      updated++;
    }
    alert(`${updated} fiche${updated > 1 ? "s" : ""} mise${updated > 1 ? "s" : ""} à jour.`);
    refresh();
  } catch {
    alert("Ce fichier n'est pas un export de Révisions danse.");
  }
});

// ---------- Démarrage ----------

if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js");
route();
