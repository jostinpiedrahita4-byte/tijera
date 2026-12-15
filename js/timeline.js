// Línea de tiempo: regla de segundos, pista de video, pista de textos y cabezal.
// Todo con eventos de puntero (pointerdown/move/up + setPointerCapture) para que
// funcione igual con el ratón que con el dedo.

import {
  state, on, select, clipLayout, totalDuration, getClip, getMedia, getText,
  updateClip, updateText, moveClip, setTime, setZoom, MIN_CLIP, MIN_TEXT,
} from "./state.js";
import { $, el, setChildren, clamp, formatTime } from "./util.js";
import { pause } from "./player.js";
import { doSplit, doDelete, doAddText } from "./actions.js";

const PAD = 16; // margen izquierdo en píxeles antes del segundo 0
const ALTO_CARRIL = 30; // alto de cada fila de textos

let scroll, content, ruler, trackVideo, trackText, playhead, marker, labelText;
const bloquesClip = new Map(); // id del clip → elemento HTML (se reutilizan para no perder el arrastre)
const bloquesTexto = new Map();
let claveRegla = "";

// Conversión entre segundos y píxeles.
const xDe = (t) => PAD + t * state.pps;
const tiempoEn = (clientX) => (clientX - content.getBoundingClientRect().left - PAD) / state.pps;

export function initTimeline() {
  scroll = $("tl-scroll");
  content = $("tl-content");
  ruler = $("tl-ruler");
  trackVideo = $("track-video");
  trackText = $("track-text");
  playhead = $("tl-playhead");
  marker = $("tl-marker");
  labelText = $("label-text");

  on("data", render);
  on("media", render);
  on("select", render);
  on("zoom", render);
  on("time", moverCabezal);
  new ResizeObserver(() => render()).observe(scroll);

  // Botones de la barra de la línea de tiempo.
  $("btn-split").addEventListener("click", doSplit);
  $("btn-delete").addEventListener("click", doDelete);
  $("btn-add-text").addEventListener("click", doAddText);
  $("btn-zoom-in").addEventListener("click", () => zoomManteniendoCabezal(state.pps * 1.5));
  $("btn-zoom-out").addEventListener("click", () => zoomManteniendoCabezal(state.pps / 1.5));
  $("btn-zoom-fit").addEventListener("click", ajustarZoom);

  // Ctrl + rueda del ratón = zoom de la línea de tiempo.
  scroll.addEventListener("wheel", (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoomManteniendoCabezal(state.pps * (e.deltaY < 0 ? 1.2 : 1 / 1.2));
  }, { passive: false });

  // Arrastrar en la regla (o en el fondo de las pistas) mueve el cabezal.
  for (const zona of [ruler, trackVideo, trackText]) {
    zona.addEventListener("pointerdown", (e) => empezarScrub(e, zona));
  }
  render();
}

function zoomManteniendoCabezal(pps) {
  setZoom(pps);
  scroll.scrollLeft = Math.max(0, xDe(state.time) - scroll.clientWidth / 2);
}

// Ajusta el zoom para que todo el proyecto quepa a lo ancho.
export function ajustarZoom() {
  const total = Math.max(totalDuration(), 1);
  setZoom((scroll.clientWidth - PAD * 2 - 24) / total);
  scroll.scrollLeft = 0;
}

// --- Cabezal ---
function empezarScrub(e, zona) {
  if (e.button !== 0) return;
  // Solo si se pulsa el fondo (los bloques gestionan su propio arrastre).
  if (e.target !== zona && zona !== ruler) return;
  if (zona !== ruler) select(null);
  pause();
  setTime(tiempoEn(e.clientX));
  // Con el dedo, las pistas dejan desplazar la línea de tiempo; la regla siempre arrastra el cabezal.
  if (e.pointerType !== "mouse" && zona !== ruler) return;
  zona.setPointerCapture(e.pointerId);
  const mover = (ev) => setTime(tiempoEn(ev.clientX));
  const soltar = () => {
    zona.removeEventListener("pointermove", mover);
    zona.removeEventListener("pointerup", soltar);
    zona.removeEventListener("pointercancel", soltar);
  };
  zona.addEventListener("pointermove", mover);
  zona.addEventListener("pointerup", soltar);
  zona.addEventListener("pointercancel", soltar);
}

function moverCabezal() {
  const x = xDe(state.time);
  playhead.style.transform = `translateX(${x}px)`;
  // Durante la reproducción, la línea de tiempo sigue al cabezal.
  if (state.playing) {
    const izq = scroll.scrollLeft;
    if (x > izq + scroll.clientWidth - 40 || x < izq) scroll.scrollLeft = x - 40;
  }
}

