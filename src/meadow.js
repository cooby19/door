// Beyond the door: night meadow of bell flowers beneath a ringed moon and a river of stars.
import * as THREE from 'three/webgpu';
import { Fn, attribute, float, vec2, vec3, mix, smoothstep, positionWorld, cameraPosition, normalize, max, abs, floor, fract, hash, length, sin, cos, dot, exp, pow, cross, uv, positionLocal, varying, asin, select, step, min, normalWorld } from 'three/tsl';
import { C, n3, patch, uTime } from './style.js';
import { rng } from './noise.js';

export const ground = (x, z) => { const d = Math.hypot(x, z), k = Math.min(1, Math.max(0, (d - 2.2) / 14)), s = k * k * (3 - 2 * k); return 0.1 + s * (Math.sin(x * 0.075 + 0.6) * 1.1 + Math.cos(z * 0.06 - 0.4) * 1.3 + Math.sin((x + z) * 0.17) * 0.28 - 0.5) + Math.max(0, d - 55) * 0.05 * (1 + Math.sin(Math.atan2(z, x) * 5)) ; };
const MOON = new THREE.Vector3(-0.34, 0.27, -0.88).normalize();

export function buildMeadow(world, q) {
  const s = world.scene, r = rng(909);
  const sky = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  sky.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition)), y = max(d.y, 0);
    let c = mix(C('#e59a86').mul(0.62), C('#6a5bb0').mul(0.6), smoothstep(0, 0.13, y)); c = mix(c, C('#233a8c').mul(0.55), smoothstep(0.08, 0.4, y)); c = mix(c, C('#0a1442').mul(0.6), smoothstep(0.3, 0.95, y)); c = c.toVar();
    const ax = normalize(vec3(0.55, 0.52, 0.65)), k = dot(d, ax), n = n3(d.mul(0.75)).r, n2 = n3(d.mul(2.1).add(0.3)).r;
    const band = exp(k.add(n.sub(0.5).mul(0.5)).mul(3.3).pow(2).negate()), dust = patch(n2.add(n.mul(0.4)), 0.72, 0.09).mul(exp(k.mul(6).pow(2).negate()));
    c.addAssign(mix(C('#5b7be0'), C('#f2b8d8'), smoothstep(0.42, 0.62, n2)).mul(band).mul(n2.mul(0.9)).mul(0.75)); c.mulAssign(dust.mul(0.55).oneMinus());
    for (const [f, th, br] of [[70, 0.93, 2.6], [150, 0.86, 1.5], [290, 0.74, 0.95]]) {
      const p = d.mul(f), id = floor(p), h = hash(id.x.mul(1.3).add(id.y.mul(311.7)).add(id.z.mul(7411.3)).add(900000)), h2 = fract(h.mul(97.3)), o = vec3(fract(h.mul(13.7)), h2, fract(h.mul(51.1))).mul(0.5).add(0.25);
      const g = length(fract(p).sub(o)), tw = sin(uTime.mul(h2.mul(2.5).add(0.6)).add(h.mul(600))).mul(0.3).add(0.8);
      c.addAssign(mix(C('#bcd2ff'), C('#ffe2bd'), h2).mul(smoothstep(0.2, 0.0, g)).mul(step(float(th).sub(band.mul(0.12)), h)).mul(tw).mul(br).mul(smoothstep(0.02, 0.2, y)));
    }
    // ringed moon
    const m = vec3(MOON.x, MOON.y, MOON.z), ux = normalize(cross(vec3(0, 1, 0), m)), uy = cross(m, ux), px = dot(d, ux), py = dot(d, uy), front = step(0, dot(d, m)), R = 0.105, rr = length(vec2(px, py)).div(R);
    const disc = smoothstep(1.0, 0.985, rr).mul(front), lit = smoothstep(-0.35, 0.55, px.mul(0.75).add(py.mul(0.65)).div(R)), crater = patch(n3(vec3(px.mul(6), py.mul(6), 0.4)).r, 0.52, 0.03);
    const face = mix(C('#6f78c4').mul(0.45), mix(C('#ffe9c4'), C('#eec39e'), crater).mul(1.25), lit); c.assign(mix(c, face, disc)); c.addAssign(C('#ffdcae').mul(exp(max(rr.sub(1), 0).mul(-1.7))).mul(front).mul(disc.oneMinus()).mul(0.32));
    const qx = px.mul(0.93).add(py.mul(0.36)), qy = py.mul(0.93).sub(px.mul(0.36)), e = length(vec2(qx, qy.mul(4.6))).div(R), ring = smoothstep(1.42, 1.46, e).mul(smoothstep(2.3, 2.26, e)).mul(smoothstep(0.02, 0.05, abs(e.sub(1.86)))).mul(front).mul(float(1).sub(disc.mul(step(0, qy))));
    c.assign(mix(c, mix(C('#ffd6a0'), C('#b7a8ff'), smoothstep(1.4, 2.3, e)).mul(1.15), ring.mul(0.82)));
    // a slow ribbon of aurora
    const az = d.x.div(y.add(0.3)), rb = d.z.div(y.add(0.3)).add(sin(az.mul(1.8).add(uTime.mul(0.06))).mul(0.4)).sub(1.1), curtain = exp(rb.mul(rb).mul(-9)).mul(smoothstep(0.1, 0.35, y)).mul(n3(vec3(az.mul(0.9), 0.2, uTime.mul(0.012))).b);
    c.addAssign(C('#5fe0c4').mul(curtain).mul(0.55)); return c;
  })();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), sky); dome.frustumCulled = false; dome.renderOrder = -10; s.add(dome);

  // rolling ground
  const N = 150, g = new THREE.PlaneGeometry(1, 1, N, N); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const f = (v) => Math.sign(v) * (Math.abs(v * 2) ** 2.2) * 330, x = f(p.getX(i)), z = f(p.getZ(i)); p.setXYZ(i, x, ground(x, z) - 0.02, z); } g.computeVertexNormals();
  const gm = new THREE.MeshLambertNodeMaterial(); const field = Fn(() => { const w = positionWorld, a = n3(vec3(w.xz.mul(0.02), 0.1)).r, b = n3(vec3(w.xz.mul(0.11), 0.5)).r; let c = mix(C('#23486a'), C('#3c7a78'), patch(a, 0.5, 0.06)); c = mix(c, C('#5a8f7c'), patch(b, 0.56, 0.04).mul(0.6)); return mix(c, C('#6e74bd'), smoothstep(40, 230, length(w.xz)).mul(0.75)); });
  gm.colorNode = field(); world.bind(gm); const gmesh = new THREE.Mesh(g, gm); gmesh.receiveShadow = true; s.add(gmesh);

  // grass: one tapered blade, instanced
  const blade = new THREE.InstancedBufferGeometry(); blade.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.75, 0.45, 0, 0.75, 0.45, 0, -0.4, 0.8, 0, 0.4, 0.8, 0, 0, 1, 0], 3)); blade.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(7).fill([0, 1, 0]).flat(), 3)); blade.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6]);
  const cnt = q.grass, off = new Float32Array(cnt * 4), v = new Float32Array(cnt * 4); let k = 0;
  while (k < cnt) { const a = r() * 6.2832, d = 1.2 + r() ** 1.35 * 62, x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x) < 1.5 && Math.abs(z) < 1.3) continue; off.set([x, ground(x, z) - 0.02, z, r() * 6.28], k * 4); v.set([0.22 + r() * 0.34 + d * 0.004, 0.008 + r() * 0.007 + d * 0.0009, r(), r()], k * 4); k++; }
  blade.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); blade.setAttribute('aVar', new THREE.InstancedBufferAttribute(v, 4)); blade.instanceCount = cnt;
  const wind = (x, z) => n3(vec3(x.mul(0.035).sub(uTime.mul(0.035)), 0.3, z.mul(0.035).add(uTime.mul(0.014)))).r;
  const gr = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }), O = attribute('aOff', 'vec4'), A = attribute('aVar', 'vec4');
  gr.positionNode = Fn(() => { const b = attribute('position', 'vec3'), h = b.y, w = wind(O.x, O.z).sub(0.42), bend = h.mul(h).mul(w.mul(1.9).add(A.z.sub(0.5).mul(0.7)).add(0.12)), near = vec2(O.x, O.z).sub(cameraPosition.xz), push = exp(dot(near, near).mul(-3)).mul(h).mul(0.5), nd = near.div(max(length(near), 0.05)); return vec3(O.x.add(cos(O.w).mul(b.x).mul(A.y)).add(bend.mul(A.x)).add(nd.x.mul(push).mul(A.x)), O.y.add(h.mul(A.x).mul(float(1).sub(bend.abs().mul(0.35)).sub(push.mul(0.6)))), O.z.add(sin(O.w).mul(b.x).mul(A.y)).add(bend.mul(A.x).mul(0.4)).add(nd.y.mul(push).mul(A.x))); })();
  gr.normalNode = Fn(() => vec3(0, 1, 0).transformDirection(cameraViewMatrixSafe()))();
  const h = varying(attribute('position', 'vec3').y), gust = varying(wind(O.x, O.z)), tone = varying(A.w);
  gr.colorNode = Fn(() => { let c = mix(C('#1c3c5e'), mix(C('#3f8583'), C('#7fb587'), tone), h); c = mix(c, C('#c9e6cf'), smoothstep(0.55, 0.7, gust).mul(h).mul(0.6)); return mix(c, C('#6e74bd'), smoothstep(30, 90, length(positionWorld.xz)).mul(0.5)); })();
  world.bind(gr); const grass = new THREE.Mesh(blade, gr); grass.frustumCulled = false; grass.receiveShadow = true; s.add(grass);

  // bell flowers: drooping glowing cups on arched stems
  const pr = [[0, 0], [0.035, -0.01], [0.055, -0.05], [0.062, -0.1], [0.088, -0.145]].map((a) => new THREE.Vector2(...a)), bell = new THREE.LatheGeometry(pr, 8), fc = q.flowers;
  const fm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); fm.colorNode = Fn(() => { const y = positionLocalY().mul(-6.9), t = attribute('aT', 'float'); return mix(mix(C('#7f8cff'), C('#ffb38a'), step(0.72, t)), C('#fff3d0'), y.mul(y)).mul(sin(uTime.mul(0.9).add(t.mul(40))).mul(0.18).add(0.95)); })(); world.bind(fm);
  const im = new THREE.InstancedMesh(bell, fm, fc), st = new THREE.InstancedMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [0.01, 0.6, 0], [0.09, 0.95, 0], [0.2, 0.93, 0]].map((a) => new THREE.Vector3(...a))), 8, 0.008, 4), world.bind(Object.assign(new THREE.MeshLambertNodeMaterial(), { colorNode: C('#4a8f80') })), fc), ts = new Float32Array(fc), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < fc; i++) { const cl = i % 24, ca = cl * 2.4, cd = 4 + cl * 1.7; let x = Math.cos(ca) * cd + (r() + r() - 1) * 3.4, z = Math.sin(ca) * cd + (r() + r() - 1) * 3.4; if (Math.hypot(x, z) < 2) { x += 3; } const y = ground(x, z), hh = 0.38 + r() * 0.4, a = r() * 6.28; ts[i] = r(); Q.setFromAxisAngle(Y, a); st.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), Q, new THREE.Vector3(1, hh, 1))); im.setMatrixAt(i, M.compose(new THREE.Vector3(x + Math.cos(a) * 0.2, y + hh * 0.93, z - Math.sin(a) * 0.2), Q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.75 + r() * 0.6))); }
  bell.setAttribute('aT', new THREE.InstancedBufferAttribute(ts, 1)); im.frustumCulled = st.frustumCulled = false; s.add(im, st);

  // drifting seeds of light
  const sc = q.motes, sg = new THREE.InstancedBufferGeometry(); sg.index = new THREE.PlaneGeometry(1, 1).index; sg.attributes.position = new THREE.PlaneGeometry(1, 1).attributes.position; sg.attributes.uv = new THREE.PlaneGeometry(1, 1).attributes.uv; sg.instanceCount = sc; const sp = new Float32Array(sc * 4); for (let i = 0; i < sc; i++) { const a = r() * 6.28, d = 1.5 + r() * 28; sp.set([Math.cos(a) * d, 0.3 + r() * 3.6, Math.sin(a) * d, r()], i * 4); } sg.setAttribute('aS', new THREE.InstancedBufferAttribute(sp, 4));
  const mm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), aS = attribute('aS', 'vec4'); mm.positionNode = aS.xyz.add(vec3(sin(uTime.mul(0.23).add(aS.w.mul(50))), sin(uTime.mul(0.31).add(aS.w.mul(90))).mul(0.5), cos(uTime.mul(0.19).add(aS.w.mul(70)))).mul(0.8)); mm.scaleNode = aS.w.mul(0.035).add(0.025); const dd = length(uv().sub(0.5)).mul(2); mm.colorNode = mix(C('#ffd48f'), C('#bfe6ff'), step(0.6, aS.w)).mul(1.8); mm.opacityNode = smoothstep(1, 0.1, dd).mul(sin(uTime.mul(1.1).add(aS.w.mul(120))).mul(0.5).add(0.5)); world.bind(mm); const motes = new THREE.Mesh(sg, mm); motes.frustumCulled = false; motes.renderOrder = 6; s.add(motes);

  s.add(new THREE.HemisphereLight('#8f9fff', '#3a4a7a', 1.5)); const l = new THREE.DirectionalLight('#ffdcb4', 1.9); l.position.copy(MOON).multiplyScalar(40); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); Object.assign(l.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 10, far: 70 }); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.03; l.shadow.radius = 5; s.add(l); return { light: l };
}
import { cameraViewMatrix } from 'three/tsl';
const cameraViewMatrixSafe = () => cameraViewMatrix;
const positionLocalY = () => varying(attribute('position', 'vec3').y);
