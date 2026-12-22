// Tileable 3D noise volume, generated on the CPU once: R = perlin fbm, G = worley fbm, B = fine perlin, A = ridged
import * as THREE from 'three/webgpu';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeNoiseVolume(N = 64) {
  const r = rng(7);
  const P = new Uint8Array(512);
  const perm = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  const G = [[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const perlin = (x, y, z, f) => {
    x *= f; y *= f; z *= f;
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    const fx = x - X, fy = y - Y, fz = z - Z, u = fade(fx), v = fade(fy), w = fade(fz);
    const g = (i, j, k) => {
      const h = P[P[P[(X + i) % f] + ((Y + j) % f)] + ((Z + k) % f)] % 12, q = G[h];
      return q[0] * (fx - i) + q[1] * (fy - j) + q[2] * (fz - k);
    };
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(g(0,0,0), g(1,0,0), u), L(g(0,1,0), g(1,1,0), u), v), L(L(g(0,0,1), g(1,0,1), u), L(g(0,1,1), g(1,1,1), u), v), w);
  };
  const cells = {};
  for (const f of [4, 8, 16]) { const a = new Float32Array(f * f * f * 3); for (let i = 0; i < a.length; i++) a[i] = r(); cells[f] = a; }
  const worley = (x, y, z, f) => {
    x *= f; y *= f; z *= f;
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), c = cells[f];
    let m = 9;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      const a = (X + i + f) % f, b = (Y + j + f) % f, d = (Z + k + f) % f, o = (a + f * (b + f * d)) * 3;
      const dx = X + i + c[o] - x, dy = Y + j + c[o + 1] - y, dz = Z + k + c[o + 2] - z, q = dx * dx + dy * dy + dz * dz;
      if (q < m) m = q;
    }
    return 1 - Math.min(1, Math.sqrt(m));
  };
  const data = new Uint8Array(N * N * N * 4);
  let o = 0;
  const b = (v) => Math.max(0, Math.min(255, v * 255)) | 0;
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / N, y = j / N, z = k / N;
    const p1 = perlin(x, y, z, 4), p2 = perlin(x, y, z, 8), p3 = perlin(x, y, z, 16);
    data[o++] = b(0.5 + 0.62 * (p1 + p2 * 0.5 + p3 * 0.25));
    data[o++] = b(worley(x, y, z, 4) * 0.6 + worley(x, y, z, 8) * 0.28 + worley(x, y, z, 16) * 0.12);
    data[o++] = b(0.5 + 0.7 * (p3 + p2 * 0.3));
    data[o++] = b(1 - Math.abs(p2 + p3 * 0.5) * 2.2);
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