// --- Regla de segundos ---
function renderRegla(duracion) {
  const clave = `${Math.ceil(duracion)}|${state.pps}`;
  if (clave === claveRegla) return;
  claveRegla = clave;
  // Elegimos cada cuántos segundos poner un número para que no se amontonen.
  const pasos = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const paso = pasos.find((p) => p * state.pps >= 70) || 600;
  const marcas = [];
  const n = Math.ceil(duracion / paso);
  for (let i = 0; i <= n; i++) {
    const t = i * paso;
    const etiqueta = paso < 1 ? `${t.toFixed(1)}s` : formatTime(t).replace(/\.0$/, "");
    marcas.push(el("div", { class: "tl-tick", style: { left: `${xDe(t)}px` } }, el("span", {}, etiqueta)));
    marcas.push(el("div", { class: "tl-tick tl-tick-menor", style: { left: `${xDe(t + paso / 2)}px` } }));
  }
  setChildren(ruler, marcas);
}

// --- Dibujo de la línea de tiempo ---
function render() {
  if (!content) return;
  const total = totalDuration();
  const finTextos = state.texts.reduce((m, t) => Math.max(m, t.end), 0);
  const visibles = scroll.clientWidth / state.pps;
  const duracion = Math.max(total, finTextos, visibles) + 2;
  content.style.width = `${xDe(duracion) + PAD}px`;
  renderRegla(duracion);

  // Clips de video.
  const vistos = new Set();
  for (const { clip, start, end } of clipLayout()) {
    vistos.add(clip.id);
    let b = bloquesClip.get(clip.id);
    if (!b) {
      b = crearBloqueClip(clip.id);
      bloquesClip.set(clip.id, b);
      trackVideo.append(b);
    }
    const m = getMedia(clip.mediaId);
    b.style.left = `${xDe(start)}px`;
    b.style.width = `${Math.max(4, (end - start) * state.pps)}px`;
    b.style.backgroundImage = `url("${m.thumb}")`;
    b.classList.toggle("seleccionado", state.selected?.kind === "clip" && state.selected.id === clip.id);
    b.classList.toggle("silenciado", clip.muted || clip.volume === 0);
    b.querySelector(".tl-nombre").textContent = m.name;
    b.querySelector(".tl-dur").textContent = formatTime(end - start);
    b.title = `${m.name} · ${formatTime(end - start)}`;
  }
  for (const [id, b] of bloquesClip) {
    if (!vistos.has(id)) {
      b.remove();
      bloquesClip.delete(id);
    }
  }
  trackVideo.classList.toggle("vacia", state.clips.length === 0);

  // Textos: se reparten en filas para que no se tapen si coinciden en el tiempo.
  const finesCarril = [];
  const ordenados = [...state.texts].sort((a, b) => a.start - b.start);
  const vistosT = new Set();
  for (const t of ordenados) {
    let carril = finesCarril.findIndex((fin) => fin <= t.start + 0.001);
    if (carril < 0) carril = finesCarril.push(0) - 1;
    finesCarril[carril] = t.end;
    vistosT.add(t.id);
    let b = bloquesTexto.get(t.id);
    if (!b) {
      b = crearBloqueTexto(t.id);
      bloquesTexto.set(t.id, b);
      trackText.append(b);
    }
    b.style.left = `${xDe(t.start)}px`;
    b.style.width = `${Math.max(6, (t.end - t.start) * state.pps)}px`;
    b.style.top = `${4 + carril * ALTO_CARRIL}px`;
    b.classList.toggle("seleccionado", state.selected?.kind === "text" && state.selected.id === t.id);
    b.querySelector(".tl-nombre").textContent = t.content.replace(/\s+/g, " ").trim() || "(vacío)";
  }
  for (const [id, b] of bloquesTexto) {
    if (!vistosT.has(id)) {
      b.remove();
      bloquesTexto.delete(id);
    }
  }
  const alto = `${Math.max(1, finesCarril.length) * ALTO_CARRIL + 8}px`;
  trackText.style.height = alto;
  labelText.style.height = alto;

  moverCabezal();
}

// Crea las asas de recorte izquierda y derecha de un bloque.
const asas = () => [
  el("div", { class: "tl-asa tl-asa-izq", dataset: { lado: "izq" }, title: "Arrastra para recortar el inicio" }),
  el("div", { class: "tl-asa tl-asa-der", dataset: { lado: "der" }, title: "Arrastra para recortar el final" }),
];

