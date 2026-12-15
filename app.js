import { allMeta, getMeta, putMeta, getBlob, blobKeys, putBlob, removeVideo, newMeta, videoId, getSetting, setSetting } from "./db.js";
import { detectTempo } from "./tempo.js";
import { detectChapters } from "./chapters.js";

const STYLES = ["Bachata", "Kizomba", "Salsa", "Autre"];
const LEVELS = ["Débutant", "Inter", "Avancé", "Stage"];
const NO_LEVEL = "__aucun";
const STATUSES = { "a-travailler": "À travailler", "en-cours": "En cours", "acquise": "Acquise" };
const STATUS_ORDER = Object.keys(STATUSES);
const SPEEDS = [1, 0.75, 0.5];

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Dates au format AAAA-MM-JJ, en heure locale (pas UTC : après minuit en France, on est déjà le lendemain).
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => isoLocal(new Date());
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoLocal(d); };
const asDate = (iso) => new Date(iso + "T12:00:00");
const fmtDate = (iso) => iso ? asDate(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "";
const fmtTime = (t) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, "0")}`; };
const fmtMinutes = (t) => t < 60 ? `${Math.round(t)} s` : `${Math.round(t / 60)} min`;
const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
// « Mar. 1 déc. », avec l'année si ce n'est pas l'année en cours.
const fmtDay = (iso) => cap(asDate(iso).toLocaleDateString("fr-FR", {
  weekday: "short", day: "numeric", month: "short", ...(iso.slice(0, 4) !== today().slice(0, 4) && { year: "numeric" }),
}));
const isDue = (m) => !m.review.last || m.review.due <= today();
const levelOf = (m) => m.level || NO_LEVEL;
const levelName = (l) => (l === NO_LEVEL || !l ? "Niveau à préciser" : l);

let metas = [];
const filters = { q: "", due: false, level: "" };

// ---------- Cours : les vidéos d'une même date et d'un même niveau ----------

const courseKey = (m) => (m.date ? `${m.date}|${m.style}|${levelOf(m)}` : `id:${m.id}`);
const byPart = (a, b) => (a.part || 0) - (b.part || 0) || a.fileName.localeCompare(b.fileName);

function groupCourses(list) {
  const map = new Map();
  for (const m of list) {
    const k = courseKey(m);
    if (!map.has(k)) map.set(k, { key: k, date: m.date, style: m.style, level: levelOf(m), videos: [] });
    map.get(k).videos.push(m);
  }
  const out = [...map.values()];
  for (const c of out) {
    c.videos.sort(byPart);
    c.title = c.date ? fmtDay(c.date) : c.videos[0].title || c.videos[0].fileName;
    c.duration = c.videos.reduce((s, v) => s + (v.duration || 0), 0);
    c.due = c.videos.some(isDue);
    c.status = STATUS_ORDER[Math.min(...c.videos.map((v) => STATUS_ORDER.indexOf(v.status)).filter((i) => i >= 0), 2)];
    c.review = c.videos.map((v) => v.review).sort((a, b) => (b.last || "").localeCompare(a.last || "") || b.count - a.count)[0];
    c.chapters = c.videos.reduce((s, v) => s + v.marks.length, 0);
  }
  return out.sort((a, b) => (b.date || "").localeCompare(a.date || "") || a.key.localeCompare(b.key));
}
const videoLabel = (course, m) => m.title || (course.videos.length > 1 ? `Vidéo ${course.videos.indexOf(m) + 1}` : "Vidéo");

// ---------- Bibliothèque ----------

let lostIds = new Set(); // fiches dont le fichier vidéo n'est plus dans le stockage du navigateur

async function refresh() {
  metas = await allMeta();
  const stored = new Set(await blobKeys());
  lostIds = new Set(metas.filter((m) => m.hasVideo && !stored.has(m.id)).map((m) => m.id));
  renderLibrary();
}

function renderLibrary() {
  const present = metas.filter((m) => m.hasVideo);
  const all = groupCourses(present);

  // Onglets de niveau
  const levels = [...LEVELS, NO_LEVEL].filter((l) => all.some((c) => c.level === l));
  if (filters.level && !levels.includes(filters.level)) filters.level = "";
  const tab = (value, text, n) => `<button role="tab" data-level="${esc(value)}" aria-selected="${filters.level === value}">${esc(text)} <small>${n}</small></button>`;
  $("#level-tabs").innerHTML = levels.length < 2 ? "" :
    tab("", "Tous", all.length) + levels.map((l) => tab(l, l === NO_LEVEL ? "À préciser" : l, all.filter((c) => c.level === l).length)).join("");
  $("#level-tabs").hidden = levels.length < 2;

  const inLevel = all.filter((c) => !filters.level || c.level === filters.level);
  const due = inLevel.filter((c) => c.due);
  $("#due-card").hidden = !due.length && !filters.due;
  $("#due-card").setAttribute("aria-pressed", filters.due);
  $("#due-card").innerHTML = filters.due
    ? `<b>À réviser aujourd'hui</b><span>Afficher tous les cours</span>`
    : `<b>${due.length} cours à réviser aujourd'hui</b><span>Voir la liste ›</span>`;

  const q = filters.q.trim().toLowerCase();
  const shown = inLevel
    .filter((c) => !filters.due || c.due)
    .filter((c) => !q || [c.title, fmtDate(c.date), levelName(c.level), c.style, ...c.videos.flatMap((m) =>
      [m.title, m.notes, m.fileName, ...m.tags, ...m.marks.map((k) => k.label)])].join(" ").toLowerCase().includes(q));

  // Regroupement par mois
  const months = new Map();
  for (const c of shown) {
    const k = c.date ? c.date.slice(0, 7) : "";
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(c);
  }
  $("#courses").innerHTML = [...months].map(([k, list]) => `
    <h3 class="month">${k ? cap(asDate(k + "-15").toLocaleDateString("fr-FR", { month: "long", year: "numeric" })) : "Sans date"}</h3>
    <ul class="list">${list.map(courseCard).join("")}</ul>`).join("");

  $("#no-result").hidden = !present.length || shown.length > 0;
  $("#empty").hidden = present.length > 0;
  $(".filters").hidden = present.length === 0;
  const missing = metas.length - present.length;
  $("#missing").hidden = missing === 0;
  $("#missing").textContent = `${missing} fiche${missing > 1 ? "s" : ""} importée${missing > 1 ? "s" : ""} sans sa vidéo sur cet appareil : ajoutez les fichiers correspondants avec « + Vidéos ».`;
}

