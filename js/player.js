// Motor de reproducción: un bucle con requestAnimationFrame que
// 1) avanza el tiempo del proyecto según el <video> que está sonando,
// 2) salta al siguiente clip cuando el actual llega a su "fin",
// 3) dibuja la vista previa cuando algo ha cambiado.

import { state, emit, on, clipAt, clipLayout, getClip, getMedia, totalDuration, startOf } from "./state.js";
import { ensureAudio, setVolume } from "./audio.js";
import { seekVideo } from "./media.js";
import { renderFrame } from "./render.js";

let canvas = null;
let actual = null; // id del clip que está sonando
let esperando = false; // true mientras saltamos al siguiente clip (esperando "seeked")
let turno = 0; // cada play/pausa nueva invalida las esperas anteriores
const alTerminar = new Set(); // funciones a llamar cuando la reproducción llega al final

export function initPlayer(lienzo) {
  canvas = lienzo;
  // Con el proyecto en pausa, cualquier cambio mueve el video al fotograma correcto.
  on("time", () => mostrarFotogramaPausado());
  on("data", () => mostrarFotogramaPausado());
  on("format", () => (state.dirty = true));
  requestAnimationFrame(bucle);
}

export function onEnded(fn) {
  alTerminar.add(fn);
  return () => alTerminar.delete(fn);
}

function pausarTodos(excepto) {
  for (const m of state.media) if (m.video !== excepto && !m.video.paused) m.video.pause();
}

function aplicarVolumen(clip) {
  const m = getMedia(clip.mediaId);
  if (m) setVolume(m, clip.muted ? 0 : clip.volume);
}

// En pausa: coloca el video del clip bajo el cabezal en su fotograma.
function mostrarFotogramaPausado() {
  state.dirty = true;
  if (state.playing) return;
  const hit = clipAt(state.time);
  if (!hit) return;
  const v = getMedia(hit.clip.mediaId)?.video;
  if (v && Math.abs(v.currentTime - hit.local) > 0.001) v.currentTime = hit.local; // "seeked" pedirá redibujar
}

// Empieza a sonar desde el segundo t del proyecto (esperando a que el video salte).
async function arrancarEn(t) {
  const miTurno = ++turno;
  const hit = clipAt(t);
  if (!hit) return pause();
  const m = getMedia(hit.clip.mediaId);
  // Si el mismo video ya está sonando justo en ese punto (por ejemplo tras dividir un clip),
  // no hace falta saltar: así el paso entre clips es continuo.
  const yaVaBien = !m.video.paused && Math.abs(m.video.currentTime - hit.local) < 0.08;
  pausarTodos(m.video);
  esperando = true;
  actual = hit.clip.id;
  aplicarVolumen(hit.clip);
  if (!yaVaBien) await seekVideo(m.video, hit.local);
  if (miTurno !== turno || !state.playing) return; // alguien pausó mientras esperábamos
  try {
    await m.video.play();
  } catch (e) {
    // Si el navegador no deja reproducir, volvemos a pausa en vez de quedarnos colgados.
    console.warn("El navegador no dejó reproducir", e);
    if (miTurno === turno) pause();
    return;
  }
  if (miTurno === turno) esperando = false;
}

export function play() {
  if (state.playing || !state.clips.length) return;
  ensureAudio(state.media); // reproducir es un gesto del usuario: aquí se crea el audio
  if (state.time >= totalDuration() - 0.05) state.time = 0;
  state.playing = true;
  emit("playing");
  arrancarEn(state.time);
}

export function pause() {
  turno++;
  esperando = false;
  actual = null;
  pausarTodos(null);
  if (!state.playing) return;
  state.playing = false;
  emit("playing");
  mostrarFotogramaPausado();
}

export function togglePlay() {
  state.playing ? pause() : play();
}

// Prepara el fotograma de un segundo concreto y espera a que esté listo (para exportar).
export async function prepareAt(t) {
  pause();
  state.time = t;
  const hit = clipAt(t);
  if (hit) await seekVideo(getMedia(hit.clip.mediaId).video, hit.local);
  emit("time");
  renderFrame(canvas);
}

function terminar() {
  state.time = totalDuration();
  pause();
  emit("time");
  renderFrame(canvas);
  for (const fn of [...alTerminar]) fn();
}

function avanzar() {
  if (!state.playing || esperando) return;
  const clip = actual && getClip(actual);
  if (!clip) {
    // El clip que sonaba se ha borrado o cambiado: seguimos desde el cabezal.
    if (state.time >= totalDuration()) return terminar();
    arrancarEn(state.time);
    return;
  }
  const v = getMedia(clip.mediaId).video;
  aplicarVolumen(clip); // por si cambian el volumen mientras suena
  const inicio = startOf(clip.id);
  if (v.currentTime >= clip.out - 0.015 || v.ended) {
    // Fin del clip: pasamos al siguiente (o terminamos).
    const lista = clipLayout();
    const i = lista.findIndex((x) => x.clip.id === clip.id);
    const siguiente = lista[i + 1];
    if (!siguiente) return terminar();
    state.time = siguiente.start;
    emit("time");
    arrancarEn(siguiente.start);
    return;
  }
  state.time = Math.max(inicio, inicio + (v.currentTime - clip.in));
  emit("time");
}

function bucle() {
  avanzar();
  if (state.dirty || state.playing) {
    state.dirty = false;
    if (canvas) renderFrame(canvas);
  }
  requestAnimationFrame(bucle);
}

// Mueve el cabezal. Si está sonando, sigue sonando desde el nuevo punto.
export function seek(t) {
  state.time = Math.min(Math.max(0, t), totalDuration());
  emit("time");
  if (state.playing) arrancarEn(state.time);
}
