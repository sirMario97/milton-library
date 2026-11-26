# Milton Library

![El terminal de Milton](media/icon.png)

Un pequeño terminal en pixel art que vive en la barra lateral de VS Code. En su pantalla hay un ojo que parpadea, te sigue con la mirada y, de vez en cuando, opina sobre tu código.

Es un proyecto de fans inspirado en el **Milton Library Assistant** de *The Talos Principle*: el asistente de biblioteca que empieza ofreciendo ayuda y acaba cuestionando que seas una persona.

> Proyecto no oficial. No está afiliado a Croteam ni a Devolver Digital, ni cuenta con su respaldo. *The Talos Principle*, el personaje de Milton y sus textos son obra de **Croteam** y pertenecen a sus titulares; el autor de esta extensión no posee ningún derecho sobre ellos. El arte y casi todos los textos de la extensión son originales. Hay dos excepciones, y las dos se pueden desactivar: unas pocas frases breves citadas (24 del juego y una de otro juego de Croteam) y cuatro sonidos breves sacados de grabaciones del juego (ver [Frases del juego](#frases-del-juego), [Sonidos](#sonidos) y [Créditos y derechos](#créditos-y-derechos)).

## Qué hace

- **Un terminal dibujado a mano, píxel a píxel.** Carcasa crema, teclado integrado, luz azul y pantalla negra con texto crema, como los terminales del juego; la carcasa viene también en azul oscuro, dorado y negro (`milton.caseColor`). Se adapta al tamaño del panel y funciona con temas claros y oscuros. Mientras arrastras un borde del panel la imagen se estira; al soltar se redibuja nítida para el tamaño nuevo. Si arrastras la esquina (ancho y alto a la vez) hacia fuera, espera a que sueltes para crecer: ver [Desarrollo](#desarrollo).
- **El ojo de Milton.** Está hecho de caracteres diminutos, como el ojo en arte ASCII del original, a cualquier tamaño del panel. Parpadea muy de vez en cuando, tres o cuatro veces por minuto, con el pitido grave que da el terminal del juego cuando su ojo se mueve; se entrecierra cuando se aburre y se abre de golpe cuando algo va mal.
- **Atiende a lo que pasa.** Sigue el ratón por toda la pantalla, el cursor de texto mientras escribes, y se vuelve hacia el panel cuando arranca una compilación o una tarea, hacia arriba cuando empieza una depuración, hacia el explorador cuando creas o borras un archivo. Pero no vive pendiente de ti: parte del tiempo mira a donde le parece (ver [Cómo reparte su atención](#cómo-reparte-su-atención)).
- **Se duerme y se despierta solo.** Tras cinco minutos sin actividad se duerme. Duerme cinco minutos, se despierta a ver si ha cambiado algo y, si no, vuelve a dormirse. Cualquier actividad lo despierta al momento.
- **Habla.** Escribe sus comentarios en la pantalla, letra a letra y con un pitido por letra: cuando guardas un archivo con errores, cuando por fin los arreglas, cuando escribes un `TODO`, cuando falla una tarea, cuando empiezas a depurar, cuando sigues ahí de madrugada. En español o en inglés, y sin agobiar: entre un comentario espontáneo y el siguiente pasan al menos tres minutos (ver [Cada cuánto habla](#cada-cuánto-habla)).
- **Recuerda.** Lleva la cuenta de tus sesiones, tus `TODO` y las veces que guardaste con errores, y lo menciona (`Consultando user.prof...`).
- **Responde.** Haz clic en el terminal para que diga algo; a veces contesta con una frase del juego. Haz clic en el ojo si quieres molestarlo.
- **Su Archivo es viejo.** De vez en cuando la imagen da un tirón. Muy de tarde en tarde, uno de esos fallos deja ver durante un par de segundos un bloque del Archivo donde estaba el ojo: unas palabras se leen y las demás aparecen como los bytes en que están guardadas (ver [Lo que se cuela](#lo-que-se-cuela)).
- **Se enciende y se apaga, con sonido.** Haz clic en la luz azul de la carcasa para apagarlo: la imagen se colapsa en una línea y la pantalla queda negra. Un clic en cualquier parte del terminal lo vuelve a encender.

## Probarla

No hay nada que compilar ni dependencias que instalar.

1. Abre esta carpeta en VS Code (`Archivo > Abrir carpeta`), de modo que `package.json` quede en la raíz.
2. Pulsa `F5`, o ve a **Ejecutar y depurar** (`Ctrl+Mayús+D`), elige **Run Milton** y pulsa el triángulo verde.
3. Se abre **una segunda ventana** con el título `[Extension Development Host]`. Milton vive en esa ventana, no en la original.
4. La primera vez, el panel **Milton** se abre solo en el Explorador de esa ventana. Si no lo ves, haz clic en **👁 Milton** en la barra de estado (abajo a la derecha) o ejecuta **Milton: Mostrar el terminal** desde la paleta de comandos (`Ctrl+Mayús+P`).

También se puede arrancar desde una terminal, sin `F5`:

```powershell
code --extensionDevelopmentPath="<ruta a esta carpeta>"
```

Si la segunda ventana ya estaba abierta cuando cambió el código, recárgala para ver los cambios: `Ctrl+R` dentro de ella, o **Desarrollador: Recargar ventana**.

El panel se puede arrastrar a la barra lateral secundaria o al panel inferior. Si algo no va, **Ver > Salida** y el canal **Milton** muestran lo que está haciendo la extensión, incluido lo que dice y por qué.

## Cómo reparte su atención

Milton no mira el ratón todo el rato. Su tiempo se divide en tramos de unos segundos, y en cada uno o bien **sigue lo que ocurre** o bien **mira por su cuenta**:

| Seguimiento en toda la pantalla | Sigue lo que ocurre | Mira por su cuenta | Qué cuenta como «lo que ocurre» |
|---|---|---|---|
| Activado (por defecto) | 80% | 20% | El ratón en cualquier parte de la pantalla, además de todo lo de la fila siguiente |
| Desactivado | 20% | 80% | Solo lo que pasa dentro de la ventana de VS Code: el ratón sobre su panel, el cursor de texto, lo que señalas o desplazas en el editor, tareas, terminal, depuración, archivos |

Algunas cosas le llaman la atención aunque esté distraído: que hagas clic en él, que arranque o termine una tarea, que empiece una depuración, que guardes con errores.

El botón del ojo, en la cabecera del panel, detiene el seguimiento en toda la pantalla; mientras está detenido, el botón muestra un ojo cerrado y lo reanuda.

### Cómo sabe dónde está el cursor de texto

VS Code tampoco dice a las extensiones en qué punto de la pantalla está el cursor de texto, solo en qué línea y en qué carácter. Milton lo calcula: cuenta las filas visibles por encima del cursor y las columnas hasta él (un tabulador salta a la siguiente parada), las multiplica por el alto de línea y el ancho de carácter que salen de tus ajustes de `editor.fontSize` y `editor.lineHeight`, y suma lo que ocupan la barra de título, las pestañas y el margen de los números de línea. Para saber dónde está él mismo dentro de la ventana le basta con que el ratón pase una vez por su panel; lo recuerda entre sesiones y, hasta entonces, supone que está donde nace, abajo en la barra lateral izquierda.

Medido en una ventana real de VS Code, el punto calculado queda a menos de 20 píxeles del cursor de verdad, con el panel inferior abierto o cerrado. Hay casos en que acierta menos:

- **Ajuste de línea** (`editor.wordWrap`, activo por defecto en Markdown). Cada línea partida ocupa más de una fila y VS Code no dice cuántas, así que el punto queda más arriba de la cuenta.
- **Líneas muy largas** con el editor desplazado hacia la derecha: el punto se queda en el borde del editor.
- **Dos o más columnas de editores.** Supone que todas son igual de anchas y que el editor llega hasta el borde derecho de la ventana; con la barra lateral secundaria abierta, la segunda columna queda desviada.

Un ratón apoyado en la mesa tiembla un píxel de vez en cuando mientras se escribe. Eso no cuenta como movimiento: ni le aparta la mirada del cursor de texto ni le impide dormirse.

### El ratón en toda la pantalla

VS Code no le dice a ninguna extensión dónde está el puntero: un panel solo recibe el ratón mientras pasa por encima. Para seguirlo en toda la pantalla, Milton ejecuta un pequeño proceso auxiliar que lee la posición del puntero unas 30 veces por segundo, y nada más. Usa lo que cada sistema ya trae:

| Sistema | Proceso auxiliar | Estado |
|---|---|---|
| Windows | Windows PowerShell | Probado |
| macOS | `osascript` (JavaScript para Automatización) | Escrito, **sin probar en un Mac** |
| Linux | `python3` con X11 | Escrito, **sin probar en Linux** |

En Linux con Wayland, el proceso habla con XWayland, que solo conoce la posición del puntero mientras está sobre una ventana X11. Eso cubre la propia ventana de VS Code salvo que se haya iniciado como cliente Wayland nativo. Si el proceso no puede arrancar (falta `python3`, no hay pantalla X11), Milton lo anota en su registro, avisa una vez y se comporta como con el seguimiento desactivado.

El proceso informa la posición en las unidades del sistema, que no son las del panel. Milton aprende la equivalencia cuando el ratón pasa una vez por encima de él, y la reutiliza la próxima vez si la ventana sigue en el mismo sitio y con el mismo tamaño. Hasta entonces usa una estimación que basta para girar el ojo hacia el lado correcto.

La primera vez que arranca el proceso, Milton muestra un aviso que lo explica, con un botón para detenerlo.

## Sonidos

Milton tiene cuatro sonidos:

| Sonido | Cuándo suena |
|---|---|
| Encendido | al arrancar (la primera vez que su panel aparece en una sesión de VS Code), al reiniciarlo y al encenderlo |
| Apagado | al apagarlo |
| Movimiento del ojo | cuando parpadea, cuando cambia de gesto, cuando abre el ojo, y al dormirse y despertarse |
| Letra | un pitido por cada letra que escribe; los espacios no suenan |

Milton tiene dos voces. Una es para el encendido, el apagado y las letras, y en ella suena una cosa cada vez: el encendido y el apagado cortan lo que esté escribiendo. La otra es la de su ojo, que se oye también mientras escribe. Dos gestos seguidos (parpadear y fruncir el ceño a la vez) suenan como uno, y el ojo calla mientras suena el encendido o el apagado. Dormido no suena. Con varios Milton a la vista solo se oye uno.

**De dónde salen.** Hay dos juegos de los mismos cuatro sonidos, y `milton.gameSounds` elige entre ellos:

- **Del juego** (por defecto). Están recortados de grabaciones de *The Talos Principle* hechas por el autor del proyecto: el terminal al usarlo, el pitido grave que da cuando su ojo se mueve, el pitido agudo que suena mientras imprime texto y el terminal al dejarlo. Las grabaciones llevan también la música, el viento y los pasos del juego. Para quitarlos, de cada sonido se conservan solo las frecuencias que destacan sobre el fondo, medido en los instantes de antes y de después; por debajo de 1 kHz, donde manda la música, el apagado se queda sin nada. El pitido de letra es la media de los catorce que suenan en la grabación, que resultaron ser idénticos. Pertenecen a Croteam: ver [Créditos y derechos](#créditos-y-derechos).
- **Sintetizados** para esta extensión, a la manera de un monitor de tubo: el chasquido del relé, el golpe y el zumbido del tubo al cargarse, el silbido que sube, un pitido; y un zumbido corto para el ojo y un pitido para las letras. No son grabaciones de nada.

**Escribe al ritmo del juego.** En el juego el terminal da un pitido cada 67 ms mientras imprime. Milton escribe a ese ritmo, 15 letras por segundo, para que cada letra tenga el suyo. El texto de arranque pasa mucho más rápido y pita a ese mismo ritmo, con una pausa al final de cada línea, como se oye en el juego.

**Volumen.** `milton.soundVolume` es el volumen general. El pitido del ojo y el de las letras suenan bastante más bajos que el encendido, porque se oyen a todas horas; `milton.movementVolume` y `milton.typingVolume` los suben o bajan por separado: `100` es como vienen, `0` los calla y el máximo es `200`.

**Sonidos propios.** Indica los archivos en el ajuste `milton.soundFiles`:

```json
"milton.soundFiles": {
  "powerOn": "C:\\Users\\tu-usuario\\Sonidos\\encendido.wav",
  "powerOff": "C:\\Users\\tu-usuario\\Sonidos\\apagado.wav",
  "move": "C:\\Users\\tu-usuario\\Sonidos\\ojo.wav",
  "key": "C:\\Users\\tu-usuario\\Sonidos\\letra.wav"
}
```

Los archivos se quedan en tu equipo; la extensión no los distribuye. `WAV` (PCM de 16 bits) es lo recomendable: funciona en todos los sistemas y respeta el volumen, y para `key` es obligatorio. Otros formatos dependen del reproductor de cada sistema (`MP3` en Windows y macOS, `OGG` en Linux) y no están probados.

**Quién los reproduce.** El sistema operativo (PowerShell en Windows, `afplay` en macOS, `paplay`, `pw-play` o `aplay` en Linux), no el panel: VS Code no deja que un panel suene hasta que se hace clic en él, y el arranque quedaría mudo. En Windows, PowerShell tarda unas tres décimas de segundo en arrancar, demasiado para un pitido que acompaña a una letra; por eso se arranca al empezar y se deja abierto: cada sonido siguiente empieza en unos 10 ms. Son dos procesos, uno por voz, porque un programa de Windows solo reproduce un sonido cada vez y es el sistema el que mezcla lo que suenan programas distintos; así el pitido del ojo se oye encima de las letras sin cortarlas. Se cierran tras dos minutos sin sonidos y al apagar a Milton. En macOS y Linux se lanza el reproductor para cada sonido, y eso está **sin probar**.

Los pitidos de una frase no se mandan uno a uno. El panel avisa de en qué momento saldrá cada letra, y con eso se prepara un único archivo con un pitido en cada uno de esos momentos, que suena de una vez: el ritmo sale exacto aunque el sistema se retrase.

## Cada cuánto habla

Hay dos clases de frases:

- **Respuestas a un clic.** Si haces clic en el terminal, responde siempre. Unas cuatro de cada diez veces lo hace con una frase del juego (ver la sección siguiente).
- **Comentarios espontáneos**, sobre lo que haces. Estos van espaciados, y cuánto depende de `milton.chattiness`:

| `milton.chattiness` | Entre un comentario espontáneo y el siguiente pasan al menos |
|---|---|
| `quiet` | 10 minutos |
| `normal` (por defecto) | 3 minutos |
| `chatty` | 45 segundos |
| `mute` | no habla nunca por su cuenta |

Además, cada tema tiene su propia espera y no siempre da pie a un comentario. Con `normal`:

| Motivo | Vuelve a comentarlo como pronto a los | Probabilidad cada vez |
|---|---|---|
| Guardar con errores | 5 minutos | 55% |
| Arreglar los errores | 5 minutos | 60% |
| Una tarea que falla | 5 minutos | 55% |
| Empezar a depurar | 10 minutos | 50% |
| Escribir un `TODO`, pegar o borrar un bloque grande | 15 minutos | 60–70% |
| Volver tras una ausencia, despertarlo | 15 minutos | 50–90% |
| Un pensamiento suelto, sin motivo | 20 minutos | de media, uno cada media hora |

`quiet` reduce esas probabilidades a menos de la mitad y `chatty` casi las duplica. El saludo al encenderlo no cuenta como comentario espontáneo. El canal de salida **Milton** registra cada frase y su motivo, por si quieres saber por qué dijo algo.

## Frases del juego

Casi todo lo que dice Milton está escrito para esta extensión, imitando su voz. Además, al hacer clic en el terminal, unas cuatro de cada diez veces responde con una de las 24 frases breves que el personaje dice de verdad en *The Talos Principle* (2014), como «There is only me, and you, and an eternity of doubt.».

- Están en [src/quotes.js](src/quotes.js), separadas del resto.
- El inglés es literal, comprobado contra un registro de las sesiones del terminal del juego.
- El español es **traducción propia**, no la localización oficial del juego.
- Pertenecen a Croteam y se citan con atribución. Todavía no cuentan con su aprobación: antes de publicar la extensión hay que pedirla y, si no la dan, retirarlas vaciando las dos listas de ese archivo.
- El ajuste `milton.gameQuotes` las desactiva.

## Lo que se cuela

La imagen de Milton da un tirón de vez en cuando: de media, cada dos minutos. Uno de cada veinte de esos fallos (el 5%; de media, uno cada 40 minutos con Milton despierto) deja pasar algo más: durante unos dos segundos y medio, donde estaba el ojo se ve un bloque del Archivo.

- Es una frase. Parte de sus palabras se leen; las demás se han estropeado y aparecen como los bytes en que están guardadas, en hexadecimal (UTF-8). Quien convierta esos bytes en letras tiene la frase entera.
- Qué palabras se estropean cambia cada vez, así que con paciencia también se puede reconstruir una frase sin descifrar nada. En una pantalla pequeña se estropean menos, porque un byte ocupa el triple que una letra.
- Hay doce frases, escritas para esta extensión, en inglés y en español. Ninguna vuelve a salir hasta que han salido todas. No se listan aquí para no estropear la sorpresa: están en [src/hidden.js](src/hidden.js).
- Hay una más que no es de esta extensión y que sale siempre entera en bytes: una cita de otro juego de Croteam. Como las frases del juego, pertenece a Croteam, y `milton.gameQuotes` la quita.
- No sale mientras Milton habla o duerme, ni con `milton.crtEffects` desactivado, ni si VS Code está configurado para reducir el movimiento. Si Milton tiene algo que decir, el bloque desaparece y habla.
- La frecuencia es `LEAK_CHANCE` y los tiempos están en `LEAK`, en `media/milton.js`.

## Ajustes

| Ajuste | Valores | Por defecto |
|---|---|---|
| `milton.language` | `auto`, `en`, `es` | `auto` (el idioma de VS Code) |
| `milton.chattiness` | `mute`, `quiet`, `normal`, `chatty` | `normal` |
| `milton.gameQuotes` | responder a veces con frases del juego (y dejar salir la cita oculta) | activado |
| `milton.eyeStyle` | `ascii`, `human`, `serpent` | `ascii` |
| `milton.phosphor` | color del texto: `cream`, `green`, `amber`, `blue` | `cream` |
| `milton.caseColor` | color de la carcasa: `classic` (beis), `blue`, `gold`, `black` | `classic` |
| `milton.crtEffects` | líneas de barrido, brillo y fallos ocasionales | activado |
| `milton.showCaption` | repite lo que dice en texto normal bajo el terminal | desactivado |
| `milton.followEditor` | seguir el cursor de texto y lo que señalas o desplazas | activado |
| `milton.globalMouseTracking` | seguir el ratón en toda la pantalla | activado |
| `milton.sleepAfterMinutes` | minutos de inactividad antes de dormirse; `0` = nunca | `5` |
| `milton.sleepForMinutes` | minutos que dura la siesta; `0` = hasta que hagas algo | `5` |
| `milton.sound` | todos sus sonidos | activado |
| `milton.soundVolume` | volumen general, de `0` a `100` | `18` |
| `milton.typingVolume` | el pitido de cada letra, de `0` (en silencio) a `200` | `100` |
| `milton.movementVolume` | el pitido del ojo al parpadear o cambiar de gesto, de `0` a `200` | `100` |
| `milton.gameSounds` | usar los sonidos sacados del juego; desactivado, los sintetizados | activado |
| `milton.soundFiles` | archivos de sonido propios (`powerOn`, `powerOff`, `move`, `key`) | ninguno |

Si VS Code está configurado para reducir el movimiento, Milton no hace fallos de imagen ni anima el texto.

## Comandos

- **Milton: Mostrar el terminal** (`milton.show`); también el botón **👁 Milton** de la barra de estado
- **Milton: Decir algo** (`milton.speak`)
- **Milton: Encender o apagar el terminal** (`milton.power`); también la luz azul de la carcasa y el botón de la cabecera del panel
- **Milton: Reiniciar el terminal** (`milton.reboot`)
- **Milton: Abrir en el área del editor** (`milton.openPanel`)
- **Milton: Activar o desactivar el seguimiento del ratón en toda la pantalla** (`milton.toggleGlobalTracking`); también el botón del ojo de la cabecera del panel

## Privacidad

La extensión no envía nada a ninguna parte. Observa eventos del editor (guardados, número de errores, posición del cursor, tareas, terminal, depuración) solo para decidir qué decir y hacia dónde mirar, y guarda unos contadores en el almacenamiento local de VS Code.

Ejecuta dos tipos de procesos del sistema, todos locales: el que lee la posición del puntero (mientras el seguimiento en toda la pantalla está activado y hay un Milton a la vista) y los que reproducen los sonidos (en Windows son dos, que quedan abiertos mientras Milton suena y se cierran tras dos minutos de silencio; en macOS y Linux, uno por sonido, que dura lo que el sonido). Apagado, Milton no ejecuta ninguno.

## Desarrollo

Todo es JavaScript sin paso de compilación.

```
extension.js          punto de entrada
src/controller.js     paneles, comandos, ajustes, encendido y apagado
src/brain.js          cuándo habla y qué dice (esperas, probabilidades)
src/lines.js          las frases originales, en inglés y español
src/quotes.js         las frases citadas del juego
src/hidden.js         las frases que se cuelan en un fallo de imagen
src/observer.js       qué está haciendo quien programa
src/pointer.js        procesos auxiliares que leen el puntero (Windows, macOS, Linux)
src/sound.js          reproducción de los sonidos con el sistema operativo
media/milton.js       el dibujo y el comportamiento del ojo (corre dentro del panel)
media/font.js         la tipografía de 5x7 píxeles
media/sounds/         los sonidos: game/ (del juego) y synth/ (sintetizados)
media/original recording/  las grabaciones del juego de las que salen (no se empaquetan ni van al repositorio)
test/                 pruebas y banco de capturas
```

**Pruebas de lógica.** No hace falta Node: sirve el que trae VS Code.

```bash
ELECTRON_RUN_AS_NODE=1 "<ruta a>/Code.exe" test/unit/run.js
```

**Pruebas de integración.** Corren dentro de una ventana real de VS Code: configuración de depuración **Integration tests**. Esa configuración usa tu perfil, cambia y restaura varios ajustes de Milton y **hace sonar sus sonidos varias veces**; para no tocar tu perfil, lánzalas en una instancia aparte añadiendo `--user-data-dir` y `--extensions-dir` con carpetas temporales a `Code.exe --extensionDevelopmentPath=... --extensionTestsPath=.../test/integration/index.js`.

Cuatro de ellas necesitan mirar dentro de la ventana de VS Code, y tres de esas mover el ratón en ella: la que comprueba que Milton sitúa el cursor de texto donde está de verdad, la que arrastra el borde de la barra lateral para ver que no se redibuja hasta que el arrastre termina, la que arrastra la esquina de su panel para ver que no parpadea y la que cambia el color de la carcasa y deja pasar un bloque del Archivo para leerlo de la pantalla. Para eso añade `--remote-debugging-port=9333` a esa línea y define la variable de entorno `MILTON_CDP_PORT=9333`. Sin eso, esas cuatro pruebas se saltan. Si la del cursor falla tras una actualización de VS Code, es que cambió el tamaño de alguna barra: el mensaje da las medidas reales, y las que Milton supone están en `CHROME`, en `media/milton.js`.

**Por qué no crece mientras se arrastra la esquina.** Al arrastrar la esquina de un panel, VS Code lo recoloca dos veces por cada movimiento del ratón: primero con el ancho nuevo y la altura que tenía antes de empezar el arrastre, y después con la altura nueva. La página de dentro recibe los dos tamaños (medido: `300x120, 300x124, 303x120, 303x128…`) y durante uno o varios fotogramas tiene de verdad la altura vieja: lo que dibuje por debajo no se ve. Si Milton siguiera cada tamaño, saltaría entre dos tamaños durante todo el arrastre. Por eso, cuando un lado vuelve una y otra vez a la misma medida mientras el otro cambia, se queda con la menor de las dos (`steadySize` en `media/milton.js`) y se redibuja cuando el vaivén cesa.

**Banco de comportamiento.** `test/harness/behaviour.html` simula horas de uso en un segundo y mide lo que una captura no enseña: cuánto dura un parpadeo y cada cuánto parpadea, qué gestos y qué letras manda a sonar y si cada pitido cae en el fotograma de su letra, qué parte del tiempo sigue al ratón, dónde cree que está el cursor de texto, qué pasa mientras el panel cambia de tamaño, cuándo se duerme y se despierta, qué hace el interruptor, y si cada frase oculta cabe en una pantalla de barra lateral, se descifra bien y sale uno de cada veinte fallos. Ábrelo en un navegador para ver el resultado.

**Banco de capturas.** `test/harness/sheet.html?set=moods` (también `gaze`, `blink`, `sizes`, `small`, `resize`, `resizeW`, `power`, `text`, `boot`, `themes`, `cases`, `leak`, `far`) muestra muchos estados a la vez en un navegador. `test/harness/make-sim.js` genera `sim.html`, la misma página que usa la extensión con una simulación de VS Code detrás. El icono (`media/icon.png`) es una captura de `test/harness/icon.html`.

**Sonidos.** Los dos juegos se rehacen con `test/harness/render-sounds.js`, que sirve el proyecto a un Chrome sin ventana y guarda los `WAV` que la página le devuelve:

```bash
ELECTRON_RUN_AS_NODE=1 "<ruta a>/Code.exe" test/harness/render-sounds.js game recortes.png
ELECTRON_RUN_AS_NODE=1 "<ruta a>/Code.exe" test/harness/render-sounds.js synth
```

- `game` usa `test/harness/game-sounds.html`, que recorta y limpia los sonidos de `media/original recording/milton.mp4` y `milton_2.mp4` y los deja en `media/sounds/game/`. Hace falta un navegador porque es quien sabe leer el audio de esos vídeos; aquí no hay ffmpeg. La imagen opcional enseña cada grabación y su resultado como espectrogramas: es la manera de juzgar un cambio sin oírlo. Los puntos de corte y los umbrales están al final de la página, y se pueden mover con parámetros en la dirección.
- `synth` usa `test/harness/make-sounds.html`, el taller de los sintetizados, que también se puede abrir a mano para escucharlos y descargarlos; los deja en `media/sounds/synth/`.

Todos los archivos van a nivel máximo. Cuánto suena cada uno frente a los demás se decide en `MIX`, en `src/sound.js`.

**Añadir frases.** Las originales están en `src/lines.js`, con unas notas sobre la voz del personaje. Las pruebas comprueban que cada frase exista en los dos idiomas y que la tipografía pueda dibujar todos sus caracteres. Las ocultas están en `src/hidden.js` y tienen un límite más: 44 caracteres, para que quepan con parte en bytes en la pantalla de una barra lateral (14 caracteres por 6 filas).

**Añadir una carcasa.** Los colores están en `CASES`, en `media/milton.js`: cinco tonos del cuerpo, del borde iluminado al más oscuro, y el de lo impreso. El nombre nuevo va también en `milton.caseColor`, en `package.json`.

## Créditos y derechos

*The Talos Principle* es una obra de **Croteam**, publicada por Devolver Digital y escrita por Tom Jubert y Jonas Kyratzes. El juego, el personaje de Milton (Milton Library Assistant), su nombre y todos sus textos pertenecen a sus titulares. El autor de esta extensión no posee ningún derecho sobre ellos ni afirma tenerlo.

- Las frases de [src/quotes.js](src/quotes.js) son citas literales del juego: su autoría y sus derechos son de Croteam. También lo es una de las frases ocultas (`SEALED`, en [src/hidden.js](src/hidden.js)), citada de *Serious Sam: The First Encounter* (Croteam, 2001). `milton.gameQuotes` las desactiva todas.
- Los cuatro sonidos de `media/sounds/game/` están recortados de grabaciones del juego: sus derechos son de Croteam. Se desactivan con `milton.gameSounds`.
- Todo lo demás (código, dibujo, tipografía, los sonidos de `media/sounds/synth/` y el resto de los textos) es original de este proyecto.
- Es un proyecto de fans, gratuito, sin relación comercial con Croteam ni con Devolver Digital y sin su respaldo.

El mismo aviso acompaña a la extensión en [NOTICE.md](NOTICE.md).

## Publicar

Para empaquetar hace falta Node.js (`npx @vscode/vsce package`). Antes conviene:

- añadir `publisher` y `repository` a `package.json` y quitar `"private": true`;
- elegir una licencia para el código;
- pedir a Croteam su aprobación para las frases citadas, o retirarlas (`src/quotes.js`, y `SEALED` en `src/hidden.js`);
- pedirla también para los sonidos sacados del juego, o retirarlos: basta con borrar `media/sounds/game/`, y Milton usa entonces los sintetizados;
- probar los procesos auxiliares en macOS y Linux;
- mantener el aviso de proyecto no oficial y distribuirla gratis.

`reports/Narrativa de Talos Principle y Milton.md` reúne la investigación en la que se basa el proyecto, con los detalles de publicación y de propiedad intelectual.
