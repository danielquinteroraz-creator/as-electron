import * as THREE from '../../vendor/three/three.module.js';
import { RoomEnvironment } from '../../vendor/three/addons/RoomEnvironment.js';
import { RoundedBoxGeometry } from '../../vendor/three/addons/RoundedBoxGeometry.js';

const signalShader = `
varying vec2 vScreenUv;
uniform float signalTime;
vec3 displaySignal(vec2 uv) {
  float phase = uv.x + sin(uv.y * 5.4 + signalTime * 0.34) * 0.045;
  float band = floor(clamp(phase, 0.0, 0.999) * 7.0);
  vec3 bars = vec3(0.72, 0.77, 0.86);
  if (band == 1.0) bars = vec3(0.88, 0.64, 0.08);
  if (band == 2.0) bars = vec3(0.04, 0.61, 0.75);
  if (band == 3.0) bars = vec3(0.14, 0.68, 0.37);
  if (band == 4.0) bars = vec3(0.55, 0.13, 0.66);
  if (band == 5.0) bars = vec3(0.72, 0.15, 0.12);
  if (band == 6.0) bars = vec3(0.07, 0.22, 0.73);
  float wave = uv.y - 0.44 - sin(uv.x * 8.0 + signalTime * 0.75) * 0.17;
  float glow = exp(-abs(wave) * 9.5);
  float grain = fract(sin(dot(floor(uv * 420.0), vec2(12.9898, 78.233))) * 43758.5453);
  vec3 blue = vec3(0.004, 0.013, 0.034) + vec3(0.019, 0.15, 0.62) * glow;
  float dissolve = smoothstep(0.42, 0.87, uv.x + sin(signalTime * 0.58) * 0.22 + (grain - 0.5) * 0.17);
  vec3 image = mix(blue, bars * (0.48 + glow * 0.18), dissolve);
  image *= 0.91 + 0.09 * sin(uv.y * 780.0);
  return image;
}`;

