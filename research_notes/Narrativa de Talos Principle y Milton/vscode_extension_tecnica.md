# Extensión de VS Code con el ojo de Milton: notas técnicas, de publicación y de propiedad intelectual

Consulta hecha el 2026-11-25. La versión estable de VS Code ese día es la 1.147, publicada el 18 de noviembre de 2026 ([VS Code updates](https://code.visualstudio.com/updates)). Los datos atribuidos a un archivo de código (`package.json`, `extension.ts`, `vscode.d.ts`) salen de leer ese archivo en la rama principal de su repositorio. Las cifras de instalación vienen de la API pública de la galería del Marketplace (`extensionquery`) y de la API de Open VSX. Las citas textuales se dejan en inglés; las que proceden de páginas web pasaron por una herramienta de extracción y conviene cotejarlas con la página antes de reproducirlas literalmente. Cuando un dato viene solo del resumen de un buscador y no de la página abierta, la viñeta lo dice.

## 1. Panorama: cómo están hechas vscode-pets, vscode-pokemon y otras extensiones de compañía

### Conclusión principal (Takeaway)

vscode-pets y vscode-pokemon comparten diseño: una vista webview contribuida al Explorer, con opción de abrirla como pestaña de editor; un extension host que guarda la colección y marca el ritmo con un mensaje `tick` cada 100 ms; y un GIF animado por cada estado de la mascota. El antecedente más cercano al proyecto es Eyes (`precipi.eyes`), unos ojos que siguen el ratón dentro de su vista y el caret fuera de ella, escritos en JavaScript sin paso de compilación.

### Hallazgos con fuente (Cited Findings)

#### vscode-pets (`tonybaloney.vscode-pets`)

- Suma 2,786,320 instalaciones, tiene valoración 4.93 con 125 reseñas, va en la versión 1.37.0 (actualizada el 2026-11-04) y se publicó el 2021-02-22 — [Marketplace: vscode-pets](https://marketplace.visualstudio.com/items?itemName=tonybaloney.vscode-pets)
- En Open VSX registra 223,094 descargas de la misma versión — [Open VSX: vscode-pets](https://open-vsx.org/extension/tonybaloney/vscode-pets)
- El repositorio tiene 4,207 estrellas, 562 forks y 1,535 commits; está escrito en TypeScript con licencia MIT y su último push es del 2026-11-20 — [GitHub: tonybaloney/vscode-pets](https://github.com/tonybaloney/vscode-pets)
- La documentación la describe así: "An extension for VS Code that puts pets in your editor to keep you company whilst you code." — [docs de vscode-pets](https://tonybaloney.github.io/vscode-pets/)
- La vista se declara en `contributes.views.explorer` con `"type": "webview"`, `id` `petsView` y `when: "vscode-pets.position == 'explorer'"`. El host mantiene esa context key con `executeCommand('setContext', 'vscode-pets.position', …)` — [package.json](https://github.com/tonybaloney/vscode-pets/blob/main/package.json); [extension.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts)
- El ajuste `vscode-pets.position` acepta `explorer` (valor por defecto) y `panel`. Con `panel`, el comando `vscode-pets.start` llama a `createWebviewPanel('petCoding', 'Pet Panel', vscode.ViewColumn.Two, …)`, así que la mascota queda en una pestaña de la segunda columna de editores y no en la región Panel inferior. Ese panel se restaura al reiniciar con `registerWebviewPanelSerializer` — [package.json](https://github.com/tonybaloney/vscode-pets/blob/main/package.json); [extension.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts)
- Hay tres salidas de compilación. El host se compila con `tsc` a `./out/extension/extension.js` (campo `main`). El código del webview se empaqueta con webpack en `media/main-bundle.js`. Un tercer bundle con `target: 'webworker'` genera `./dist/web/extension-web.js` (campo `browser`) para VS Code en el navegador — [package.json](https://github.com/tonybaloney/vscode-pets/blob/main/package.json); [webpack.config.js](https://github.com/tonybaloney/vscode-pets/blob/main/webpack.config.js)
- El código se reparte en `src/extension/extension.ts` (host), `src/panel/` (webview, con `main.ts`, `basepettype.ts`, `states.ts`, `sequences.ts`, `pets.ts`, `ball.ts`, `themes.ts`, `effects/` y un archivo por mascota en `pets/`) y `src/common/` (tipos, nombres y localización) — [árbol src de vscode-pets](https://github.com/tonybaloney/vscode-pets/tree/main/src)
- El host registra los comandos, un `StatusBarItem` con el icono `$(squirrel)` que ejecuta `vscode-pets.spawn-pet`, el proveedor de la vista con `registerWebviewViewProvider` y un listener de `onDidChangeConfiguration` — [extension.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts)
- El ritmo de la animación lo marca el host. El contenedor del webview crea `setInterval(() => this.tick(), 100)` y cada tick envía `postMessage({ command: 'tick' })`. `PetPanel.tick()` solo envía si `this._panel.visible`; el proveedor de la vista del Explorer envía siempre que la vista esté resuelta. En el webview, cada `tick` ejecuta `allPets.seekNewFriends()`, el `nextFrame()` de cada mascota y `saveState()` — [extension.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts); [main.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/panel/main.ts)
- Los mensajes del host al webview son `throw-with-mouse`, `throw-ball`, `spawn-pet`, `list-pets`, `roll-call`, `delete-pet`, `reset-pet`, `pause-pet`, `disable-effects` y `tick`. El webview contesta con `list-pets`, `info` y `error`, y el host muestra `alert` e `info` con `showErrorMessage` y `showInformationMessage` — [main.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/panel/main.ts); [extension.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts)
- Cada mascota es un `<img class="pet">` acompañado de un `div.collision` y un `div.bubble` para el globo de texto. El sprite cambia con `` this.el.src = `${this.petRoot}_${face}_8fps.gif` ``, y en `media/dog/` hay archivos como `brown_idle_8fps.gif`, `brown_walk_8fps.gif`, `brown_run_8fps.gif`, `brown_swipe_8fps.gif`, `brown_lie_8fps.gif` y `brown_with_ball_8fps.gif`. El HTML incluye además tres `<canvas>` (`ballCanvas`, `foregroundEffectCanvas`, `backgroundEffectCanvas`) — [basepettype.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/panel/basepettype.ts); [main.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/panel/main.ts); [media/dog](https://github.com/tonybaloney/vscode-pets/tree/main/media/dog)
- El comportamiento es una máquina de estados con valores como `sit-idle`, `walk-right`, `run-left`, `lie`, `wall-hang-left`, `climb-wall-left`, `jump-down-left`, `land`, `swipe`, `idle-with-ball`, `chase` y `chase-friend`. Cada estado declara un `spriteLabel` y un `holdTime` medido en ticks (50 para `idle`, 15 para `swipe`) — [states.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/panel/states.ts)
- El ratón solo interviene dentro del webview. El `div` de colisión de cada mascota escucha `mouseover` y dispara `swipe()`, y el ajuste `vscode-pets.throwBallWithMouse` permite lanzar la pelota con el ratón — [main.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/panel/main.ts); [package.json](https://github.com/tonybaloney/vscode-pets/blob/main/package.json)
- El estado vive en dos sitios. La lista de mascotas extra (tipos, colores y nombres) se guarda en `context.globalState` bajo claves `vscode-pets.extra-pets.*` y se marca con `setKeysForSync`. La posición y el estado de cada mascota se guardan en el webview con `getState()` y `setState()` — [extension.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts); [main.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/panel/main.ts)
- El HTML lleva la CSP `default-src 'none'; style-src ${webview.cspSource} 'nonce-${nonce}'; img-src ${webview.cspSource} https:; script-src 'nonce-${nonce}'; font-src ${webview.cspSource};`. Las opciones del webview son `enableScripts: true` y `localResourceRoots` limitado a la carpeta `media` — [extension.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts)
- La hoja `pets.css` toma colores y tipografía de `--vscode-foreground`, `--vscode-font-family` y `--vscode-editor-background`, y el host pasa el `ColorThemeKind` al webview — [pets.css](https://github.com/tonybaloney/vscode-pets/blob/main/media/pets.css); [extension.ts](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts)
- Tiene siete ajustes: `vscode-pets.petColor`, `petType` (26 tipos, por defecto `cat`), `petSize` (`nano`, `small`, `medium`, `large`; por defecto `nano`), `position`, `theme` (`none`, `forest`, `castle`, `beach`, `winter`, `autumn`, `library`, `barn`), `throwBallWithMouse` y `disableEffects` — [package.json](https://github.com/tonybaloney/vscode-pets/blob/main/package.json)
- Tiene diez comandos: `vscode-pets.start`, `throw-with-mouse`, `throw-ball`, `export-pet-list`, `import-pet-list`, `spawn-pet`, `delete-pet`, `remove-all-pets`, `roll-call` y `change-theme`. Cuatro aparecen como botones en el menú `view/title` de la vista — [package.json](https://github.com/tonybaloney/vscode-pets/blob/main/package.json)
- Declara `engines.vscode` `^1.73.0` y se activa con `onStartupFinished`, además de `onView` y `onCommand` — [package.json](https://github.com/tonybaloney/vscode-pets/blob/main/package.json)
- La interfaz está traducida con archivos `package.nls.*.json` para 15 idiomas o variantes, español incluido, y las traducciones se gestionan en Crowdin — [GitHub: tonybaloney/vscode-pets](https://github.com/tonybaloney/vscode-pets)
- El arte es de terceros y cada pieza lleva crédito. Los gatos son de seethingswarm, los perros de NVPH Studio, y Clippy, Rocky, Zappy, el pato de goma y otros son de Marc Duiker. El README de `media` avisa: "The author of the cats has asked that we don't freely distribute the cat assets in GitHub." — [docs/credits.md](https://github.com/tonybaloney/vscode-pets/blob/main/docs/credits.md); [media/README.md](https://github.com/tonybaloney/vscode-pets/blob/main/media/README.md)

#### vscode-pokemon (`jakobhoeg.vscode-pokemon`)

- Suma 277,110 instalaciones, tiene valoración 5 con 14 reseñas, va en la versión 5.0.2 (actualizada el 2026-08-29) y se publicó el 2024-12-01 — [Marketplace: vscode-pokemon](https://marketplace.visualstudio.com/items?itemName=jakobhoeg.vscode-pokemon)
- En Open VSX registra 98,736 descargas — [Open VSX: vscode-pokemon](https://open-vsx.org/extension/jakobhoeg/vscode-pokemon)
- El repositorio tiene 409 estrellas, 62 forks y 1,159 commits, y se creó el 2024-11-29 — [GitHub: jakobhoeg/vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon)
- El README declara su origen: "This repository is inspired by and based on vscode-pets by tonybaloney." — [README de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/README.md)
- El manifiesto repite la estructura de vscode-pets: vista `pokemonView` en `views.explorer` con `"type": "webview"` y `when: "vscode-pokemon.position == 'explorer'"`, evento `onWebviewPanel:pokemonCoding`, campos `main` y `browser`, y los mismos scripts de `tsc` y webpack — [package.json de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/package.json)
- Tiene seis ajustes: `vscode-pokemon.pokemonSize` (por defecto `medium`), `position` (`panel` o `explorer`), `theme` (`none`, `forest`, `castle`, `beach`), `defaultPokemon` (lista de objetos con `type`, `name`, `shiny` y `pool`), `shinyOdds` (por defecto 8192, mínimo 1) y `pokemonLanguage` (`auto`, `en-US`, `fr-FR`, `de-DE`, `ja-JP`) — [package.json de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/package.json)
- Tiene diez comandos (entre ellos `vscode-pokemon.start`, `spawn-pokemon`, `spawn-random-pokemon`, `delete-pokemon`, `roll-call`, `export-pokemon-list` e `import-pokemon-list`) y cuatro atajos por defecto: `alt+shift+w`, `alt+shift+q`, `alt+shift+d` y `alt+shift+backspace` — [package.json de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/package.json)
- Los sprites están en `media/gen1` a `media/gen5`, con una carpeta por especie y cuatro GIF en cada una: `default_idle_8fps.gif`, `default_walk_8fps.gif`, `shiny_idle_8fps.gif` y `shiny_walk_8fps.gif`. La carpeta `media` contiene 2,446 GIF en total — [media de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/tree/main/media)
- La colección se conserva entre sesiones: "The extension automatically saves your current Pokémon between sessions." — [README de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/README.md)
- El README presume de que la extensión aparece en una captura de las notas de la versión 1.101 de VS Code: "Seen used by engineers at Microsoft!" — [README de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/README.md)
- El README dice que las traducciones cubren las generaciones 1 a 4 y que la quinta llegará "when possible", pero el árbol del repositorio ya contiene `media/gen5` y `l10n/pokemon/*/gen5.json` — [README de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/README.md); [media de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/tree/main/media)

#### Extensiones cuyo personaje sigue el cursor

- Eyes (`precipi.eyes`) tiene 1,788 instalaciones, va en la versión 0.0.3 del 2026-06-30 y se describe como "A pair of googly eyes that follow your cursor in VS Code. Inspired by vscode-pets." — [Marketplace: Eyes](https://marketplace.visualstudio.com/items?itemName=precipi.eyes)
- Su README explica el límite y la solución: "a webview can't read the OS cursor outside its own area, so the eyes track the **real mouse while it's over the Eyes view**, and otherwise look toward your **text cursor (caret)** in the active editor." — [README de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/README.md)
- Eyes contribuye la vista `eyes.view` a `views.explorer` con `"type": "webview"` y `"visibility": "visible"`, declara `engines.vscode` `^1.74.0` y su `main` es `./extension.js`, sin compilación: "This is a zero-build extension (plain JavaScript — no compile step)" — [package.json de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/package.json); [README de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/README.md)
- Dentro de la vista, el script escucha `mousemove` en `window` y `mouseenter` y `mouseleave` en el contenedor. Con el ratón dentro, cada pupila apunta con `Math.atan2` hacia `(clientX, clientY)` desde el centro del ojo, con un alcance `Math.min(Math.hypot(dx, dy) / 6, 1)` y un muelle amortiguado (`stiff = 0.16`, `damp = 0.72`). El bucle usa `requestAnimationFrame` y se detiene solo cuando ya nada se mueve — [media/eyes.js](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/media/eyes.js)
- Fuera de la vista, el host escucha `onDidChangeTextEditorSelection`, `onDidChangeActiveTextEditor` y `onDidChangeTextEditorVisibleRanges`, agrupa los eventos con un retardo de 60 ms y envía `{ type: 'look', x, y }` solo si la vista está visible. La mirada vertical sale de la posición de la línea del caret dentro de `visibleRanges`; la horizontal, de `character / Math.max(24, lineLen)` llevada al rango 0.15 a 0.90, porque "The view usually docks left of the editor, so the horizontal range stays editor-ward (rightish)". Sin editor activo, la mirada por defecto es `x = 0.55, y = 0` — [extension.js de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/extension.js)
- El parpadeo se programa con `setTimeout` a intervalos aleatorios, a veces como guiño de un solo ojo. Se desactiva si `prefers-reduced-motion: reduce` está activo y se pausa en el evento `visibilitychange` cuando `document.hidden` es verdadero — [media/eyes.js](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/media/eyes.js)
- Eyes registra el proveedor con `webviewOptions: { retainContextWhenHidden: true }`, usa una CSP con nonce generado por `crypto.randomBytes(16).toString('hex')` y espera un mensaje `ready` del webview antes de enviarle el estado inicial — [extension.js de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/extension.js)
- Las notas de trabajo del autor cuentan que en la primera versión la vista vivía en un contenedor propio de la Activity Bar, que eso daba una mala primera impresión porque había que pulsar un icono, y que por eso la movió al Explorer. También anotan que el manifiesto no permite fijar la vista en la parte alta del Explorer — [Worklog de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/docs/Worklog_0630.md)
- Oneko Pet Cat (`ParthSadaria.oneko-cat`) tiene 3,373 instalaciones y va en la versión 1.0.3. Es un único `extension.js` con la vista `onekoView` en el Explorer y `activationEvents: ["*"]` — [Marketplace: Oneko Pet Cat](https://marketplace.visualstudio.com/items?itemName=ParthSadaria.oneko-cat); [package.json de oneko-vscode](https://github.com/Parthsadaria/oneko-vscode/blob/HEAD/package.json)
- El gato de Oneko persigue el cursor solo dentro de su vista: el seguimiento parte de `container.addEventListener('mousemove', …)` con coordenadas `e.clientX - r.left`. La animación corre con `setInterval(frame, 100)`, el sprite usa `image-rendering: pixelated`, la vista se registra con `retainContextWhenHidden: true` y la CSP permite `'unsafe-inline'` en scripts y estilos. El README acredita "Original concept: oneko.js by adryd325" — [extension.js de oneko-vscode](https://github.com/Parthsadaria/oneko-vscode/blob/HEAD/extension.js); [GitHub: Parthsadaria/oneko-vscode](https://github.com/Parthsadaria/oneko-vscode)

#### Otras extensiones del nicho

Instalaciones según el Marketplace el 2026-11-25.

| Extensión | Instalaciones | Qué hace, según su ficha | Fuente |
| --- | --- | --- | --- |
| Power Mode (`hoovercj.vscode-power-mode`) | 1,476,278 | Explosiones y partículas en el cursor de texto al escribir; última versión 3.0.2 del 2022-03-14 | [Marketplace](https://marketplace.visualstudio.com/items?itemName=hoovercj.vscode-power-mode) |
| codachi (`Pegleg.codachi`) | 48,344 | "Your digital pet inside VSCode." | [Marketplace](https://marketplace.visualstudio.com/items?itemName=Pegleg.codachi) |
| Pokemon Pets (`AnasFiguigui.pokemon-pets`) | 48,322 | "A virtual pet extension featuring Pokemons."; publicada el 2026-03-03 | [Marketplace](https://marketplace.visualstudio.com/items?itemName=AnasFiguigui.pokemon-pets) |
| Clippy (`fleshywaffles.vs-code-clippy`) | 24,431 | "Clippy for VS Code"; sin cambios desde la versión 0.0.2 del 2020-03-09 | [Marketplace](https://marketplace.visualstudio.com/items?itemName=fleshywaffles.vs-code-clippy) |
| Lone's pets (`lone17.lone-vscode-pets`) | 18,637 | Fork de vscode-pets | [Marketplace](https://marketplace.visualstudio.com/items?itemName=lone17.lone-vscode-pets) |
| Tamagotchi Clicker (`Tzanou.tamagotchi`) | 15,846 | Juego de criar un Tamagotchi dentro del editor | [Marketplace](https://marketplace.visualstudio.com/items?itemName=Tzanou.tamagotchi) |
| vscode-pets fork con camarón (`MaikeyShrimp.vscode-pets-shrimp-bata`) | 13,637 | "Shrimp for your VS Code" | [Marketplace](https://marketplace.visualstudio.com/items?itemName=MaikeyShrimp.vscode-pets-shrimp-bata) |
| Coding Pet (`Starland.coding-pet`) | 12,428 | Compañero con sistema de XP y "real-time reactions to your coding activity" | [Marketplace](https://marketplace.visualstudio.com/items?itemName=Starland.coding-pet) |
| Anime Companion (`shiroenguyen.anime-companion-vscode`) | 3,410 | Personaje Live2D en la barra lateral que "reacts to errors, saves, commits, builds, debug & Pomodoro" | [Marketplace](https://marketplace.visualstudio.com/items?itemName=shiroenguyen.anime-companion-vscode) |
| Capibara Pet (`JuanCarlosCondori.capibara-pet`) | 2,567 | Mascota de pixel art que corre al teclear, celebra commits y pruebas que pasan, se asusta con errores y duerme | [Marketplace](https://marketplace.visualstudio.com/items?itemName=JuanCarlosCondori.capibara-pet) |
| BlobCat (`blobcat.cat-pet-statusbar`) | 1,731 | Gato animado en la barra de estado que reacciona al teclear; su metadato `extensionKind` es `ui` | [Marketplace](https://marketplace.visualstudio.com/items?itemName=blobcat.cat-pet-statusbar) |
| PetCode (`debjitmitra000.petcode-debjitmitra000`) | 1,057 | Mascota que "reacts to your typing, errors, idle time, and even the hour of night" | [Marketplace](https://marketplace.visualstudio.com/items?itemName=debjitmitra000.petcode-debjitmitra000) |
| CodeRex (`CodeRex.coderex`) | 334 | Dinosaurio que reacciona a errores, guardados, git y ritmo de escritura, y sube de nivel | [Marketplace](https://marketplace.visualstudio.com/items?itemName=CodeRex.coderex) |

- Power Mode no usa webview. Dibuja con `TextEditorDecorations` que aplican propiedades CSS a rangos del editor y usa GIF para las partículas, y su README lo justifica con que "VS Code does not expose the DOM as part of the API." Uno de sus presets se llama Clippy. El repositorio tiene 1.2k estrellas y licencia MIT — [GitHub: hoovercj/vscode-power-mode](https://github.com/hoovercj/vscode-power-mode)
- Capibara Pet vive en una sección del Explorer que se puede arrastrar a otra ubicación como la Secondary Side Bar, dibuja el capibara en una cuadrícula de 42×42 con una paleta de 7 colores, ofrece interruptores por tipo de reacción (`reactToErrors`, `reactToGit`, `reactToTasks`, `reactToDebug`) y deja la escena quieta cuando `prefers-reduced-motion` está activo — [GitHub: JuKaCo/capibara-pet-for-VSC](https://github.com/JuKaCo/capibara-pet-for-VSC)

### Inferencias (Inferences)

- Las dos extensiones con más instalaciones del nicho comparten estos rasgos: aparecen en el Explorer sin configuración, ofrecen colección y personalización (26 tipos de mascota en una, cientos de especies con variante shiny en la otra), su interacción es breve y opcional, guardan la colección entre sesiones y reciben actualizaciones frecuentes. Es una lectura de manifiestos y cifras; no encontré encuestas ni análisis de reseñas.
- La decisión del autor de Eyes de pasar de un contenedor propio al Explorer apunta a lo mismo para Milton: que se vea desde el primer arranque, sin que el usuario tenga que pulsar un icono.
- Las extensiones recientes del nicho se quedan entre cientos y unas decenas de miles de instalaciones frente a los 2.8 millones de vscode-pets. Un compañero temático de un juego concreto debe esperar una audiencia pequeña.
- Para un personaje único con un ojo, la base de Eyes (un `extension.js` de 281 líneas y un script de webview) se parece más a lo que hace falta que la de vscode-pets, pensada para muchas mascotas que caminan y se persiguen.
- Hay tres superficies de dibujo en uso: webview (vista o pestaña), decoraciones de editor (Power Mode) y texto de la barra de estado (BlobCat). De las tres, el webview es la que admite un `<canvas>` de pixel art con eventos de ratón.

### Vacíos (Gaps)

- De vscode-pokemon solo leí `package.json`, README, LICENSE y el árbol de archivos. Que su código interno siga el de vscode-pets es una suposición apoyada en la estructura de carpetas idéntica y en la frase del README.
- No analicé reseñas del Marketplace ni issues, así que «lo que gusta a los usuarios» queda inferido.
- No leí el código de codachi, Capibara Pet, Anime Companion ni CodeRex, y no sé qué API usa cada una para detectar commits o pruebas.
- Las páginas de documentación de vscode-pets sobre mascotas y temas no se consultaron.

## 2. Seguimiento del ratón: qué puede saber una extensión sobre el puntero en VS Code 1.14x

### Conclusión principal (Takeaway)

No hay API estable ni propuesta que entregue a una extensión la posición del puntero, ni global ni dentro de la ventana, y el webview solo recibe eventos de ratón mientras el puntero está sobre su iframe. El equipo de VS Code respondió a una petición parecida que "there is no API to achieve this, and neither is there a workaround." Lo practicable es seguir el ratón real dentro de la vista y el caret fuera de ella, como hace Eyes; un proceso auxiliar que lea el cursor del sistema operativo funciona en Windows y en X11, pero no en Wayland, en hosts remotos mal configurados ni en la web.

### Hallazgos con fuente (Cited Findings)

#### Documentación y código oficiales

- En el `vscode.d.ts` de la rama principal, la palabra «mouse» aparece tres veces: en `TextEditorSelectionChangeKind.Mouse = 2` ("Selection change due to clicking in the editor."), en un comentario sobre el «mouse definition hover» y en la descripción de los proveedores de lenguaje. No hay eventos ni propiedades con la posición del puntero, coordenadas de pantalla o píxeles — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- La descripción de los proveedores deja el ratón en manos del editor: "to contribute a hover all you have to do is provide a function that can be called with a TextDocument and a Position returning hover info. The rest, like tracking the mouse, positioning the hover, keeping the hover stable etc. is taken care of by the editor." — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- La guía de capacidades fija el límite general: "Extensions have no access to the DOM of VS Code UI." — [Extension Capabilities Overview](https://code.visualstudio.com/api/extension-capabilities/overview)
- El issue #162863, "Exposing the lookup of (x,y) pixel coordinates to corresponding activeTextEditor (line,col)", lo abrió el 2022-10-06 el equipo de un plugin de seguimiento ocular, y sigue abierto en el Backlog con 31 votos. Isidor Nikolic, del equipo de VS Code, contestó: "this does not align with VS Code's API philosophy since we do not expose direct UI elements like pixels", "there is no API to achieve this, and neither is there a workaround." y "there are no plans to add this functionality for now." — [microsoft/vscode#162863](https://github.com/microsoft/vscode/issues/162863)
- Entre las cerca de 190 entradas de `src/vscode-dts` no hay ninguna propuesta con «mouse» o «pointer» en el nombre. Las más cercanas son `editorHoverVerbosityLevel`, `editorInsets` y `nativeWindowHandle` — [src/vscode-dts](https://github.com/microsoft/vscode/tree/main/src/vscode-dts)
- La propuesta `nativeWindowHandle` expone `window.nativeHandle`: "Retrieves the native window handle of the current active window." La propuesta `editorInsets` permitiría incrustar un webview entre líneas del editor con `createWebviewTextEditorInset` — [vscode.proposed.nativeWindowHandle.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.proposed.nativeWindowHandle.d.ts); [vscode.proposed.editorInsets.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.proposed.editorInsets.d.ts)
- Las API propuestas no sirven para una extensión publicada: "They are subject to change, only available in Insiders distribution and should not be used in published extensions." — [Using Proposed API](https://code.visualstudio.com/api/advanced-topics/using-proposed-api)
- El webview está aislado del proceso de la extensión: "Webviews are sandboxed from normal extension process, so all communication with the webview must use message passing." El mismo archivo describe el webview como un elemento iframe — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Lo que sí expone la API sobre el editor de texto: `window.onDidChangeTextEditorSelection` con un campo `kind` que puede ser `Keyboard`, `Mouse`, `Command` o `undefined`; `TextEditor.visibleRanges`, descrito como "The current visible ranges in the editor (vertically). This accounts only for vertical scrolling, and not for horizontal scrolling."; y `window.onDidChangeTextEditorVisibleRanges` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- `languages.registerHoverProvider(selector, provider)` es API estable. VS Code llama al proveedor con el documento y la `Position` sobre la que se detiene el ratón — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- `window.onDidChangeWindowState` entrega `focused` y `active`; este último indica "Whether the window has been interacted with recently. This will change immediately on activity, or after a short time of user inactivity." — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Electron tiene `screen.getCursorScreenPoint()`, pero el módulo `screen` es del proceso principal. Su documentación añade: "The return value is a DIP point, not a screen physical point." y "Not supported on Wayland (Linux)." — [Electron: screen](https://www.electronjs.org/docs/latest/api/screen)
- Dentro del webview, cada evento de ratón trae también coordenadas de pantalla: `MouseEvent.screenX` "provides the horizontal coordinate (offset) of the mouse pointer in screen coordinates", y con varias pantallas alineadas "the range of the `screenX` value will increase to the combined width of the screens." — [MDN: MouseEvent.screenX](https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/screenX)

#### Soluciones de la comunidad (no oficiales)

- Ratón dentro de la vista y caret fuera de ella: es el método de Eyes, descrito en la sección 1 con sus fórmulas — [extension.js de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/extension.js)
- Solo dentro de la vista: es el método de Oneko Pet Cat, cuyo gato deja de recibir coordenadas cuando el puntero sale del contenedor — [extension.js de oneko-vscode](https://github.com/Parthsadaria/oneko-vscode/blob/HEAD/extension.js)
- La función de Eyes que convierte el caret en dirección de mirada es esta — [extension.js de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/extension.js)

```js
function computeGaze({ line, firstLine, lastLine, character, lineLen }) {
  const span = Math.max(1, lastLine - firstLine);
  const vfrac = clamp((line - firstLine) / span, 0, 1);
  const xfrac = clamp(character / Math.max(24, lineLen), 0, 1);
  return {
    x: clamp(0.15 + xfrac * 0.75, -1, 1),
    y: clamp((vfrac - 0.5) * 1.8, -1, 1),
  };
}
```

#### Proceso auxiliar que lee el cursor del sistema operativo

- En Windows, `GetCursorPos` de `User32.dll` "Retrieves the position of the mouse cursor, in screen coordinates.", y el proceso que la llama necesita acceso `WINSTA_READATTRIBUTES` a la window station — [Microsoft Learn: GetCursorPos](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getcursorpos)
- Windows puede virtualizar las coordenadas según el modo DPI del proceso: "if a DPI-unaware thread queries the screen size while running on a high-DPI display, Windows will virtualize the answer given to the application as if the screen were in 96 DPI units", y también "if you call any system API from a DPI-unaware or system-DPI-aware thread context, the return value might be virtualized." Microsoft admite que qué llamadas se virtualizan "is not currently sufficiently documented" — [Microsoft Learn: High DPI Desktop Application Development](https://learn.microsoft.com/en-us/windows/win32/hidpi/high-dpi-desktop-application-development-on-windows)
- En Linux con X11, `xdotool getmouselocation` "Outputs the x, y, screen, and window id of the mouse cursor."; con `--shell` imprime variables `X`, `Y`, `SCREEN` y `WINDOW`. La herramienta trabaja "using X11's XTEST extension and other Xlib functions" y su manual no menciona Wayland — [man xdotool](https://man.archlinux.org/man/xdotool.1.en)
- En Wayland, un cliente no recibe la posición global del puntero. La propia API de Electron lo marca como no soportado, y un artículo sobre cómo distinguir aplicaciones XWayland explica que xeyes solo sigue el puntero cuando está sobre ventanas XWayland (resumen de búsqueda; no abrí el artículo) — [Electron: screen](https://www.electronjs.org/docs/latest/api/screen); [Medium: XWayland o Wayland nativo](https://medium.com/@bugaevc/how-to-easily-determine-if-an-app-runs-on-xwayland-or-on-wayland-natively-8191b506ab9a)
- Ubuntu 25.10 retiró la sesión de GNOME sobre Xorg, y Ubuntu 26.04 LTS trae GNOME 50 con sesiones solo Wayland y XWayland instalado por defecto (resúmenes de búsqueda) — [Ubuntu Discourse: 25.10 drops GNOME on Xorg](https://discourse.ubuntu.com/t/ubuntu-25-10-drops-support-for-gnome-on-xorg/62538); [Ubuntu 26.04 LTS summary](https://documentation.ubuntu.com/release-notes/26.04/summary-for-lts-users/)

#### Hosts remotos, web y política del Marketplace

- Una extensión de tipo workspace se ejecuta en la máquina remota en WSL, SSH, contenedores y Codespaces, y allí corren también sus procesos hijos y módulos nativos. La guía advierte: "Extensions that access locally attached devices will be unable to connect to them when running remotely." — [Supporting Remote Development](https://code.visualstudio.com/api/advanced-topics/remote-extensions)
- El campo `extensionKind` del manifiesto decide dónde corre el código (`ui` en la máquina local, `workspace` en la remota, con el orden como preferencia), y la guía aclara: "Extension kind describes where extension code should run, not which resources it can access through VS Code APIs." — [Extension Manifest](https://code.visualstudio.com/api/references/extension-manifest); [Supporting Remote Development](https://code.visualstudio.com/api/advanced-topics/remote-extensions)
- Los scripts del webview corren siempre en el cliente, también en sesiones remotas — [Supporting Remote Development](https://code.visualstudio.com/api/advanced-topics/remote-extensions)
- En VS Code para la web no hay procesos auxiliares: "Creating child processes or running executables is not possible." Una extensión con `main` y sin `browser` no se ofrece en la web — [Web Extensions](https://code.visualstudio.com/api/extension-guides/web-extensions)
- El Marketplace clasifica vscode-pets y vscode-pokemon con `extensionKind` `workspace,web`, y a BlobCat con `ui` — [Marketplace: vscode-pets](https://marketplace.visualstudio.com/items?itemName=tonybaloney.vscode-pets); [Marketplace: BlobCat](https://marketplace.visualstudio.com/items?itemName=blobcat.cat-pet-statusbar)
- Una extensión puede lanzar procesos porque el extension host "has the same permissions as VS Code itself". El Marketplace analiza cada paquete: "The scan, which uses several antivirus engines, is run for each new extension and for each extension update.", y además ejecuta la extensión en un entorno aislado para observar su comportamiento — [Extension runtime security](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)
- Para binarios nativos existe el empaquetado por plataforma con `vsce --target` y los destinos `win32-x64`, `win32-arm64`, `linux-x64`, `linux-arm64`, `linux-armhf`, `alpine-x64`, `alpine-arm64`, `darwin-x64`, `darwin-arm64` y `web` — [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)

### Inferencias (Inferences)

- Prueba local hecha en esta sesión (Windows 11, Windows PowerShell 5.1), sin fuente publicada: un tipo C# cargado con `Add-Type` que llama a `GetCursorPos` compiló en 164 ms y devolvió la posición; 2,000 llamadas tardaron 15 ms. El proceso informó `IsProcessDPIAware = False`. La máquina tenía un solo monitor y las coordenadas lógicas coincidieron con las físicas, así que la prueba no ejercitó la virtualización por DPI ni el caso de varios monitores. Un `powershell.exe` de larga vida que imprima coordenadas unas 10 a 20 veces por segundo es viable en Windows sin incluir ningún binario en la extensión.
- Saber dónde está el puntero no basta: la extensión tampoco sabe en qué parte de la pantalla está su vista. Una calibración posible usa dos fuentes a la vez. Cuando el puntero pasa por encima del webview, el evento da `clientX` y `clientY` (relativos al iframe) y el proceso auxiliar da las coordenadas globales del mismo instante; la diferencia sitúa el origen del webview en el espacio del auxiliar, y con ella se calcula el ángulo hacia el puntero cuando este sale. La calibración caduca si la ventana se mueve, cambia de tamaño o se reorganiza, y se renueva en la siguiente pasada del puntero. Como el ojo solo necesita una dirección, el error se nota poco.
- Las coordenadas `screenX` y `screenY` de los eventos del webview permiten la misma calibración sin esperar al auxiliar, pero por sí solas no resuelven nada, porque al salir el puntero del iframe dejan de llegar eventos. La relación entre píxeles CSS, zoom de VS Code, escala de Windows y unidades del auxiliar hay que medirla en la práctica.
- Diseño recomendado en dos niveles. El modo por defecto copia a Eyes: ratón real dentro de la vista, mirada hacia el punto de salida durante unos segundos tras `mouseleave`, y después mirada guiada por el caret. El modo auxiliar queda como ajuste opcional y desactivado de inicio, solo en escritorio con Windows o X11, y se apaga cuando la ventana pierde el foco o la vista se oculta.
- Para que el auxiliar lea el cursor de la máquina correcta en ventanas de WSL o SSH, el manifiesto debería declarar `"extensionKind": ["ui", "workspace"]`. Con `workspace` por delante, el auxiliar se lanzaría en el servidor remoto, que no tiene puntero.
- En Ubuntu 26.04 (solo Wayland) el modo auxiliar no tiene base técnica general, y la extensión debe caer al modo por defecto.
- La mirada por caret supone que el editor queda a la derecha de la vista. No encontré API para saber en qué contenedor está una vista después de que el usuario la arrastre, así que hace falta un ajuste del tipo «la vista está a la izquierda, a la derecha o abajo» o aceptar el error.
- Un `HoverProvider` registrado para todos los lenguajes que devuelva `undefined` daría la línea y columna bajo el ratón cada vez que el usuario lo detiene sobre texto. Es un uso lateral de una API estable: solo cubre editores de texto, llega con el retardo del hover y añade una llamada a cada hover.
- `TextEditorSelectionChangeKind.Mouse` indica que el usuario acaba de hacer clic en el editor, y en ese momento el caret coincide con el puntero. `onDidChangeTextEditorVisibleRanges` salta al desplazar con la rueda. Las dos señales sirven para que el ojo «mire» al editor sin conocer coordenadas.
- Un proceso que sondea el cursor global puede parecer software espía a un usuario o a un antivirus. Conviene documentarlo en el README y en la descripción del ajuste.

| Método | Estado | Dónde funciona | Límite principal |
| --- | --- | --- | --- |
| `mousemove` en el webview | Web estándar dentro de una API oficial | Todas las plataformas, también web | Solo mientras el puntero está sobre la vista |
| Caret y `visibleRanges` | API estable usada como aproximación | Todas las plataformas, también remoto y web | Sigue el cursor de texto, no el ratón |
| `HoverProvider` que no devuelve nada | API estable usada de forma lateral | Editores de texto | Solo sobre texto y con retardo |
| Proceso auxiliar con `GetCursorPos` o `xdotool` | Solución de la comunidad | Windows y Linux con X11, en local | Wayland, remoto, web, DPI, calibración de la posición de la vista |
| `window.nativeHandle` | API propuesta | Solo Insiders o desarrollo | No se puede publicar |

### Vacíos (Gaps)

- No comprobé en un webview real de VS Code si `screenX` y `screenY` devuelven coordenadas de pantalla correctas ni cómo las altera el zoom de la ventana.
- No verifiqué el método para macOS (se suele citar `NSEvent.mouseLocation`) con documentación de Apple.
- El issue de wayland-protocols «Allow clients to access the location of the mouse cursor» y el wiki de Arch sobre Wayland rechazaron la descarga automática, y no abrí el reporte de Qt que aparece en los resultados. Las alternativas por compositor (por ejemplo en KWin o Hyprland) quedan sin verificar.
- No confirmé el retardo por defecto del hover ni si los proveedores se invocan sobre espacios en blanco.
- No sé si VS Code en Ubuntu 26.04 corre como cliente Wayland nativo o bajo XWayland por defecto.
- La página de seguridad del Marketplace no dice nada concreto sobre ejecutables incluidos en una extensión, y no encontré otra norma escrita sobre eso.
- No hallé en `microsoft/vscode` un issue que pida un evento de posición del ratón para extensiones; el #162863 es el más cercano.

## 3. Buenas prácticas de webview para este caso

### Conclusión principal (Takeaway)

Para un compañero siempre a la vista conviene un `WebviewViewProvider` contribuido al Explorer, con estado mínimo guardado con `getState` y `setState`, CSP con nonce, colores tomados de las variables `--vscode-*`, un `<canvas>` a resolución nativa escalado con `image-rendering: pixelated` y un bucle `requestAnimationFrame` que se detiene cuando no hay nada que animar. La documentación oficial se contradice sobre si los scripts siguen corriendo con `retainContextWhenHidden`, así que el diseño no debe depender de ello.

### Hallazgos con fuente (Cited Findings)

#### Vista o panel, y cómo se mueven las vistas

- Las vistas webview se dibujan "in the sidebar or panel areas", y la guía de webview se les aplica igual que a los paneles — [Webview API](https://code.visualstudio.com/api/extension-guides/webview)
- `registerWebviewViewProvider(viewId, provider, options?)` exige que `viewId` coincida con el `id` de la contribución `views` del `package.json` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- `resolveWebviewView` "is called when a view first becomes visible. This may happen when the view is first loaded or when the user hides and then shows a view again." El proveedor debe asignar `.html` y conectar los eventos — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- `WebviewView` ofrece `title`, `description`, `badge`, `visible`, `onDidChangeVisibility`, `onDidDispose` y `show(preserveFocus)`. La visibilidad cambia cuando "The view is collapsed or expanded." o "The user switches to a different view group in the sidebar or panel."; ocultar la vista desde el menú contextual la destruye y dispara `onDidDispose` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- El ejemplo oficial de vista webview la contribuye al Explorer y muestra cómo persistir su estado — [webview-view-sample](https://github.com/microsoft/vscode-extension-samples/tree/main/webview-view-sample)
- Las vistas se pueden añadir a los contenedores `explorer`, `scm`, `debug` y `test` o a contenedores propios, y `viewsContainers` admite las ubicaciones `activitybar` y `panel`. El campo `contextualTitle` se usa cuando la vista sale de su contenedor por defecto, y el icono del contenedor debe medir 24×24 — [Contribution Points](https://code.visualstudio.com/api/references/contribution-points)
- El usuario puede recolocar cualquier vista: "At any time, you can drag and drop views and panels into the Primary or Secondary Side Bar.", también con los comandos View: Move View y View: Reset View Locations, y "VS Code will remember the layout of views and panels across your sessions." — [Custom Layout](https://code.visualstudio.com/docs/configure/custom-layout)
- Desde VS Code 1.74 no hace falta declarar `onView` ni `onCommand` para lo que la extensión contribuye. `onStartupFinished` activa la extensión "some time after VS Code starts up" sin frenar el arranque, y `*` se reserva para cuando ninguna otra combinación sirve — [Activation Events](https://code.visualstudio.com/api/references/activation-events)
- El autor de Eyes atribuyó la aparición lenta de su vista a la activación diferida y al arranque en frío del iframe, y la resolvió con `onStartupFinished` y `retainContextWhenHidden` — [Worklog de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/docs/Worklog_0630.md)

#### Ciclo de vida, retainContextWhenHidden y estado

- Sin opciones especiales, el documento del webview se destruye al ocultarse: "when the user collapse a view or switches to another top level activity in the sidebar, the WebviewView itself is kept alive but the webview's underlying document is deallocated. It is recreated when the view becomes visible again." — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- La referencia de la API dice que con `retainContextWhenHidden` el contenido oculto se suspende: "When a webview using `retainContextWhenHidden` becomes hidden, its scripts and other dynamic content are suspended." y "You cannot send messages to a hidden webview, even with `retainContextWhenHidden` enabled." La guía de webview dice lo contrario: "Scripts and other dynamic content keep running even when the tab is not active or visible." y "You can also send messages to a hidden webview when `retainContextWhenHidden` is enabled." — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts); contradicho por [Webview API](https://code.visualstudio.com/api/extension-guides/webview)
- La descripción de `postMessage` en el mismo archivo coincide con la guía y no con la opción: "Messages are only delivered if the webview is live (either visible or in the background with `retainContextWhenHidden`)." — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Las dos fuentes coinciden en el costo: "`retainContextWhenHidden` has a high memory overhead and should only be used if your view's context cannot be quickly saved and restored." — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- En una vista, la opción se pasa en `registerWebviewViewProvider(…, { webviewOptions: { retainContextWhenHidden: true } })`. El autor de Eyes anotó que asignarla al objeto webview no tiene efecto — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts); [Worklog de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/docs/Worklog_0630.md)
- Para el estado, la guía prefiere la vía ligera: "`getState` and `setState` are the preferred way to persist state.", y la referencia añade: "The editor ensures that the persisted state is saved correctly when a webview is hidden and across editor restarts." El estado guardado llega a `resolveWebviewView` en `context.state` — [Webview API](https://code.visualstudio.com/api/extension-guides/webview); [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- `acquireVsCodeApi()` solo se puede llamar una vez por sesión del webview, y la guía pide no exponer el objeto en el ámbito global — [Webview API](https://code.visualstudio.com/api/extension-guides/webview)
- Para datos que deben sobrevivir fuera del webview está `context.globalState`, con `setKeysForSync` para sincronizarlos entre dispositivos — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Un `WebviewPanel` solo se restaura tras reiniciar si la extensión registra un `WebviewPanelSerializer` — [Webview API](https://code.visualstudio.com/api/extension-guides/webview)

#### Seguridad y mensajes

- La guía recomienda una CSP que parta de `default-src 'none'` y da este ejemplo: `default-src 'none'; img-src ${webview.cspSource} https:; script-src ${webview.cspSource}; style-src ${webview.cspSource};`. Esa política desactiva scripts y estilos en línea — [Webview API](https://code.visualstudio.com/api/extension-guides/webview)
- La referencia pide tratar el webview como una página web cualquiera: "extensions must follow all standard web security best practices when working with webviews. This includes properly sanitizing all untrusted input (including content from the workspace) and setting a content security policy" — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Los recursos locales se cargan con `webview.asWebviewUri(...)` y solo desde las carpetas listadas en `localResourceRoots` — [Webview API](https://code.visualstudio.com/api/extension-guides/webview)
- vscode-pets y Eyes usan un nonce por carga para autorizar su script; Eyes lo genera con `crypto.randomBytes(16).toString('hex')` — [extension.ts de vscode-pets](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts); [extension.js de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/extension.js)
- Los mensajes deben ser JSON serializable: el webview "cannot post `Blob`, `File`, `ImageData` and other DOM specific objects". Que `postMessage` devuelva `true` "does not mean that the message was actually received by the webview." — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)

#### Tema, pixel art, rendimiento y accesibilidad

- VS Code añade al `body` del webview una de las clases `vscode-light`, `vscode-dark` o `vscode-high-contrast`, expone los colores del tema como variables CSS con prefijo `--vscode-` (por ejemplo `--vscode-editor-foreground`) y pone el identificador del tema en el atributo `data-vscode-theme-id` — [Webview API](https://code.visualstudio.com/api/extension-guides/webview)
- En el host, `ColorThemeKind` distingue `Light`, `Dark`, `HighContrast` y `HighContrastLight`, y `window.onDidChangeActiveColorTheme` avisa de los cambios — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- La receta de MDN para pixel art nítido: crear el `<canvas>` con `width` y `height` en la resolución original, estirarlo con CSS conservando la proporción y aplicar `image-rendering: pixelated`. Al dibujar dentro del canvas, cada píxel de la imagen debe ocupar un múltiplo entero de píxeles del canvas — [MDN: Crisp pixel art look](https://developer.mozilla.org/en-US/docs/Games/Techniques/Crisp_pixel_art_look)
- MDN advierte del caso de escala no entera: "When CSS pixels don't align with device pixels (if the `devicePixelRatio` is not an integer), certain pixels may be drawn larger than others, resulting in a non-uniform appearance.", y añade que en Chrome el zoom cambia `devicePixelRatio` — [MDN: Crisp pixel art look](https://developer.mozilla.org/en-US/docs/Games/Techniques/Crisp_pixel_art_look)
- `requestAnimationFrame` sigue la frecuencia de la pantalla y se pausa sola cuando no se ve: "`requestAnimationFrame()` calls are paused in most browsers when running in background tabs or hidden `<iframe>`s, in order to improve performance and battery life." MDN pide calcular el avance con la marca de tiempo del callback, porque si no "the animation will run faster on high refresh-rate screens" — [MDN: requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)
- Eyes arranca el bucle bajo demanda con una función `wake()` y deja de pedir cuadros cuando las pupilas llegan a su destino. vscode-pets mantiene un temporizador de 100 ms en el host mientras exista el contenedor — [media/eyes.js](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/media/eyes.js); [extension.ts de vscode-pets](https://github.com/tonybaloney/vscode-pets/blob/main/src/extension/extension.ts)
- VS Code marca las preferencias de accesibilidad en el `body` del webview con las clases `vscode-reduce-motion` y `vscode-using-screen-reader` — [Webview API](https://code.visualstudio.com/api/extension-guides/webview)
- Un canvas necesita texto alternativo: "Canvas content is not accessible to screen readers. Include descriptive text as the value of the `aria-label` attribute directly on the canvas element itself" — [MDN: Crisp pixel art look](https://developer.mozilla.org/en-US/docs/Games/Techniques/Crisp_pixel_art_look)
- Las guías de UX piden usar webviews "only when absolutely necessary", que todos los elementos sean "themeable" y que la vista siga la "accessibility guidance (color contrast, ARIA labels, keyboard navigation)". Entre lo que piden evitar están las promociones, abrir el webview en cada ventana y abrirlo al actualizar la extensión — [UX Guidelines: Webviews](https://code.visualstudio.com/api/ux-guidelines/webviews)
- La guía general insiste en el costo: los webviews "should also be used sparingly and only when VS Code's native API is inadequate" y "are resource heavy and run in a separate context from normal extensions." — [Webview API](https://code.visualstudio.com/api/extension-guides/webview)

### Inferencias (Inferences)

- El estado de Milton cabe en un objeto pequeño (dirección de la mirada, ánimo, última frase). Con tan poco estado, recrear el documento al mostrar la vista es barato y `retainContextWhenHidden` solo aportaría una reaparición más rápida a cambio de memoria. Eyes eligió retenerlo por la primera impresión; las dos opciones son defendibles.
- Como la documentación se contradice, el diseño que no depende de ninguna de las dos lecturas es este: el webview envía `ready` al cargar, el host responde con el estado completo, y el host reenvía el estado en cada `onDidChangeVisibility` que deje la vista visible. Es el patrón que usa Eyes.
- Mover la animación al webview con `requestAnimationFrame` bajo demanda gasta menos que el modelo de vscode-pets, en el que el host envía diez mensajes por segundo. Para un ojo que casi siempre está quieto, el bucle debería dormir hasta que cambie el objetivo de la mirada o toque parpadear.
- Los temporizadores del parpadeo conviene cancelarlos en `visibilitychange`, igual que Eyes, por si el documento retenido sigue ejecutando `setTimeout` mientras está oculto.
- Para el sprite conviene dibujar a resolución nativa (por ejemplo 64×64) y elegir en cada `resize` el mayor factor entero que quepa en la vista, centrando el resto. La vista puede acabar en una barra lateral estrecha o en el Panel inferior ancho, así que el factor no se puede fijar.
- Con escalas de Windows de 125 % o 150 % o con zoom de VS Code habrá píxeles desiguales, según el aviso de MDN. Una mitigación es dimensionar el almacenamiento del canvas en píxeles de dispositivo y dibujar con un factor entero en esas unidades; habría que probarla.
- El movimiento de la pupila queda más fiel al estilo si se cuantiza a píxeles enteros del sprite, con unas pocas posiciones por eje, y el parpadeo como tres o cuatro cuadros de párpado.
- Con `vscode-reduce-motion` o `prefers-reduced-motion`, lo razonable es quitar el parpadeo y los efectos de pantalla y dejar solo el cambio de dirección de la mirada, sin interpolación.
- Los colores del monitor retro (fósforo, carcasa) pueden ser fijos como parte del arte, y el fondo alrededor debería salir de `--vscode-sideBar-background` para que la vista no desentone con el tema, como hace Eyes.

### Vacíos (Gaps)

- No probé si los temporizadores de un webview retenido siguen corriendo cuando está oculto ni si `postMessage` llega en ese estado; solo consta la contradicción entre las dos fuentes oficiales.
- La página de Contribution Points que se pudo leer no menciona las propiedades `visibility`, `initialSize` ni `type` de una vista, aunque vscode-pets y Eyes usan `"type": "webview"` y Eyes usa `"visibility": "visible"`.
- No confirmé si `viewsContainers` admite la Secondary Side Bar como ubicación en la 1.147; la página solo lista `activitybar` y `panel`.
- No encontré cifras oficiales del consumo de memoria de un webview.

## 4. Reaccionar a la actividad del desarrollador

### Conclusión principal (Takeaway)

La API estable cubre diagnósticos, guardados, escritura, sesiones de depuración, tareas, comandos de terminal con su código de salida, foco e inactividad de la ventana. El estado de git se obtiene de la API de la extensión integrada `vscode.git`. Para observar resultados de pruebas no hay evento estable (la propuesta `testObserver` sigue sin finalizar), y lo habitual es deducirlos de tareas y comandos de terminal.

### Hallazgos con fuente (Cited Findings)

- Errores y avisos: `languages.onDidChangeDiagnostics` avisa de cambios y `languages.getDiagnostics(uri)` o `getDiagnostics()` devuelven los diagnósticos de un archivo o de todo el workspace — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Guardado y escritura: `workspace.onDidSaveTextDocument`, `workspace.onWillSaveTextDocument`, `workspace.onDidChangeTextDocument` y `workspace.onDidOpenTextDocument` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Editor activo y selección: `window.onDidChangeActiveTextEditor`, `window.onDidChangeVisibleTextEditors`, `window.onDidChangeTextEditorSelection` y `window.onDidChangeTextEditorVisibleRanges` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Depuración: `debug.onDidStartDebugSession`, `debug.onDidTerminateDebugSession`, `debug.onDidChangeActiveDebugSession`, `debug.onDidReceiveDebugSessionCustomEvent` y `debug.onDidChangeBreakpoints` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Tareas: `tasks.onDidStartTask`, `tasks.onDidEndTask`, `tasks.onDidStartTaskProcess` y `tasks.onDidEndTaskProcess`. El evento de fin de proceso trae `exitCode`, que "Will be `undefined` when the task is terminated." — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Terminal: `window.onDidChangeTerminalShellIntegration`, `window.onDidStartTerminalShellExecution` y `window.onDidEndTerminalShellExecution`. El evento de fin trae `exitCode`, que puede ser `undefined` si el shell no informó del código, si se abrió un subshell, si el usuario canceló con ctrl+c o si pulsó Enter sin texto; la referencia sugiere que "it may be best to treat this as a failure" — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Esa API de shell integration está disponible desde VS Code 1.93, de agosto de 2024: "The terminal shell integration API is now available to use." y "enables an extension to listen to commands run in terminals, read their raw output, exit code, and command lines." — [VS Code 1.93 release notes](https://code.visualstudio.com/updates/v1_93)
- Otros eventos de terminal: `window.onDidOpenTerminal`, `window.onDidCloseTerminal`, `window.onDidChangeActiveTerminal` y `window.onDidChangeTerminalState` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Foco e inactividad: `window.onDidChangeWindowState` con `focused` y `active` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Archivos y entorno: `workspace.onDidCreateFiles`, `onDidDeleteFiles`, `onDidRenameFiles`, `onDidChangeWorkspaceFolders`, `onDidChangeConfiguration` y `window.onDidChangeActiveColorTheme` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts)
- Git: "The Git extension exposes an API, reachable by any other extension." Se obtiene con `vscode.extensions.getExtension('vscode.git').exports` y `getAPI(1)`, copiando `src/api/git.d.ts` al proyecto para los tipos y declarando `"vscode.git"` en `extensionDependencies` para asegurar el orden de activación — [extensión Git de VS Code](https://github.com/microsoft/vscode/tree/main/extensions/git)
- Pruebas: la API estable tiene `tests.createTestController`, pensada para extensiones que aportan pruebas. La observación de resultados ajenos sigue en la propuesta `testObserver`, y la lectura de la salida cruda del terminal en la propuesta `terminalDataWriteEvent` — [vscode.d.ts](https://github.com/microsoft/vscode/blob/main/src/vscode-dts/vscode.d.ts); [src/vscode-dts](https://github.com/microsoft/vscode/tree/main/src/vscode-dts)
- Eyes combina dos fuentes para su expresión de ansiedad. La primera son diagnósticos de severidad `Error` en el archivo activo, que la mantienen mientras existan. La segunda es un comando de terminal con `exitCode` distinto de cero, que la activa durante 4.5 segundos. Antes de usar `onDidEndTerminalShellExecution` comprueba que exista, para no fallar en versiones antiguas — [extension.js de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/extension.js)
- Eyes mide la inactividad por su cuenta: guarda la hora de la última actividad (edición, cambio de selección, comando de terminal o ratón sobre los ojos), revisa cada 30 segundos y pasa a la expresión de cansancio tras 5 minutos — [extension.js de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/extension.js)
- Capibara Pet enumera reacciones a teclear, cambiar de línea, guardar, iniciar depuración, hacer commit o push, compilaciones y pruebas que pasan o fallan, errores en el archivo, conflictos de merge, cambio de rama e inactividad (unos 6 segundos para una pausa y unos 15 para dormir). Su README dice que vigila tareas, comandos de terminal como `npm test` y eventos de git — [GitHub: JuKaCo/capibara-pet-for-VSC](https://github.com/JuKaCo/capibara-pet-for-VSC)

### Inferencias (Inferences)

- Con solo la API estable, Milton puede comentar errores que aparecen o desaparecen, guardados, rachas de escritura, inicio y fin de depuración, tareas y comandos que fallan, pérdida de foco, inactividad y hora del día (esta última con `Date`, sin API).
- Los resultados de pruebas se pueden aproximar con el `exitCode` de tareas y de comandos de terminal cuya línea de comando contenga `test`, que es lo que describe Capibara Pet.
- Para la inactividad se pueden combinar un temporizador propio como el de Eyes y `WindowState.active`.
- Conviene un interruptor por tipo de reacción, como en Capibara Pet y en `eyes.reactToErrors`, y un límite de frecuencia para las frases: un personaje que comenta cada pulsación cansa pronto.
- Los eventos de `onDidChangeDiagnostics` y `onDidChangeTextDocument` llegan en ráfagas. Hay que agruparlos con un retardo, como hace Eyes con la mirada (60 ms).
- `WebviewView.badge` permite mostrar un número sobre la vista, por ejemplo el recuento de errores, sin abrirla.
- Si `engines.vscode` baja de 1.93, las llamadas a la API de shell integration necesitan la comprobación de existencia que usa Eyes.

### Vacíos (Gaps)

- No leí `git.d.ts`, así que los nombres concretos de eventos y propiedades del repositorio (estado, rama, commits) quedan por confirmar.
- No verifiqué en qué versión se añadió `WindowState.active`.
- La shell integration depende del shell y de que esté activada; no revisé su documentación de usuario.
- No comprobé cómo detectan commits y pruebas las extensiones que dicen reaccionar a ellos.

## 5. Publicación en el VS Code Marketplace y en Open VSX

### Conclusión principal (Takeaway)

Para publicar hacen falta un publisher, un `package.json` con `name`, `version`, `publisher` y `engines.vscode`, un icono de al menos 128×128 que no sea SVG y un README. El 1 de diciembre de 2026 se retiran los PAT globales de Azure DevOps que usaba `vsce publish`; las vías documentadas a partir de esa fecha son la subida manual del `.vsix` en la página de gestión del publisher y la publicación desde GitHub Actions con identidad federada. Una extensión en JavaScript sin paso de compilación es viable: hay un ejemplo oficial y Eyes se publica así en los dos registros.

### Hallazgos con fuente (Cited Findings)

#### VS Code Marketplace

- La herramienta es `vsce`, que se instala con `npm install -g @vscode/vsce` y requiere Node.js. `vsce package` genera el `.vsix` y `vsce publish` lo publica — [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- El aviso sobre autenticación dice: "On December 1, 2026, global Personal Access Tokens (PATs) in Azure DevOps are retired." y recomienda: "To keep publishing extensions, use secure automated publishing with federated identity instead of PATs." — [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- Las dos opciones automáticas documentadas son GitHub Actions con Trusted Publishing (`npx @vscode/vsce publish --oidc`, con el permiso `id-token: write` y una política creada en la página del publisher) y Azure Pipelines con Microsoft Entra ID (`vsce publish --azure-credential`). Para otros proveedores de CI, "Marketplace Trusted Publishing isn't supported." — [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- La vía manual sigue documentada: "Manually, using `vsce package` to package the extension into the installable VSIX format and then uploading it to the Visual Studio Marketplace publisher management page." — [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- El publisher se crea en la página de gestión del Marketplace. Su ID es único y no se puede cambiar después — [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- Campos obligatorios del manifiesto: `name` (en minúsculas, sin espacios y único en el Marketplace), `version` (compatible con SemVer), `publisher` y `engines` con una clave `vscode` que no puede ser `*`. `displayName` también debe ser único en el Marketplace — [Extension Manifest](https://code.visualstudio.com/api/references/extension-manifest)
- El icono debe medir al menos 128×128 píxeles (256×256 para pantallas Retina) y no puede ser SVG — [Extension Manifest](https://code.visualstudio.com/api/references/extension-manifest); [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- Restricciones de contenido del paquete: "Due to security concerns, `vsce` will not publish extensions that contain user-provided SVG images.", las imágenes del README y del CHANGELOG deben resolverse por https, y `keywords` admite 30 entradas como máximo — [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- Para la ficha se recomiendan `README.md`, `LICENSE`, `CHANGELOG.md`, un buen `displayName` y `description`, `categories`, `galleryBanner.color` y los enlaces `repository`, `bugs` y `homepage`. `.vscodeignore` excluye archivos del paquete — [Extension Manifest](https://code.visualstudio.com/api/references/extension-manifest); [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- Un paquete creado en Windows no conserva los atributos de archivo POSIX, lo que puede romper dependencias que necesitan permisos de ejecución — [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- Antes de quedar pública, cada versión pasa un análisis de malware, y el Marketplace bloquea la publicación si detecta secretos como claves de API. También impide tomar nombres de publishers oficiales o de extensiones populares — [Extension runtime security](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)
- Desde VS Code 1.97, el usuario ve un aviso de confianza la primera vez que instala una extensión de un publisher de terceros — [Extension runtime security](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)
- La insignia de publisher verificado exige al menos 6 meses de historial en el Marketplace y un dominio registrado hace 6 meses o más — [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- Los términos de uso prohíben ocupar nombres sin propósito legítimo ("squatting") y publicar contenido duplicado o sin utilidad — [Marketplace Terms of Use](https://aka.ms/vsmarketplace-ToU)

#### Open VSX

- Pasos: crear una cuenta de Eclipse con el mismo usuario de GitHub que se usará en open-vsx.org, iniciar sesión y aceptar el Publisher Agreement, generar un token de acceso, crear el namespace con `npx ovsx create-namespace <name> -p <token>` (el nombre es el `publisher` del `package.json`) y publicar con `npx ovsx publish <file> -p <token>` — [Open VSX: Publishing Extensions](https://github.com/eclipse/openvsx/wiki/Publishing-Extensions)
- Crear el namespace no da la propiedad verificada: "Creating a namespace does not automatically assign you as verified owner" — [Open VSX: Publishing Extensions](https://github.com/eclipse/openvsx/wiki/Publishing-Extensions)
- La licencia es obligatoria: "Yes, all extensions must be licensed." No tiene que ser de código abierto — [Open VSX Registry FAQ](https://www.eclipse.org/legal/open-vsx-registry-faq/)
- Open VSX es el registro que usan VSCodium, Gitpod y otros editores compatibles, según el README de Eyes — [README de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/README.md)

#### JavaScript sin paso de compilación

- El ejemplo oficial `helloworld-minimal-sample` consta de `extension.js` y `package.json`, y su README dice: "It does not use TypeScript and only includes the `vscode` devDependency needed for extension development." — [helloworld-minimal-sample](https://github.com/microsoft/vscode-extension-samples/tree/main/helloworld-minimal-sample)
- El tutorial oficial genera el proyecto con `npx --package yo --package generator-code -- yo code`, elige "unbundled" en la pregunta del bundler y remite a ese ejemplo a quien prefiera JavaScript — [Your First Extension](https://code.visualstudio.com/api/get-started/your-first-extension)
- Eyes se publica en el Marketplace y en Open VSX con `"main": "./extension.js"` y sin compilar. Su README documenta el flujo: `npx @vscode/vsce publish`, `npx @vscode/vsce package` y `npx ovsx publish eyes-<version>.vsix -p "$OVSX_PAT"`, e instalación local con `code --install-extension eyes-<version>.vsix` — [README de Eyes](https://github.com/shchun/precipi-vscode-eyes/blob/HEAD/README.md)
- Oneko Pet Cat también es un único `extension.js`, que se empaqueta con `npm install` y `vsce package` — [GitHub: Parthsadaria/oneko-vscode](https://github.com/Parthsadaria/oneko-vscode)
- vscode-pets fija `@vscode/vsce` 4.1.0 entre sus dependencias de desarrollo — [package.json de vscode-pets](https://github.com/tonybaloney/vscode-pets/blob/main/package.json)

### Inferencias (Inferences)

- Comprobación local de esta sesión, sin fuente publicada: en la máquina del usuario `node` y `npm` no están en el PATH, y el comando `code` sí. Una extensión en JavaScript sin dependencias se puede depurar con F5 tal cual, pero para crear el `.vsix` con `npx @vscode/vsce package` hay que instalar Node.js.
- La retirada de los PAT cae seis días después de esta consulta. Conviene planear la primera publicación con subida manual del `.vsix` o con GitHub Actions y Trusted Publishing, y no montar el flujo sobre `vsce login` con PAT.
- Para `engines.vscode`, `^1.74.0` (el valor de Eyes) evita declarar eventos de activación de vistas y comandos. Subirlo a `^1.93.0` permite usar la API de shell integration sin comprobaciones. El usuario tiene la 1.147, así que cualquiera de las dos sirve.
- Un mismo `.vsix` vale para los dos registros, como hace Eyes.
- Si algún día se incluye un script auxiliar para Linux que necesite permiso de ejecución, el paquete debería construirse en Linux o en CI por la pérdida de atributos POSIX en Windows. Invocar el intérprete de forma explícita (`powershell.exe -File …`, `sh script.sh`) evita depender de ese permiso.
- Los nombres `name` y `displayName` deben ser únicos, y «Eyes» ya está tomado. Los nombres que combinan Milton con otra palabra conviene comprobarlos en el Marketplace antes de decidir.

### Vacíos (Gaps)

- La guía no dice si un autor individual podrá seguir usando `vsce publish` desde su máquina después del 1 de diciembre de 2026, por ejemplo con un PAT limitado a una organización.
- No leí el texto del Publisher Agreement de Open VSX.
- No encontré en la guía una versión mínima de Node.js para `vsce`.
- No verifiqué si existe otra extensión llamada Milton en el Marketplace.

## 6. Propiedad intelectual y contenido hecho por fans

### Conclusión principal (Takeaway)

No encontré ninguna política pública de contenido de fans de Croteam ni de Devolver Digital. Lo que consta es que el EULA de The Talos Principle: Reawakened reserva a ambas la propiedad intelectual del juego, personajes y tramas incluidos, que Croteam ha tratado bien a su comunidad de mods y que Devolver autoriza por escrito los vídeos monetizados. vscode-pokemon distribuye sprites oficiales con solo un aviso de no afiliación, lo que muestra tolerancia de hecho y no una licencia. Para Milton, lo prudente es arte y textos originales, un nombre que no parezca oficial, un aviso de no afiliación, distribución gratuita y disposición a retirar la extensión si lo piden. Esto no es asesoría legal.

### Hallazgos con fuente (Cited Findings)

#### Croteam y Devolver Digital

- El EULA de The Talos Principle: Reawakened se firma con "Abest d.o.o., dba Croteam" y "its parent company Devolver Digital Inc." La licencia de uso es "solely for your personal and non-commercial use" — [EULA de Reawakened en Steam](https://store.steampowered.com/eula/2806640_eula_0)
- La cláusula de propiedad cubre "all title, ownership rights and intellectual property rights in and to the Software and all copies thereof", con una enumeración que incluye "any titles, computer code, themes, objects, characters, storylines", y dice que pertenecen "to us and/or our third-party licensors." — [EULA de Reawakened en Steam](https://store.steampowered.com/eula/2806640_eula_0)
- Entre las restricciones figura no "create derivative works based on the whole or any part of the Software" — [EULA de Reawakened en Steam](https://store.steampowered.com/eula/2806640_eula_0)
- El contenido creado con el editor del juego (UGC) queda sujeto a que no se explote "for any monetary or commercial gain" ni se use "outside of Steam Workshop or separately from the Game". Sí se permite "streaming gameplay on Twitch and equivalent platforms, or sharing screenshots of gameplay." El acuerdo se rige por las leyes del estado de California — [EULA de Reawakened en Steam](https://store.steampowered.com/eula/2806640_eula_0)
- Devolver Digital compró Croteam el 16 de octubre de 2020, y la entidad legal actual de Croteam es ABEST d.o.o. — [Wikipedia: Croteam](https://en.wikipedia.org/wiki/Croteam)
- Croteam publicó en marzo de 2016 el código fuente de Serious Engine 1.10 bajo GPL-2.0-only, y Serious Sam: Siberian Mayhem (2022) fue "A joint effort by Timelock Studio and yours truly." — [Wikipedia: Croteam](https://en.wikipedia.org/wiki/Croteam)
- La cuenta de Croteam publicó este mensaje (texto tomado del resultado de búsqueda; la página devolvió un error al abrirla): "Are you making Serious Sam or The Talos Principle mods yourself? Let us know, we'd love to check them out." — [Croteam en X](https://x.com/Croteam/status/1130806036649140225)
- Al lanzar Reawakened, Croteam dijo que siempre ha tenido una gran comunidad de fans y de mods, que varios modders acabaron trabajando en el estudio y que invitó a fans a diseñar puzles nuevos (resumen de búsqueda; no abrí el artículo) — [TechPowerUp](https://www.techpowerup.com/335296/talos-principle-reawakened-out-now-croteam-delves-into-making-a-remaster-matter-discussion)
- En un hilo de Steam de 2020, un usuario que quería usar la música del juego en un proyecto contó que escribió a press@croteam.com y que "they let me use their music for free! just as long its for none-profit projects". Es el testimonio de un usuario; ningún empleado de Croteam participa en el hilo — [Steam: discusión de The Talos Principle](https://steamcommunity.com/app/257510/discussions/0/2282708683272401890/)
- Devolver mantiene una página con la pregunta "Can I stream and monetize Devolver Digital games?" y la respuesta "Yes.", que además genera un permiso escrito para un canal de Twitch o YouTube. La página no menciona fan art ni otros trabajos de fans. La iniciativa existe al menos desde agosto de 2013 — [Devolver: permiso de vídeo](https://canipostandmonetizevideosofdevolvergames.com/); [Kotaku, 2013-08-05](https://kotaku.com/hotline-miami-2-developers-devolver-digital-offer-a-suc-1031735677)

#### Cómo lo manejan las extensiones temáticas

- vscode-pokemon acredita los sprites así: "Pokemon Sprites: © The Pokémon Company / Nintendo / Game Freak" y "The sprites are used for non-commercial, fan project purposes only". Su aviso de no afiliación dice: "This repository is a fan project and is not affiliated with Nintendo, The Pokémon Company, or Game Freak" — [README de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/README.md)
- Su archivo LICENSE empieza con "All image contents within are Copyright The Pokémon Company." y sigue con el texto de CC0 1.0, mientras que el `package.json` declara `"license": "MIT"` — [LICENSE de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/LICENSE); [package.json de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/blob/main/package.json)
- Con esos avisos y 2,446 GIF de sprites en el paquete, la extensión sigue publicada casi dos años después de su alta (2024-12-01) en el Marketplace y en Open VSX — [Marketplace: vscode-pokemon](https://marketplace.visualstudio.com/items?itemName=jakobhoeg.vscode-pokemon); [media de vscode-pokemon](https://github.com/jakobhoeg/vscode-pokemon/tree/main/media)
- vscode-pets acredita a cada artista y respeta condiciones individuales: los gatos no se distribuyen en GitHub a petición de su autora o autor. Entre sus tipos de mascota hay personajes de terceros como `clippy` y `totoro` — [docs/credits.md](https://github.com/tonybaloney/vscode-pets/blob/main/docs/credits.md); [media/README.md](https://github.com/tonybaloney/vscode-pets/blob/main/media/README.md); [package.json de vscode-pets](https://github.com/tonybaloney/vscode-pets/blob/main/package.json)

#### Reglas de los registros

- Los términos de uso del Marketplace (actualizados en septiembre de 2025) piden contenido propio o licenciado: "No plagiarism. Don't infringe upon the rights of others (e.g., unauthorized sharing of copyrighted works). Only post your own original work or work that you have written permission or a license to post" — [Marketplace Terms of Use](https://aka.ms/vsmarketplace-ToU)
- Microsoft se reserva retirar contenido "without notice" si cree que su uso "is harmful to our interests or the interests, including intellectual property or other rights, of another person, entity, or the developer community" — [Marketplace Terms of Use](https://aka.ms/vsmarketplace-ToU)
- Hay un procedimiento de reclamación basado en la DMCA y un enlace de denuncia en cada ficha: "You may also utilize the "Report Abuse"/"Report Package" link on the Sites pages to report any claimed copyright, trademark, or other IP infringement." Las cuentas reincidentes se pueden cerrar — [Marketplace Terms of Use](https://aka.ms/vsmarketplace-ToU)
- Sobre marcas de Microsoft en nombres: "use of Microsoft or GitHub word marks in package/extension names is discouraged." — [Marketplace Terms of Use](https://aka.ms/vsmarketplace-ToU)
- En Open VSX, cada ficha tiene un enlace "Report Abuse" para extensiones que parezcan violar el Publisher Agreement, y "These reports are investigated by the project team." — [Open VSX Registry FAQ](https://www.eclipse.org/legal/open-vsx-registry-faq/)

#### Retiradas de proyectos de fans

- Nintendo y The Pokémon Company han retirado muchos proyectos de fans: la herramienta Pokémon Essentials en 2018, 379 juegos de fans de Game Jolt en diciembre de 2020 y el sitio Relic Castle en marzo de 2024 tras un aviso DMCA (resúmenes de búsqueda; no abrí cada artículo) — [Nintendo Life](https://www.nintendolife.com/news/2018/08/nintendo_enforces_takedown_of_fan-made_game_creator_pokemon_essentials); [Wikipedia: Nintendo and fan games](https://en.wikipedia.org/wiki/Nintendo_and_fan_games); [80.lv](https://80.lv/articles/website-hosting-pok-mon-fan-games-has-been-taken-down)
- Don McGowan, antiguo responsable legal de The Pokémon Company, dijo que la cobertura de prensa es la vía más rápida para que un proyecto de fans acabe retirado (resumen de búsqueda) — [GamesRadar](https://gamesradar.com/former-pokemon-lawyer-explains-why-nintendo-goes-after-so-many-fan-games-no-one-likes-suing-fans)
- Otros estudios sí publican políticas de fans, con condiciones que se repiten. Kinetic Games permite crear y compartir obras "for personal enjoyment and non-commercial purposes only", Joey Drew Studios exige que "Fan content must be created and shared for free." y Thunder Lotus pide no presentar productos que puedan "be mistaken as official" (resúmenes de búsqueda). Ninguna de estas políticas es de Croteam ni de Devolver — [Kinetic Games](https://www.kineticgames.co.uk/new-page); [Joey Drew Studios](https://joeydrewstudios.com/fancontent); [Thunder Lotus](https://thunderlotusgames.com/thunder-lotus-monetization-merch/)

### Inferencias (Inferences)

- El EULA regula el uso del software y el contenido creado dentro del juego. Una extensión con arte propio que no copia ningún archivo del juego no es UGC en ese sentido, pero el personaje Milton y la marca The Talos Principle siguen siendo de Croteam y Devolver, así que el proyecto vive de su tolerancia.
- Prácticas prudentes para el arte: dibujar el terminal y el ojo desde cero, y no extraer ni calcar texturas, capturas, tipografías, sonidos ni pantallas del juego. Un ordenador retro genérico con un ojo evoca al personaje sin reproducir material protegido.
- Para los textos, escribir frases nuevas en el tono del personaje y evitar reproducir diálogos largos del guion. Una cita corta con atribución tiene menos riesgo que un banco de frases copiadas.
- Para el nombre, usar uno propio con la aclaración de que es de fans, y mencionar The Talos Principle solo de forma descriptiva en el README. No usar logotipos de Croteam ni de Devolver, ni un icono derivado del arte del juego.
- El aviso puede seguir el modelo de vscode-pokemon adaptado: proyecto de fans sin afiliación ni respaldo de Croteam ni de Devolver Digital; The Talos Principle y Milton son propiedad de sus titulares.
- Mantenerlo gratuito y sin donaciones ligadas al personaje. Las políticas de fans que publican otros estudios coinciden en el uso no comercial.
- Licenciar el código con MIT y declarar aparte que el arte es original del autor, con la licencia que este elija, y que nombres y personajes pertenecen a sus dueños. La mezcla de MIT, CC0 y copyright ajeno de vscode-pokemon es confusa y no conviene imitarla.
- Escribir a Croteam para pedir su visto bueno es barato y tiene un precedente favorable en el caso de la música. La dirección press@croteam.com viene de un hilo de 2020 y puede estar desactualizada.
- Un proyecto con arte original está en mejor posición que vscode-pokemon, que distribuye sprites oficiales. Aun así, la permanencia de aquella extensión no garantiza la de esta: el titular puede pedir la retirada en cualquier momento a través del enlace de denuncia del Marketplace.

### Vacíos (Gaps)

- No encontré ninguna política de contenido de fans, FAQ ni declaración oficial de Croteam o de Devolver Digital sobre proyectos de fans que no sean mods o vídeos.
- No consulté registros de marcas (USPTO, EUIPO) sobre «The Talos Principle» ni sobre «Milton».
- No revisé los EULA del juego original de 2014 ni de The Talos Principle 2.
- No pude abrir la publicación de Croteam en X; el texto viene del buscador.
- No encontré ningún caso documentado de una extensión de VS Code retirada por una reclamación de copyright o de marca sobre contenido de fans. Las retiradas que aparecen en la prensa son por seguridad.
- No comprobé con qué permiso incluye vscode-pets personajes como Clippy o Totoro.
- No analicé la legislación del país del usuario; los documentos citados se rigen por leyes de California y de Washington.

## 7. Port futuro a terminales de Ubuntu

### Conclusión principal (Takeaway)

En el terminal se repite el límite del webview: el programa solo ve el puntero mientras está sobre la ventana del terminal, a través de los modos de ratón de xterm (1003 para todo movimiento y 1006 para el formato SGR). Para el pixel art, los medios bloques Unicode con color son la base portable. Sixel y el protocolo gráfico de kitty dependen del emulador, y el terminal por defecto de Ubuntu 25.10 y 26.04 (Ptyxis, basado en VTE) figura sin soporte de sixel.

### Hallazgos con fuente (Cited Findings)

#### Leer el puntero dentro del terminal

- Los modos se activan con `CSI ? Pm h` y se desactivan con `CSI ? Pm l`. El modo 1000 informa de pulsar y soltar: "Normal tracking mode sends an escape sequence on both button press and release." El 1002 añade el movimiento con botón pulsado y el 1003 todo movimiento: "Any-event mode is the same as button-event mode, except that all motion events are reported, even if no mouse button is down." — [XTerm Control Sequences](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html)
- El movimiento se informa por celdas de carácter: "Motion events are reported only if the mouse pointer has moved to a different character cell.", y el origen es 1,1: "The upper left character position on the terminal is denoted as 1,1." — [XTerm Control Sequences](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html)
- La codificación original tiene un tope: "The original X10 mouse protocol limits the Cx and Cy ordinates to 223 (=255 - 32)." El modo SGR 1006 lo elimina con informes que empiezan por `CSI <`, llevan el botón y las coordenadas separados por punto y coma, y terminan en `M` al pulsar o en `m` al soltar — [XTerm Control Sequences](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html)
- El modo 1016 (SGR-Pixels) usa el formato del 1006 pero "report position in pixels rather than character cells." El modo 1004 envía `CSI I` al ganar el foco y `CSI O` al perderlo — [XTerm Control Sequences](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html)
- El terminal integrado de VS Code implementa los modos 1003 y 1006, como muestra un issue abierto sobre su combinación — [microsoft/vscode#194554](https://github.com/microsoft/vscode/issues/194554)

#### Frameworks de TUI

- Textual (Python): "Textual will send events in response to mouse movement and mouse clicks.", con coordenadas en caracteres y líneas relativas a la pantalla o al widget, y con eventos `Enter` y `Leave` cuando el cursor entra o sale de un widget — [Textual: Input](https://textual.textualize.io/guide/input/)
- Bubble Tea (Go): `WithMouseAllMotion` informa del movimiento aunque no haya botón pulsado, con la advertencia "Many modern terminals support this, but not all. If in doubt, use EnableMouseCellMotion instead." La página consultada corresponde a la versión 1.3.10 e indica que existe una versión mayor v2 — [pkg.go.dev: bubbletea](https://pkg.go.dev/github.com/charmbracelet/bubbletea)
- Ratatui (Rust) suele usar crossterm, cuyo `EnableMouseCapture` es "A command that enables mouse event capturing." en la versión 0.29.0. El comentario de un proyecto de terceros indica que ese comando también activa los modos 1002 y 1003 — [docs.rs: crossterm EnableMouseCapture](https://docs.rs/crossterm/latest/crossterm/event/struct.EnableMouseCapture.html); [docs.rs: codewhale-tui](https://docs.rs/crate/codewhale-tui/0.8.63/source/src/tui/mouse_ui.rs)

#### Dibujar pixel art

- Chafa convierte imágenes y GIF animados para el terminal y "Outputs to all popular terminal graphics formats: Sixels, Kitty, iTerm2, Unicode mosaics." Su salida Unicode puede limitarse al medio bloque superior (U+2580). Tiene una API en C y bindings de terceros para Python y JavaScript — [Chafa](https://hpjansson.org/chafa/)
- El protocolo gráfico de kitty envía cada orden como una secuencia APC `<ESC>_G<control data>;<payload><ESC>\` con la carga en base64 y en trozos de 4096 bytes como máximo. Acepta RGB (`f=24`), RGBA (`f=32`) y PNG (`f=100`), y `a=T` transmite y muestra en un paso. Tiene un modo de marcadores Unicode (U+10EEEE) pensado para programas anfitriones como tmux — [kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/)
- La documentación de kitty lista como implementaciones a kitty, Ghostty, Konsole, WezTerm, iTerm2, Warp y xterm.js, entre otros. GNOME Terminal, VTE y Ptyxis no aparecen en esa lista — [kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/)
- Soporte de sixel según el seguimiento de la comunidad: xterm, foot (desde 1.2.0), WezTerm, Konsole (desde 22.04), Windows Terminal (desde 1.22.10352.0), iTerm2 (desde 3.3.0), VS Code (desde 1.80, con `"terminal.integrated.enableImages": true`) y tmux compilado con `--enable-sixel`. Sin soporte figuran GNOME Terminal y VTE ("VTE removes SIXEL support from every stable release"), Ptyxis, kitty, Ghostty y Alacritty — [Are We Sixel Yet?](https://www.arewesixelyet.com/)
- En tmux, una secuencia de escape solo atraviesa hasta el terminal exterior si va envuelta en la forma DCS con prefijo `tmux;`, y "As of tmux 3.3, the `allow-passthrough` option must be set to `on` or `all` for the passthrough sequence to work." El ratón en tmux es "all or nothing (`mouse` option `on` or `off`)" — [tmux FAQ](https://github.com/tmux/tmux/wiki/FAQ)

#### Antecedentes y entorno de Ubuntu

- xeyes es "a follow the mouse X demo" de Keith Packard, incluido en el paquete `x11-apps`; su manual lo describe así: "Xeyes watches what you do and reports to the Boss." — [man xeyes (Ubuntu)](https://manpages.ubuntu.com/manpages/noble/man1/xeyes.1.html)
- oneko "Creates a cute cat chasing around your mouse cursor.", con variantes `-tora`, `-dog`, `-sakura` y `-tomoyo`. Desciende de xneko, de Masayuki Koba, adaptado como oneko por Tatsuya Kato — [man oneko (Ubuntu)](https://manpages.ubuntu.com/manpages/noble/man6/oneko.6.html)
- Los dos programas dependen de X11. En una sesión Wayland, xeyes solo sigue el puntero cuando está sobre ventanas XWayland (resumen de búsqueda) — [Medium: XWayland o Wayland nativo](https://medium.com/@bugaevc/how-to-easily-determine-if-an-app-runs-on-xwayland-or-on-wayland-natively-8191b506ab9a)
- pokemon-colorscripts imprime sprites de Pokémon como texto con caracteres Unicode y códigos de color ANSI, con cerca de 900 especies. Otras herramientas del mismo estilo son pokeshell (con sprites animados), krabby y pokeget (resúmenes de búsqueda) — [SlackBuilds: pokemon-colorscripts](https://slackbuilds.org/repository/15.0/misc/pokemon-colorscripts/); [GitHub: acxz/pokeshell](https://www.github.com/acxz/pokeshell)
- Ubuntu 25.10 cambió el terminal por defecto a Ptyxis, y Ubuntu 26.04 LTS lo mantiene: "the Terminal app is now provided by Ptyxis instead of GNOME Terminal" (resúmenes de búsqueda). GNOME Terminal y kitty siguen disponibles en el archivo de Ubuntu — [It's FOSS: Ubuntu 25.10](https://itsfoss.com/news/ubuntu-25-10-default-terminal-image-viewer/); [Ubuntu 26.04 LTS summary](https://documentation.ubuntu.com/release-notes/26.04/summary-for-lts-users/)

### Inferencias (Inferences)

- La versión de terminal sería una aplicación de TUI que activa los modos 1003 y 1006, calcula la dirección del ojo desde la celda bajo el puntero y usa el modo 1004 para «dormirse» cuando el terminal pierde el foco. Igual que en VS Code, fuera de la ventana del terminal no hay puntero que leer, y con sesiones solo Wayland tampoco hay un xeyes global que imitar.
- Con medios bloques, cada celda muestra dos píxeles verticales (color de texto y color de fondo), así que un sprite de 32×32 ocupa 32 columnas por 16 filas. Es el método que funciona en Ptyxis y en cualquier terminal con color.
- Sixel o el protocolo de kitty mejorarían la resolución solo donde existan, y habría que detectarlos al arrancar. No conviene que sean el camino principal para Ubuntu.
- Si los sprites se guardan como matrices de color indexado, por ejemplo en JSON, el mismo arte sirve para el `<canvas>` de la extensión y para los medios bloques del terminal.
- Opciones de framework: Textual permite prototipar rápido en Python, y Ratatui o Bubble Tea producen un solo binario sin dependencias. La elección depende más del lenguaje que prefiera el autor que de las capacidades de ratón, que las tres documentan.
- Dos formas de integrarlo: un panel pequeño de tmux con la aplicación viva, que sigue el puntero dentro de tmux, o una impresión estática al abrir el shell al estilo de pokemon-colorscripts, que no sigue nada.
- La misma aplicación funcionaría dentro del terminal integrado de VS Code.

### Vacíos (Gaps)

- No revisé la API de ratón de Bubble Tea v2 ni la documentación propia de Ratatui.
- No confirmé si Textual expone coordenadas en píxeles con el modo 1016.
- No verifiqué con documentación de Ptyxis o VTE su soporte del protocolo de kitty; solo consta que no aparecen en la lista de kitty.
- No comprobé cómo reenvía tmux los eventos de movimiento sin botón a la aplicación de un panel.
- No revisé el soporte de modos de ratón en Windows Terminal.
- El manual de xdotool y los de xeyes y oneko no mencionan Wayland; el comportamiento descrito viene de artículos de terceros.
