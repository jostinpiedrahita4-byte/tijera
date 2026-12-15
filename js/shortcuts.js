// Atajos de teclado. No actúan mientras se escribe en un campo ni durante la exportación.

import { state } from "./state.js";
import { escribiendo } from "./util.js";
import { togglePlay } from "./player.js";
import { doSplit, doDelete, stepTime } from "./actions.js";

export function initShortcuts() {
  document.addEventListener("keydown", (e) => {
    if (state.exporting || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!document.getElementById("export-modal").hidden) return; // ventana de exportar abierta
    if (escribiendo(e.target)) return;
    const tecla = e.key;
    if (tecla === " " || e.code === "Space") {
      e.preventDefault(); // que no pulse el botón enfocado ni desplace la página
      if (!e.repeat) togglePlay();
    } else if (tecla === "s" || tecla === "S") {
      e.preventDefault();
      doSplit();
    } else if (tecla === "Delete" || tecla === "Backspace") {
      e.preventDefault();
      doDelete();
    } else if (tecla === "ArrowLeft" || tecla === "ArrowRight") {
      e.preventDefault();
      stepTime(tecla === "ArrowLeft" ? -1 : 1, e.shiftKey);
    }
  });
}