function courseCard(c) {
  const first = c.videos.find((v) => v.thumb) || c.videos[0];
  const n = c.videos.length;
  return `
    <li><a class="card" href="#/v/${encodeURIComponent(c.videos[0].id)}">
      <div class="thumb">${first.thumb ? `<img src="${first.thumb}" alt="" loading="lazy">` : ""}${n > 1 ? `<span class="count">${n}</span>` : ""}</div>
      <div class="info">
        <strong class="ellipsis2">${esc(c.title)}</strong>
        <span class="muted small">${esc([c.level === NO_LEVEL ? "" : c.level, `${n} vidéo${n > 1 ? "s" : ""}`, c.duration ? fmtMinutes(c.duration) : ""].filter(Boolean).join(" · "))}</span>
        <span class="badges">
          ${c.videos.some((v) => lostIds.has(v.id)) ? `<span class="badge lost">Vidéo absente</span>` : ""}
          ${c.level === NO_LEVEL ? `<span class="badge warn">Niveau ?</span>` : ""}
          ${c.due ? `<span class="badge due">${c.review?.last ? "À réviser" : "Nouveau"}</span>` : ""}
          ${c.review?.last || c.status !== "a-travailler" ? `<span class="badge st-${c.status}">${STATUSES[c.status]}</span>` : ""}
          ${c.chapters ? `<span class="badge">${c.chapters} chapitre${c.chapters > 1 ? "s" : ""}</span>` : ""}
        </span>
      </div>
    </a></li>`;
}

$("#level-tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-level]");
  if (!b) return;
  filters.level = b.dataset.level;
  renderLibrary();
});
$("#due-card").addEventListener("click", () => { filters.due = !filters.due; renderLibrary(); });
$("#search").addEventListener("input", (e) => { filters.q = e.target.value; renderLibrary(); });

// ---------- Import des vidéos ----------

$("#btn-import").addEventListener("click", () => $("#file-input").click());
$("#file-input").addEventListener("change", (e) => { importFiles([...e.target.files]); e.target.value = ""; });
$("#folder-input").addEventListener("change", (e) => { importFiles([...e.target.files]); e.target.value = ""; });

