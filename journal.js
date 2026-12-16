// Rubrique Journal : ce qui n'a pas été révisé depuis longtemps, d'un coup d'œil.
// Les cours sont rangés par ancienneté de leur dernière révision (jamais révisés d'abord),
// avec l'activité des 8 dernières semaines en haut.

import { $, esc, NO_LEVEL, STATUSES, today, addDays, asDate, fmtDate, plural } from "./util.js";

const DAY = 86_400_000;
const daysSince = (iso) => Math.round((asDate(today()) - asDate(iso)) / DAY);
const reviewDays = (c) => {
  const r = c.review || {};
  const days = (r.history || []).map((h) => h.d);
  if (r.last && !days.includes(r.last)) days.push(r.last); // révisions d'avant le journal : seule la dernière est connue
  return days;
};

const GROUPS = [
  { id: "never", title: "Jamais révisés", test: (d) => d == null },
  { id: "month", title: "Plus d'un mois", test: (d) => d > 30 },
  { id: "weeks", title: "2 à 4 semaines", test: (d) => d > 14 },
  { id: "week", title: "1 à 2 semaines", test: (d) => d > 7 },
  { id: "recent", title: "Cette semaine", test: () => true },
];

const ago = (d) => d === 0 ? "aujourd'hui" : d === 1 ? "hier" : d < 60 ? `il y a ${d} jours` : `il y a ${Math.round(d / 30)} mois`;

export function renderJournal(views) {
  const box = $("#journal");
  if (!views.length) { box.innerHTML = `<p class="muted center">Aucun cours ne correspond.</p>`; return; }

  const rows = views.map((c) => ({ c, d: c.review?.last ? daysSince(c.review.last) : null }));
  const reviewed = rows.filter((r) => r.d != null);
  const thisWeek = reviewed.filter((r) => r.d <= 6).length;
  const oldest = reviewed.reduce((m, r) => Math.max(m, r.d), 0);

  // Activité : une case par jour sur 8 semaines, du lundi au dimanche
  const perDay = new Map();
  for (const { c } of rows) for (const d of reviewDays(c)) perDay.set(d, (perDay.get(d) || 0) + 1);
  const t = today(), dow = (asDate(t).getDay() + 6) % 7; // 0 = lundi
  const start = addDays(t, -dow - 7 * 7);
  const cells = [];
  for (let i = 0; i < 56; i++) {
    const d = addDays(start, i), n = perDay.get(d) || 0, future = d > t;
    cells.push(`<i class="${future ? "future" : n >= 3 ? "l3" : n === 2 ? "l2" : n ? "l1" : ""}" title="${fmtDate(d)} : ${future ? "" : n ? plural(n, "cours révisé", "cours révisés") : "aucune révision"}"></i>`);
  }

  const activeDays = [...perDay.keys()].filter((d) => d >= start && d <= t).length;
  const groups = GROUPS.map((g) => ({ ...g, rows: [] }));
  for (const r of rows) groups.find((g) => g.test(r.d)).rows.push(r);
  for (const g of groups) g.rows.sort((a, b) => (b.d ?? 1e9) - (a.d ?? 1e9) || (a.c.date || "").localeCompare(b.c.date || ""));

  box.innerHTML = `
    <div class="journal-top">
      <div class="stats">
        <div class="stat"><b>${thisWeek}</b><span>révisé${thisWeek > 1 ? "s" : ""} cette semaine</span></div>
        <div class="stat ${rows.length - reviewed.length ? "warn" : ""}"><b>${rows.length - reviewed.length}</b><span>jamais révisé${rows.length - reviewed.length > 1 ? "s" : ""}</span></div>
        <div class="stat"><b>${reviewed.length ? `${oldest} j` : "—"}</b><span>plus ancienne révision</span></div>
      </div>
      <div class="activity" aria-label="Révisions des 8 dernières semaines">
        <div class="activity-body">
          <div class="activity-days"><span>L</span><span></span><span>M</span><span></span><span>V</span><span></span><span>D</span></div>
          <div class="activity-grid">${cells.join("")}</div>
        </div>
        <div class="activity-legend">
          <b>${plural(activeDays, "jour", "jours")} de révision</b>
          <span class="muted small">sur les 8 dernières semaines</span>
        </div>
      </div>
    </div>
    ${groups.filter((g) => g.rows.length).map((g) => `
      <h3 class="month">${g.title} <span class="group-count">${g.rows.length}</span></h3>
      <ul class="journal-list">${g.rows.map(row).join("")}</ul>`).join("")}`;
}

function row({ c, d }) {
  const first = c.videos.find((v) => v.thumb) || c.videos[0];
  const n = c.review?.count || 0;
  const level = c.level === NO_LEVEL ? "" : c.level;
  return `
    <li><a class="jrow" href="#/v/${encodeURIComponent(c.videos[0].id)}?tab=review">
      <span class="sib-thumb">${first.thumb ? `<img src="${first.thumb}" alt="" loading="lazy">` : ""}</span>
      <span class="jinfo">
        <b class="ellipsis">${esc(c.title)}</b>
        <small class="muted ellipsis">${esc([level, d == null ? "jamais révisé" : `${ago(d)} · ${plural(n, "révision")}`].filter(Boolean).join(" · "))}</small>
      </span>
      <span class="badge st-${c.status}">${STATUSES[c.status]}</span>
      ${d != null && d > 30 ? `<span class="age old">${d} j</span>` : d != null ? `<span class="age">${d} j</span>` : `<span class="age never">—</span>`}
    </a></li>`;
}
