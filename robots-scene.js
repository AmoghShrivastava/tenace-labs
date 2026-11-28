import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.169.0/+esm";

/* ------------------------------------------------------------------ *
 * Tenace Labs — hero arena.
 * Three Unitree G1s (official model, joint-space IK) run a pass/shoot/
 * rebound drill while a Seeed reBot arm runs an IK pick-and-place loop. Camera flies between shots as the hero scrolls.
 * ------------------------------------------------------------------ */

const ADDONS = "https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/";
const canvas = document.querySelector(".robot-world");
const heroEl = document.querySelector(".hero");
if (!canvas) throw new Error("Robot scene canvas is missing");

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
function kf(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (t <= t1) return lerp(v0, v1, ease((t - t0) / (t1 - t0)));
  }
  return keys[keys.length - 1][1];
}

/* ---------------------------- renderer ---------------------------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (err) {
  document.documentElement.classList.add("no-webgl");
  throw err;
}
const BG = 0x050608;
renderer.setClearColor(BG, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.FogExp2(BG, 0.05);
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 90);

/* Reflections: a tiny procedural "studio" baked into a PMREM env map. */
(function buildEnvironment() {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(24, 12, 24), new THREE.MeshBasicMaterial({ color: 0x0a0c0f, side: THREE.BackSide }));
  room.position.y = 5;
  env.add(room);
  const panel = (w, h, color, k, pos, rot) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.rotation.set(...rot); env.add(m);
  };
  panel(10, 1.4, 0xffffff, 3.2, [0, 10.8, 0], [Math.PI / 2, 0, 0]);
  panel(6, 0.9, 0xfff0dc, 2.2, [-6, 9, -4], [Math.PI / 2, 0, 0]);
  panel(0.7, 7, 0x62e6ff, 1.6, [-11.9, 4, 0], [0, Math.PI / 2, 0]);
  panel(0.7, 7, 0xff5a1f, 1.4, [11.9, 4, 3], [0, -Math.PI / 2, 0]);
  panel(12, 2.5, 0xffffff, 0.45, [0, 3, -11.9], [0, 0, 0]);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.035).texture;
  scene.environmentIntensity = 0.55;
  pm.dispose();
})();

/* ---------------------------- materials --------------------------- */
const std = (o) => new THREE.MeshStandardMaterial(o);
const glow = (hex, k = 4, extra = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false, ...extra });
const M = {
  graphite: std({ color: 0x1b1e22, metalness: 0.55, roughness: 0.36 }),
  carbon: std({ color: 0x2c3036, metalness: 0.35, roughness: 0.5 }),
  visor: std({ color: 0x07080a, metalness: 0.6, roughness: 0.12 }),
  alu: std({ color: 0xb4b9c0, metalness: 0.95, roughness: 0.24 }),
  shell: std({ color: 0xcfcec8, metalness: 0.05, roughness: 0.3 }),
  orange: std({ color: 0xff5a1f, metalness: 0.2, roughness: 0.34, emissive: 0xff3a00, emissiveIntensity: 0.25 }),
  rubber: std({ color: 0x101214, metalness: 0, roughness: 0.85 }),
  cubeCyan: std({ color: 0x62e6ff, metalness: 0.1, roughness: 0.3, emissive: 0x0d8fb0, emissiveIntensity: 0.55 }),
  glowCyan: glow(0x62e6ff, 4),
  glowOrange: glow(0xff6a2a, 4),
  glowWhite: glow(0xffffff, 2.4),
};

function add(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.rotation.set(...rot);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function rbox(w, h, d, r = 0.02) {
  const b = Math.min(r, w * 0.25, h * 0.25, d * 0.25);
  const sw = w - 2 * b, sh = h - 2 * b, cr = Math.min(b, sw * 0.3, sh * 0.3);
  const s = new THREE.Shape(), x = -sw / 2, y = -sh / 2;
  s.moveTo(x + cr, y); s.lineTo(x + sw - cr, y); s.quadraticCurveTo(x + sw, y, x + sw, y + cr);
  s.lineTo(x + sw, y + sh - cr); s.quadraticCurveTo(x + sw, y + sh, x + sw - cr, y + sh);
  s.lineTo(x + cr, y + sh); s.quadraticCurveTo(x, y + sh, x, y + sh - cr);
  s.lineTo(x, y + cr); s.quadraticCurveTo(x, y, x + cr, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 5 });
  g.center();
  return g;
}
const cylX = (r, h, seg = 24) => new THREE.CylinderGeometry(r, r, h, seg).rotateZ(Math.PI / 2);
const cylZ = (r, h, seg = 24) => new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2);
const capsuleY = (r, len) => new THREE.CapsuleGeometry(r, len, 6, 16);
const capsuleX = (r, len) => new THREE.CapsuleGeometry(r, len, 6, 16).rotateZ(-Math.PI / 2);

/* ------------------------------ court ----------------------------- */
const RIM = V(0, 2.75, -3.4);
const BR = 0.12; // ball radius
const G = 9.81;

