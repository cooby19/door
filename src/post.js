// One post chain for both worlds. Each step writes into whichever shared buffer has just become free (see buffers.js).
import * as THREE from 'three/webgpu';
import { uniform, vec2, vec3, vec4, float, mix, smoothstep, dot, screenUV, renderOutput, Fn, screenSize, max, min, luminance, screenCoordinate, texture, perspectiveDepthToViewZ, reference, abs, sign, If } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { pack, unpack } from './buffers.js';
import { Dof } from './dof.js';
import { Shade } from './shade.js';
import { n3, C } from './style.js';

// Four-sector Kuwahara: flattens micro detail into brush dabs while keeping edges crisp. (Reading shared pixels only once
// needs all four sums alive at the same time, and measures twice as slow.)
const paint = (at, amount, R) => Fn(() => {
  const px = vec2(1).div(screenSize), u = screenUV, best = vec3(0).toVar(), low = float(1e5).toVar(), n = (R + 1) * (R + 1);
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const m = vec3(0).toVar(), s = float(0).toVar();
    for (let i = 0; i <= R; i++) for (let j = 0; j <= R; j++) { const c = at(u.add(px.mul(vec2(i * sx, j * sy)))).min(8).toVar(), l = luminance(c); m.addAssign(c); s.addAssign(l.mul(l)); }
    const a = m.div(n), l = luminance(a), v = s.div(n).sub(l.mul(l)).div(l.mul(l).add(0.02));
    best.assign(mix(best, a, v.lessThan(low).select(1, 0))); low.assign(min(low, v));
  }
  return mix(at(u), best, amount);
})();

// Last step of SMAA: blend each pixel with the neighbour its weights point to
const blend = (color, weights, px) => Fn(() => {
  const w = weights.sample(screenUV).xz, a = vec4(w.x, weights.sample(screenUV.add(vec2(0, px.y))).g, w.y, weights.sample(screenUV.add(vec2(px.x, 0))).a).toVar();
  const o = vec2(a.w.greaterThan(a.z).select(a.w, a.z.negate()), a.y.greaterThan(a.x).select(a.y, a.x.negate())).toVar(), flat = abs(o.x).greaterThan(abs(o.y)), d = flat.select(vec2(o.x, 0), vec2(0, o.y)).toVar();
  const c = color.sample(screenUV).level(0).rgb.toVar();
  If(dot(a, vec4(1)).greaterThan(1e-5), () => { c.assign(mix(c, color.sample(screenUV.add(sign(d).mul(px))).level(0).rgb, abs(d.x).add(abs(d.y)))); });
  return vec4(c, 1);
})();

// Full-screen draws that leave the shared depth alone, because later steps still read it.
class Quad {
  constructor(renderer) { this.r = renderer; this.mesh = new THREE.QuadMesh(); }
  material(node) { const m = new THREE.NodeMaterial(); m.fragmentNode = node; m.depthTest = m.depthWrite = false; m.fog = false; return m; }
  draw(material, target, clear = true) {
    const r = this.r, c = r.autoClear, d = r.autoClearDepth; r.autoClear = clear; r.autoClearDepth = false;
    this.mesh.material = material; r.setRenderTarget(target); this.mesh.render(r); r.setRenderTarget(null); r.autoClear = c; r.autoClearDepth = d;
  }
}

