import * as THREE from 'three/webgpu';
import { Fn, Loop, float, vec2, vec3, uniform, uniformArray, texture, screenUV, mix, smoothstep, exp, max, min, sin, cos, dot, normalize, positionWorld, cameraPosition, floor, fract, abs, step, length, hash, select } from 'three/tsl';
import { n3, C, uTime, patch } from './style.js';

const MAXR = 28;
export class Water {
  constructor(renderer, world, buf, q) {
    this.r = renderer; this.world = world; this.rt = buf.reflect;
    this.cam = new THREE.PerspectiveCamera();
    this.rings = Array.from({ length: MAXR }, () => new THREE.Vector4(0, 0, -100, 0)); this.live = uniform(0, 'int'); // newest first
    this.open = uniform(0); this.top = uniform(0); this.count = q.rings; this.hide = [];
    const arr = uniformArray(this.rings, 'vec4');
    // surface slope: calm breathing + expanding rings
    const slope = Fn(() => {
      const p = positionWorld.xz, d = length(cameraPosition.xz.sub(p));
      const s = vec2(0).toVar();
      const a = n3(vec3(p.mul(0.16), uTime.mul(0.018))), b = n3(vec3(p.mul(0.047).add(3.1), uTime.mul(0.011)));
      s.addAssign(a.rb.sub(0.5).mul(0.018).add(b.br.sub(0.5).mul(0.014)).mul(exp(d.mul(-0.02))));
      Loop({ start: 0, end: this.live, type: 'int', condition: '<' }, ({ i }) => {
        const r = arr.element(i), age = uTime.sub(r.z), v = p.sub(r.xy), l = max(length(v), 0.02), front = age.mul(2.7);
        const x = l.sub(front), env = exp(x.mul(x).mul(-4)).mul(exp(age.mul(-0.6))).mul(step(0, age)).mul(r.w);
        s.addAssign(v.div(l).mul(sin(x.mul(13)).mul(env)).div(l.mul(0.35).add(0.6)));
      });
      return s;
    })().toVar();
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
    const V = normalize(cameraPosition.sub(positionWorld)), N = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
    const fres = float(0.05).add(float(0.95).mul(float(1).sub(max(dot(V, N), 0)).pow(3.2))).clamp(0, 1);
    const F = fres.mul(0.92).add(0.05);
    // the drowned mosaic floor, found by refracting the view ray 0.22 m down
    const floorCol = Fn(() => {
      const f = positionWorld.xz.sub(V.xz.div(max(V.y, 0.3)).mul(0.17)).add(slope.mul(0.35));
      const g = f.div(0.75), id = floor(g), c = fract(g).sub(0.5), dia = abs(c.x).add(abs(c.y));
      const chk = fract(id.x.add(id.y).mul(0.5)).mul(2), h = hash(id.x.mul(37.1).add(id.y.mul(91.7)).add(9000));
      let k = mix(C('#5f9c97'), C('#b9b48f'), chk).mul(h.mul(0.3).add(0.8));
      k = mix(k, C('#b56a4a'), smoothstep(0.235, 0.215, dia).mul(0.75));
      const grout = smoothstep(0.47, 0.485, max(abs(c.x), abs(c.y))); k = mix(k, C('#3d5b55'), grout.mul(0.8));
      const silt = n3(vec3(f.mul(0.06), 0.2)).r.add(n3(vec3(f.mul(0.23), 0.7)).r.mul(0.4)); k = mix(k, C('#54786c'), patch(silt, 0.66, 0.07).mul(0.85));
      k = mix(k, C('#3f7d86'), smoothstep(9, 34, length(cameraPosition.xz.sub(f))));
      const ca = n3(vec3(f.mul(0.3).add(slope.mul(2)), uTime.mul(0.03))).a, cb = n3(vec3(f.mul(0.27).add(5), uTime.mul(-0.026))).a;
      return k.mul(0.62).mul(float(0.85).add(smoothstep(0.72, 1.0, min(ca, cb)).mul(1.1)));
    })();
    m.colorNode = floorCol.mul(F.oneMinus());
    const suv = vec2(screenUV.x.oneMinus(), screenUV.y);
    const refl = texture(this.rt.texture, suv.add(vec2(slope.x.negate(), slope.y).mul(0.34)).clamp(vec2(0.002, max(this.top, 0.002)), 0.998)).rgb;
    // light spilling out of the doorway onto the water (fan through the opening)
    const spill = Fn(() => {
      const p = positionWorld, z = p.z, s = float(3.2).div(z.add(3.2)), x0 = p.x.mul(s), soft = z.mul(0.05).add(0.05);
      const w = smoothstep(float(0.72).add(soft), float(0.72).sub(soft), x0.abs());
      const leaf = smoothstep(-0.72, float(-0.72).add(this.open.oneMinus().mul(1.5)).add(0.05), x0.negate().negate());
      const fan = w.mul(mix(leaf, 1, this.open)).mul(exp(z.mul(-0.17))).mul(smoothstep(0.1, 0.5, z));
      const glint = smoothstep(0.5, 0.8, n3(vec3(p.x.mul(0.8).add(slope.x.mul(3)), z.mul(0.22), uTime.mul(0.05))).b).mul(0.9);
      const halo = exp(length(p.xz).mul(-0.55)).mul(0.35);
      return C('#ffd9a0').mul(fan.mul(glint.add(0.55)).add(halo)).add(C('#8fa8ff').mul(fan.mul(0.35))).mul(this.open);
    })();
    const crest = smoothstep(0.05, 0.22, dot(slope, vec2(-0.75, 0.45))).mul(0.5);
    m.emissiveNode = refl.mul(F).mul(vec3(0.95, 0.98, 1.0)).add(spill.mul(0.62)).add(C('#fff2d6').mul(crest));
    world.bind(m);
    const g = new THREE.PlaneGeometry(1400, 1400); g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, m); this.mesh.receiveShadow = true; world.scene.add(this.mesh);
  }
  ring(x, z, amp = 0.16) { const v = this.rings.pop(); v.set(x, z, uTime.value, amp); this.rings.unshift(v); }
  // rings fade within ten seconds; only those still visible are worked out per pixel
  settle() { let n = 0; while (n < this.count && uTime.value - this.rings[n].z < 10) n++; this.live.value = n; }
  renderReflection(camera, part) { // part: the only piece of the screen that will be looked at
    const c = this.cam; camera.updateMatrixWorld();
    const f = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld), u = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld), tilt = Math.asin(THREE.MathUtils.clamp(f.y, -1, 1));
    c.position.copy(camera.position); c.position.y *= -1; f.y *= -1; u.y *= -1; c.up.copy(u);
    c.lookAt(f.add(c.position)); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    // water only shows below the horizon, so only that part of the mirror image is drawn, plus room for ripples
    const { rt } = this, room = 0.12, [l, t, r, b] = part || [0, 0, 1, 1], px = (v, n, up) => THREE.MathUtils.clamp(up ? Math.ceil(v * n) : Math.floor(v * n), 0, n);
    const horizon = Math.abs(tilt) > 1.3 ? (tilt > 0 ? 9 : 0) : 0.5 + 0.5 * Math.tan(tilt) * camera.projectionMatrix.elements[5];
    if (horizon > 1.01) return; // looking up, the horizon is below the picture: no water in sight
    const x0 = px(1 - r - room, rt.width), x1 = px(1 - l + room, rt.width, true), y0 = px(Math.max(horizon, t) - room, rt.height), y1 = px(b + room, rt.height, true);
    if (y0 >= y1 || x0 >= x1) return; this.top.value = (y0 + 1) / rt.height; rt.scissorTest = true; rt.scissor.set(x0, y0, x1 - x0, y1 - y0);
    this.mesh.visible = false; this.r.setRenderTarget(rt); this.r.render(this.world.scene, c); this.r.setRenderTarget(null); this.mesh.visible = true;
  }
}
