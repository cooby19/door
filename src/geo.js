import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './noise.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
export const TRS = (p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));

// collects primitives into one geometry carrying color / aux / grain
export class Batch {
  constructor(seed = 1) { this.g = []; this.r = rng(seed); this.xf = new THREE.Matrix4(); }
  add(geo, mat, col, aux = [0, 0.6, 0.3]) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    const n = g.attributes.position.count, c = new Float32Array(n * 3), a = new Float32Array(n * 3);
    g.setAttribute('grain', g.attributes.position.clone());
    const off = this.r() * 50, gr = g.attributes.grain;
    g.computeBoundingBox(); const s = g.boundingBox.getSize(new THREE.Vector3());
    for (let i = 0; i < n; i++) { // long axis -> y
      const v = [gr.getX(i), gr.getY(i), gr.getZ(i)];
      const L = s.x >= s.y && s.x >= s.z ? 0 : s.y >= s.z ? 1 : 2, o = [0, 1, 2].filter((k) => k !== L);
      gr.setXYZ(i, v[o[0]] + off, v[L] + off, v[o[1]]);
    }
    _c.set(col); const j = 0.93 + this.r() * 0.14;
    for (let i = 0; i < n; i++) { c.set([_c.r * j, _c.g * j, _c.b * j], i * 3); a.set(aux, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('aux', new THREE.BufferAttribute(a, 3));
    if (mat) g.applyMatrix4(mat);
    g.applyMatrix4(this.xf);
    this.g.push(g); return this;
  }
  box(w, h, d, p, r, col, aux) { return this.add(new THREE.BoxGeometry(w, h, d), TRS(p, r), col, aux); }
  cyl(r0, r1, h, seg, p, r, col, aux) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), TRS(p, r), col, aux); }
  // square/round bar between two points
  bar(a, b, w, col, aux, round = 0) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const g = round ? new THREE.CylinderGeometry(w / 2, w / 2, L, round) : new THREE.BoxGeometry(w, L, w);
    _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return this.add(g, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), _q.clone(), new THREE.Vector3(1, 1, 1)), col, aux);
  }
  // slightly irregular rock / rubble
  rock(size, p, col, aux) {
    const g = new THREE.BoxGeometry(1, 0.7, 0.8, 2, 2, 2), a = g.attributes.position, H = {};
    for (let i = 0; i < a.count; i++) {
      const k = [a.getX(i), a.getY(i), a.getZ(i)].map((v) => v.toFixed(2)).join();
      H[k] ??= [this.r(), this.r(), this.r()].map((v) => (v - 0.5) * 0.24);
      a.setXYZ(i, a.getX(i) + H[k][0], a.getY(i) + H[k][1], a.getZ(i) + H[k][2]);
    }
    const f = g.toNonIndexed(); f.computeVertexNormals();
    return this.add(f, TRS(p, [this.r() * 6, this.r() * 6, this.r() * 6], [size, size, size]), col, aux);
  }
  mesh(mat, { cast = true, receive = true } = {}) {
    const g = mergeGeometries(this.g, false); this.g.length = 0;
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = receive; return m;
  }
}

export function archShape(hw, spring, y0 = 0, seg = 20, pointed = 0) {
  const s = new THREE.Shape(); s.moveTo(-hw, y0); s.lineTo(hw, y0); s.lineTo(hw, spring);
  for (let i = 1; i <= seg; i++) { const a = (i / seg) * Math.PI; s.lineTo(Math.cos(a) * hw, spring + Math.sin(a) * hw * (1 + pointed * Math.sin(a))); }
  return s;
}
export function archHole(cx, hw, y0, spring, seg = 14) {
  const p = new THREE.Path(); p.moveTo(cx - hw, y0); p.lineTo(cx + hw, y0); p.lineTo(cx + hw, spring);
  for (let i = 1; i <= seg; i++) { const a = (i / seg) * Math.PI; p.lineTo(cx + Math.cos(a) * hw, spring + Math.sin(a) * hw); }
  return p;
}
// arch-shaped band with an open foot (a hole touching the outline would not triangulate)
export function archBand(out, inn, spring, y0, seg = 26) {
  const s = new THREE.Shape(); s.moveTo(-inn, y0); s.lineTo(-out, y0); s.lineTo(-out, spring);
  for (let i = seg - 1; i >= 0; i--) { const a = (i / seg) * Math.PI; s.lineTo(Math.cos(a) * out, spring + Math.sin(a) * out); }
  s.lineTo(out, y0); s.lineTo(inn, y0); s.lineTo(inn, spring);
  for (let i = 1; i <= seg; i++) { const a = (i / seg) * Math.PI; s.lineTo(Math.cos(a) * inn, spring + Math.sin(a) * inn); }
  s.closePath(); return s;
}
export const extrude = (shape, depth, bevel = 0) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 24 });
  g.translate(0, 0, -depth / 2); return g;
};

// alpha-cut plant cards, all in one buffer
const UVC = [[0, 0.5], [0.5, 0.5], [0, 0], [0.5, 0]]; // spray, ivy, tuft, fern (flipY)
export class Plants {
  constructor(seed = 5) { this.r = rng(seed); this.p = []; this.n = []; this.u = []; this.c = []; this.s = []; }
  card(pos, size, kind, col, { yaw = this.r() * 6.28, pitch = 0, roll = 0, sway = 0.3, base = false, aspect = 1 } = {}) {
    const [u0, v0] = UVC[kind]; _e.set(pitch, yaw, roll, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(new THREE.Vector3(...pos), _q, new THREE.Vector3(size * aspect, size, size));
    const q = base ? [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]] : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const uvs = [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]], v = new THREE.Vector3(), nn = new THREE.Vector3(0, 0.45, 1).applyQuaternion(_q); nn.y = Math.abs(nn.y) + 0.35; nn.normalize();
    _c.set(col); const j = 0.8 + this.r() * 0.4;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      v.set(q[i][0], q[i][1], 0).applyMatrix4(_m); this.p.push(v.x, v.y, v.z); this.n.push(nn.x, nn.y, nn.z);
      this.u.push(u0 + uvs[i][0], v0 + uvs[i][1]); this.c.push(_c.r * j, _c.g * j, _c.b * j); this.s.push(base ? sway * q[i][1] * size : sway);
    }
  }
  tuft(x, y, z, size, col, n = 3, kind = 2) { const a = this.r() * 3; for (let i = 0; i < n; i++) this.card([x, y, z], size * (0.8 + this.r() * 0.4), kind, col, { yaw: a + (i * Math.PI) / n, base: true, sway: 0.9 }); }
  vine(pts, { col = '#4f7a35', size = 0.3, step = 0.12, spread = 0.12, yaw = 0 } = {}) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), L = c.getLength(), n = Math.ceil(L / step);
    for (let i = 0; i <= n; i++) {
      const p = c.getPointAt(i / n), r = this.r;
      this.card([p.x + (r() - 0.5) * spread, p.y + (r() - 0.5) * spread, p.z + (r() - 0.5) * spread * 0.6], size * (0.6 + r() * 0.7), r() < 0.7 ? 1 : 0, col, { yaw: yaw + (r() - 0.5) * 1.3, pitch: (r() - 0.5) * 0.7, roll: r() * 6.28, sway: 0.15 });
    }
    return c;
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry(), A = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    A('position', this.p, 3); A('normal', this.n, 3); A('uv', this.u, 2); A('uv2x', this.u, 2); A('color', this.c, 3); A('sway', this.s, 1);
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
  }
}
