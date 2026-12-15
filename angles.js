// Plusieurs angles d'une même démo : recherche automatique par le son, barre de changement d'angle, onglet « Angles ».
// Changer d'angle garde l'instant (horloge du moment), la vitesse, la lecture en cours et la boucle.

import { getBlob } from "./db.js";
import { state, available, videosOf, momentOf, anglesOf, angleOffset, linkAngles, unlinkAngle, nudgeAngle, saveVideo } from "./model.js";
import { envelopeOf, align, isMatch } from "./sync.js";
import { video, ps, loop, running } from "./pstate.js";
import { refreshView, renderSiblings } from "./player.js";
import { renderCounts } from "./counts.js";
import { $, esc, toast, plural } from "./util.js";

const results = new Map(); // "idA|idB" → résultat d'alignement (pour « Relier quand même »)
const key = (a, b) => [a, b].sort().join("|");
const sign = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(2).replace(".", ",")} s`;
const label = (v) => { const view = ps.view; return v.title || (view.videos.length > 1 ? `Vidéo ${view.videos.findIndex((x) => x.id === v.id) + 1}` : "Vidéo"); };

// ---------- Recherche automatique ----------
// Une seule fois par paire de vidéos d'un même cours (sauf « Chercher à nouveau »).

export async function findAngles(v, { force = false } = {}) {
  if (running.angles.has(v.id)) return;
  const others = videosOf(v.courseId).filter((o) => o.id !== v.id && o.hasVideo && (force || !(v.syncTried || []).includes(o.id)));
  if (!others.length) return;
  running.angles.add(v.id);
  renderAngles();
  let linked = 0;
  try {
    const blobA = await getBlob(v.id);
    if (!blobA) return;
    const envA = await envelopeOf(v.id, blobA);
    for (const o of others) {
      if (o.momentId === v.momentId) continue; // déjà reliée (son décalage a pu être réglé à la main)
      const blobB = await getBlob(o.id);
      if (!blobB) continue;
      let envB;
      try { envB = await envelopeOf(o.id, blobB); } catch (err) { console.warn("Son illisible", o.fileName, err); continue; }
      const r = align(envA, envB);
      results.set(key(v.id, o.id), { ...r, from: v.id });
      for (const [x, y] of [[v, o], [o, v]]) { x.syncTried = [...new Set([...(x.syncTried || []), y.id])]; await saveVideo(x); }
      if (isMatch(r) && o.momentId !== v.momentId) { await linkAngles(v, o, r.offset); linked++; }
    }
  } catch (err) {
    console.warn("Recherche des angles impossible", err);
  } finally {
    running.angles.delete(v.id);
    if (ps.current?.id === v.id) { refreshView(); renderSiblings(); renderAngles(); renderCounts(); }
  }
  if (linked) toast(`${plural(linked, "autre angle trouvé", "autres angles trouvés")} : même démo filmée en même temps`);
  else if (force) toast("Aucun autre angle trouvé dans ce cours");
}

// ---------- Changement d'angle ----------

export function switchAngle(id) {
  if (!ps.current || id === ps.current.id) return;
  const from = angleOffset(ps.current);
  ps.pendingSwitch = {
    id, momentT: video.currentTime + from, rate: video.playbackRate, playing: !video.paused,
    loop: loop.on ? { a: loop.a + from, b: loop.b + from, by8: loop.by8, label: loop.label } : null,
  };
  location.hash = `#/v/${encodeURIComponent(id)}`;
}

// Appelé par le lecteur une fois la nouvelle vidéo prête.
export function applySwitch(sw, setLoop) {
  const to = angleOffset(ps.current), d = video.duration || 0;
  let t = sw.momentT - to;
  if (t < 0 || t > d) toast(t < 0 ? "Cet angle commence plus tard" : "Cet angle s'arrête plus tôt");
  t = Math.min(Math.max(0, t), Math.max(0, d - 0.1));
  if (sw.loop) setLoop(sw.loop.a - to, sw.loop.b - to, { by8: sw.loop.by8, label: sw.loop.label });
  video.currentTime = t;
  if (sw.playing) video.play().catch(() => {});
}

