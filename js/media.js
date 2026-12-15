// Importar videos: crea un object URL por archivo (una sola vez), lee la duración,
// saca una miniatura y prepara un <video> oculto que se usará para reproducir.

import { state, emit } from "./state.js";
import { uid, toast } from "./util.js";
import { connectMedia } from "./audio.js";

const EXTENSIONES = /\.(mp4|m4v|mov|webm|mkv|ogv|ogg|avi|3gp)$/i;

// Contenedor invisible donde viven los <video> (algunos navegadores no decodifican
// bien videos que no están en la página).
function contenedorVideos() {
  let c = document.getElementById("videos-ocultos");
  if (!c) {
    c = document.createElement("div");
    c.id = "videos-ocultos";
    c.setAttribute("aria-hidden", "true");
    document.body.append(c);
  }
  return c;
}

// Espera a que ocurra un evento (con tiempo límite para no quedarse colgado).
function esperar(objetivo, evento, ms = 8000) {
  return new Promise((resolve, reject) => {
    const fin = (ok) => {
      clearTimeout(timer);
      objetivo.removeEventListener(evento, alOk);
      objetivo.removeEventListener("error", alError);
      ok ? resolve() : reject(new Error("No se pudo leer el video"));
    };
    const alOk = () => fin(true);
    const alError = () => fin(false);
    const timer = setTimeout(() => fin(false), ms);
    objetivo.addEventListener(evento, alOk);
    objetivo.addEventListener("error", alError);
  });
}

// Mueve el video a un segundo concreto y espera a que el fotograma esté listo.
export async function seekVideo(video, segundo) {
  if (Math.abs(video.currentTime - segundo) < 0.001 && !video.seeking && video.readyState >= 2) return;
  const listo = esperar(video, "seeked", 4000).catch(() => {});
  video.currentTime = segundo;
  await listo;
}

// Algunos archivos (por ejemplo WebM grabados en el navegador) no dicen su duración
// hasta que se salta al final. Este truco la averigua.
async function duracionReal(video) {
  if (isFinite(video.duration) && video.duration > 0) return video.duration;
  const listo = esperar(video, "durationchange", 5000).catch(() => {});
  video.currentTime = 1e7;
  await listo;
  const d = video.duration;
  video.currentTime = 0;
  return isFinite(d) ? d : 0;
}

async function importarUno(file) {
  const url = URL.createObjectURL(file); // una sola vez por archivo
  const video = document.createElement("video");
  video.preload = "auto";
  video.playsInline = true;
  video.muted = false;
  video.src = url;
  contenedorVideos().append(video);
  try {
    await esperar(video, "loadedmetadata");
    const duration = await duracionReal(video);
    if (!duration || !video.videoWidth) throw new Error("Sin imagen");

    // Miniatura: un fotograma cerca del principio dibujado en un canvas pequeño.
    await seekVideo(video, Math.min(1, duration * 0.1));
    const lienzo = document.createElement("canvas");
    lienzo.width = 160;
    lienzo.height = Math.round((160 * video.videoHeight) / video.videoWidth) || 90;
    lienzo.getContext("2d").drawImage(video, 0, 0, lienzo.width, lienzo.height);
    const thumb = lienzo.toDataURL("image/jpeg", 0.7);

    const m = {
      id: uid("m"),
      name: file.name,
      url,
      duration,
      width: video.videoWidth,
      height: video.videoHeight,
      thumb,
      video,
    };
    // Cuando el video termina de saltar o carga datos, hay que redibujar la vista previa.
    video.addEventListener("seeked", () => (state.dirty = true));
    video.addEventListener("loadeddata", () => (state.dirty = true));
    connectMedia(m); // solo hace algo si el audio ya está activo
    return m;
  } catch (e) {
    video.remove();
    URL.revokeObjectURL(url);
    toast(`No se pudo abrir "${file.name}". Prueba con un MP4 o WebM.`, "error");
    return null;
  }
}

// Importa una lista de archivos (desde el botón o al soltar).
export async function importFiles(fileList) {
  const archivos = [...fileList].filter((f) => f.type.startsWith("video/") || EXTENSIONES.test(f.name));
  if (!archivos.length) {
    toast("Eso no parece un video.", "error");
    return [];
  }
  const nuevos = [];
  for (const f of archivos) {
    const m = await importarUno(f);
    if (m) {
      state.media.push(m);
      nuevos.push(m);
      emit("media");
    }
  }
  if (nuevos.length) toast(nuevos.length === 1 ? "Video importado" : `${nuevos.length} videos importados`);
  return nuevos;
}
