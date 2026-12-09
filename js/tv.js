import * as THREE from '../vendor/three/three.module.js';
import { RoomEnvironment } from '../vendor/three/addons/RoomEnvironment.js';
import { RoundedBoxGeometry } from '../vendor/three/addons/RoundedBoxGeometry.js';

const signalShader = `
varying vec2 vScreenUv;
uniform float signalTime;
uniform float signalPower;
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
  float wake = smoothstep(0.31, 0.91, signalPower);
  float light = smoothstep(0.01, 0.48, signalPower) * (1.0 - wake);
  return image * wake + light * vec3(0.045, 0.115, 0.24) * (0.72 + 0.28 * glow);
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

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function boardTexture(power) {
  return canvasTexture(512, 384, (ctx, w, h) => {
    const random = randomSource(power ? 19 : 51);
    ctx.fillStyle = power ? '#245649' : '#124447';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 165; i++) {
      const x = 16 + random() * (w - 100);
      const y = 15 + random() * (h - 78);
      const run = 9 + random() * 65;
      const drop = 5 + random() * 26;
      ctx.strokeStyle = i % 7 === 0 ? '#8c9360' : power ? '#44816b' : '#287474';
      ctx.lineWidth = i % 7 === 0 ? 2 : 1.15;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + run, y);
      ctx.lineTo(x + run + drop, y + drop);
      ctx.lineTo(x + run + drop, y + drop + 17);
      ctx.stroke();
      ctx.fillStyle = '#bdab72';
      ctx.fillRect(x - 2, y - 2, 4, 4);
      ctx.fillRect(x + run + drop - 2, y + drop + 15, 4, 4);
    }
    ctx.strokeStyle = '#b7cdc1';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.font = '12px monospace';
    ctx.fillStyle = '#e1e8db';
    ctx.fillText(power ? 'PWR / AC IN    HV' : 'MAIN / T-CON    REV 03', 22, 30);
    ['U12', 'CN2', 'R47', 'GND', 'C108', 'TEST', 'F1', 'Q07'].forEach((label, i) => {
      const x = 22 + (i % 4) * 119;
      const y = 130 + Math.floor(i / 4) * 164;
      ctx.fillText(label, x, y);
      ctx.strokeRect(x, y + 6, 20, 11);
    });
  });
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

function buildTV(mobile) {
  const tv = new THREE.Group();
  const resources = new Set();
  const track = resource => {
    resources.add(resource);
    return resource;
  };
  const standard = (color, metalness = 0, roughness = 0.48, extra = {}) =>
    track(new THREE.MeshStandardMaterial({color, metalness, roughness, ...extra}));
  const physical = settings => track(new THREE.MeshPhysicalMaterial(settings));
  const basic = settings => track(new THREE.MeshBasicMaterial(settings));
  const boxGeometry = (w, h, d, radius = 0) => track(radius
    ? new RoundedBoxGeometry(w, h, d, mobile ? 1 : 2, radius)
    : new THREE.BoxGeometry(w, h, d));
  const cylinder = (radius, depth, segments = 12) => {
    const geometry = track(new THREE.CylinderGeometry(radius, radius, depth, mobile ? Math.min(segments, 10) : segments));
    geometry.rotateX(Math.PI / 2);
    return geometry;
  };
  function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }
  function box(parent, material, w, h, d, x = 0, y = 0, z = 0, radius = 0) {
    return mesh(parent, boxGeometry(w, h, d, radius), material, x, y, z);
  }
  function row(parent, geometry, material, positions) {
    const instances = new THREE.InstancedMesh(geometry, material, positions.length);
    const matrix = new THREE.Matrix4();
    positions.forEach(([x, y, z], i) => instances.setMatrixAt(i, matrix.makeTranslation(x, y, z)));
    instances.computeBoundingSphere();
    parent.add(instances);
    return instances;
  }
  function layer(rest, travel, tilt) {
    const group = new THREE.Group();
    group.position.z = rest;
    tv.add(group);
    return {group, rest, travel, tilt};
  }

  const metal = standard(0x2a2d33, 1, 0.35);
  const chamfer = standard(0x666a70, 1, 0.24);
  const brushed = physical({color: 0x383e47, metalness: 1, roughness: 0.37, anisotropy: 0.64});
  const graphite = standard(0x101216, 0.17, 0.47);
  const steel = standard(0x929ba2, 1, 0.43);
  const silver = standard(0xb0b7bb, 0.96, 0.28);
  const black = standard(0x0c1015, 0.12, 0.38);
  const recess = basic({color: 0x080a0e});
  const polyimide = physical({color: 0xb16022, metalness: 0.22, roughness: 0.4, side: THREE.DoubleSide});
  const ceramic = standard(0xa99476, 0.12, 0.43);
  const chipRim = standard(0x87613b, 0.7, 0.29, {emissive: 0xff9c23, emissiveIntensity: 0});
  const indicator = basic({color: 0x8ec6eb});

  const bezel = layer(0.057, 1.55, 0.042);
  for (const y of [-1.373, 1.373]) {
    box(bezel.group, metal, 4.90, 0.032, 0.073, 0, y, 0, 0.009);
    box(bezel.group, chamfer, 4.86, 0.003, 0.004, 0, y + 0.009, 0.036);
  }
  for (const x of [-2.438, 2.438]) box(bezel.group, metal, 0.027, 2.72, 0.073, x, 0, 0, 0.008);
  box(bezel.group, brushed, 0.22, 0.018, 0.018, 0, -1.391, 0.031, 0.004);
  box(bezel.group, indicator, 0.027, 0.003, 0.006, 0, -1.397, 0.042);

  const lcd = layer(0.054, 1.15, 0.062);
  const screen = {signalTime: {value: 0}, signalPower: {value: 0}};
  const glass = physical({
    color: 0x05060a, roughness: 0.075, clearcoat: 1, clearcoatRoughness: 0.06,
    specularIntensity: 0.46, ior: 1.48, envMapIntensity: 0.46
  });
  // Inject the image as panel emission. The physical coat still reflects the room
  // independently of the signal, including when the electronics power off.
  glass.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, screen);
    shader.vertexShader = 'varying vec2 vScreenUv;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>', '#include <uv_vertex>\nvScreenUv = uv;'
    );
    shader.fragmentShader = signalShader + '\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += displaySignal(vScreenUv);'
    );
  };
  const polarizer = physical({
    color: 0x1b2633, metalness: 0.38, roughness: 0.24, iridescence: 0.32,
    iridescenceThicknessRange: [190, 320]
  });
  box(lcd.group, polarizer, 4.858, 2.713, 0.048, 0, 0, -0.011, 0.011);
  mesh(lcd.group, track(new THREE.PlaneGeometry(4.839, 2.696)), glass, 0, 0, 0.021);
  box(lcd.group, polyimide, 0.29, 0.045, 0.022, 0.01, -1.31, -0.046, 0.003);

  const optics = layer(0.004, 0.59, 0.10);
  const diffuser = physical({
    color: 0xd8e9f4, transparent: true, opacity: 0.76, roughness: 0.35,
    transmission: 0.7, thickness: 0.013, ior: 1.45, side: THREE.DoubleSide,
    depthWrite: false, forceSinglePass: true
  });
  const diffusedSheet = mesh(optics.group, track(new THREE.PlaneGeometry(4.75, 2.61)), diffuser);
  diffusedSheet.renderOrder = 1;
  const opticalEdge = standard(0xc9d7df, 0.15, 0.34);
  row(optics.group, boxGeometry(4.75, 0.008, 0.012), opticalEdge, [[0, -1.30, 0], [0, 1.30, 0]]);

  const backlight = layer(-0.027, -0.04, 0.035);
  const reflector = standard(0xcbd4dc, 0.12, 0.62);
  box(backlight.group, reflector, 4.76, 2.62, 0.025, 0, 0, 0, 0.008);
  const rails = [];
  const lenses = [];
  const halos = [];
  const lensCount = mobile ? 9 : 13;
  for (let r = -2; r <= 2; r++) {
    const y = r * 0.48;
    rails.push([0, y, 0.015]);
    for (let c = 0; c < lensCount; c++) {
      const x = (c / (lensCount - 1) - 0.5) * 4.32;
      lenses.push([x, y, 0.025]);
      halos.push([x, y, 0.045]);
    }
  }
  row(backlight.group, boxGeometry(4.5, 0.041, 0.009), silver, rails);
  const lensMaterial = standard(0xc1dcf3, 0.12, 0.22, {emissive: 0x7cb9ff, emissiveIntensity: 0});
  row(backlight.group, cylinder(0.028, 0.023), lensMaterial, lenses);
  const haloMaterial = basic({
    map: track(radialTexture('#a3d1ff', '#3987f340')), color: 0xa0caff, transparent: true,
    opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide
  });
  const halo = row(backlight.group, track(new THREE.PlaneGeometry(0.19, 0.19)), haloMaterial, halos);
  halo.renderOrder = 2;

  const chassis = layer(-0.055, -0.57, 0.038);
  box(chassis.group, steel, 4.81, 2.67, 0.033, 0, 0, 0, 0.009);
  const ribs = Array.from({length: 7}, (_, i) => [(i - 3) * 0.57, 0, 0.019]);
  row(chassis.group, boxGeometry(0.041, 2.23, 0.051, 0.012), steel, ribs);
  row(chassis.group, boxGeometry(4.48, 0.032, 0.049, 0.01), steel, [[0, -1.15, 0.019], [0, 1.15, 0.019]]);
  const vesa = [[-0.67, 0.32], [0.67, 0.32], [-0.67, -0.50], [0.67, -0.50]];
  row(chassis.group, cylinder(0.036, 0.008), graphite, vesa.map(([x, y]) => [x, y, 0.023]));

  const boards = layer(-0.276, -1.12, -0.055);
  const smdPads = [];
  const smdBodies = [];
  const resistors = [];
  const fasteners = [];
  const random = randomSource(2026);
  function populateBoard(x, y, w, h, power) {
    const substrate = power ? 0x244a39 : 0x0b3c40;
    box(boards.group, physical({color: substrate, roughness: 0.35, clearcoat: 0.5}),
      w, h, 0.033, x, y, 0, 0.014);
    const solderMask = physical({
      map: track(boardTexture(power)), roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.25
    });
    mesh(boards.group, track(new THREE.PlaneGeometry(w - 0.017, h - 0.017)), solderMask, x, y, 0.017);
    const count = mobile ? 33 : 72;
    for (let i = 0; i < count; i++) {
      const px = x + (random() - 0.5) * (w - 0.14);
      const py = y + (random() - 0.5) * (h - 0.13);
      const hasCaps = i % 3 === 0;
      smdPads.push([px, py, 0.020]);
      (hasCaps ? smdBodies : resistors).push([px, py, 0.028]);
    }
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
      fasteners.push([x + dx * (w / 2 - 0.065), y + dy * (h / 2 - 0.055), 0.028]);
    }
  }

  const socX = -0.89;
  const socY = -0.27;
  populateBoard(socX, socY - 0.10, 1.66, 1.17, false);
  populateBoard(0.92, -0.38, 1.36, 1.08, true);
  row(boards.group, boxGeometry(0.052, 0.024, 0.008), silver, smdPads);
  row(boards.group, boxGeometry(0.026, 0.022, 0.016), ceramic, smdBodies);
  row(boards.group, boxGeometry(0.025, 0.019, 0.016), black, resistors);
  row(boards.group, cylinder(0.026, 0.011), silver, fasteners);
  const icPositions = [[-1.49,-0.65],[-1.36,0.01],[-0.43,-0.59],[-0.35,-0.12]];
  row(boards.group, boxGeometry(0.15, 0.10, 0.035, 0.007), black, icPositions.map(([x,y]) => [x,y,0.047]));
  const pins = [];
  for (const [x,y] of icPositions) for (let i = -2; i <= 2; i++) {
    pins.push([x + i * 0.024, y - 0.055, 0.028], [x + i * 0.024, y + 0.055, 0.028]);
  }
  row(boards.group, boxGeometry(0.011, 0.032, 0.013), silver, pins);
  box(boards.group, chipRim, 0.34, 0.29, 0.034, socX, socY, 0.045, 0.014);
  box(boards.group, black, 0.308, 0.258, 0.028, socX, socY, 0.067, 0.010);
  function heatSink(x, y, w, h, z, fins) {
    box(boards.group, brushed, w, h, 0.027, x, y, z, 0.008);
    row(boards.group, boxGeometry(0.014, h * 0.96, 0.089), silver,
      Array.from({length: fins}, (_, i) => [x + w * (i / (fins - 1) - 0.5) * 0.87, y, z + 0.052]));
  }
  heatSink(socX, socY, 0.274, 0.226, 0.085, mobile ? 5 : 7);
  heatSink(1.31, -0.51, 0.31, 0.49, 0.072, 6);

  const transformerX = 0.72;
  const transformerY = -0.29;
  const copper = standard(0xad5b27, 0.83, 0.31);
  const ferrite = standard(0x30343b, 0.19, 0.62);
  box(boards.group, ferrite, 0.34, 0.33, 0.12, transformerX, transformerY, 0.077, 0.016);
  row(boards.group, boxGeometry(0.022, 0.27, 0.083, 0.007), copper,
    Array.from({length: mobile ? 8 : 11}, (_, i) => [transformerX - 0.12 + i * (mobile ? 0.033 : 0.024), transformerY, 0.139]));
  row(boards.group, boxGeometry(0.34, 0.036, 0.06), ferrite,
    [[transformerX, transformerY + 0.14, 0.153], [transformerX, transformerY - 0.14, 0.153]]);
  const capPositions = [[0.45,-0.65],[0.71,-0.68],[0.99,-0.68],[1.33,0.01],[0.37,-0.09]];
  row(boards.group, cylinder(0.079, 0.17, 18), graphite, capPositions.map(([x,y]) => [x,y,0.104]));
  row(boards.group, cylinder(0.073, 0.007, 18), silver, capPositions.map(([x,y]) => [x,y,0.193]));
  row(boards.group, boxGeometry(0.067, 0.003, 0.004), graphite, capPositions.map(([x,y]) => [x,y,0.198]));
  row(boards.group, boxGeometry(0.003, 0.067, 0.004), graphite, capPositions.map(([x,y]) => [x,y,0.198]));

  const plasticBump = track(canvasTexture(128, 128, (ctx, w, h) => {
    const pixels = ctx.createImageData(w, h);
    const grain = randomSource(11);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const value = 102 + grain() * 52;
      pixels.data.set([value, value, value, 255], i);
    }
    ctx.putImageData(pixels, 0, 0);
  }, false));
  plasticBump.wrapS = plasticBump.wrapT = THREE.RepeatWrapping;
  plasticBump.repeat.set(22, 14);
  plasticBump.anisotropy = 4;
  const plastic = standard(0x17191e, 0.04, 0.7, {bumpMap: plasticBump, bumpScale: 0.012});
  const cover = layer(-0.075, -1.86, 0.16);
  box(cover.group, plastic, 4.87, 2.73, 0.036, 0, 0, -0.018, 0.014);
  box(cover.group, plastic, 4.17, 1.38, 0.24, 0, -0.63, -0.115, 0.065);
  const vents = Array.from({length: mobile ? 20 : 32}, (_, i) => {
    const count = mobile ? 20 : 32;
    return [(i / (count - 1) - 0.5) * 3.64, -1.13, -0.234];
  });
  row(cover.group, boxGeometry(0.081, 0.009, 0.004), recess, vents);
  row(cover.group, boxGeometry(0.081, 0.004, 0.004), graphite, vents.map(([x,y,z]) => [x,y - 0.007,z]));
  row(cover.group, cylinder(0.053, 0.008), steel, vesa.map(([x,y]) => [x,y,y > 0 ? -0.039 : -0.234]));
  row(cover.group, cylinder(0.031, 0.010), recess, vesa.map(([x,y]) => [x,y,y > 0 ? -0.044 : -0.239]));
  box(cover.group, graphite, 0.71, 0.37, 0.011, -1.50, -0.74, -0.231, 0.018);
  const ports = Array.from({length: 3}, (_, i) => [-1.67 + i * 0.175, -0.71, -0.241]);
  row(cover.group, boxGeometry(0.128, 0.051, 0.016, 0.009), silver, ports);
  row(cover.group, boxGeometry(0.098, 0.028, 0.010, 0.005), recess, ports.map(([x,y,z]) => [x,y,z - 0.011]));
  row(cover.group, boxGeometry(0.071, 0.004, 0.005), copper, ports.map(([x,y,z]) => [x,y + 0.005,z - 0.016]));
  box(cover.group, silver, 0.12, 0.075, 0.012, -1.65, -0.83, -0.241, 0.004);
  box(cover.group, recess, 0.095, 0.055, 0.011, -1.65, -0.83, -0.254, 0.004);

  const stand = new THREE.Group();
  tv.add(stand);
  for (const x of [-1.61, 1.61]) {
    box(stand, brushed, 0.097, 0.193, 0.108, x, -1.427, -0.19, 0.018);
    const foot = box(stand, brushed, 0.122, 0.042, 0.66, x, -1.542, -0.15, 0.018);
    foot.rotation.y = Math.sign(x) * 0.19;
    box(stand, graphite, 0.086, 0.012, 0.32, x, -1.568, -0.16, 0.005);
  }

  const screws = new THREE.Group();
  tv.add(screws);
  const screwPositions = [[-2.20,1.12,-0.116],[2.20,1.12,-0.116],[-1.91,-0.99,-0.314],[1.91,-0.99,-0.314]];
  row(screws, cylinder(0.032, 0.018), steel, screwPositions);
  row(screws, cylinder(0.014, 0.06), silver, screwPositions.map(([x,y,z]) => [x,y,z + 0.033]));
  row(screws, boxGeometry(0.038, 0.007, 0.004), recess, screwPositions.map(([x,y,z]) => [x,y,z - 0.011]));
  row(screws, boxGeometry(0.007, 0.038, 0.004), recess, screwPositions.map(([x,y,z]) => [x,y,z - 0.011]));

  const ribbonMap = track(canvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#b46129';
    ctx.fillRect(0, 0, w, h);
    for (let x = 7; x < w - 5; x += 4) {
      ctx.fillStyle = '#e9a052';
      ctx.fillRect(x, 0, 1, h);
    }
  }));
  const ribbonMaterial = physical({
    map: ribbonMap, roughness: 0.4, metalness: 0.24, side: THREE.DoubleSide, clearcoat: 0.26
  });
  const ribbonSegments = 24;
  const ribbonGeometry = track(new THREE.PlaneGeometry(0.19, 1, 1, ribbonSegments));
  const ribbon = mesh(tv, ribbonGeometry, ribbonMaterial);
  ribbon.frustumCulled = false;
  const ribbonPoints = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const ribbonCurve = new THREE.CubicBezierCurve3(...ribbonPoints);
  const point = new THREE.Vector3();

  function shapeRibbon(spread) {
    lcd.group.updateMatrix();
    boards.group.updateMatrix();
    const start = ribbonPoints[0].set(0.01, -1.30, -0.057).applyMatrix4(lcd.group.matrix);
    ribbonPoints[1].set(start.x, start.y - 0.54, start.z - 0.19 * spread);
    const end = ribbonPoints[3].set(-0.35, -0.87, 0.044).applyMatrix4(boards.group.matrix);
    ribbonPoints[2].set(end.x, end.y - 1.05 - spread * 0.45, end.z + 0.17 * spread);
    const vertices = ribbonGeometry.attributes.position;
    for (let i = 0; i <= ribbonSegments; i++) {
      ribbonCurve.getPoint(i / ribbonSegments, point);
      vertices.setXYZ(i * 2, point.x - 0.095, point.y, point.z);
      vertices.setXYZ(i * 2 + 1, point.x + 0.095, point.y, point.z);
    }
    vertices.needsUpdate = true;
    ribbonGeometry.computeVertexNormals();
  }

  const shadowMap = track(radialTexture('#000c', '#0007'));
  const shadow = mesh(tv, track(new THREE.PlaneGeometry(5.7, 1.75)),
    basic({map: shadowMap, transparent: true, depthWrite: false, opacity: 0.84, toneMapped: false}),
    0, -1.583, -0.19);
  shadow.rotation.x = -Math.PI / 2;

  return {
    tv, layers: [bezel, lcd, optics, backlight, chassis, boards, cover], stand, screen, boards,
    chipRim, lensMaterial, haloMaterial, shadow, screws, ribbon, shapeRibbon,
    dispose() {
      tv.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
      resources.forEach(resource => resource.dispose());
    }
  };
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
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const mobile = matchMedia('(max-width: 760px)').matches;
  renderer.transmissionResolutionScale = mobile ? 0.45 : 0.65;
  const pmrem = new THREE.PMREMGenerator(renderer);
  let roomMap;
  function lightStudio() {
    const room = new RoomEnvironment();
    roomMap?.dispose();
    roomMap = pmrem.fromScene(room, 0.04);
    scene.environment = roomMap.texture;
    scene.environmentIntensity = 0.84;
    scene.environmentRotation.set(0, -0.5, 0);
    room.dispose();
  }
  lightStudio();

  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 55);
  const model = buildTV(mobile);
  const {tv, layers, stand, screen, boards, chipRim, lensMaterial, haloMaterial, shadow, screws, ribbon} = model;
  scene.add(tv);
  const key = new THREE.DirectionalLight(0xeaf1ff, 1.15);
  key.position.set(-3, 5, 4);
  const rim = new THREE.DirectionalLight(0x377dff, 1.8);
  rim.position.set(4, 1, -6);
  const fill = new THREE.DirectionalLight(0xffdfbd, 0.45);
  fill.position.set(3, -1, 3);
  scene.add(key, rim, fill);

  let target;
  let onHero = true;
  let onStory = false;
  let frame = 0;
  let pointerX = 0;
  let pointerY = 0;
  let rotationX = 0;
  let rotationY = 0;
  let energy = 0;
  let previousTime = 0;
  let suspended = false;
  const inspectionOffset = new THREE.Vector3();
  const inverseRotation = new THREE.Quaternion();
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
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, matchMedia('(max-width: 760px)').matches ? 1.5 : 2));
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
    const turn = ramp(t, 0.11, 0.35) * (1 - ramp(t, 0.73, 0.96));
    const seconds = now / 1000;
    const idle = Math.sin(seconds * 0.68);
    const response = 1 - Math.exp(-(now - previousTime) / 100);
    previousTime = now;
    const yaw = isStory
      ? -0.26 - turn * 0.89 + ramp(t, 0.79, 0.99) * 0.33
      : -0.28 + idle * 0.07 + pointerX * 0.073;
    const pitch = isStory ? 0.08 + spread * 0.1 : 0.105 + pointerY * 0.057;
    rotationX += (pitch - rotationX) * response;
    rotationY += (yaw - rotationY) * response;
    tv.rotation.set(rotationX, rotationY, isStory ? spread * -0.026 : -0.013);
    tv.position.set(-focus * 0.28, isStory ? 0.05 + focus * 0.09 : -0.03 + idle * 0.024, 0);
    tv.scale.setScalar(1 - focus * 0.11);
    for (const [index, {group, rest, travel, tilt}] of layers.entries()) {
      const separation = ramp(t, 0.105 + index * 0.011, 0.42 + index * 0.013)
        * (1 - ramp(t, 0.72 + (layers.length - index) * 0.009, 0.96));
      group.position.z = rest + separation * travel;
      group.position.y = separation * travel * 0.13;
      group.rotation.y = separation * tilt;
      group.rotation.x = separation * tilt * 0.5;
      // The enclosed parts are invisible through the assembled cabinet.
      group.visible = index < 2 || index === layers.length - 1 || spread > 0.014;
    }
    // Once the mounting points are exposed, bring the boards into view for inspection.
    inverseRotation.copy(tv.quaternion).invert();
    inspectionOffset.set(-0.12, 0.55, 4.55).applyQuaternion(inverseRotation).multiplyScalar(focus);
    boards.group.position.x = inspectionOffset.x;
    boards.group.position.y += inspectionOffset.y;
    boards.group.position.z += inspectionOffset.z;
    boards.group.rotation.y += focus * 0.88;
    boards.group.scale.setScalar(1 - focus * 0.22);
    const coverLayer = layers.at(-1);
    coverLayer.group.position.z -= focus * 0.19;
    screws.position.z = coverLayer.group.position.z - coverLayer.rest
      - 0.52 * ramp(t, 0.08, 0.19) * (1 - ramp(t, 0.77, 0.94));
    screws.position.y = coverLayer.group.position.y - spread * 0.08;
    stand.position.set(0, -spread * 0.33, -spread * 0.32);
    shadow.position.y = -1.583 + stand.position.y;
    shadow.material.opacity = 0.85 - spread * 0.49;
    ribbon.visible = spread > 0.018;
    if (ribbon.visible) model.shapeRibbon(spread);
    chipRim.emissiveIntensity = focus * (2.8 + Math.sin(seconds * 6) * 0.48);
    lensMaterial.emissiveIntensity = spread * 0.95;
    haloMaterial.opacity = spread * 0.48;
    energy += ((powerOn() ? 1 : 0) - energy) * response * 0.48;
    screen.signalTime.value = seconds;
    screen.signalPower.value = isStory ? 1 - ramp(t, 0.1, 0.3) + ramp(t, 0.84, 1) : energy;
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
    lightStudio();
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
    model.dispose();
    roomMap.dispose();
    pmrem.dispose();
    target?.classList.remove('has-renderer');
    renderer.domElement.remove();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
