import { noiseData } from './noise.js';
onmessage = (e) => { const d = noiseData(e.data); postMessage(d, [d.buffer]); };
