import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { CopyShader } from "three/examples/jsm/shaders/CopyShader.js";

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
  uGain: { value: number };
  uLabelFade: { value: number };
  uLabelEdge: { value: number };
  uLabelSoft: { value: number };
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
  p.y += wing * 0.22;
  float openWing = smoothstep(0.14, 0.78, abs(p.x));
  p.x += sign(p.x + 0.0001) * openWing * 0.12;
  p.y += openWing * 0.2;
  p.z += openWing * 0.1;
  float nearWing = smoothstep(0.12, 0.7, -p.x);
  p.y += nearWing * 0.1;
  p.z += nearWing * 0.14;
  p.y += sin(time * 0.9) * 0.012;
  float dissolve = smoothstep(0.01, 0.22, scroll);
  float scatter = hash11(p.x * 19.0 + p.y * 7.0 + p.z * 13.0);
  vec3 outward = normalize(vec3(p.x * 1.2, -0.08, p.z) + vec3(0.001, 0.01, 0.001));
  p += outward * dissolve * (0.28 + wing * 0.72 + scatter * 0.42);
  p.x += (scatter - 0.4) * dissolve * (0.28 + wing * 0.48);
  p.y -= dissolve * (0.08 + wing * 0.28);
  p.y += (scatter - 0.5) * dissolve * 0.34;
  p.z += (hash11(scatter * 40.0) - 0.5) * dissolve * 0.32;
  return p;
}
vec3 flowDir(vec3 p) {
  float wing = smoothstep(0.16, 0.7, abs(p.x));
  vec3 body = normalize(vec3(sign(p.x + 0.0001) * 0.08, -0.04, -1.0));
  vec3 feather = normalize(vec3(sign(p.x + 0.0001) * 0.78, -0.18, -0.42));
  vec3 tip = normalize(vec3(sign(p.x + 0.0001) * 0.55, -0.08, -0.82));
  return normalize(mix(body, mix(feather, tip, smoothstep(0.45, 0.95, abs(p.x))), wing));
}
float labelClear(vec2 frag, float fade, float edge, float soft) {
  return 1.0 - fade * smoothstep(edge, edge + max(soft, 1.0), frag.x);
}
`;

const LIGHT = `
vec3 lightTint(vec3 local, vec3 tex, float seed, float time) {
  float lum = pow(dot(tex, vec3(0.30, 0.52, 0.18)), 0.72);
  float wing = smoothstep(0.14, 0.7, abs(local.x));
  float head = (1.0 - wing) * smoothstep(0.08, 0.16, local.y) * smoothstep(0.34, 0.46, local.z);
  float beak = head * smoothstep(0.42, 0.62, tex.r) * smoothstep(0.28, 0.48, tex.g) * (1.0 - smoothstep(0.18, 0.38, tex.b));
  float eye = head * (1.0 - smoothstep(0.12, 0.22, lum));
  vec3 white = vec3(0.97, 0.99, 1.0);
  vec3 silver = vec3(0.72, 0.84, 0.98);
  vec3 blue = vec3(0.18, 0.52, 1.0);
  vec3 ice = vec3(0.55, 0.8, 1.0);
  vec3 gold = vec3(1.0, 0.78, 0.32);
  vec3 dark = vec3(0.015, 0.03, 0.06);
  float rim = smoothstep(0.42, 0.92, abs(local.x));
  vec3 color = mix(silver, white, 0.62);
  float chest = (1.0 - wing) * (1.0 - head);
  color = mix(color, white, chest * 0.82);
  color = mix(color, white, head * 0.78);
  color = mix(color, mix(ice, blue, 0.7), wing * (0.8 + rim * 0.12));
  float goldMix = min(1.0, beak * 0.98 + step(0.968, seed) * 0.9);
  color = mix(color, gold, goldMix);
  color = mix(color, dark, eye);
  color *= 0.92 + lum * 0.16;
  return color;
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

function sampleSurface(mesh: THREE.Mesh, count: number, wingBias = 0, headBias = 0) {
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
    const midZ = (a.z + b.z + c.z) / 3;
    const wing = Math.min(1, Math.max(0, (Math.abs(midX) - 0.18) / 0.55));
    const head = Math.min(1, Math.max(0, (midZ - 0.14) / 0.3)) * (1 - wing);
    total += area * (1 + wing * wingBias + head * headBias);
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

function flowAt(x: number, y: number, z: number, variant: number) {
  const wing = Math.min(1, Math.max(0, (Math.abs(x) - 0.14) / 0.5));
  const sx = Math.sign(x || 1);
  const here = new THREE.Vector3(x, y, z);
  const tip = new THREE.Vector3(sx * 0.9, 0.32, 0.34);
  const toTip = tip.sub(here);
  if (toTip.lengthSq() < 1e-5) toTip.set(sx, 0.2, 0.1);
  toTip.normalize();
  const body = new THREE.Vector3(sx * 0.03, -0.02, -1).normalize();
  const barb = new THREE.Vector3(sx * (0.08 + variant * 0.12), -0.22 + variant * 0.1, -0.78).normalize();
  const dir = body.lerp(toTip.clone().lerp(barb, 0.32 + (variant + 0.5) * 0.16), wing);
  if (z > 0.24 && Math.abs(x) < 0.26) dir.lerp(new THREE.Vector3(0, 0.02, -0.8).normalize(), 0.45);
  return dir.normalize();
}

function makeFeatherGeometry(surface: THREE.BufferGeometry, count: number, samples: number) {
  const src = surface.getAttribute("position");
  const nrm = surface.getAttribute("normal");
  const uv = surface.getAttribute("uv");
  const seed = surface.getAttribute("aSeed");
  const take = Math.min(count, src.count);
  const lineCount = take * (samples - 1);
  const positions = new Float32Array(lineCount * 2 * 3);
  const uvs = new Float32Array(lineCount * 2 * 2);
  const seeds = new Float32Array(lineCount * 2);
  const along = new Float32Array(lineCount * 2);
  const pointPos = new Float32Array(take * samples * 3);
  const pointUv = new Float32Array(take * samples * 2);
  const pointSeed = new Float32Array(take * samples);
  const step = Math.max(1, Math.floor(src.count / take));
  const side = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const n = new THREE.Vector3();
  const point = new THREE.Vector3();
  let line = 0;
  let out = 0;
  for (let i = 0; i < take; i += 1) {
    const s = (i * step + Math.floor(hash(i + 7) * 5)) % src.count;
    const x = src.getX(s);
    const y = src.getY(s);
    const z = src.getZ(s);
    const variant = hash(i + 13) - 0.5;
    dir.copy(flowAt(x, y, z, variant));
    n.set(nrm.getX(s), nrm.getY(s), nrm.getZ(s));
    side.copy(dir).cross(n);
    if (side.lengthSq() < 1e-6) side.set(0, 1, 0).cross(dir);
    side.normalize();
    const wing = Math.min(1, Math.max(0, (Math.abs(x) - 0.16) / 0.54));
    const head = z > 0.36 && Math.abs(x) < 0.28 && y > 0.08 ? 1 : 0;
    if (wing < 0.2 && !head) continue;
    const len = head ? 0.07 + hash(i + 41) * 0.04 : 0.3 + hash(i + 41) * 0.16 + wing * (0.32 + hash(i + 17) * 0.18);
    const curl = (hash(i + 23) - 0.5) * (0.1 + wing * 0.34);
    const droop = wing * (0.02 + hash(i + 31) * 0.04);
    let prev = new THREE.Vector3();
    for (let k = 0; k < samples; k += 1) {
      const t = samples === 1 ? 0 : k / (samples - 1);
      const bend = Math.sin(t * Math.PI) * curl;
      const fan = x < -0.16 ? (0.1 + hash(i + 53) * 0.1) * t : 0;
      point.set(
        x + dir.x * len * t + side.x * bend + n.x * fan,
        y + dir.y * len * t + side.y * bend - droop * t * t + n.y * fan,
        z + dir.z * len * t + side.z * bend + n.z * fan,
      );
      if (k % 3 === 0) {
        pointPos[out * 3] = point.x;
        pointPos[out * 3 + 1] = point.y;
        pointPos[out * 3 + 2] = point.z;
        pointUv[out * 2] = uv.getX(s);
        pointUv[out * 2 + 1] = uv.getY(s);
        pointSeed[out] = seed.getX(s);
        out += 1;
      }
      if (k === 0) {
        prev = point.clone();
        continue;
      }
      const base = line * 6;
      positions[base] = prev.x;
      positions[base + 1] = prev.y;
      positions[base + 2] = prev.z;
      positions[base + 3] = point.x;
      positions[base + 4] = point.y;
      positions[base + 5] = point.z;
      uvs[line * 4] = uv.getX(s);
      uvs[line * 4 + 1] = uv.getY(s);
      uvs[line * 4 + 2] = uv.getX(s);
      uvs[line * 4 + 3] = uv.getY(s);
      seeds[line * 2] = seed.getX(s);
      seeds[line * 2 + 1] = seed.getX(s);
      along[line * 2] = (k - 1) / (samples - 1);
      along[line * 2 + 1] = k / (samples - 1);
      prev = point.clone();
      line += 1;
    }
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, line * 6), 3));
  lines.setAttribute("uv", new THREE.BufferAttribute(uvs.subarray(0, line * 4), 2));
  lines.setAttribute("aSeed", new THREE.BufferAttribute(seeds.subarray(0, line * 2), 1));
  lines.setAttribute("aAlong", new THREE.BufferAttribute(along.subarray(0, line * 2), 1));
  const points = new THREE.BufferGeometry();
  points.setAttribute("position", new THREE.BufferAttribute(pointPos.subarray(0, out * 3), 3));
  points.setAttribute("uv", new THREE.BufferAttribute(pointUv.subarray(0, out * 2), 2));
  points.setAttribute("aSeed", new THREE.BufferAttribute(pointSeed.subarray(0, out), 1));
  return { lines, points };
}

