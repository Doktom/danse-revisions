// Interface commune : thème (auto / clair / sombre) et menu ⋯ (fermé en cliquant ailleurs ou avec Échap).

import { $, $$, toast } from "./util.js";

const KEY = "danse-revisions:theme";
const ORDER = ["auto", "light", "dark"];
const NAMES = { auto: "Thème : automatique (comme l'appareil)", light: "Thème : clair", dark: "Thème : sombre" };
const ICONS = { auto: "#i-auto", light: "#i-sun", dark: "#i-moon" };
const media = matchMedia("(prefers-color-scheme: dark)");

function applyTheme(choice = localStorage.getItem(KEY) || "auto") {
  const dark = choice === "dark" || (choice === "auto" && media.matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.themeChoice = choice;
  for (const b of $$("[data-theme-toggle]")) {
    b.title = b.ariaLabel = NAMES[choice];
    b.querySelector("use")?.setAttribute("href", ICONS[choice]);
  }
}
media.addEventListener("change", () => applyTheme());
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-theme-toggle]")) return;
  const next = ORDER[(ORDER.indexOf(localStorage.getItem(KEY) || "auto") + 1) % ORDER.length];
  localStorage.setItem(KEY, next);
  applyTheme(next);
  toast(NAMES[next]);
});
applyTheme();

// Menu ⋯ : se ferme en cliquant en dehors, avec Échap, ou après une action.
document.addEventListener("click", (e) => {
  const menu = $("#menu");
  if (menu.hidden) return;
  if (e.target.closest("#menu, #btn-menu")) return;
  menu.hidden = true;
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#menu").hidden = true; });
$("#btn-menu").addEventListener("click", () => $("#btn-menu").setAttribute("aria-expanded", !$("#menu").hidden));
