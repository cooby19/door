// The indigo door: round-arched leaf, sunburst relief around an amber porthole, limestone jamb on an octagonal plinth.
import * as THREE from 'three/webgpu';
import { Fn, attribute, positionLocal, positionWorld, float, vec3, vec2, mix, smoothstep, floor, fract, abs, min, max, hash, uniform, sin, atan, length, screenUV, texture, cameraPosition, select, normalWorld } from 'three/tsl';
import { Batch, Plants, archShape, archHole, archBand, extrude, TRS } from './geo.js';
import { C, n3, patch, bump, stoneMaterial, foliageMaterial, uTime } from './style.js';

export const HW = 0.72, SPRING = 1.98, SILL = 0.14, PORT_Y = 1.86;

// Layered paint: indigo over ochre over chalk primer over bare grain, with lifted flake edges.
function paintMaterial(world, night) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.72 });
  const L = attribute('grain0', 'vec3'); // leaf-local position, survives rotation
  const field = Fn(() => {
    const low = smoothstep(1.0, 0.0, L.y).mul(0.13), a = n3(vec3(L.x.mul(1.25), L.y.mul(0.5), L.z.mul(0.8).add(0.2))).r, b = n3(vec3(L.x.mul(3.1), L.y.mul(1.7), 0.5)).b, c = n3(vec3(L.x.mul(9), L.y.mul(5), 0.9)).b;
    const board = abs(fract(L.x.div(0.206).add(0.5)).sub(0.5)).mul(2), rim = smoothstep(0.86, 1.0, board).mul(0.07);
    return a.add(b.sub(0.5).mul(0.34)).add(c.sub(0.5).mul(0.14)).add(low).add(rim);
  })().toVar();
  const t1 = float(0.635), t2 = float(0.655), t3 = float(0.69);
  const m1 = smoothstep(t1.sub(0.006), t1.add(0.006), field), m2 = smoothstep(t2.sub(0.006), t2.add(0.006), field), m3 = smoothstep(t3.sub(0.007), t3.add(0.007), field);
  const grain = n3(vec3(L.x.mul(4.6), L.y.mul(0.24), L.z.mul(2))).b, crack = smoothstep(0.93, 0.97, n3(vec3(L.x.mul(3.4), L.y.mul(0.3), 0.15)).a);
  const groove = smoothstep(0.035, 0.012, min(fract(L.x.div(0.206).add(0.5)), fract(L.x.div(0.206).add(0.5)).oneMinus())).mul(attribute('aux', 'vec3').x);
  m.colorNode = Fn(() => {
    const top = mix(C('#3a55ad'), C('#5a7cd0'), patch(n3(L.mul(0.7).add(0.3)).r, 0.52, 0.05)).toVar();
    top.assign(mix(top, C('#8fa6de'), patch(n3(vec3(L.x.mul(1.3), L.y.mul(0.5), 0.8)).r, 0.63, 0.04).mul(0.6)));
    top.assign(mix(top, C('#2b4194'), patch(n3(vec3(L.x.mul(2.2), L.y.mul(0.13), 0.1)).b, 0.58, 0.04).mul(0.5)));
    const wood = mix(C('#6d4a35'), C('#b08763'), smoothstep(0.38, 0.6, grain));
    let c = mix(top, C('#d9a04e'), m1); c = mix(c, C('#e8dfc8'), m2); c = mix(c, wood, m3);
    // shadow under, and light on, each lifted edge
    c = mix(c, c.mul(0.45), smoothstep(0.0, 0.014, field.sub(t1)).mul(smoothstep(0.03, 0.012, field.sub(t1))).mul(0.55));
    c = mix(c, C('#93a5dc'), smoothstep(-0.016, -0.005, field.sub(t1)).mul(m1.oneMinus()).mul(0.55));
    c = mix(c, c.mul(0.35), crack.mul(m1).mul(0.6)); c = mix(c, c.mul(0.25), groove.mul(0.9));
    c = mix(c, C('#55704a').mul(0.8), smoothstep(0.5, 0.05, L.y.add(n3(L.mul(0.6)).r.sub(0.5))).mul(0.5));
    const flat = attribute('aux', 'vec3').x; // boards sit back, carved pieces catch the light
    return c.mul(mix(vec3(1.22, 1.18, 1.1), vec3(0.74, 0.77, 0.86), flat));
  })();
  const height = m1.negate().sub(m2.mul(0.5)).sub(m3.mul(0.6)).sub(groove.mul(3)).add(grain.mul(m3).mul(0.8)).sub(crack.mul(m1));
  m.normalNode = bump(height, 0.0022);
  return world.bind(m);
}

