import * as THREE from "three";

export type EagleHandle = {
  setScroll: (value: number) => void;
  setPaused: (value: boolean) => void;
  dispose: () => void;
};

type Quality = "high" | "low";

function hash(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function addPoint(
  positions: number[],
  wings: number[],
  alongs: number[],
  seeds: number[],
  kinds: number[],
  x: number,
  y: number,
  z: number,
  wing: number,
  along: number,
  seed: number,
  kind: number,
) {
  positions.push(x, y, z);
  wings.push(wing);
  alongs.push(along);
  seeds.push(seed);
  kinds.push(kind);
}

function qualityFeathers(count: number) {
  return count > 8000 ? 28 : 16;
}

function buildCloud(count: number) {
  const positions: number[] = [];
  const wings: number[] = [];
  const alongs: number[] = [];
  const seeds: number[] = [];
  const kinds: number[] = [];

  const push = (x: number, y: number, z: number, wing: number, along: number, seed: number, kind: number) => {
    addPoint(positions, wings, alongs, seeds, kinds, x, y, z, wing, along, seed, kind);
  };

  const bodyCount = Math.floor(count * 0.08);
  for (let i = 0; i < bodyCount; i += 1) {
    const u = hash(i + 1);
    const v = hash(i + 9);
    const x = -0.18 + u * 0.72;
    const taper = 0.16 + Math.sin(u * Math.PI) * 0.1;
    const y = -0.02 + (v - 0.5) * taper * 2;
    push(x, y, (hash(i + 17) - 0.5) * 0.16, 0, u, hash(i + 3), 0);
  }

  const headCount = Math.floor(count * 0.07);
  for (let i = 0; i < headCount; i += 1) {
    const a = hash(i + 21) * Math.PI * 2;
    const r = Math.sqrt(hash(i + 33)) * 0.08;
    push(-0.38 + Math.cos(a) * r * 1.05, 0.12 + Math.sin(a) * r * 0.9, (hash(i + 41) - 0.5) * 0.08, 0, hash(i), hash(i + 5), 1);
  }

  const beakCount = Math.max(36, Math.floor(count * 0.015));
  for (let i = 0; i < beakCount; i += 1) {
    const t = i / beakCount;
    const width = (1 - t) * 0.035;
    push(-0.48 - t * 0.22, 0.1 - t * 0.06 + (hash(i) - 0.5) * width, (hash(i + 4) - 0.5) * width, 0, t, hash(i + 8), 2);
  }

  for (let i = 0; i < 24; i += 1) {
    push(-0.4 + (hash(i) - 0.5) * 0.025, 0.15 + (hash(i + 2) - 0.5) * 0.025, 0.06, 0, 0, 0.4, 3);
  }

  const feathers = qualityFeathers(count);
  const samples = count > 8000 ? 36 : 22;
  for (let feather = 0; feather < feathers; feather += 1) {
    const spread = feather / Math.max(1, feathers - 1);
    const angle = 0.35 + spread * 1.05;
    const length = 0.85 + spread * 0.95;
    for (let sample = 0; sample < samples; sample += 1) {
      const along = sample / (samples - 1);
      const bend = Math.sin(along * Math.PI) * 0.08;
      const x = 0.02 + Math.cos(angle) * length * along;
      const y = 0.04 + Math.sin(angle) * length * along + bend;
      const z = 0.05 + along * 0.12;
      push(x, y, z, 1, along, hash(feather * 9 + sample), 4);
      if (sample % 2 === 0) {
        push(x + 0.015, y - 0.02 * along, z + 0.01, 1, along, hash(sample + feather), 4);
      }
    }
  }

  for (let feather = 0; feather < Math.floor(feathers * 0.7); feather += 1) {
    const spread = feather / Math.max(1, feathers * 0.7 - 1);
    const angle = -0.15 - spread * 0.7;
    const length = 0.7 + spread * 0.55;
    for (let sample = 0; sample < samples; sample += 1) {
      const along = sample / (samples - 1);
      const x = 0.08 + Math.cos(angle) * length * along;
      const y = -0.02 + Math.sin(angle) * length * along;
      push(x, y, -0.06 - along * 0.08, -1, along, hash(feather + sample + 20), 4);
    }
  }

  for (let feather = 0; feather < 7; feather += 1) {
    const fan = (feather - 3) * 0.07;
    for (let sample = 0; sample < 16; sample += 1) {
      const along = sample / 15;
      push(0.5 + along * 0.55, -0.04 - along * 0.28 + fan * along, fan, 0, along, hash(feather + sample), 5);
    }
  }

  const dust = Math.max(80, Math.floor(count * 0.08));
  for (let i = 0; i < dust; i += 1) {
    addPoint(
      positions,
      wings,
      alongs,
      seeds,
      kinds,
      (hash(i + 200) - 0.3) * 3.2,
      (hash(i + 220) - 0.5) * 2.2,
      (hash(i + 240) - 0.5) * 1.6,
      0,
      hash(i + 260),
      hash(i + 13),
      6,
    );
  }

  return {
    positions: new Float32Array(positions),
    wings: new Float32Array(wings),
    alongs: new Float32Array(alongs),
    seeds: new Float32Array(seeds),
    kinds: new Float32Array(kinds),
    count: positions.length / 3,
  };
}

const vertexShader = `
float hashish(float n) {
  return fract(sin(n * 91.7) * 43758.5453);
}
attribute float aWing;
attribute float aAlong;
attribute float aSeed;
attribute float aKind;
uniform float uTime;
uniform float uScroll;
uniform float uBlink;
uniform vec2 uMouse;
uniform float uPixel;
varying float vKind;
varying float vGlow;
varying float vAlpha;

void main() {
  vec3 p = position;
  float flap = sin(uTime * 0.62) * 0.16;
  float breath = sin(uTime * 0.9) * 0.015;
  if (aKind < 5.5) {
    p.y += breath;
  }
  if (aWing != 0.0) {
    float shoulder = 0.02;
    float angle = flap * aWing * (0.35 + aAlong);
    float cy = cos(angle);
    float sy = sin(angle);
    float y = p.y - shoulder;
    p.y = shoulder + y * cy - p.z * sy * 0.35;
    p.z = p.z * cy + y * sy;
    p.x += sin(uTime * 0.62 + aAlong * 2.0) * 0.015 * aAlong;
  }
  if (aKind > 0.5 && aKind < 1.5) {
    p.x += sin(uTime * 0.35) * 0.012;
    p.y += cos(uTime * 0.28) * 0.008;
  }
  if (aKind > 2.5 && aKind < 3.5) {
    p.y *= mix(1.0, 0.15, uBlink);
  }
  float energy = 0.5 + 0.5 * sin(uTime * 1.4 + aAlong * 8.0 + aSeed * 6.0);
  p += normalize(vec3(aSeed - 0.5, hashish(aSeed), aAlong - 0.5)) * energy * 0.004;
  float dissolve = smoothstep(0.05, 0.85, uScroll);
  p += vec3(aSeed - 0.2, aAlong, (aSeed - 0.5)) * dissolve * (0.8 + aAlong);
  p.x += uMouse.x * 0.08;
  p.y += uMouse.y * 0.05;
  vKind = aKind;
  vGlow = energy;
  vAlpha = (1.0 - dissolve) * (aKind > 5.5 ? 0.28 : 0.62);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = aKind > 5.5 ? 1.8 : (aKind > 2.5 && aKind < 3.5 ? 7.0 : 3.1 + aAlong * 1.5);
  gl_PointSize = size * uPixel * (20.0 / -mv.z);
}
`;

const fragmentShader = `
varying float vKind;
varying float vGlow;
varying float vAlpha;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  vec3 white = vec3(0.93, 0.97, 1.0);
  vec3 blue = vec3(0.35, 0.68, 1.0);
  vec3 gold = vec3(0.95, 0.82, 0.55);
  vec3 color = mix(white, blue, 0.35 + vGlow * 0.4);
  if (vKind > 2.5 && vKind < 3.5) color = mix(vec3(0.7, 0.9, 1.0), vec3(1.0), 0.4);
  if (vKind > 1.5 && vKind < 2.5) color = gold;
  if (vKind > 5.5) color = mix(blue, white, 0.3);
  float alpha = core * vAlpha;
  gl_FragColor = vec4(color, alpha);
}
`;

export function createEagle(canvas: HTMLCanvasElement, quality: Quality): EagleHandle | null {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: quality === "high", powerPreference: "high-performance" });
  if (!renderer.getContext()) {
    renderer.forceContextLoss();
    renderer.dispose();
    return null;
  }
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 20);
  camera.position.set(0.15, 0.05, 3.4);

  const cloud = buildCloud(quality === "high" ? 14000 : 5200);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(cloud.positions, 3));
  geometry.setAttribute("aWing", new THREE.BufferAttribute(cloud.wings, 1));
  geometry.setAttribute("aAlong", new THREE.BufferAttribute(cloud.alongs, 1));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(cloud.seeds, 1));
  geometry.setAttribute("aKind", new THREE.BufferAttribute(cloud.kinds, 1));

  const uniforms = {
    uTime: { value: 0 },
    uScroll: { value: 0 },
    uBlink: { value: 0 },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uPixel: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.position.set(0.62, 0.02, 0);
  points.scale.setScalar(0.95);
  points.rotation.y = -0.12;
  scene.add(points);

  let paused = false;
  let scroll = 0;
  let frame = 0;
  let raf = 0;
  const mouse = { x: 0, y: 0 };
  const start = performance.now();

  const resize = () => {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    const pixel = Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.75 : 1.25);
    renderer.setPixelRatio(pixel);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    uniforms.uPixel.value = pixel;
    if (width < 800) {
      points.position.set(0.18, 0.78, 0);
      points.scale.setScalar(0.46);
      camera.position.set(0, 0.42, 3.4);
    } else {
      points.position.set(0.62, 0.02, 0);
      points.scale.setScalar(0.95);
      camera.position.set(0.08, 0.02, 3.3);
    }
  };

  const onMove = (event: PointerEvent) => {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -((event.clientY / window.innerHeight) * 2 - 1);
  };

  const draw = (now: number) => {
    const elapsed = (now - start) / 1000;
    const loop = elapsed % 10;
    uniforms.uTime.value = reduced ? 1.2 : loop;
    const blinkPhase = loop % 4.2;
    uniforms.uBlink.value = !reduced && blinkPhase > 4.02 ? 1 : 0;
    uniforms.uScroll.value = scroll;
    uniforms.uMouse.value.set(mouse.x, mouse.y);
    renderer.render(scene, camera);
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (paused || document.hidden) return;
    frame += 1;
    if (quality === "low" && frame % 2 === 1) return;
    draw(now);
  };

  resize();
  draw(performance.now());
  if (!reduced) raf = requestAnimationFrame(tick);
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onMove);

  return {
    setScroll(value: number) {
      scroll = Math.min(1, Math.max(0, value));
      if (reduced || paused) draw(performance.now());
    },
    setPaused(value: boolean) {
      paused = value;
    },
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      geometry.dispose();
      material.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
    },
  };
}
