import * as THREE from 'three/webgpu';
import { pass, uniform, vec2, vec3, vec4, float, mix, smoothstep, dot, screenUV, renderOutput, Fn, convertToTexture, Loop, screenSize, max, min, luminance, hash, screenCoordinate, abs } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { n3, C } from './style.js';

// Four-sector Kuwahara: flattens micro detail into brush dabs while keeping edges crisp.
const paint = (tex, amount, R) => Fn(() => {
  const px = vec2(1).div(screenSize), u = screenUV, best = vec3(0).toVar(), low = float(1e5).toVar(), n = (R + 1) * (R + 1);
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const m = vec3(0).toVar(), s = float(0).toVar();
    for (let i = 0; i <= R; i++) for (let j = 0; j <= R; j++) { const c = tex.sample(u.add(px.mul(vec2(i * sx, j * sy)))).rgb.min(8), l = luminance(c); m.addAssign(c); s.addAssign(l.mul(l)); }
    const a = m.div(n), l = luminance(a), v = s.div(n).sub(l.mul(l)).div(l.mul(l).add(0.02));
    best.assign(mix(best, a, v.lessThan(low).select(1, 0))); low.assign(min(low, v));
  }
  return vec4(mix(tex.sample(u).rgb, best, amount), 1);
})();

export class Post {
  constructor(renderer, sceneA, sceneB, camera, sun, q) {
    this.r = renderer; this.focus = uniform(6); this.bokeh = uniform(0); this.glow = uniform(0); this.flash = uniform(0); this.pipes = {};
    const mk = (scene, day, withDof) => {
      const sp = pass(scene, camera, { samples: 0 }), color = sp.getTextureNode(), depth = sp.getTextureNode('depth'), z = sp.getViewZNode();
      let c = color.rgb;
      if (q.ao && day) { const a = ao(depth, null, camera); a.resolutionScale = q.aoScale; a.radius.value = 0.55; a.samples.value = q.aoSamples; a.thickness.value = 1; const t = a.getTextureNode(), px = vec2(1.5).div(screenSize.mul(q.aoScale)); const k = t.sample(screenUV).r.mul(2).add(t.sample(screenUV.add(px)).r).add(t.sample(screenUV.sub(px)).r).add(t.sample(screenUV.add(px.mul(vec2(1, -1)))).r).add(t.sample(screenUV.add(px.mul(vec2(-1, 1)))).r).div(6); c = c.mul(mix(vec3(0.42, 0.48, 0.72), vec3(1), smoothstep(0.1, 0.95, k))); }
      if (q.godrays && day) { const g = godrays(depth, camera, sun); g.density.value = 0.35; g.maxDensity.value = 0.32; g.distanceAttenuation.value = 1; g.raymarchSteps.value = q.godraySteps; const t = g.getTextureNode(), px = vec2(2.5).div(screenSize); const k = t.sample(screenUV.add(px)).r.add(t.sample(screenUV.sub(px)).r).add(t.sample(screenUV.add(px.mul(vec2(1, -1)))).r).add(t.sample(screenUV.add(px.mul(vec2(-1, 1)))).r).div(4); c = c.add(C('#ffdba6').mul(k).mul(0.16)); }
      let v = vec4(c, 1);
      if (q.paint) v = paint(convertToTexture(v), q.paint, q.paintR);
      if (withDof) { const sharp = convertToTexture(v), soft = dof(sharp, z, this.focus, 5, this.bokeh); v = mix(sharp, soft, smoothstep(0.02, 0.5, this.bokeh)); }
      const lin = convertToTexture(v), b = bloom(lin, day ? 0.22 : 0.5, 0.65, day ? 1.05 : 0.7); if (q.bloomHalf) b.setResolutionScale(0.25);
      const graded = Fn(() => {
        let k = lin.rgb.add(b.rgb.mul(this.glow.mul(1.2).add(1)));
        const l = luminance(k); k = mix(vec3(l), k, day ? 1.17 : 1.12);
        k = k.mul(mix(vec3(0.9, 0.98, 1.16), vec3(1.05, 1.0, 0.94), smoothstep(0.03, 0.75, l))); // cool shadow, warm light
        const e = screenUV.sub(0.5); k = k.mul(float(1).sub(dot(e, e).mul(0.42)));
        k = mix(k, day ? vec3(1.5, 1.32, 1.02) : vec3(1.05, 1.15, 1.5), this.flash);
        return vec4(max(k, 0), 1);
      })();
      const sdr = renderOutput(graded, THREE.NeutralToneMapping, THREE.SRGBColorSpace);
      const aa = q.smaa ? smaa(sdr) : fxaa(sdr);
      const grain = n3(vec3(screenCoordinate.xy.div(190), 0.37)).b.sub(0.5).mul(0.012);
      const p = new THREE.RenderPipeline(renderer, vec4(aa.rgb.add(grain), 1)); p.outputColorTransform = false; p.scenePass = sp; return p;
    };
    this.pipes.A = mk(sceneA, true, false); this.pipes.B = mk(sceneB, false, false);
    if (q.dof) this.pipes.Ad = mk(sceneA, true, true);
  }
  render(which) { (which === 'A' && this.bokeh.value > 0.02 && this.pipes.Ad ? this.pipes.Ad : this.pipes[which]).render(); }
  dispose() { for (const p of Object.values(this.pipes)) { p.scenePass.dispose?.(); p.dispose?.(); } }
}
