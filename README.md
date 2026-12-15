# Tijera

Editor de video en el navegador para juntar y recortar clips, ponerlos en vertical (9:16), cuadrado (1:1) u horizontal (16:9), añadirles textos y descargar el video listo para redes. Los videos nunca salen de tu ordenador.

Inspirada en CapCut (solo como referencia de funciones). No es una app oficial ni contiene nada del original; mira [LEGAL.md](LEGAL.md).

## Funciones

- **Importar videos**: con el botón o arrastrándolos a la ventana. Aparecen en "Mis videos" con miniatura y duración.
- **Línea de tiempo**: añadir clips (doble clic, botón "+" o arrastrar a la pista), reproducir todo seguido, mover el cabezal, recortar arrastrando los bordes, dividir en el cabezal, reordenar arrastrando y borrar.
- **Formato y encuadre**: 9:16, 1:1 o 16:9. Cada clip en "rellenar" (con zoom y encuadre, también arrastrando sobre la vista previa) o "encajar" (con fondo desenfocado).
- **Textos**: contenido, tamaño, color, posición (arriba/centro/abajo), estilo (contorno, caja o sin estilo) y tiempo de inicio/fin; se mueven y estiran en su propia pista.
- **Exportar**: graba el proyecto en tiempo real con sonido y lo descarga como MP4 (si el navegador lo permite) o WebM.
- **Atajos**: Espacio (reproducir/pausar), S (dividir), Supr/Retroceso (borrar), ←/→ (un fotograma), Mayús+←/→ (un segundo).

## Probarla en tu ordenador

Desde la carpeta raíz de ClonaKit:

```bash
npm run probar -- tijera
```

Se abrirá en http://localhost:3000. Funciona mejor en Chrome o Edge actualizados (exportan en MP4); Firefox exporta en WebM.

## Publicarla en Vercel

Es una web estática (HTML, CSS y JavaScript sin build ni dependencias):

1. Sube la carpeta `app/` a un repositorio de GitHub (o usa `vercel` desde esa carpeta).
2. En Vercel, **Add New → Project**, importa el repositorio y, si `app/` no es la raíz, indica `app` como **Root Directory**.
3. Preset **Other**, sin comando de build y sin carpeta de salida.
4. Cada `git push` publica una nueva versión.

## Decisiones

- **Un `<video>` oculto por video importado** (no por clip): varios clips del mismo archivo comparten elemento, y así cada elemento se conecta a Web Audio una sola vez. Al pasar de un clip a otro se salta (seek) y se espera al evento `seeked` antes de reproducir; si el siguiente clip continúa justo donde va el video (tras dividir), no se salta y el paso es continuo.
- **El tiempo del proyecto lo marca el video que suena**: así imagen y sonido van siempre sincronizados.
- **Volumen de 0 a 200 %** por clip con un GainNode; "silenciar" pone la ganancia a 0.
- **Textos**: el tamaño se guarda pensando en un lado de 1080 px y se escala con el formato. Solo se ven mientras hay video (no alargan el proyecto). Si coinciden en el tiempo, en la pista se colocan en filas distintas.
- **Recortar desde el borde izquierdo** deja fijo el inicio del bloque y desplaza los clips siguientes (todo va siempre pegado, sin huecos).
- **Al importar el primer video**, si la línea de tiempo está vacía, se añade solo para empezar más rápido.
- **El fondo desenfocado** de "encajar" se dibuja en un canvas pequeño y se amplía: es mucho más rápido que desenfocar a tamaño completo.
- **Con el dedo**, la regla mueve el cabezal y el fondo de las pistas desplaza la línea de tiempo; los bloques se arrastran con eventos de puntero.
- **Ctrl + rueda** sobre la línea de tiempo hace zoom (además de los botones − / Ajustar / +).