(function buildCourt() {
  const S = 2048, SPAN = 26, CX = 0, CZ = 2;
  const c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d");
  const px = (x) => ((x - (CX - SPAN / 2)) / SPAN) * S;
  const pz = (z) => ((z - (CZ - SPAN / 2)) / SPAN) * S;
  const m = S / SPAN;
  g.fillStyle = "#0b0d10"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < SPAN / 0.18; i++) { // floor boards
    g.fillStyle = `rgba(255,255,255,${0.008 + ((i * 37) % 7) * 0.0025})`;
    g.fillRect(i * 0.18 * m, 0, 0.18 * m - 1, S);
  }
  g.strokeStyle = "rgba(255,255,255,0.035)"; g.lineWidth = 1;
  for (let i = 0; i <= SPAN; i++) { g.beginPath(); g.moveTo(i * m, 0); g.lineTo(i * m, S); g.stroke(); g.beginPath(); g.moveTo(0, i * m); g.lineTo(S, i * m); g.stroke(); }
  const base = RIM.z - 1.575, ftLine = base + 5.8;
  g.fillStyle = "rgba(255,90,31,0.10)"; g.fillRect(px(-2.45), pz(base), 4.9 * m, 5.8 * m);
  g.strokeStyle = "rgba(236,232,222,0.6)"; g.lineWidth = 0.05 * m;
  g.strokeRect(px(-7.5), pz(base), 15 * m, 14 * m);
  g.strokeRect(px(-2.45), pz(base), 4.9 * m, 5.8 * m);
  g.beginPath(); g.arc(px(0), pz(ftLine), 1.8 * m, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(px(RIM.x), pz(RIM.z), 1.25 * m, 0, Math.PI); g.stroke();
  const a = Math.acos(6.6 / 6.75);
  g.beginPath(); g.arc(px(RIM.x), pz(RIM.z), 6.75 * m, a, Math.PI - a); g.stroke();
  const zc = RIM.z + Math.sin(a) * 6.75;
  g.beginPath(); g.moveTo(px(6.6), pz(base)); g.lineTo(px(6.6), pz(zc)); g.moveTo(px(-6.6), pz(base)); g.lineTo(px(-6.6), pz(zc)); g.stroke();
  g.beginPath(); g.arc(px(0), pz(base + 14), 1.8 * m, Math.PI, Math.PI * 2); g.stroke();
  g.fillStyle = "rgba(236,232,222,0.14)"; g.font = `600 ${0.7 * m}px "Instrument Sans", Arial, sans-serif`; g.textAlign = "center";
  g.fillText("TENACE LABS", px(0), pz(base + 9.2));
  g.fillStyle = "rgba(98,230,255,0.22)"; g.font = `500 ${0.2 * m}px "Archivo", Arial, sans-serif`;
  g.fillText("SIM ARENA 01  ·  PHYSICAL INTELLIGENCE", px(0), pz(base + 9.75));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, SPAN), std({ map: tex, roughness: 0.62, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(CX, 0, CZ);
  floor.receiveShadow = true;
  scene.add(floor);

  // Back wall with LED fins, swallowed by fog for depth.
  const wall = add(scene, new THREE.PlaneGeometry(40, 14), std({ color: 0x0a0b0e, roughness: 0.9 }), [0, 7, -9.5], [0, 0, 0], false);
  wall.receiveShadow = false;
  for (let i = -10; i <= 10; i++) {
    const h = 1.2 + ((i * 7 + 21) % 5) * 0.5;
    add(scene, new THREE.BoxGeometry(0.03, h, 0.03), i % 4 === 0 ? M.glowOrange : glow(0x62e6ff, 1.2), [i * 1.4, h / 2 + 0.1, -9.4], [0, 0, 0], false);
  }
  add(scene, new THREE.BoxGeometry(40, 0.025, 0.025), glow(0x62e6ff, 2), [0, 0.02, -9.35], [0, 0, 0], false);
  // Overhead light bars.
  for (const x of [-3, 0, 3]) add(scene, new THREE.BoxGeometry(0.12, 0.05, 7), M.glowWhite, [x, 7.4, -1.5], [0, 0, 0], false);
})();

/* ------------------------------ hoop ------------------------------ */
const hoop = {};
(function buildHoop() {
  const boardZ = RIM.z - 0.38 - 0.015, boardY = RIM.y + 0.325;
  const boardGeo = new THREE.BoxGeometry(1.5, 0.95, 0.03);
  const board = add(scene, boardGeo, std({ color: 0xa9e3ff, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.2, depthWrite: false }), [0, boardY, boardZ], [0, 0, 0], false);
  board.renderOrder = 2;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(boardGeo), new THREE.LineBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(2.2), toneMapped: false }));
  edges.position.copy(board.position); scene.add(edges);
  const sq = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([V(-0.295, 0, 0), V(0.295, 0, 0), V(0.295, 0.45, 0), V(-0.295, 0.45, 0)]), new THREE.LineBasicMaterial({ color: new THREE.Color(0xff6a2a).multiplyScalar(3), toneMapped: false }));
  sq.position.set(0, RIM.y + 0.02, boardZ + 0.017); scene.add(sq);
  hoop.rimMat = std({ color: 0xff5a1f, metalness: 0.4, roughness: 0.3, emissive: 0xff3a00, emissiveIntensity: 0.6 });
  hoop.rim = add(scene, new THREE.TorusGeometry(0.23, 0.011, 12, 64), hoop.rimMat, [RIM.x, RIM.y, RIM.z], [Math.PI / 2, 0, 0]);
  add(scene, new THREE.BoxGeometry(0.12, 0.02, 0.16), hoop.rimMat, [0, RIM.y, boardZ + 0.09]);
  const poleZ = RIM.z - 2.0;
  add(scene, new THREE.CylinderGeometry(0.085, 0.1, RIM.y + 0.6, 20), M.graphite, [0, (RIM.y + 0.6) / 2, poleZ]);
  add(scene, new THREE.BoxGeometry(0.1, 0.1, poleZ - boardZ + 0.1).translate(0, 0, 0), M.graphite, [0, boardY, (poleZ + boardZ) / 2 - 0.05]);
  add(scene, rbox(0.7, 0.55, 0.9, 0.05), M.carbon, [0, 0.275, poleZ]);
  add(scene, new THREE.BoxGeometry(0.71, 0.04, 0.91), M.glowOrange, [0, 0.42, poleZ], [0, 0, 0], false);

  // Net: diamond lattice, animated per ring.
  const RINGS = 6, N = 16, DEPTH = 0.42;
  hoop.netBase = [];
  for (let k = 0; k < RINGS; k++) hoop.netBase.push({ r: lerp(0.225, 0.13, k / (RINGS - 1)), y: -DEPTH * (k / (RINGS - 1)) });
  const idx = [];
  const vid = (k, i) => k * N + ((i + N) % N);
  for (let k = 0; k < RINGS - 1; k++) for (let i = 0; i < N; i++) {
    idx.push(vid(k, i), vid(k + 1, i));
    idx.push(vid(k, i), vid(k + 1, k % 2 === 0 ? i - 1 : i + 1));
  }
  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RINGS * N * 3), 3));
  netGeo.setIndex(idx);
  hoop.net = new THREE.LineSegments(netGeo, new THREE.LineBasicMaterial({ color: 0xf2efe8, transparent: true, opacity: 0.8 }));
  hoop.net.position.copy(RIM);
  hoop.net.frustumCulled = false;
  scene.add(hoop.net);
  hoop.RINGS = RINGS; hoop.N = N;

  // Target lock ring + swish shockwave.
  hoop.lockMat = glow(0x62e6ff, 3, { transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  hoop.lock = add(scene, new THREE.RingGeometry(0.29, 0.302, 64), hoop.lockMat, [RIM.x, RIM.y, RIM.z], [-Math.PI / 2, 0, 0], false);
  hoop.waveMat = glow(0xff6a2a, 3, { transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  hoop.wave = add(scene, new THREE.RingGeometry(0.9, 1, 64), hoop.waveMat, [RIM.x, RIM.y, RIM.z], [-Math.PI / 2, 0, 0], false);
})();

function updateNet(t, ballPos, swishAge) {
  const pos = hoop.net.geometry.attributes.position;
  const { RINGS, N } = hoop;
  for (let k = 0; k < RINGS; k++) {
    const b = hoop.netBase[k];
    let r = b.r, y = b.y;
    const sway = Math.sin(t * 1.3 + k * 0.6) * 0.004;
    if (swishAge >= 0) {
      const a = swishAge - k * 0.035;
      if (a > 0) { const e = Math.exp(-a * 3.2); r *= 1 + 0.22 * e * Math.sin(a * 19); y -= 0.09 * e * Math.sin(a * 12 + 0.4) * (k / (RINGS - 1)); }
    }
    const dy = ballPos.y - (RIM.y + y), dxz = Math.hypot(ballPos.x - RIM.x, ballPos.z - RIM.z);
    if (Math.abs(dy) < BR && dxz < 0.2) r = Math.max(r, Math.sqrt(BR * BR - dy * dy) + 0.012);
    for (let i = 0; i < N; i++) {
      const ang = ((i + (k % 2) * 0.5) / N) * Math.PI * 2;
      pos.setXYZ(k * N + i, Math.cos(ang) * r + sway, y, Math.sin(ang) * r);
    }
  }
  pos.needsUpdate = true;
}

/* ------------------------------ ball ------------------------------ */
const ball = (function buildBall() {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#e0621f"; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${i % 2 ? 0 : 255},${i % 2 ? 0 : 200},0,0.08)`; g.fillRect(Math.random() * 1024, Math.random() * 512, 2, 2); }
  g.strokeStyle = "#1a0f0a"; g.lineWidth = 9;
  const line = (f) => { g.beginPath(); for (let v = 0; v <= 512; v += 4) { const u = f(v / 512); v ? g.lineTo(u * 1024, v) : g.moveTo(u * 1024, v); } g.stroke(); };
  g.beginPath(); g.moveTo(0, 256); g.lineTo(1024, 256); g.stroke();
  line(() => 0.0); line(() => 0.5); line(() => 0.999);
  line((v) => 0.25 + 0.13 * Math.cos(v * Math.PI));
  line((v) => 0.75 - 0.13 * Math.cos(v * Math.PI));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.SphereGeometry(BR, 40, 24), std({ map: tex, roughness: 0.62, metalness: 0 }));
  m.castShadow = true; scene.add(m);
  return m;
})();

// Ball trail and predicted-arc dots.
const trail = [];
for (let i = 0; i < 18; i++) {
  const m = add(scene, new THREE.SphereGeometry(BR * 0.55 * (1 - i / 22), 12, 8), glow(0xff6a2a, 2.2, { transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), [0, -5, 0], [0, 0, 0], false);
  trail.push(m);
}
const trailHist = [];
const ARC_N = 42;
const arcMat = glow(0x62e6ff, 3.2, { transparent: true, opacity: 0, depthWrite: false });
const arcDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.013, 8, 6), arcMat, ARC_N);
arcDots.frustumCulled = false;
scene.add(arcDots);

