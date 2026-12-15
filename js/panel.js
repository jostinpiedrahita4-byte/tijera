// Panel de propiedades (columna derecha): muestra los controles del clip o del texto
// seleccionado. Se construye al cambiar la selección y, cuando cambian los datos desde
// otro sitio (por ejemplo al recortar arrastrando), solo se actualizan sus valores.

import {
  state, on, getClip, getText, getMedia, updateClip, updateText, removeClip, removeText,
  clipDuration, MIN_CLIP, MIN_TEXT,
} from "./state.js";
import { $, el, setChildren, formatTime } from "./util.js";
import { doSplit } from "./actions.js";

let panel;
let actualizadores = []; // funciones que copian el estado a los controles

export function initPanel() {
  panel = $("props");
  on("select", construir);
  on("data", refrescar);
  on("media", () => !state.selected && construir());
  construir();
}

function refrescar() {
  const s = state.selected;
  const existe = s && (s.kind === "clip" ? getClip(s.id) : getText(s.id));
  if (s && !existe) return construir();
  for (const fn of actualizadores) fn();
}

// --- Piezas de formulario reutilizables ---

// Un campo con etiqueta.
const campo = (etiqueta, control, extra = null) =>
  el("label", { class: "campo" }, el("span", { class: "campo-etiqueta" }, etiqueta, extra), control);

// Deslizador. "leer" devuelve el valor actual; "escribir" lo guarda.
function deslizador({ min, max, step, leer, escribir, formato = (v) => v }) {
  const valor = el("output", { class: "campo-valor" });
  const input = el("input", { type: "range", min, max, step });
  input.addEventListener("input", () => escribir(Number(input.value)));
  actualizadores.push(() => {
    const v = leer();
    if (document.activeElement !== input) input.value = v;
    valor.textContent = formato(v);
  });
  return { input, valor };
}

// Campo numérico de segundos.
function segundos({ leer, escribir, min = 0, max }) {
  const input = el("input", { type: "number", step: "0.1", min, inputmode: "decimal" });
  input.addEventListener("change", () => {
    const v = parseFloat(String(input.value).replace(",", "."));
    if (isFinite(v)) escribir(v);
    input.value = leer().toFixed(2);
  });
  actualizadores.push(() => {
    if (max) input.max = max().toFixed(2);
    if (document.activeElement !== input) input.value = leer().toFixed(2);
  });
  return input;
}

// Botones de opción única ("Rellenar | Encajar").
function segmentado(opciones, leer, escribir, nombre) {
  const botones = opciones.map(([valor, texto]) =>
    el("button", { type: "button", class: "seg-btn", onclick: () => escribir(valor), dataset: { valor } }, texto));
  actualizadores.push(() => {
    for (const b of botones) {
      const activo = b.dataset.valor === leer();
      b.classList.toggle("activo", activo);
      b.setAttribute("aria-pressed", String(activo));
    }
  });
  return el("div", { class: "segmentado", role: "group", "aria-label": nombre }, botones);
}

const seccion = (titulo, ...hijos) => el("section", { class: "props-seccion" }, el("h3", {}, titulo), hijos);

// --- Construcción según lo seleccionado ---
function construir() {
  actualizadores = [];
  const s = state.selected;
  let contenido;
  if (s?.kind === "clip" && getClip(s.id)) contenido = panelClip(s.id);
  else if (s?.kind === "text" && getText(s.id)) contenido = panelTexto(s.id);
  else contenido = panelVacio();
  setChildren(panel, contenido);
  for (const fn of actualizadores) fn();
}

function panelVacio() {
  const hayClips = state.clips.length > 0;
  return el("div", { class: "props-vacio" },
    el("h2", {}, "Propiedades"),
    el("p", {}, hayClips
      ? "Selecciona un clip o un texto en la línea de tiempo para editarlo aquí."
      : state.media.length
        ? "Haz doble clic en un video de la bandeja (o arrástralo abajo) para empezar."
        : "Importa un video para empezar. Todo se queda en tu ordenador."),
    el("h3", {}, "Atajos"),
    el("ul", { class: "atajos" },
      el("li", {}, el("kbd", {}, "Espacio"), " reproducir / pausar"),
      el("li", {}, el("kbd", {}, "S"), " dividir en el cabezal"),
      el("li", {}, el("kbd", {}, "Supr"), " borrar lo seleccionado"),
      el("li", {}, el("kbd", {}, "←"), el("kbd", {}, "→"), " un fotograma"),
      el("li", {}, el("kbd", {}, "Mayús"), "+", el("kbd", {}, "←"), el("kbd", {}, "→"), " un segundo"),
    ),
  );
}

