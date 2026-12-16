// Modèle de données : cours, vidéos, moments, passes, enchaînements.
// Tout est gardé en mémoire dans `state` et écrit dans IndexedDB à chaque modification.

import { STORES, getAll, getOne, putOne, delOne, delBlob, getSetting, setSetting, parseFileName } from "./db.js";
import { DEFAULT_DANCE, NO_LEVEL, STATUS_ORDER, danceId, fmtDay, today, uid, now } from "./util.js";

export const state = { videos: [], courses: [], moments: [], passes: [], sequences: [], excluded: [], deleted: [], cloud: {}, dance: DEFAULT_DANCE };
const LISTS = { meta: "videos", courses: "courses", moments: "moments", passes: "passes", sequences: "sequences" };

// Prévenu à chaque enregistrement (sauvegarde automatique dans le dossier).
const listeners = [];
export const onSaved = (fn) => listeners.push(fn);

// Relit tout depuis la base. Les lectures sont faites l'une après l'autre : deux reprises des anciennes données
// lancées en même temps (bibliothèque + dossier au démarrage) créeraient des cours en double.
let loading = Promise.resolve();
export function load() {
  const run = async () => {
    const lists = await Promise.all(STORES.map(getAll));
    STORES.forEach((s, i) => (state[LISTS[s]] = lists[i]));
    state.excluded = (await getSetting("excluded")) || [];
    state.deleted = (await getSetting("deleted")) || [];
    state.cloud = (await getSetting("cloud")) || {};
    await migrate();
  };
  return (loading = loading.then(run, run));
}

function upsert(store, obj) {
  const list = state[LISTS[store]], i = list.findIndex((x) => x.id === obj.id);
  if (i < 0) list.push(obj); else list[i] = obj;
}

export async function saveRecord(store, obj) {
  obj.owner ||= "me";
  obj.updatedAt = now();
  upsert(store, obj);
  await putOne(store, obj);
  listeners.forEach((fn) => fn());
  return obj;
}
export const saveVideo = (v) => saveRecord("meta", v);
export const saveCourse = (c) => saveRecord("courses", c);
export const saveMoment = (m) => saveRecord("moments", m);

// Une suppression laisse une trace datée (« pierre tombale ») : la synchronisation la transmet aux autres appareils,
// sinon la fiche y serait gardée puis renvoyée ici. `extra` : le fichier Drive de la vidéo, à mettre à la corbeille.
async function removeRecord(store, id, extra = {}) {
  const list = state[LISTS[store]], i = list.findIndex((x) => x.id === id);
  if (i >= 0) list.splice(i, 1);
  await delOne(store, id);
  await addTombstones([{ store, id, at: now(), ...extra }]);
  listeners.forEach((fn) => fn());
}
const MAX_TOMBS = 3000;
async function addTombstones(list) {
  let changed = false;
  for (const t of list) {
    const mine = state.deleted.find((x) => x.store === t.store && x.id === t.id);
    if (mine && (mine.at || "") >= (t.at || "")) continue;
    if (mine) Object.assign(mine, t); else state.deleted.push({ ...t });
    changed = true;
  }
  if (!changed) return;
  if (state.deleted.length > MAX_TOMBS) state.deleted.sort((a, b) => (b.at || "").localeCompare(a.at || "")).length = MAX_TOMBS;
  await setSetting("deleted", state.deleted);
}
export const tombOf = (store, id) => state.deleted.find((x) => x.store === store && x.id === id);
export async function markTrashed(t) { t.trashed = true; await setSetting("deleted", state.deleted); }

// Réglages partagés entre appareils (dossier Drive de l'appli…).
export async function setCloud(patch) { Object.assign(state.cloud, patch); await setSetting("cloud", state.cloud); }

// Vidéo disponible : sur cet appareil, ou dans Google Drive (téléchargée à l'ouverture).
export const available = (v) => !!(v?.hasVideo || v?.drive?.id);