/* Contact ripples (floor bounces, landings, cube placements). */
const ripples = [];
for (let i = 0; i < 10; i++) {
  const mat = glow(0x62e6ff, 2.4, { transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const m = add(scene, new THREE.RingGeometry(0.92, 1, 56), mat, [0, -9, 0], [-Math.PI / 2, 0, 0], false);
  ripples.push({ m, age: 99, size: 0.5 });
}
let rippleIdx = 0;
function ripple(x, y, z, size = 0.5, color = 0x62e6ff) {
  const r = ripples[rippleIdx++ % ripples.length];
  r.m.position.set(x, y + 0.004, z); r.age = 0; r.size = size;
  r.m.material.color.set(color).multiplyScalar(2.4);
}
function updateRipples(dt) {
  for (const r of ripples) {
    if (r.age > 1.2) { r.m.visible = false; continue; }
    r.age += dt; r.m.visible = true;
    const u = r.age / 1.1;
    r.m.scale.setScalar(0.02 + ease(Math.min(1, u)) * r.size);
    r.m.material.opacity = Math.max(0, 1 - u) * 0.9;
  }
}

/* ------------------- Unitree G1 (official model) ------------------ *
 * Meshes + kinematic tree come from MuJoCo Menagerie's unitree_g1
 * (BSD-3-Clause, Unitree Robotics), decimated into assets/g1/. Every
 * pose below is produced by driving the robot's real joints with IK.
 * ------------------------------------------------------------------ */
const G1M = {
  metal: std({ color: 0xb7babe, metalness: 0.55, roughness: 0.36 }),
  black: std({ color: 0x18191c, metalness: 0.35, roughness: 0.5 }),
};
const SOLE = 0.0354; // ankle_roll origin height above the sole
const PALM = V(0.1, 0, 0.012); // palm centre in wrist_yaw_link frame
const ZERO = V();

let creasedNormals;
async function loadRobotAssets(name) {
  const [meta, buf] = await Promise.all([
    fetch(`assets/${name}/${name}.json`).then((r) => r.json()),
    fetch(`assets/${name}/${name}.bin`).then((r) => r.arrayBuffer()),
  ]);
  if (creasedNormals === undefined) {
    try { creasedNormals = (await import(`${ADDONS}utils/BufferGeometryUtils.js/+esm`)).toCreasedNormals; } catch { creasedNormals = null; }
  }
  const creased = creasedNormals;
  const pos = new Uint16Array(buf, 0, meta.posCount);
  const idx = new Uint16Array(buf, meta.posCount * 2);
  const geos = meta.meshes.map((m) => {
    const p = new Float32Array(m.vc * 3);
    for (let k = 0; k < m.vc * 3; k++) { const a = k % 3; p[k] = m.min[a] + (pos[m.v * 3 + k] / 65535) * (m.max[a] - m.min[a]); }
    let g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setIndex(new THREE.BufferAttribute(idx.slice(m.i, m.i + m.ic), 1));
    if (creased) g = creased(g, Math.PI / 5); else g.computeVertexNormals();
    return g;
  });
  return { meta, geos };
}

const _qa = new THREE.Quaternion();
function setJ(j, q) {
  j.q = clamp(q, j.lo, j.hi);
  if (j.slide) j.o.position.copy(j.p0).addScaledVector(j.axis, j.q);
  else j.o.quaternion.copy(j.q0).multiply(_qa.setFromAxisAngle(j.axis, j.q));
}
// Build a three.js hierarchy from a converted MJCF tree (z-up -> y-up).
function buildRobot({ meta, geos }, matFor) {
  const root = new THREE.Group(); scene.add(root);
  const zup = new THREE.Group(); zup.rotation.x = -Math.PI / 2; root.add(zup);
  const J = {}, B = {};
  const objs = meta.bodies.map((b) => {
    const o = new THREE.Group();
    o.position.set(...b.pos);
    const q0 = new THREE.Quaternion(b.quat[1], b.quat[2], b.quat[3], b.quat[0]);
    o.quaternion.copy(q0);
    for (const gm of b.geoms) {
      const mesh = new THREE.Mesh(geos[gm.mesh], matFor(gm.mat));
      mesh.position.set(...gm.pos);
      mesh.quaternion.set(gm.quat[1], gm.quat[2], gm.quat[3], gm.quat[0]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      o.add(mesh);
    }
    B[b.name] = o;
    if (b.joint) J[b.joint.name.replace(/_joint$/, "")] = { o, q0, p0: o.position.clone(), slide: b.joint.type === "slide", axis: V(...b.joint.axis), lo: b.joint.range[0], hi: b.joint.range[1], q: 0 };
    return o;
  });
  meta.bodies.forEach((b, i) => (b.parent < 0 ? zup : objs[b.parent]).add(objs[i]));
  return { root, objs, J, B };
}
function makeG1(assets) {
  const { root, objs, J, B } = buildRobot(assets, (m) => (m === "black" ? G1M.black : G1M.metal));
  for (const s of ["left", "right"]) {
    const sg = s === "left" ? 1 : -1;
    setJ(J[`${s}_hip_pitch`], -0.3); setJ(J[`${s}_knee`], 0.6); setJ(J[`${s}_ankle_pitch`], -0.3);
    setJ(J[`${s}_shoulder_pitch`], 0.2); setJ(J[`${s}_shoulder_roll`], sg * 0.25); setJ(J[`${s}_elbow`], 1.0);
  }
  // Keep legs in an athletic envelope (the real joint ranges allow splits).
  J.left_hip_roll.lo = -0.3; J.left_hip_roll.hi = 0.35;
  J.right_hip_roll.lo = -0.35; J.right_hip_roll.hi = 0.3;
  J.left_knee.lo = J.right_knee.lo = 0.05;
  const legs = ["left", "right"].map((s) => ({ chain: [J[`${s}_hip_pitch`], J[`${s}_hip_roll`], J[`${s}_knee`]], eff: B[`${s}_ankle_roll_link`], yaw: J[`${s}_hip_yaw`], ap: J[`${s}_ankle_pitch`], ar: J[`${s}_ankle_roll`] }));
  const arms = ["left", "right"].map((s, i) => ({
    chain: [J[`${s}_shoulder_pitch`], J[`${s}_shoulder_roll`], J[`${s}_shoulder_yaw`], J[`${s}_elbow`]],
    rest: [0.1, i === 0 ? 0.3 : -0.3, 0, 1.1],
    eff: B[`${s}_wrist_yaw_link`], wp: J[`${s}_wrist_pitch`],
  }));
  return { root, pelvis: objs[0], J, legs, arms, feet: makeFeet(), prevRoot: V(), vel: V(), landed: -1 };
}

// Damped least-squares IK on the robot's own revolute joints, with an
// optional null-space pull toward a rest posture (keeps elbows natural).
const _p = V(), _o = V(), _ax = V(), _err = V(), _w = V(), _jz = V(), _t3 = V();
const _cols = [V(), V(), V(), V()], _m3 = new THREE.Matrix3();
function solveIK(chain, eff, effLocal, target, iters, rest = null) {
  const n = chain.length, l2 = 0.0025;
  for (let it = 0; it < iters; it++) {
    chain[0].o.updateMatrixWorld(true);
    _p.copy(effLocal).applyMatrix4(eff.matrixWorld);
    _err.subVectors(target, _p);
    if (_err.lengthSq() < 4e-6 && !rest) break;
    let a00 = l2, a01 = 0, a02 = 0, a11 = l2, a12 = 0, a22 = l2;
    for (let i = 0; i < n; i++) {
      const m = chain[i].o.matrixWorld;
      _o.setFromMatrixPosition(m);
      _ax.copy(chain[i].axis).transformDirection(m);
      const c = _cols[i].crossVectors(_ax, _t3.subVectors(_p, _o));
      a00 += c.x * c.x; a01 += c.x * c.y; a02 += c.x * c.z; a11 += c.y * c.y; a12 += c.y * c.z; a22 += c.z * c.z;
    }
    _m3.set(a00, a01, a02, a01, a11, a12, a02, a12, a22).invert();
    _w.copy(_err).applyMatrix3(_m3);
    const dq = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) dq[i] = _cols[i].dot(_w);
    if (rest) {
      const z = [0, 0, 0, 0];
      _jz.set(0, 0, 0);
      for (let i = 0; i < n; i++) { z[i] = 0.08 * (rest[i] - chain[i].q); _jz.addScaledVector(_cols[i], z[i]); }
      _jz.applyMatrix3(_m3);
      for (let i = 0; i < n; i++) dq[i] += z[i] - _cols[i].dot(_jz);
    }
    for (let i = 0; i < n; i++) setJ(chain[i], chain[i].q + clamp(dq[i], -0.35, 0.35));
  }
}

const _eul = new THREE.Euler(), _hip = V(), _reach = V();
const LEG_REACH = 0.632;
function poseG1(rob, P) {
  rob.root.position.set(P.root.x, P.py, P.root.z);
  rob.root.rotation.set(0, P.yaw - Math.PI / 2, 0);
  rob.pelvis.quaternion.setFromEuler(_eul.set(P.roll, P.pitch, 0, "XYZ"));
  setJ(rob.J.waist_yaw, P.waistYaw); setJ(rob.J.waist_pitch, P.waistPitch); setJ(rob.J.waist_roll, 0);
  rob.root.updateMatrixWorld(true);
  rob.legs.forEach((leg, i) => {
    const f = rob.feet[i];
    setJ(leg.yaw, wrapPi(f.yaw - P.yaw));
    _hip.setFromMatrixPosition(leg.chain[0].o.matrixWorld);
    _reach.subVectors(f.pos, _hip);
    if (_reach.length() > LEG_REACH) _reach.setLength(LEG_REACH);
    solveIK(leg.chain, leg.eff, ZERO, _reach.add(_hip), 6);
    setJ(leg.ap, f.pitch - P.pitch - leg.chain[0].q - leg.chain[2].q);
    setJ(leg.ar, -leg.chain[1].q - P.roll);
  });
  rob.arms.forEach((arm, i) => {
    solveIK(arm.chain, arm.eff, PALM, P.hands[i], 6, arm.rest);
    setJ(arm.wp, P.wrist ? P.wrist[i] : 0.2);
  });
}

/* --------------------------- footwork ----------------------------- */
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const lerpAngle = (a, b, t) => a + wrapPi(b - a) * t;
function makeFeet() { return [0, 1].map(() => ({ plant: V(), from: V(), to: V(), swing: -1, yaw: 0, pitch: 0, pos: V(), init: false })); }
const _fd = V();
function stepFeet(rob, root, yaw, stance, dt, air, airU, lift) {
  const F = rob.feet;
  if (!F[0].init || air || dt === 0) {
    F.forEach((f, i) => {
      toWorld(f.plant, root, yaw, stance[i][0], SOLE, stance[i][1]);
      f.pos.copy(f.plant); f.pos.y += lift; f.yaw = yaw; f.swing = -1; f.init = true;
      f.pitch = air ? Math.sin(airU * Math.PI) * 0.4 : 0;
    });
    return;
  }
  const sw = F.findIndex((f) => f.swing >= 0);
  if (sw >= 0) {
    const f = F[sw];
    f.swing += dt / 0.26;
    const u = Math.min(1, f.swing);
    f.pos.lerpVectors(f.from, f.to, ease(u));
    f.pos.y = SOLE + Math.sin(u * Math.PI) * 0.07;
    f.pitch = Math.sin(u * Math.PI) * 0.22;
    f.yaw = lerpAngle(f.yaw, yaw, Math.min(1, dt * 14));
    if (u >= 1) { f.plant.copy(f.to); f.pos.copy(f.to); f.swing = -1; f.pitch = 0; f.yaw = yaw; }
    return;
  }
  let best = -1, bestErr = 0.07;
  F.forEach((f, i) => {
    toWorld(_fd, root, yaw, stance[i][0], SOLE, stance[i][1]);
    const err = Math.hypot(_fd.x - f.plant.x, _fd.z - f.plant.z) + 0.12 * Math.abs(wrapPi(f.yaw - yaw));
    if (err > bestErr) { bestErr = err; best = i; }
  });
  if (best >= 0) {
    const f = F[best];
    toWorld(f.to, root, yaw, stance[best][0], SOLE, stance[best][1]);
    f.to.x += rob.vel.x * 0.22; f.to.z += rob.vel.z * 0.22;
    f.from.copy(f.plant); f.swing = 0;
  }
  F.forEach((f) => { if (f.swing < 0) { f.pos.copy(f.plant); f.pitch = 0; } });
}

/* ---------------------- three-robot drill ------------------------- *
 * A (point) dribbles → chest-passes to B (wing). B jump-shoots, swish.
 * C (post) leaps for the ball out of the net and outlets it back to A.
 * ------------------------------------------------------------------ */
const yawTo = (p) => Math.atan2(RIM.x - p.x, RIM.z - p.z);
const yawBetween = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
function toWorld(out, root, yaw, x, y, z) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return out.set(root.x + x * c + z * s, y, root.z - x * s + z * c);
}
function dirWorld(out, yaw, x, y, z) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return out.set(x * c + z * s, y, -x * s + z * c);
}
function kfAngle(keys, t) {
  const un = [keys[0][1]];
  for (let i = 1; i < keys.length; i++) un.push(un[i - 1] + wrapPi(keys[i][1] - un[i - 1]));
  return kf(keys.map((k, i) => [k[0], un[i]]), t);
}

