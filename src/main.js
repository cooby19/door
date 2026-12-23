import * as THREE from 'three/webgpu';
import { fog, rangeFogFactor, uniform } from 'three/tsl';
import { World, uTime, C, noiseReady } from './style.js';
import { DaySky, SUN } from './sky.js';
import { Water } from './water.js';
import { Door, HW, SILL } from './door.js';
import { buildRuins } from './ruins.js';
import { buildMeadow, ground } from './meadow.js';
import { Buffers } from './buffers.js';
import { Post } from './post.js';
import { fitShadow } from './shadow.js';
import { AutoScale } from './autoscale.js';
import { Controls } from './controls.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s), args = new URLSearchParams(location.search);
const mobile = matchMedia('(pointer: coarse)').matches;
const Q = {
  ultra: { dpr: 2, min: 0.75, shadow: 46, reflect: 1, rings: 28, cloudW: 5120, cloudTiles: 160, cloudSteps: 220, cloudPeriod: 4, aoTurns: 2, aoSteps: 4, beamSteps: 12, paint: 0.6, paintR: 2, dof: true, smaa: true, grass: 170000, flowers: 1500, motes: 420 },
  high: { dpr: 1.5, min: 0.6, shadow: 35, reflect: 0.6, rings: 20, cloudW: 4096, cloudTiles: 144, cloudSteps: 180, cloudPeriod: 4, aoTurns: 2, aoSteps: 4, beamSteps: 12, paint: 0.5, paintR: 2, dof: true, smaa: true, bloomHalf: true, grass: 95000, flowers: 1000, motes: 280 },
  smooth: { dpr: 1, min: 0.6, shadow: 18, reflect: 0.4, rings: 10, cloudW: 2048, cloudTiles: 96, cloudSteps: 130, cloudPeriod: 6, paint: 0, dof: false, smaa: false, bloomHalf: true, grass: 26000, flowers: 420, motes: 120 },
};
let level = args.get('q') || localStorage.getItem('glasshouse-q') || (mobile ? 'smooth' : 'high'); if (!Q[level]) level = 'high';
const q = Q[level]; if (mobile && level === 'smooth') q.dpr = 1.5;
const calm = matchMedia('(prefers-reduced-motion: reduce)'); // read live, so changing the system setting takes effect at once
// Changing the quality rebuilds everything, so the page reloads; whoever is already inside comes back to the same spot.
const KEEP = 'glasshouse-resume', kept = JSON.parse(sessionStorage.getItem(KEEP)); sessionStorage.removeItem(KEEP); let keep = () => kept; const save = () => { const k = keep(); if (k) sessionStorage.setItem(KEEP, JSON.stringify(k)); };
if (kept) $('#start').textContent = '繼續';
const ui = { stick(x, y, dx, dy, on) { const e = $('#stick'); e.classList.toggle('on', on); if (on) { e.style.left = x + 'px'; e.style.top = y + 'px'; e.firstElementChild.style.transform = `translate(${dx}px,${dy}px)`; } } };
document.querySelectorAll('[data-q]').forEach((b) => { b.classList.toggle('sel', b.dataset.q === level); b.onclick = () => { if (b.dataset.q === level) return; localStorage.setItem('glasshouse-q', b.dataset.q); save(); const u = new URL(location); u.searchParams.delete('q'); location.replace(u); }; });

// The GPU can go away at any time: a driver crash or update, sleep, a phone reclaiming memory. Everything built on it is gone
// then, so the menu comes up and offers to load again, back at the same spot.
let lost = false, halt = () => {};
const onLost = () => {
  if (lost) return; lost = true; halt(); $('#load').classList.add('done'); $('#lost').textContent = '顯示卡的連線中斷，畫面已經停住。重新載入後會回到原本的位置；如果一直發生，可以改用較低的畫質。';
  const b = $('#start'); b.textContent = '重新載入'; b.disabled = false; b.onclick = () => { save(); location.reload(); }; b.focus();
};