// ---------- Cours ----------

const sameLevel = (a, b) => (a || "") === (b || "");
const emptyReview = () => ({ due: "", interval: 0, count: 0, last: "" });

export function newCourse({ dance, date = "", level = "", title = "" }) {
  return {
    id: uid("c"), owner: "me", dance: danceId(dance), date, level, title,
    status: "a-travailler", review: emptyReview(), notes: "", addedAt: now(), updatedAt: now(),
  };
}

// Un cours = une danse, une date, un niveau. Une vidéo sans date forme un cours à elle seule.
export async function findOrCreateCourse(key) {
  const dance = danceId(key.dance);
  const found = key.date && state.courses.find((c) => c.dance === dance && c.date === key.date && sameLevel(c.level, key.level));
  return found || saveCourse(newCourse({ ...key, dance }));
}

export const courseOf = (v) => state.courses.find((c) => c.id === v?.courseId);
export const videosOf = (courseId) => state.videos.filter((v) => v.courseId === courseId).sort(byPart);
const byPart = (a, b) => (a.part || 0) - (b.part || 0) || a.fileName.localeCompare(b.fileName);
export const isDue = (c) => !c.review?.last || c.review.due <= today();

// Vue d'un cours pour l'affichage : titre, vidéos, durée, chapitres…
export function courseView(c, videos = videosOf(c.id)) {
  const first = videos[0];
  return {
    course: c, id: c.id, dance: c.dance, date: c.date, level: c.level || NO_LEVEL,
    status: c.status, review: c.review, videos,
    title: c.date ? fmtDay(c.date) : c.title || first?.title || first?.fileName || "Cours",
    duration: videos.reduce((s, v) => s + (isFinite(v.duration) ? v.duration || 0 : 0), 0),
    due: isDue(c),
    chapters: videos.reduce((s, v) => s + (v.marks?.length || 0), 0),
    angles: Math.max(1, ...videos.map((v) => momentOf(v)?.angles.length || 1)), // le plus d'angles d'une même démo
  };
}

export function courseViews({ dance, withVideoOnly = true } = {}) {
  return state.courses
    .filter((c) => !dance || c.dance === dance)
    .map((c) => courseView(c, videosOf(c.id).filter((v) => !withVideoOnly || available(v))))
    .filter((c) => c.videos.length)
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || a.title.localeCompare(b.title));
}

export const videoLabel = (view, v) => v.title || (view.videos.length > 1 ? `Vidéo ${view.videos.indexOf(v) + 1}` : "Vidéo");

// Change la danse, la date ou le niveau d'une vidéo : elle rejoint le cours correspondant.
// Si elle était seule dans son cours, c'est le cours lui-même qui change (son état et sa révision sont gardés).
export async function moveVideo(v, { dance, date, level }) {
  dance = danceId(dance);
  const old = courseOf(v);
  if (old && old.dance === dance && old.date === date && sameLevel(old.level, level)) return old;
  const alone = old && !state.videos.some((x) => x.courseId === old.id && x.id !== v.id);
  const target = date && state.courses.find((c) => c.id !== old?.id && c.dance === dance && c.date === date && sameLevel(c.level, level));
  if (alone && !target) {
    Object.assign(old, { dance, date, level });
    return saveCourse(old);
  }
  const c = target || (await saveCourse(newCourse({ dance, date, level, title: date ? "" : v.title || v.fileName })));
  v.courseId = c.id;
  const m = momentOf(v);
  if (m) { m.courseId = c.id; await saveMoment(m); }
  await saveVideo(v);
  if (alone) await removeRecord("courses", old.id);
  return c;
}

// Change la danse, la date ou le niveau d'un cours entier. S'il existe déjà un cours identique, les vidéos le rejoignent.
export async function updateCourseKey(c, { dance = c.dance, date = c.date, level = c.level }) {
  dance = danceId(dance);
  const target = date && state.courses.find((x) => x.id !== c.id && x.dance === dance && x.date === date && sameLevel(x.level, level));
  if (!target) { Object.assign(c, { dance, date, level }); return saveCourse(c); }
  for (const v of videosOf(c.id)) await moveVideo(v, { dance, date, level });
  return target;
}