async function importFiles(all) {
  const files = all.filter((f) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name));
  $("#menu").hidden = true;
  const banner = $("#import-progress");
  banner.hidden = false;
  let added = 0, skipped = 0, failed = 0;
  const stored = new Set(await blobKeys());
  for (const [i, file] of files.entries()) {
    banner.textContent = `Import ${i + 1}/${files.length} : ${file.name}…`;
    try {
      const id = videoId(file);
      const existing = await getMeta(id);
      // Déjà là seulement si le fichier est bien stocké : si le navigateur l'a effacé, on le remet (notes conservées).
      if (existing && existing.hasVideo && stored.has(id)) { skipped++; continue; }
      await putBlob(id, file);
      const { thumb, duration } = await snapshot(file);
      const meta = existing ? { ...existing, hasVideo: true } : newMeta(file);
      if (thumb) { meta.thumb = thumb; meta.thumbV = 2; }
      meta.duration ||= duration;
      await putMeta(meta);
      added++;
    } catch (err) {
      console.error(err);
      failed++;
    }
  }
  banner.textContent = !files.length ? "Aucune vidéo trouvée." : !added && !failed ? "Rien de nouveau : toutes les vidéos sont déjà là." :
    [`${added} vidéo${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}`,
      skipped && `${skipped} déjà présente${skipped > 1 ? "s" : ""}`,
      failed && `${failed} en échec (espace plein ?)`].filter(Boolean).join(", ") + ".";
  setTimeout(() => (banner.hidden = true), 5000);
  if (navigator.storage?.persist) navigator.storage.persist();
  scheduleBackup();
  refresh();
}

// Vignette (au milieu de la vidéo : le début montre souvent le parquet) et durée.
function snapshot(blob, at = 0.5) {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(blob);
    let duration = 0;
    const done = (thumb = "") => { clearTimeout(timer); URL.revokeObjectURL(url); v.removeAttribute("src"); resolve({ thumb, duration }); };
    const timer = setTimeout(() => done(), 8000);
    v.muted = true; v.playsInline = true; v.preload = "auto";
    v.onloadedmetadata = () => { duration = v.duration || 0; v.currentTime = duration * at; };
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

// Dossier synchronisé (Chrome / Edge sur PC) : l'appli garde l'accès au dossier et importe les nouvelles vidéos en un clic.
const canPickFolder = "showDirectoryPicker" in window;
$('[data-action="pick-folder"]').hidden = !canPickFolder;

// Sauvegarde automatique des notes : un fichier JSON dans le dossier des vidéos (donc sur OneDrive), relu au lancement.
const NOTES_FILE = "danse-revisions-notes.json";
const RW = { mode: "readwrite" };
let folderDir = null, backupTimer;

async function writableDir(dir, ask) {
  return (await dir.queryPermission(RW)) === "granted" || (ask && (await dir.requestPermission(RW)) === "granted");
}

async function backupNotes(ask = false) {
  if (!folderDir) return false;
  try {
    if (!(await writableDir(folderDir, ask))) return false;
    const fh = await folderDir.getFileHandle(NOTES_FILE, { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(await exportPayload(), null, 1));
    await w.close();
    return true;
  } catch (err) { console.error(err); return false; }
}

function scheduleBackup() {
  if (!folderDir) return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => backupNotes(), 2000);
}

// Relit le fichier de notes du dossier et garde, pour chaque vidéo, la fiche la plus récente.
async function restoreNotes(dir) {
  try {
    const fh = await dir.getFileHandle(NOTES_FILE);
    return await mergeData(JSON.parse(await (await fh.getFile()).text()));
  } catch (err) {
    if (err.name !== "NotFoundError") console.error(err);
    return 0;
  }
}

function setFolder(dir) {
  folderDir = dir;
  $("#btn-sync").hidden = false;
  $("#btn-sync").title = `Importer les nouvelles vidéos de « ${dir.name} » et sauvegarder les notes`;
}

async function pickFolder() {
  try {
    const dir = await window.showDirectoryPicker({ id: "videos-danse", mode: "readwrite" });
    await setSetting("folder", dir);
    setFolder(dir);
    syncFolder(dir);
  } catch (err) { if (err.name !== "AbortError") console.error(err); }
}

async function syncFolder(dir) {
  dir ||= await getSetting("folder");
  if (!dir) return pickFolder();
  if (!(await writableDir(dir, true))) { toast("Accès au dossier refusé : les notes ne seront pas sauvegardées dedans."); return; }
  setFolder(dir);
  const restored = await restoreNotes(dir);
  const files = [];
  const walk = async (d) => {
    for await (const e of d.values()) {
      if (e.kind === "directory") await walk(e);
      else if (/\.(mp4|mov|m4v|webm)$/i.test(e.name)) files.push(await e.getFile());
    }
  };
  try { await walk(dir); } catch (err) { console.error(err); toast("Dossier introuvable : choisissez-le à nouveau (menu ⋯)."); return; }
  await importFiles(files);
  const saved = await backupNotes(true);
  toast([restored && `${restored} fiche${restored > 1 ? "s" : ""} reprise${restored > 1 ? "s" : ""} du dossier`, saved && "notes sauvegardées dans le dossier"].filter(Boolean).join(", ") || "Dossier synchronisé.");
}
$("#btn-sync").addEventListener("click", () => syncFolder());

// Au lancement : si l'accès au dossier est encore accordé, on reprend les notes du dossier sans rien demander.
if (canPickFolder) getSetting("folder").then(async (dir) => {
  if (!dir) return;
  setFolder(dir);
  if (await writableDir(dir, false)) { syncFolder(dir); return; }
  // Le navigateur redemande l'accès au dossier après chaque redémarrage : un seul appui suffit pour tout retrouver.
  const b = $("#folder-reconnect");
  b.textContent = `Reconnecter le dossier « ${dir.name} » : toucher pour retrouver les vidéos et les notes`;
  b.hidden = false;
  b.onclick = async () => { b.hidden = true; await syncFolder(dir); };
}).catch(() => {});

// ---------- Lecteur ----------

const video = $("#video");
let current = null, course = null, objectUrl = "";
const loop = { a: null, b: null, on: false, by8: false, label: "" };
let saveTimer;

async function openPlayer(id) {
  current = await getMeta(id);
  if (!current) { location.hash = ""; return; }
  metas = await allMeta();
  current = metas.find((m) => m.id === id);
  course = groupCourses(metas.filter((m) => m.hasVideo || m.id === id)).find((c) => c.videos.some((v) => v.id === id));
  const blob = await getBlob(id);
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = blob ? URL.createObjectURL(blob) : "";
  video.src = objectUrl;
  if (!blob) toast("Fichier vidéo absent de cet appareil : réimportez-le (menu ⋯), vos notes et repères sont conservés.");
  Object.assign(loop, { a: null, b: null, on: false, by8: false, label: "" });
  setSpeed(1);
  current.counts ||= { bpm: 0, offset: 0, confidence: 0, anchors: [] };
  current.chapters ||= { done: false };
  current.marks ||= [];
  applyMirror();
  renderHeader(); renderSiblings();
  $("#notes").value = current.notes;
  renderLoop(); renderMarks(); renderCourse(); renderCounts();
  show("player");
  analyse(current, blob);
}

function renderHeader() {
  $("#p-title").textContent = course.videos.length > 1 ? `${course.title} · ${videoLabel(course, current)}` : current.title || course.title;
  $("#p-sub").textContent = [course.style, levelName(course.level), current.duration ? fmtTime(current.duration) : ""].filter(Boolean).join(" · ");
}

function renderSiblings() {
  const list = course.videos;
  $("#siblings").hidden = list.length < 2;
  $("#siblings").innerHTML = list.map((m) => `
    <a href="#/v/${encodeURIComponent(m.id)}" class="sib" aria-current="${m.id === current.id}">
      <span class="sib-thumb">${m.thumb ? `<img src="${m.thumb}" alt="">` : ""}</span>
      <span><b>${esc(videoLabel(course, m))}</b><small>${m.duration ? fmtTime(m.duration) : ""}${m.marks.length ? ` · ${m.marks.length} ch.` : ""}</small></span>
    </a>`).join("");
}

function save(meta = current) {
  meta.updatedAt = new Date().toISOString();
  scheduleBackup();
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

// Onglets du lecteur
$(".ptabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (!b) return;
  $$(".ptabs [data-tab]").forEach((t) => t.setAttribute("aria-selected", t === b));
  $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
});

// Message bref en bas de l'écran
let toastTimer;
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2200);
}

