# Desorden Disparado

Bubble Shooter clásico con todo lo argentino. Se juega en el navegador, solo o en duelo. Hermano de [Combinalos](https://github.com/mdpgames/combinalos).

**Jugar:** https://mdpgames.github.io/desorden-disparado/

## Correrlo en esta máquina

```
node herramientas/servir.mjs
```

Abrí http://localhost:8124/. No hace falta compilar nada. Con `?debug=1` se ven la habilidad medida, la dificultad pedida y la del nivel. En PC también se juega con el teclado: flechas, Espacio y C.

## Cómo está armado

| Archivo | Qué hace |
|---|---|
| `src/engine.js` | Panal, recorrido con rebotes, reglas, bots, formas de tablero y medición de dificultad |
| `src/skill.js` | Mide cómo jugaste y elige la dificultad del nivel siguiente |
| `src/worker.js` | Arma el próximo nivel en segundo plano |
| `src/board.js` | Dibujo, puntería y animaciones en canvas |
| `src/net.js` | Conexión del duelo: WebRTC directo, o dos pestañas del mismo navegador |
| `src/store.js` | Guardado local y jugadores |
| `src/ranking.js` | Ranking local, listo para cambiarlo por Firebase (`documentos/FIREBASE.md`) |
| `src/audio.js` | Efectos y música sintetizados |
| `src/main.js` | Pantallas y flujo |

**Niveles.** Se combinan 14 formas, 7 maneras de pintar, de 3 a 6 colores y de 3 a 9 tiros errados. Un bot tiene que ganarlo: esa partida queda grabada en el nivel y las pruebas la repiten. Después lo juegan 42 veces tres bots de distinta mano. De ahí sale una dificultad de 0 a 100, y se elige el tablero que más se acerca a la pedida.

**Adaptación.** Al terminar un nivel se miran resultado, puntería, tiros errados, qué tan cerca llegaron las bolas de la línea, tiempo y ayudas. Eso mueve la habilidad del jugador. El nivel siguiente se pide un poco por debajo de esa habilidad, y si perdiste, bastante más abajo.

**Duelo.** No hay servidor propio. PeerJS (servicio público y gratuito) presenta a los dos navegadores y la partida va directo entre ellos. Quien crea la sala arma el nivel y decide el resultado. La bola número N es la misma para los dos mientras tengan los mismos colores en el tablero.

**Convive con Combinalos** en el mismo dominio: el guardado es `desorden-disparado.v1`, el caché `desorden-disparado-v1` y las salas empiezan con `desorden-disparado-ar-v1-`.

## Pruebas

```
npm test
node tests/calibrar.mjs
```

## HTML único

`html-unico/DesordenDisparado.html` tiene todo el juego adentro y abre con doble clic. Se rearma después de cada cambio con `node herramientas/html-unico.cjs <carpeta con esbuild instalado>`. El arte se recorta con `herramientas/recortar.cjs`.

## Licencias de terceros

Alfa Slab One y Oswald: OFL (`fuentes/`). PeerJS: MIT (`src/peerjs-LICENSE.txt`).