// ---------- Moments (une démo, un ou plusieurs angles) ----------

export const momentOf = (v) => state.moments.find((m) => m.id === v?.momentId);

export async function createMoment(v) {
  return saveMoment({ id: uid("m"), owner: "me", courseId: v.courseId, title: "", angles: [{ videoId: v.id, offset: 0 }], addedAt: now() });
}

// Horloge d'un moment : temps du moment = temps de la vidéo + décalage de son angle.
export const angleOf = (v) => momentOf(v)?.angles.find((a) => a.videoId === v.id);
export const angleOffset = (v) => angleOf(v)?.offset || 0;
export const anglesOf = (v) => (momentOf(v)?.angles || [])
  .map((a) => ({ ...a, video: state.videos.find((x) => x.id === a.videoId) }))
  .filter((a) => a.video);

// Relie b à a comme un autre angle de la même démo. `offset` : instant de a (en s) où commence b.
// Les angles déjà reliés à b suivent. Les vidéos sans grille de comptes reçoivent celle d'un autre angle.
export async function linkAngles(a, b, offset) {
  const ma = momentOf(a), mb = momentOf(b);
  if (!ma || !mb) return;
  if (ma.id !== mb.id) {
    const delta = angleOffset(a) + offset - angleOffset(b);
    for (const ang of mb.angles) {
      ma.angles.push({ videoId: ang.videoId, offset: Math.round((ang.offset + delta) * 1000) / 1000 });
      const v = state.videos.find((x) => x.id === ang.videoId);
      if (v) { v.momentId = ma.id; await saveVideo(v); }
    }
    await removeRecord("moments", mb.id);
  } else {
    angleOf(b).offset = Math.round((angleOffset(a) + offset) * 1000) / 1000;
  }
  await saveMoment(ma);
  await shareCounts(ma);
  return ma;
}

// Le « 1 » posé sur un angle vaut pour les autres : on recopie la grille sur les angles qui n'en ont pas.
async function shareCounts(m) {
  const angles = m.angles.map((a) => ({ ...a, v: state.videos.find((x) => x.id === a.videoId) })).filter((a) => a.v);
  const src = angles.find((a) => a.v.counts?.anchors?.length);
  if (!src) return;
  for (const a of angles) {
    if (a === src || a.v.counts?.anchors?.length) continue;
    const shift = src.offset - a.offset;
    a.v.counts = { ...(a.v.counts || {}), bpm: a.v.counts?.bpm || src.v.counts.bpm, offset: a.v.counts?.offset || 0, confidence: a.v.counts?.confidence || 0,
      anchors: src.v.counts.anchors.map((x) => ({ ...x, t: Math.round((x.t + shift) * 1000) / 1000 })).filter((x) => x.t >= 0) };
    await saveVideo(a.v);
  }
}

// Après une modification de la grille sur un angle : les autres angles reçoivent la même grille, recalée sur leur décalage.
export async function shareCountsFrom(v) {
  const m = momentOf(v);
  if (!m || m.angles.length < 2) return;
  const from = angleOffset(v);
  for (const a of m.angles) {
    const o = state.videos.find((x) => x.id === a.videoId);
    if (!o || o.id === v.id) continue;
    const shift = from - a.offset;
    o.counts = { ...(o.counts || {}), bpm: o.counts?.bpm || v.counts.bpm, offset: o.counts?.offset || 0, confidence: o.counts?.confidence || 0,
      anchors: v.counts.anchors.map((x) => ({ ...x, t: Math.round((x.t + shift) * 1000) / 1000 })).filter((x) => x.t >= 0) };
    await saveVideo(o);
  }
}

