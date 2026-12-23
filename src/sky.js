// Day sky: volumetric cumulus ray-marched into panoramas that drift with the wind.
// Two snapshots (cloud time S and S + period) cross-fade during the middle of each period. Outside that window only one
// of them is visible, and the hidden one is re-baked, a thin strip per frame, into the snapshot that is needed next.
// The dome moves each snapshot's clouds along the wind to the current moment before blending, so the pair lines up.
import * as THREE from 'three/webgpu';
import { Fn, Loop, Break, If, float, int, vec2, vec3, vec4, uniform, uv, texture, mix, smoothstep, exp, max, min, sin, cos, dot, normalize, length, positionWorld, cameraPosition, atan, clamp, sqrt, pow, hash, log2, exp2, screenCoordinate, struct, outputStruct } from 'three/tsl';
import { n3, C } from './style.js';

export const SUN = new THREE.Vector3(-0.62, 0.72, 0.5).normalize();
const R = 60000, H0 = 1000, H1 = 3500, MID = 1800, PI2 = Math.PI * 2; // metres: planet radius, cloud base, cloud top, typical height
const WIND = new THREE.Vector2(26, 9).setLength(45); // m/s added to the noise lookup, so clouds travel the opposite way
const LEAN = WIND.clone().setLength(-420); // tops lean downwind by a fixed amount (a height-dependent speed would tear towers apart)

const FADE = [0.3, 0.7], LUM = 3; // part of the period spent cross-fading; brightest storable cloud
// cloud distance (900 m to 33 km) in 8 bits, logarithmic
const packDist = (r) => log2(r.div(900)).div(5.2), unpackDist = (v) => exp2(v.mul(5.2)).mul(900);

const pit = (g) => g.oneMinus().mul(g.oneMinus()).mul(1.75); // squared cell distance: round billows, sharp creases
const shell = (y, h) => { const b = y.mul(R); return sqrt(b.mul(b).add(2 * R * h + h * h)).sub(b); }; // distance along a ray to height h

