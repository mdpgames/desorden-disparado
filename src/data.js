// Las bolas: cada color lleva siempre el mismo ícono.
export const BALLS = [
  { file: 'roja', name: 'roja', tint: '#d9483f' }, { file: 'celeste', name: 'celeste', tint: '#6fd0d3' },
  { file: 'amarilla', name: 'amarilla', tint: '#f7cb4d' }, { file: 'verde', name: 'verde', tint: '#3f7a45' },
  { file: 'violeta', name: 'violeta', tint: '#6a45a3' }, { file: 'crema', name: 'crema', tint: '#fff0d6' },
  { file: 'comodin', name: 'Comodín', tint: '#ffe3a6' }, { file: 'petardo', name: 'Petardo', tint: '#f2a53a' },
];

// La colección: cada nivel ganado ordena una cosa en su repisa.
export const SHELVES = [
  ['Mate y merienda', [['mate', 'Mate'], ['pava', 'Pava'], ['yerba', 'Yerba'], ['termo', 'Termo'], ['medialuna', 'Medialuna'], ['alfajor', 'Alfajor']]],
  ['Parrilla y olla', [['choripan', 'Choripán'], ['empanada', 'Empanada'], ['asado', 'Tira de asado'], ['milanesa', 'Milanesa'], ['pizza', 'Pizza'], ['locro', 'Locro']]],
  ['Almacén', [['sifon', 'Sifón'], ['dulce', 'Dulce de leche'], ['fernet', 'Fernet con cola'], ['pinguino', 'Pingüino de vino'], ['vino', 'Copa de vino'], ['damajuana', 'Damajuana']]],
  ['Potrero y kiosco', [['pelota', 'Pelota de potrero'], ['camiseta', 'Camiseta'], ['balero', 'Balero'], ['chupetin', 'Chupetín'], ['helado', 'Helado'], ['ancho', 'Ancho de espadas']]],
  ['Peña', [['guitarra', 'Guitarra criolla'], ['bombo', 'Bombo legüero'], ['bandoneon', 'Bandoneón'], ['sombrero', 'Sombrero de tango'], ['poncho', 'Poncho'], ['alpargata', 'Alpargata']]],
  ['Ciudad', [['bondi', 'Bondi'], ['obelisco', 'Obelisco'], ['subte', 'Subte'], ['farol', 'Farol'], ['sol', 'Sol de Mayo'], ['ceibo', 'Flor de ceibo']]],
  ['Campo', [['carpincho', 'Carpincho'], ['hornero', 'Hornero'], ['llama', 'Llama'], ['yaguarete', 'Yaguareté'], ['facon', 'Facón'], ['boleadoras', 'Boleadoras']]],
].map(([name, things]) => ({ name, things: things.map(([file, label]) => ({ file, name: label })) }));
export const THINGS = SHELVES.flatMap((s) => s.things.map((t, n) => ({ ...t, shelf: s, n })));

// En el HTML único las imágenes viajan adentro del archivo; en la web se piden por su ruta.
export const asset = (path) => globalThis.DESORDEN_ARTE?.[path] || path;
export const PUBLIC_URL = 'https://mdpgames.github.io/desorden-disparado/';

export const AVATARS = ['Carpincho', 'Pingüino', 'Llama', 'Yaguareté', 'Hornero', 'Zorro', 'Ñandú', 'Mulita', 'Vaca'];
export const HELP = { petardo: 1, comodin: 2, crique: 1 };
