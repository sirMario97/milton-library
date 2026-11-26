# Cambios

## 0.2.0

- **Parpadeo.** Cada parpadeo dura un 30% más (0,33 s en lugar de 0,23 s) y parpadea mucho menos: 3 o 4 veces por minuto en lugar de 16, también cuando hay movimiento en pantalla. Entre un parpadeo y el siguiente pasan al menos 10 s.
- **Habla más espaciado.** Entre un comentario espontáneo y el siguiente pasan al menos 3 minutos con `normal` (antes 45 s), 10 minutos con `quiet` (antes 2,5) y 45 s con `chatty` (antes 15). Guardar con errores, arreglarlos o una tarea fallida no se comentan más de una vez cada 5 minutos (antes 2 o 3). Un clic sigue teniendo respuesta siempre.
- **Mira de verdad al cursor de texto.** Su posición se calculaba como una fracción de la ventana, y con el panel inferior abierto el ojo miraba hasta 400 píxeles más abajo de donde se escribía. Ahora se calcula por fila y columna, con el tamaño de letra del editor, y queda a menos de 20 píxeles. Al escribir una línea nueva al final de la página, el desplazamiento del editor ya no le hace mirar al centro.
- **Ojo siempre de caracteres.** En paneles pequeños el ojo dejaba de dibujarse con caracteres y pasaba a líneas. Ahora es de caracteres a cualquier tamaño.
- **Seguimiento del ratón en toda la pantalla activado por defecto**, con procesos auxiliares para Windows, macOS y Linux (los dos últimos, sin probar). El botón del ojo lo detiene.
- **Atención repartida.** Con el seguimiento activado, Milton sigue lo que ocurre el 80% del tiempo y mira por su cuenta el 20%; desactivado, al revés, y solo atiende a lo que pasa dentro de la ventana.
- **Más cosas que le llaman la atención.** Tareas y compilaciones, terminal, depuración, archivos creados o borrados, cambios de pestaña, desplazamiento del editor.
- **Sueño por ciclos.** Se duerme tras 5 minutos sin actividad, duerme 5 minutos, se despierta solo y vuelve a dormirse si nada cambia. Nuevo ajuste `milton.sleepForMinutes`.
- **Encendido y apagado.** La luz azul de la carcasa apaga el terminal; un clic lo enciende. También hay comando y botón en la cabecera. Apagado, no habla ni ejecuta procesos.
- **Sonidos.** Cuatro: el encendido, el apagado, un pitido grave cuando su ojo parpadea o cambia de gesto y un pitido agudo por cada letra que escribe. Vienen en dos juegos: recortados y limpiados de grabaciones del juego (por defecto) y sintetizados para la extensión (`milton.gameSounds`). El ojo se oye también mientras escribe. Ajustes de volumen general (por defecto `18`), del ojo y de las letras, y de archivos propios (`milton.sound`, `milton.soundVolume`, `milton.movementVolume`, `milton.typingVolume`, `milton.soundFiles`).
- **Escribe al ritmo del juego:** 15 letras por segundo en lugar de 30, que es la cadencia de los pitidos del terminal, para que cada letra tenga el suyo.
- En Windows los sonidos ya no llegan con retraso: los procesos que los reproducen (uno para su voz y otro para su ojo) se quedan abiertos mientras hacen falta, y cada sonido empieza en unos 10 ms en lugar de 300.
- **Frases del juego.** Al hacer clic, Milton responde a veces con una de 24 frases breves citadas de *The Talos Principle*. Ajuste `milton.gameQuotes`.
- **Carcasas.** El terminal viene también en azul oscuro, dorado y negro, además del beis del juego. Ajuste `milton.caseColor`.
- **Lo que se cuela.** Uno de cada veinte fallos de imagen (de media, uno cada 40 minutos) deja ver un par de segundos un bloque del Archivo donde estaba el ojo: una frase con parte de las palabras legibles y el resto en hexadecimal. Doce frases propias, en los dos idiomas, y una cita oculta de otro juego de Croteam, entera en bytes, que `milton.gameQuotes` quita.
- Corregido: con el zoom o la escala de pantalla distintos de lo supuesto, un barrido rápido del ratón impedía calibrar el seguimiento en toda la pantalla.
- **Cambiar el tamaño del panel ya no lo descompone.** Antes se redibujaba entero en cada píxel del arrastre: el teclado aparecía y desaparecía, el monitor encogía 12 píxeles y volvía a crecer, y todos los caracteres del ojo cambiaban a la vez. Ahora, mientras arrastras, la imagen que ya tiene solo se estira, sin retraso, y se redibuja una vez cuando el tamaño se queda quieto. Además, al crecer el panel el monitor ya nunca encoge.
- **Arrastrar la esquina del panel ya no lo hace parpadear.** Al cambiar ancho y alto a la vez, VS Code le da al panel, en cada movimiento del ratón, primero la altura de antes del arrastre y enseguida la nueva; Milton saltaba entre su tamaño grande y una miniatura. Ahora reconoce ese vaivén y, mientras dura, usa solo el espacio que está en todos los fotogramas: no crece hasta que sueltas la esquina (unos 0,6 s después) y, si reduces, encoge con el panel.
- Corregido: el temblor de un píxel de un ratón en reposo contaba como movimiento; le apartaba la mirada del cursor de texto y no le dejaba dormirse.
- Corregido: un guardado automático en mitad de la escritura le hacía mirar a la pestaña.
- El canal de salida **Milton** registra ahora lo que dice y por qué.
- **Créditos y derechos.** El README, el nuevo `NOTICE.md` y la descripción de la extensión dicen que *The Talos Principle*, Milton y las frases citadas son de Croteam, y que el autor de la extensión no posee derechos sobre ellos. Lo mismo para los sonidos sacados del juego.

## 0.1.0

Primera versión.

- Terminal en pixel art en el Explorador, con ojo en estilo ASCII, humano o de serpiente.
- El ojo parpadea, cambia de expresión, se duerme y sigue el ratón sobre el panel, el cursor de texto en el editor y, en Windows y de forma opcional, el ratón en toda la pantalla.
- Comentarios en pantalla, en inglés y español, sobre guardados con errores, arreglos, `TODO`, tareas, depuración, pegados y borrados grandes, horas y ausencias.
- Cuatro colores de pantalla y ajustes de frecuencia, subtítulo y efectos.
- El panel se abre solo la primera vez; después, el botón **Milton** de la barra de estado lo trae a la vista.