const PA = V(0.35, 0, 1.35), PB0 = V(2.25, 0, -2.25), PB = V(2.6, 0, -0.85), PC = V(-0.45, 0, -2.7);
const T_DRIB = 2.4, TA_REL = 2.95, TB_CATCH = 3.5, TB_SET = 3.85, TB_TAKE = 4.15, TB_REL = 4.32, TB_LAND = 4.5;
const FLIGHT = 1.0, T_RIM = TB_REL + FLIGHT, TC_TAKE = 5.45, T_CC = 5.74, TC_LAND = 5.85, TC_REL = 6.6, TA_CATCH = 7.35, CYCLE = 7.7;
const DRIB_X = -0.24, DRIB_Z = 0.28, DRIB_TOP = 0.62, DRIB_P = 0.6;
const dribY = (t) => BR + (DRIB_TOP - BR) * Math.abs(Math.cos((Math.PI * t) / DRIB_P));
const HOLD = [0, 0.93, 0.27], PASS_REL = [0, 0.95, 0.4], CATCH = [0, 0.95, 0.4], SHOT_SET = [-0.02, 0.86, 0.26], SHOT_REL = [-0.04, 1.6, 0.17], C_CATCH = [0, 1.48, 0.3];
const airArc = (t, t0, t1, h) => (t > t0 && t < t1 ? 4 * h * ((t - t0) / (t1 - t0)) * (1 - (t - t0) / (t1 - t0)) : 0);

const yhA = yawTo(PA), yAB = yawBetween(PA, PB), yAC = yawBetween(PA, PC);
const yhB0 = yawTo(PB0), yhB = yawTo(PB), yBA = yawBetween(PB, PA);
const yhC = yawTo(PC), yCA = yawBetween(PC, PA);

const actors = {
  A: {
    root(t, out) {
      out.copy(PA);
      if (t < T_DRIB) {
        const s = 0.26 * Math.sin((Math.PI * t) / 1.2) * sstep(0, 0.3, t) * (1 - sstep(2.05, 2.4, t));
        out.x += s * Math.cos(yhA); out.z -= s * Math.sin(yhA);
      }
      return out;
    },
    yaw: (t) => kfAngle([[0, yhA], [T_DRIB, yhA], [2.72, yAB], [3.6, yAB], [4.0, yhA], [5.4, yhA], [5.9, yAC], [TA_CATCH, yAC], [CYCLE, yhA]], t),
    py: (t) => kf([[0, 0.7], [T_DRIB, 0.7], [2.6, 0.73], [TA_REL, 0.7], [3.3, 0.74], [6.9, 0.74], [TA_CATCH, 0.69], [CYCLE, 0.7]], t) + (t < T_DRIB ? 0.012 * Math.abs(Math.cos((Math.PI * t) / DRIB_P)) * sstep(0, 0.4, t) : 0),
    pitch: (t) => kf([[0, 0.12], [T_DRIB, 0.14], [2.7, 0.05], [TA_REL, 0.16], [3.4, 0.04], [7.0, 0.04], [TA_CATCH, 0.12], [CYCLE, 0.12]], t),
    stance: (t) => (t < T_DRIB ? [[0.14, 0.05], [-0.14, -0.03]] : [[0.12, 0.03], [-0.12, -0.02]]),
    air: () => [false, 0, 0],
  },
  B: {
    root(t, out) {
      if (t < 1.4) return out.copy(PB0);
      if (t < 2.6) return out.lerpVectors(PB0, PB, ease((t - 1.4) / 1.2));
      if (t < 5.4) return out.copy(PB);
      return out.lerpVectors(PB, PB0, ease((t - 5.4) / 2.0));
    },
    yaw: (t) => kfAngle([[0, yhB0], [1.3, yhB0], [2.2, yBA], [TB_CATCH, yBA], [TB_SET, yhB], [5.4, yhB], [CYCLE, yhB0]], t),
    py: (t) => kf([[0, 0.74], [3.2, 0.74], [TB_CATCH, 0.7], [TB_SET, 0.71], [TB_TAKE - 0.02, 0.63], [TB_TAKE + 0.04, 0.78], [TB_LAND, 0.78], [4.7, 0.65], [5.15, 0.74], [CYCLE, 0.74]], t) + airArc(t, TB_TAKE, TB_LAND, 0.13),
    pitch: (t) => kf([[0, 0.05], [3.2, 0.06], [TB_CATCH, 0.12], [TB_SET, 0.08], [TB_TAKE, 0.2], [4.25, -0.05], [TB_LAND, -0.02], [4.7, 0.18], [5.2, 0.05], [CYCLE, 0.05]], t),
    stance: () => [[0.12, 0.03], [-0.12, -0.02]],
    air: (t) => [t >= TB_TAKE && t <= TB_LAND, (t - TB_TAKE) / (TB_LAND - TB_TAKE), airArc(t, TB_TAKE, TB_LAND, 0.13) * 0.92],
  },
  C: {
    root(t, out) {
      out.copy(PC);
      const s = 0.12 * Math.sin((2 * Math.PI * t) / 2.6) * (1 - sstep(4.6, 5.2, t));
      out.x += s * Math.cos(yhC); out.z -= s * Math.sin(yhC);
      return out;
    },
    yaw: (t) => kfAngle([[0, yhC], [5.95, yhC], [6.4, yCA], [7.0, yCA], [CYCLE, yhC]], t),
    py: (t) => kf([[0, 0.72], [5.25, 0.72], [TC_TAKE - 0.02, 0.64], [TC_TAKE + 0.04, 0.79], [TC_LAND, 0.79], [6.02, 0.66], [6.35, 0.73], [TC_REL, 0.7], [7.0, 0.73], [CYCLE, 0.72]], t) + airArc(t, TC_TAKE, TC_LAND, 0.12),
    pitch: (t) => kf([[0, 0.1], [5.25, 0.1], [TC_TAKE, 0.18], [5.6, -0.08], [TC_LAND, -0.04], [6.02, 0.16], [6.4, 0.06], [TC_REL, 0.16], [7.0, 0.06], [CYCLE, 0.1]], t),
    stance: () => [[0.15, 0.02], [-0.15, 0.0]],
    air: (t) => [t >= TC_TAKE && t <= TC_LAND, (t - TC_TAKE) / (TC_LAND - TC_TAKE), airArc(t, TC_TAKE, TC_LAND, 0.12) * 0.92],
  },
};
function frameOf(key, t, out, ...local) {
  const a = actors[key];
  return toWorld(out, a.root(t, V()), a.yaw(t), ...local);
}

