// Lecteur : ouverture d'une vidéo, lecture, vitesse, miroir, boucles, barre de défilement, raccourcis.

import { getBlob } from "./db.js";
import { state, load, courseOf, courseView, videosOf, videoLabel, momentOf } from "./model.js";
import { refresh } from "./library.js";
import { frame } from "./importer.js";
import { video, ps, loop, save, pct } from "./pstate.js";
import { renderMarks, chapterAt, analyse } from "./marks.js";
import { renderCounts, blocks, countAt, anchorAt, jumpBlock } from "./counts.js";
import { renderCourse } from "./review.js";
import { renderAngles, findAngles, applySwitch } from "./angles.js";
import { $, $$, esc, toast, fmtTime, danceName, levelName, SPEEDS } from "./util.js";

let objectUrl = "";

export async function openPlayer(id) {
  // Changement d'angle : on reprend au même instant de la démo, à la même vitesse, avec la même boucle.
  const sw = ps.pendingSwitch?.id === id ? ps.pendingSwitch : null;
  ps.pendingSwitch = null;
  await load();
  const v = state.videos.find((x) => x.id === id);
  if (!v) { location.hash = ""; return; }
  ps.current = v;
  refreshView();
  const blob = await getBlob(id);
  const oldUrl = objectUrl;
  objectUrl = blob ? URL.createObjectURL(blob) : "";
  if (sw) video.addEventListener("loadedmetadata", () => applySwitch(sw, setLoop), { once: true });
  video.src = objectUrl;
  if (oldUrl) URL.revokeObjectURL(oldUrl); // après avoir changé de source : l'ancienne n'est plus lue
  if (!blob) toast("Fichier vidéo absent de cet appareil : réimportez-le (menu ⋯), vos notes et repères sont conservés.");
  Object.assign(loop, { a: null, b: null, on: false, by8: false, label: "" });
  setSpeed(sw?.rate || 1);
  v.counts ||= { bpm: 0, offset: 0, confidence: 0, anchors: [] };
  v.chapters ||= { done: false };
  v.marks ||= [];
  v.tags ||= [];
  applyMirror();
  renderHeader(); renderSiblings();
  $("#notes").value = v.notes || "";
  renderLoop(); renderMarks(); renderCourse(); renderCounts(); renderAngles();
  show("player", { keepScroll: !!sw });
  analyse(v, blob);
  findAngles(v);
}

// Recalcule la vue du cours de la vidéo affichée (après un changement de niveau, de date…).
export function refreshView() {
  // La liste a pu être relue entre-temps (synchronisation du dossier) : on reprend la fiche à jour.
  const v = (ps.current = state.videos.find((x) => x.id === ps.current.id) || ps.current), c = courseOf(v);
  ps.view = c ? courseView(c, videosOf(c.id).filter((x) => x.hasVideo || x.id === v.id))
    : { course: null, title: v.title || v.fileName, videos: [v], dance: "", level: "" };
}

export function renderHeader() {
  const view = ps.view, v = ps.current;
  $("#p-title").textContent = view.videos.length > 1 ? `${view.title} · ${videoLabel(view, v)}` : v.title || view.title;
  $("#p-sub").textContent = [danceName(view.dance), levelName(view.level), v.duration ? fmtTime(v.duration) : ""].filter(Boolean).join(" · ");
}

export function renderSiblings() {
  const view = ps.view, list = view.videos;
  $("#siblings").hidden = list.length < 2;
  $("#siblings").innerHTML = list.map((m) => `
    <a href="#/v/${encodeURIComponent(m.id)}" class="sib" aria-current="${m.id === ps.current.id}">
      <span class="sib-thumb">${m.thumb ? `<img src="${m.thumb}" alt="">` : ""}</span>
      <span><b>${esc(videoLabel(view, m))}</b><small>${m.duration ? fmtTime(m.duration) : ""}${m.marks?.length ? ` · ${m.marks.length} ch.` : ""}${(momentOf(m)?.angles.length || 1) > 1 ? ` · <span class="sib-angles">🎥 ${momentOf(m).angles.length}</span>` : ""}</small></span>
    </a>`).join("");
}

export function show(view, { keepScroll = false } = {}) {
  $("#library").hidden = view !== "library";
  $("#player").hidden = view !== "player";
  if (view === "library") { video.pause(); refresh(); }
  if (!keepScroll) window.scrollTo(0, 0);
}

$("#btn-back").addEventListener("click", () => { location.hash = ""; });

// Onglets du lecteur
$(".ptabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (!b) return;
  $$(".ptabs [data-tab]").forEach((t) => t.setAttribute("aria-selected", t === b));
  $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
});

// ---------- Lecture ----------
// Un appui sur la vidéo = lecture / pause ; double appui à gauche / à droite = −5 s / +5 s.

