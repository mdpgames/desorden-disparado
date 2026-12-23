import { generateLevel } from './engine.js';
self.onmessage = (e) => self.postMessage({ id: e.data.id, level: generateLevel(e.data.spec) });
