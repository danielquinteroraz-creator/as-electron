import * as THREE from '../vendor/three/three.module.js';

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = `
varying vec2 vUv;
uniform float time;
uniform float power;
void main() {
  vec2 uv = vUv;
  float drift = sin(uv.y * 17.0 - time * 1.3) * 0.022;
  float band = floor(clamp(uv.x + drift, 0.0, 0.999) * 7.0);
  vec3 bars = vec3(0.71, 0.76, 0.88);
  if (band == 1.0) bars = vec3(1.0, 0.71, 0.17);
  if (band == 2.0) bars = vec3(0.06, 0.72, 0.84);
  if (band == 3.0) bars = vec3(0.28, 0.79, 0.52);
  if (band == 4.0) bars = vec3(0.68, 0.25, 0.73);
  if (band == 5.0) bars = vec3(0.86, 0.27, 0.24);
  if (band == 6.0) bars = vec3(0.11, 0.28, 0.73);
  float wave = uv.y - 0.44 - sin(uv.x * 8.0 + time) * 0.16;
  float glow = exp(-abs(wave) * 9.0);
  float grain = fract(sin(dot(floor(uv * 380.0), vec2(12.9898, 78.233))) * 43758.5453);
  vec3 blue = vec3(0.012, 0.041, 0.115) + vec3(0.05, 0.40, 0.91) * glow;
  float signal = smoothstep(0.52, 0.78, uv.x + sin(time * 0.8) * 0.29 + drift + (grain - 0.5) * 0.13);
  vec3 color = mix(blue, bars * (0.6 + glow * 0.28), signal * 0.78);
  color *= (0.89 + sin(uv.y * 850.0) * 0.08) * (0.45 + 0.55 * sin(uv.y * 3.14));
  color *= smoothstep(0.0, 0.32, power);
  gl_FragColor = vec4(color + vec3(0.012, 0.018, 0.026), 1.0);
}`;

