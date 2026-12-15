// Utilidades pequeñas que usan todos los módulos.

// Atajo para coger elementos del HTML por su id: $("boton-exportar").
export const $ = (id) => document.getElementById(id);

// Limita un número entre un mínimo y un máximo.
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

// Genera identificadores únicos sencillos ("c1", "c2", ...).
let contador = 0;
export const uid = (prefijo = "id") => `${prefijo}${++contador}`;

// Convierte la lista de hijos en nodos válidos:
// aplana listas, descarta null/false/undefined y convierte textos en nodos.
function normalizar(hijos) {
  const salida = [];
  for (const h of hijos.flat(Infinity)) {
    if (h === null || h === undefined || h === false || h === true) continue;
    salida.push(h instanceof Node ? h : document.createTextNode(String(h)));
  }
  return salida;
}

// Sustituye a replaceChildren, que NO descarta null ni aplana listas.
export function setChildren(padre, ...hijos) {
  padre.replaceChildren(...normalizar(hijos));
}

// Crea un elemento HTML de forma cómoda: el("button", { class: "btn", onclick }, "Hola").
const PROPIEDADES = new Set(["value", "checked", "disabled", "textContent", "innerHTML", "htmlFor", "selected"]);
export function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else if (k === "dataset") Object.assign(e.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (PROPIEDADES.has(k)) e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...normalizar(hijos));
  return e;
}

// Formatea segundos como "m:ss.d" (por ejemplo 75.3 → "1:15.3").
export function formatTime(seg) {
  if (!isFinite(seg) || seg < 0) seg = 0;
  const m = Math.floor(seg / 60);
  const s = seg - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

// Mensaje flotante breve en la esquina (por ejemplo para errores).
export function toast(texto, tipo = "info") {
  const caja = $("toasts");
  if (!caja) return;
  const t = el("div", { class: `toast toast-${tipo}`, role: "status" }, texto);
  caja.append(t);
  setTimeout(() => t.classList.add("saliendo"), 3200);
  setTimeout(() => t.remove(), 3700);
}

// ¿El foco está en un campo donde se escribe? (para no disparar atajos).
export function escribiendo(objetivo) {
  if (!objetivo || !(objetivo instanceof Element)) return false;
  if (objetivo.isContentEditable) return true;
  const tag = objetivo.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const tipo = (objetivo.type || "text").toLowerCase();
    // Casillas y botones no "escriben": dejamos pasar los atajos.
    // (Los deslizadores sí cuentan: sus flechas mueven el valor.)
    return !["checkbox", "radio", "button", "color", "file"].includes(tipo);
  }
  return false;
}