function makeTrailGeometry(quality: Quality) {
  const curves: THREE.Vector3[][] = [];
  const origins = [
    new THREE.Vector3(0.88, 0.3, 0.28),
    new THREE.Vector3(0.7, 0.22, 0.08),
    new THREE.Vector3(0.5, 0.12, -0.16),
    new THREE.Vector3(-0.86, 0.3, 0.26),
    new THREE.Vector3(-0.62, 0.18, 0.02),
    new THREE.Vector3(0.06, -0.1, -0.48),
    new THREE.Vector3(-0.04, -0.16, -0.42),
    new THREE.Vector3(0.28, 0.02, -0.36),
    new THREE.Vector3(0.64, 0.08, -0.22),
  ];
  const strands = quality === "high" ? 28 : 16;
  origins.forEach((origin, originIndex) => {
    for (let s = 0; s < strands; s += 1) {
      const seed = originIndex * 19 + s * 5;
      const side = Math.sign(origin.x || (s % 2 === 0 ? 1 : -1));
      const back = 1.45 + hash(seed) * 1.85;
      const sweep = (hash(seed + 2) - 0.35) * 0.7;
      const drop = 0.08 + hash(seed + 4) * 0.42;
      const lift = 0.16 + hash(seed + 6) * 0.55;
      curves.push([
        origin.clone(),
        origin.clone().add(new THREE.Vector3(side * 0.06, lift * 0.45, -back * 0.18)),
        origin.clone().add(new THREE.Vector3(side * 0.1 + sweep * 0.35, lift * 0.7 - drop * 0.15, -back * 0.42)),
        origin.clone().add(new THREE.Vector3(side * 0.04 + sweep * 0.75, lift * 0.25 - drop * 0.55, -back * 0.72)),
        origin.clone().add(new THREE.Vector3(sweep * 0.8, lift * 0.05 - drop, -back)),
      ]);
    }
  });

  const samples = quality === "high" ? 36 : 24;
  const lineCount = curves.length * (samples - 1);
  const positions = new Float32Array(lineCount * 2 * 3);
  const seeds = new Float32Array(lineCount * 2);
  const along = new Float32Array(lineCount * 2);
  const pointPos = new Float32Array(curves.length * samples * 3);
  const pointSeed = new Float32Array(curves.length * samples);
  let line = 0;
  let point = 0;
  curves.forEach((pts, curveIndex) => {
    const sampled = new THREE.CatmullRomCurve3(pts).getPoints(samples - 1);
    sampled.forEach((p, i) => {
      pointPos[point * 3] = p.x;
      pointPos[point * 3 + 1] = p.y;
      pointPos[point * 3 + 2] = p.z;
      pointSeed[point] = hash(curveIndex * 13 + i);
      point += 1;
      if (i === 0) return;
      const prev = sampled[i - 1];
      const base = line * 6;
      positions[base] = prev.x;
      positions[base + 1] = prev.y;
      positions[base + 2] = prev.z;
      positions[base + 3] = p.x;
      positions[base + 4] = p.y;
      positions[base + 5] = p.z;
      seeds[line * 2] = hash(curveIndex + 5);
      seeds[line * 2 + 1] = hash(curveIndex + 5);
      along[line * 2] = (i - 1) / (samples - 1);
      along[line * 2 + 1] = i / (samples - 1);
      line += 1;
    });
  });

  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  lines.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  lines.setAttribute("aAlong", new THREE.BufferAttribute(along, 1));
  lines.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(lineCount * 4), 2));
  const points = new THREE.BufferGeometry();
  points.setAttribute("position", new THREE.BufferAttribute(pointPos, 3));
  points.setAttribute("aSeed", new THREE.BufferAttribute(pointSeed, 1));
  points.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(curves.length * samples * 2), 2));
  return { lines, points };
}

