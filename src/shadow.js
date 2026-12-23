// Shadow maps that cover the casters and nothing else, stored as 16-bit depth.
import * as THREE from 'three/webgpu';
import { shadow } from 'three/tsl';

// density: texels per metre. poses: functions that put moving casters into each position they can take.
export function fitShadow(light, scene, density, poses = [() => {}]) {
  const node = shadow(light), setup = node.setupRenderTarget;
  node.setupRenderTarget = function (...a) { const r = setup.apply(this, a); r.depthTexture.type = THREE.UnsignedShortType; return r; };
  light.shadow.shadowNode = node;
  light.updateMatrixWorld(); light.target.updateMatrixWorld(); light.shadow.updateMatrices(light);
  const cam = light.shadow.camera, box = new THREE.Box3(), v = new THREE.Vector3(), m = new THREE.Matrix4();
  for (const pose of poses) {
    pose(); scene.updateMatrixWorld(true);
    scene.traverse((o) => { if (!o.isMesh || !o.castShadow) return; const p = o.geometry.attributes.position; m.multiplyMatrices(cam.matrixWorldInverse, o.matrixWorld); for (let i = 0; i < p.count; i++) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(m)); });
  }
  box.expandByScalar(0.15 + light.shadow.radius / density); // swaying leaves and the soft edge
  const { min, max } = box; Object.assign(cam, { left: min.x, right: max.x, bottom: min.y, top: max.y }); cam.updateProjectionMatrix();
  light.shadow.mapSize.set(Math.ceil((max.x - min.x) * density), Math.ceil((max.y - min.y) * density));
}