// Deterministic ball path: hand-offs, passes, the shot, the net, the outlet.
const PLAN = (() => {
  const proj = (p0, p1, T) => ({ p0, T, v: V((p1.x - p0.x) / T, (p1.y - p0.y + 0.5 * G * T * T) / T, (p1.z - p0.z) / T) });
  const relA = frameOf("A", TA_REL, V(), ...PASS_REL);
  const catchB = frameOf("B", TB_CATCH, V(), ...CATCH);
  const relB = (() => { const r = frameOf("B", TB_REL, V(), ...SHOT_REL); return r; })();
  const catchC = frameOf("C", T_CC, V(), ...C_CATCH);
  const relC = frameOf("C", TC_REL, V(), ...PASS_REL);
  const catchA = frameOf("A", TA_CATCH, V(), ...CATCH);
  return {
    pass1: proj(relA, catchB, TB_CATCH - TA_REL),
    shot: proj(relB, RIM.clone(), FLIGHT),
    net: proj(RIM.clone(), catchC, T_CC - T_RIM),
    pass2: proj(relC, catchA, TA_CATCH - TC_REL),
    catchB, catchC, catchA, relB,
  };
})();
const projAt = (s, u, out) => out.set(s.p0.x + s.v.x * u, s.p0.y + s.v.y * u - 0.5 * G * u * u, s.p0.z + s.v.z * u);
const inFlight = (t) => (t > TA_REL && t < TB_CATCH) || (t > TB_REL && t < T_CC) || (t > TC_REL && t < TA_CATCH);

function ballAt(t, out) {
  if (t < T_DRIB) {
    frameOf("A", t, out, DRIB_X, dribY(t), DRIB_Z);
    if (t < 0.3) out.lerpVectors(frameOf("A", t, V(), ...HOLD), out, ease(t / 0.3));
  } else if (t < 2.75) {
    out.lerpVectors(frameOf("A", t, V(), DRIB_X, dribY(T_DRIB), DRIB_Z), frameOf("A", t, V(), ...HOLD), ease((t - T_DRIB) / 0.35));
  } else if (t < TA_REL) {
    out.lerpVectors(frameOf("A", t, V(), ...HOLD), frameOf("A", t, V(), ...PASS_REL), ease((t - 2.75) / 0.2));
  } else if (t < TB_CATCH) projAt(PLAN.pass1, t - TA_REL, out);
  else if (t < TB_SET) out.lerpVectors(PLAN.catchB, frameOf("B", t, V(), ...HOLD), ease((t - TB_CATCH) / (TB_SET - TB_CATCH)));
  else if (t < TB_TAKE) out.lerpVectors(frameOf("B", TB_SET, V(), ...HOLD), frameOf("B", t, V(), ...SHOT_SET), ease((t - TB_SET) / (TB_TAKE - TB_SET)));
  else if (t < TB_REL) out.lerpVectors(frameOf("B", TB_TAKE, V(), ...SHOT_SET), PLAN.relB, ease((t - TB_TAKE) / (TB_REL - TB_TAKE)));
  else if (t < T_RIM) projAt(PLAN.shot, t - TB_REL, out);
  else if (t < T_CC) projAt(PLAN.net, t - T_RIM, out);
  else if (t < 6.4) out.lerpVectors(PLAN.catchC, frameOf("C", t, V(), ...HOLD), ease((t - T_CC) / (6.4 - T_CC)));
  else if (t < TC_REL) out.lerpVectors(frameOf("C", t, V(), ...HOLD), frameOf("C", t, V(), ...PASS_REL), ease((t - 6.4) / (TC_REL - 6.4)));
  else if (t < TA_CATCH) projAt(PLAN.pass2, t - TC_REL, out);
  else out.lerpVectors(PLAN.catchA, frameOf("A", t, V(), ...HOLD), ease((t - TA_CATCH) / (CYCLE - TA_CATCH)));
  return out;
}

// Hand (palm-centre) targets.
function grip(out, yaw, b, side, shoot = 0) {
  const s = side === 0 ? 1 : -1;
  if (side === 1 && shoot > 0) {
    const a = dirWorld(V(), yaw, -(BR + 0.015), 0, -0.02), u = dirWorld(V(), yaw, -0.03, -(BR + 0.01), -0.05);
    return out.copy(b).add(a.lerp(u, shoot));
  }
  return out.copy(b).add(dirWorld(V(), yaw, s * (BR + 0.015), 0, -0.02));
}
const mixV = (a, b, u) => a.lerp(b, ease(u));
function readyHand(key, t, side, wide = 0) {
  const a = actors[key], s = side === 0 ? 1 : -1;
  return frameOf(key, t, V(), s * (0.2 + wide), a.py(t) + 0.1 + wide * 0.6, 0.2 - wide * 0.3);
}
function handsFor(key, t, b) {
  const a = actors[key], yaw = a.yaw(t);
  const H = [V(), V()];
  for (let side = 0; side < 2; side++) {
    const s = side === 0 ? 1 : -1, h = H[side];
    if (key === "A") {
      if (t < T_DRIB) {
        if (side === 1) { h.copy(b); h.y = Math.max(b.y + BR + 0.012, DRIB_TOP + BR + 0.012 - 0.11); }
        else frameOf("A", t, h, 0.25, 0.92 + Math.sin(t * 3) * 0.02, 0.24);
        if (t < 0.35) h.copy(mixV(grip(V(), yaw, ballAt(0, V()), side), h, t / 0.35));
      } else if (t < TA_REL) {
        grip(h, yaw, b, side);
        if (t < 2.65) h.copy(mixV(side === 1 ? frameOf("A", t, V(), DRIB_X, DRIB_TOP + BR + 0.012, DRIB_Z) : frameOf("A", t, V(), 0.25, 0.92, 0.24), h, (t - T_DRIB) / 0.25));
      } else if (t < 3.8) {
        const ft = frameOf("A", t, V(), s * 0.09, 0.98, 0.52);
        h.copy(t < 3.3 ? mixV(grip(V(), yaw, frameOf("A", TA_REL, V(), ...PASS_REL), side), ft, (t - TA_REL) / 0.15) : mixV(ft, readyHand("A", t, side), (t - 3.3) / 0.5));
      } else if (t < 7.0) h.copy(readyHand("A", t, side));
      else if (t < TA_CATCH) h.copy(mixV(readyHand("A", t, side), grip(V(), yaw, PLAN.catchA, side), (t - 7.0) / (TA_CATCH - 7.0)));
      else grip(h, yaw, b, side);
    } else if (key === "B") {
      const shoot = sstep(TB_SET, TB_REL, t);
      if (t < 3.15) h.copy(readyHand("B", t, side));
      else if (t < TB_CATCH) h.copy(mixV(readyHand("B", t, side), grip(V(), yaw, PLAN.catchB, side), (t - 3.15) / (TB_CATCH - 3.15)));
      else if (t < TB_REL) grip(h, yaw, b, side, shoot);
      else if (t < 5.5) {
        const jump = airArc(t, TB_TAKE, TB_LAND, 0.13);
        const ft = side === 1 ? frameOf("B", t, V(), -0.05, 1.78 + jump, 0.3) : frameOf("B", t, V(), 0.17, 1.45 + jump, 0.22);
        h.copy(t < 4.9 ? mixV(grip(V(), yaw, PLAN.relB, side, 1), ft, (t - TB_REL) / 0.15) : mixV(ft, readyHand("B", t, side), (t - 4.9) / 0.6));
      } else h.copy(readyHand("B", t, side));
    } else {
      if (t < 5.3) h.copy(readyHand("C", t, side, 0.08));
      else if (t < T_CC) h.copy(mixV(readyHand("C", t, side, 0.08), grip(V(), yaw, PLAN.catchC, side), (t - 5.3) / (T_CC - 5.3)));
      else if (t < TC_REL) grip(h, yaw, b, side);
      else if (t < 7.4) {
        const ft = frameOf("C", t, V(), s * 0.09, 0.98, 0.52);
        h.copy(t < 6.95 ? mixV(grip(V(), yaw, PLAN.pass2.p0, side), ft, (t - TC_REL) / 0.15) : mixV(ft, readyHand("C", t, side, 0.08), (t - 6.95) / 0.45));
      } else h.copy(readyHand("C", t, side, 0.08));
    }
  }
  return H;
}

