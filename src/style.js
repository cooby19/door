// Shared painterly materials. Every material is bound to a "world" so the portal view can clip the near half-space.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, cameraPosition, float, floor, fract, hash, mix, normalWorld, positionWorld, select,
  smoothstep, step, texture3D, uniform, vec2, vec3, abs, max, min, normalize, dFdx, dFdy, cross, dot, sin,
  positionView, cameraViewMatrix, faceDirection, color as tslColor, texture, uv,
} from 'three/tsl';
import { noiseData } from './noise.js';

// The noise takes a few hundred ms to make, so a worker does it while the scene is being built. Wait for noiseReady before
// drawing anything.
const N = 64, noiseTex = new THREE.Data3DTexture(null, N, N, N);
noiseTex.wrapS = noiseTex.wrapT = noiseTex.wrapR = THREE.RepeatWrapping; noiseTex.minFilter = noiseTex.magFilter = THREE.LinearFilter;
export const noiseReady = new Promise((done, fail) => {
  const w = new Worker(new URL('./noise.worker.js', import.meta.url), { type: 'module' });
  w.onmessage = (e) => { done(e.data); w.terminate(); }; w.onerror = fail; w.postMessage(N);
}).catch(() => noiseData(N)).then((data) => { noiseTex.image.data = data; noiseTex.needsUpdate = true; }); // no worker: make it here
export const n3 = (p) => texture3D(noiseTex, p).level(0);
export const uTime = uniform(0);

export class World {
  constructor() {
    this.scene = new THREE.Scene();
    this.clip = uniform(0); // 0 = main view, ±1 = seen through the door: drop everything on the viewer's side
    // the mirrored camera lies below the water, which is how shaders recognise the reflection pass
    this.keep = Fn(() => {
      const mirrored = cameraPosition.y.lessThan(-0.02).and(positionWorld.y.lessThan(-0.01));
      const near = positionWorld.z.mul(this.clip).greaterThan(0.001);
      return mirrored.or(near).not();
    })();
  }
  bind(m) { m.maskNode = this.keep; m.maskShadowNode = float(1).greaterThan(0); return m; }
}

const C = (h) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); };
export { C };

// crisp paint-patch mask: noise with a hard-ish edge
export const patch = (n, t, w = 0.03) => smoothstep(float(t).sub(w), float(t).add(w), n);

export const faceUV = Fn(() => {
  const n = abs(normalWorld), p = positionWorld;
  return select(n.y.greaterThan(0.7), p.xz, select(n.x.greaterThan(n.z), p.zy, p.xy));
});

// bump from a scalar height, screen-space derivative
export const bump = (h, k) => Fn(() => {
  const s = dFdx(positionView), t = dFdy(positionView), N = normalWorld.transformDirection(cameraViewMatrix);
  const r1 = cross(t, N), r2 = cross(N, s), det = dot(s, r1);
  const g = det.sign().mul(dFdx(h).mul(r1).add(dFdy(h).mul(r2))).mul(k);
  return normalize(abs(det).mul(N).sub(g));
})();

const waterline = (c) => {
  const y = positionWorld.y, w = n3(positionWorld.mul(0.21)).r.sub(0.5).mul(0.5);
  const wet = smoothstep(0.75, 0.05, y.add(w));
  const algae = smoothstep(0.42, 0.1, y.add(w.mul(0.7)));
  return mix(mix(c, c.mul(vec3(0.6, 0.68, 0.7)), wet), C('#4c6a45').mul(0.6), algae.mul(0.6));
};