// Lecture : un appui sur la vidéo = lecture / pause ; double appui à gauche / à droite = −5 s / +5 s.
const togglePlay = () => (video.paused ? video.play() : video.pause());
$("#btn-play").addEventListener("click", togglePlay);
let lastTap = 0, tapDelay;
$("#stage").addEventListener("click", (e) => {
  const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
  const now = Date.now();
  if (now - lastTap < 300) {
    clearTimeout(tapDelay);
    lastTap = 0;
    if (x < 0.4) { seek(-5); flash("−5 s", "left"); }
    else if (x > 0.6) { seek(5); flash("+5 s", "right"); }
    else togglePlay();
    return;
  }
  lastTap = now;
  tapDelay = setTimeout(togglePlay, 280);
});
function flash(text, side) {
  const el = $("#seek-flash");
  el.textContent = text;
  el.className = `seek-flash show ${side}`;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (el.className = "seek-flash"), 500);
}
video.addEventListener("play", () => { $("#btn-play").textContent = "❚❚"; $("#btn-play").ariaLabel = "Pause"; $("#play-hint").hidden = true; keepAwake(true); });
video.addEventListener("pause", () => { $("#btn-play").textContent = "▶"; $("#btn-play").ariaLabel = "Lecture"; $("#play-hint").hidden = false; keepAwake(false); });
video.addEventListener("loadeddata", async () => {
  if (!current) return;
  if (!current.thumb) { current.thumb = frame(video); current.duration ||= video.duration; await save(); }
});
const seek = (d) => { video.currentTime = Math.min(Math.max(0, video.currentTime + d), video.duration || 0); };

