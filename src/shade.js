// Ambient occlusion and sun beams, worked out together at half size from a half-size copy of the depth, then smoothed and
// scaled back up without bleeding across edges. Same formulas as three's GTAONode and GodraysNode, far fewer texture reads.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, float, vec2, vec3, vec4, uniform, texture, screenUV, screenCoordinate, floor, fract, mix, max, min, abs, sin, cos, acos, clamp, dot, cross, normalize, length, exp, perspectiveDepthToViewZ, lightShadowMatrix } from 'three/tsl';

const RADIUS = 0.55, THICK = 1, DENSITY = 0.0035, MAX = 0.32;

export class Shade {
  constructor(buf, camera, sun, q, quad) {
    this.buf = buf; this.camera = camera; this.sun = sun; this.quad = quad;
    this.half = uniform(new THREE.Vector2(1, 1)); this.full = uniform(new THREE.Vector2(1, 1)); this.tan = uniform(new THREE.Vector2(1, 1)); this.world = uniform(new THREE.Matrix4()); this.shadowFar = uniform(1); this.shadowNear = uniform(0);
    const { half, full, tan, world } = this;
    const mk = (name, o) => { const t = new THREE.RenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, ...o }); t.texture.name = 'Shade / ' + name; return t; };
    this.z = mk('Distance', { format: THREE.RedFormat, type: THREE.FloatType }); this.raw = mk('Raw', { format: THREE.RGFormat }); this.soft = mk('Soft', { format: THREE.RGFormat });
    const zTex = texture(this.z.texture), zAt = (u) => zTex.sample(u).r, raw = texture(this.raw.texture), soft = texture(this.soft.texture);
    const near = uniform(camera.near), far = uniform(camera.far), toZ = (d) => perspectiveDepthToViewZ(d, near, far).negate();
    const ray = (u) => vec2(u.x.mul(2).sub(1), u.y.mul(-2).add(1)).mul(tan), at = (u, z) => vec3(ray(u).mul(z), z.negate()); // view space
    // a half-size texel stands for the top left of its four pixels
    this.shrink = quad.material(vec4(toZ(buf.depth.sample(floor(screenCoordinate.xy).mul(2).add(0.5).div(full)).r), 0, 0, 1));

    this.trace = quad.material(Fn(() => {
      const px = vec2(1).div(half).toVar(), u = screenUV.toVar(), z = zAt(u).toVar(), cell = floor(screenCoordinate.xy).toVar();
      // a 4 x 4 pattern of directions and offsets, which the 4 x 4 smoothing averages out exactly
      const turn = fract(cell.x.add(cell.y).div(4)).mul(4).mul(4).add(fract(cell.x.div(4)).mul(4)).div(16).toVar(), shift = fract(cell.y.sub(cell.x).div(4).add(4)).add(0.125).toVar();
      const ao = float(1).toVar(), beam = float(0).toVar();
      If(z.lessThan(300), () => {
        const P = at(u, z).toVar(), V = normalize(P.negate()).toVar();
        const side = (o) => { const a = zAt(u.sub(o)).toVar(), b = zAt(u.add(o)).toVar(); return mix(at(u.add(o), b).sub(P), P.sub(at(u.sub(o), a)), abs(a.sub(z)).lessThan(abs(b.sub(z))).select(1, 0)); };
        const N = normalize(cross(side(vec2(px.x, 0)), side(vec2(0, px.y)).negate())).toVar(), O = P.add(V.mul(z.mul(0.0008))).toVar(), sum = float(0).toVar();
        const reach = vec2(0.5, -0.5).div(tan).div(z).mul(RADIUS).mul(half).toVar(); // the radius in texels
        for (let i = 0; i < q.aoTurns; i++) {
          const a = turn.add(i).mul(Math.PI / q.aoTurns).toVar(), D = vec3(cos(a), sin(a), 0).toVar(), B = normalize(cross(D, V)).toVar(), T = cross(B, V).toVar();
          const n = N.sub(B.mul(dot(N, B))).toVar(), nl = length(n).toVar(); n.divAssign(max(nl, 1e-4));
          const ns = dot(n, T).toVar(), nc = clamp(dot(n, V), 0, 1).toVar(), g = ns.greaterThanEqual(0).select(1, -1).mul(acos(nc)).toVar(), h0 = dot(V, cross(n, B)).toVar(), h = vec2(h0, h0.negate()).toVar();
          const go = D.xy.mul(reach).toVar(), least = float(1).div(max(length(go), 1e-3)).toVar();
          Loop(q.aoSteps, ({ i: j }) => {
            const t = float(j).add(shift).div(q.aoSteps).toVar(), off = go.mul(max(t.mul(t), least.mul(float(j).add(1)))).toVar();
            for (const [k, s] of [['x', 1], ['y', -1]]) {
              const c = floor(u.mul(half).add(off.mul(s))).add(0.5).mul(px).toVar(), d = at(c, zAt(c)).sub(O).toVar(), l = length(d).toVar(), f = min(l.div(RADIUS), 1).toVar();
              const ok = c.x.greaterThan(0).and(c.x.lessThan(1)).and(c.y.greaterThan(0)).and(c.y.lessThan(1)).and(abs(d.z).lessThan(THICK));
              h[k].assign(ok.select(mix(max(h[k], dot(V, d).div(max(l, 1e-4))), h[k], f.mul(f)), h[k]));
            }
          });
          const p = acos(clamp(h.y, -1, 1)).toVar(), m = acos(clamp(h.x, -1, 1)).negate().toVar(), term = (e) => cos(e.mul(2).sub(g)).negate().add(nc).add(e.mul(2).mul(ns));
          sum.addAssign(nl.mul(term(p).add(term(m))).mul(0.25));
        }
        ao.assign(clamp(sum.div(q.aoTurns), 0, 1));
      });
      // the stretch of the view ray inside the shadow box, walked straight through the shadow map
      const S = lightShadowMatrix(sun), eye = world.mul(vec4(0, 0, 0, 1)), dir = world.mul(vec4(ray(u), -1, 0)).xyz.mul(z).toVar();
      const a = S.mul(eye).xyz.toVar(), d = S.mul(vec4(dir, 0)).xyz.toVar(), inv = vec3(1).div(d.add(abs(d).lessThan(1e-6).select(vec3(1e-6), vec3(0)))).toVar(), p = a.negate().mul(inv).toVar(), r = a.oneMinus().mul(inv).toVar(), lo = min(p, r), hi = max(p, r);
      const t0 = max(max(lo.x, lo.y), max(lo.z, 0)).toVar(), t1 = min(min(hi.x, hi.y), min(hi.z, 1)).toVar();
      If(t1.greaterThan(t0), () => {
        const lit = float(0).toVar(), span = t1.sub(t0).toVar(), jit = turn.add(1 / 32).toVar();
        Loop(q.beamSteps, ({ i }) => {
          const s = a.add(d.mul(t0.add(span.mul(float(i).add(jit).div(q.beamSteps))))).toVar();
          lit.addAssign(texture(sun.shadow.map.depthTexture, vec2(s.x, s.y.oneMinus())).compare(s.z).r.mul(mix(this.shadowNear, this.shadowFar, s.z).div(this.shadowFar).oneMinus()));
        });
        beam.assign(min(exp(lit.div(q.beamSteps).mul(span).mul(length(dir)).mul(-DENSITY)).oneMinus(), MAX));
      });
      return vec4(ao, beam.div(MAX), 0, 1);
    })());

    const tol = (z) => z.mul(z.mul(0.0015).add(0.02));
    this.smooth = quad.material(Fn(() => {
      const px = vec2(1).div(half).toVar(), z = zAt(screenUV).toVar(), k = float(1).div(tol(z)).toVar(), s = vec3(0).toVar();
      for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) { const u = screenUV.add(px.mul(vec2(i, j))), w = max(float(1).sub(abs(zAt(u).sub(z)).mul(k)), 1e-3).toVar(); s.addAssign(vec3(raw.sample(u).rg, 1).mul(w)); }
      return vec4(s.xy.div(s.z), 0, 1);
    })());
    // x = occlusion, y = beam strength, at full size
    this.node = Fn(() => {
      const z = toZ(buf.depth.sample(screenUV).r).toVar(), h = floor(screenUV.mul(full)).mul(0.5).toVar(), b = floor(h).toVar(), f = h.sub(b).toVar(), k = float(1).div(tol(z)).toVar(), s = vec3(0).toVar();
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const u = b.add(vec2(i + 0.5, j + 0.5)).div(half).toVar(), w = (i ? f.x : f.x.oneMinus()).mul(j ? f.y : f.y.oneMinus()).add(0.02).mul(max(float(1).sub(abs(zAt(u).sub(z)).mul(k)), 1e-3)).toVar();
        s.addAssign(vec3(soft.sample(u).rg, 1).mul(w));
      }
      return s.xy.div(s.z).mul(vec2(1, MAX));
    });
  }
  render() {
    const { buf, quad, camera, sun } = this, { width: w, height: h } = buf.scene, hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), e = camera.projectionMatrix.elements, c = sun.shadow.camera;
    for (const t of [this.z, this.raw, this.soft]) t.setSize(hw, hh);
    this.half.value.set(hw, hh); this.full.value.set(w, h); this.tan.value.set(1 / e[0], 1 / e[5]); this.world.value.copy(camera.matrixWorld); this.shadowNear.value = c.near; this.shadowFar.value = c.far;
    quad.draw(this.shrink, this.z); quad.draw(this.trace, this.raw); quad.draw(this.smooth, this.soft);
  }
}