export class Post {
  constructor(renderer, buf, camera, sun, q) {
    this.r = renderer; this.buf = buf; this.focus = uniform(6); this.bokeh = uniform(0); this.glow = uniform(0); this.flash = uniform(0); this.effects = [];
    const quad = this.quad = new Quad(renderer), src = texture(buf.scene.texture), depth = buf.depth, read = (u) => src.sample(u).rgb, day = this.day = uniform(1);
    let light = (c) => c;
    this.keep = quad.material(vec4(pack(read(screenUV)), 1)); // scene -> packed, unchanged
    if (q.paint) { // shade and sun beams are soft, so they go on after the brush: no pass of their own needed
      const s = this.shade = new Shade(buf, camera, sun, q, quad);
      light = (c) => Fn(() => { const o = c.toVar(); If(day.greaterThan(0), () => { const k = s.node().toVar(); o.assign(o.mul(mix(vec3(0.42, 0.48, 0.72), vec3(1), smoothstep(0.1, 0.95, k.x))).add(C('#ffdba6').mul(k.y).mul(0.16))); }); return o; })();
    }
    // --- grade, shared by day and night
    const b = this.bloom = bloom(vec4(light(read(screenUV)), 1), 0.22, 0.65, 1.05); if (q.bloomHalf) b.setResolutionScale(0.25);
    for (const t of [b._renderTargetBright, ...b._renderTargetsHorizontal, ...b._renderTargetsVertical]) Object.assign(t.texture, buf.hdrSmall);
    this.effects.push(b); this.sat = uniform(1); this.flashCol = uniform(new THREE.Vector3());
    const grade = (c) => quad.material(renderOutput(Fn(() => {
      let k = c.add(b.rgb.mul(this.glow.mul(1.2).add(1)));
      const l = luminance(k); k = mix(vec3(l), k, this.sat);
      k = k.mul(mix(vec3(0.9, 0.98, 1.16), vec3(1.05, 1.0, 0.94), smoothstep(0.03, 0.75, l))); // cool shadow, warm light
      const e = screenUV.sub(0.5); k = k.mul(float(1).sub(dot(e, e).mul(0.42)));
      k = mix(k, this.flashCol, this.flash);
      return vec4(max(k, 0), 1);
    })(), THREE.NeutralToneMapping, THREE.SRGBColorSpace));
    const dabs = q.paint ? light(paint(read, q.paint, q.paintR)) : read(screenUV); this.finish = grade(dabs);
    if (q.dof) { // while the door opens the blur sits between brush and grade
      this.dabs = quad.material(vec4(pack(dabs), 1)); this.back = quad.material(vec4(unpack(texture(buf.packed.texture, screenUV).rgb), 1)); this.grade = grade(read(screenUV));
      this.dof = new Dof(buf, perspectiveDepthToViewZ(depth.sample(screenUV).r, reference('near', 'float', camera), reference('far', 'float', camera)), this.focus, 5, this.bokeh, quad);
    }
    // --- anti-aliasing, straight to the canvas
    const done = texture(buf.packed.texture); let aa;
    if (q.smaa) {
      aa = this.aa = smaa(done); for (const k of ['Edges', 'Weights', 'Blend']) aa['_renderTarget' + k].dispose(); // it borrows the shared buffers
      for (const m of [aa._materialEdges, aa._materialWeights]) m.depthTest = m.depthWrite = false;
      aa._edgesTextureUniform.value = buf.scene.texture; aa._weightsTextureUniform.value = buf.mask.texture; aa._textureNode = blend(done, texture(buf.mask.texture), aa._invSize);
      aa.updateBefore = () => { aa._invSize.value.set(1 / buf.scene.width, 1 / buf.scene.height); quad.draw(aa._materialEdges, buf.scene); quad.draw(aa._materialWeights, buf.mask); };
      this.effects.push(aa);
    } else aa = fxaa(done);
    for (const t of this.effects) t.updateBeforeType = THREE.NodeUpdateType.RENDER; // their targets are reused within the frame, so they must run on every draw
    const grain = n3(vec3(screenCoordinate.xy.div(190), 0.37)).b.sub(0.5).mul(0.012);
    this.final = new THREE.RenderPipeline(renderer, vec4(aa.rgb.add(grain), 1)); this.final.outputColorTransform = false;
  }
  keepDoorView() { this.quad.draw(this.keep, this.buf.packed); }
  render(day) {
    const { buf, quad } = this; this.day.value = day ? 1 : 0;
    this.bloom.strength.value = day ? 0.22 : 0.5; this.bloom.threshold.value = day ? 1.05 : 0.7; this.sat.value = day ? 1.17 : 1.12; day ? this.flashCol.value.set(1.5, 1.32, 1.02) : this.flashCol.value.set(1.05, 1.15, 1.5);
    if (day) this.shade?.render();
    if (this.dof && day && this.bokeh.value > 0.02) {
      quad.draw(this.dabs, buf.packed); quad.draw(this.back, buf.scene); this.dof.render(); this.day.value = 0; quad.draw(this.grade, buf.packed);
    } else { this.dof?.release(); quad.draw(this.finish, buf.packed); }
    this.final.render();
  }
}
