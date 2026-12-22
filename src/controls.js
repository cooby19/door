import * as THREE from 'three/webgpu';
export class Controls {
  constructor(dom, ui) {
    this.dom = dom; this.k = {}; this.yaw = 0; this.pitch = 0; this.ty = 0; this.tp = 0; this.stick = new THREE.Vector2(); this.enabled = false; this.onUse = () => {};
    this.touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    addEventListener('keydown', (e) => { if (!this.enabled) return; if (e.metaKey || e.ctrlKey) { this.k = {}; return; } this.k[e.code] = true; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if ((e.code === 'KeyE' || e.code === 'Space') && !e.repeat) this.onUse(); });
    addEventListener('keyup', (e) => (this.k[e.code] = false)); addEventListener('blur', () => (this.k = {}));
    const look = (dx, dy, s) => { this.ty -= dx * s; this.tp = THREE.MathUtils.clamp(this.tp - dy * s, -1.35, 1.35); };
    let drag = null, moved = 0;
    dom.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'touch') { this.touch = true; if (e.clientX < innerWidth * 0.42 && !this.sid) { this.sid = e.pointerId; this.st = performance.now(); this.sx = e.clientX; this.sy = e.clientY; ui.stick(e.clientX, e.clientY, 0, 0, true); return; } }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; moved = 0;
      if (e.pointerType === 'mouse') { if (document.pointerLockElement === dom) this.onUse(); else dom.requestPointerLock?.()?.catch?.(() => {}); }
    });
    addEventListener('pointermove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === dom) return look(e.movementX, e.movementY, 0.0021);
      if (e.pointerId === this.sid) { let x = (e.clientX - this.sx) / 56, y = (e.clientY - this.sy) / 56; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick.set(x, y); ui.stick(this.sx, this.sy, x * 40, y * 40, true); return; }
      if (drag && drag.id === e.pointerId) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy); look(dx, dy, e.pointerType === 'touch' ? 0.0052 : 0.0034); drag.x = e.clientX; drag.y = e.clientY; }
    });
    const up = (e) => { if (e.pointerId === this.sid) { if (e.type === 'pointerup' && performance.now() - this.st < 260 && Math.hypot(e.clientX - this.sx, e.clientY - this.sy) < 8) this.onUse(); this.sid = null; this.stick.set(0, 0); ui.stick(0, 0, 0, 0, false); } else if (drag && drag.id === e.pointerId) { if (moved < 8 && e.pointerType === 'touch') this.onUse(); drag = null; } };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  face(yaw, pitch) { this.yaw = this.ty = yaw; this.pitch = this.tp = pitch; }
  read(dt) {
    const s = 1 - Math.exp(-dt * 22); this.yaw += (this.ty - this.yaw) * s; this.pitch += (this.tp - this.pitch) * s; const k = this.k;
    let x = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.stick.x, z = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0) + this.stick.y; const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; }
    const c = Math.cos(this.yaw), n = Math.sin(this.yaw); return { x: x * c + z * n, z: -x * n + z * c, run: !!(k.ShiftLeft || k.ShiftRight) };
  }
}
