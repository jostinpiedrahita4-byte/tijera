// Vista previa (centro): el canvas tiene la resolución real del formato y se escala
// con CSS para caber en su hueco. También: botones de reproducir, tiempo y
// arrastrar sobre la imagen para mover el encuadre en modo "rellenar".

import { state, on, emit, FORMATS, setFormat, totalDuration, clipAt, getMedia, updateClip, select } from "./state.js";
import { $, formatTime, clamp } from "./util.js";
import { togglePlay, seek, pause } from "./player.js";
import { fillRect } from "./render.js";

let canvas, escenario;

export function initPreview() {
  canvas = $("preview");
  escenario = $("stage");

  aplicarFormato();
  on("format", aplicarFormato);
  new ResizeObserver(ajustarTamaño).observe(escenario);

  // Selector de formato de la barra superior.
  for (const b of document.querySelectorAll("[data-formato]")) {
    b.addEventListener("click", () => setFormat(b.dataset.formato));
  }

  $("btn-play").addEventListener("click", togglePlay);
  $("btn-inicio").addEventListener("click", () => seek(0));
  $("btn-final").addEventListener("click", () => {
    pause();
    seek(totalDuration());
  });

  on("time", pintarTiempo);
  on("data", () => {
    pintarTiempo();
    $("preview-vacia").hidden = state.clips.length > 0;
  });
  on("playing", () => {
    const b = $("btn-play");
    b.classList.toggle("sonando", state.playing);
    b.setAttribute("aria-label", state.playing ? "Pausar" : "Reproducir");
    b.title = state.playing ? "Pausar (Espacio)" : "Reproducir (Espacio)";
  });
  pintarTiempo();

  moverEncuadreArrastrando();
}

function aplicarFormato() {
  const f = FORMATS[state.format];
  canvas.width = f.w;
  canvas.height = f.h;
  for (const b of document.querySelectorAll("[data-formato]")) {
    const activo = b.dataset.formato === state.format;
    b.classList.toggle("activo", activo);
    b.setAttribute("aria-pressed", String(activo));
  }
  ajustarTamaño();
  emit("time"); // redibuja el fotograma actual
}

// Escala el canvas (con CSS) para que quepa entero en el escenario sin deformarse.
function ajustarTamaño() {
  const r = escenario.getBoundingClientRect();
  const margen = 16;
  const ancho = Math.max(40, r.width - margen * 2);
  const alto = Math.max(40, r.height - margen * 2);
  const escala = Math.min(ancho / canvas.width, alto / canvas.height);
  canvas.style.width = `${Math.floor(canvas.width * escala)}px`;
  canvas.style.height = `${Math.floor(canvas.height * escala)}px`;
}

function pintarTiempo() {
  $("tiempo-actual").textContent = formatTime(state.time);
  $("tiempo-total").textContent = formatTime(totalDuration());
}

// Arrastrar sobre la vista previa mueve el encuadre del clip bajo el cabezal (modo rellenar).
function moverEncuadreArrastrando() {
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || state.exporting) return;
    const hit = clipAt(state.time);
    if (!hit) return;
    const clip = hit.clip;
    select("clip", clip.id);
    if (clip.fit !== "fill") return;
    const m = getMedia(clip.mediaId);
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("moviendo");
    const x0 = e.clientX;
    const y0 = e.clientY;
    const orig = { offX: clip.offX, offY: clip.offY };
    // Cuántos píxeles de canvas hay por cada píxel de pantalla.
    const k = canvas.width / canvas.getBoundingClientRect().width;
    const mover = (ev) => {
      const r = fillRect(clip, m.width, m.height, canvas.width, canvas.height);
      const sobraX = (r.dw - canvas.width) / 2;
      const sobraY = (r.dh - canvas.height) / 2;
      const cambios = {};
      // Mover el dedo a la derecha arrastra la imagen a la derecha (enseña más de la izquierda).
      if (sobraX > 0.5) cambios.offX = clamp(orig.offX - ((ev.clientX - x0) * k) / sobraX, -1, 1);
      if (sobraY > 0.5) cambios.offY = clamp(orig.offY - ((ev.clientY - y0) * k) / sobraY, -1, 1);
      updateClip(clip.id, cambios);
    };
    const fin = () => {
      canvas.classList.remove("moviendo");
      canvas.removeEventListener("pointermove", mover);
      canvas.removeEventListener("pointerup", fin);
      canvas.removeEventListener("pointercancel", fin);
    };
    canvas.addEventListener("pointermove", mover);
    canvas.addEventListener("pointerup", fin);
    canvas.addEventListener("pointercancel", fin);
  });
}
