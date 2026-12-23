// Depth of field for the moment the door opens. Same look as three's DepthOfFieldNode, but it borrows the shared buffers,
// blends straight into the scene image, and gives its own half-size targets back as soon as the blur has faded.
import * as THREE from 'three/webgpu';
import { Fn, Loop, uniform, uniformArray, texture, uv, vec2, vec3, vec4, float, step, smoothstep, max, min, mix } from 'three/tsl';

const kernel = (keep) => Array.from({ length: 80 }, (_, i) => i).filter(keep).map((i) => new THREE.Vector2(Math.cos(i * 2.39996323), Math.sin(i * 2.39996323)).multiplyScalar(Math.sqrt(i / 80)));

export class Dof {
  constructor(buf, viewZ, focus, range, bokeh, quad) {
    this.buf = buf; this.quad = quad; this.px = uniform(new THREE.Vector2()); const px = this.px;
    const half = (name, o) => { const t = new THREE.RenderTarget(1, 1, { depthBuffer: false, ...o }); t.texture.name = 'Focus / ' + name; return t; };
    const hdr = { type: THREE.HalfFloatType };
    this.edge = half('Near mask', { format: THREE.RedFormat }); this.tmp = half('Blur', hdr); this.near = half('Near', hdr); this.far = half('Far', hdr);
    const scene = texture(buf.scene.texture), mask = texture(buf.mask.texture), p64 = uniformArray(kernel((i) => i % 5)), p16 = uniformArray(kernel((i) => i % 5 === 0));
    // how far out of focus: x in front of the focus distance, y behind it
    this.coc = quad.material((() => { const d = viewZ.negate().sub(focus), c = smoothstep(0, range, d.abs()); return vec4(step(d, 0).mul(c), step(0, d).mul(c), 0, 1); })());
    // soften the near mask so blurred foreground edges melt into the background
    this.soften = quad.material(Fn(() => { const s = float(0).toVar(); for (const [x, y, w] of [[0, 0, 4], [1, 0, 2], [-1, 0, 2], [0, 1, 2], [0, -1, 2], [1, 1, 1], [-1, 1, 1], [1, -1, 1], [-1, -1, 1]]) s.addAssign(mask.sample(uv().add(px.mul(vec2(x, y).mul(2.5)))).r.mul(w / 16)); return vec4(s, 0, 0, 1); })());
    const blur = (c) => quad.material(Fn(() => { const a = vec3(0).toVar(), k = c.toVar(), s = px.mul(bokeh).mul(k).toVar(); Loop(64, ({ i }) => { a.addAssign(scene.sample(uv().add(s.mul(p64.element(i)))).level(0).rgb); }); return vec4(a.div(64), k); })());
    this.blurNear = blur(texture(this.edge.texture, uv()).r); this.blurFar = blur(mask.sample(uv()).g);
    const tmp = texture(this.tmp.texture);
    this.spread = quad.material(Fn(() => { const c = tmp.sample(uv()).toVar(), m = c.rgb.toVar(), s = px.mul(bokeh).mul(c.a).toVar(); Loop(16, ({ i }) => { m.assign(max(m, tmp.sample(uv().add(s.mul(p16.element(i)))).level(0).rgb)); }); return vec4(m, c.a); })());
    // far over sharp, near over both, the whole effect faded in by k: written as one premultiplied layer
    this.mix = quad.material(Fn(() => {
      const n = texture(this.near.texture, uv()).toVar(), f = texture(this.far.texture, uv()).toVar(), bn = min(n.a, 0.5).mul(2), bf = min(f.a, 0.5).mul(2), k = smoothstep(0.02, 0.5, bokeh);
      return vec4(mix(f.rgb.mul(bf), n.rgb, bn).mul(k), k.mul(bf.oneMinus().mul(bn.oneMinus()).oneMinus()));
    })());
    Object.assign(this.mix, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
  }
  size(w, h) { for (const t of [this.edge, this.tmp, this.near, this.far]) t.setSize(w, h); }
  release() { this.size(1, 1); }
  render() {
    const { buf, quad } = this, { width: w, height: h } = buf.scene; this.px.value.set(1 / w, 1 / h); this.size(Math.round(w / 2), Math.round(h / 2));
    quad.draw(this.coc, buf.mask); quad.draw(this.soften, this.edge);
    quad.draw(this.blurNear, this.tmp); quad.draw(this.spread, this.near);
    quad.draw(this.blurFar, this.tmp); quad.draw(this.spread, this.far);
    quad.draw(this.mix, buf.scene, false);
  }
}