function panelClip(id) {
  const c = () => getClip(id);
  const m = getMedia(c().mediaId);
  const set = (cambios) => updateClip(id, cambios);

  const ini = segundos({
    leer: () => c()?.in ?? 0,
    escribir: (v) => set({ in: Math.min(v, c().out - MIN_CLIP) }),
    max: () => c()?.out - MIN_CLIP,
  });
  const fin = segundos({
    leer: () => c()?.out ?? 0,
    escribir: (v) => set({ out: v }),
    max: () => m.duration,
  });
  const duracion = el("span", { class: "dato" });
  actualizadores.push(() => c() && (duracion.textContent = formatTime(clipDuration(c()))));

  const modo = segmentado([["fill", "Rellenar"], ["fit", "Encajar"]], () => c()?.fit, (v) => set({ fit: v }), "Encuadre");
  const zoom = deslizador({ min: 1, max: 4, step: 0.01, leer: () => c()?.zoom ?? 1, escribir: (v) => set({ zoom: v }), formato: (v) => `${Math.round(v * 100)} %` });
  const px = deslizador({ min: -1, max: 1, step: 0.01, leer: () => c()?.offX ?? 0, escribir: (v) => set({ offX: v }), formato: (v) => `${Math.round(v * 100)}` });
  const py = deslizador({ min: -1, max: 1, step: 0.01, leer: () => c()?.offY ?? 0, escribir: (v) => set({ offY: v }), formato: (v) => `${Math.round(v * 100)}` });
  const ajustes = el("div", { class: "ajustes-rellenar" },
    campo("Zoom", zoom.input, zoom.valor),
    campo("Horizontal", px.input, px.valor),
    campo("Vertical", py.input, py.valor),
    el("button", { type: "button", class: "btn", onclick: () => set({ zoom: 1, offX: 0, offY: 0 }) }, "Centrar"),
    el("p", { class: "nota" }, "También puedes arrastrar sobre la vista previa para mover el encuadre."),
  );
  // Zoom y posición solo tienen sentido en "rellenar".
  actualizadores.push(() => {
    const rellenar = c()?.fit === "fill";
    ajustes.hidden = !rellenar;
  });
  const notaEncajar = el("p", { class: "nota" }, "El video se ve entero, con un fondo desenfocado de sí mismo.");
  actualizadores.push(() => (notaEncajar.hidden = c()?.fit !== "fit"));

  const vol = deslizador({ min: 0, max: 2, step: 0.01, leer: () => c()?.volume ?? 1, escribir: (v) => set({ volume: v }), formato: (v) => `${Math.round(v * 100)} %` });
  const mudo = el("input", { type: "checkbox" });
  mudo.addEventListener("change", () => set({ muted: mudo.checked }));
  actualizadores.push(() => (mudo.checked = !!c()?.muted));

  return el("div", { class: "props-contenido" },
    el("div", { class: "props-cabecera" },
      el("span", { class: "chip chip-clip" }, "Clip"),
      el("h2", { title: m.name }, m.name),
    ),
    seccion("Recorte",
      el("div", { class: "fila-2" }, campo("Inicio (s)", ini), campo("Fin (s)", fin)),
      el("p", { class: "nota" }, "Duración: ", duracion, ` · original ${formatTime(m.duration)}`),
    ),
    seccion("Encuadre", modo, ajustes, notaEncajar),
    seccion("Audio",
      campo("Volumen", vol.input, vol.valor),
      el("label", { class: "casilla" }, mudo, " Silenciar este clip"),
    ),
    el("div", { class: "props-acciones" },
      el("button", { type: "button", class: "btn", onclick: doSplit }, "Dividir en el cabezal"),
      el("button", { type: "button", class: "btn btn-peligro", onclick: () => removeClip(id) }, "Borrar clip"),
    ),
  );
}

const COLORES = ["#ffffff", "#c6f432", "#ffd60a", "#ff5c8a", "#4cc9f0", "#000000"];

function panelTexto(id) {
  const t = () => getText(id);
  const set = (cambios) => updateText(id, cambios);

  const area = el("textarea", { rows: "3", placeholder: "Escribe el texto…" });
  area.addEventListener("input", () => set({ content: area.value }));
  actualizadores.push(() => {
    if (document.activeElement !== area) area.value = t()?.content ?? "";
  });

  const tam = deslizador({ min: 30, max: 220, step: 1, leer: () => t()?.size ?? 90, escribir: (v) => set({ size: v }), formato: (v) => `${v}` });

  const color = el("input", { type: "color", "aria-label": "Color personalizado" });
  color.addEventListener("input", () => set({ color: color.value }));
  const muestras = COLORES.map((c) =>
    el("button", { type: "button", class: "muestra", style: { background: c }, title: c, "aria-label": `Color ${c}`, onclick: () => set({ color: c }) }));
  actualizadores.push(() => {
    const actual = t()?.color ?? "#ffffff";
    color.value = actual;
    for (const b of muestras) b.classList.toggle("activo", b.title === actual);
  });

  const posicion = segmentado([["top", "Arriba"], ["center", "Centro"], ["bottom", "Abajo"]], () => t()?.position, (v) => set({ position: v }), "Posición");
  const estilo = segmentado([["outline", "Contorno"], ["box", "Caja"], ["none", "Sin estilo"]], () => t()?.style, (v) => set({ style: v }), "Estilo");

  const ini = segundos({ leer: () => t()?.start ?? 0, escribir: (v) => set({ start: Math.min(v, t().end - MIN_TEXT) }) });
  const fin = segundos({ leer: () => t()?.end ?? 0, escribir: (v) => set({ end: Math.max(v, t().start + MIN_TEXT) }) });

  return el("div", { class: "props-contenido" },
    el("div", { class: "props-cabecera" },
      el("span", { class: "chip chip-texto" }, "Texto"),
      el("h2", {}, "Texto sobre el video"),
    ),
    seccion("Contenido", area),
    seccion("Aspecto",
      campo("Tamaño", tam.input, tam.valor),
      el("div", { class: "campo" }, el("span", { class: "campo-etiqueta" }, "Color"), el("div", { class: "colores" }, muestras, color)),
      el("div", { class: "campo" }, el("span", { class: "campo-etiqueta" }, "Posición"), posicion),
      el("div", { class: "campo" }, el("span", { class: "campo-etiqueta" }, "Estilo"), estilo),
    ),
    seccion("Tiempo",
      el("div", { class: "fila-2" }, campo("Aparece (s)", ini), campo("Desaparece (s)", fin)),
    ),
    el("div", { class: "props-acciones" },
      el("button", { type: "button", class: "btn btn-peligro", onclick: () => removeText(id) }, "Borrar texto"),
    ),
  );
}
