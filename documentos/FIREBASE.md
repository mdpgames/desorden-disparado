# Pasar el Ranking a Firebase

Todavía no está hecho. El juego ya está preparado: las pantallas solo hablan con el objeto `ranking` de `src/ranking.js`, que tiene tres funciones asíncronas.

| Función | Cuándo se llama | Qué hace hoy |
|---|---|---|
| `list(by)` | Al abrir Ranking; `by` es `'puntos'` o `'duelos'` | Ordena los jugadores del dispositivo y los rivales |
| `submit(jugador)` | Al ganar un nivel, y al terminar un duelo | Nada: el dato ya está en el perfil |
| `submitRival(rival)` | Al conocer a un rival de duelo | Lo guarda en este dispositivo |

`list` devuelve `{ id, name, avatar, level, points, duelWins, value, mine }`, ya ordenado.

Pasos:
1. Crear el proyecto de Firebase, con Firestore y entrada anónima.
2. Escribir en `src/ranking.js` un objeto `remote` con las mismas tres funciones. Conviene una colección propia, `desorden_ranking`, para no mezclarla con la de Combinalos.
3. Cambiar la última línea por `export const ranking = remote;`, y usar `local` si no hay conexión.
4. En las reglas de Firestore, que cada usuario escriba solo su fila, con topes de puntos por nivel. Los puntos se calculan en el navegador, así que sin un control del servidor se pueden inventar.
