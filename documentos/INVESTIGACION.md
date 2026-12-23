# Investigación de Desorden Disparado

Lo más nuevo va arriba. [V] verificado, [M] citado de memoria o de un resumen, sin verificar.

## 23/12/2026 · Reforma total del arte

**¿Cómo hacer un arte suave a la vista, con personalidad y juice?** (pedido de Lutte)
- El agrado sube sobre todo con la claridad del color (0,69) y la excitación con la saturación (0,60) (Valdez y Mehrabian, 1994, leído en resumen [M] https://pubmed.ncbi.nlm.nih.gov/7996122/) → fondo claro o medio y poco saturado, sin azul marino. La saturación queda para las bolas.
- Lo más saturado que su entorno llama la atención, y si todo contrasta nada se destaca; se comprueba en gris (Tulleken, Gamasutra, 2015, leído en resumen [M] https://gamedeveloper.com/design/how-to-reduce-visual-confusion-in-your-game) → primero se ven las bolas, después el lanzador, después lo demás. Cada maqueta se mira en gris.
- Se prefieren las formas curvas a las que tienen ángulos (Bar y Neta, 2006, leído en resumen [M] https://pubmed.ncbi.nlm.nih.gov/16913943/) → sin filigranas en punta ni marcos rectos.
- El juice se suma por capas: partículas, sacudida, sonido y animación (Jonasson y Purho, "Juice it or lose it", 2012, leído en resumen [M] https://gdcvault.com/play/1016487/) → se aplica después de elegir la dirección de arte.
- Las tres direcciones (Plastilina, Afiche, Siesta) y sus paletas: **decisión propia, sin fuente**. Lutte eligió Plastilina el 23/12/2026.
- Qué se cambió: fondo lavanda y durazno en vez de azul marino; tres bolas claras con ícono marrón y tres oscuras con ícono crema; botones y tarjetas de plastilina; la bola se estira al volar, las vecinas tiemblan, las que explotan estallan en miguitas, las que caen rebotan en el piso, y el toldo se desenrolla. Con movimiento reducido no hay sacudida, resortes ni miguitas. Tiempos y fuerzas: **decisión propia**.

## 23/12/2026 · Diseño inicial

**¿Cuáles son las reglas del género?** El tiro va recto, rebota en las paredes y se detiene al tocar otra bola o el techo; el lanzador sortea entre los colores que quedan; 3 o más iguales explotan junto con las que cuelgan; el techo baja cada varios tiros (Wikipedia, *Puzzle Bobble*, revisión del 18/11/2022 [V] https://en.wikipedia.org/w/index.php?title=Puzzle_Bobble&oldid=1122670951).
- El original dispara solo si tardás. Acá no: los niveles van sin apuro (pedido de Lutte).
- El contador de tiros errados es la regla que pidió Lutte. No se encontró una cantidad fija confiable; acá va de 3 a 9 según la dificultad: **decisión propia, sin fuente**.
- Las bolas que se caen valen más. El original duplica por cada una (Arcade History [M]). Acá son 30 fijos contra 10 de las que explotan, para que el puntaje se lea: **decisión propia**.

**¿Cómo se apunta con el dedo?**
- El dedo tapa el objetivo, y al levantarlo la yema rueda y corre el puntero (Vogel y Baudisch, *Shift*, CHI 2007 [V] https://projects.csail.mit.edu/hci-reading/papers/chi2007-vogel.pdf) → el dedo marca la dirección, la línea y la bola de destino se ven lejos del dedo, y al soltar vale el ángulo de 60 ms antes. Los 60 ms son **decisión propia**.
- La acción se completa al soltar y se puede cancelar (WCAG 2.1, 2.5.2, 2018 [V] https://www.w3.org/TR/2018/REC-WCAG21-20180605/) → volver con el dedo al lanzador cancela el tiro.

**¿Cómo se distinguen las bolas sin depender del color?**
- El color no puede ser la única señal (WCAG 2.1, 1.4.1, 2018 [V]; Game Accessibility Guidelines [M] https://gameaccessibilityguidelines.com/ensure-no-essential-information-is-conveyed-by-a-fixed-colour-alone/) → cada color lleva siempre el mismo ícono, con silueta distinta y borde negro y crema. Se comprobó en gris y a 30 px.
- Tonos separados también en claridad (Okabe e Ito, 2002-2008 [V] https://jfly.uni-koeln.de/color/) → 6 colores y ningún naranja, que se confunde con el rojo y el amarillo.

**¿Cómo se mide la dificultad?**
- Tasa de victorias de bots en muchos intentos (Gudmundsson y otros, King, IEEE CIG 2018 [V] https://www.gwern.net/doc/reinforcement-learning/imitation-learning/2018-gudmundsson.pdf). Sin datos de jugadores reales, el 0 a 100 solo sirve para comparar niveles entre sí.
- Las habilidades distintas se simulan con error de pulso, no solo con bots más tontos (Isaksen y Nealen, AIIDE 2015 [V] https://cdn.aaai.org/ojs/12846/12846-52-16362-1-2-20201228.pdf) → los bots tienen ruido en el ángulo, ven menos jugadas y usan menos los rebotes.
- Si el jugador nota el ajuste, la experiencia se resiente (Sepúlveda y otros, 2020 [V] https://arxiv.org/pdf/2007.07220) → no se anuncia; los números se ven solo con ?debug=1, y cada nivel mueve la habilidad 12 puntos como máximo.
- Apuntar a un rendimiento de 0,72 y el ciclo de respiro y pico: **decisión propia, sin fuente**, igual que en Combinalos.

**¿Qué tamaño de botones y texto?** Piso de 44 px por botón (WCAG 2.1, 2.5.5, 2018 [V]) y texto de lectura de 8 a 12 puntos en pantallas de mano para mayores (Darroch y otros, INTERACT 2005 [M el año] https://www.dcs.gla.ac.uk/utopia/papers/interact05.html) → botones de 48 px o más, y "Cómo se juega" separado de "Ayudas" para no achicar la letra.

**¿Cuánta animación?** Ni nada ni al extremo (Kao, 2020 [M], citado por Lin y otros, 2022 [V] https://arxiv.org/pdf/2208.06155) → explosión y caída breves; lo grande queda para caídas grandes y para ganar. Con movimiento reducido las bolas se desvanecen y no hay sacudida (Craig, WebKit, 2017 [V] https://webkit.org/blog/7551/responsive-design-for-motion/).

**Lo ya investigado en Combinalos y que vale acá:** franja amarilla, tarjetas sin scroll, controles abajo y reglas contadas cuando pasan. Ver `documentos/INVESTIGACION.md` de ese repo.
