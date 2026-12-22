// A drowned glasshouse: shaded brick arcade on the left, sunlit iron ribs on the right, a leaning clock tower beyond.
import * as THREE from 'three/webgpu';
import { Fn, float, vec3, mix, smoothstep, positionWorld, normalWorld, dot, normalize, cameraPosition, exp, uv, abs, attribute, sin } from 'three/tsl';
import { Batch, Plants, archShape, archHole, extrude, TRS } from './geo.js';
import { C, n3, patch, stoneMaterial, ironMaterial, timberMaterial, glassMaterial, foliageMaterial, uTime } from './style.js';

export function buildRuins(world, q) {
  const root = new THREE.Group(); world.scene.add(root);
  const S = new Batch(101), I = new Batch(102), W = new Batch(103), G = new Batch(104), P = new Plants(105), solids = [];
  const r = S.r, IRON = '#5f8f86', brick = [1, 0.9, 0.7];
  const wallTuft = (x, y, z) => P.tuft(x, y, z, 0.4 + r() * 0.6, r() < 0.5 ? '#8fae46' : '#6d9440', 2, r() < 0.7 ? 2 : 3);

  // wall running along local x, openings cut out, ragged top
  function wall(len, h, depth, holes, { ragged = 1, top = null, min = -1, col = '#c9a58c' } = {}) {
    const s = new THREE.Shape(); s.moveTo(-len / 2, -0.6); s.lineTo(len / 2, -0.6); let x = len / 2; const tops = [];
    while (x > -len / 2) { const w = 0.62 * (1 + Math.floor(r() * 3)), H = Math.max(min, (top ? top(x) : h) - Math.floor(r() * 4) * 0.27 * ragged); s.lineTo(x, H); x = Math.max(-len / 2, x - w); s.lineTo(x, H); tops.push([x + w / 2, H]); }
    s.closePath(); for (const o of holes) s.holes.push(archHole(...o)); return { geo: extrude(s, depth), tops, col };
  }
  // ---- left arcade (three straight bays stepping outwards)
  for (const [cx, cz, ry, len, h] of [[-13, 9, 1.72, 17, 7.6], [-13.6, -9.5, 1.57, 19, 9.2], [-11.5, -28, 1.32, 17, 7]]) {
    const M = TRS([cx, 0, cz], [0, ry, 0]), holes = [], n = Math.floor(len / 3.1);
    for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 3.1; holes.push([x, 1.05, -0.4, 2.3]); holes.push([x, 0.72, 4.35, 5.7]); }
    const w = wall(len, h, 0.75, holes, { min: 6.65, top: (x) => h + Math.sin(x * 0.6 + cx) * 0.9 - (Math.abs(x) > len * 0.36 ? 1.8 : 0) });
    S.xf.copy(M); S.add(w.geo, null, '#b8917c', brick);
    S.box(len, 0.24, 1.1, [0, 3.72, 0.1], [0, 0, 0], '#d3c4a6', [0, 0.9, 0.9]);
    for (let i = 0; i <= n; i++) { const x = (i - n / 2) * 3.1; S.box(0.62, 3.7, 0.5, [x, 1.6, 0.42], [0, 0, 0], '#cbb795', [0, 1, 0.5]); S.box(0.8, 0.22, 0.66, [x, 2.5, 0.42], [0, 0, 0], '#d9c9a8', [0, 0.8, 0.8]); }
    for (let i = 0; i < n; i++) { // keystones, lattice windows
      const x = (i - (n - 1) / 2) * 3.1; S.box(0.3, 0.55, 0.92, [x, 3.42, 0], [0, 0, 0], '#ddcfae', [0, 0.7, 0.2]);
      I.xf.copy(M); const gone = r() < 0.25;
      if (!gone) { for (let k = -2; k <= 2; k++) if (r() < 0.86) I.box(0.05, 2.0 - Math.abs(k) * 0.14 - (r() < 0.25 ? 0.7 : 0), 0.06, [x + k * 0.27, 5.3, 0.1], [0, 0, (r() - 0.5) * 0.03], '#d8d2bc', [0, 0.9, 0]); for (let k = 0; k < 4; k++) if (r() < 0.86) I.box(1.42, 0.05, 0.06, [x, 4.62 + k * 0.42, 0.1], [0, 0, (r() - 0.5) * 0.05], '#d8d2bc', [0, 0.9, 0]);
        G.xf.copy(M); for (let a = -2; a < 2; a++) for (let b = 0; b < 4; b++) if (r() < 0.45) G.box(0.25, 0.39, 0.012, [x + (a + 0.5) * 0.27, 4.42 + b * 0.42, 0.08], [0, 0, 0], '#fff'); }
    }
    // balcony rail remnants
    for (let i = 0; i < len / 0.45; i++) { const x = -len / 2 + i * 0.45; if (n3hash(x + cz) < 0.35) continue; I.box(0.035, 0.85, 0.035, [x, 4.25, 0.56], [0, 0, (r() - 0.5) * 0.12], IRON, [0, 0.8, 0]); }
    I.box(len * 0.55, 0.05, 0.06, [-len * 0.14, 4.68, 0.56], [0, 0, 0.012], IRON, [0, 0.8, 0]);
    // back room to give the openings depth
    S.box(len, h - 2.6, 0.4, [0, (h - 2.6) / 2 - 0.4, -4.2], [0, 0, 0], '#8c7a78', brick); S.box(len, 0.25, 4.2, [0, 3.72, -2.2], [0, 0, 0], '#94857c', [0, 0.8, 0.8]);
    const v = new THREE.Vector3(), at = (x, y, z) => v.set(x, y, z).applyMatrix4(M).toArray();
    for (const [x, H] of w.tops) if (r() < 0.7) wallTuft(...at(x, H - 0.05, 0));
    for (let i = 0; i < len * 1.3; i++) wallTuft(...at((r() - 0.5) * len, 3.83, 0.35 + r() * 0.25));
    for (let i = 0; i < 6; i++) { const x = (Math.floor(r() * n) - (n - 1) / 2) * 3.1 + 1.5, H = 4.9 + r() * 1.6; P.vine([at(x, H, 0.5), at(x + 0.3, H - 1.6, 0.72), at(x - 0.2, H - 3, 0.75), at(x + 0.2, Math.max(0.6, H - 4.6), 0.72)], { col: r() < 0.5 ? '#4f8038' : '#7a9a40', size: 0.55, step: 0.11, spread: 0.4, yaw: ry }); }
    S.xf.identity(); I.xf.identity(); G.xf.identity();
    solids.push({ x: cx, z: cz, ry, hx: len / 2, hz: 0.95 });
  }
  // ---- rusted water tank on stilts behind the arcade
  { const X = -17.5, Z = -20, Y = 10.5; for (const a of [0.78, 2.36, 3.93, 5.5]) I.bar([X + Math.cos(a) * 2.3, -1, Z + Math.sin(a) * 2.3], [X + Math.cos(a) * 1.5, Y, Z + Math.sin(a) * 1.5], 0.2, IRON, [0, 1, 0]);
    for (const y of [3, 6.4, 9.4]) for (let i = 0; i < 4; i++) { const a = 0.78 + i * 1.571, k = 2.3 - (y / Y) * 0.8, b = a + 1.571; I.bar([X + Math.cos(a) * k, y, Z + Math.sin(a) * k], [X + Math.cos(b) * k, y, Z + Math.sin(b) * k], 0.1, IRON, [0, 1, 0]); if (y < 9) { const k2 = 2.3 - ((y + 3) / Y) * 0.8; I.bar([X + Math.cos(a) * k, y, Z + Math.sin(a) * k], [X + Math.cos(b) * k2, y + 3, Z + Math.sin(b) * k2], 0.06, IRON, [0, 1, 0]); } }
    I.cyl(2.05, 2.05, 2.9, 22, [X, Y + 1.5, Z], [0, 0, 0.04], '#7da79a', [0, 1, 0]); I.cyl(0.15, 2.3, 0.95, 22, [X, Y + 3.4, Z], [0, 0, 0.04], '#a7644a', [0, 0.6, 0]); for (const y of [0.4, 1.5, 2.6]) I.cyl(2.1, 2.1, 0.09, 22, [X, Y + y, Z], [0, 0, 0.04], '#5c7d74', [0, 1, 0]); }

  // ---- right: glasshouse nave, ribs broken progressively towards the viewer
  const NX = 13.5, NW = 6.6, SP = 4.6, RISE = 6.4;
  const rib = (t) => { const a = t * Math.PI; return [NX - Math.cos(a) * NW, SP + Math.sin(a) ** 0.82 * RISE]; };
  const ribs = 11, dz = 3.7, z0 = 13;
  const keepTo = [0.2, 0.34, 1, 0.46, 1, 1, 1, 0.62, 1, 1, 1];
  for (let i = 0; i < ribs; i++) {
    const z = z0 - i * dz;
    for (const s of [-1, 1]) { const x = NX + s * NW; I.cyl(0.13, 0.16, SP + 1, 10, [x, SP / 2 - 0.5, z], [0, 0, 0], IRON, [0, 0.8, 0]); I.cyl(0.3, 0.17, 0.4, 10, [x, SP - 0.1, z], [0, 0, 0], '#83aaa0', [0, 0.5, 0]); I.cyl(0.26, 0.3, 0.5, 8, [x, 0.95, z], [0, 0, 0], '#83aaa0', [0, 0.7, 0]); solids.push({ x, z, r: 0.45 }); }
    const N = 30, K = Math.round(N * keepTo[i]);
    for (let k = 0; k < K; k++) { const a = rib(k / N), b = rib((k + 1) / N); I.bar([...a, z], [...b, z], 0.17, IRON, [0, 0.8, 0]); const c = [(a[0] - NX) * 0.93 + NX, (a[1] - SP) * 0.93 + SP], d = [(b[0] - NX) * 0.93 + NX, (b[1] - SP) * 0.93 + SP]; I.bar([...c, z], [...d, z], 0.08, IRON, [0, 0.8, 0]); if (k % 2) I.bar([...a, z], [...d, z], 0.05, IRON, [0, 0.8, 0]); }
    if (keepTo[i] < 1) for (let k = N - 5; k < N; k++) I.bar([...rib(k / N), z], [...rib((k + 1) / N), z], 0.17, IRON, [0, 1, 0]);
    if (i < ribs - 1) for (let k = 0; k <= 12; k++) { // purlins + panes
      const t = k / 12, lim = Math.min(keepTo[i], keepTo[i + 1]); if (t > lim + 0.01 && t < 0.86) continue; const a = rib(t);
      if (r() < 0.9) I.bar([...a, z], [a[0], a[1] - (r() < 0.08 ? 0.5 : 0), z - dz], 0.085, IRON, [0, 0.9, 0]);
      if (k < 12) { const b = rib(t + 1 / 12); for (let m = 0; m < 4; m++) { const zz = z - (m + 0.5) * (dz / 4);
        if (m) I.bar([...a, zz + dz / 8], [...b, zz + dz / 8], 0.04, IRON, [0, 0.7, 0]);
        if (r() < 0.4) { const A = new THREE.Vector2(b[0] - a[0], b[1] - a[1]); G.box(A.length() * (r() < 0.25 ? 0.5 : 0.97), 0.012, dz / 4 - 0.05, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zz], [0, 0, A.angle()], '#fff'); } } }
    }
    if (i < ribs - 1) for (const s of [-1, 1]) { // plinth wall with low arches; the near side has gaps to walk through
      const zc = z - dz / 2, x = NX + s * NW; if (s < 0 && (i === 1 || i === 4 || i === 7)) continue;
      const w = wall(dz - 0.3, 1.15, 0.45, [[0, 0.62, -0.5, 0.25]], { ragged: 0.6 }); S.xf.copy(TRS([x, 0, zc], [0, Math.PI / 2, 0])); S.add(w.geo, null, '#e0bd98', brick); if (r() < 0.8) S.box(dz - 0.4, 0.13, 0.62, [0, 1.12, 0], [0, 0, 0], '#eadbb8', [0, 0.6, 0.9]); S.xf.identity();
      solids.push({ x, z: zc, ry: Math.PI / 2, hx: dz / 2, hz: 0.4 });
      for (let k = 0; k < 5; k++) wallTuft(x + (r() - 0.5) * 0.4, 1.1, zc + (r() - 0.5) * dz);
      if (r() < 0.75) P.vine([[x, 1.1, zc], [x - s * 0.1, 2.4, zc + 0.8], [x, SP, z], [...rib(s < 0 ? 0.08 : 0.92), z], [...rib(s < 0 ? 0.17 : 0.86), z - 0.05]], { col: r() < 0.5 ? '#6f9c3c' : '#91ad48', size: 0.6, step: 0.12, spread: 0.4, yaw: s < 0 ? -1.57 : 1.57 });
    }
  }
  for (const k of [0.4, 0.5, 0.6]) I.bar([...rib(k), z0 - 2 * dz], [...rib(k), z0 - 10 * dz], 0.14, IRON, [0, 0.8, 0]);
  // gable wall closing the far end of the nave
  { const w = wall(NW * 2 + 1.2, 6.2, 0.8, [[0, 1.7, -0.4, 2.6], [-4.2, 0.9, 0.9, 3], [4.2, 0.9, 0.9, 3]], { top: (x) => 11 - x * x * 0.13 }); S.add(w.geo, TRS([NX, 0, z0 - 10 * dz - 0.6]), '#dcb591', brick); for (const [x, H] of w.tops) wallTuft(NX + x, H - 0.05, z0 - 10 * dz - 0.6); solids.push({ x: NX, z: z0 - 10 * dz - 0.6, ry: 0, hx: 7.2, hz: 0.45 }); }

  // ---- leaning clock tower, far right of centre (blank dial, stopped hands)
  { S.xf.copy(TRS([-2.6, -0.8, -50], [0.02, -0.22, -0.105])); I.xf.copy(S.xf); const c = '#dfb48c';
    S.box(5.4, 14, 5.4, [0, 7, 0], [0, 0, 0], c, brick); for (const y of [0.8, 5.2, 13.8, 19.2]) S.box(6, 0.4, 6, [0, y, 0], [0, 0, 0], '#eedcb4', [0, 0.7, 0.8]);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { S.box(0.9, 18.6, 0.9, [x * 2.5, 9.6, z * 2.5], [0, 0, 0], '#e6c79c', [0, 0.8, 0.3]); I.cyl(0, 0.42, 1.8, 6, [x * 2.6, 20.2, z * 2.6], [0, 0, 0], '#4f7f86', [0, 0.4, 0]); }
    S.box(4.6, 5, 4.6, [0, 16.4, 0], [0, 0, 0], '#c79c7c', brick);
    for (let f = 0; f < 4; f++) { const a = f * Math.PI / 2, R = TRS([0, 0, 0], [0, a, 0]), base = S.xf.clone(); S.xf.multiply(R); I.xf.copy(S.xf);
      S.cyl(1.75, 1.75, 0.4, 32, [0, 16.5, 2.42], [Math.PI / 2, 0, 0], '#8d6a52', [0, 0.6, 0]); S.cyl(1.52, 1.52, 0.46, 32, [0, 16.5, 2.44], [Math.PI / 2, 0, 0], '#f3ead0', [0, 0.7, 0]);
      for (let k = 0; k < 12; k++) { const t = (k * Math.PI) / 6; I.box(0.07, k % 3 ? 0.2 : 0.36, 0.05, [Math.sin(t) * 1.27, 16.5 + Math.cos(t) * 1.27, 2.69], [0, 0, -t], '#39505c', [0, 0, 0]); }
      if (f < 2) { I.box(0.1, 1.1, 0.06, [0.38, 16.88, 2.72], [0, 0, -0.8], '#39505c', [0, 0, 0]); I.box(0.13, 0.75, 0.06, [-0.24, 16.27, 2.72], [0, 0, -0.8 + 3.1], '#39505c', [0, 0, 0]); }
      S.add(extrude(archShape(0.62, 1.5, 0), 0.3), TRS([0, 8.2, 2.62]), '#5d5563', [0, 0.4, 0]); S.add(extrude(archShape(1.0, 2.6, 0), 0.3), TRS([0, 0.9, 2.62]), '#544d5c', [0, 0.4, 0]); S.xf.copy(base); }
    I.xf.copy(S.xf); I.add(new THREE.ConeGeometry(3.9, 5.6, 4), TRS([0, 22.2, 0], [0, Math.PI / 4, 0]), '#47798a', [0, 0.35, 0]); I.cyl(0.05, 0.09, 2.4, 6, [0, 26, 0], [0, 0, 0], '#8a6a3c', [0, 0, 0]); S.xf.identity(); I.xf.identity(); solids.push({ x: -2.6, z: -50, r: 4 }); }

  // ---- broken pergolas, both sides of the approach
  const T = ['#a8845f', '#8d7058', '#bb9a72'], tc = () => T[(r() * 3) | 0], a0 = [0, 0, 0];
  for (const [x, z, s] of [[-6.6, 12.5, 1], [6.3, 10.2, -1]]) {
    const post = []; for (let i = 0; i < 5; i++) for (const k of [0, 1]) { const px = x + k * s * -1.9, pz = z - i * 2.3, lean = (r() - 0.35) * 0.5 * s, H = i === 1 && k ? 1.3 : i === 3 && !k ? 1.7 : 2.7 + r() * 0.3, tz = (r() - 0.5) * 0.4; W.bar([px, -0.5, pz], [px + lean, H, pz + tz], 0.17, tc(), a0); post.push([px + lean, H, pz + tz]); solids.push({ x: px, z: pz, r: 0.25 }); P.tuft(px, -0.05, pz, 0.6 + r() * 0.5, '#7d9c48', 3); }
    for (let i = 0; i < 4; i++) for (const k of [0, 1]) { const A = post[i * 2 + k], B = post[i * 2 + 2 + k]; if (Math.min(A[1], B[1]) > 2) W.bar([A[0], A[1], A[2] + 0.3], [B[0], B[1], B[2] - 0.3], 0.14, tc(), a0); else { const u = A[1] > B[1] ? A : B, v = u === A ? B : A; W.bar(u, [v[0] + s * 0.6, 0.02, v[2]], 0.14, tc(), a0); } }
    for (let i = 0; i < 9; i++) { const f = i / 2.25, j = Math.min(3, f | 0), A = post[j * 2], B = post[j * 2 + 1]; const A2 = post[j * 2 + 2], B2 = post[j * 2 + 3]; if (Math.min(A[1], B[1], A2[1], B2[1]) < 2) continue; const zz = z - f * 2.3; W.bar([A[0] + s * 0.45, A[1] + 0.1, zz], [B[0] - s * (0.45 - r() * 0.8), B[1] + 0.1 - (r() < 0.3 ? 0.5 : 0), zz + (r() - 0.5) * 0.5], 0.09, tc(), a0); }
    for (let i = 0; i < 8; i++) W.box(0.12, 0.09, 1.2 + r() * 1.6, [x + (r() - 0.5) * 4.5, 0.03, z - r() * 10], [(r() - 0.5) * 0.12, r() * 6, 0], tc(), a0);
    const A = post[0], B = post[4] ; P.vine([[A[0], 0.3, A[2]], [A[0], 1.6, A[2]], [A[0], A[1] + 0.1, A[2]], [B[0], B[1] + 0.2, B[2]], [B[0], B[1] - 0.9, B[2] + 0.1]], { col: '#7da23f', size: 0.42, step: 0.09, spread: 0.25, yaw: 0 });
  }
  // ---- rubble islands, reeds, lily pads
  for (let i = 0; i < 150; i++) { const side = r() < 0.5 ? -1 : 1, x = side * (4.5 + r() * 9), z = 14 - r() * 48, s = 0.15 + r() ** 3 * 1.1; S.rock(s, [x, s * 0.12 - 0.06, z], r() < 0.6 ? '#c79d83' : '#d8caa9', [0, 0.8, 0.9]); if (s > 0.55) for (let k = 0; k < 3; k++) wallTuft(x + (r() - 0.5) * s, s * 0.25, z + (r() - 0.5) * s); }
  for (let i = 0; i < 90; i++) { const side = r() < 0.5 ? -1 : 1; P.tuft(side * (5.6 + r() * 7), -0.06, 13 - r() * 50, 0.6 + r() * 1.0, r() < 0.5 ? '#7c9a45' : '#a3ad55', 3); }
  const pads = new Batch(77); for (let i = 0; i < 130; i++) { const c = [[-4.6, 3], [5.2, -3], [-3.4, -8], [4, 13], [-5, 15]][i % 5], x = c[0] + (r() + r() - 1) * 2.2, z = c[1] + (r() + r() - 1) * 2.8; if (Math.abs(x) < 1.7) continue; const g = new THREE.CircleGeometry(0.1 + r() * 0.17, 18, 0.2, 5.9); g.rotateX(-Math.PI / 2); g.rotateY(r() * 6); pads.add(g, TRS([x, 0.012 + r() * 0.006, z]), r() < 0.7 ? '#6d9c4a' : '#a9b65a', [0, 0.2, 0]); if (r() < 0.12) for (let k = 0; k < 9; k++) pads.add(new THREE.ConeGeometry(0.03, 0.13, 4), TRS([x + Math.cos(k * 0.7) * 0.035, 0.08, z + Math.sin(k * 0.7) * 0.035], [Math.sin(k * 0.7) * 0.6, 0, -Math.cos(k * 0.7) * 0.6]), '#ffd9c9', [0, 0, 0]); }
  const pm = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }); pm.colorNode = attribute('color', 'vec3'); world.bind(pm); root.add(pads.mesh(pm, { cast: false }));

  // ---- far hills and half-sunk rooftops on the horizon
  const hill = (R, hgt, col, seed) => { const g = new THREE.CylinderGeometry(R, R, 1, 220, 1, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const h = (Math.sin(a * 3 + seed) + Math.sin(a * 7 + seed * 2.1) * 0.5 + Math.sin(a * 17 + seed * 3.7) * 0.18 + Math.sin(a * 41 + seed) * 0.07 + 1.1) * hgt; p.setY(i, p.getY(i) > 0 ? Math.max(0.5, h) : -2); } const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false }); m.colorNode = Fn(() => { const y = positionWorld.y.div(hgt * 2.2), n = n3(positionWorld.mul(0.004)).r; const c = C(col); return mix(mix(c, C('#cfe8ea'), smoothstep(0.35, 0, y).mul(0.75)), c.mul(0.86), patch(n, 0.52, 0.03).mul(0.5)); })(); world.bind(m); const o = new THREE.Mesh(g, m); root.add(o); };
  hill(520, 17, '#7fb2cd', 1.3); hill(400, 9, '#6a9fae', 4.2);

  const flags = [[S, stoneMaterial(world)], [I, ironMaterial(world)], [W, timberMaterial(world)]];
  for (const [b, m] of flags) root.add(b.mesh(m));
  const g = G.mesh(glassMaterial(world), { cast: false, receive: false }); g.renderOrder = 3; root.add(g);
  root.add(P.mesh(foliageMaterial(world)));

  // ---- painted light shafts leaning through the ribs
  const sh = new Batch(8); for (let i = 0; i < 7; i++) { const w = 0.7 + r() * 1.1, pg = new THREE.PlaneGeometry(w, 15, 1, 1); pg.translate(0, -7.5, 0); sh.add(pg, TRS([9 + r() * 3.5, 11.2, 4 - i * 4.6], [0, 0.5, 0.86]), '#fff'); const gg = sh.g[sh.g.length - 1]; gg.setAttribute('uv2x', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 0], 2)); }
  const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }); const u2 = attribute('uv2x', 'vec2');
  sm.colorNode = C('#ffe3b0'); sm.opacityNode = smoothstep(0, 0.5, u2.x).mul(smoothstep(1, 0.5, u2.x)).mul(smoothstep(0, 0.25, u2.y)).mul(smoothstep(1, 0.35, u2.y)).mul(n3(vec3(positionWorld.xz.mul(0.05), uTime.mul(0.012))).r.mul(0.24)); world.bind(sm); const shaft = sh.mesh(sm, { cast: false, receive: false }); shaft.renderOrder = 5; root.add(shaft);
  return { root, solids };
}
function n3hash(x) { const s = Math.sin(x * 127.1) * 43758.5; return s - Math.floor(s); }