// Sépare une vidéo de son moment : elle redevient une démo à elle seule.
export async function unlinkAngle(v) {
  const m = momentOf(v);
  if (!m || m.angles.length < 2) return;
  m.angles = m.angles.filter((a) => a.videoId !== v.id);
  await saveMoment(m);
  v.momentId = (await createMoment(v)).id;
  v.syncTried = [...new Set([...(v.syncTried || []), ...m.angles.map((a) => a.videoId)])]; // ne pas les relier de nouveau automatiquement
  await saveVideo(v);
}

// Réglage fin de la synchronisation d'un angle (en secondes).
export async function nudgeAngle(v, d) {
  const m = momentOf(v), a = angleOf(v);
  if (!m || !a) return;
  a.offset = Math.round((a.offset + d) * 1000) / 1000;
  await saveMoment(m);
}

// Rattache une vidéo à son cours et à un moment (import, migration).
export async function attachVideo(v, key) {
  if (!v.courseId || !courseOf(v)) v.courseId = (await findOrCreateCourse(key)).id;
  if (!v.momentId || !momentOf(v)) v.momentId = (await createMoment(v)).id;
  return v;
}

// ---------- Suppression ----------

// Vidéos écartées : supprimées de l'appli, elles ne reviennent pas à la synchronisation du dossier.
// Une entrée { id, fileName, at, included? } : la plus récente l'emporte entre appareils ; « included » = réintégrée.
export const isExcluded = (id) => state.excluded.some((e) => e.id === id && !e.included);

async function setExcluded(id, fileName, included) {
  const e = state.excluded.find((x) => x.id === id);
  if (e) Object.assign(e, { at: now(), included }); else state.excluded.push({ id, fileName, at: now(), included });
  await setSetting("excluded", state.excluded);
  listeners.forEach((fn) => fn());
}
export const includeVideo = (id, fileName) => isExcluded(id) ? setExcluded(id, fileName, false) : null;

export async function deleteVideo(v, { exclude = true } = {}) {
  if (exclude) await setExcluded(v.id, v.fileName, false);
  await dropClipsOf(v);
  await delBlob(v.id);
  await removeRecord("meta", v.id, v.drive?.id ? { driveId: v.drive.id } : {});
  const m = momentOf(v);
  if (m) {
    m.angles = m.angles.filter((a) => a.videoId !== v.id);
    if (m.angles.length) await saveMoment(m); else await removeRecord("moments", m.id);
  }
  const c = courseOf(v);
  if (c && !state.videos.some((x) => x.courseId === c.id)) await removeRecord("courses", c.id);
}

// ---------- Passes et enchaînements ----------

export function newPass({ dance, name = "", level = "" }) {
  return {
    id: uid("p"), owner: "me", dance: danceId(dance), name, level, tags: [],
    // Extraits : { id, videoId (angle conseillé), start, end } en secondes de cette vidéo.
    // Les autres angles de la même démo s'en déduisent par leur décalage.
    clips: [],
    notes: { leader: "", follower: "" },
    status: "a-travailler", review: emptyReview(), addedAt: now(),
  };
}
export function newSequence({ dance, name = "" }) {
  return { id: uid("s"), owner: "me", dance: danceId(dance), name, passIds: [], notes: "", addedAt: now() };
}
export const savePass = (p) => saveRecord("passes", p);
export const saveSequence = (s) => saveRecord("sequences", s);
export const newClip = (videoId, start, end) => ({ id: uid("x"), videoId, start: round3(start), end: round3(end), addedAt: now() });
const round3 = (t) => Math.round(t * 1000) / 1000;

