// Dibuja un fotograma del proyecto en el canvas: el clip bajo el cabezal + los textos.

import { state, clipAt, getMedia } from "./state.js";

// Canvas pequeño para el fondo desenfocado de "encajar": dibujar en pequeño y
// luego ampliar ya desenfoca, y así es mucho más rápido que desenfocar a tamaño real.
const fondo = document.createElement("canvas");
const fondoCtx = fondo.getContext("2d");

// Calcula dónde y a qué tamaño dibujar el video en modo "rellenar".
// offX/offY van de -1 a 1 y deciden qué parte se ve cuando sobra imagen.
export function fillRect(clip, vw, vh, W, H) {
  const escala = Math.max(W / vw, H / vh) * clip.zoom;
  const dw = vw * escala;
  const dh = vh * escala;
  const x = (W - dw) / 2 - (clip.offX * (dw - W)) / 2;
  const y = (H - dh) / 2 - (clip.offY * (dh - H)) / 2;
  return { x, y, dw, dh };
}

function dibujarVideo(ctx, clip, video, W, H) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  if (clip.fit === "fill") {
    const r = fillRect(clip, vw, vh, W, H);
    ctx.drawImage(video, r.x, r.y, r.dw, r.dh);
    return;
  }
  // "Encajar": fondo desenfocado del propio video y, encima, el video entero.
  fondo.width = Math.max(1, Math.round(W / 12));
  fondo.height = Math.max(1, Math.round(H / 12));
  const ec = Math.max(fondo.width / vw, fondo.height / vh);
  fondoCtx.filter = "blur(3px)";
  fondoCtx.drawImage(video, (fondo.width - vw * ec) / 2, (fondo.height - vh * ec) / 2, vw * ec, vh * ec);
  fondoCtx.filter = "none";
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(fondo, -W * 0.05, -H * 0.05, W * 1.1, H * 1.1);
  ctx.fillStyle = "rgba(0,0,0,0.35)"; // oscurece un poco el fondo
  ctx.fillRect(0, 0, W, H);
  const e = Math.min(W / vw, H / vh);
  ctx.drawImage(video, (W - vw * e) / 2, (H - vh * e) / 2, vw * e, vh * e);
}

// Parte un texto en líneas que quepan en "ancho" (respeta los saltos de línea escritos).
function partirLineas(ctx, texto, ancho) {
  const lineas = [];
  for (const parrafo of String(texto).split("\n")) {
    const palabras = parrafo.split(/\s+/).filter(Boolean);
    if (!palabras.length) {
      lineas.push("");
      continue;
    }
    let actual = "";
    for (const p of palabras) {
      const prueba = actual ? `${actual} ${p}` : p;
      if (ctx.measureText(prueba).width > ancho && actual) {
        lineas.push(actual);
        actual = p;
      } else actual = prueba;
    }
    lineas.push(actual);
  }
  return lineas;
}

function rectRedondeado(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function dibujarTexto(ctx, t, W, H) {
  if (!t.content.trim()) return;
  const k = Math.min(W, H) / 1080; // el tamaño está pensado para 1080 px
  const tam = t.size * k;
  ctx.font = `800 ${tam}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lineas = partirLineas(ctx, t.content, W * 0.86);
  const alto = tam * 1.2;
  const total = alto * lineas.length;
  const centroY = t.position === "top" ? H * 0.14 + total / 2 : t.position === "bottom" ? H * 0.84 - total / 2 : H / 2;
  let y = centroY - total / 2 + alto / 2;
  for (const linea of lineas) {
    if (t.style === "box" && linea) {
      const w = ctx.measureText(linea).width + tam * 0.6;
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      rectRedondeado(ctx, W / 2 - w / 2, y - alto / 2, w, alto, tam * 0.2);
      ctx.fill();
    }
    if (t.style === "outline") {
      ctx.lineJoin = "round";
      ctx.lineWidth = tam * 0.14;
      ctx.strokeStyle = "#000";
      ctx.strokeText(linea, W / 2, y);
    }
    if (t.style === "none") {
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = tam * 0.15;
    }
    ctx.fillStyle = t.color;
    ctx.fillText(linea, W / 2, y);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    y += alto;
  }
}

// Dibuja el fotograma del segundo state.time.
export function renderFrame(canvas) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const hit = clipAt(state.time);
  if (hit) {
    const video = getMedia(hit.clip.mediaId)?.video;
    // Mientras el siguiente clip está saltando, dejamos el último fotograma dibujado.
    if (state.playing && video?.seeking) return;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    if (video && video.readyState >= 2) dibujarVideo(ctx, hit.clip, video, W, H);
  } else {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
  }
  const fin = hit ? hit.end : 0;
  for (const t of state.texts) {
    // Los textos solo se ven mientras dura el video del proyecto.
    if (state.time >= t.start && state.time < t.end && state.time <= fin) dibujarTexto(ctx, t, W, H);
  }
}
