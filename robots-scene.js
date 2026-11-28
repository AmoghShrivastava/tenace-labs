import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js";

const canvas = document.querySelector(".robot-world");
if (!canvas) throw new Error("Robot scene canvas is missing");

const scene = new THREE.Scene();
scene.background = null;
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
camera.position.set(0, 5.4, 13.6);
camera.lookAt(0, 1.6, 0);

const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

scene.add(new THREE.HemisphereLight(0xf7f4eb, 0x77766f, 2.0));
const keyLight = new THREE.DirectionalLight(0xfff7e8, 3.4);
keyLight.position.set(-4, 9, 7);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x9fb9bd, 2.0);
rimLight.position.set(5, 4, -5);
scene.add(rimLight);

const mat = (color, metalness = 0.15, roughness = 0.48) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
const shell = mat(0xd9d8d0, 0.48, 0.3);
const dark = mat(0x353a3b, 0.65, 0.32);
const jointMat = mat(0x535959, 0.78, 0.26);
const orange = mat(0xe26740, 0.35, 0.36);
const rubber = mat(0x292d2d, 0.05, 0.78);
const ballMat = mat(0xf4f0e4, 0.05, 0.55);
const panelMat = mat(0xb9c5c3, 0.32, 0.38);

function box(parent, size, material, position, bevel = 0) {
  const geometry = new THREE.BoxGeometry(...size);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function sphere(parent, radius, material, position, scale = [1, 1, 1]) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), material);
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function link(parent, a, b, radius, material, radial = 14) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const delta = new THREE.Vector3().subVectors(end, start);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.82, radius, delta.length(), radial), material);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function joint(parent, position, radius = 0.16) {
  return sphere(parent, radius, jointMat, position, [1, 0.82, 1]);
}

// Stage and quiet technical ground markings.
const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 22), mat(0xe8e6de, 0, 0.9));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.05;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(22, 22, 0xc9c8bf, 0xd8d7ce);
grid.position.y = -0.035;
grid.material.transparent = true;
grid.material.opacity = 0.34;
scene.add(grid);

// Six-axis tabletop arm: shoulder, elbow and wrist reach toward the play area.
const armRoot = new THREE.Group();
armRoot.position.set(-3.5, 0, -0.1);
armRoot.scale.setScalar(1.08);
scene.add(armRoot);
const armPedestal = new THREE.Group();
armRoot.add(armPedestal);
const base = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.86, 0.34, 32), dark);
base.position.y = 0.17; base.castShadow = true; armPedestal.add(base);
const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.62, 0.17, 32), orange);
baseRing.position.y = 0.42; baseRing.castShadow = true; armPedestal.add(baseRing);
const shoulder = new THREE.Group(); shoulder.position.set(0, 0.55, 0); armRoot.add(shoulder);
box(shoulder, [0.6, 0.7, 0.56], shell, [0, 0.22, 0]);
joint(shoulder, [0, 0.5, 0], 0.28);
const upperArm = new THREE.Group(); upperArm.position.set(0, 0.52, 0); shoulder.add(upperArm);
link(upperArm, [0, 0, 0], [0.05, 1.35, 0], 0.21, orange);
box(upperArm, [0.37, 0.78, 0.39], shell, [0.025, 0.69, 0]);
joint(upperArm, [0.05, 1.35, 0], 0.24);
const forearm = new THREE.Group(); forearm.position.set(0.05, 1.35, 0); upperArm.add(forearm);
link(forearm, [0, 0, 0], [1.5, 0.04, 0], 0.16, shell);
box(forearm, [0.8, 0.3, 0.34], panelMat, [0.72, 0, 0]);
joint(forearm, [1.5, 0.04, 0], 0.19);
const wrist = new THREE.Group(); wrist.position.set(1.5, 0.04, 0); forearm.add(wrist);
link(wrist, [0, 0, 0], [0.47, 0, 0], 0.12, dark);
const gripperPalm = box(wrist, [0.2, 0.26, 0.38], orange, [0.54, 0, 0]);
link(wrist, [0.62, 0.06, -0.12], [0.95, 0.06, -0.12], 0.045, dark);
link(wrist, [0.62, -0.06, 0.12], [0.95, -0.06, 0.12], 0.045, dark);