const team = { robots: null };
const tmp = { a: V(), b: V(), c: V(), up: V(0, 1, 0), ball: V() };
const prevBall = V(), ballVel = V();
let prevBallVy = 0, lastCycle = -1, swishAt = -99;

function poseTeam(simT, dt, frozen) {
  const cyc = Math.floor(simT / CYCLE);
  const t = simT - cyc * CYCLE;

  ballAt(t, tmp.ball);
  ball.position.copy(tmp.ball);
  if (dt > 0) {
    ballVel.subVectors(tmp.ball, prevBall).divideScalar(dt);
    const sp = ballVel.length();
    if (sp > 0.05 && sp < 30) {
      const backspin = t > TB_REL && t < T_RIM ? -1 : 1;
      tmp.a.crossVectors(tmp.up, ballVel).normalize();
      ball.rotateOnWorldAxis(tmp.a, backspin * (sp / BR) * dt * 0.6);
    }
    if (prevBallVy < -0.4 && ballVel.y >= -0.05 && tmp.ball.y < BR + 0.05) ripple(tmp.ball.x, 0, tmp.ball.z, 0.42);
    prevBallVy = ballVel.y;
  }
  prevBall.copy(tmp.ball);
  if (t >= T_RIM && cyc !== lastCycle) { lastCycle = cyc; swishAt = simT; }

  if (team.robots) {
    ["A", "B", "C"].forEach((key, i) => {
      const rob = team.robots[i], a = actors[key];
      const root = a.root(t, V()), yaw = a.yaw(t);
      if (dt > 0) rob.vel.subVectors(root, rob.prevRoot).divideScalar(dt);
      rob.prevRoot.copy(root);
      const [air, airU, lift] = a.air(t);
      stepFeet(rob, root, yaw, a.stance(t), dt, air, airU, lift);
      if (!air && rob.landed !== cyc && ((key === "B" && t > TB_LAND) || (key === "C" && t > TC_LAND))) { rob.landed = cyc; ripple(root.x, 0, root.z, 0.7); }
      const pitch = a.pitch(t);
      poseG1(rob, {
        root, yaw, py: a.py(t), pitch: pitch * 0.55, roll: 0,
        waistPitch: pitch * 0.45, waistYaw: key === "A" && t < T_DRIB ? -0.15 : 0,
        hands: handsFor(key, t, tmp.ball),
      });
    });
  }

  // Shot visuals: predicted arc, rim lock, trail, swish.
  const arcVis = sstep(3.55, 3.95, t) * (1 - sstep(5.0, 5.4, t));
  arcMat.opacity = arcVis * 0.95;
  const d = new THREE.Object3D();
  for (let k = 0; k < ARC_N; k++) {
    const u = (k / (ARC_N - 1)) * FLIGHT;
    projAt(PLAN.shot, u, d.position);
    const passed = t > TB_REL && u < t - TB_REL;
    d.scale.setScalar(passed || arcVis < 0.01 ? 0 : 0.6 + 0.4 * Math.sin(simT * 8 - k * 0.5));
    d.updateMatrix();
    arcDots.setMatrixAt(k, d.matrix);
  }
  arcDots.instanceMatrix.needsUpdate = true;
  hoop.lockMat.opacity = arcVis * (0.55 + 0.45 * Math.sin(simT * 10));
  hoop.lock.scale.setScalar(1 + 0.06 * Math.sin(simT * 5));

  const flying = inFlight(t);
  trailHist.unshift(tmp.ball.clone());
  if (trailHist.length > trail.length * 2) trailHist.pop();
  trail.forEach((m, i) => {
    const p = trailHist[i * 2];
    if (!p || !flying || frozen) { m.material.opacity = 0; return; }
    m.position.copy(p);
    m.material.opacity = (1 - i / trail.length) * 0.28;
  });

  const swishAge = simT - swishAt;
  hoop.waveMat.opacity = swishAge < 0.9 ? (1 - swishAge / 0.9) * 0.9 : 0;
  hoop.wave.scale.setScalar(0.2 + ease(Math.min(1, swishAge / 0.9)) * 0.9);
  hoop.rimMat.emissiveIntensity = 0.6 + (swishAge < 0.6 ? (1 - swishAge / 0.6) * 4 : 0);
  updateNet(simT, tmp.ball, swishAge < 3 ? swishAge : -1);
}

/* ----------------- reBot Arm B601 (Seeed Studio) ------------------ *
 * Official MJCF + meshes from Seeed-Projects/reBot-DevArm (CERN-OHL-W-2.0),
 * decimated into assets/rebot/. Posed by 6D damped-least-squares IK:
 * gripper position + gripper pointing straight down, fingers on a world axis.
 * ------------------------------------------------------------------ */
const TABLE = V(-2.65, 0.74, -0.9);
const CUBE = 0.05;
const RB = {
  grey: std({ color: 0x8d9298, metalness: 0.85, roughness: 0.24 }),
  black: std({ color: 0x141517, metalness: 0.4, roughness: 0.5 }),
  hardware: std({ color: 0x25272b, metalness: 0.8, roughness: 0.25 }),
  yellow: std({ color: 0xf5b800, metalness: 0.15, roughness: 0.34, emissive: 0x3a2a00, emissiveIntensity: 0.35 }),
  metal: std({ color: 0x9aa0a6, metalness: 0.85, roughness: 0.3 }),
};
const rebotMat = (m) =>
  m.includes("yellow") ? RB.yellow
  : m.includes("anodized") || m.includes("carriage") ? RB.grey
  : m.includes("hardware") ? RB.hardware
  : m.includes("silver") || m.includes("metal") ? RB.metal
  : RB.black;

(function buildBench() {
  add(scene, rbox(1.1, 0.05, 0.66, 0.015), M.carbon, [TABLE.x, TABLE.y - 0.025, TABLE.z]);
  add(scene, new THREE.BoxGeometry(1.1, 0.012, 0.012), M.glowOrange, [TABLE.x, TABLE.y - 0.03, TABLE.z + 0.335], [0, 0, 0], false);
  for (const sx of [-0.5, 0.5]) for (const sz of [-0.28, 0.28]) add(scene, new THREE.CylinderGeometry(0.02, 0.02, TABLE.y - 0.05, 12), M.alu, [TABLE.x + sx, (TABLE.y - 0.05) / 2, TABLE.z + sz]);
  add(scene, new THREE.BoxGeometry(0.95, 0.03, 0.03), M.alu, [TABLE.x, 0.18, TABLE.z]);
})();

const ARM_BASE = V(TABLE.x, TABLE.y, TABLE.z - 0.2);
const cubes = [M.orange, M.shell, M.cubeCyan].map((m) => add(scene, rbox(CUBE, CUBE, CUBE, 0.006), m));
const spotA = [0, 1, 2].map((i) => V(TABLE.x - 0.26 + i * 0.085, TABLE.y + CUBE / 2, TABLE.z + 0.07));
const spotB = [0, 1, 2].map((i) => V(TABLE.x + 0.24, TABLE.y + CUBE / 2 + i * CUBE, TABLE.z + 0.05));
for (const p of [...spotA, spotB[0]]) {
  const sq = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.075, 0.075).rotateX(-Math.PI / 2)), new THREE.LineBasicMaterial({ color: new THREE.Color(0x62e6ff).multiplyScalar(2.2), toneMapped: false }));
  sq.position.set(p.x, TABLE.y + 0.002, p.z); scene.add(sq);
}