$("#angle-bar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-angle]");
  if (b) switchAngle(b.dataset.angle);
});

// ---------- Affichage ----------

export function renderAngles() {
  const v = ps.current;
  if (!v) return;
  const angles = anglesOf(v).sort((a, b) => ps.view.videos.indexOf(a.video) - ps.view.videos.indexOf(b.video));
  const bar = $("#angle-bar");
  bar.hidden = angles.length < 2;
  bar.innerHTML = angles.length < 2 ? "" : `<span class="label">🎥 Angle</span>` + angles.map((a) =>
    `<button class="chip" data-angle="${esc(a.videoId)}" aria-pressed="${a.videoId === v.id}">${esc(label(a.video))}</button>`).join("");

  const course = videosOf(v.courseId).filter((o) => available(o) || o.id === v.id);
  $('[data-tab="angles"]').hidden = course.length < 2;
  const others = course.filter((o) => o.id !== v.id);
  const mine = angleOffset(v), m = momentOf(v);
  $("#angles-info").textContent = running.angles.has(v.id) ? "Recherche des autres angles par la musique… (quelques secondes)" :
    angles.length > 1 ? `${plural(angles.length, "angle")} de la même démo : la barre 🎥 sous la vidéo passe de l'un à l'autre au même instant. Si le son ou les gestes ne tombent pas ensemble, réglez le décalage.` :
    "Aucune autre vidéo de ce cours n'a été filmée en même temps que celle-ci (même musique au même moment). Vous pouvez en relier une à la main.";
  $("#angle-list").innerHTML = others.map((o) => {
    const same = m && o.momentId === m.id;
    const off = same ? m.angles.find((a) => a.videoId === o.id).offset - mine : null;
    return `<li>
      <span class="ellipsis">${esc(label(o))} <small class="muted">${same ? `reliée, commence à ${sign(off)}` : "pas reliée"}</small></span>
      ${same ? `<button class="mini" data-nudge-angle="${esc(o.id)}" data-d="-0.1" title="Décaler cet angle plus tôt">−0,1 s</button>
        <button class="mini" data-nudge-angle="${esc(o.id)}" data-d="0.1" title="Décaler cet angle plus tard">+0,1 s</button>
        <button class="mini" data-unlink="${esc(o.id)}">Délier</button>`
      : `<button class="mini" data-link="${esc(o.id)}">Relier</button>`}
    </li>`;
  }).join("");
}

$("#angle-list").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const v = ps.current, id = b.dataset.nudgeAngle || b.dataset.unlink || b.dataset.link;
  const o = state.videos.find((x) => x.id === id);
  if (!o) return;
  if (b.dataset.nudgeAngle) await nudgeAngle(o, +b.dataset.d);
  if (b.dataset.unlink) { await unlinkAngle(o); toast(`${label(o)} n'est plus reliée`); }
  if (b.dataset.link) {
    // Relier à la main : on reprend le meilleur décalage trouvé par le son, à régler ensuite si besoin.
    let r = results.get(key(v.id, o.id));
    if (!r) {
      toast("Recherche du décalage…");
      try {
        const [ea, eb] = await Promise.all([envelopeOf(v.id, await getBlob(v.id)), envelopeOf(o.id, await getBlob(o.id))]);
        r = { ...align(ea, eb), from: v.id };
      } catch { r = { offset: 0, from: v.id }; }
      results.set(key(v.id, o.id), r);
    }
    const offset = r.from === v.id ? r.offset : -r.offset;
    await linkAngles(v, o, offset);
    toast(`${label(o)} reliée (${sign(offset)}) : vérifiez avec la barre 🎥`);
  }
  refreshView(); renderSiblings(); renderAngles(); renderCounts();
});

$("#btn-find-angles").addEventListener("click", () => findAngles(ps.current, { force: true }));