const norm = (s) => String(s || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
export const findPassByName = (dance, name) => state.passes.find((p) => p.dance === dance && norm(p.name) === norm(name));
export const passesOf = (dance) => state.passes.filter((p) => p.dance === dance);
export const sequencesOf = (dance) => state.sequences.filter((s) => s.dance === dance);
export const sequencesWith = (passId) => state.sequences.filter((s) => s.passIds.includes(passId));
export const clipVideo = (clip) => state.videos.find((v) => v.id === clip.videoId);

// Extrait vu depuis une autre vidéo de la même démo (autre angle) : mêmes instants, décalés. null si elle n'en fait pas partie.
export function clipOn(clip, v) {
  if (clip.videoId === v.id) return { start: clip.start, end: clip.end };
  const src = clipVideo(clip);
  if (!src || !v.momentId || src.momentId !== v.momentId) return null;
  const d = angleOffset(src) - angleOffset(v);
  return { start: round3(clip.start + d), end: round3(clip.end + d) };
}

// Nombre de phrases de 8 temps d'un extrait, si la vidéo a une grille de comptes (sinon null).
export function phrasesIn(v, start, end) {
  const anchors = (v?.counts?.anchors || []).filter((a) => a.t <= start + 0.3).sort((a, b) => b.t - a.t);
  const a = anchors[0];
  if (!a?.bpm) return null;
  // L'extrait doit commencer sur un « 1 » de la grille et durer un nombre entier de phrases.
  const len = 8 * 60 / a.bpm, k = (start - a.t) / len, n = (end - start) / len;
  const near = (x) => Math.abs(x - Math.round(x)) < 0.15;
  return near(k) && near(n) && Math.round(n) >= 1 ? Math.round(n) : null;
}

// Date du dernier cours où la passe a été vue (pour trier le catalogue).
export function lastSeen(p) {
  return p.clips.map((c) => courseOf(clipVideo(c))?.date || "").sort().pop() || "";
}

export async function deletePass(p) {
  for (const s of sequencesWith(p.id)) { s.passIds = s.passIds.filter((id) => id !== p.id); await saveSequence(s); }
  await removeRecord("passes", p.id);
}
export const deleteSequence = (s) => removeRecord("sequences", s.id);

// Une vidéo retirée : ses extraits passent sur un autre angle de la même démo s'il y en a un, sinon ils disparaissent.
async function dropClipsOf(v) {
  const other = anglesOf(v).find((a) => a.videoId !== v.id)?.video;
  for (const p of state.passes) {
    if (!p.clips.some((c) => c.videoId === v.id)) continue;
    p.clips = p.clips.flatMap((c) => {
      if (c.videoId !== v.id) return [c];
      if (!other) return [];
      const r = clipOn(c, other);
      return r ? [{ ...c, videoId: other.id, ...r }] : [];
    });
    await savePass(p);
  }
}

// ---------- Reprise des anciennes données ----------
// Avant, chaque vidéo portait sa danse (style), sa date, son niveau, son état et sa révision.
// On crée les cours et les moments correspondants ; les anciens champs restent sur les vidéos (rien n'est perdu).

async function migrate() {
  const STATUS_IDX = (s) => Math.max(0, STATUS_ORDER.indexOf(s));
  for (const v of state.videos) {
    const hadCourse = !!courseOf(v), hadMoment = !!momentOf(v);
    if (hadCourse && hadMoment) continue;
    const isNew = !hadCourse;
    const key = { dance: v.style, date: v.date || "", level: v.level || "", title: v.date ? "" : v.title || v.fileName };
    const existed = key.date && state.courses.some((c) => c.dance === danceId(key.dance) && c.date === key.date && sameLevel(c.level, key.level));
    await attachVideo(v, key);
    if (isNew) {
      // État du cours : le moins avancé de ses vidéos ; révision : la plus récente.
      const c = courseOf(v);
      const status = v.status && STATUS_ORDER.includes(v.status) ? v.status : "a-travailler";
      if (!existed || STATUS_IDX(status) < STATUS_IDX(c.status)) c.status = status;
      if (v.review && (!existed || (v.review.last || "") > (c.review.last || ""))) c.review = { ...emptyReview(), ...v.review };
      await putOne("courses", c);
    }
    await putOne("meta", v); // sans changer updatedAt : la date de la dernière vraie modification est gardée
  }
}

// ---------- Export / fusion ----------

export function exportPayload() {
  return {
    app: "danse-revisions", version: 2, exportedAt: now(),
    videos: state.videos.map(({ hasVideo, ...v }) => v),
    courses: state.courses, moments: state.moments, passes: state.passes, sequences: state.sequences,
    excluded: state.excluded, deleted: state.deleted, cloud: { folderId: state.cloud.folderId || "" },
  };
}

// Fusion : pour chaque fiche, la plus récemment modifiée l'emporte. Accepte aussi les anciens exports (version 1 : vidéos seules).
// Une même vidéo peut porter un autre nom sur un autre appareil (téléchargée depuis OneDrive, renommée…) :
// elle est alors reconnue à sa taille exacte, et ses fiches importées sont rattachées à la vidéo de cet appareil.
// Une fiche de vidéo encore vierge ici (juste importée, sans notes ni réglages) cède toujours la place à celle importée.
const sizeOf = (id) => String(id).split("-")[0];
const autoTitle = (v) => !v.title || [parseFileName(v.fileName).title, v.fileName.normalize("NFC").replace(/\.[^.]+$/, "").trim()].includes(v.title.normalize("NFC"));
const isBlank = (v) => autoTitle(v) && !v.notes && !v.tags?.length && !v.marks?.length && !v.counts?.anchors?.length && v.mirror == null;

async function mergeTwinCourses() {
  const groups = new Map();
  for (const c of state.courses.filter((c) => c.date)) {
    const k = [c.dance, c.date, (c.level || "").toLowerCase()].join("|");
    groups.set(k, [...(groups.get(k) || []), c]);
  }
  let n = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => (a.addedAt || "").localeCompare(b.addedAt || "") || a.id.localeCompare(b.id));
    const [keep, ...twins] = list;
    for (const t of twins) {
      // Révision : la plus récente, historiques réunis ; état et notes : ceux de la fiche modifiée en dernier, notes réunies.
      const ra = keep.review || {}, rb = t.review || {};
      const history = [...(ra.history || []), ...(rb.history || [])].filter((h, i, all) => all.findIndex((x) => x.d === h.d) === i).sort((a, b) => a.d.localeCompare(b.d));
      const review = (rb.last || "") > (ra.last || "") ? { ...rb } : { ...ra };
      if (history.length) review.history = history.slice(-200);
      if ((t.updatedAt || "") > (keep.updatedAt || "")) keep.status = t.status;
      keep.notes = [...new Set([keep.notes, t.notes].map((x) => (x || "").trim()).filter(Boolean))].join("\n\n");
      keep.review = review;
      for (const v of state.videos.filter((v) => v.courseId === t.id)) { v.courseId = keep.id; await saveVideo(v); }
      for (const m of state.moments.filter((m) => m.courseId === t.id)) { m.courseId = keep.id; await saveMoment(m); }
      await removeRecord("courses", t.id);
      n++;
    }
    await saveCourse(keep);
  }
  if (n) await load();
  return n;
}