// 6D damped least squares (position + two tool axes) for the arm.
const GRASP = V(-0.03, 0, 0); // between the fingertips, end_link frame
const TOOL_AX = V(1, 0, 0), FINGER_AX = V(0, 1, 0), DOWN = V(0, -1, 0);
const AXES = [V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1)];
const _J6 = new Float64Array(36), _A6 = new Float64Array(36), _e6 = new Float64Array(6);
const _pc = V(), _cur = V(), _er = V(), _jo = V(), _ja = V(), _jc = V(), _fa = V();
function solveLinear(A, b, m) {
  for (let c = 0; c < m; c++) {
    let piv = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r * m + c]) > Math.abs(A[piv * m + c])) piv = r;
    if (piv !== c) {
      for (let k = 0; k < m; k++) { const t = A[c * m + k]; A[c * m + k] = A[piv * m + k]; A[piv * m + k] = t; }
      const t = b[c]; b[c] = b[piv]; b[piv] = t;
    }
    const d = A[c * m + c] || 1e-12;
    for (let r = c + 1; r < m; r++) {
      const f = A[r * m + c] / d;
      if (!f) continue;
      for (let k = c; k < m; k++) A[r * m + k] -= f * A[c * m + k];
      b[r] -= f * b[c];
    }
  }
  for (let r = m - 1; r >= 0; r--) {
    let sum = b[r];
    for (let k = r + 1; k < m; k++) sum -= A[r * m + k] * b[k];
    b[r] = sum / (A[r * m + r] || 1e-12);
  }
  return b;
}
function solvePose(chain, eff, effLocal, target, iters, wRot = 0.22) {
  const n = chain.length, m = 6, l2 = 0.0006;
  for (let it = 0; it < iters; it++) {
    chain[0].o.updateMatrixWorld(true);
    const mw = eff.matrixWorld;
    _pc.copy(effLocal).applyMatrix4(mw);
    _e6[0] = target.x - _pc.x; _e6[1] = target.y - _pc.y; _e6[2] = target.z - _pc.z;
    _cur.copy(TOOL_AX).transformDirection(mw);
    _er.crossVectors(_cur, DOWN);
    _fa.copy(FINGER_AX).transformDirection(mw);
    let best = AXES[0], bd = -2;
    for (const a of AXES) { const d = a.dot(_fa); if (d > bd) { bd = d; best = a; } }
    _er.add(_jc.crossVectors(_fa, best)).multiplyScalar(0.5 * wRot);
    _e6[3] = _er.x; _e6[4] = _er.y; _e6[5] = _er.z;
    for (let i = 0; i < n; i++) {
      const jm = chain[i].o.matrixWorld;
      _jo.setFromMatrixPosition(jm);
      _ja.copy(chain[i].axis).transformDirection(jm);
      _jc.subVectors(_pc, _jo).cross(_ja).negate(); // axis × (p − o)
      _J6[0 * n + i] = _jc.x; _J6[1 * n + i] = _jc.y; _J6[2 * n + i] = _jc.z;
      _J6[3 * n + i] = _ja.x * wRot; _J6[4 * n + i] = _ja.y * wRot; _J6[5 * n + i] = _ja.z * wRot;
    }
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
      let sum = r === c ? l2 : 0;
      for (let i = 0; i < n; i++) sum += _J6[r * n + i] * _J6[c * n + i];
      _A6[r * m + c] = sum;
    }
    const y = solveLinear(_A6, _e6, m);
    for (let i = 0; i < n; i++) {
      let dq = 0;
      for (let r = 0; r < m; r++) dq += _J6[r * n + i] * y[r];
      setJ(chain[i], chain[i].q + clamp(dq, -0.25, 0.25));
    }
  }
}

const rebot = { arm: null };
const ARM_HOME = V(TABLE.x - 0.01, TABLE.y + 0.22, TABLE.z + 0.08);
// Multi-start: the arm's zero pose is folded against a joint limit, so try a
// few elbow-up configurations and keep the one that lands on target.
const SEEDS = [[0, -1.6, -1.6, 0, 0, 0], [0, -2.2, -1.2, 0.5, 0, 0], [0, -1.2, -2.2, -0.5, 0, 0], [0, -2.6, -2.0, 0.8, 0, 0], [0, -1.8, -0.8, 1.2, 0, 0]];
function armError(r, tgt) {
  r.root.updateMatrixWorld(true);
  const p = GRASP.clone().applyMatrix4(r.eff.matrixWorld), ax = TOOL_AX.clone().transformDirection(r.eff.matrixWorld);
  return p.distanceTo(tgt) + 0.05 * (1 + ax.y); // position + tool-not-down penalty
}
function seedReBot(r, tgt) {
  const yaw = Math.atan2(-(tgt.z - ARM_BASE.z), tgt.x - ARM_BASE.x) + Math.PI / 2; // joint1 toward target
  let best = null, bestErr = Infinity;
  for (const s of SEEDS) {
    r.chain.forEach((j, i) => setJ(j, i === 0 ? wrapPi(yaw) : s[i]));
    solvePose(r.chain, r.eff, GRASP, tgt, 300);
    const e = armError(r, tgt);
    if (e < bestErr) { bestErr = e; best = r.chain.map((j) => j.q); }
  }
  r.chain.forEach((j, i) => setJ(j, best[i]));
  return armError(r, tgt);
}
function makeReBot(assets) {
  const r = buildRobot(assets, rebotMat);
  r.root.position.copy(ARM_BASE);
  r.root.rotation.y = -Math.PI / 2; // the arm's +x reach faces the front of the bench
  r.chain = [1, 2, 3, 4, 5, 6].map((i) => r.J[`joint${i}`]);
  r.eff = r.B.end_link;
  seedReBot(r, ARM_HOME);
  return r;
}

const ARM = (() => {
  const segs = [], transfers = [];
  let cur = ARM_HOME.clone(), tt = 0, gripState = 0;
  const above = (p) => p.clone().add(V(0, 0.085, 0));
  const move = (p, dur, arc = 0, gripTo = null) => {
    segs.push({ t0: tt, t1: tt + dur, from: cur.clone(), to: p.clone(), arc, g0: gripState, g1: gripTo ?? gripState });
    cur = p.clone(); tt += dur; if (gripTo !== null) gripState = gripTo;
  };
  const transfer = (c, from, to) => {
    move(above(from), 1.0, 0.06); move(from, 0.5); move(from, 0.3, 0, 1);
    const tGrab = tt;
    move(above(from), 0.45); move(above(to), 1.05, 0.08); move(to, 0.5);
    const tRelease = tt;
    move(to, 0.3, 0, 0); move(above(to), 0.45);
    transfers.push({ c, tGrab, tRelease, to });
  };
  for (let i = 0; i < 3; i++) transfer(i, spotA[i], spotB[i]);
  move(ARM_HOME, 1.0, 0.03); move(ARM_HOME, 0.6);
  for (let i = 2; i >= 0; i--) transfer(i, spotB[i], spotA[i]);
  move(ARM_HOME, 1.0, 0.03); move(ARM_HOME, 0.6);
  return { segs, transfers, T: tt };
})();

let lastArmT = 0;
function poseArm(simT) {
  const t = simT % ARM.T;
  const seg = ARM.segs.find((s) => t < s.t1) || ARM.segs[ARM.segs.length - 1];
  const u = ease((t - seg.t0) / (seg.t1 - seg.t0));
  const p = tmp.a.lerpVectors(seg.from, seg.to, u);
  p.y += Math.sin(u * Math.PI) * seg.arc;
  const grip = lerp(seg.g0, seg.g1, u);
  let tip = p;
  const r = rebot.arm;
  if (r) {
    solvePose(r.chain, r.eff, GRASP, p, 10);
    const q = lerp(0.045, CUBE / 2 + 0.001, grip);
    setJ(r.J.finger_left, q); setJ(r.J.finger_right, -q);
    r.root.updateMatrixWorld(true);
    tip = tmp.b.copy(GRASP).applyMatrix4(r.eff.matrixWorld);
  }
  cubes.forEach((cube, c) => {
    let pos = spotA[c], held = false;
    for (const tr of ARM.transfers) {
      if (tr.c !== c) continue;
      if (t >= tr.tRelease) pos = tr.to;
      else if (t >= tr.tGrab) { held = true; break; }
      else break;
    }
    cube.position.copy(held ? tip : pos);
  });
  for (const tr of ARM.transfers) if (lastArmT < tr.tRelease && t >= tr.tRelease) ripple(tr.to.x, TABLE.y, tr.to.z, 0.12);
  lastArmT = t;
}