function buildTV() {
  const tv = new THREE.Group();
  const material = (color, metalness = 0.3) => new THREE.MeshStandardMaterial({
    color, metalness, roughness: 0.47
  });
  const frame = material(0x212b3c, 0.6);
  const dark = material(0x121a28);
  const trim = material(0x5c7492, 0.7);
  const pcb = material(0x0b564e);
  const copper = material(0xba7b35, 0.5);
  const led = new THREE.MeshStandardMaterial({color: 0x91c9ff, emissive: 0x267cff, emissiveIntensity: 2});
  const chip = new THREE.MeshStandardMaterial({color: 0x263243, emissive: 0xffa100, emissiveIntensity: 0});
  const standby = new THREE.MeshBasicMaterial({color: 0xffb800});

  function box(parent, mat, w, h, d, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function layer(z) {
    const group = new THREE.Group();
    group.position.z = z;
    tv.add(group);
    return group;
  }

  const bezel = layer(0.16);
  for (const y of [-1.35, 1.35]) box(bezel, frame, 4.9, 0.09, 0.12, 0, y);
  for (const x of [-2.41, 2.41]) box(bezel, trim, 0.055, 2.66, 0.11, x);
  box(bezel, standby, 0.045, 0.012, 0.005, 2.1, -1.352, 0.063);

  const lcd = layer(0.107);
  const screen = new THREE.ShaderMaterial({
    vertexShader, fragmentShader,
    uniforms: {time: {value: 0}, power: {value: 1}}
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(4.79, 2.61), screen);
  lcd.add(glass);
  box(lcd, dark, 4.79, 2.61, 0.028, 0, 0, -0.017);

  const diffuser = layer(0.045);
  const sheet = new THREE.MeshPhysicalMaterial({
    color: 0xb4d7ff, transparent: true, opacity: 0.27, roughness: 0.37, depthWrite: false
  });
  box(diffuser, sheet, 4.72, 2.57, 0.018);

  const backlight = layer(-0.012);
  box(backlight, material(0x2d4056), 4.72, 2.58, 0.035);
  for (let row = -2; row <= 2; row++) {
    box(backlight, trim, 4.4, 0.035, 0.012, 0, row * 0.49, 0.027);
    for (let column = -5; column <= 5; column++) {
      box(backlight, led, 0.042, 0.025, 0.025, column * 0.39, row * 0.49, 0.043);
    }
  }

  const boards = layer(-0.12);
  box(boards, pcb, 1.53, 1.12, 0.045, -0.87, -0.1);
  box(boards, material(0x78602f), 1.13, 0.92, 0.045, 0.89, -0.1);
  box(boards, chip, 0.36, 0.32, 0.075, -0.88, -0.05, 0.06);
  for (let i = 0; i < 12; i++) {
    const x = -1.54 + i * 0.115;
    box(boards, copper, 0.014, 0.37, 0.012, x, -0.36, 0.032);
    box(boards, copper, 0.014, 0.25, 0.012, x, 0.24, 0.032);
    if (i % 3 === 0) box(boards, dark, 0.13, 0.09, 0.06, x, 0.34, 0.054);
  }
  for (let i = 0; i < 4; i++) {
    box(boards, trim, 0.09, 0.19, 0.15, 0.49 + i * 0.23, 0.2, 0.087);
    box(boards, dark, 0.12, 0.22, 0.16, 0.49 + i * 0.23, -0.32, 0.09);
  }
  const cover = layer(-0.24);
  box(cover, frame, 4.86, 2.74, 0.13);
  box(cover, dark, 3.03, 1.56, 0.14, 0, -0.24, -0.07);
  for (let i = 0; i < 14; i++) box(cover, trim, 0.073, 0.014, 0.012, -1.19 + i * 0.181, -0.82, -0.145);

  const stand = layer(-0.19);
  box(stand, trim, 0.31, 0.39, 0.16, 0, -1.48);
  box(stand, frame, 1.56, 0.065, 0.64, 0, -1.7, 0.02);

  const layers = [[bezel, 0.16, 2.2], [lcd, 0.107, 1.46], [diffuser, 0.045, 0.71],
    [backlight, -0.012, -0.04], [boards, -0.12, -0.98], [cover, -0.24, -2.06]];
  return {tv, layers, stand, screen, chip};
}

export function mountTV({hero, story, progress, powerOn}) {
  const heroView = hero.querySelector('.tv-view');
  const storyView = story.querySelector('.tv-view');
  let renderer;
  try {
    // Acquire the context before constructing Three to keep fallback quiet.
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', {alpha: true, antialias: true});
    if (!context) return;
    renderer = new THREE.WebGLRenderer({canvas, context, alpha: true});
  } catch {
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  const {tv, layers, stand, screen, chip} = buildTV();
  scene.add(tv, new THREE.HemisphereLight(0xd2e6ff, 0x4d5875, 2.2));
  const key = new THREE.DirectionalLight(0xecf4ff, 2.6);
  key.position.set(-3, 5, 8);
  const rim = new THREE.DirectionalLight(0x387cff, 3.2);
  rim.position.set(4, 1, -6);
  scene.add(key, rim);

  let target;
  let onHero = true;
  let onStory = false;
  let frame = 0;
  let pointerX = 0;
  let pointerY = 0;
  let rotationX = 0;
  let rotationY = 0;
  let energy = 0;
  let suspended = false;
  const ease = x => x * x * (3 - 2 * x);
  const ramp = (t, start, end) => ease(THREE.MathUtils.clamp((t - start) / (end - start), 0, 1));

  function size() {
    if (!target) return;
    const {clientWidth: width, clientHeight: height} = target;
    if (!width || !height) return;
    camera.aspect = width / height;
    const visibleWidth = target === heroView ? 5.8 : 6.85;
    const viewHeight = Math.max(3.75, visibleWidth / camera.aspect);
    camera.position.z = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, width < 760 ? 1.5 : 2));
    renderer.setSize(width, height, false);
  }

  function render(now) {
    frame = 0;
    if (suspended || document.hidden || (!onHero && !onStory)) return;
    const next = onHero ? heroView : storyView;
    if (target !== next) {
      target?.classList.remove('has-renderer');
      target = next;
      target.append(renderer.domElement);
      target.classList.add('has-renderer');
      size();
    }

    const isStory = target === storyView;
    const t = isStory ? progress() : 0;
    const spread = ramp(t, 0.10, 0.51) * (1 - ramp(t, 0.72, 0.96));
    const focus = ramp(t, 0.53, 0.64) * (1 - ramp(t, 0.72, 0.82));
    const yaw = isStory ? -0.26 - spread * 0.84 + ramp(t, 0.79, 0.99) * 0.33 : -0.28 + pointerX * 0.14;
    const pitch = isStory ? 0.09 + spread * 0.15 : 0.12 + pointerY * 0.1;
    rotationX += (pitch - rotationX) * 0.12;
    rotationY += (yaw - rotationY) * 0.12;
    tv.rotation.set(rotationX, rotationY, isStory ? spread * -0.045 : -0.04);
    tv.position.set(focus * 0.37, isStory ? 0.05 + focus * 0.15 : -0.03, focus * 0.35);
    for (const [layer, rest, offset] of layers) {
      layer.position.z = rest + spread * offset;
      layer.position.y = spread * offset * 0.11;
    }
    stand.position.y = -spread * 0.65;
    chip.emissiveIntensity = focus * (1.8 + Math.sin(now * 0.007) * 0.45);
    energy += ((powerOn() ? 1 : 0) - energy) * 0.12;
    screen.uniforms.time.value = now / 1000;
    screen.uniforms.power.value = isStory ? 1 - ramp(t, 0.1, 0.3) + ramp(t, 0.84, 1) : energy;
    renderer.render(scene, camera);
    schedule();
  }

  function schedule() {
    if (!frame && !suspended && !document.hidden && (onHero || onStory)) frame = requestAnimationFrame(render);
  }

  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === hero) onHero = entry.isIntersecting && entry.intersectionRatio > 0.14;
      else onStory = entry.isIntersecting;
    }
    schedule();
  }, {threshold: [0, 0.14, 0.15]});
  visibility.observe(hero);
  visibility.observe(story);
  const resize = new ResizeObserver(size);
  resize.observe(heroView);
  resize.observe(storyView);

  function move(event) {
    if (event.pointerType === 'touch') return;
    pointerX = event.clientX / innerWidth * 2 - 1;
    pointerY = event.clientY / innerHeight * 2 - 1;
  }
  function resetPointer() {
    pointerX = pointerY = 0;
  }
  hero.addEventListener('pointermove', move);
  hero.addEventListener('pointerleave', resetPointer);
  document.addEventListener('visibilitychange', schedule);
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    suspended = true;
    target?.classList.remove('has-renderer');
    renderer.domElement.hidden = true;
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    suspended = false;
    renderer.domElement.hidden = false;
    target?.classList.add('has-renderer');
    schedule();
  });
  schedule();

  // Resizing reuses the scene and context. Release GPU resources when motion is disabled.
  return () => {
    suspended = true;
    cancelAnimationFrame(frame);
    visibility.disconnect();
    resize.disconnect();
    hero.removeEventListener('pointermove', move);
    hero.removeEventListener('pointerleave', resetPointer);
    document.removeEventListener('visibilitychange', schedule);
    const materials = new Set();
    scene.traverse(object => {
      object.geometry?.dispose();
      if (object.material) materials.add(object.material);
    });
    for (const mat of materials) mat.dispose();
    target?.classList.remove('has-renderer');
    renderer.domElement.remove();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