function setSpeed(r) {
  video.playbackRate = r;
  $("#btn-speed").textContent = `${String(r).replace(".", ",")}×`;
  $("#btn-speed").setAttribute("aria-pressed", r !== 1);
}
$("#btn-speed").addEventListener("click", () => {
  const r = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length] ?? 1;
  setSpeed(r);
  toast(`Vitesse ${String(r).replace(".", ",")}×`);
});

// Miroir retenu pour chaque vidéo. Par défaut : vidéo en portrait (démo filmée de face) → miroir ; en paysage (souvent filmée de dos) → normal.
function applyMirror() {
  const on = current.mirror ?? (video.videoWidth ? video.videoHeight > video.videoWidth : false);
  video.classList.toggle("mirror", on);
  $("#btn-mirror").setAttribute("aria-pressed", on);
}
$("#btn-mirror").addEventListener("click", async () => {
  current.mirror = !video.classList.contains("mirror");
  applyMirror();
  await save();
});

// Boucle A-B (dans l'onglet Chapitres) et boucle du chapitre en cours (barre du lecteur)
function renderLoop() {
  $("#btn-a").textContent = loop.a == null ? "A" : `A ${fmtTime(loop.a)}`;
  $("#btn-b").textContent = loop.b == null ? "B" : `B ${fmtTime(loop.b)}`;
  $("#btn-loop").setAttribute("aria-pressed", loop.on && !loop.by8 && !loop.label);
  $("#btn-loop8").setAttribute("aria-pressed", loop.on && loop.by8);
  $("#btn-loopbar").setAttribute("aria-pressed", loop.on);
  renderLoopBand();
}
function setLoop(a, b, opts = {}) {
  if (a != null && b != null && b < a) [a, b] = [b, a];
  Object.assign(loop, { a, b, on: a != null && b != null && b - a > 0.3, by8: !!opts.by8, label: opts.label || "" });
  renderLoop();
  if (loop.on) video.currentTime = loop.a;
}
$("#btn-a").addEventListener("click", () => setLoop(video.currentTime, loop.b));
$("#btn-b").addEventListener("click", () => setLoop(loop.a ?? 0, video.currentTime));
$("#btn-loop").addEventListener("click", () => {
  if (loop.a == null || loop.b == null) { toast("Posez d'abord A et B"); return; }
  if (loop.on) { loop.on = false; renderLoop(); return; }
  setLoop(loop.a, loop.b);
});
$("#btn-loopbar").addEventListener("click", () => {
  if (loop.on) { loop.on = false; renderLoop(); toast("Boucle arrêtée"); return; }
  const ch = chapterAt(video.currentTime);
  if (ch) { setLoop(ch.start, ch.end, { label: ch.label }); toast(`Boucle : ${ch.label}`); }
  else { setLoop(0, video.duration, { label: "Toute la vidéo" }); toast("Boucle sur toute la vidéo"); }
  video.play();
});
function checkLoop() {
  if (loop.on && !video.paused && (video.currentTime >= loop.b || video.currentTime < loop.a - 0.5)) video.currentTime = loop.a;
}

// ---------- Chapitres ----------
// Un chapitre commence à son repère et dure jusqu'au suivant. Les chapitres trouvés automatiquement sont marqués « auto ».

const sortedMarks = () => current.marks.slice().sort((a, b) => a.t - b.t);
function chapterAt(t) {
  const list = sortedMarks();
  if (!list.length) return null;
  let i = list.length - 1;
  while (i >= 0 && t < list[i].t - 0.3) i--;
  if (i < 0) return { start: 0, end: list[0].t, label: "Début" };
  return { start: list[i].t, end: list[i + 1]?.t ?? video.duration, label: list[i].label, i };
}

$("#btn-mark").addEventListener("click", async () => {
  const t = Math.round(video.currentTime * 10) / 10;
  const label = prompt("Nom du chapitre (ex. « Démo lente », « Passe du dip »)", `Chapitre à ${fmtTime(t)}`);
  if (label == null) return;
  if (!current.marks.length && t > 1) current.marks.push({ t: 0, label: "Début" });
  current.marks.push({ t, label: label.trim() || `Chapitre à ${fmtTime(t)}` });
  current.marks.sort((a, b) => a.t - b.t);
  await save();
  renderMarks();
});