export async function mergeData(data) {
  if (data?.app !== "danse-revisions" || !Array.isArray(data.videos)) throw new Error("format");
  await load();
  const ids = new Map(); // identifiant importé → identifiant ici
  for (const r of data.videos) {
    if (!r?.id || state.videos.some((v) => v.id === r.id)) continue;
    const same = state.videos.filter((v) => sizeOf(v.id) === sizeOf(r.id) && !data.videos.some((x) => x.id === v.id));
    if (same.length === 1) ids.set(r.id, same[0].id);
  }
  const id = (x) => ids.get(x) || x;
  const videos = data.videos.map((r) => r?.id && ids.has(r.id) ? { ...r, id: id(r.id), fileName: state.videos.find((v) => v.id === id(r.id)).fileName } : r)
    .map((r) => r && { ...r, syncTried: r.syncTried?.map(id) });
  const moments = (data.moments || []).map((m) => m && { ...m, angles: (m.angles || []).map((a) => ({ ...a, videoId: id(a.videoId) })) });
  const passes = (data.passes || []).map((p) => p && { ...p, clips: (p.clips || []).map((c) => ({ ...c, videoId: id(c.videoId) })) });
  const sets = { meta: videos, courses: data.courses, moments, passes, sequences: data.sequences };
  // Suppressions venues de l'autre appareil (et d'ici) : une fiche supprimée après sa dernière modification ne revient pas.
  const tombs = (Array.isArray(data.deleted) ? data.deleted : []).filter((t) => t?.id && t.store).map((t) => ({ ...t, id: id(t.id) }));
  const deadAt = (store, rid) => [...tombs, ...state.deleted].filter((t) => t.store === store && t.id === rid).map((t) => t.at || "").sort().pop() || "";
  let updated = 0;
  for (const [store, list] of Object.entries(sets)) {
    for (const r of Array.isArray(list) ? list : []) {
      if (!r?.id) continue;
      if (deadAt(store, r.id) >= (r.updatedAt || "~")) continue;
      const existing = await getOne(store, r.id);
      const blank = store === "meta" && existing && isBlank(existing);
      if (store === "meta" && existing && !blank && isBlank(r)) {
        if (r.drive?.id && !existing.drive?.id) { await putOne(store, { ...existing, drive: r.drive }); updated++; }
        continue;
      }
      if (existing && !blank && (existing.updatedAt || "") >= (r.updatedAt || "")) continue;
      const rec = store !== "meta" ? r : {
        ...r,
        courseId: r.courseId || existing?.courseId || "",
        momentId: r.momentId || existing?.momentId || "",
        thumb: existing?.thumb || r.thumb || "",
        drive: r.drive || existing?.drive,
        hasVideo: !!existing?.hasVideo,
      };
      await putOne(store, rec);
      updated++;
    }
  }
  await load();
  // Fiches d'ici supprimées sur l'autre appareil après leur dernière modification.
  for (const t of tombs) {
    const rec = state[LISTS[t.store]]?.find((x) => x.id === t.id);
    if (!rec || (rec.updatedAt || "") > (t.at || "")) continue;
    if (t.store === "meta") await deleteVideo(rec, { exclude: false }); else await removeRecord(t.store, t.id);
    updated++;
  }
  await addTombstones(tombs);
  if (data.cloud?.folderId && !state.cloud.folderId) await setCloud({ folderId: data.cloud.folderId });
  // Un même cours créé séparément sur deux appareils (mêmes danse, date et niveau) : réuni en un seul,
  // le plus ancien, choisi de la même façon partout pour que tous les appareils arrivent au même résultat.
  updated += await mergeTwinCourses();
  // Les cours et démos créés ici à l'import des vidéos, désormais vides, disparaissent.
  for (const c of state.courses.filter((c) => !state.videos.some((v) => v.courseId === c.id))) await removeRecord("courses", c.id);
  for (const m of state.moments.filter((m) => !state.videos.some((v) => v.momentId === m.id))) await removeRecord("moments", m.id);
  // Vidéos écartées sur un autre appareil : la décision la plus récente l'emporte, et elles sont retirées ici aussi.
  if (Array.isArray(data.excluded) && data.excluded.length) {
    let changed = false;
    for (const e0 of data.excluded) {
      const e = e0?.id ? { ...e0, id: id(e0.id) } : e0;
      if (!e?.id) continue;
      const mine = state.excluded.find((x) => x.id === e.id);
      if (mine && (mine.at || "") >= (e.at || "")) continue;
      if (mine) Object.assign(mine, e); else state.excluded.push({ ...e });
      changed = true;
    }
    if (changed) {
      await setSetting("excluded", state.excluded);
      for (const v of state.videos.filter((x) => isExcluded(x.id))) { await deleteVideo(v, { exclude: false }); updated++; }
    }
  }
  return updated;
}
