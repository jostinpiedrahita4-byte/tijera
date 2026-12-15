// Exportar: se reproduce el proyecto entero en tiempo real mientras se graba
// el canvas (captureStream) junto con el audio de Web Audio usando MediaRecorder.

import { state, on, totalDuration, select } from "./state.js";
import { $, toast } from "./util.js";
import { ensureAudio, audioTracks } from "./audio.js";
import { play, pause, prepareAt, onEnded } from "./player.js";

let grabadora = null;
let trozos = [];
let cancelado = false;
let quitarAlTerminar = null;
let flujoVideo = null;
let urlDescarga = null;
let foco = null; // elemento que tenía el foco antes de abrir la ventana

// Elige el primer formato que el navegador sepa grabar (MP4 si se puede).
function elegirFormato() {
  const opciones = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
  return opciones.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || "";
}

// "tijera-2026-12-14-1930.mp4"
function nombreArchivo(extension) {
  const d = new Date();
  const dos = (n) => String(n).padStart(2, "0");
  return `tijera-${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}-${dos(d.getHours())}${dos(d.getMinutes())}.${extension}`;
}

export function initExport() {
  $("btn-export").addEventListener("click", iniciar);
  // Intro sobre el botón abre la ventana: evitamos que esa misma tecla "pulse" algo dentro.
  $("btn-export").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    iniciar();
  });
  $("export-cancel").addEventListener("click", cancelar);
  $("export-close").addEventListener("click", cerrar);
  // Escape cancela (si está grabando) o cierra (si ya terminó).
  $("export-modal").addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    grabadora ? cancelar() : cerrar();
  });
  on("time", () => {
    if (!state.exporting || !grabadora) return;
    const total = totalDuration() || 1;
    mostrarProgreso(Math.min(1, state.time / total));
  });
  // Al volver a la pestaña durante la exportación, recordamos el aviso.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && grabadora) $("export-aviso").classList.add("alerta");
  });
}

function mostrarProgreso(fraccion) {
  const pct = Math.round(fraccion * 100);
  $("export-barra").style.width = `${pct}%`;
  $("export-porcentaje").textContent = `${pct} %`;
  $("export-progreso").setAttribute("aria-valuenow", String(pct));
}

function abrirVentana() {
  foco = document.activeElement;
  const modal = $("export-modal");
  modal.hidden = false;
  $("export-grabando").hidden = false;
  $("export-listo").hidden = true;
  $("export-aviso").classList.remove("alerta");
  mostrarProgreso(0);
  modal.querySelector(".modal").focus();
}

async function iniciar() {
  if (state.exporting) return;
  if (!state.clips.length) return toast("Añade al menos un clip a la línea de tiempo para exportar.");
  const canvas = $("preview");
  if (!window.MediaRecorder || !canvas.captureStream) {
    return toast("Este navegador no permite grabar video. Prueba con Chrome, Edge o Firefox actualizados.", "error");
  }
  // El clic en "Exportar" es un gesto del usuario: aquí se puede crear el audio.
  ensureAudio(state.media);
  state.exporting = true;
  cancelado = false;
  trozos = [];
  select(null);
  abrirVentana();

  const tipo = elegirFormato();
  flujoVideo = canvas.captureStream(30);
  const flujo = new MediaStream([...flujoVideo.getVideoTracks(), ...audioTracks()]);
  try {
    grabadora = new MediaRecorder(flujo, tipo ? { mimeType: tipo, videoBitsPerSecond: 8_000_000 } : {});
  } catch (e) {
    grabadora = new MediaRecorder(flujo);
  }
  grabadora.ondataavailable = (e) => {
    if (e.data && e.data.size) trozos.push(e.data);
  };
  grabadora.onstop = () => terminar(tipo);

  // Colocamos el primer fotograma antes de empezar a grabar.
  await prepareAt(0);
  if (cancelado) return;
  quitarAlTerminar = onEnded(() => {
    if (grabadora && grabadora.state !== "inactive") grabadora.stop();
  });
  grabadora.start(1000);
  play();
}

function limpiarGrabacion() {
  quitarAlTerminar?.();
  quitarAlTerminar = null;
  // Solo paramos la pista del canvas; la de audio se reutiliza en la próxima exportación.
  flujoVideo?.getTracks().forEach((t) => t.stop());
  flujoVideo = null;
  grabadora = null;
  state.exporting = false;
}

function terminar(tipoElegido) {
  const tipo = (grabadora && grabadora.mimeType) || tipoElegido || "video/webm";
  limpiarGrabacion();
  if (cancelado) {
    trozos = [];
    return;
  }
  const blob = new Blob(trozos, { type: tipo });
  trozos = [];
  const extension = tipo.includes("mp4") ? "mp4" : "webm";
  const nombre = nombreArchivo(extension);
  if (urlDescarga) URL.revokeObjectURL(urlDescarga);
  urlDescarga = URL.createObjectURL(blob);
  const enlace = $("export-descargar");
  enlace.href = urlDescarga;
  enlace.download = nombre;
  $("export-nombre").textContent = nombre;
  $("export-tamano").textContent = `${(blob.size / 1024 / 1024).toFixed(1)} MB · ${extension.toUpperCase()}`;
  mostrarProgreso(1);
  $("export-grabando").hidden = true;
  $("export-listo").hidden = false;
  enlace.focus();
}

// Cancelar: detiene la reproducción y la grabación y descarta lo grabado.
function cancelar() {
  cancelado = true;
  pause();
  if (grabadora && grabadora.state !== "inactive") grabadora.stop(); // onstop limpiará y descartará
  else limpiarGrabacion();
  $("export-modal").hidden = true;
  foco?.focus?.();
  toast("Exportación cancelada");
}

function cerrar() {
  if (grabadora) return; // mientras se graba solo se puede cancelar
  $("export-modal").hidden = true;
  if (urlDescarga) {
    // Damos un momento por si la descarga acaba de empezar.
    const u = urlDescarga;
    urlDescarga = null;
    setTimeout(() => URL.revokeObjectURL(u), 60_000);
  }
  foco?.focus?.();
}