function renderMarks() {
  const list = sortedMarks();
  current.marks = list;
  $("#marks").innerHTML = list.map((k, i) => `
    <li>
      <button class="time" data-go="${i}">${fmtTime(k.t)}</button>
      <button class="label-btn ellipsis" data-rename="${i}" title="Renommer">${esc(k.label)}${k.auto ? ` <small class="muted">auto</small>` : ""}</button>
      <button class="icon small" data-loop="${i}" title="Boucler ce chapitre">↻</button>
      <button class="icon small" data-del="${i}" title="Supprimer">×</button>
    </li>`).join("");
  const c = current.chapters;
  $("#marks-info").textContent = running.chapters.has(current.id) ? "Recherche des chapitres… (quelques secondes)" :
    !list.length ? (c.done ? "Une seule partie trouvée. Ajoutez un chapitre au début de chaque passe pour y revenir d'un geste." :
      "Ajoutez un chapitre au début de chaque passe pour y revenir d'un geste.") :
    list.some((k) => k.auto) ? "Chapitres trouvés automatiquement : appuyez sur un nom pour le renommer." : "";
  $("#chapter-chip").hidden = !list.length;
  renderTicks();
  if (course) renderSiblings();
}
$("#marks").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const list = current.marks;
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
    await save(); renderMarks();
  }
  if (b.dataset.del) {
    list.splice(+b.dataset.del, 1);
    if (list.length === 1 && list[0].t < 1) list.length = 0; // un seul chapitre « Début » n'a pas de sens
    await save(); renderMarks();
  }
});
$("#btn-redetect").addEventListener("click", async () => {
  if (running.chapters.has(current.id)) return;
  current.marks = current.marks.filter((k) => !k.auto);
  current.chapters.done = false;
  await save();
  renderMarks();
  analyse(current, await getBlob(current.id));
});

// Analyse en arrière-plan, une seule fois par vidéo : tempo, chapitres, vignette.
// Les résultats sont appliqués à la fiche la plus récente (l'utilisateur a pu la modifier entre-temps).
const running = { tempo: new Set(), chapters: new Set() };
async function patchMeta(id, fn) {
  const live = current?.id === id ? current : await getMeta(id);
  if (!live) return;
  fn(live);
  await save(live);
  if (current?.id === id && !$("#player").hidden) { renderCounts(); renderMarks(); }
}
async function analyse(meta, blob) {
  if (!blob) return;
  const id = meta.id;
  const needTempo = !meta.counts.bpm && !running.tempo.has(id);
  const needChapters = !meta.chapters.done && !running.chapters.has(id);
  if ((meta.thumbV || 0) < 2) snapshot(blob).then(({ thumb }) => thumb && patchMeta(id, (m) => { m.thumb = thumb; m.thumbV = 2; }));
  if (!needTempo && !needChapters) return;
  if (needTempo) running.tempo.add(id);
  if (needChapters) running.chapters.add(id);
  renderCounts(); renderMarks();
  let level = null;
  try {
    const r = await detectTempo(blob);
    level = r.level;
    running.tempo.delete(id);
    if (needTempo) await patchMeta(id, (m) => Object.assign(m.counts, { bpm: r.bpm, offset: r.offset, confidence: r.confidence }));
  } catch (err) { console.warn("Analyse du son impossible", err); }
  running.tempo.delete(id);
  if (needChapters) {
    let limits = [];
    try {
      const duration = meta.duration || (await snapshot(blob, 0)).duration;
      ({ limits } = await detectChapters(blob, duration, level));
    } catch (err) { console.warn("Chapitres non détectés", err); }
    running.chapters.delete(id);
    await patchMeta(id, (m) => {
      m.chapters = { done: true };
      if (limits.length && !m.marks.length) m.marks = [0, ...limits].map((t, i) => ({ t, label: `Partie ${i + 1}`, auto: true }));
    });
  }
  if (current?.id === id) { renderCounts(); renderMarks(); }
}

// Notes de la vidéo, enregistrées au fil de la frappe
$("#notes").addEventListener("input", () => {
  clearTimeout(saveTimer);
  const meta = current, text = $("#notes").value;
  saveTimer = setTimeout(() => { meta.notes = text; save(meta); }, 400);
});
// Écrit tout de suite les notes en cours de frappe si l'appli se ferme ou passe en arrière-plan.
function flushNotes() {
  if (!current || $("#notes").value === current.notes) return;
  clearTimeout(saveTimer);
  current.notes = $("#notes").value;
  save(current);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) flushNotes(); });
