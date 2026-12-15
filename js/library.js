// Bandeja "Mis videos": importar con botón o soltando archivos, y pasar videos
// a la línea de tiempo con doble clic, con el botón "+" o arrastrándolos (con puntero,
// para que también funcione con el dedo).

import { state, on, addClip } from "./state.js";
import { $, el, setChildren, formatTime } from "./util.js";
import { importFiles } from "./media.js";
import { indiceInsercion, mostrarMarcador, ocultarMarcador, encimaDeLineaDeTiempo, ajustarZoom } from "./timeline.js";

let lista;

export function initLibrary() {
  lista = $("media-list");
  const input = $("file-input");

  // Botones "Importar" (arriba y en el mensaje vacío) abren el selector de archivos.
  for (const b of document.querySelectorAll("[data-importar]")) b.addEventListener("click", () => input.click());
  input.addEventListener("change", async () => {
    if (input.files.length) await importarYAñadir(input.files);
    input.value = ""; // permite volver a elegir el mismo archivo
  });

  // Soltar archivos en cualquier parte de la ventana.
  let contador = 0; // dragenter/dragleave se disparan por cada hijo: contamos
  const zona = $("library");
  const tieneArchivos = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  window.addEventListener("dragenter", (e) => {
    if (!tieneArchivos(e)) return;
    contador++;
    zona.classList.add("soltando");
  });
  window.addEventListener("dragleave", (e) => {
    if (!tieneArchivos(e)) return;
    contador = Math.max(0, contador - 1);
    if (!contador) zona.classList.remove("soltando");
  });
  window.addEventListener("dragover", (e) => {
    if (tieneArchivos(e)) e.preventDefault(); // necesario para poder soltar
  });
  window.addEventListener("drop", async (e) => {
    if (!tieneArchivos(e)) return;
    e.preventDefault();
    contador = 0;
    zona.classList.remove("soltando");
    if (state.exporting) return;
    await importarYAñadir(e.dataTransfer.files);
  });

  on("media", render);
  render();
}

// Importa y, si la línea de tiempo estaba vacía, añade el primer video para empezar rápido.
async function importarYAñadir(files) {
  const estabaVacia = state.clips.length === 0;
  const nuevos = await importFiles(files);
  if (estabaVacia && nuevos.length === 1) {
    addClip(nuevos[0].id);
    ajustarZoom();
  }
}

function render() {
  $("library").classList.toggle("vacia", state.media.length === 0);
  setChildren(lista, state.media.map(tarjeta));
}

function tarjeta(m) {
  const añadir = () => {
    addClip(m.id);
    if (state.clips.length === 1) ajustarZoom();
  };
  const miniatura = el("div", { class: "media-thumb", title: "Arrastra a la línea de tiempo" },
    el("img", { src: m.thumb, alt: "", draggable: "false" }),
    el("span", { class: "media-dur" }, formatTime(m.duration)),
  );
  // Doble clic en la tarjeta añade el video (salvo si el doble clic fue sobre el botón "+").
  const alDobleClic = (e) => {
    if (!e.target.closest("button")) añadir();
  };
  const t = el("li", { class: "media-item", ondblclick: alDobleClic },
    miniatura,
    el("div", { class: "media-info" },
      el("span", { class: "media-nombre", title: m.name }, m.name),
      el("span", { class: "media-meta" }, `${m.width}×${m.height}`),
    ),
    el("button", { class: "btn-icono btn-añadir", type: "button", title: "Añadir a la línea de tiempo", "aria-label": `Añadir ${m.name} a la línea de tiempo`, onclick: añadir }, "+"),
  );
  arrastrarALineaDeTiempo(miniatura, m);
  return t;
}

// Arrastre con puntero desde la miniatura hasta la línea de tiempo.
function arrastrarALineaDeTiempo(origen, m) {
  origen.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let fantasma = null;
    let indice = -1;
    const mover = (ev) => {
      if (!fantasma) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; // aún es un clic
        origen.setPointerCapture(ev.pointerId);
        fantasma = el("div", { class: "fantasma" }, el("img", { src: m.thumb, alt: "" }));
        document.body.append(fantasma);
      }
      fantasma.style.transform = `translate(${ev.clientX - 40}px, ${ev.clientY - 24}px)`;
      if (encimaDeLineaDeTiempo(ev.clientX, ev.clientY)) {
        indice = indiceInsercion(ev.clientX);
        mostrarMarcador(indice);
      } else {
        indice = -1;
        ocultarMarcador();
      }
    };
    const fin = (ev) => {
      origen.removeEventListener("pointermove", mover);
      origen.removeEventListener("pointerup", fin);
      origen.removeEventListener("pointercancel", fin);
      if (!fantasma) return;
      fantasma.remove();
      ocultarMarcador();
      if (ev.type === "pointerup" && indice >= 0) {
        addClip(m.id, indice);
        if (state.clips.length === 1) ajustarZoom();
      }
    };
    origen.addEventListener("pointermove", mover);
    origen.addEventListener("pointerup", fin);
    origen.addEventListener("pointercancel", fin);
  });
}
