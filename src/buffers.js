// The few full-size images every pass takes turns using. Nothing else in the project may own a full-size target.
//   scene    linear HDR + depth: the door view, then the main view, then the anti-aliasing scratch
//   packed   10-bit: the door view while the main view is drawn, then the finished picture
//   mask     8-bit: focus masks while the door opens, then the anti-aliasing weights
//   reflect  the mirrored view; borrows the scene depth when it has the same size
import * as THREE from 'three/webgpu';
import { texture, screenUV, sqrt, max } from 'three/tsl';

// HDR colour squeezed into 10 bits, fine steps in the darks: e = s / (1 + s) with s = sqrt(c)
export const pack = (c) => { const s = sqrt(max(c, 0)); return s.div(s.add(1)); };
export const unpack = (e) => { const s = e.div(e.oneMinus().max(1e-3)); return s.mul(s); };

export class Buffers {
  constructor(renderer, q) {
    const gpu = !!renderer.backend.isWebGPUBackend, small = !gpu || renderer.hasFeature('rg11b10ufloat-renderable');
    // for soft or rippled content only: its coarse steps would show in a clear sky. (Set as an internal format because
    // three drops the alpha output for RGB targets, and glass needs it for blending.)
    this.hdrSmall = small ? { type: THREE.UnsignedByteType, internalFormat: gpu ? 'rg11b10ufloat' : 'R11F_G11F_B10F' } : { type: THREE.HalfFloatType };
    const mk = (name, o, tex) => { const t = new THREE.RenderTarget(4, 4, { depthBuffer: false, ...o }); Object.assign(t.texture, tex, { name }); return t; };
    this.scene = mk('Shared / Scene', { type: THREE.HalfFloatType, depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4) });
    this.packed = mk('Shared / Packed', {}, { internalFormat: gpu ? 'rgb10a2unorm' : 'RGB10_A2' });
    this.mask = q.smaa || q.dof ? mk('Shared / Mask', {}) : null;
    this.reflectScale = q.reflect;
    this.reflect = mk('Reflection', { depthBuffer: true, ...(q.reflect === 1 ? { depthTexture: this.scene.depthTexture } : {}) }, this.hdrSmall);
    this.depth = texture(this.scene.depthTexture);
    this.door = unpack(texture(this.packed.texture, screenUV).rgb); // what lies beyond the door, valid while the main view is drawn
  }
  // limit drawing into scene and packed to a part of the screen ([left, top, right, bottom], 0 to 1), or lift the limit
  limit(r) {
    for (const t of [this.scene, this.packed]) {
      t.scissorTest = !!r; if (!r) continue; const x = Math.max(0, Math.floor(r[0] * t.width) - 2), y = Math.max(0, Math.floor(r[1] * t.height) - 2);
      t.scissor.set(x, y, Math.min(t.width, Math.ceil(r[2] * t.width) + 2) - x, Math.min(t.height, Math.ceil(r[3] * t.height) + 2) - y);
    }
  }
  resize(w, h) {
    this.scene.setSize(w, h); this.packed.setSize(w, h); this.mask?.setSize(w, h);
    const s = this.reflectScale; this.reflect.setSize(Math.max(2, (w * s) | 0), Math.max(2, (h * s) | 0));
  }
}