// G1-inspired biped, built as a clean articulated research prototype.
const g1 = new THREE.Group(); g1.position.set(-0.05, 0, 0.15); g1.scale.setScalar(1.12); scene.add(g1);
const pelvis = box(g1, [0.72, 0.34, 0.42], dark, [0, 1.15, 0]);
box(g1, [0.77, 0.88, 0.43], shell, [0, 1.78, 0]);
box(g1, [0.67, 0.22, 0.45], panelMat, [0, 1.78, 0.24]);
sphere(g1, 0.38, shell, [0, 2.55, 0], [0.84, 1.08, 0.8]);
box(g1, [0.34, 0.09, 0.055], orange, [0, 2.57, 0.29]);
for (const side of [-1, 1]) {
  sphere(g1, 0.13, dark, [side * 0.39, 1.95, 0], [1, 1, 1.2]);
  link(g1, [side * 0.4, 1.95, 0], [side * 0.52, 1.31, 0], 0.12, shell);
  joint(g1, [side * 0.52, 1.31, 0], 0.14);
  link(g1, [side * 0.52, 1.31, 0], [side * 0.5, 0.95, 0.08], 0.095, dark);
  sphere(g1, 0.13, shell, [side * 0.5, 0.87, 0.12], [1.2, 0.65, 1.5]);
}
const legs = [];
for (const side of [-1, 1]) {
  const hip = new THREE.Group(); hip.position.set(side * 0.22, 1.02, 0); g1.add(hip); legs.push(hip);
  link(hip, [0, 0, 0], [0, -0.48, 0.02], 0.14, shell);
  joint(hip, [0, -0.5, 0.02], 0.12);
  link(hip, [0, -0.5, 0.02], [0.02, -0.96, 0.06], 0.105, dark);
  box(hip, [0.29, 0.13, 0.43], rubber, [0.04, -1.01, 0.17]);
}

// Four-legged companion with articulated legs and a playful tail.
const dog = new THREE.Group(); dog.position.set(2.5, 0, 0.15); dog.scale.setScalar(1.1); scene.add(dog);
const torso = box(dog, [1.25, 0.52, 0.53], shell, [0, 0.93, 0]);
box(dog, [0.72, 0.13, 0.54], orange, [0.08, 1.23, 0]);
const dogHead = new THREE.Group(); dogHead.position.set(0.64, 1.03, 0); dog.add(dogHead);
box(dogHead, [0.45, 0.38, 0.42], panelMat, [0.16, 0.03, 0]);
sphere(dogHead, 0.055, orange, [0.39, 0.07, 0.15]);
link(dog, [-0.59, 1.08, 0], [-0.93, 1.34, 0], 0.06, dark);
const dogLegs = [];
for (const x of [-0.44, 0.45]) for (const z of [-0.2, 0.2]) {
  const leg = new THREE.Group(); leg.position.set(x, 0.82, z); dog.add(leg); dogLegs.push(leg);
  link(leg, [0, 0, 0], [x < 0 ? -0.04 : 0.03, -0.37, 0], 0.075, dark);
  joint(leg, [0, -0.39, 0], 0.09);
  link(leg, [0, -0.39, 0], [0.03, -0.77, 0], 0.06, shell);
  box(leg, [0.22, 0.09, 0.18], rubber, [0.06, -0.79, 0.02]);
}

const ball = new THREE.Group(); scene.add(ball);
const soccerBall = sphere(ball, 0.27, ballMat, [0, 0, 0]);
for (let i = 0; i < 5; i++) {
  const patch = new THREE.Mesh(new THREE.CircleGeometry(0.085, 5), dark);
  patch.position.set(Math.cos(i * Math.PI * 0.4) * 0.232, Math.sin(i * Math.PI * 0.4) * 0.16, 0.12);
  patch.lookAt(patch.position.clone().multiplyScalar(2));
  soccerBall.add(patch);
}

const ambientReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
let width = 1, height = 1;
function resize() {
  const rect = canvas.getBoundingClientRect();
  width = Math.max(1, rect.width); height = Math.max(1, rect.height);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.position.x = width < 600 ? 0.2 : 0;
  camera.position.z = width < 600 ? 17 : 13.6;
  camera.lookAt(width < 600 ? 0.3 : -0.1, 1.2, 0);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
resize();

const clock = new THREE.Clock();
function animate() {
  const t = clock.getElapsedTime();
  const phase = ambientReduced.matches ? 0 : t;
  const kick = Math.max(0, Math.sin(phase * 1.05 - 0.7));
  const chase = Math.sin(phase * 0.8 + 1.1);
  upperArm.rotation.z = Math.sin(phase * 0.55) * 0.12;
  forearm.rotation.z = Math.sin(phase * 0.55 + 1) * 0.22;
  wrist.rotation.y = Math.sin(phase * 0.6) * 0.24;
  g1.rotation.y = Math.sin(phase * 0.38) * 0.12;
  legs[0].rotation.x = kick * 0.82;
  legs[1].rotation.x = -kick * 0.32;
  g1.position.y = Math.abs(Math.sin(phase * 1.05)) * 0.035;
  dogHead.rotation.z = Math.sin(phase * 1.4) * 0.12;
  dogLegs.forEach((leg, i) => { leg.rotation.x = ambientReduced.matches ? 0 : Math.sin(phase * 2.4 + (i % 2) * Math.PI) * 0.12; });
  dog.rotation.y = Math.sin(phase * 0.45) * 0.08;
  ball.position.set(0.9 + Math.sin(phase * 1.05) * 0.5, 0.28 + Math.abs(Math.sin(phase * 1.05 - 0.7)) * 0.72, 0.35);
  ball.rotation.set(phase * 2.1, phase * 1.5, phase * 0.7);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();