export class DaySky {
  constructor(renderer, world, q) {
    this.r = renderer; this.w = q.cloudW; this.h = (q.cloudW * 3) / 16; this.tiles = q.cloudTiles; this.period = q.cloudPeriod;
    this.t = uniform(0); this.blend = uniform(0); this.drift = uniform(0);
    this.offA = uniform(new THREE.Vector2()); this.offB = uniform(new THREE.Vector2());
    const mk = () => {
      const t = new THREE.RenderTarget(this.w, this.h, { count: 2, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      t.textures[0].colorSpace = THREE.SRGBColorSpace; t.textures[1].format = THREE.RedFormat; t.textures[0].name = 'Clouds / Color'; t.textures[1].name = 'Clouds / Distance'; return t;
    };
    this.rt = [mk(), mk()]; // [older, newer]
    this.quad = new THREE.QuadMesh(this.bakeMaterial(q.cloudSteps));
    const tex = (t) => { const n = texture(t); n.mergeable = false; return n; }; // otherwise nodes that share a texture at build time stay fused
    this.view = [0, 1].map((i) => ({ color: tex(this.rt[i].textures[0]), dist: tex(this.rt[i].textures[1]) }));
    this.time = 0; this.phase = 0; this.col = this.w; // col: columns of the next snapshot already baked

    const geo = new THREE.SphereGeometry(900, 48, 32), m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const dir = normalize(positionWorld.sub(cameraPosition));
    const toUV = (s) => vec2(atan(s.z, s.x).div(PI2).add(0.5), sqrt(atan(s.y, length(s.xz).add(1e-5)).div(Math.PI / 2).clamp(0, 1)));
    // where did the cloud now seen along d sit when the snapshot was baked? (follows the curved layer, refined once by the stored distance)
    const warp = (d, off, v) => {
      const seek = (r) => { const P = d.mul(r), x = P.x.add(off.x), z = P.z.add(off.y); return vec3(x, P.y.add(P.x.mul(P.x).add(P.z.mul(P.z)).sub(x.mul(x)).sub(z.mul(z)).div(2 * R)), z); };
      const r0 = shell(d.y, MID).toVar(), q0 = seek(r0).toVar();
      const r1 = max(r0.add(unpackDist(v.dist.sample(toUV(q0)).level(0).r).sub(length(q0))), 500).toVar();
      return v.color.sample(toUV(seek(r1))).level(0).mul(vec4(LUM, LUM, LUM, 1));
    };
    m.colorNode = Fn(() => {
      const y = max(dir.y, 0.0), sun = vec3(SUN.x, SUN.y, SUN.z);
      let c = mix(C('#bfe3ea'), C('#58b2e6'), smoothstep(0.0, 0.2, y));
      c = mix(c, C('#1c6fd0'), smoothstep(0.12, 0.55, y)); c = mix(c, C('#0b479f'), smoothstep(0.5, 1.0, y));
      c = c.add(C('#ffc98a').mul(exp(y.mul(-14)).mul(0.32)));
      c = c.add(C('#ffe2b0').mul(pow(max(dot(dir, sun), 0), 10).mul(0.35)));
      // high cirrus, on its own slower layer
      const cp = dir.xz.div(y.add(0.25)).add(vec2(WIND.x, WIND.y).mul(this.drift.div(7000)));
      const cir = n3(vec3(cp.x.mul(0.22), 0.4, cp.y.mul(0.7))).r, fib = n3(vec3(cp.x.mul(0.5), 0.8, cp.y.mul(2.6))).r;
      c = mix(c, vec3(1.0, 0.98, 0.95), smoothstep(0.54, 0.8, cir.add(fib.sub(0.5).mul(0.35))).mul(smoothstep(0.15, 0.5, y)).mul(0.32));
      const out = vec3(c).toVar();
      If(dir.y.greaterThan(0), () => {
        const d = normalize(vec3(dir.x, max(dir.y, 0.004), dir.z)).toVar();
        const k = mix(warp(d, this.offA, this.view[0]), warp(d, this.offB, this.view[1]), this.blend).mul(smoothstep(0.0, 0.035, dir.y)).toVar();
        out.assign(out.mul(k.a.oneMinus()).add(k.rgb));
      });
      return out;
    })();
    this.mesh = new THREE.Mesh(geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; world.scene.add(this.mesh); // after the ruins: only visible sky is shaded
  }
  bakeMaterial(STEPS) {
    const m = new THREE.NodeMaterial(); m.depthTest = false; m.depthWrite = false; m.fog = false;
    const sun = vec3(SUN.x, SUN.y, SUN.z), T = this.t;
    const inputs = [{ name: 'p', type: 'vec3' }, { name: 'h', type: 'float' }];
    // p.y is the height above ground, so the whole field slides rigidly with the wind
    const field = (p, h) => p.add(vec3(T.mul(WIND.x).sub(h.mul(LEAN.x)), 0, T.mul(WIND.y).sub(h.mul(LEAN.y))));
    // big shapes: an upper bound of the final density, below zero in open sky
    const coarse = Fn(([p, h]) => {
      const q = field(p, h).toVar(), d = float(-1).toVar();
      const cov = n3(vec3(q.x, 0, q.z).div(17000).add(vec3(0.16, 0.37, 0.66))).r, tow = n3(vec3(q.x, 900, q.z).div(10500)).r;
      const far = smoothstep(2500, 13000, length(p.xz));
      const heap = n3(q.div(vec3(6400, 5200, 6400))).g; // splits wide banks into separate heaps
      const c = smoothstep(0.45, 0.68, cov.mul(0.6).add(tow.mul(0.42)).add(heap.sub(0.5).mul(0.3)).add(far.sub(1).mul(0.16))).toVar();
      If(c.greaterThan(0.001).and(h.greaterThan(0)).and(h.lessThan(1)), () => {
        const lump = n3(q.div(2600)).g.toVar(), w = n3(q.div(5200)).g, top = pow(c, 0.8).mul(0.74).add(pit(lump).oneMinus().mul(0.24)).add(0.02);
        const prof = smoothstep(0.0, 0.05, h).mul(smoothstep(top.mul(1.1), top.mul(0.55), h));
        d.assign(prof.mul(smoothstep(0.02, 0.6, c)).mul(1.25).sub(w.oneMinus().mul(0.55)).sub(pit(lump).mul(0.68)));
      });
      return d;
    }).setLayout({ name: 'cloudCoarse', type: 'float', inputs });
    // cauliflower: two billow sizes eat into the big shape; x = density, y = how far out on a billow we are
    const carve = Fn(([p, h, d]) => {
      const q = field(p, h).sub(vec3(0, T.mul(3), 0)).toVar();
      const a = n3(q.div(1500)).g.toVar(), b = n3(q.div(560).add(0.37)).g.toVar();
      return vec2(max(d.sub(pit(a).mul(0.5)).sub(pit(b).mul(0.2)).add(0.05), 0).mul(1.5), a.mul(0.8).add(b.mul(0.2)));
    }).setLayout({ name: 'cloudCarve', type: 'vec2', inputs: [...inputs, { name: 'd', type: 'float' }] });
    const S = struct({ color: 'vec4', dist: 'float' });
    const res = Fn(() => {
      const u = uv(), phi = u.x.sub(0.5).mul(PI2), el = u.y.mul(u.y).mul(Math.PI / 2).max(0.002), y = sin(el), cr = cos(el);
      const d = vec3(cos(phi).mul(cr), y, sin(phi).mul(cr)).toVar();
      const t0 = shell(y, H0).toVar(), t1 = shell(y, H1).toVar(), tMid = shell(y, MID).toVar();
      const fineStep = (t) => clamp(t.mul(0.011), 40, 130);
      const at = (t) => { const q = d.mul(t); return vec3(q.x, q.y.add(q.x.mul(q.x).add(q.z.mul(q.z)).div(2 * R)), q.z); };
      const hOf = (p) => p.y.sub(H0).div(H1 - H0);
      const t = t0.add(fineStep(t0).mul(hash(screenCoordinate.x.add(screenCoordinate.y.mul(4096))).mul(2))).toVar();
      const col = vec3(0).toVar(), tr = float(1).toVar(), sumT = float(0).toVar(), sumW = float(0).toVar(), best = float(-0.9).toVar(), tBest = tMid.toVar();
      const search = int(1).toVar(), empty = int(0).toVar(), inside = int(0).toVar(), last = t.sub(t0).toVar();
      const mu = dot(d, sun).toVar(), ph = float(0.75).add(pow(max(mu, 0), 6).mul(1.3)).add(pow(max(mu.negate(), 0), 3).mul(0.25)).toVar();
      Loop({ start: 0, end: STEPS }, () => {
        If(t.greaterThan(t1).or(tr.lessThan(0.01)), () => { Break(); });
        const p = at(t).toVar(), h = hOf(p).toVar(), big = coarse(p, h).toVar(), dt = fineStep(t).toVar();
        If(big.greaterThan(best).and(sumW.lessThan(0.001)), () => { best.assign(big); tBest.assign(t); }); // rays that just miss a cloud remember where, so its outline moves as one piece
        If(search.equal(1), () => { // open sky: long strides on the cheap shape, one stride back at the first hit
          If(big.greaterThan(0), () => { t.assign(max(t.sub(last), t0)); search.assign(0); empty.assign(0); inside.assign(0); last.assign(0); })
            .Else(() => { last.assign(dt.mul(2.5)); t.addAssign(last); });
        }).Else(() => {
          const k = vec2(0).toVar();
          If(big.greaterThan(0), () => { empty.assign(0); k.assign(carve(p, h, big)); }).Else(() => { empty.addAssign(1); });
          If(k.x.greaterThan(0.004), () => {
            If(inside.equal(0).and(last.greaterThan(0)), () => { // land exactly on the surface: crisp edges without step noise
              const lo = t.sub(last).toVar(), hi = t.toVar();
              Loop({ start: 0, end: 4, name: 'b' }, () => {
                const mid = lo.add(hi).mul(0.5).toVar(), pm = at(mid).toVar(), hm = hOf(pm).toVar(), dm = coarse(pm, hm).toVar();
                If(dm.greaterThan(0).and(carve(pm, hm, dm).x.greaterThan(0.004)), () => { hi.assign(mid); }).Else(() => { lo.assign(mid); });
              });
              t.assign(hi.add(8)); p.assign(at(t)); h.assign(hOf(p)); k.assign(carve(p, h, coarse(p, h)));
            });
            inside.assign(1);
            const ds = k.x, seg = dt.mul(0.4).toVar(), od = float(0).toVar(), L = float(0).toVar(), len = float(45).toVar();
            Loop({ start: 0, end: 5, name: 'j' }, ({ j }) => { // towards the sun: carved shape nearby, big shape further out
              L.addAssign(len); const pl = p.add(sun.mul(L)).toVar(), hl = hOf(pl).toVar(), dl = coarse(pl, hl).toVar();
              If(dl.greaterThan(0), () => { If(j.lessThan(3), () => { dl.assign(carve(pl, hl, dl).x); }).Else(() => { dl.assign(max(dl.sub(0.24), 0).mul(1.5)); }); });
              od.addAssign(max(dl, 0).mul(len)); len.mulAssign(2);
            });
            od.mulAssign(0.02);
            const pu = p.add(vec3(0, 150, 0)).toVar(), hu = hOf(pu).toVar(), up = coarse(pu, hu).toVar(); // is there cloud right above? undersides and creases get less sky
            If(up.greaterThan(0), () => { up.assign(carve(pu, hu, up).x); }); const open = exp(max(up, 0).mul(-3.2)).toVar();
            const foot = smoothstep(-0.02, 0.16, h).mul(0.6).add(0.4).toVar(), e = max(exp(od.negate()), exp(od.mul(-0.25)).mul(0.5)).mul(foot).toVar(), lit = smoothstep(0.3, 0.62, e).mul(0.65).add(smoothstep(0.1, 0.9, e).mul(0.35)).toVar();
            const bump = smoothstep(0.4, 0.72, k.y); // creases between billows sit in shade
            lit.mulAssign(mix(0.42, 1, smoothstep(0.05, 0.75, open.mul(0.6).add(bump.mul(0.45)))));
            const shade = mix(C('#7f9fd2'), C('#c6def5'), h.mul(0.8).add(open.mul(0.6)).add(bump.mul(0.2)).sub(0.12).clamp(0, 1)), warm = mix(C('#ffe6c8'), C('#fffcf5'), smoothstep(0.35, 0.95, e));
            const s = mix(shade.mul(0.92), warm.mul(ph).mul(1.22), lit).toVar();
            s.addAssign(C('#fff0d0').mul(exp(ds.mul(-16)).mul(0.28)).mul(exp(od.negate())).mul(foot)); // translucent rims on the sun side
            s.assign(mix(s, C('#cfe6ee'), smoothstep(9000, 26000, t).mul(0.55)));
            const a = float(1).sub(exp(ds.mul(seg).mul(-0.06))), wgt = a.mul(tr).toVar();
            col.addAssign(s.mul(wgt)); sumT.addAssign(t.mul(wgt)); sumW.addAssign(wgt); tr.mulAssign(a.oneMinus());
            last.assign(seg); t.addAssign(seg);
          }).Else(() => { inside.assign(0); last.assign(dt); t.addAssign(dt); If(empty.greaterThan(3), () => { search.assign(1); }); });
        });
      });
      // half a step of noise hides the 8-bit steps; the target encodes to sRGB, so scale it by that curve's slope
      const c = col.div(LUM).clamp(0, 1).toVar(), n = hash(screenCoordinate.x.add(screenCoordinate.y.mul(4096)).add(77)).sub(0.5).div(255);
      return S(vec4(c.add(pow(max(c, 0.003), vec3(0.55)).mul(2.2).mul(n)).max(0), tr.oneMinus()), packDist(sumT.add(tBest.mul(0.02)).div(sumW.add(0.02))));
    })();
    m.fragmentNode = outputStruct(res.get('color'), res.get('dist'));
    return m;
  }
  bakeStrip(rt, x0, x1, time) {
    if (x1 <= x0) return;
    this.t.value = time; rt.scissorTest = true; rt.scissor.set(x0, 0, x1 - x0, this.h); rt.viewport.set(0, 0, this.w, this.h);
    const ac = this.r.autoClear; this.r.autoClear = false; this.r.setRenderTarget(rt); this.quad.render(this.r); this.r.setRenderTarget(null); this.r.autoClear = ac;
  }
  async bakeAll(onProgress) {
    const N = this.tiles, edge = (i) => Math.floor((i * this.w) / N);
    for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) { this.bakeStrip(this.rt[s], edge(i), edge(i + 1), s * this.period); if (i % 4 === 3) { onProgress?.((s + i / N) / 2); await new Promise((r) => setTimeout(r)); } }
    this.place();
  }
  place() { // offsets that carry each shown snapshot to the current moment
    const p = this.phase, D = this.period;
    this.offA.value.copy(WIND).multiplyScalar(p * D); this.offB.value.copy(WIND).multiplyScalar((p - 1) * D);
    this.blend.value = THREE.MathUtils.smoothstep(p, ...FADE); this.drift.value = this.time + p * D;
  }
  update(dt) {
    // baking follows the same clock as the blend, so a snapshot is always finished exactly when it starts to show
    const [f0, f1] = FADE, span = 1 - f1 + f0, upTo = (k) => Math.min(this.w, Math.ceil((this.w * k) / span));
    const bake = (rt, end, time) => { this.bakeStrip(rt, this.col, end, time); this.col = Math.max(this.col, end); };
    this.phase += dt / this.period;
    if (this.phase >= 1) {
      this.phase -= 1; this.time += this.period; this.rt.reverse();
      this.view.forEach((v, i) => { v.color.value = this.rt[i].textures[0]; v.dist.value = this.rt[i].textures[1]; });
    }
    if (this.phase < f1) { bake(this.rt[1], this.phase >= f0 ? this.w : upTo(this.phase + 1 - f1), this.time + this.period); this.fresh = true; }
    else { if (this.fresh) { this.col = 0; this.fresh = false; } bake(this.rt[0], upTo(this.phase - f1), this.time + this.period * 2); }
    this.place();
  }
}