// aux: x = block pattern, y = weathering, z = moss
export function stoneMaterial(world) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  m.vertexColors = false;
  m.colorNode = Fn(() => {
    const aux = attribute('aux', 'vec3'), base = attribute('color', 'vec3');
    const p = positionWorld, q = faceUV();
    const row = floor(q.y.div(0.27)), qx = q.x.div(0.62).add(fract(row.mul(0.5)));
    const cell = vec2(floor(qx), row), f = vec2(fract(qx), fract(q.y.div(0.27)));
    const wob = n3(p.mul(0.9)).b.sub(0.5).mul(0.09);
    const edge = min(min(f.x, f.x.oneMinus()).mul(0.62), min(f.y, f.y.oneMinus()).mul(0.27)).add(wob.mul(0.12));
    const mortar = smoothstep(0.018, 0.008, edge).mul(aux.x);
    const id = hash(cell.x.mul(17.3).add(cell.y.mul(131.7)).add(4000));
    let c = base.mul(mix(float(1), id.mul(0.34).add(0.82), aux.x));
    const big = n3(p.mul(0.07)).r, mid = n3(p.mul(0.29)).r, fine = n3(p.mul(1.1)).b;
    // flat, overlapping washes rather than photographic grain
    c = mix(c, c.mul(vec3(1.16, 1.1, 0.98)), patch(mid, 0.53, 0.05).mul(0.7));
    c = mix(c, c.mul(vec3(0.72, 0.78, 0.86)), patch(big.add(mid.mul(0.35)), 0.7, 0.05).mul(aux.y).mul(0.75));
    c = mix(c, c.mul(vec3(0.8, 0.79, 0.84)), patch(fine.add(mid.mul(0.4)), 0.78, 0.04).mul(aux.y).mul(0.6));
    const streak = n3(vec3(p.x.add(p.z).mul(0.55), p.y.mul(0.035), 0.3)).b;
    c = mix(c, c.mul(vec3(0.66, 0.7, 0.72)), patch(streak, 0.6, 0.05).mul(aux.y).mul(0.55));
    c = mix(c, c.mul(0.55), mortar.mul(0.8));
    const up = smoothstep(0.35, 0.8, normalWorld.y);
    const moss = up.mul(patch(mid.add(fine.mul(0.3)), 0.56, 0.06)).add(patch(mid.add(fine.mul(0.35)), 0.82, 0.04).mul(0.8)).mul(aux.z).clamp(0, 1);
    c = mix(c, mix(C('#5d7f35'), C('#93a848'), fine), moss.mul(0.85));
    return waterline(c);
  })();
  return world.bind(m);
}

export function ironMaterial(world) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0.1 });
  m.colorNode = Fn(() => {
    const aux = attribute('aux', 'vec3'), base = attribute('color', 'vec3'), p = positionWorld;
    const a = n3(p.mul(0.33)).r, b = n3(p.mul(1.7)).b;
    const rust = patch(a.add(b.mul(0.45)), float(0.86).sub(aux.y.mul(0.16)), 0.03);
    let c = mix(base, base.mul(1.18), patch(b, 0.55, 0.05).mul(0.6));
    c = mix(c, mix(C('#8a4a2b'), C('#c47a45'), b), rust.mul(0.92));
    return waterline(c);
  })();
  return world.bind(m);
}

// generic flat-painted timber; grain follows the longest axis stored in the 'grain' attribute
export function timberMaterial(world) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
  m.colorNode = Fn(() => {
    const base = attribute('color', 'vec3'), g = attribute('grain', 'vec3');
    const ring = n3(vec3(g.x.mul(1.9), g.y.mul(0.16), g.z.mul(1.9))).b;
    let c = mix(base.mul(0.62), base.mul(1.15), patch(ring, 0.47, 0.1));
    c = mix(c, c.mul(vec3(0.72, 0.78, 0.9)), patch(n3(g.mul(0.4)).r, 0.55, 0.05).mul(0.55));
    return waterline(c);
  })();
  return world.bind(m);
}

export function glassMaterial(world) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const v = Fn(() => {
    const p = positionWorld, V = normalize(cameraPosition.sub(p));
    const s = sin(p.x.add(p.y.mul(1.4)).add(p.z.mul(0.8)).mul(2.1).add(n3(p.mul(0.2)).r.mul(5)));
    const streak = smoothstep(0.55, 0.62, s).mul(0.3);
    const fres = float(1).sub(abs(dot(V, normalWorld))).pow(2.5);
    const dirt = patch(n3(p.mul(0.45)).r, 0.56, 0.05).mul(0.22);
    return vec3(streak, fres, dirt);
  })();
  m.colorNode = mix(mix(C('#9fd6dc'), C('#fff1d2'), v.x.mul(2.5)), C('#8fa38a'), v.z.mul(2));
  m.opacityNode = v.x.add(v.y.mul(0.5)).add(v.z).add(0.1).clamp(0, 0.8);
  return world.bind(m);
}

