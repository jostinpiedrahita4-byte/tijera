// Punto de entrada de Tijera: arranca cada parte del editor.
// El código está repartido en módulos dentro de la carpeta js/ (mira CONSTRUCCION.md).

import { state } from "./js/state.js";
import { $ } from "./js/util.js";
import { initPlayer } from "./js/player.js";
import { initPreview } from "./js/preview.js";
import { initTimeline } from "./js/timeline.js";
import { initLibrary } from "./js/library.js";
import { initPanel } from "./js/panel.js";
import { initExport } from "./js/export.js";
import { initShortcuts } from "./js/shortcuts.js";

initPlayer($("preview")); // bucle de dibujo y reproducción
initPreview(); // vista previa, formato y botones de reproducción
initTimeline(); // línea de tiempo
initLibrary(); // bandeja "Mis videos" e importación
initPanel(); // panel de propiedades
initExport(); // ventana de exportación
initShortcuts(); // atajos de teclado

// Los videos solo viven en memoria: avisamos antes de cerrar o recargar si hay trabajo.
window.addEventListener("beforeunload", (e) => {
  if (state.clips.length > 0) {
    e.preventDefault();
    e.returnValue = ""; // algunos navegadores lo necesitan para mostrar el aviso
  }
});