// Arrastre genérico de un bloque: decide si es recorte (asa) o mover, con un pequeño umbral
// para que un toque sea solo "seleccionar".
function arrastrable(bloque, { alEmpezar, alMover, alSoltar, alCancelar }) {
  bloque.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.stopPropagation(); // que no mueva el cabezal
    const asa = e.target.closest(".tl-asa");
    const modo = asa ? asa.dataset.lado : "mover";
    if (alEmpezar(modo) === false) return;
    bloque.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    let activo = false;
    const mover = (ev) => {
      const dx = ev.clientX - x0;
      if (!activo) {
        if (Math.abs(dx) < 4) return; // aún es un toque
        activo = true;
        pause();
        bloque.classList.add("arrastrando");
      }
      alMover(modo, dx / state.pps, dx, ev);
    };
    const fin = (ev) => {
      bloque.removeEventListener("pointermove", mover);
      bloque.removeEventListener("pointerup", fin);
      bloque.removeEventListener("pointercancel", fin);
      bloque.classList.remove("arrastrando");
      if (!activo) return;
      if (ev.type === "pointercancel") alCancelar?.(modo);
      else alSoltar?.(modo, ev);
    };
    bloque.addEventListener("pointermove", mover);
    bloque.addEventListener("pointerup", fin);
    bloque.addEventListener("pointercancel", fin);
  });
}

function crearBloqueClip(id) {
  const b = el("div", { class: "tl-clip" },
    asas(),
    el("div", { class: "tl-etiqueta" }, el("span", { class: "tl-nombre" }), el("span", { class: "tl-dur" })),
  );
  let orig = null;
  let destino = 0;
  arrastrable(b, {
    alEmpezar() {
      const c = getClip(id);
      if (!c) return false;
      select("clip", id);
      orig = { in: c.in, out: c.out };
    },
    alMover(modo, dt, dx, ev) {
      const c = getClip(id);
      if (!c) return;
      const m = getMedia(c.mediaId);
      if (modo === "izq") {
        updateClip(id, { in: clamp(orig.in + dt, 0, c.out - MIN_CLIP) });
        setTime(clipLayout().find((x) => x.clip.id === id).start); // enseña el nuevo primer fotograma
      } else if (modo === "der") {
        updateClip(id, { out: clamp(orig.out + dt, c.in + MIN_CLIP, m.duration) });
        const item = clipLayout().find((x) => x.clip.id === id);
        setTime(item.end - 1 / 30); // enseña el nuevo último fotograma
      } else {
        // Reordenar: el bloque sigue al puntero y una línea marca dónde caerá.
        b.style.transform = `translateX(${dx}px)`;
        destino = indiceInsercion(ev.clientX, id);
        mostrarMarcador(destino, id);
      }
    },
    alSoltar(modo) {
      if (modo !== "mover") return;
      b.style.transform = "";
      ocultarMarcador();
      moveClip(id, destino);
    },
    alCancelar(modo) {
      b.style.transform = "";
      ocultarMarcador();
      if (modo !== "mover" && orig) updateClip(id, orig);
    },
  });
  return b;
}

function crearBloqueTexto(id) {
  const b = el("div", { class: "tl-texto" },
    asas(),
    el("div", { class: "tl-etiqueta" }, el("span", { class: "tl-nombre" })),
  );
  let orig = null;
  arrastrable(b, {
    alEmpezar() {
      const t = getText(id);
      if (!t) return false;
      select("text", id);
      orig = { start: t.start, end: t.end };
    },
    alMover(modo, dt) {
      if (!getText(id)) return;
      if (modo === "izq") {
        const start = clamp(orig.start + dt, 0, orig.end - MIN_TEXT);
        updateText(id, { start });
        setTime(start);
      } else if (modo === "der") {
        const end = Math.max(orig.start + MIN_TEXT, orig.end + dt);
        updateText(id, { end });
        setTime(end - 0.05);
      } else {
        const start = Math.max(0, orig.start + dt);
        updateText(id, { start, end: start + (orig.end - orig.start) });
        setTime(start);
      }
    },
    alCancelar() {
      if (orig) updateText(id, orig);
    },
  });
  return b;
}

// --- Inserción (al reordenar o al soltar un video de la bandeja) ---

// Índice donde caería un clip si se suelta en la posición clientX.
export function indiceInsercion(clientX, ignorarId = null) {
  const t = tiempoEn(clientX);
  const otros = clipLayout().filter((x) => x.clip.id !== ignorarId);
  return otros.filter((x) => (x.start + x.end) / 2 < t).length;
}

export function mostrarMarcador(indice, ignorarId = null) {
  const otros = clipLayout().filter((x) => x.clip.id !== ignorarId);
  const t = indice < otros.length ? otros[indice].start : otros.length ? otros[otros.length - 1].end : 0;
  marker.hidden = false;
  marker.style.transform = `translateX(${xDe(t) - 1}px)`;
}

export function ocultarMarcador() {
  marker.hidden = true;
}

// ¿Está el punto (x, y) de la pantalla encima de la línea de tiempo?
export function encimaDeLineaDeTiempo(x, y) {
  const r = scroll.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}
