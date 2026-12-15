// Modèle de données : cours, vidéos, moments, passes, enchaînements.
// Tout est gardé en mémoire dans `state` et écrit dans IndexedDB à chaque modification.

import { STORES, getAll, getOne, putOne, delOne, delBlob, getSetting, setSetting } from "./db.js";
import { DEFAULT_DANCE, NO_LEVEL, STATUS_ORDER, danceId, fmtDay, today, uid, now } from "./util.js";

export const state = { videos: [], courses: [], moments: [], passes: [], sequences: [], excluded: [], dance: DEFAULT_DANCE };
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

async function removeRecord(store, id) {
  const list = state[LISTS[store]], i = list.findIndex((x) => x.id === id);
  if (i >= 0) list.splice(i, 1);
  await delOne(store, id);
  listeners.forEach((fn) => fn());
}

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
    .map((c) => courseView(c, videosOf(c.id).filter((v) => !withVideoOnly || v.hasVideo)))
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
  await delBlob(v.id);
  await removeRecord("meta", v.id);
  const m = momentOf(v);
  if (m) {
    m.angles = m.angles.filter((a) => a.videoId !== v.id);
    if (m.angles.length) await saveMoment(m); else await removeRecord("moments", m.id);
  }
  const c = courseOf(v);
  if (c && !state.videos.some((x) => x.courseId === c.id)) await removeRecord("courses", c.id);
}

// ---------- Passes et enchaînements (catalogue : écrans à venir) ----------

export function newPass({ dance, name = "", level = "" }) {
  return {
    id: uid("p"), owner: "me", dance: danceId(dance), name, level, tags: [],
    clips: [],                 // extraits : { momentId, start, end, angle } (en secondes sur l'horloge du moment)
    notes: { leader: "", follower: "" },
    status: "a-travailler", review: emptyReview(), addedAt: now(),
  };
}
export function newSequence({ dance, name = "" }) {
  return { id: uid("s"), owner: "me", dance: danceId(dance), name, passIds: [], notes: "", addedAt: now() };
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
    excluded: state.excluded,
  };
}

// Fusion : pour chaque fiche, la plus récemment modifiée l'emporte. Accepte aussi les anciens exports (version 1 : vidéos seules).
export async function mergeData(data) {
  if (data?.app !== "danse-revisions" || !Array.isArray(data.videos)) throw new Error("format");
  const sets = { meta: data.videos, courses: data.courses, moments: data.moments, passes: data.passes, sequences: data.sequences };
  let updated = 0;
  for (const [store, list] of Object.entries(sets)) {
    for (const r of Array.isArray(list) ? list : []) {
      if (!r?.id) continue;
      const existing = await getOne(store, r.id);
      if (existing && (existing.updatedAt || "") >= (r.updatedAt || "")) continue;
      const rec = store !== "meta" ? r : {
        ...r,
        courseId: r.courseId || existing?.courseId || "",
        momentId: r.momentId || existing?.momentId || "",
        thumb: existing?.thumb || r.thumb || "",
        hasVideo: !!existing?.hasVideo,
      };
      await putOne(store, rec);
      updated++;
    }
  }
  await load();
  // Vidéos écartées sur un autre appareil : la décision la plus récente l'emporte, et elles sont retirées ici aussi.
  if (Array.isArray(data.excluded) && data.excluded.length) {
    let changed = false;
    for (const e of data.excluded) {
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