addEventListener("pagehide", flushNotes);

// ---------- Révision du cours ----------
// Le niveau, l'état et la révision espacée s'appliquent à toutes les vidéos du cours.

const levelSelect = $("#course-level");
levelSelect.innerHTML = `<option value="">À préciser</option>` + LEVELS.map((l) => `<option>${l}</option>`).join("");

function renderCourse() {
  levelSelect.value = course.level === NO_LEVEL ? "" : course.level;
  $$("#status button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.status === course.status));
  const r = course.review, n = course.videos.length;
  $("#review-info").textContent = (r?.last
    ? `Révisé ${r.count} fois, dernière le ${fmtDate(r.last)}. Prochaine révision : ${r.due <= today() ? "aujourd'hui" : `le ${fmtDate(r.due)}`}.`
    : "Pas encore révisé.") + (n > 1 ? ` S'applique aux ${n} vidéos du cours.` : "");
}
async function updateCourse(fn) {
  for (const m of course.videos) { fn(m); await save(m); }
  metas = await allMeta();
  const ids = course.videos.map((v) => v.id);
  current = metas.find((m) => m.id === current.id);
  course = groupCourses(metas.filter((m) => m.hasVideo)).find((c) => c.videos.some((v) => v.id === current.id)) ||
    { ...course, videos: metas.filter((m) => ids.includes(m.id)) };
  renderHeader(); renderSiblings(); renderCourse();
}
levelSelect.addEventListener("change", () => {
  const level = levelSelect.value;
  updateCourse((m) => (m.level = level));
  toast(level ? `Cours rangé en ${level}` : "Niveau retiré");
});
$$("#status button").forEach((b) => b.addEventListener("click", () => updateCourse((m) => (m.status = b.dataset.status))));
// Difficile → demain, Ça va → intervalle doublé, Facile → triplé.
$$("[data-review]").forEach((b) => b.addEventListener("click", () => {
  const kind = b.dataset.review, base = { ...(course.review || { interval: 0, count: 0 }) };
  const interval = kind === "hard" ? 1 : kind === "ok" ? Math.max(2, base.interval * 2) : Math.max(4, base.interval * 3);
  const review = { interval, count: (base.count || 0) + 1, last: today(), due: addDays(today(), interval) };
  updateCourse((m) => {
    m.review = { ...review };
    if (kind === "easy" && m.status === "a-travailler") m.status = "en-cours";
  });
  toast(`Prochaine révision ${interval === 1 ? "demain" : `dans ${interval} jours`}`);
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
  if (current) {
    applyMirror();
    if (!current.duration && video.duration) { current.duration = video.duration; save(); renderHeader(); }
  }
  renderTicks(); renderCounts();
});
const pct = (t) => `${(100 * t) / (video.duration || 1)}%`;

function renderTicks() {
  if (!current || !video.duration) return;
  $("#scrub-ticks").innerHTML = current.marks.filter((k) => k.t > 0.5).map((k) => `<i style="left:${pct(k.t)}"></i>`).join("");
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
  if (b.dataset.del) { current.counts.anchors.splice(current.counts.anchors.indexOf(a), 1); await save(); renderCounts(); }
});

function renderCounts() {
  if (!current) return;
  const c = current.counts, list = anchors(), bl = blocks();
  $("#bpm-info").textContent = c.bpm ? `· musique à ${Math.round(c.bpm)} BPM` : "";
  $("#counts-tools").hidden = list.length === 0;
  $("#count-overlay").hidden = list.length === 0;
  $("#counts-help").textContent = running.tempo.has(current.id) ? "Analyse du rythme…" : list.length
    ? "Le compte s'affiche sur la vidéo. Si les temps ne tombent pas juste, ouvrez « Ajuster la grille »."
    : "Lancez la vidéo et appuyez sur « Le 1 est ici » quand le prof dit « un » (ou tapez chaque temps). La vidéo est alors découpée en blocs de 8 temps.";
  const a = anchorAt(video.currentTime);
  $("#bpm-val").textContent = a ? `${Math.round(a.bpm)} BPM` : "";
  $("#blocks").innerHTML = bl.map((b, i) => `<button class="chip" data-block="${i}">${b.n}</button>`).join("");
  $("#sections").innerHTML = list.length > 1 || (list[0] && list[0].t > 1) ? list.map((s, i) => `
    <li><button class="time" data-go="${i}">${fmtTime(s.t)}</button><span>« 1 » à ${Math.round(s.bpm)} BPM</span>
    <button class="icon small" data-del="${i}" title="Supprimer ce « 1 »">×</button></li>`).join("") : "";
  $("#count-dots").innerHTML = "<i></i>".repeat(8);
  lastShown = {};
  renderTicks(); renderLoopBand();
}

// ---------- Boucle d'affichage (position, compte en cours, chapitre, boucle) ----------

let lastShown = {};
(function tick() {
  if (!$("#player").hidden && current) {
    checkLoop();
    const t = video.currentTime;
    if (!dragging) scrub.value = t;
    const label = fmtTime(t);
    if (lastShown.label !== label) { $("#t-cur").textContent = label; lastShown.label = label; }
    const ch = current.marks.length ? chapterAt(t) : null;
    const chKey = ch ? `${ch.start}-${ch.label}` : "";
    if (chKey !== lastShown.ch) {
      lastShown.ch = chKey;
      $("#chapter-chip").textContent = ch ? ch.label : "";
      $$("#marks li").forEach((li, i) => li.classList.toggle("now", !!ch && ch.i === i));
    }
    const c = countAt(t);
    const key = c ? `${c.block.n}-${c.count}` : "";
    if (key !== lastShown.count) {
      lastShown.count = key;
      $("#count-overlay").classList.toggle("off", !c);
      $("#count-num").textContent = c ? c.count : "";
      $$("#count-dots i").forEach((d, i) => d.classList.toggle("on", !!c && i < c.count));
      $$("#blocks .chip").forEach((chip) => chip.setAttribute("aria-pressed", !!c && +chip.dataset.block === c.block.n - 1));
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
    m: () => $("#btn-mirror").click(), u: () => $("#btn-one").click(), t: () => $("#btn-tap").click(), v: () => $("#btn-speed").click(),
    ArrowUp: () => jumpBlock(1), ArrowDown: () => jumpBlock(-1), a: () => $("#btn-a").click(), b: () => $("#btn-b").click(),
    l: () => $("#btn-loopbar").click(), c: () => $("#btn-mark").click(),
  };
  if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
});

// ---------- Fiche d'une vidéo ----------

const dlg = $("#edit"), form = $("#edit-form");
form.elements.style.innerHTML = STYLES.map((s) => `<option>${s}</option>`).join("");
form.elements.level.innerHTML = `<option value="">À préciser</option>` + LEVELS.map((l) => `<option>${l}</option>`).join("");

$("#btn-edit").addEventListener("click", () => {
  const f = form.elements;
  f.title.value = current.title; f.style.value = current.style; f.level.value = current.level;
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
  openPlayer(current.id); // le cours de la vidéo a pu changer (date, niveau)
});
$("#btn-delete").addEventListener("click", async () => {
  if (!confirm(`Supprimer cette vidéo de l'appli ? Le fichier d'origine n'est pas touché, mais ses chapitres et notes sont perdus.`)) return;
  await removeVideo(current.id);
  dlg.close();
  location.hash = "";
});

// ---------- Menu : dossier, export / import des notes ----------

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
  if (action === "pick-folder") { $("#menu").hidden = true; pickFolder(); }
  if (action === "export") exportData();
  if (action === "import-data") $("#data-input").click();
  if (action === "import-folder") $("#folder-input").click();
});

