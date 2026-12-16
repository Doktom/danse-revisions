// Onglet Révision : niveau, état et révision espacée du cours (s'appliquent à toutes ses vidéos).

import { saveCourse, updateCourseKey } from "./model.js";
import { ps } from "./pstate.js";
import { refreshView, renderHeader, renderSiblings } from "./player.js";
import { $, $$, LEVELS, today, addDays, fmtDate, toast } from "./util.js";

const levelSelect = $("#course-level");
levelSelect.innerHTML = `<option value="">À préciser</option>` + LEVELS.map((l) => `<option>${l}</option>`).join("");

export function renderCourse() {
  const c = ps.view.course;
  $('[data-panel="review"]').classList.toggle("disabled", !c);
  if (!c) return;
  levelSelect.value = c.level || "";
  $$("#status button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.status === c.status));
  const r = c.review, n = ps.view.videos.length;
  $("#review-info").textContent = (r?.last
    ? `Révisé ${r.count} fois, dernière le ${fmtDate(r.last)}. Prochaine révision : ${r.due <= today() ? "aujourd'hui" : `le ${fmtDate(r.due)}`}.`
    : "Pas encore révisé.") + (n > 1 ? ` S'applique aux ${n} vidéos du cours.` : "");
}

async function updateCourse(fn) {
  const c = ps.view.course;
  if (!c) return;
  fn(c);
  await saveCourse(c);
  refreshView(); renderHeader(); renderSiblings(); renderCourse();
}

// Le niveau fait partie de ce qui définit le cours : s'il existe déjà un cours de même date et de même niveau, les vidéos le rejoignent.
levelSelect.addEventListener("change", async () => {
  const c = ps.view.course, level = levelSelect.value;
  if (!c) return;
  await updateCourseKey(c, { level });
  refreshView(); renderHeader(); renderSiblings(); renderCourse();
  toast(level ? `Cours rangé en ${level}` : "Niveau retiré");
});
$$("#status button").forEach((b) => b.addEventListener("click", () => updateCourse((c) => (c.status = b.dataset.status))));
// Difficile → demain, Ça va → intervalle doublé, Facile → triplé.
$$("[data-review]").forEach((b) => b.addEventListener("click", () => {
  const kind = b.dataset.review, base = { ...(ps.view.course?.review || { interval: 0, count: 0 }) };
  const interval = kind === "hard" ? 1 : kind === "ok" ? Math.max(2, base.interval * 2) : Math.max(4, base.interval * 3);
  updateCourse((c) => {
    // Historique pour le Journal (une entrée par jour : la dernière note du jour l'emporte).
    const history = [...(base.history || []).filter((h) => h.d !== today()), { d: today(), k: kind }].slice(-200);
    c.review = { interval, count: (base.count || 0) + 1, last: today(), due: addDays(today(), interval), history };
    if (kind === "easy" && c.status === "a-travailler") c.status = "en-cours";
  });
  toast(`Prochaine révision ${interval === 1 ? "demain" : `dans ${interval} jours`}`);
}));
