import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export type EagleHandle = {
  setScroll: (value: number) => void;
  setPaused: (value: boolean) => void;
  dispose: () => void;
};

export type EagleFailure = "webgl" | "model";

export class EagleLoadError extends Error {
  reason: EagleFailure;
  constructor(reason: EagleFailure, message: string) {
    super(message);
    this.reason = reason;
  }
}

type Quality = "high" | "low";

type EagleUniforms = {
  uTime: { value: number };
  uFlap: { value: number };
  uScroll: { value: number };
  uOpacity: { value: number };
  uPixel: { value: number };
  uMap: { value: THREE.Texture | null };
  uHasMap: { value: number };
};

const DEFORM = `
float hash11(float n) {
  return fract(sin(n * 127.1) * 43758.5453);
}
vec3 deformEagle(vec3 p, float flap, float time, float scroll) {
  float wing = smoothstep(0.22, 0.82, abs(p.x));
  float angle = flap * wing * sign(p.x + 0.0001);
  float cs = cos(angle);
  float sn = sin(angle);
  float px = p.x;
  float py = p.y - 0.02;
  p.x = px * cs - py * sn;
  p.y = 0.02 + px * sn + py * cs;
  p.y += wing * 0.18;
  p.y += sin(time * 0.9) * 0.012;
  float dissolve = smoothstep(0.02, 0.7, scroll);
  vec3 outward = normalize(p + vec3(0.001, 0.04, 0.001));
  p += outward * dissolve * (0.22 + wing * 0.55);
  p.x += dissolve * (0.1 + wing * 0.28);
  p.y += dissolve * (0.08 + wing * 0.22);
  return p;
}
vec3 flowDir(vec3 p) {
  float wing = smoothstep(0.16, 0.7, abs(p.x));
  vec3 body = normalize(vec3(sign(p.x + 0.0001) * 0.08, 0.12, -1.0));
  vec3 wingDir = normalize(vec3(sign(p.x + 0.0001), 0.48, -0.12));
  return normalize(mix(body, wingDir, wing));
}
`;

function hash(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function firstMesh(root: THREE.Object3D): THREE.Mesh | null {
  let found: THREE.Mesh | null = null;
  root.traverse((obj) => {
    if (!found && (obj as THREE.Mesh).isMesh) found = obj as THREE.Mesh;
  });
  return found;
}

function sampleSurface(mesh: THREE.Mesh, count: number, wingBias = 0) {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const index = geometry.getIndex();
  const triCount = index ? index.count / 3 : position.count / 3;
  const areas: number[] = [];
  let total = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const read = (tri: number, corner: number, target: THREE.Vector3) => {
    const i = index ? index.getX(tri * 3 + corner) : tri * 3 + corner;
    target.fromBufferAttribute(position, i);
  };
  for (let tri = 0; tri < triCount; tri += 1) {
    read(tri, 0, a);
    read(tri, 1, b);
    read(tri, 2, c);
    const area = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() * 0.5;
    const midX = (a.x + b.x + c.x) / 3;
    const wing = Math.min(1, Math.max(0, (Math.abs(midX) - 0.18) / 0.55));
    total += area * (1 + wing * wingBias);
    areas.push(total);
  }

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const seeds = new Float32Array(count);
  const na = new THREE.Vector3();
  const nb = new THREE.Vector3();
  const nc = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < count; i += 1) {
    const pick = hash(i + 3) * total;
    let tri = 0;
    while (tri < areas.length - 1 && areas[tri] < pick) tri += 1;
    let u = hash(i + 11);
    let v = hash(i + 19);
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const w = 1 - u - v;
    read(tri, 0, a);
    read(tri, 1, b);
    read(tri, 2, c);
    positions[i * 3] = a.x * w + b.x * u + c.x * v;
    positions[i * 3 + 1] = a.y * w + b.y * u + c.y * v;
    positions[i * 3 + 2] = a.z * w + b.z * u + c.z * v;
    if (normal) {
      const ia = index ? index.getX(tri * 3) : tri * 3;
      const ib = index ? index.getX(tri * 3 + 1) : tri * 3 + 1;
      const ic = index ? index.getX(tri * 3 + 2) : tri * 3 + 2;
      na.fromBufferAttribute(normal, ia);
      nb.fromBufferAttribute(normal, ib);
      nc.fromBufferAttribute(normal, ic);
      n.copy(na).multiplyScalar(w).addScaledVector(nb, u).addScaledVector(nc, v).normalize();
    } else {
      n.set(0, 1, 0);
    }
    normals[i * 3] = n.x;
    normals[i * 3 + 1] = n.y;
    normals[i * 3 + 2] = n.z;
    if (uv) {
      const ia = index ? index.getX(tri * 3) : tri * 3;
      const ib = index ? index.getX(tri * 3 + 1) : tri * 3 + 1;
      const ic = index ? index.getX(tri * 3 + 2) : tri * 3 + 2;
      uvs[i * 2] = uv.getX(ia) * w + uv.getX(ib) * u + uv.getX(ic) * v;
      uvs[i * 2 + 1] = uv.getY(ia) * w + uv.getY(ib) * u + uv.getY(ic) * v;
    }
    seeds[i] = hash(i + 29);
  }

  const sampled = new THREE.BufferGeometry();
  sampled.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  sampled.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  sampled.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  sampled.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  return sampled;
}