function brassMaterial(world) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.38, metalness: 0.45 });
  m.colorNode = Fn(() => { const n = n3(positionLocal.mul(2.3)).r, f = n3(positionLocal.mul(6)).b; return mix(mix(C('#c08a35'), C('#f2cc77'), patch(f, 0.55, 0.06)), C('#3f8d7c'), patch(n.add(f.mul(0.2)), 0.7, 0.03).mul(0.85)); })();
  m.emissiveNode = C('#4a2f10').mul(0.25);
  return world.bind(m);
}

export class Door {
  constructor(world, { night = false, uOpen, portalTex }) {
    this.root = new THREE.Group(); world.scene.add(this.root); this.world = world;
    const stone = stoneMaterial(world), paint = paintMaterial(world, night), brass = brassMaterial(world);
    // --- plinth and jamb
    const b = new Batch(21), S = '#cdc3ae', aux = [0, 0.8, 0.55];
    b.cyl(1.75, 1.95, 0.42, 8, [0, SILL - 0.35, 0], [0, Math.PI / 8, 0], '#bdb39d', aux);
    b.cyl(1.36, 1.42, 0.14, 8, [0, SILL - 0.07, 0], [0, Math.PI / 8, 0], S, aux);
    const outer = archBand(HW + 0.2, HW, SPRING, SILL);
    b.add(extrude(outer, 0.3, 0.012), null, S, aux);
    const lip = archBand(HW + 0.29, HW + 0.17, SPRING, SILL);
    b.add(extrude(lip, 0.38, 0.015), null, '#b7ab93', aux);
    for (const s of [-1, 1]) {
      b.box(0.36, 0.26, 0.48, [s * (HW + 0.19), SILL + 0.13, 0], [0, 0, 0], S, aux);
      b.box(0.36, 0.1, 0.46, [s * (HW + 0.19), SPRING + 0.0, 0], [0, 0, 0], S, aux);
    }
    b.box(0.25, 0.42, 0.46, [0, SPRING + HW + 0.18, 0], [0, 0, 0.03], '#d8cfba', aux);
    // torn-off wall stubs still clinging to the jamb
    const R = b.r;
    for (const s of [-1, 1]) for (let k = 0; k < 9; k++) { const n = s > 0 ? 3.4 - k * 0.42 : 1.8 - k * 0.36; for (let i = 0; i < n; i++) b.box(0.3, 0.135, 0.24, [s * (HW + 0.42 + i * 0.29 + (k % 2) * 0.08), SILL + 0.08 + k * 0.142, (R() - 0.5) * 0.03], [0, (R() - 0.5) * 0.09, (R() - 0.5) * 0.04], R() < 0.3 ? '#a8705a' : '#b98a70', [0, 0.8, 0.5]); }
    for (let i = 0; i < 34; i++) { const a = R() * 6.28, d = 1.15 + R() * 1.5; if (Math.abs(Math.cos(a) * d) < 0.85) continue; b.box(0.27, 0.12, 0.15, [Math.cos(a) * d, d > 1.75 ? 0.0 : d > 1.36 ? 0.06 : SILL + 0.06, Math.sin(a) * d * 0.8], [(R() - 0.5) * 0.5, R() * 6, (R() - 0.5) * 0.5], R() < 0.5 ? '#a8705a' : '#c0957a', [0, 0.7, 0.4]); }
    this.root.add(b.mesh(stone));
    // --- leaf, pivot on the left jamb, swings toward +z
    const W = HW - 0.012, T = 0.07, leaf = this.leaf = new THREE.Group(); leaf.position.set(-W, 0, 0.03); this.root.add(leaf);
    const p = new Batch(4), ls = archShape(W, SPRING, SILL + 0.012, 26); const port = new THREE.Path(); port.absarc(0, PORT_Y, 0.2, 0, Math.PI * 2, true); ls.holes.push(port);
    p.add(extrude(ls, T, 0.006), null, '#fff', [1, 0, 0]);
    for (const f of [1, -1]) {
      const z = f * (T / 2 + 0.014);
      const rim = archShape(W - 0.004, SPRING, SILL + 0.02, 26); rim.holes.push(archHole(0, W - 0.12, SILL + 0.17, SPRING, 26)); p.add(extrude(rim, 0.03, 0.005), TRS([0, 0, z]), '#fff', [0, 0, 0]);
      for (let i = 0; i < 16; i++) { // sunburst
        const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); let L = 0.27; while (L < 0.8) { const x = c * L, y = PORT_Y + s * L, r = W - 0.12; if (Math.abs(x) > r || y < 1.24 || (y > SPRING && Math.hypot(x, y - SPRING) > r)) break; L += 0.01; }
        const mid = (0.26 + L) / 2; p.box(L - 0.26, i % 2 ? 0.034 : 0.056, 0.05, [c * mid, PORT_Y + s * mid, z], [0, 0, a], '#fff', [0, 0, 0]);
      }
      p.box(W * 2 - 0.1, 0.1, 0.034, [0, 1.19, z], [0, 0, 0], '#fff', [0, 0, 0]);
      for (const s of [-1, 1]) { const x = s * 0.295; for (const [w, h, d] of [[0.5, 0.78, 0.02], [0.4, 0.68, 0.036]]) p.box(w, h, d, [x, 0.73, f * (T / 2 + d / 2)], [0, 0, 0], '#fff', [0, 0, 0]); p.box(0.2, 0.2, 0.05, [x, 0.73, f * (T / 2 + 0.03)], [0, 0, Math.PI / 4], '#fff', [0, 0, 0]); }
      p.box(0.05, 0.95, 0.03, [0, 0.66, z], [0, 0, 0], '#fff', [0, 0, 0]);
    }
    const lm = p.mesh(paint); lm.geometry.setAttribute('grain0', lm.geometry.attributes.position.clone()); lm.position.x = W; leaf.add(lm);
    const h = new Batch(9), bc = '#fff', ba = [0, 0, 0];
    for (const f of [1, -1]) {
      h.add(new THREE.TorusGeometry(0.215, 0.03, 10, 40), TRS([W, PORT_Y, f * (T / 2 + 0.012)]), bc, ba);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.39; h.add(new THREE.SphereGeometry(0.013, 8, 6), TRS([W + Math.cos(a) * 0.215, PORT_Y + Math.sin(a) * 0.215, f * (T / 2 + 0.042)]), bc, ba); }
      h.cyl(0.05, 0.055, 0.02, 20, [2 * W - 0.09, 1.19, f * (T / 2 + 0.036)], [Math.PI / 2, 0, 0], bc, ba);
      h.add(new THREE.TorusGeometry(0.062, 0.011, 8, 28), TRS([2 * W - 0.09, 1.13, f * (T / 2 + 0.058)], [0.12 * f, 0, 0]), bc, ba);
      for (const y of [0.42, 1.35]) { h.box(0.62, 0.05, 0.012, [0.33, y, f * (T / 2 + 0.05)], [0, 0, 0], bc, ba); h.add(new THREE.CylinderGeometry(0.045, 0.045, 0.014, 3), TRS([0.66, y, f * (T / 2 + 0.05)], [Math.PI / 2, Math.PI / 2, 0]), bc, ba); }
    }
    for (const y of [0.42, 1.35]) h.cyl(0.024, 0.024, 0.16, 12, [-0.004, y, 0.02], [0, 0, 0], bc, ba);
    leaf.add(h.mesh(brass));
    const gm = new THREE.MeshBasicNodeMaterial(); // amber glass with a star-shaped came
    gm.colorNode = Fn(() => { const q = positionLocal.xy, a = atan(q.y, q.x), r = length(q), came = smoothstep(0.012, 0.006, abs(sin(a.mul(4))).mul(r)); const c = mix(C('#f0a13c'), C('#ffe4a0'), smoothstep(0.2, 0.0, r)); return mix(c, C('#3a2a18'), came).mul(float(0.85).add(sin(uTime.mul(1.4)).mul(0.12)).add(uOpen.mul(0.5))); })();
    world.bind(gm); const gl = new THREE.Mesh(new THREE.CircleGeometry(0.205, 32), gm); gm.side = THREE.DoubleSide; gl.position.set(W, PORT_Y, 0); leaf.add(gl);
    // --- light leaking round the closed leaf, and the portal itself
    const pm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    this.away = uniform(0);
    pm.colorNode = Fn(() => {
      const p = positionWorld, mirror = cameraPosition.y.lessThan(-0.02);
      const raw = texture(portalTex, screenUV).rgb, seen = night ? raw.div(raw.mul(0.38).add(1)).mul(1.08) : raw;
      const y = p.y.div(2.7), stars = smoothstep(0.985, 1, hash(floor(p.x.mul(55)).add(floor(p.y.mul(55)).mul(311)).add(20000)));
      const fakeN = mix(C('#ffdca8').mul(1.3), mix(C('#6a6fd8'), C('#1b2566'), y), smoothstep(0.1, 0.55, y)).add(stars.mul(1.5));
      const fakeD = mix(C('#9fd0dc'), C('#3b8bd6'), y), fake = night ? fakeD : fakeN;
      const edge = min(float(HW).sub(p.x.abs()), 0.3), rim = smoothstep(0.12, 0.0, edge).mul(0.55);
      const base = select(mirror, fake, seen);
      return base.add(night ? C('#fff0cc').mul(rim).mul(0.35) : C('#ffd08a').mul(rim)).mul(uOpen.mul(6).clamp(0.25, 1));
    })();
    world.bind(pm);
    this.portal = new THREE.Mesh(new THREE.ShapeGeometry(archShape(HW, SPRING, SILL, 26), 24), pm); this.root.add(this.portal);
    // --- ivy climbing the right jamb
    const v = new Plants(33), y0 = SILL;
    for (const f of [1, -1]) {
      v.vine([[1.75, 0.2, 0.2 * f], [1.3, 0.75, 0.2 * f], [0.98, 1.5, 0.22 * f], [0.92, 2.2, 0.22 * f], [0.62, 2.68, 0.23 * f], [0.05, 2.92, 0.22 * f], [-0.42, 2.8, 0.22 * f]], { col: '#5d8f3a', size: 0.27, step: 0.055, spread: 0.17, yaw: f > 0 ? 0 : Math.PI });
      v.vine([[0.88, 2.35, 0.22 * f], [0.8, 2.0, 0.26 * f], [0.84, 1.7, 0.25 * f]], { col: '#7aa843', size: 0.17, step: 0.06, spread: 0.07, yaw: f > 0 ? 0 : Math.PI });
      v.vine([[-1.5, 0.15, 0.25 * f], [-1.12, 0.5, 0.24 * f], [-0.98, 1.0, 0.23 * f]], { col: '#6b9640', size: 0.2, step: 0.06, spread: 0.12, yaw: f > 0 ? 0 : Math.PI });
    }
    for (let i = 0; i < 26; i++) { const a = v.r() * 6.28; if (Math.abs(Math.cos(a)) < 0.55) continue; v.tuft(Math.cos(a) * 1.65, 0.02, Math.sin(a) * 1.55, 0.3 + v.r() * 0.35, '#8aa84a', 2); }
    this.root.add(v.mesh(foliageMaterial(world, { night })));
  }
  setOpen(k) { this.leaf.rotation.y = -k * 1.92; this.portal.visible = k > 0.002; }
  setSide(z) { this.portal.position.z = z >= 0 ? -0.1 : 0.1; }
}