const togglePlay = () => (video.paused ? video.play() : video.pause());
$("#btn-play").addEventListener("click", togglePlay);
let lastTap = 0, tapDelay;
$("#stage").addEventListener("click", (e) => {
  const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
  const t = Date.now();
  if (t - lastTap < 300) {
    clearTimeout(tapDelay);
    lastTap = 0;
    if (x < 0.4) { seek(-5); flash("−5 s", "left"); }
    else if (x > 0.6) { seek(5); flash("+5 s", "right"); }
    else togglePlay();
    return;
  }
  lastTap = t;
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
  const v = ps.current;
  if (v && !v.thumb) { v.thumb = frame(video); if (!v.duration && isFinite(video.duration)) v.duration = video.duration; await save(v); }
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
  const on = ps.current.mirror ?? (video.videoWidth ? video.videoHeight > video.videoWidth : false);
  video.classList.toggle("mirror", on);
  $("#btn-mirror").setAttribute("aria-pressed", on);
}
$("#btn-mirror").addEventListener("click", async () => {
  ps.current.mirror = !video.classList.contains("mirror");
  applyMirror();
  await save();
});

// ---------- Boucles ----------
// Boucle A-B (onglet Chapitres), boucle du chapitre en cours (barre du lecteur), boucle de 8 temps (onglet Comptes).

export function renderLoop() {
  $("#btn-a").textContent = loop.a == null ? "A" : `A ${fmtTime(loop.a)}`;
  $("#btn-b").textContent = loop.b == null ? "B" : `B ${fmtTime(loop.b)}`;
  $("#btn-loop").setAttribute("aria-pressed", loop.on && !loop.by8 && !loop.label);
  $("#btn-loop8").setAttribute("aria-pressed", loop.on && loop.by8);
  $("#btn-loopbar").setAttribute("aria-pressed", loop.on);
  renderLoopBand();
}
export function setLoop(a, b, opts = {}) {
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
// Durée inconnue (certains .webm) : on va à la fin pour la connaître, puis on revient où on était.
video.addEventListener("loadedmetadata", () => {
  if (isFinite(video.duration)) return;
  const back = video.currentTime;
  video.addEventListener("durationchange", function fix() {
    if (!isFinite(video.duration)) return;
    video.removeEventListener("durationchange", fix);
    if (video.currentTime > video.duration - 0.5) video.currentTime = back;
    scrub.max = video.duration; $("#t-dur").textContent = fmtTime(video.duration);
    const v = ps.current;
    if (v && (!v.duration || !isFinite(v.duration))) { v.duration = video.duration; save(v); renderHeader(); }
    renderTicks(); renderCounts();
  });
  video.currentTime = 1e9;
});
video.addEventListener("loadedmetadata", () => {
  scrub.max = isFinite(video.duration) ? video.duration : 1;
  $("#t-dur").textContent = fmtTime(video.duration);
  const v = ps.current;
  if (v) {
    applyMirror();
    if ((!v.duration || !isFinite(v.duration)) && isFinite(video.duration) && video.duration) { v.duration = video.duration; save(v); renderHeader(); }
  }
  renderTicks(); renderCounts();
});

export function renderTicks() {
  if (!ps.current || !video.duration) return;
  $("#scrub-ticks").innerHTML = ps.current.marks.filter((k) => k.t > 0.5).map((k) => `<i style="left:${pct(k.t)}"></i>`).join("");
  $("#scrub-bands").innerHTML = blocks().map((b) =>
    `<i class="${b.n % 2 ? "odd" : ""}" style="left:${pct(b.start)};width:${pct(b.end - b.start)}"></i>`).join("");
}
export function renderLoopBand() {
  const band = $("#scrub-loop");
  band.hidden = !loop.on;
  if (loop.on) Object.assign(band.style, { left: pct(loop.a), width: pct(loop.b - loop.a) });
}

// ---------- Boucle d'affichage (position, compte en cours, chapitre, boucle) ----------

(function tick() {
  const v = ps.current, shown = ps.lastShown;
  if (!$("#player").hidden && v) {
    checkLoop();
    const t = video.currentTime;
    if (!dragging) scrub.value = t;
    const label = fmtTime(t);
    if (shown.label !== label) { $("#t-cur").textContent = label; shown.label = label; }
    const ch = v.marks.length ? chapterAt(t) : null;
    const chKey = ch ? `${ch.start}-${ch.label}` : "";
    if (chKey !== shown.ch) {
      shown.ch = chKey;
      $("#chapter-chip").textContent = ch ? ch.label : "";
      $$("#marks li").forEach((li, i) => li.classList.toggle("now", !!ch && ch.i === i));
    }
    const c = countAt(t);
    const key = c ? `${c.block.n}-${c.count}` : "";
    if (key !== shown.count) {
      shown.count = key;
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

// ---------- Notes de la vidéo, enregistrées au fil de la frappe ----------

let saveTimer;
$("#notes").addEventListener("input", () => {
  clearTimeout(saveTimer);
  const v = ps.current, text = $("#notes").value;
  saveTimer = setTimeout(() => { v.notes = text; save(v); }, 400);
});
// Écrit tout de suite les notes en cours de frappe si l'appli se ferme ou passe en arrière-plan.
function flushNotes() {
  const v = ps.current;
  if (!v || $("#player").hidden || $("#notes").value === (v.notes || "")) return;
  clearTimeout(saveTimer);
  v.notes = $("#notes").value;
  save(v);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) flushNotes(); });
addEventListener("pagehide", flushNotes);