function flowAt(x: number) {
  const wing = Math.min(1, Math.max(0, (Math.abs(x) - 0.16) / 0.54));
  const sx = Math.sign(x || 1);
  const body = new THREE.Vector3(sx * 0.08, 0.12, -1).normalize();
  const wingDir = new THREE.Vector3(sx, 0.48, -0.12).normalize();
  return body.lerp(wingDir, wing).normalize();
}

function makeFilamentGeometry(surface: THREE.BufferGeometry, count: number) {
  const src = surface.getAttribute("position");
  const uv = surface.getAttribute("uv");
  const seed = surface.getAttribute("aSeed");
  const take = Math.min(count, src.count);
  const positions = new Float32Array(take * 3);
  const uvs = new Float32Array(take * 2);
  const seeds = new Float32Array(take);
  const flows = new Float32Array(take * 3);
  const lengths = new Float32Array(take);
  const step = Math.max(1, Math.floor(src.count / take));
  for (let i = 0; i < take; i += 1) {
    const s = (i * step) % src.count;
    const x = src.getX(s);
    const y = src.getY(s);
    const z = src.getZ(s);
    const dir = flowAt(x);
    const wing = Math.min(1, Math.max(0, (Math.abs(x) - 0.16) / 0.54));
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    uvs[i * 2] = uv.getX(s);
    uvs[i * 2 + 1] = uv.getY(s);
    seeds[i] = seed.getX(s);
    flows[i * 3] = dir.x;
    flows[i * 3 + 1] = dir.y;
    flows[i * 3 + 2] = dir.z;
    lengths[i] = 0.08 + hash(i + 41) * 0.1 + wing * 0.16;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute("aFlow", new THREE.BufferAttribute(flows, 3));
  geometry.setAttribute("aLen", new THREE.BufferAttribute(lengths, 1));
  return geometry;
}

function makeTrailGeometry(quality: Quality) {
  const curves: THREE.Vector3[][] = [];
  const tips = [
    new THREE.Vector3(0.94, 0.32, 0.38),
    new THREE.Vector3(-0.94, 0.32, 0.38),
    new THREE.Vector3(0.62, 0.28, 0.22),
    new THREE.Vector3(-0.55, 0.26, 0.18),
    new THREE.Vector3(0.12, 0.06, 0.08),
    new THREE.Vector3(0.0, -0.18, -0.42),
  ];
  const strands = quality === "high" ? 18 : 8;
  tips.forEach((tip, tipIndex) => {
    for (let s = 0; s < strands; s += 1) {
      const seed = tipIndex * 17 + s * 3;
      const side = Math.sign(tip.x || (s % 2 === 0 ? 1 : -1));
      const lift = 0.22 + hash(seed) * 0.55;
      const back = 0.2 + hash(seed + 2) * 0.62;
      const out = 0.06 + hash(seed + 4) * 0.2;
      const drop = hash(seed + 6) > 0.5;
      curves.push([
        tip.clone(),
        tip.clone().add(new THREE.Vector3(side * out * 0.4, lift * 0.4, -back * 0.16)),
        tip.clone().add(new THREE.Vector3(side * out, lift * (drop ? 0.3 : 0.95), -back * 0.48)),
        tip.clone().add(new THREE.Vector3(side * (out + 0.16), drop ? -0.22 : lift * 0.55, -back)),
        tip.clone().add(new THREE.Vector3(side * (out + 0.28), drop ? -0.48 : 0.08, -back * 1.2)),
      ]);
    }
  });
  const samples = quality === "high" ? 30 : 16;
  const pointCount = curves.length * samples;
  const pointPos = new Float32Array(pointCount * 3);
  const pointSeed = new Float32Array(pointCount);
  const pointFlow = new Float32Array(pointCount * 3);
  const pointLen = new Float32Array(pointCount);
  const uvs = new Float32Array(pointCount * 2);
  let point = 0;
  curves.forEach((pts, curveIndex) => {
    const sampled = new THREE.CatmullRomCurve3(pts).getPoints(samples - 1);
    sampled.forEach((p, i) => {
      const next = sampled[Math.min(samples - 1, i + 1)];
      const dir = next.clone().sub(p);
      if (dir.lengthSq() < 1e-6) dir.set(0.2, 0.1, -0.4);
      dir.normalize();
      pointPos[point * 3] = p.x;
      pointPos[point * 3 + 1] = p.y;
      pointPos[point * 3 + 2] = p.z;
      pointSeed[point] = hash(curveIndex * 13 + i);
      pointFlow[point * 3] = dir.x;
      pointFlow[point * 3 + 1] = dir.y;
      pointFlow[point * 3 + 2] = dir.z;
      pointLen[point] = 0.07 + hash(curveIndex + i) * 0.05;
      point += 1;
    });
  });
  const points = new THREE.BufferGeometry();
  points.setAttribute("position", new THREE.BufferAttribute(pointPos, 3));
  points.setAttribute("aSeed", new THREE.BufferAttribute(pointSeed, 1));
  points.setAttribute("aFlow", new THREE.BufferAttribute(pointFlow, 3));
  points.setAttribute("aLen", new THREE.BufferAttribute(pointLen, 1));
  points.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return points;
}

function makeStreakMaterial(uniforms: EagleUniforms, trail: boolean) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime;
      uniform float uFlap;
      uniform float uScroll;
      uniform float uPixel;
      attribute float aSeed;
      attribute float aLen;
      attribute vec3 aFlow;
      varying float vSeed;
      varying vec3 vLocal;
      varying vec2 vUv;
      varying vec2 vDir;
      ${DEFORM}
      void main() {
        vSeed = aSeed;
        vLocal = position;
        vUv = uv;
        vec3 flow = length(aFlow) > 0.001 ? normalize(aFlow) : flowDir(position);
        float cycle = fract(uTime * (0.09 + aSeed * 0.07) + aSeed);
        vec3 origin = position + flow * cycle * ${trail ? "0.05" : "0.016"};
        vec3 p0 = deformEagle(origin, uFlap, uTime, uScroll);
        vec3 p1 = deformEagle(origin + flow * aLen, uFlap, uTime, uScroll);
        vec3 outward = normalize(flow + vec3(0.02, 0.18, 0.0));
        p0 += outward * uScroll * (0.38 + aSeed * 0.8);
        p1 += outward * uScroll * (0.38 + aSeed * 0.8);
        vec4 mv0 = viewMatrix * modelMatrix * vec4(p0, 1.0);
        vec4 mv1 = viewMatrix * modelMatrix * vec4(p1, 1.0);
        vec4 clip0 = projectionMatrix * mv0;
        vec4 clip1 = projectionMatrix * mv1;
        vec2 delta = clip1.xy / max(0.0001, clip1.w) - clip0.xy / max(0.0001, clip0.w);
        vDir = length(delta) > 0.0001 ? normalize(vec2(delta.x, -delta.y)) : vec2(1.0, 0.0);
        gl_Position = clip0;
        float wing = smoothstep(0.16, 0.74, abs(position.x));
        float size = mix(${trail ? "9.0" : "7.5"}, ${trail ? "16.0" : "13.0"}, aSeed) * uPixel;
        size *= mix(0.9, 1.18, wing);
        gl_PointSize = size * (3.2 / max(0.7, -mv0.z));
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uScroll;
      uniform float uOpacity;
      varying float vSeed;
      varying vec3 vLocal;
      varying vec2 vUv;
      varying vec2 vDir;
      void main() {
        vec2 pc = gl_PointCoord - 0.5;
        vec2 dir = normalize(vDir);
        vec2 perp = vec2(-dir.y, dir.x);
        float along = dot(pc, dir);
        float across = abs(dot(pc, perp));
        if (abs(along) > 0.5 || across > 0.5) discard;
        float filament = exp(-across * across * 240.0) * smoothstep(0.5, 0.04, abs(along));
        float halo = exp(-across * across * 64.0) * smoothstep(0.5, 0.0, abs(along)) * 0.2;
        float wing = smoothstep(0.16, 0.74, abs(vLocal.x));
        vec3 white = vec3(0.95, 0.98, 1.0);
        vec3 blue = vec3(0.28, 0.64, 1.0);
        vec3 gold = vec3(1.0, 0.84, 0.46);
        vec3 color = mix(white, blue, 0.35 + wing * 0.55);
        color = mix(color, gold, step(0.94, vSeed) * 0.7);
        float pulse = 0.74 + 0.26 * sin(uTime * 2.6 + vSeed * 14.0);
        float alpha = (filament + halo) * pulse * uOpacity * ${trail ? "0.68" : "0.62"};
        alpha *= 1.0 - smoothstep(0.12, 0.9, uScroll);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

function makeMeshMaterial(uniforms: EagleUniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime;
      uniform float uFlap;
      uniform float uScroll;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vLocal;
      varying vec2 vUv;
      ${DEFORM}
      void main() {
        vec3 p = deformEagle(position, uFlap, uTime, uScroll);
        vLocal = position;
        vUv = uv;
        vec4 world = modelMatrix * vec4(p, 1.0);
        vec4 view = viewMatrix * world;
        vView = -view.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uScroll;
      uniform float uOpacity;
      uniform sampler2D uMap;
      uniform float uHasMap;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vLocal;
      varying vec2 vUv;
      void main() {
        vec3 normal = normalize(vNormal);
        vec3 view = normalize(vView);
        float fresnel = pow(1.0 - clamp(dot(normal, view), 0.0, 1.0), 2.4);
        float wing = smoothstep(0.2, 0.78, abs(vLocal.x));
        float feet = smoothstep(-0.16, -0.4, vLocal.y);
        float lum = 0.45;
        if (uHasMap > 0.5) {
          vec3 tex = texture2D(uMap, vUv).rgb;
          lum = pow(dot(tex, vec3(0.30, 0.52, 0.18)), 0.48);
        }
        vec3 white = vec3(0.9, 0.95, 1.0);
        vec3 blue = vec3(0.28, 0.62, 1.0);
        vec3 color = mix(white, blue, wing * 0.62);
        color *= 0.28 + lum * 0.45 + fresnel * 0.7;
        float alpha = (0.04 + fresnel * 0.14 + lum * 0.04) * uOpacity;
        alpha *= 1.0 - feet * 0.7;
        alpha *= 1.0 - smoothstep(0.0, 0.16, uScroll);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

function makePointMaterial(uniforms: EagleUniforms, mode: "body" | "drift" | "glow") {
  const drift = mode === "drift";
  const glowPass = mode === "glow";
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime;
      uniform float uFlap;
      uniform float uScroll;
      uniform float uPixel;
      attribute float aSeed;
      varying float vSeed;
      varying vec3 vLocal;
      varying vec2 vUv;
      varying float vDrift;
      ${DEFORM}
      void main() {
        vSeed = aSeed;
        vLocal = position;
        vUv = uv;
        vec3 p = deformEagle(position, uFlap, uTime, uScroll);
        float wing = smoothstep(0.18, 0.78, abs(position.x));
        float leave = ${drift ? "1.0" : "0.0"};
        float cycle = fract(uTime * (0.07 + aSeed * 0.06) + aSeed);
        vec3 outward = normalize(vec3(0.55 + sign(position.x + 0.0001) * 0.35, 0.42 + aSeed * 0.4, 0.08));
        p += outward * leave * cycle * (0.12 + wing * 0.7);
        p.y -= leave * cycle * (0.08 + aSeed * 0.28);
        p += outward * uScroll * (0.35 + aSeed * 0.9);
        vDrift = leave * cycle;
        vec4 view = viewMatrix * modelMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        float head = (1.0 - wing) * smoothstep(-0.02, 0.28, position.y);
        float size = mix(${glowPass ? "6.2" : "2.6"}, ${glowPass ? "10.5" : "4.8"}, aSeed) * uPixel;
        size *= mix(0.88, 1.62, wing);
        size *= mix(1.0, 0.8, head);
        size *= ${drift ? "1.35" : "1.0"};
        gl_PointSize = size * (3.55 / max(0.7, -view.z));
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uScroll;
      uniform float uOpacity;
      uniform sampler2D uMap;
      uniform float uHasMap;
      varying float vSeed;
      varying vec3 vLocal;
      varying vec2 vUv;
      varying float vDrift;
      void main() {
        vec2 pc = gl_PointCoord - 0.5;
        float d = length(pc);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, ${glowPass ? "0.0" : "0.02"}, d);
        float wing = smoothstep(0.18, 0.78, abs(vLocal.x));
        float head = (1.0 - wing) * smoothstep(-0.02, 0.26, vLocal.y);
        float feet = smoothstep(-0.16, -0.4, vLocal.y);
        float lum = 0.5;
        if (uHasMap > 0.5) {
          vec3 tex = texture2D(uMap, vUv).rgb;
          lum = pow(dot(tex, vec3(0.30, 0.52, 0.18)), 0.42);
        }
        float twinkle = 0.74 + 0.26 * sin(uTime * 2.4 + vSeed * 18.0);
        vec3 white = vec3(0.96, 0.98, 1.0);
        vec3 silver = vec3(0.78, 0.86, 0.96);
        vec3 blue = vec3(0.26, 0.62, 1.0);
        vec3 gold = vec3(1.0, 0.84, 0.46);
        vec3 dark = vec3(0.05, 0.08, 0.14);
        float eye = head * (1.0 - smoothstep(0.1, 0.28, lum));
        vec3 color = mix(silver, white, 0.25 + lum * 0.7);
        color = mix(color, white, head * smoothstep(0.22, 0.62, lum));
        color = mix(color, blue, wing * 0.9);
        color = mix(color, white, (1.0 - wing) * 0.22);
        color = mix(color, gold, step(0.9, vSeed) * 0.75 + head * smoothstep(0.66, 0.9, lum) * 0.22);
        color = mix(color, dark, eye * 0.82);
        float alpha = glow * twinkle * uOpacity * (${glowPass ? "0.2" : "0.5"} + lum * 0.46);
        alpha *= mix(1.0, 0.78, wing * (1.0 - lum * 0.35));
        alpha *= 1.0 - eye * 0.15;
        alpha *= mix(1.0, 0.35, feet);
        alpha *= 1.0 - vDrift * 0.35;
        alpha *= 1.0 - smoothstep(0.16, 0.92, uScroll);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

export async function createEagle(canvas: HTMLCanvasElement, quality: Quality): Promise<EagleHandle> {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: quality === "high",
      powerPreference: "high-performance",
    });
  } catch {
    throw new EagleLoadError("webgl", "WebGL başlatılamadı");
  }
  if (!renderer.getContext()) {
    renderer.dispose();
    throw new EagleLoadError("webgl", "WebGL bağlamı yok");
  }

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const yaw = 3.22;
  const pitch = 0.04;
  const roll = -0.16;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070d);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
  renderer.setClearColor(0x05070d, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const loader = new GLTFLoader();
  let gltf;
  try {
    gltf = await loader.loadAsync("/eagle.glb");
  } catch {
    renderer.forceContextLoss();
    renderer.dispose();
    throw new EagleLoadError("model", "Kartal modeli yüklenemedi");
  }

  const eagle = gltf.scene;
  const source = firstMesh(eagle);
  if (!source) {
    renderer.forceContextLoss();
    renderer.dispose();
    throw new EagleLoadError("model", "Kartal ağı bulunamadı");
  }
  if (!source.geometry.getAttribute("normal")) source.geometry.computeVertexNormals();

  const pixel = Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.75 : 1.2);
  const sourceMaterial = source.material;
  const sourceMap = !Array.isArray(sourceMaterial) && "map" in sourceMaterial ? (sourceMaterial.map as THREE.Texture | null) : null;
  if (sourceMap) sourceMap.colorSpace = THREE.SRGBColorSpace;
  const uniforms: EagleUniforms = {
    uTime: { value: 0 },
    uFlap: { value: 0 },
    uScroll: { value: 0 },
    uOpacity: { value: 1 },
    uPixel: { value: pixel },
    uMap: { value: sourceMap },
    uHasMap: { value: sourceMap ? 1 : 0 },
  };
  const meshMaterial = makeMeshMaterial(uniforms);
  const pointMaterial = makePointMaterial(uniforms, "body");
  const glowMaterial = makePointMaterial(uniforms, "glow");
  const driftMaterial = makePointMaterial(uniforms, "drift");
  const filamentMaterial = makeStreakMaterial(uniforms, false);
  const trailMaterial = makeStreakMaterial(uniforms, true);

  eagle.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = meshMaterial;
    mesh.castShadow = false;
  });

  const box = new THREE.Box3().setFromObject(eagle);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  eagle.position.sub(center);
  const scale = 1.02 / Math.max(size.x, size.y, size.z);
  const root = new THREE.Group();
  root.add(eagle);
  root.scale.setScalar(scale);
  scene.add(root);

  const surfaceCount = quality === "high" ? 96000 : 30000;
  const surfaceGeometry = sampleSurface(source, surfaceCount, 2.1);
  const surface = new THREE.Points(surfaceGeometry, pointMaterial);
  eagle.add(surface);

  const glowCount = quality === "high" ? 9000 : 2800;
  const glowGeometry = sampleSurface(source, glowCount, 1.1);
  const glow = new THREE.Points(glowGeometry, glowMaterial);
  eagle.add(glow);

  const filamentGeometry = makeFilamentGeometry(surfaceGeometry, quality === "high" ? 30000 : 8500);
  const filaments = new THREE.Points(filamentGeometry, filamentMaterial);
  eagle.add(filaments);

  const driftCount = quality === "high" ? 3200 : 900;
  const driftGeometry = sampleSurface(source, driftCount, 2.4);
  const drift = new THREE.Points(driftGeometry, driftMaterial);
  eagle.add(drift);

  const trailGeometry = makeTrailGeometry(quality);
  const trails = new THREE.Points(trailGeometry, trailMaterial);
  eagle.add(trails);

  const starCount = quality === "high" ? 280 : 100;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    starPos[i * 3] = (hash(i + 3) - 0.2) * 6.4;
    starPos[i * 3 + 1] = (hash(i + 11) - 0.45) * 3.8;
    starPos[i * 3 + 2] = (hash(i + 19) - 0.5) * 4;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0x9ec4ff,
    size: 0.016,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  const composer = quality === "high" ? new EffectComposer(renderer) : null;
  const bloom = quality === "high" ? new UnrealBloomPass(new THREE.Vector2(1, 1), 0.62, 0.55, 0.32) : null;
  if (composer && bloom) {
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  let paused = false;
  let scroll = 0;
  let frame = 0;
  let raf = 0;
  let disposed = false;
  const mouse = { x: 0, y: 0 };
  const start = performance.now();

  const place = () => {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    if (width < 800) {
      root.position.set(0.02, 1.92, 0);
      root.rotation.set(pitch, yaw, roll * 0.4);
      camera.position.set(-2.5, 1.78, -2.05);
      camera.lookAt(-0.12, 1.48, 0);
    } else {
      root.position.set(1.9, 0.18, 0);
      root.rotation.set(pitch, yaw, roll);
      camera.position.set(-0.35, 0.24, -1.72);
      camera.lookAt(2.72, 0.1, 0);
    }
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    const nextPixel = Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.75 : 1.2);
    uniforms.uPixel.value = nextPixel;
    renderer.setPixelRatio(nextPixel);
    renderer.setSize(width, height, false);
    composer?.setPixelRatio(nextPixel);
    composer?.setSize(width, height);
    bloom?.setSize(width, height);
  };

  const onMove = (event: PointerEvent) => {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -((event.clientY / window.innerHeight) * 2 - 1);
  };

  const draw = (now: number) => {
    const elapsed = (now - start) / 1000;
    const time = reduced ? 1.2 : elapsed;
    uniforms.uTime.value = time;
    uniforms.uFlap.value = reduced ? 0.03 : Math.sin(time * 0.58) * 0.08;
    uniforms.uScroll.value = scroll;
    uniforms.uOpacity.value = 1 - scroll * 0.08;
    const breath = 1 + Math.sin(time * 0.9) * 0.01;
    const mobile = (canvas.clientWidth || window.innerWidth) < 800;
    const viewScale = mobile ? 0.54 : 1.02;
    const pulse = scale * viewScale * breath * (1 - scroll * 0.06);
    root.scale.set(pulse, pulse, pulse);
    root.rotation.y = yaw + Math.sin(time * 0.32) * 0.02 + mouse.x * 0.03;
    root.rotation.x = pitch + mouse.y * 0.018;
    root.rotation.z = (mobile ? roll * 0.35 : roll) + Math.sin(time * 0.42) * 0.012;
    starMaterial.opacity = 0.42 * (1 - scroll * 0.8);
    if (composer) composer.render();
    else renderer.render(scene, camera);
  };

  const tick = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    if (paused || document.hidden) return;
    frame += 1;
    if (quality === "low" && frame % 2 === 1) return;
    draw(now);
  };

  place();
  draw(performance.now());
  if (!reduced) raf = requestAnimationFrame(tick);
  window.addEventListener("resize", place);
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
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      window.removeEventListener("pointermove", onMove);
      surfaceGeometry.dispose();
      glowGeometry.dispose();
      filamentGeometry.dispose();
      driftGeometry.dispose();
      trailGeometry.dispose();
      starGeometry.dispose();
      meshMaterial.dispose();
      pointMaterial.dispose();
      glowMaterial.dispose();
      driftMaterial.dispose();
      filamentMaterial.dispose();
      trailMaterial.dispose();
      starMaterial.dispose();
      composer?.dispose();
      bloom?.dispose();
      eagle.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
      });
      renderer.forceContextLoss();
      renderer.dispose();
    },
  };
}