function makeLineMaterial(uniforms: EagleUniforms, trail: boolean) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      uniform float uTime;
      uniform float uFlap;
      uniform float uScroll;
      attribute float aSeed;
      attribute float aAlong;
      varying float vSeed;
      varying float vAlong;
      varying vec3 vLocal;
      varying vec2 vUv;
      ${DEFORM}
      void main() {
        vSeed = aSeed;
        vAlong = aAlong;
        vLocal = position;
        vUv = uv;
        vec3 p = deformEagle(position, uFlap, uTime, uScroll);
        float cycle = fract(uTime * (0.08 + aSeed * 0.05) + aSeed);
        p += flowDir(position) * cycle * ${trail ? "0.05" : "0.008"};
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uScroll;
      uniform float uOpacity;
      uniform float uGain;
      uniform float uLabelFade;
      uniform float uLabelEdge;
      uniform float uLabelSoft;
      uniform sampler2D uMap;
      uniform float uHasMap;
      varying float vSeed;
      varying float vAlong;
      varying vec3 vLocal;
      varying vec2 vUv;
      ${DEFORM}
      ${LIGHT}
      void main() {
        vec3 tex = vec3(0.72);
        if (uHasMap > 0.5 && ${trail ? "false" : "true"}) tex = texture2D(uMap, vUv).rgb;
        vec3 color = lightTint(vLocal, tex, vSeed, uTime);
        float wing = smoothstep(0.16, 0.72, abs(vLocal.x));
        float fade = ${trail ? "smoothstep(1.0, 0.06, vAlong)" : "smoothstep(0.0, 0.1, vAlong) * mix(0.78, 0.2, vAlong)"};
        float pulse = 0.78 + 0.22 * sin(uTime * 2.1 + vSeed * 9.0 + vAlong * 7.0);
        float lum = pow(dot(tex, vec3(0.30, 0.52, 0.18)), 0.72);
        float alpha = uOpacity * fade * pulse * ${trail ? "0.58" : "0.28"};
        alpha *= ${trail ? "1.0" : "mix(0.12, 0.82, wing)"};
        color *= ${trail ? "1.08" : "1.12"} * uGain;
        if (${trail ? "true" : "false"}) color = mix(color, vec3(0.55, 0.82, 1.0), 0.38);
        if (${trail ? "false" : "true"}) color = mix(color, vec3(0.78, 0.9, 1.0), 0.28 * (1.0 - wing));
        alpha *= 1.0 - smoothstep(0.05, 0.4, uScroll);
        alpha *= labelClear(gl_FragCoord.xy, uLabelFade, uLabelEdge, uLabelSoft);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

function makePointMaterial(uniforms: EagleUniforms, mode: "body" | "glow" | "drift" | "trail" | "spark" | "core" | "strand") {
  const glow = mode === "glow";
  const drift = mode === "drift";
  const trail = mode === "trail";
  const spark = mode === "spark";
  const core = mode === "core";
  const strand = mode === "strand";
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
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
        float leave = ${drift || trail ? "1.0" : "0.0"};
        float cycle = fract(uTime * (0.07 + aSeed * 0.06) + aSeed);
        p += flowDir(position) * ${trail ? "cycle * 0.04" : "0.0"};
        p += flowDir(position) * leave * cycle * (${trail ? "0.08" : "0.06"} + wing * 0.18);
        vDrift = leave * cycle;
        vec4 view = viewMatrix * modelMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        float head = (1.0 - wing) * smoothstep(-0.02, 0.28, position.y);
        float size = mix(${glow ? "3.6" : spark ? "3.4" : trail ? "5.0" : strand ? "2.2" : core ? "2.3" : "2.2"}, ${glow ? "5.2" : spark ? "5.0" : trail ? "6.8" : strand ? "3.2" : core ? "3.1" : "3.0"}, aSeed) * uPixel;
        size *= mix(1.0, 1.04, wing);
        size *= mix(1.0, ${core ? "1.08" : "1.02"}, head);
        gl_PointSize = size * (3.4 / max(0.7, -view.z));
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uScroll;
      uniform float uOpacity;
      uniform float uGain;
      uniform float uLabelFade;
      uniform float uLabelEdge;
      uniform float uLabelSoft;
      uniform sampler2D uMap;
      uniform float uHasMap;
      varying float vSeed;
      varying vec3 vLocal;
      varying vec2 vUv;
      varying float vDrift;
      ${DEFORM}
      ${LIGHT}
      void main() {
        vec2 pc = gl_PointCoord - 0.5;
        float d = length(pc);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, ${glow ? "0.0" : "0.08"}, d);
        vec3 tex = vec3(0.72);
        if (uHasMap > 0.5 && ${trail ? "false" : "true"}) tex = texture2D(uMap, vUv).rgb;
        float lum = pow(dot(tex, vec3(0.30, 0.52, 0.18)), 0.72);
        vec3 color = lightTint(vLocal, tex, vSeed, uTime);
        if (${spark ? "true" : "false"}) color = vec3(1.0, 0.82, 0.38);
        if (${core ? "true" : "false"}) color = mix(color, vec3(0.98, 0.99, 1.0), 0.16);
        if (${trail ? "true" : "false"}) color = mix(color, vec3(0.4, 0.72, 1.0), 0.5);
        color *= uGain;
        float twinkle = 0.78 + 0.22 * sin(uTime * 2.8 + vSeed * 18.0);
        float wingMask = smoothstep(0.16, 0.72, abs(vLocal.x));
        float head = (1.0 - wingMask) * smoothstep(-0.02, 0.24, vLocal.y) * smoothstep(0.06, 0.38, vLocal.z);
        float alpha = glow * twinkle * uOpacity * (${glow ? "0.014" : spark ? "0.66" : trail ? "0.52" : strand ? "0.2" : core ? "0.42" : "0.36"});
        alpha *= ${trail || spark ? "1.0" : "mix(1.0, 0.08, wingMask)"};
        alpha *= ${core || (!glow && !drift && !trail && !spark && !strand) ? "mix(1.0, 1.28, (1.0 - wingMask) * (1.0 - head))" : "1.0"};
        alpha *= ${strand ? "mix(0.1, 0.36, wingMask)" : "1.0"};
        alpha *= ${core ? "mix(1.15, 0.04, wingMask)" : "1.0"};
        alpha *= ${glow ? "mix(0.42, 0.02, wingMask)" : "1.0"};
        alpha *= ${spark ? "0.55 + 0.45 * step(0.35, vSeed)" : "1.0"};
        alpha *= ${"mix(1.0, 1.08, head)"};
        alpha *= 1.0 - vDrift * 0.35;
        alpha *= 1.0 - smoothstep(0.06, 0.46, uScroll);
        alpha *= labelClear(gl_FragCoord.xy, uLabelFade, uLabelEdge, uLabelSoft);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

function makeEyeMaterial(uniforms: EagleUniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
    vertexShader: `
      uniform float uTime;
      uniform float uFlap;
      uniform float uScroll;
      uniform float uPixel;
      varying vec3 vLocal;
      varying vec2 vUv;
      ${DEFORM}
      void main() {
        vLocal = position;
        vUv = uv;
        vec3 p = deformEagle(position, uFlap, uTime, uScroll);
        vec4 view = viewMatrix * modelMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = 7.2 * uPixel * (3.4 / max(0.7, -view.z));
      }
    `,
    fragmentShader: `
      uniform float uScroll;
      uniform float uOpacity;
      uniform sampler2D uMap;
      uniform float uHasMap;
      varying vec3 vLocal;
      varying vec2 vUv;
      void main() {
        vec2 pc = gl_PointCoord - 0.5;
        if (length(pc) > 0.5) discard;
        float wing = smoothstep(0.16, 0.42, abs(vLocal.x));
        float head = (1.0 - wing) * smoothstep(0.08, 0.16, vLocal.y) * smoothstep(0.34, 0.46, vLocal.z);
        vec3 tex = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : vec3(0.7);
        float lum = pow(dot(tex, vec3(0.30, 0.52, 0.18)), 0.72);
        float eye = head * (1.0 - smoothstep(0.12, 0.22, lum));
        float mark = 1.0 - smoothstep(0.008, 0.02, distance(vLocal, vec3(-0.038, 0.195, 0.442)));
        float alpha = max(eye, mark) * uOpacity * (1.0 - smoothstep(0.05, 0.4, uScroll));
        if (alpha < 0.06) discard;
        gl_FragColor = vec4(0.005, 0.01, 0.03, min(1.0, alpha * 1.8));
      }
    `,
  });
}

function makeStarMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uOpacity: { value: 0.5 },
    },
    vertexShader: `
      void main() {
        vec4 view = viewMatrix * modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = 2.2;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      void main() {
        vec2 pc = gl_PointCoord - 0.5;
        if (length(pc) > 0.5) discard;
        gl_FragColor = vec4(0.62, 0.77, 1.0, uOpacity);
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
  const background = new THREE.Color().setRGB(5 / 255, 7 / 255, 13 / 255, THREE.LinearSRGBColorSpace);
  scene.background = background;
  renderer.setClearColor(background, 1);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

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
  if (sourceMap) sourceMap.colorSpace = THREE.NoColorSpace;
  const uniforms: EagleUniforms = {
    uTime: { value: 0 },
    uFlap: { value: 0 },
    uScroll: { value: 0 },
    uOpacity: { value: 1 },
    uPixel: { value: pixel },
    uMap: { value: sourceMap },
    uHasMap: { value: sourceMap ? 1 : 0 },
    uGain: { value: quality === "high" ? 1.05 : 1.32 },
    uLabelFade: { value: 0 },
    uLabelEdge: { value: 0 },
    uLabelSoft: { value: 1 },
  };
  const pointMaterial = makePointMaterial(uniforms, "body");
  const glowMaterial = makePointMaterial(uniforms, "glow");
  const coreMaterial = makePointMaterial(uniforms, "core");
  const driftMaterial = makePointMaterial(uniforms, "drift");
  const trailPointMaterial = makePointMaterial(uniforms, "trail");
  const sparkMaterial = makePointMaterial(uniforms, "spark");
  const strandMaterial = makePointMaterial(uniforms, "strand");
  const eyeMaterial = makeEyeMaterial(uniforms);
  const featherLineMaterial = makeLineMaterial(uniforms, false);
  const trailLineMaterial = makeLineMaterial(uniforms, true);

  eagle.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.visible = false;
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

  const surfaceCount = quality === "high" ? 18000 : 13000;
  const surfaceGeometry = sampleSurface(source, surfaceCount, 0.15, 5.4);
  const surface = new THREE.Points(surfaceGeometry, pointMaterial);
  eagle.add(surface);

  const glowCount = quality === "high" ? 700 : 480;
  const glowGeometry = sampleSurface(source, glowCount, 0.08, 5.4);
  const glow = new THREE.Points(glowGeometry, glowMaterial);
  eagle.add(glow);

  const coreCount = quality === "high" ? 9800 : 7000;
  const coreGeometry = sampleSurface(source, coreCount, 0.02, 10.5);
  const core = new THREE.Points(coreGeometry, coreMaterial);
  eagle.add(core);

  const eyeCount = quality === "high" ? 2400 : 1000;
  const eyeGeometry = sampleSurface(source, eyeCount, 0.1, 8);
  const eyes = new THREE.Points(eyeGeometry, eyeMaterial);
  eyes.renderOrder = 8;
  eagle.add(eyes);

  const filamentSource = sampleSurface(source, quality === "high" ? 8600 : 5600, 4.6, 2.2);
  const feathers = makeFeatherGeometry(filamentSource, quality === "high" ? 8000 : 5200, quality === "high" ? 18 : 12);
  filamentSource.dispose();
  const featherLines = new THREE.LineSegments(feathers.lines, featherLineMaterial);
  featherLines.visible = true;
  const strands = new THREE.Points(feathers.points, strandMaterial);
  strands.visible = true;
  eagle.add(featherLines);
  eagle.add(strands);

  const driftCount = quality === "high" ? 900 : 420;
  const driftGeometry = sampleSurface(source, driftCount, 1.4, 0.6);
  const drift = new THREE.Points(driftGeometry, driftMaterial);
  eagle.add(drift);

  const sparkCount = quality === "high" ? 1200 : 760;
  const sparkGeometry = sampleSurface(source, sparkCount, 2.6, 1.2);
  const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
  eagle.add(sparks);

  const trails = makeTrailGeometry(quality);
  const trailLines = new THREE.LineSegments(trails.lines, trailLineMaterial);
  const trailPoints = new THREE.Points(trails.points, trailPointMaterial);
  eagle.add(trailLines);
  eagle.add(trailPoints);

  const starCount = quality === "high" ? 280 : 100;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    starPos[i * 3] = (hash(i + 3) - 0.2) * 6.4;
    starPos[i * 3 + 1] = (hash(i + 11) - 0.45) * 3.8;
    starPos[i * 3 + 2] = (hash(i + 19) - 0.5) * 4;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMaterial = makeStarMaterial();
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  const composer = new EffectComposer(renderer);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.12, 0.28, 0.86);
  const copyPass = new ShaderPass(CopyShader);
  if (composer && bloom && copyPass) {
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloom);
    composer.addPass(copyPass);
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
      root.position.set(-0.14, 1.86, 0);
      root.rotation.set(pitch, yaw, roll * 0.4);
      camera.position.set(-2.5, 1.78, -2.05);
      camera.lookAt(-0.12, 1.48, 0);
    } else if (width <= 960) {
      root.position.set(-0.08, 1.62, 0);
      root.rotation.set(pitch, yaw, roll * 0.45);
      camera.position.set(-2.15, 1.58, -2.15);
      camera.lookAt(0.02, 1.28, 0);
    } else {
      root.position.set(1.52, 0.1, 0);
      root.rotation.set(pitch, yaw, roll);
      camera.position.set(-0.28, 0.2, -1.62);
      camera.lookAt(2.05, 0.06, 0);
    }
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    const nextPixel = Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.75 : 1.2);
    const viewScale = width < 800 ? 0.33 : width <= 960 ? 0.62 : 1.42;
    uniforms.uPixel.value = nextPixel * Math.max(0.3, viewScale / 1.42);
    const labelsOn = width > 960;
    const labelStrip = 18 + 168;
    const labelSoft = 44;
    uniforms.uLabelFade.value = labelsOn ? 1 : 0;
    uniforms.uLabelEdge.value = Math.max(0, width - labelStrip - labelSoft) * nextPixel;
    uniforms.uLabelSoft.value = labelSoft * nextPixel;
    bloom.strength = width < 800 ? 0.04 : width <= 960 ? 0.05 : 0.09;
    renderer.setPixelRatio(nextPixel);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(nextPixel);
    composer.setSize(width, height);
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
    uniforms.uOpacity.value = 1 - scroll * 0.42;
    const breath = 1 + Math.sin(time * 0.9) * 0.01;
    const viewWidth = canvas.clientWidth || window.innerWidth;
    const mobile = viewWidth < 800;
    const tablet = viewWidth >= 800 && viewWidth <= 960;
    const viewScale = mobile ? 0.33 : tablet ? 0.62 : 1.42;
    const pulse = scale * viewScale * breath * (1 - scroll * 0.12);
    root.scale.set(pulse, pulse, pulse);
    root.rotation.y = yaw + Math.sin(time * 0.32) * 0.02 + mouse.x * 0.03;
    root.rotation.x = pitch + mouse.y * 0.018;
    root.rotation.z = (mobile ? roll * 0.35 : roll) + Math.sin(time * 0.42) * 0.012;
    starMaterial.uniforms.uOpacity.value = 0.4 * (1 - scroll * 0.8);
    composer.render();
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
      coreGeometry.dispose();
      eyeGeometry.dispose();
      feathers.lines.dispose();
      feathers.points.dispose();
      driftGeometry.dispose();
      sparkGeometry.dispose();
      trails.lines.dispose();
      trails.points.dispose();
      starGeometry.dispose();
      pointMaterial.dispose();
      glowMaterial.dispose();
      coreMaterial.dispose();
      eyeMaterial.dispose();
      driftMaterial.dispose();
      trailPointMaterial.dispose();
      sparkMaterial.dispose();
      strandMaterial.dispose();
      featherLineMaterial.dispose();
      trailLineMaterial.dispose();
      starMaterial.dispose();
      composer.dispose();
      bloom.dispose();
      copyPass.dispose();
      eagle.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
      });
      renderer.forceContextLoss();
      renderer.dispose();
    },
  };
}