function canvasTexture(width, height, draw, color = true) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function radialTexture(core, middle) {
  return canvasTexture(64, 64, (ctx, size) => {
    const r = size / 2;
    const gradient = ctx.createRadialGradient(r, r, 0, r, r, r);
    gradient.addColorStop(0, core);
    gradient.addColorStop(0.48, middle);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
}

function buildTV() {
  const tv = new THREE.Group();
  const resources = new Set();
  const track = resource => {
    resources.add(resource);
    return resource;
  };
  const metal = track(new THREE.MeshStandardMaterial({color: 0x2a2d33, metalness: 1, roughness: 0.35}));
  const trim = track(new THREE.MeshStandardMaterial({color: 0x666a70, metalness: 1, roughness: 0.24}));
  const brushed = track(new THREE.MeshPhysicalMaterial({
    color: 0x383e47, metalness: 1, roughness: 0.37, anisotropy: 0.64
  }));
  const plastic = track(new THREE.MeshStandardMaterial({color: 0x17191e, metalness: 0.04, roughness: 0.7}));
  const rubber = track(new THREE.MeshStandardMaterial({color: 0x101216, roughness: 0.47}));
  const indicator = track(new THREE.MeshBasicMaterial({color: 0x8ec6eb}));

  function mesh(geometry, material, x, y, z) {
    const part = new THREE.Mesh(track(geometry), material);
    part.position.set(x, y, z);
    tv.add(part);
    return part;
  }
  function box(material, w, h, d, x, y, z, radius = 0) {
    const geometry = radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d);
    return mesh(geometry, material, x, y, z);
  }

  for (const y of [-1.373, 1.373]) {
    box(metal, 4.90, 0.032, 0.073, 0, y, 0.057, 0.009);
    box(trim, 4.86, 0.003, 0.004, 0, y + 0.009, 0.093);
  }
  for (const x of [-2.438, 2.438]) box(metal, 0.027, 2.72, 0.073, x, 0, 0.057, 0.008);
  box(brushed, 0.22, 0.018, 0.018, 0, -1.391, 0.088, 0.004);
  box(indicator, 0.027, 0.003, 0.006, 0, -1.397, 0.099);

  const screenGeometry = new THREE.PlaneGeometry(4.839, 2.696);
  const glass = track(new THREE.MeshPhysicalMaterial({
    color: 0x05060a, roughness: 0.075, clearcoat: 1, clearcoatRoughness: 0.06,
    specularIntensity: 0.46, ior: 1.48, envMapIntensity: 0.46
  }));
  const screen = mesh(screenGeometry, glass, 0, 0, 0.075);
  box(plastic, 4.87, 2.73, 0.144, 0, 0, -0.021, 0.014);
  box(plastic, 4.17, 1.38, 0.24, 0, -0.63, -0.19, 0.065);

  for (const x of [-1.61, 1.61]) {
    box(brushed, 0.097, 0.193, 0.108, x, -1.427, -0.19, 0.018);
    box(brushed, 0.122, 0.042, 0.66, x, -1.542, -0.15, 0.018).rotation.y = Math.sign(x) * 0.19;
    box(rubber, 0.086, 0.012, 0.32, x, -1.568, -0.16, 0.005);
  }
  const shadowMap = track(radialTexture('#000c', '#0007'));
  const shadowMaterial = track(new THREE.MeshBasicMaterial({
    map: shadowMap, transparent: true, depthWrite: false, opacity: 0.84, toneMapped: false
  }));
  mesh(new THREE.PlaneGeometry(5.7, 1.75), shadowMaterial, 0, -1.583, -0.19).rotation.x = -Math.PI / 2;

  tv.rotation.set(0.075, -0.29, -0.013);
  return {tv, screen, dispose: () => resources.forEach(resource => resource.dispose())};
}

export function mountTV(target) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {alpha: true, antialias: true});
  if (!context) return;

  performance.mark('as-electron-tv-init');
  const renderer = new THREE.WebGLRenderer({canvas, context, alpha: true});
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  let environment;
  function lightStudio() {
    const room = new RoomEnvironment();
    environment?.dispose();
    environment = pmrem.fromScene(room, 0.04, 0.1, 100, {size: 128});
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.84;
    scene.environmentRotation.set(0, -0.50, 0);
    room.dispose();
  }
  lightStudio();

  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 55);
  const model = buildTV();
  scene.add(model.tv);
  const key = new THREE.DirectionalLight(0xeaf1ff, 1.15);
  key.position.set(-3, 5, 4);
  const rim = new THREE.DirectionalLight(0x377dff, 1.8);
  rim.position.set(4, 1, -6);
  const fill = new THREE.DirectionalLight(0xffdfbd, 0.45);
  fill.position.set(3, -1, 3);
  scene.add(key, rim, fill);

  const time = {value: 0};
  const signalMaterial = new THREE.ShaderMaterial({
    uniforms: {signalTime: time},
    vertexShader: `
      varying vec2 vScreenUv;
      void main() {
        vScreenUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: signalShader + `
      void main() {
        vec3 image = displaySignal(vScreenUv);
        float opacity = mix(0.77, 0.96, smoothstep(0.0, 0.28, max(max(image.r, image.g), image.b)));
        gl_FragColor = vec4(image, opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true
  });
  const signalScene = new THREE.Scene();
  const screen = new THREE.Mesh(model.screen.geometry, signalMaterial);
  model.screen.updateWorldMatrix(true, false);
  screen.matrix.copy(model.screen.matrixWorld);
  screen.matrixAutoUpdate = false;
  signalScene.add(screen);

  // The cabinet, glass reflections and contact shadow stay fixed. Cache them
  // on the GPU once per size so every animated frame only shades the display.
  const cabinet = new THREE.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: Math.min(2, renderer.capabilities.maxSamples)
  });
  const backdropGeometry = new THREE.PlaneGeometry(2, 2);
  const backdropMaterial = new THREE.ShaderMaterial({
    uniforms: {cabinet: {value: cabinet.texture}},
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D cabinet;
      varying vec2 vUv;
      void main() {
        vec4 still = texture2D(cabinet, vUv);
        gl_FragColor = vec4(still.rgb / max(still.a, 0.0001), still.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthTest: false, depthWrite: false
  });
  const backdrop = new THREE.Mesh(backdropGeometry, backdropMaterial);
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  signalScene.add(backdrop);

  const framePeriod = 1000 / 30;
  const mobile = matchMedia('(max-width: 760px)');
  let frame = 0;
  let timer = 0;
  let nextFrame = 0;
  let previousTime = 0;
  let active = false;
  let lost = false;
  let ready = false;
  let needsStill = true;
  let compiled = false;
  let revision = 0;

  async function prepare() {
    const job = ++revision;
    compiled = false;
    try {
      renderer.setRenderTarget(cabinet);
      const compileCabinet = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      await Promise.all([compileCabinet, renderer.compileAsync(signalScene, camera)]);
      if (job !== revision) return;
      compiled = true;
      schedule();
    } catch {
      // The CSS TV remains visible if the programs could not be prepared.
    }
  }

  function size() {
    const {clientWidth: width, clientHeight: height} = target;
    if (!width || !height) return;
    // Cap fill cost on large viewports as well as high-density displays.
    const pixelBudget = mobile.matches ? 205_000 : 320_000;
    const ratio = Math.min(devicePixelRatio || 1, mobile.matches ? 1.25 : 1.5,
      Math.sqrt(pixelBudget / (width * height)));
    if (canvas.width === Math.floor(width * ratio) && canvas.height === Math.floor(height * ratio)) return;
    camera.aspect = width / height;
    const viewHeight = Math.max(3.75, (mobile.matches ? 5.6 : 5.8) / camera.aspect);
    camera.position.z = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    cabinet.setSize(canvas.width, canvas.height);
    needsStill = true;
  }

  function draw(now) {
    frame = 0;
    if (!active || lost) return;
    if (now < nextFrame - 1) {
      schedule();
      return;
    }
    if (previousTime) time.value += Math.min(now - previousTime, 100) / 1000;
    previousTime = now;
    // Retain the 30 Hz cadence across refresh rates without catching up missed frames.
    nextFrame = Math.max(now, nextFrame - framePeriod) + framePeriod;
    if (needsStill) {
      renderer.setRenderTarget(cabinet);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      needsStill = false;
    }
    renderer.render(signalScene, camera);
    if (!ready) {
      ready = true;
      target.classList.add('has-renderer');
      performance.mark('as-electron-tv-ready');
    }
    schedule();
  }

  function schedule() {
    if (!active || lost || !compiled || timer || frame) return;
    const delay = nextFrame - performance.now() - 13;
    if (delay <= 0) frame = requestAnimationFrame(draw);
    else timer = setTimeout(() => {
      timer = 0;
      frame = requestAnimationFrame(draw);
    }, delay);
  }

  function cancel() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    timer = frame = 0;
    previousTime = nextFrame = 0;
  }

  function onLost(event) {
    event.preventDefault();
    lost = true;
    revision++;
    cancel();
    canvas.hidden = true;
    target.classList.remove('has-renderer');
  }
  function onRestored() {
    lightStudio();
    lost = ready = false;
    needsStill = true;
    canvas.hidden = false;
    prepare();
  }

  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  size();
  target.append(canvas);
  const resize = new ResizeObserver(size);
  resize.observe(target);
  prepare();

  return {
    setActive(value) {
      if (active === value) return;
      active = value;
      if (active) schedule();
      else cancel();
    },
    dispose() {
      active = false;
      revision++;
      cancel();
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      model.dispose();
      signalMaterial.dispose();
      backdropMaterial.dispose();
      backdropGeometry.dispose();
      cabinet.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      target.classList.remove('has-renderer');
      canvas.remove();
    }
  };
}
