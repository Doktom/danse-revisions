// Outils communs : sélecteurs, dates, formats, messages, constantes.

export const DANCES = [
  { id: "bachata", name: "Bachata" },
  { id: "salsa", name: "Salsa" },
  { id: "kizomba", name: "Kizomba" },
];
export const DEFAULT_DANCE = "bachata";
export const danceName = (id) => DANCES.find((d) => d.id === id)?.name || "Bachata";
// « Bachata », « salsa », « Autre »… → identifiant de danse (bachata par défaut).
export const danceId = (style) => DANCES.find((d) => d.id === String(style || "").toLowerCase())?.id || DEFAULT_DANCE;

export const LEVELS = ["Débutant", "Inter", "Avancé", "Stage"];
export const NO_LEVEL = "__aucun";
export const levelName = (l) => (l === NO_LEVEL || !l ? "Niveau à préciser" : l);
export const STATUSES = { "a-travailler": "À travailler", "en-cours": "En cours", "acquise": "Acquise" };
export const STATUS_ORDER = Object.keys(STATUSES);
export const SPEEDS = [1, 0.75, 0.5];

export const $ = (sel) => document.querySelector(sel);
export const $$ = (sel) => [...document.querySelectorAll(sel)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const now = () => new Date().toISOString();

// Dates au format AAAA-MM-JJ, en heure locale (pas UTC : après minuit en France, on est déjà le lendemain).
export const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const today = () => isoLocal(new Date());
export const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoLocal(d); };
export const asDate = (iso) => new Date(iso + "T12:00:00");
export const fmtDate = (iso) => iso ? asDate(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "";
export const fmtTime = (t) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, "0")}`; };
export const fmtMinutes = (t) => t < 60 ? `${Math.round(t)} s` : `${Math.round(t / 60)} min`;
export const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
// « Mar. 1 déc. », avec l'année si ce n'est pas l'année en cours.
export const fmtDay = (iso) => cap(asDate(iso).toLocaleDateString("fr-FR", {
  weekday: "short", day: "numeric", month: "short", ...(iso.slice(0, 4) !== today().slice(0, 4) && { year: "numeric" }),
}));
export const plural = (n, one, many = one + "s") => `${n} ${n > 1 ? many : one}`;

// Message bref en bas de l'écran
let toastTimer;
export function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2200);
}
