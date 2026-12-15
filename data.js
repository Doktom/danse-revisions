// Menu ⋯ : dossier, import d'un dossier, export / import des notes (.json).

import { exportPayload, mergeData } from "./model.js";
import { pickFolder } from "./folder.js";
import { refresh } from "./library.js";
import { $, today, plural } from "./util.js";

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
  if (action === "import-files") $("#any-input").click();
});

async function exportData() {
  const file = new File([JSON.stringify(exportPayload(), null, 1)], `danse-revisions-${today()}.json`, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ files: [file], title: "Mes notes de danse" }); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$("#data-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  let updated;
  try {
    updated = await mergeData(JSON.parse(await file.text()));
  } catch {
    alert("Ce fichier n'est pas un export de Révisions danse.");
    return;
  }
  alert(`${plural(updated, "fiche mise", "fiches mises")} à jour.`);
  refresh();
});
