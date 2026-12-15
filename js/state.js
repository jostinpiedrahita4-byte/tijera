// Estado del proyecto: TODO lo que el editor sabe vive aquí, solo en memoria.
// Los demás módulos leen "state" y, cuando cambian algo, avisan con emit().

import { uid, clamp } from "./util.js";

// Resoluciones reales de cada formato (el canvas de vista previa usa estas medidas).
export const FORMATS = {
  "9:16": { w: 1080, h: 1920, nombre: "Vertical" },
  "1:1": { w: 1080, h: 1080, nombre: "Cuadrado" },
  "16:9": { w: 1920, h: 1080, nombre: "Horizontal" },
};

export const FPS = 30; // un "fotograma" para las flechas del teclado
export const MIN_CLIP = 0.1; // duración mínima de un clip, en segundos
export const MIN_TEXT = 0.2; // duración mínima de un texto

export const state = {
  format: "9:16",
  media: [], // videos importados: { id, name, url, duration, width, height, thumb, video }
  clips: [], // clips en la línea de tiempo, en orden: { id, mediaId, in, out, fit, zoom, offX, offY, volume, muted }
  texts: [], // textos: { id, content, start, end, size, color, position, style }
  selected: null, // { kind: "clip" | "text", id } o null
  time: 0, // posición del cabezal en segundos del proyecto
  pps: 40, // zoom de la línea de tiempo: píxeles por segundo
  playing: false,
  exporting: false,
  dirty: true, // true = hay que volver a dibujar la vista previa
};

// --- Avisos entre módulos (un mini sistema de eventos) ---
// Tipos: "media", "data", "select", "time", "format", "zoom", "playing".
const oyentes = {};
export function on(tipo, fn) {
  (oyentes[tipo] ||= []).push(fn);
}
export function emit(tipo) {
  state.dirty = true;
  for (const fn of oyentes[tipo] || []) fn();
}

// --- Consultas ---
export const getMedia = (id) => state.media.find((m) => m.id === id);
export const getClip = (id) => state.clips.find((c) => c.id === id);
export const getText = (id) => state.texts.find((t) => t.id === id);
export const clipDuration = (c) => c.out - c.in;

// Lista de clips con su inicio y fin dentro del proyecto.
export function clipLayout() {
  let t = 0;
  return state.clips.map((clip, index) => {
    const start = t;
    t += clipDuration(clip);
    return { clip, index, start, end: t };
  });
}

// Duración total del proyecto = suma de los clips.
export function totalDuration() {
  return state.clips.reduce((s, c) => s + clipDuration(c), 0);
}

// ¿Qué clip suena/se ve en el segundo t? Devuelve { clip, start, end, local } o null.
// "local" es el segundo dentro del video original.
export function clipAt(t) {
  const lista = clipLayout();
  if (!lista.length) return null;
  for (const item of lista) {
    if (t >= item.start && t < item.end) return { ...item, local: item.clip.in + (t - item.start) };
  }
  // Más allá del final: mostramos el último fotograma del último clip.
  const ultimo = lista[lista.length - 1];
  if (t >= ultimo.end) return { ...ultimo, local: Math.max(ultimo.clip.in, ultimo.clip.out - 0.04) };
  return { ...lista[0], local: lista[0].clip.in };
}

export function startOf(clipId) {
  const item = clipLayout().find((x) => x.clip.id === clipId);
  return item ? item.start : 0;
}

// --- Cambios (mutaciones) ---
export function setTime(t) {
  state.time = clamp(t, 0, totalDuration());
  emit("time");
}

export function select(kind, id) {
  const nuevo = kind ? { kind, id } : null;
  const antes = state.selected;
  if (antes?.kind === nuevo?.kind && antes?.id === nuevo?.id) return;
  state.selected = nuevo;
  emit("select");
}

// Añade un video de la bandeja a la línea de tiempo (al final o en "index").
export function addClip(mediaId, index = state.clips.length) {
  const m = getMedia(mediaId);
  if (!m) return null;
  const clip = {
    id: uid("c"),
    mediaId,
    in: 0,
    out: m.duration,
    fit: "fill", // "fill" = rellenar, "fit" = encajar
    zoom: 1,
    offX: 0, // encuadre horizontal de -1 a 1
    offY: 0, // encuadre vertical de -1 a 1
    volume: 1,
    muted: false,
  };
  state.clips.splice(clamp(index, 0, state.clips.length), 0, clip);
  emit("data");
  select("clip", clip.id);
  return clip;
}

export function updateClip(id, cambios) {
  const c = getClip(id);
  if (!c) return;
  Object.assign(c, cambios);
  const m = getMedia(c.mediaId);
  // Mantener el recorte dentro del video y con una duración mínima.
  c.in = clamp(c.in, 0, m.duration - MIN_CLIP);
  c.out = clamp(c.out, c.in + MIN_CLIP, m.duration);
  if (state.time > totalDuration()) state.time = totalDuration();
  emit("data");
}

export function moveClip(id, nuevoIndice) {
  const i = state.clips.findIndex((c) => c.id === id);
  if (i < 0) return;
  const [clip] = state.clips.splice(i, 1);
  state.clips.splice(clamp(nuevoIndice, 0, state.clips.length), 0, clip);
  emit("data");
}

// Divide en dos el clip que está bajo el cabezal. Devuelve true si lo hizo.
export function splitAtPlayhead() {
  const hit = clipAt(state.time);
  if (!hit || state.time >= hit.end) return false;
  const corte = hit.local;
  const { clip, index } = hit;
  if (corte - clip.in < MIN_CLIP || clip.out - corte < MIN_CLIP) return false;
  const segunda = { ...clip, id: uid("c"), in: corte };
  clip.out = corte;
  state.clips.splice(index + 1, 0, segunda);
  emit("data");
  select("clip", segunda.id);
  return true;
}

export function removeClip(id) {
  state.clips = state.clips.filter((c) => c.id !== id);
  if (state.selected?.id === id) select(null);
  state.time = clamp(state.time, 0, totalDuration());
  emit("data");
  emit("time");
}

export function addText() {
  const total = totalDuration();
  const start = total > 0 ? Math.min(state.time, Math.max(0, total - 0.5)) : 0;
  const texto = {
    id: uid("t"),
    content: "Texto",
    start,
    end: start + 3,
    size: 90, // en píxeles para un ancho de 1080
    color: "#ffffff",
    position: "top", // "top" | "center" | "bottom"
    style: "outline", // "outline" | "box" | "none"
  };
  state.texts.push(texto);
  emit("data");
  select("text", texto.id);
  return texto;
}

export function updateText(id, cambios) {
  const t = getText(id);
  if (!t) return;
  Object.assign(t, cambios);
  t.start = Math.max(0, t.start);
  if (t.end < t.start + MIN_TEXT) t.end = t.start + MIN_TEXT;
  emit("data");
}

export function removeText(id) {
  state.texts = state.texts.filter((t) => t.id !== id);
  if (state.selected?.id === id) select(null);
  emit("data");
}

// Borra lo seleccionado (clip o texto).
export function removeSelected() {
  const s = state.selected;
  if (!s) return false;
  if (s.kind === "clip") removeClip(s.id);
  else removeText(s.id);
  return true;
}

export function setFormat(f) {
  if (!FORMATS[f] || state.format === f) return;
  state.format = f;
  emit("format");
}

export function setZoom(pps) {
  state.pps = clamp(pps, 5, 400);
  emit("zoom");
}
