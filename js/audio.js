// Sonido con Web Audio.
// Hay UN único AudioContext, creado la primera vez que el usuario pulsa reproducir o exportar
// (los navegadores no dejan crear sonido sin un gesto del usuario).
// Cada <video> se conecta UNA sola vez: video → GainNode (volumen) → altavoces y → grabadora.

let ctx = null; // el AudioContext
let destino = null; // MediaStreamDestination: la "salida" que se graba al exportar
const nodos = new Map(); // id del video importado → { fuente, ganancia }

// Crea el contexto si hace falta y conecta los videos que aún no lo estén.
export function ensureAudio(listaMedia = []) {
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    ctx = new Ctx();
    destino = ctx.createMediaStreamDestination();
  }
  if (ctx.state === "suspended") ctx.resume();
  for (const m of listaMedia) connectMedia(m);
  return true;
}

// Conecta un video importado al grafo de audio (solo la primera vez).
export function connectMedia(m) {
  if (!ctx || nodos.has(m.id)) return;
  try {
    // createMediaElementSource no se puede llamar dos veces sobre el mismo elemento.
    const fuente = ctx.createMediaElementSource(m.video);
    const ganancia = ctx.createGain();
    fuente.connect(ganancia);
    ganancia.connect(ctx.destination); // para oír la vista previa
    ganancia.connect(destino); // para grabar al exportar
    nodos.set(m.id, { fuente, ganancia });
  } catch (e) {
    console.warn("No se pudo conectar el audio de", m.name, e);
  }
}

// Volumen de un video (0 = silencio, 1 = normal, 2 = doble).
export function setVolume(m, volumen) {
  const n = nodos.get(m.id);
  if (n) {
    if (Math.abs(n.ganancia.gain.value - volumen) > 0.001) n.ganancia.gain.value = volumen;
    m.video.volume = 1;
    m.video.muted = false;
  } else {
    // Sin Web Audio todavía: usamos el volumen del propio elemento (máximo 1).
    m.video.volume = Math.min(1, volumen);
    m.video.muted = volumen === 0;
  }
}

// Pista de audio que se mezcla con el video al exportar.
export function audioTracks() {
  return destino ? destino.stream.getAudioTracks() : [];
}