// a small hand-drawn leaf atlas painted on canvas: 2x2 = leaf spray, ivy, reed tuft, fern
let leafTex;
export function leafAtlas() {
  if (leafTex) return leafTex;
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S * 2;
  const x = c.getContext('2d');
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const leaf = (px, py, a, l, w, tone) => {
    x.save(); x.translate(px, py); x.rotate(a);
    const shade = (k) => `rgb(${k},${k},${k})`;
    x.fillStyle = shade(tone); x.beginPath(); x.moveTo(0, 0);
    x.quadraticCurveTo(l * 0.35, -w, l, 0); x.quadraticCurveTo(l * 0.35, w, 0, 0); x.fill();
    x.fillStyle = shade(Math.min(255, tone + 34)); x.beginPath(); x.moveTo(0, 0);
    x.quadraticCurveTo(l * 0.35, -w, l, 0); x.quadraticCurveTo(l * 0.4, -w * 0.15, 0, 0); x.fill();
    x.restore();
  };
  const cell = (cx, cy, fn) => { x.save(); x.beginPath(); x.rect(cx * S, cy * S, S, S); x.clip(); x.translate(cx * S, cy * S); fn(); x.restore(); };
  cell(0, 0, () => { for (let i = 0; i < 70; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 170; leaf(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, r() * 6.28, 60 + r() * 34, 20 + r() * 9, 120 + i * 1.3); } });
  cell(1, 0, () => { for (let i = 0; i < 34; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 165, px = 256 + Math.cos(a) * d, py = 256 + Math.sin(a) * d, b = 1.2 + r(); for (let k = -1; k < 2; k++) leaf(px, py, b + k * 0.72, k ? 52 : 74, 25, 118 + i * 2.6); } });
  cell(0, 1, () => { for (let i = 0; i < 46; i++) { const b = 256 + (r() - 0.5) * 120, t = b + (r() - 0.5) * 330, h = 170 + r() * 310, k = 110 + r() * 100; x.fillStyle = `rgb(${k},${k},${k})`; x.beginPath(); x.moveTo(b - 7, 512); x.quadraticCurveTo(b, 512 - h * 0.6, t, 512 - h); x.quadraticCurveTo(b + 10, 512 - h * 0.55, b + 8, 512); x.fill(); } });
  cell(1, 1, () => { for (let j = 0; j < 7; j++) { const a = -1.57 + (j - 3) * 0.36, L = 330 + r() * 110; for (let i = 0; i < 18; i++) { const u = i / 18, d = 40 + u * L, bx = 256 + Math.cos(a) * d * 0.9, by = 505 + Math.sin(a) * d + u * u * 60, l = 62 * (1 - u * 0.75); leaf(bx, by, a + 0.9, l, 10, 125 + j * 12); leaf(bx, by, a - 0.9, l, 10, 135 + j * 12); } } });
  // the drawing is grey, so two channels are enough: r = tone, g = coverage; rows bottom up
  const W = S * 2, px = x.getImageData(0, 0, W, W).data, d = new Uint8Array(W * W * 2);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const a = ((W - 1 - j) * W + i) * 4, b = (j * W + i) * 2; d[b] = px[a]; d[b + 1] = px[a + 3]; }
  leafTex = new THREE.DataTexture(d, W, W, THREE.RGFormat, THREE.UnsignedByteType); leafTex.anisotropy = 4; leafTex.magFilter = THREE.LinearFilter; leafTex.minFilter = THREE.LinearMipmapLinearFilter;
  leafTex.generateMipmaps = true; leafTex.needsUpdate = true; return leafTex;
}

export function foliageMaterial(world, { night = false } = {}) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  const t = texture(leafAtlas(), attribute('uv2x', 'vec2'));
  const tint = attribute('color', 'vec3');
  m.colorNode = Fn(() => {
    const k = t.r;
    const c = mix(tint.mul(vec3(0.5, 0.62, 0.72)), tint.mul(vec3(1.12, 1.08, 0.9)), smoothstep(0.42, 0.86, k));
    return night ? c.mul(vec3(0.5, 0.7, 1.0)) : c;
  })();
  m.opacityNode = t.g; m.alphaTest = 0.42;
  const sway = attribute('sway', 'float');
  m.positionNode = Fn(() => {
    const p = attribute('position', 'vec3');
    const w = sin(uTime.mul(1.3).add(p.x.mul(0.9)).add(p.z.mul(0.7))).add(sin(uTime.mul(2.3).add(p.x.mul(2.1))).mul(0.4));
    return p.add(vec3(w, 0, w.mul(0.5)).mul(sway).mul(0.05));
  })();
  world.bind(m); m.maskShadowNode = t.g.greaterThan(0.42); return m; // leaf-shaped shadows
}