async function exportPayload() {
  return { app: "danse-revisions", version: 1, exportedAt: new Date().toISOString(), videos: (await allMeta()).map(({ hasVideo, ...m }) => m) };
}

async function exportData() {
  const data = await exportPayload();
  const file = new File([JSON.stringify(data, null, 1)], `danse-revisions-${today()}.json`, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ files: [file], title: "Mes notes de danse" }); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Fusion : pour chaque vidéo, la fiche modifiée le plus récemment l'emporte.
async function mergeData(data) {
  if (data.app !== "danse-revisions" || !Array.isArray(data.videos)) throw new Error("format");
  let updated = 0;
  for (const v of data.videos) {
    const existing = await getMeta(v.id);
    if (existing && (existing.updatedAt || "") >= (v.updatedAt || "")) continue;
    await putMeta({ ...v, thumb: existing?.thumb || v.thumb || "", hasVideo: !!existing?.hasVideo });
    updated++;
  }
  return updated;
}

$("#data-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const updated = await mergeData(JSON.parse(await file.text()));
    alert(`${updated} fiche${updated > 1 ? "s" : ""} mise${updated > 1 ? "s" : ""} à jour.`);
    refresh();
  } catch {
    alert("Ce fichier n'est pas un export de Révisions danse.");
  }
});

// ---------- Démarrage ----------

// Demande dès le démarrage que le navigateur ne purge pas les vidéos et les notes (sinon il peut le faire si l'espace manque).
navigator.storage?.persist?.().catch(() => {});
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
route();