async function boot() {
  const renderer = new THREE.WebGPURenderer({ antialias: false, depth: false, forceWebGL: args.has('webgl'), powerPreference: 'high-performance' });
  const report = renderer.onDeviceLost; renderer.onDeviceLost = (info) => { report.call(renderer, info); renderer.setAnimationLoop(null); onLost(); };
  await renderer.init(); const gpu = !!renderer.backend.isWebGPUBackend; $('#backend').textContent = gpu ? 'WebGPU' : 'WebGL 2';
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; $('#view').append(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.04, 1400), A = new World(), B = new World(), uOpen = uniform(0);
  const buf = new Buffers(renderer, q);
  const bar = (v) => ($('#bar').style.width = v * 100 + '%'), breathe = () => new Promise((r) => setTimeout(r)); bar(0.05); await breathe();

  A.scene.fogNode = fog(C('#a9d3df'), rangeFogFactor(30, 330)); B.scene.fogNode = fog(C('#7a72b8').mul(0.6), rangeFogFactor(40, 420));
  const sun = new THREE.DirectionalLight('#ffe0ae', 5.6); sun.position.copy(SUN).multiplyScalar(95); sun.target.position.set(1, 0, -14); sun.position.add(sun.target.position); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { near: 5, far: 190 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3; A.scene.add(sun, sun.target, new THREE.HemisphereLight('#8fc0ff', '#7f9c96', 2.0));
  const lampA = new THREE.PointLight('#ffce8c', 0, 14, 1.6); lampA.position.set(0, 1.5, 0.7); A.scene.add(lampA); const lampB = new THREE.PointLight('#cfeaff', 0, 14, 1.6); lampB.position.set(0, 1.6, -0.9); B.scene.add(lampB);

  const sky = new DaySky(renderer, A, q); const ruins = buildRuins(A, q); bar(0.2); await breathe();
  const water = new Water(renderer, A, buf, q); const doorA = new Door(A, { uOpen, view: buf.door }), doorB = new Door(B, { night: true, uOpen, view: buf.door }); bar(0.3); await breathe();
  const { light: moon } = buildMeadow(B, q), swing = [1, 0.75, 0.5, 0.25, 0].map((k) => () => { doorA.setOpen(k); doorB.setOpen(k); });
  fitShadow(sun, A.scene, q.shadow, swing); fitShadow(moon, B.scene, 113, swing); bar(0.38); await noiseReady; await breathe(); await sky.bakeAll((k) => bar(0.38 + k * 0.37));

  const post = new Post(renderer, buf, camera, sun, q), ctl = new Controls(renderer.domElement, ui), snd = new Sound();
  const pos = new THREE.Vector3(-1.9, 1.5, 12.2); let inB = false, open = 0, opening = false, target = 0, phase = 0, flash = 0, bob = 0, eye = 1.5, vel = new THREE.Vector2(), scale = 1, started = false, paused = false, redraw = 0; // frames still to draw while paused
  camera.rotation.order = 'YXZ'; ctl.face(-0.2, 0.1);
  const resize = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, q.dpr) * scale); renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 68 : 52; camera.updateProjectionMatrix(); const d = renderer.getDrawingBufferSize(new THREE.Vector2()); buf.resize(d.x, d.y); redraw = 1; };
  addEventListener('resize', resize); resize();

  const floorY = (x, z) => { const d = Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * 0.7071), s = (outer, inner) => 1 - THREE.MathUtils.smoothstep(d, inner, outer); if (inB) return Math.max(ground(x, z), 0.1 + 0.04 * s(1.4, 1.2)); return -0.2 + 0.26 * s(1.95, 1.7) + 0.08 * s(1.42, 1.26); };
  const collide = (p) => {
    const R = 0.3, push = (cx, cz, hx, hz, ry = 0) => { const c = Math.cos(ry), s = Math.sin(ry), dx = p.x - cx, dz = p.z - cz; let lx = dx * c - dz * s, lz = dx * s + dz * c; const ox = hx + R - Math.abs(lx), oz = hz + R - Math.abs(lz); if (ox <= 0 || oz <= 0) return; if (ox < oz) lx += Math.sign(lx || 1) * ox; else lz += Math.sign(lz || 1) * oz; p.x = cx + lx * c + lz * s; p.z = cz - lx * s + lz * c; };
    const circ = (x, z, r) => { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), m = r + R; if (d < m && d > 1e-4) { p.x = x + (dx / d) * m; p.z = z + (dz / d) * m; } };
    for (const s of [-1, 1]) circ(s * (HW + 0.3), 0, 0.14); for (const s of [-1, 1]) push(s * (HW + 0.95), 0, 0.55, 0.12);
    if (open < 0.75) push(0, 0, HW, 0.04);
    if (open > 0.02) { const t = uOpen.value * 1.92; push(-0.708 + 0.708 * Math.cos(t), 0.03 + 0.708 * Math.sin(t), 0.7, 0.04, -t); }
    if (!inB) { for (const s of ruins.solids) s.r ? circ(s.x, s.z, s.r) : push(s.x, s.z, s.hx, s.hz, s.ry); p.x = THREE.MathUtils.clamp(p.x, -11.5, 19.5); p.z = THREE.MathUtils.clamp(p.z, -41, 21); }
    else { const d = Math.hypot(p.x, p.z); if (d > 46) { p.x *= 46 / d; p.z *= 46 / d; } }
  };
  const near = () => Math.hypot(pos.x, pos.z) < 3.3 && Math.cos(ctl.yaw - Math.atan2(pos.x, pos.z)) > 0.55;
  const use = () => { if (open > 0.02 || target) return; if (!near()) return; target = 1; opening = true; snd.door(); snd.glow(0.8); $('#hint').classList.remove('on'); };
  ctl.onUse = use; $('#use').onclick = use;
  function step(dt) {
    uTime.value += dt; const i = ctl.read(dt), sp = i.run ? 4.4 : inB ? 2.5 : 2.15, a = 1 - Math.exp(-dt * 8); vel.x += (i.x * sp - vel.x) * a; vel.y += (i.z * sp - vel.y) * a;
    if (target && open < 0.55 && pos.z > 0 && Math.hypot(pos.x, pos.z) < 1.9) vel.y += dt * 9; // step back from the swinging leaf
    const pz = pos.z, px = pos.x, n = { x: pos.x + vel.x * dt, z: pos.z + vel.y * dt }; collide(n);
    if (Math.sign(pz) !== Math.sign(n.z) && Math.abs(n.x) < HW + 0.05 && open > 0.5) { inB = !inB; flash = calm.matches ? 0 : 0.55; snd.world(inB); }
    pos.x = n.x; pos.z = n.z || 1e-4; const moved = Math.hypot(pos.x - px, pos.z - pz); const fy = floorY(pos.x, pos.z); eye += (fy + 1.7 - eye) * (1 - Math.exp(-dt * 10)); bob += (Math.min(1, moved / dt / 2) - bob) * a;
    const L = i.run ? 0.95 : 0.72; const was = Math.floor(phase); phase += moved / L; if (Math.floor(phase) > was) { const wet = !inB && fy < -0.03, side = Math.floor(phase) % 2 ? 1 : -1; snd.step(wet ? 'water' : !inB || Math.hypot(pos.x, pos.z) < 1.6 ? 'stone' : 'grass', i.run); if (wet) { const c = Math.cos(ctl.yaw), s = Math.sin(ctl.yaw), d = moved || 1; water.ring(pos.x + c * 0.13 * side + ((pos.x - px) / d) * 0.6, pos.z - s * 0.13 * side + ((pos.z - pz) / d) * 0.6, i.run ? 0.6 : 0.42); } }
    if (Math.random() < dt * 0.22) water.ring((Math.random() - 0.5) * 16, Math.random() * 14 - 2, 0.14);
    const sway = calm.matches ? 0 : bob; camera.position.set(pos.x, eye + Math.sin(phase * Math.PI * 2) * 0.018 * sway, pos.z); camera.rotation.set(ctl.pitch, ctl.yaw, Math.sin(phase * Math.PI) * 0.0022 * sway);
    if (open < target) { open = Math.min(target, open + dt / 3.4); if (open >= 1) opening = false; } const e = open < 0.5 ? 4 * open ** 3 : 1 - (-2 * open + 2) ** 3 / 2; uOpen.value = e; water.open.value = e; doorA.setOpen(e); doorB.setOpen(e); lampA.intensity = e * 4.5; lampB.intensity = e * 3; post.glow.value = Math.sin(e * Math.PI) * 0.9;
    const dofT = target && !inB ? (open < 1 ? 1 : THREE.MathUtils.clamp(1 - (doorT += dt) / 1.6, 0, 1)) : 0; post.bokeh.value += (dofT * 1.6 - post.bokeh.value) * Math.min(1, dt * 3); post.focus.value = Math.max(0.6, Math.hypot(pos.x, pos.z));
    flash = Math.max(0, flash - dt * 1.1); post.flash.value = flash * flash; sun.shadow.autoUpdate = false; if (open !== lastOpen && (++shadowTick % 3 === 0 || open >= 1 || lastOpen < 0)) { sun.shadow.needsUpdate = true; lastOpen = open; }
    $('#hint').classList.toggle('on', ctl.enabled && !target && near()); 
  }
  let doorT = 0, shadowTick = 0, lastOpen = -1, dayVisible = true; const m = new THREE.Vector3();
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), doorBox = new THREE.Box3(new THREE.Vector3(-HW, 0, -0.15), new THREE.Vector3(HW, 2.8, 0.15));
  const doorSeen = () => Math.hypot(pos.x, pos.z) < 0.9 || frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem).intersectsBox(doorBox);
  // where the doorway is on screen, or null when it may fill it
  const corner = new THREE.Vector4(), doorway = () => {
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); const r = [1, 1, 0, 0];
    for (const x of [-HW, HW]) for (const y of [0, 2.8]) for (const z of [-0.11, 0.11]) { corner.set(x, y, z, 1).applyMatrix4(pv); if (corner.w < 0.06) return null; const u = 0.5 + corner.x / corner.w / 2, v = 0.5 - corner.y / corner.w / 2; r[0] = Math.min(r[0], u); r[1] = Math.min(r[1], v); r[2] = Math.max(r[2], u); r[3] = Math.max(r[3], v); }
    const c = r.map((k) => THREE.MathUtils.clamp(k, 0, 1)); return c[2] > c[0] && c[3] > c[1] ? c : null;
  };
  function draw(force) {
    camera.updateMatrixWorld(); water.settle(); const side = camera.position.z >= 0 ? 1 : -1; doorA.setSide(side); doorB.setSide(side); const main = inB ? B : A, other = inB ? A : B; A.clip.value = inB ? side : 0; B.clip.value = inB ? 0 : side;
    const see = force || (open > 0.002 && m.set(0, 1.4, 0).project(camera) && doorSeen()); dayVisible = !inB || !!see; const part = see ? doorway() : null;
    if (!inB || see) { doorA.portal.visible = open > 0.002 || !!force; water.renderReflection(camera, inB ? part : null); }
    const view = (w) => { renderer.setRenderTarget(buf.scene); renderer.render(w.scene, camera); renderer.setRenderTarget(null); };
    if (see) { const d = main === A ? doorB : doorA; d.portal.visible = false; buf.limit(part); view(other); post.keepDoorView(); buf.limit(null); }
    (main === A ? doorA : doorB).portal.visible = open > 0.002 || !!force; view(main); post.render(!inB);
  }
  // compile every path once so that nothing hitches when the door opens
  step(0.001); bar(0.8); await breathe(); draw(true); bar(0.88); await breathe(); post.bokeh.value = 1; draw(true); post.bokeh.value = 0; await breathe(); inB = true; draw(true); inB = false; sun.shadow.needsUpdate = true; draw(true); bar(1);
  if (kept) { pos.x = kept.x; pos.z = kept.z; inB = kept.inB; open = kept.open; target = kept.target; doorT = kept.doorT; snd.on = kept.sound; ctl.face(kept.yaw, kept.pitch); eye = floorY(pos.x, pos.z) + 1.7; step(0.001); started = paused = true; redraw = 3; }
  keep = () => started && { x: pos.x, z: pos.z, inB, open, target, doorT, sound: snd.on, yaw: ctl.yaw, pitch: ctl.pitch };

  if (lost) return;
  const stat = { ms: 16, fps: 60, frames: 0 }; const auto = new AutoScale(renderer, q.min); let last = performance.now(), manual = false, shown = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now(), raw = now - last; last = now; if (manual) return;
    if (paused) { if (redraw > 0) { redraw--; draw(); } return; } // the last picture stays up
    const to = auto.frame(raw); if (to && !args.has('fixed')) { scale = to; resize(); } stat.fps = auto.fps; if ((shown += raw) > 1000) { shown = 0; $('#fps').textContent = Math.round(stat.fps); }
    const dt = Math.min(0.05, raw / 1000); step(Math.max(dt, 0.0001)); auto.begin(); if (dayVisible) sky.update(dt); draw(); auto.end(); stat.frames++;
  });
  $('#load').classList.add('done'); $('#start').disabled = false;
  // --- start, pause and sound
  const canvas = renderer.domElement, locked = () => document.pointerLockElement === canvas, lock = () => canvas.requestPointerLock?.();
  const go = (e) => {
    if (e?.pointerType === 'mouse') ctl.touch = false; else if (e?.pointerType === 'touch') ctl.touch = true;
    $('#intro').classList.add('gone'); $('#hud').classList.add('on'); $('#start').blur(); document.body.classList.toggle('touch', ctl.touch);
    ctl.enabled = started = true; paused = false; snd.start(); snd.world(inB); if (target) snd.glow(0.8);
    // browsers refuse the mouse for about a second after Esc has released it, so ask once more
    if (!ctl.touch) lock()?.catch?.(() => setTimeout(() => { if (ctl.enabled && !locked()) lock()?.catch?.(() => {}); }, 1300));
  };
  const pause = () => {
    if (!ctl.enabled) return; ctl.enabled = false; ctl.k = {}; paused = true; snd.pause(); if (locked()) document.exitPointerLock();
    $('#start').textContent = '繼續'; $('#intro').classList.remove('gone'); $('#hud').classList.remove('on'); $('#start').focus();
  };
  halt = pause;
  const sound = () => document.querySelectorAll('.mute i').forEach((i) => (i.textContent = snd.on ? '開' : '關')), mute = () => { snd.mute(); sound(); }; sound();
  $('#start').onclick = go; $('#menu').onclick = pause; document.querySelectorAll('.mute').forEach((b) => (b.onclick = mute));
  document.addEventListener('pointerlockchange', () => { if (!locked()) pause(); else if (!ctl.enabled) document.exitPointerLock(); }); // Esc while the mouse is held only shows up here
  addEventListener('keydown', (e) => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape') pause(); else if (e.code === 'KeyM') mute(); });
  if (args.has('debug')) window.__dbg = { THREE, sky, A, B, sun, pos, ctl, stat, renderer, camera, water, post, buf, auto, uTime, go, use, setScale(k) { scale = k; resize(); }, get inB() { return inB; }, get open() { return open; }, get scale() { return scale; }, get paused() { return paused; }, snd, pause, step, draw, freeze(v) { manual = v; }, face: (y, p = 0) => ctl.face(y, p), put(x, z) { pos.x = x; pos.z = z; } };
}
boot().catch((e) => { console.error(e); if (lost) return; $('#err').textContent = '無法啟動 3D 場景：' + e.message; $('#err').classList.add('on'); });