/* ----------------------------- lighting --------------------------- */
scene.add(new THREE.HemisphereLight(0x8fa3b8, 0x0a0a0a, 0.35));
function spot(color, intensity, pos, target, angle, castShadow, mapSize = 1024) {
  const s = new THREE.SpotLight(color, intensity, 0, angle, 0.65, 0);
  s.position.copy(pos); s.target.position.copy(target);
  s.castShadow = castShadow;
  if (castShadow) { s.shadow.mapSize.set(mapSize, mapSize); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.02; s.shadow.camera.near = 1; s.shadow.camera.far = 14; }
  scene.add(s, s.target);
  return s;
}
spot(0xfff4e6, 3.6, V(0.8, 7.2, 1.2), V(0.1, 0, -0.4), 0.5, true, 1536);
spot(0xffffff, 2.4, V(-2.5, 4.6, 0.2), V(-2.65, 0.7, -0.9), 0.36, true);
spot(0xffe2c8, 3.2, V(0, 7, -1.2), V(0, 2.5, -3.4), 0.28, false);
const rim1 = new THREE.DirectionalLight(0x62e6ff, 0.55); rim1.position.set(-4, 3, -6); scene.add(rim1);
const rim2 = new THREE.DirectionalLight(0xff7a3d, 0.9); rim2.position.set(5, 2, -4); scene.add(rim2);

// Fake volumetric cones.
function beam(top, bottom, radius, color, strength) {
  const h = top.distanceTo(bottom);
  const geo = new THREE.CylinderGeometry(0.02, radius, h, 48, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
    vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV;
      void main(){ vH = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uStrength; varying float vH; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(abs(dot(vN, vV)), 2.0); float a = pow(vH, 1.6) * f * uStrength; gl_FragColor = vec4(uColor * a, a); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.lerpVectors(top, bottom, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), V().subVectors(top, bottom).normalize());
  scene.add(m);
}
beam(V(0.8, 7.2, 1.2), V(0.15, 0, -0.35), 2.6, 0xfff0dc, 0.09);
beam(V(-2.5, 4.6, 0.2), V(-2.65, 0.0, -1.0), 1.4, 0xdff8ff, 0.07);

// Dust drifting through the light.
const dust = (() => {
  const N = 700, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 10; pos[i * 3 + 1] = Math.random() * 5.5; pos[i * 3 + 2] = -6 + Math.random() * 9; seed[i] = Math.random() * 100; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.03, map: new THREE.CanvasTexture(c), color: 0xffe2c8, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(pts);
  return { pts, pos, seed, N };
})();
function updateDust(t, dt) {
  const { pos, seed, N } = dust;
  for (let i = 0; i < N; i++) {
    pos[i * 3] += Math.sin(t * 0.3 + seed[i]) * 0.04 * dt;
    pos[i * 3 + 1] += (0.03 + Math.sin(seed[i]) * 0.02) * dt;
    pos[i * 3 + 2] += Math.cos(t * 0.25 + seed[i]) * 0.04 * dt;
    if (pos[i * 3 + 1] > 5.5) pos[i * 3 + 1] = 0;
  }
  dust.pts.geometry.attributes.position.needsUpdate = true;
}

/* ------------------------------ camera ---------------------------- */
const SHOTS = [
  { pos: V(2.2, 2.15, 6.7), target: V(1.05, 1.3, -1.1) },
  { pos: V(-1.55, 1.42, 0.42), target: V(-2.66, 0.92, -0.98) },
  { pos: V(-0.4, 6.9, 6.2), target: V(-0.7, 0.4, -1.7) },
];
let W = 1, H = 1, aspect = 1;
function heroProgress() {
  if (!heroEl) return 0;
  const r = heroEl.getBoundingClientRect();
  const span = r.height - window.innerHeight;
  return span > 0 ? clamp(-r.top / span, 0, 1) * 2 : 0;
}
const camPos = V().copy(SHOTS[0].pos), camTarget = V().copy(SHOTS[0].target);
const wantPos = V(), wantTarget = V();
const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
window.addEventListener("pointermove", (e) => { pointer.x = (e.clientX / window.innerWidth) * 2 - 1; pointer.y = (e.clientY / window.innerHeight) * 2 - 1; }, { passive: true });

function shotAt(p, outPos, outTarget) {
  const a = ease(clamp((p - 0.12) / 0.76, 0, 1)), b = ease(clamp((p - 1.12) / 0.76, 0, 1));
  outPos.lerpVectors(SHOTS[0].pos, SHOTS[1].pos, a).lerp(SHOTS[2].pos, b);
  outTarget.lerpVectors(SHOTS[0].target, SHOTS[1].target, a).lerp(SHOTS[2].target, b);
  if (aspect < 1) outPos.sub(outTarget).multiplyScalar(1 + (1 - aspect) * 0.75).add(outTarget);
}

/* ---------------------------- post fx ----------------------------- */
let composer = null, bloom = null;
Promise.all([
  import(`${ADDONS}postprocessing/EffectComposer.js/+esm`),
  import(`${ADDONS}postprocessing/RenderPass.js/+esm`),
  import(`${ADDONS}postprocessing/UnrealBloomPass.js/+esm`),
  import(`${ADDONS}postprocessing/OutputPass.js/+esm`),
]).then(([{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }]) => {
  const c = new EffectComposer(renderer);
  c.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.62, 0.55, 0.85);
  c.addPass(bloom);
  c.addPass(new OutputPass());
  composer = c;
  resize();
}).catch(() => { /* plain render fallback */ });

function resize() {
  const r = canvas.getBoundingClientRect();
  W = Math.max(1, r.width); H = Math.max(1, r.height); aspect = W / H;
  const pr = Math.min(window.devicePixelRatio || 1, W < 760 ? 1.5 : 1.75);
  renderer.setPixelRatio(pr);
  renderer.setSize(W, H, false);
  if (composer) { composer.setPixelRatio(pr); composer.setSize(W, H); }
  if (aspect > 1.05) {
    const k = 1.5;
    camera.fov = 36; camera.aspect = (W * k) / H;
    camera.setViewOffset(W * k, H, 0, 0, W, H);
  } else {
    const k = 1.3;
    camera.fov = 48; camera.aspect = W / (H * k);
    camera.setViewOffset(W, H * k, 0, H * (k - 1), W, H);
  }
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
resize();

/* ------------------------------ loop ------------------------------ */
let visible = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: "100px" }).observe(canvas);
const clock = new THREE.Clock();
let simT = 0.4;
let firstFrame = true;

function frame() {
  requestAnimationFrame(frame);
  const rawDt = Math.min(clock.getDelta(), 0.05);
  if (!visible && !firstFrame) return;
  const frozen = reduceMotion.matches;
  const dt = frozen ? 0 : rawDt;
  simT = frozen ? TB_REL + 0.05 : simT + dt;

  poseTeam(simT, dt, frozen);
  poseArm(frozen ? 3.0 : simT);
  updateRipples(dt);
  if (!frozen) updateDust(simT, dt);

  const p = heroProgress();
  shotAt(p, wantPos, wantTarget);
  pointer.sx = lerp(pointer.sx, frozen ? 0 : pointer.x, 0.05);
  pointer.sy = lerp(pointer.sy, frozen ? 0 : pointer.y, 0.05);
  tmp.c.subVectors(wantTarget, wantPos).normalize();
  tmp.a.crossVectors(tmp.c, tmp.up).normalize();
  wantPos.addScaledVector(tmp.a, pointer.sx * 0.35).addScaledVector(tmp.up, -pointer.sy * 0.18);
  if (!frozen) wantPos.addScaledVector(tmp.a, Math.sin(simT * 0.2) * 0.12);
  const k = firstFrame ? 1 : 1 - Math.pow(0.0015, rawDt);
  camPos.lerp(wantPos, k); camTarget.lerp(wantTarget, k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  if (composer) composer.render(); else renderer.render(scene, camera);
  if (firstFrame) { firstFrame = false; document.documentElement.classList.add("scene-ready"); }
}
Promise.all([
  loadRobotAssets("g1").then((assets) => { team.robots = [0, 1, 2].map(() => makeG1(assets)); }),
  loadRobotAssets("rebot").then((assets) => { rebot.arm = makeReBot(assets); }),
])
  .catch((err) => console.warn("Robot model failed to load", err))
  .finally(frame);
