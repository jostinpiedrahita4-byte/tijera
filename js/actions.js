// Acciones del editor que se lanzan desde botones, atajos y el panel.
// Así cada acción está escrita una sola vez.

import { state, splitAtPlayhead, removeSelected, addText, totalDuration, FPS } from "./state.js";
import { toast } from "./util.js";
import { seek } from "./player.js";

export function doSplit() {
  if (!state.clips.length) return toast("Primero añade un video a la línea de tiempo.");
  if (!splitAtPlayhead()) toast("Coloca el cabezal dentro de un clip (no en un borde) para dividir.");
}

export function doDelete() {
  if (!removeSelected()) toast("Selecciona un clip o un texto para borrarlo.");
}

export function doAddText() {
  if (!state.clips.length) return toast("Añade antes un video: los textos se ponen encima.");
  addText();
}

// Mueve el cabezal "pasos" fotogramas (o segundos si porSegundos es true).
export function stepTime(pasos, porSegundos = false) {
  const delta = porSegundos ? pasos : pasos / FPS;
  seek(Math.min(totalDuration(), Math.max(0, state.time + delta)));
}
