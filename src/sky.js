// Day sky: volumetric cumulus ray-marched into a panorama, tile by tile, then slowly refreshed and cross-faded.
import * as THREE from 'three/webgpu';
import { Fn, Loop, Break, If, float, vec2, vec3, vec4, uniform, uv, texture, mix, smoothstep, exp, max, min, sin, cos, dot, normalize, positionWorld, cameraPosition, atan, clamp, sqrt, pow, fract, hash, screenCoordinate, asin } from 'three/tsl';
import { n3, C } from './style.js';

export const SUN = new THREE.Vector3(-0.62, 0.72, 0.5).normalize();
const R = 60000, H0 = 1000, H1 = 3500, PI2 = Math.PI * 2;

export class DaySky {
  constructor(renderer, world, q) {
    this.r = renderer; this.w = q.cloudW; this.h = q.cloudW / 4; this.tiles = q.cloudTiles; this.refresh = q.cloudRefresh;
    this.t = uniform(0); this.blend = uniform(0);
    const mk = () => { const t = new THREE.RenderTarget(this.w, this.h, { type: THREE.HalfFloatType, depthBuffer: false }); t.texture.wrapS = THREE.RepeatWrapping; t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter; return t; };
    this.rt = [mk(), mk(), mk()];
    this.quad = new THREE.QuadMesh(this.bakeMaterial(q.cloudSteps));
    this.a = texture(this.rt[0].texture); this.b = texture(this.rt[1].texture);
    const geo = new THREE.SphereGeometry(900, 48, 32), m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const dir = normalize(positionWorld.sub(cameraPosition));
    m.colorNode = Fn(() => {
      const y = max(dir.y, 0.0), sun = vec3(SUN.x, SUN.y, SUN.z);
      let c = mix(C('#bfe3ea'), C('#58b2e6'), smoothstep(0.0, 0.2, y));
      c = mix(c, C('#1c6fd0'), smoothstep(0.12, 0.55, y)); c = mix(c, C('#0b479f'), smoothstep(0.5, 1.0, y));
      c = c.add(C('#ffc98a').mul(exp(y.mul(-14)).mul(0.32)));
      c = c.add(C('#ffe2b0').mul(pow(max(dot(dir, sun), 0), 10).mul(0.35)));
      const cir = n3(vec3(dir.x.div(y.add(0.25)).mul(0.22), 0.4, dir.z.div(y.add(0.25)).mul(0.7))).r;
      c = mix(c, vec3(1.0, 0.98, 0.95), smoothstep(0.56, 0.78, cir).mul(smoothstep(0.15, 0.5, y)).mul(0.4));
      const p = vec2(atan(dir.z, dir.x).div(PI2).add(0.5), sqrt(clamp(dir.y, 0.0005, 1)));
      const k = mix(this.a.sample(p).level(0), this.b.sample(p).level(0), this.blend);
      return c.mul(k.a.oneMinus()).add(k.rgb);
    })();
    this.mesh = new THREE.Mesh(geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
    this.mesh.onBeforeRender = (_, __, cam) => {}; world.scene.add(this.mesh);
    this.tile = 0; this.state = 'idle'; this.wait = 0;
  }
  bakeMaterial(STEPS) {
    const m = new THREE.NodeMaterial(); m.depthTest = false; m.depthWrite = false;
    const sun = vec3(SUN.x, SUN.y, SUN.z), T = this.t;
    const dens = (p, h, fine) => {
      const q = p.add(vec3(T.mul(26), 0, T.mul(9)));
      const cov = n3(vec3(q.x, 0, q.z).div(17000).add(vec3(0.16, 0.37, 0.66))).r;
      const tow = n3(vec3(q.x, 900, q.z).div(10500)).r;
      const far = smoothstep(3500, 9500, sqrt(p.x.mul(p.x).add(p.z.mul(p.z))));
      const c = smoothstep(0.45, 0.66, cov.mul(0.6).add(tow.mul(0.42)).add(far.sub(1).mul(0.16)));
      const lump = n3(q.div(2600)).g;
      const top = sqrt(c).mul(0.72).add(lump.mul(0.3)).sub(0.03);
      const prof = smoothstep(0.0, 0.05, h).mul(smoothstep(top.mul(1.08), top.mul(0.72), h));
      const w = n3(q.div(5200)).g;
      let d = prof.mul(smoothstep(0.02, 0.3, c)).mul(1.05).sub(w.oneMinus().mul(0.62)).sub(lump.oneMinus().mul(0.5));
      if (fine) { const e = n3(q.div(1250).add(vec3(0, T.mul(0.002), 0))); d = d.sub(e.g.oneMinus().mul(0.42)).sub(e.b.sub(0.5).mul(0.05)); }
      return max(d.sub(0.03), 0).mul(1.5);
    };
    m.fragmentNode = Fn(() => {
      const u = uv(), phi = u.x.sub(0.5).mul(PI2), y = u.y.mul(u.y).max(0.002), cr = sqrt(max(float(1).sub(y.mul(y)), 0));
      const d = vec3(cos(phi).mul(cr), y, sin(phi).mul(cr));
      const by = y.mul(R), hit = (h) => sqrt(by.mul(by).add(2 * R * h + h * h)).sub(by);
      const t0 = hit(H0), t1 = min(hit(H1), t0.add(17000)), dt = t1.sub(t0).div(STEPS);
      const t = t0.add(dt.mul(hash(screenCoordinate.x.add(screenCoordinate.y.mul(4096))).mul(0.7))).toVar();
      const col = vec3(0).toVar(), tr = float(1).toVar();
      const mu = dot(d, sun), ph = float(0.75).add(pow(max(mu, 0), 6).mul(1.3)).add(pow(max(mu.negate(), 0), 3).mul(0.25));
      Loop({ start: 0, end: STEPS }, () => {
        const p = d.mul(t), alt = sqrt(p.x.mul(p.x).add(p.z.mul(p.z)).add(p.y.add(R).mul(p.y.add(R)))).sub(R), h = alt.sub(H0).div(H1 - H0);
        const ds = dens(p, h, true).toVar();
        If(ds.greaterThan(0.004), () => {
          const od = float(0).toVar(), L = float(90).toVar();
          Loop({ start: 0, end: 6, name: 'j' }, () => {
            const pl = p.add(sun.mul(L)); od.addAssign(dens(pl, pl.y.add(pl.x.mul(pl.x).add(pl.z.mul(pl.z)).div(2 * R)).sub(H0).div(H1 - H0), false).mul(L).mul(0.0085)); L.mulAssign(1.75);
          });
          const beer = max(exp(od.negate()), exp(od.mul(-0.22)).mul(0.42)), lit = smoothstep(0.12, 0.62, beer);
          const shade = mix(C('#86abdc'), C('#c0daf3'), h.mul(1.6).clamp(0, 1)), warm = mix(C('#ffe6c8'), C('#fffcf5'), smoothstep(0.35, 0.95, beer));
          let s = mix(shade.mul(0.92), warm.mul(ph).mul(1.22), lit);
          s = s.add(C('#fff0d0').mul(exp(ds.mul(-16)).mul(0.28)).mul(beer)); // translucent rims
          const haze = smoothstep(9000, 26000, t); s = mix(s, C('#cfe6ee'), haze.mul(0.55));
          const a = float(1).sub(exp(ds.mul(dt).mul(-0.05)));
          col.addAssign(s.mul(a).mul(tr)); tr.mulAssign(a.oneMinus());
        });
        If(tr.lessThan(0.01), () => { Break(); });
        t.addAssign(dt);
      });
      const fade = smoothstep(0.0, 0.035, y);
      return vec4(col.mul(fade), tr.oneMinus().mul(fade));
    })();
    return m;
  }
  bakeTile(rt, i) {
    const N = this.tiles, x = Math.floor((i * this.w) / N), w = Math.floor(((i + 1) * this.w) / N) - x;
    rt.scissorTest = true; rt.scissor.set(x, 0, w, this.h); rt.viewport.set(0, 0, this.w, this.h);
    const ac = this.r.autoClear; this.r.autoClear = false; this.r.setRenderTarget(rt); this.quad.render(this.r); this.r.setRenderTarget(null); this.r.autoClear = ac;
  }
  async bakeAll(onProgress) {
    for (let i = 0; i < this.tiles; i++) { this.bakeTile(this.rt[0], i); if (i % 4 === 3) { onProgress?.(i / this.tiles); await new Promise((r) => setTimeout(r)); } }
    this.wait = 1;
  }
  update(dt) {
    if (!this.refresh) return;
    if (this.state === 'idle') { this.wait -= dt; if (this.wait < 0) { this.state = 'bake'; this.tile = 0; this.t.value += 12; } }
    else if (this.state === 'bake') { this.bakeTile(this.rt[1], this.tile++); if (this.tile >= this.tiles) this.state = 'fade'; }
    else { this.blend.value += dt / 10; if (this.blend.value >= 1) { this.rt.unshift(this.rt.splice(1, 1)[0]); [this.rt[1], this.rt[2]] = [this.rt[2], this.rt[1]]; this.a.value = this.rt[0].texture; this.b.value = this.rt[1].texture; this.blend.value = 0; this.state = 'idle'; this.wait = 25; } }
  }
}
