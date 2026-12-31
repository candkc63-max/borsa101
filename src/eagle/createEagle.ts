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
  uResolution: { value: THREE.Vector2 };
  uCopyMode: { value: number };
  uRibbon: { value: number };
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
  p.z += nearWing * 0.34;
  p.x -= nearWing * 0.08;
  p.y += sin(time * 0.9) * 0.012;
  float dissolve = smoothstep(0.006, 0.07, scroll);
  float scatter = hash11(p.x * 19.0 + p.y * 7.0 + p.z * 13.0);
  vec3 outward = normalize(vec3(p.x * 1.15, 0.22, p.z * 0.8) + vec3(0.001, 0.01, 0.001));
  p += outward * dissolve * (0.95 + wing * 1.55 + scatter * 2.05);
  p.x += (scatter - 0.5) * dissolve * (1.7 + wing * 2.3);
  p.y += (hash11(scatter * 17.0) - 0.42) * dissolve * (1.45 + wing * 1.7);
  p.z += (hash11(scatter * 40.0) - 0.5) * dissolve * 1.45;
  return p;
}
float headMask(vec3 p) {
  float wing = smoothstep(0.12, 0.32, abs(p.x));
  return (1.0 - wing) * smoothstep(-0.02, 0.08, p.y) * smoothstep(0.12, 0.3, p.z);
}
float beakMask(vec3 p) {
  return smoothstep(0.43, 0.47, p.z) * (1.0 - smoothstep(0.03, 0.05, abs(p.x))) * smoothstep(0.08, 0.11, p.y) * (1.0 - smoothstep(0.2, 0.23, p.y));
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
float copyClear(vec2 frag, vec2 resolution, float scroll, float mode) {
  float left = 1.0 - smoothstep(resolution.x * 0.455, resolution.x * 0.49, frag.x);
  float below = 1.0 - smoothstep(resolution.y * 0.46, resolution.y * 0.64, frag.y);
  float band = mode > 1.5 ? below : mode > 0.5 ? left : 0.0;
  float hold = 1.0 - smoothstep(0.018, 0.04, scroll);
  return 1.0 - hold * band * 0.992;
}
`;

const LIGHT = `
vec3 lightTint(vec3 local, vec3 tex, float seed, float time) {
  float lum = pow(dot(tex, vec3(0.30, 0.52, 0.18)), 0.72);
  float wing = smoothstep(0.14, 0.7, abs(local.x));
  float head = headMask(local);
  float beakTex = head * smoothstep(0.42, 0.62, tex.r) * smoothstep(0.28, 0.48, tex.g) * (1.0 - smoothstep(0.18, 0.38, tex.b));
  float beak = max(beakTex, beakMask(local));
  float eye = 1.0 - smoothstep(0.012, 0.026, distance(local, vec3(-0.036, 0.198, 0.462)));
  vec3 white = vec3(0.97, 0.99, 1.0);
  vec3 silver = vec3(0.78, 0.88, 1.0);
  vec3 blue = vec3(0.22, 0.56, 1.0);
  vec3 ice = vec3(0.58, 0.82, 1.0);
  vec3 gold = vec3(1.0, 0.78, 0.32);
  vec3 dark = vec3(0.012, 0.024, 0.05);
  float rim = smoothstep(0.42, 0.92, abs(local.x));
  vec3 color = mix(silver, white, 0.64);
  float chest = (1.0 - wing) * (1.0 - head);
  color = mix(color, white, chest * 0.94);
  color = mix(color, white, head * 0.78);
  color = mix(color, mix(silver, ice, 0.45), wing * 0.42);
  color = mix(color, mix(ice, blue, 0.58), wing * (0.38 + rim * 0.4));
  float goldMix = min(1.0, beak * 0.98 + step(0.972, seed) * 0.86);
  color = mix(color, gold, goldMix);
  color = mix(color, dark, eye);
  color *= 0.94 + lum * 0.14;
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

function sampleSurface(mesh: THREE.Mesh, count: number, wingBias = 0, headBias = 0, chestBias = 0) {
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
    const chest = (1 - wing) * (1 - head);
    total += area * (1 + wing * wingBias + head * headBias + chest * chestBias);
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
  const tip = new THREE.Vector3(sx * 0.94, 0.36, 0.28);
  const toTip = tip.sub(here);
  if (toTip.lengthSq() < 1e-5) toTip.set(sx, 0.22, 0.08);
  toTip.normalize();
  const body = new THREE.Vector3(sx * 0.02, -0.08, -0.92).normalize();
  const trail = new THREE.Vector3(sx * (0.42 + variant * 0.08), 0.08 + variant * 0.06, -0.62).normalize();
  const dir = body.lerp(toTip.clone().lerp(trail, 0.18 + (variant + 0.5) * 0.08), wing);
  if (z > 0.24 && Math.abs(x) < 0.26) dir.lerp(new THREE.Vector3(sx * 0.04, 0.04, -0.86).normalize(), 0.55);
  if (Math.abs(x) < 0.22 && y < 0.1) dir.lerp(new THREE.Vector3(sx * 0.06, -0.72, -0.42).normalize(), 0.62);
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
    const head = z > 0.28 && Math.abs(x) < 0.3 && y > 0.02 ? 1 : 0;
    const chest = !head && wing < 0.22 ? 1 : 0;
    if (head && hash(i + 61) > 0.12) continue;
    if (chest && hash(i + 67) > 0.4) continue;
    if (wing > 0.12 && hash(i + 71) > 0.22) continue;
    const len = head ? 0.12 + hash(i + 41) * 0.06 : chest ? 0.22 + hash(i + 41) * 0.1 : 0.5 + hash(i + 41) * 0.18 + wing * (0.52 + hash(i + 17) * 0.22);
    const curl = (hash(i + 23) - 0.5) * (head ? 0.016 : chest ? 0.02 : 0.028 + wing * 0.05);
    const droop = wing * (0.008 + hash(i + 31) * 0.014);
    let prev = new THREE.Vector3();
    for (let k = 0; k < samples; k += 1) {
      const t = samples === 1 ? 0 : k / (samples - 1);
      const bend = Math.sin(t * Math.PI) * curl;
      const fan = 0;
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

function nearestPoint(bin: THREE.Vector3[], score: (point: THREE.Vector3) => number) {
  let best = bin[0];
  let bestScore = score(best);
  for (let i = 1; i < bin.length; i += 1) {
    const next = score(bin[i]);
    if (next < bestScore) {
      best = bin[i];
      bestScore = next;
    }
  }
  return best.clone();
}

function pickNear(bin: THREE.Vector3[], score: (point: THREE.Vector3) => number, salt: number) {
  let best = bin[0];
  let bestScore = score(best);
  let second = best;
  let secondScore = 1e9;
  for (let i = 1; i < bin.length; i += 1) {
    const next = score(bin[i]);
    if (next < bestScore) {
      second = best;
      secondScore = bestScore;
      best = bin[i];
      bestScore = next;
    } else if (next < secondScore) {
      second = bin[i];
      secondScore = next;
    }
  }
  return (hash(salt) > 0.55 ? second : best).clone();
}

function packCurves(curves: THREE.Vector3[][], samples: number) {
  const lineCount = Math.max(1, curves.length) * (samples - 1);
  const positions = new Float32Array(lineCount * 2 * 3);
  const seeds = new Float32Array(lineCount * 2);
  const along = new Float32Array(lineCount * 2);
  let line = 0;
  curves.forEach((pts, curveIndex) => {
    if (pts.length < 2) return;
    const sampled = new THREE.CatmullRomCurve3(pts).getPoints(samples - 1);
    sampled.forEach((p, i) => {
      if (i === 0) return;
      const prev = sampled[i - 1];
      const base = line * 6;
      positions[base] = prev.x;
      positions[base + 1] = prev.y;
      positions[base + 2] = prev.z;
      positions[base + 3] = p.x;
      positions[base + 4] = p.y;
      positions[base + 5] = p.z;
      seeds[line * 2] = hash(curveIndex + 4);
      seeds[line * 2 + 1] = hash(curveIndex + 4);
      along[line * 2] = (i - 1) / (samples - 1);
      along[line * 2 + 1] = i / (samples - 1);
      line += 1;
    });
  });
  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, Math.max(line, 1) * 6), 3));
  lines.setAttribute("aSeed", new THREE.BufferAttribute(seeds.subarray(0, Math.max(line, 1) * 2), 1));
  lines.setAttribute("aAlong", new THREE.BufferAttribute(along.subarray(0, Math.max(line, 1) * 2), 1));
  lines.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(Math.max(line, 1) * 4), 2));
  return lines;
}

function makeHeadFilamentGeometry(mesh: THREE.Mesh, quality: Quality) {
  const position = mesh.geometry.getAttribute("position");
  const curves: THREE.Vector3[][] = [];
  const skull: THREE.Vector3[] = [];
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (Math.abs(x) > 0.24 || y < -0.02 || y > 0.36 || z < 0.1 || z > 0.52) continue;
    if (Math.hypot(x + 0.036, y - 0.2) < 0.026 && z > 0.42) continue;
    skull.push(new THREE.Vector3(x, y, z));
  }
  const pool = subsamplePool(skull, quality === "high" ? 1800 : 900);
  const rows = quality === "high" ? 3000 : 1500;
  for (let row = 0; row < rows && pool.length > 8; row += 1) {
    const seed = pool[Math.floor(hash(row + 11) * pool.length) % pool.length];
    if (seed.z > 0.46) continue;
    const curve = [seed.clone()];
    let current = seed.clone();
    const side = hash(row + 5) > 0.5 ? 1 : -1;
    const back = hash(row + 17) > 0.38;
    for (let step = 0; step < 14; step += 1) {
      let best: THREE.Vector3 | null = null;
      let bestScore = 1e9;
      for (let h = 0; h < pool.length; h += 1) {
        const candidate = pool[h];
        const dz = back ? current.z - candidate.z : candidate.z - current.z;
        const dy = candidate.y - current.y;
        if (dz < 0.004) continue;
        if (candidate.z > 0.49) continue;
        const dx = candidate.x - current.x - side * 0.004;
        const score = dx * dx * 2.4 + dy * dy * 1.2 + (dz - 0.018) * (dz - 0.018);
        if (score >= bestScore) continue;
        bestScore = score;
        best = candidate;
      }
      if (!best) break;
      current = best.clone();
      current.x += (hash(row * 13 + step) - 0.5) * 0.012;
      current.y += (hash(row * 17 + step) - 0.5) * 0.01;
      curve.push(current.clone());
    }
    if (curve.length >= 4) curves.push(curve);
  }
  const meridians = quality === "high" ? 16 : 10;
  for (let row = 0; row < meridians && skull.length > 8; row += 1) {
    const angle = -Math.PI + ((row + 0.5) / meridians) * Math.PI * 2;
    const curve: THREE.Vector3[] = [];
    for (let station = 0; station < 8; station += 1) {
      const z = 0.2 + (station / 7) * 0.26;
      const targetY = 0.16 + Math.sin(angle) * 0.08;
      const targetX = Math.cos(angle) * 0.09;
      curve.push(nearestPoint(skull, (candidate) => {
        const dz = candidate.z - z;
        const dy = candidate.y - targetY;
        const dx = candidate.x - targetX;
        return dx * dx + dy * dy + dz * dz * 1.5;
      }));
    }
    if (curve.length >= 4) curves.push(curve);
  }
  return packCurves(curves, quality === "high" ? 12 : 8);
}

function makeChestFilamentGeometry(mesh: THREE.Mesh, quality: Quality) {
  const position = mesh.geometry.getAttribute("position");
  const chest: THREE.Vector3[] = [];
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (Math.abs(x) > 0.34 || y > 0.18 || y < -0.36 || z < -0.2 || z > 0.36) continue;
    if (z > 0.3 && y > 0.08) continue;
    chest.push(new THREE.Vector3(x, y, z));
  }
  const curves: THREE.Vector3[][] = [];
  const pool = subsamplePool(chest, quality === "high" ? 2200 : 1100);
  const rows = quality === "high" ? 3600 : 1800;
  for (let row = 0; row < rows && pool.length > 8; row += 1) {
    const seed = pool[Math.floor(hash(row + 31) * pool.length) % pool.length];
    const curve = [seed.clone()];
    let current = seed.clone();
    const side = Math.sign(seed.x || (hash(row + 7) > 0.5 ? 1 : -1));
    const driftX = side * (0.003 + hash(row + 7) * 0.007);
    const driftY = -0.008 - hash(row + 9) * 0.008;
    const driftZ = -0.01 - hash(row + 13) * 0.01;
    for (let step = 0; step < 12; step += 1) {
      const target = current.clone().add(new THREE.Vector3(driftX, driftY, driftZ));
      target.x += (hash(row * 11 + step) - 0.5) * 0.014;
      target.y += (hash(row * 19 + step) - 0.5) * 0.01;
      const snapped = pickNear(pool, (candidate) => {
        const dx = candidate.x - target.x;
        const dy = candidate.y - target.y;
        const dz = candidate.z - target.z;
        return dx * dx * 1.8 + dy * dy * 1.2 + dz * dz * 1.4;
      }, row * 23 + step);
      if (snapped.distanceToSquared(target) > 0.022) break;
      current = target.lerp(snapped, 0.42);
      curve.push(current.clone());
    }
    if (curve.length >= 5) curves.push(curve);
  }
  return packCurves(curves, quality === "high" ? 12 : 8);
}

function subsamplePool(pool: THREE.Vector3[], limit: number) {
  if (pool.length <= limit) return pool;
  const sampled: THREE.Vector3[] = [];
  const step = pool.length / limit;
  for (let i = 0; i < limit; i += 1) sampled.push(pool[Math.min(pool.length - 1, Math.floor(i * step))]);
  return sampled;
}

function makeWingFlowGeometry(mesh: THREE.Mesh, quality: Quality) {
  const position = mesh.geometry.getAttribute("position");
  const curves: THREE.Vector3[][] = [];
  const high = quality === "high";
  for (const side of [-1, 1] as const) {
    const raw: THREE.Vector3[] = [];
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      if (side * x < 0.1) continue;
      raw.push(new THREE.Vector3(x, position.getY(i), position.getZ(i)));
    }
    if (raw.length < 12) continue;
    const pool = subsamplePool(raw, high ? 2800 : 1400);
    const pickSeed = (row: number, salt: number) => pool[Math.floor(hash(row + salt) * pool.length) % pool.length];
    const stations = high ? 20 : 14;
    const spanBins: THREE.Vector3[][] = Array.from({ length: stations }, () => []);
    for (const point of pool) {
      const t = (side * point.x - 0.12) / 0.84;
      const index = Math.max(0, Math.min(stations - 1, Math.floor(t * stations)));
      spanBins[index].push(point);
    }
    const nearestInBin = (bin: THREE.Vector3[], target: THREE.Vector3, salt: number) => {
      if (bin.length === 0) return null;
      return pickNear(bin, (candidate) => {
        const dx = candidate.x - target.x;
        const dy = candidate.y - target.y;
        const dz = candidate.z - target.z;
        return dx * dx * 0.35 + dy * dy + dz * dz;
      }, salt);
    };

    const primaries = high ? 2100 : 1050;
    for (let row = 0; row < primaries; row += 1) {
      const start = Math.floor(hash(row + 3) * 5);
      if (spanBins[start].length === 0) continue;
      const seed = spanBins[start][Math.floor(hash(row + side * 19 + 6) * spanBins[start].length) % spanBins[start].length];
      const curve = [seed.clone()];
      let current = seed.clone();
      const driftY = (hash(row + 8) - 0.48) * 0.028;
      const driftZ = (hash(row + 11) - 0.46) * 0.03;
      const end = stations - 1 - Math.floor(hash(row + 15) * 3);
      for (let station = start + 1; station <= end; station += 1) {
        const target = current.clone();
        target.x = side * (0.12 + ((station + 0.5) / stations) * 0.84);
            target.y += driftY + Math.sin(station * 0.55 + row) * 0.026;
            target.z += driftZ + Math.cos(station * 0.48 + row) * 0.024;
        const next = nearestInBin(spanBins[station], target, row * 13 + station + side * 5);
        if (!next || next.distanceTo(current) > 0.28) break;
        current = next.clone();
        current.y += (hash(row * 7 + station) - 0.5) * 0.008;
        current.z += (hash(row * 11 + station) - 0.5) * 0.008;
        curve.push(current.clone());
      }
      if (curve.length < 8) continue;
      const last = curve[curve.length - 1];
      const prev = curve[curve.length - 2];
      const trail = last.clone().sub(prev);
      if (trail.lengthSq() > 1e-6) {
        trail.normalize();
        trail.y += 0.03 + hash(row + 31) * 0.07;
        trail.x += side * 0.08;
        trail.normalize();
        let tip = last.clone();
        const extra = 10 + Math.floor(hash(row + 41) * 12);
        for (let step = 0; step < extra; step += 1) {
          tip = tip.clone().addScaledVector(trail, 0.03);
          tip.y += Math.sin(step * 0.38 + row) * 0.01;
          curve.push(tip.clone());
        }
      }
      curves.push(curve);
    }

    const wisps = high ? 360 : 180;
    for (let row = 0; row < wisps; row += 1) {
      const seed = pickSeed(row, side * 67 + 4);
      if (side * seed.x < 0.4) continue;
      const curve = [seed.clone()];
      let current = seed.clone();
      const dir = new THREE.Vector3(
        side * (0.28 + hash(row + 6) * 0.4),
        0.04 + hash(row + 12) * 0.14,
        -0.22 - hash(row + 18) * 0.3,
      ).normalize();
      const steps = 18 + Math.floor(hash(row + 9) * 14);
      for (let step = 0; step < steps; step += 1) {
        current = current.clone().addScaledVector(dir, 0.032);
        current.y += Math.sin(step * 0.34 + row) * 0.012;
        curve.push(current.clone());
      }
      if (curve.length >= 12) curves.push(curve);
    }
  }
  return packCurves(curves, high ? 28 : 16);
}

function makeBeakGeometry() {
  const curves: THREE.Vector3[][] = [];
  for (let s = 0; s < 8; s += 1) {
    const side = (s - 3.5) * 0.0032;
    const drop = (hash(s + 3) - 0.5) * 0.0012;
    curves.push([
      new THREE.Vector3(side, 0.198 + drop, 0.448),
      new THREE.Vector3(side * 0.86, 0.186 + drop, 0.496),
      new THREE.Vector3(side * 0.62, 0.166 + drop, 0.536),
      new THREE.Vector3(side * 0.34, 0.142 + drop, 0.564),
      new THREE.Vector3(side * 0.12, 0.118 + drop, 0.556),
      new THREE.Vector3(side * 0.04, 0.098 + drop, 0.528),
    ]);
  }
  return packCurves(curves, 10);
}

function makeRibbonGeometry(lines: THREE.BufferGeometry) {
  const pos = lines.getAttribute("position");
  const uv = lines.getAttribute("uv");
  const seed = lines.getAttribute("aSeed");
  const along = lines.getAttribute("aAlong");
  const segs = Math.floor(pos.count / 2);
  const positions = new Float32Array(segs * 4 * 3);
  const others = new Float32Array(segs * 4 * 3);
  const sides = new Float32Array(segs * 4);
  const uvs = new Float32Array(segs * 4 * 2);
  const seeds = new Float32Array(segs * 4);
  const alongs = new Float32Array(segs * 4);
  const indices = new Uint32Array(segs * 6);
  for (let s = 0; s < segs; s += 1) {
    const a = s * 2;
    const b = a + 1;
    const corners = [
      [a, b, -1],
      [a, b, 1],
      [b, a, -1],
      [b, a, 1],
    ] as const;
    for (let c = 0; c < 4; c += 1) {
      const [self, other, side] = corners[c];
      const i = s * 4 + c;
      positions[i * 3] = pos.getX(self);
      positions[i * 3 + 1] = pos.getY(self);
      positions[i * 3 + 2] = pos.getZ(self);
      others[i * 3] = pos.getX(other);
      others[i * 3 + 1] = pos.getY(other);
      others[i * 3 + 2] = pos.getZ(other);
      sides[i] = side;
      uvs[i * 2] = uv.getX(self);
      uvs[i * 2 + 1] = uv.getY(self);
      seeds[i] = seed.getX(self);
      alongs[i] = along.getX(self);
    }
    const base = s * 4;
    indices[s * 6] = base;
    indices[s * 6 + 1] = base + 1;
    indices[s * 6 + 2] = base + 2;
    indices[s * 6 + 3] = base + 1;
    indices[s * 6 + 4] = base + 3;
    indices[s * 6 + 5] = base + 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aOther", new THREE.BufferAttribute(others, 3));
  geometry.setAttribute("aSide", new THREE.BufferAttribute(sides, 1));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute("aAlong", new THREE.BufferAttribute(alongs, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}

function makeTrailGeometry(quality: Quality) {
  const curves: THREE.Vector3[][] = [];
  const origins = [
    new THREE.Vector3(0.92, 0.32, 0.34),
    new THREE.Vector3(-0.9, 0.3, 0.3),
    new THREE.Vector3(0.08, -0.12, -0.5),
    new THREE.Vector3(-0.06, -0.16, -0.46),
  ];
  const strands = quality === "high" ? 28 : 14;
  origins.forEach((origin, originIndex) => {
    for (let s = 0; s < strands; s += 1) {
      const seed = originIndex * 19 + s * 5;
      const side = Math.sign(origin.x || (s % 2 === 0 ? 1 : -1));
      const back = 1.7 + hash(seed) * 2.1;
      const sweep = (hash(seed + 2) - 0.4) * 0.9;
      const drop = 0.06 + hash(seed + 4) * 0.36;
      const lift = 0.1 + hash(seed + 6) * 0.42;
      curves.push([
        origin.clone(),
        origin.clone().add(new THREE.Vector3(side * 0.08, lift * 0.4, -back * 0.2)),
        origin.clone().add(new THREE.Vector3(side * 0.12 + sweep * 0.4, lift * 0.55 - drop * 0.12, -back * 0.46)),
        origin.clone().add(new THREE.Vector3(side * 0.06 + sweep * 0.8, lift * 0.18 - drop * 0.5, -back * 0.74)),
        origin.clone().add(new THREE.Vector3(sweep * 0.9, lift * 0.02 - drop, -back)),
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

function makeLineMaterial(uniforms: EagleUniforms, trail: boolean, beak = false, filament = false, part: "feather" | "head" | "chest" | "wing" | "wingGlow" = "feather") {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime;
      uniform float uFlap;
      uniform float uScroll;
      uniform float uRibbon;
      uniform vec2 uResolution;
      attribute float aSeed;
      attribute float aAlong;
      attribute float aSide;
      attribute vec3 aOther;
      varying float vSeed;
      varying float vAlong;
      varying float vSide;
      varying vec3 vLocal;
      varying vec2 vUv;
      ${DEFORM}
      void main() {
        vSeed = aSeed;
        vAlong = aAlong;
        vSide = aSide;
        vLocal = position;
        vUv = uv;
        vec3 p = deformEagle(position, uFlap, uTime, uScroll);
        vec3 q = deformEagle(aOther, uFlap, uTime, uScroll);
        float cycle = fract(uTime * (0.08 + aSeed * 0.05) + aSeed);
        p += flowDir(position) * cycle * ${trail ? "0.05" : "0.008"};
        q += flowDir(aOther) * cycle * ${trail ? "0.05" : "0.008"};
        vec4 clipP = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
        vec4 clipQ = projectionMatrix * viewMatrix * modelMatrix * vec4(q, 1.0);
        vec2 ndcP = clipP.xy / max(clipP.w, 0.0001);
        vec2 ndcQ = clipQ.xy / max(clipQ.w, 0.0001);
        float aspect = uResolution.x / max(uResolution.y, 1.0);
        vec2 dir = ndcQ - ndcP;
        dir.x *= aspect;
        float len = length(dir);
        vec2 n = len > 0.00001 ? vec2(-dir.y, dir.x) / len : vec2(0.0, 1.0);
        n.x /= aspect;
        float head = headMask(position);
        float wingW = smoothstep(0.16, 0.62, abs(position.x));
        float nearW = smoothstep(0.1, 0.55, -position.x);
        float width = uRibbon * ${trail ? "0.86" : beak ? "2.05" : part === "head" ? "0.38" : part === "chest" ? "0.52" : part === "wingGlow" ? "2.6" : part === "wing" ? "0.92" : "0.5"} * mix(1.0, ${filament ? "0.9" : "0.78"}, head) * mix(1.0, 1.06, wingW) * (1.0 - nearW * ${part === "wing" || part === "wingGlow" ? "0.16" : "0.08"}) * (1.0 - smoothstep(0.008, 0.055, uScroll) * 0.86) / max(uResolution.y, 1.0);
        clipP.xy += n * aSide * width * clipP.w;
        gl_Position = clipP;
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
      uniform vec2 uResolution;
      uniform float uCopyMode;
      uniform sampler2D uMap;
      uniform float uHasMap;
      varying float vSeed;
      varying float vAlong;
      varying float vSide;
      varying vec3 vLocal;
      varying vec2 vUv;
      ${DEFORM}
      ${LIGHT}
      void main() {
        vec3 tex = vec3(0.72);
        if (uHasMap > 0.5 && ${trail ? "false" : "true"}) tex = texture2D(uMap, vUv).rgb;
        vec3 color = lightTint(vLocal, tex, vSeed, uTime);
        if (${beak ? "true" : "false"}) color = vec3(1.0, 0.74, 0.24);
        float wing = smoothstep(0.16, 0.72, abs(vLocal.x));
        float fade = ${trail ? "smoothstep(1.0, 0.04, vAlong)" : part === "wing" || part === "wingGlow" ? "smoothstep(0.0, 0.06, vAlong) * mix(1.0, 0.42, vAlong)" : "smoothstep(0.0, 0.08, vAlong) * mix(0.98, 0.28, vAlong)"};
        float pulse = 0.82 + 0.18 * sin(uTime * 2.1 + vSeed * 9.0 + vAlong * 7.0);
        float edge = exp(-vSide * vSide * ${beak ? "3.8" : part === "wingGlow" ? "0.85" : "2.15"});
        float head = headMask(vLocal);
        float chest = (1.0 - wing) * (1.0 - head);
        float alpha = uOpacity * fade * pulse * edge * ${trail ? "0.11" : beak ? "0.92" : part === "head" ? "0.142" : part === "chest" ? "0.18" : part === "wingGlow" ? "0.018" : part === "wing" ? "0.086" : "0.036"};
        alpha *= ${trail ? "1.0" : "mix(0.7, 1.0, wing)"};
        alpha *= ${trail ? "1.0" : part === "head" ? "1.0" : filament ? "mix(1.0, 0.78, head)" : "mix(1.0, 0.1, head)"};
        alpha *= ${trail ? "1.0" : part === "chest" ? "1.1" : filament ? "mix(1.0, 1.04, chest)" : "mix(1.0, 0.48, chest)"};
        float nearWing = smoothstep(0.12, 0.62, -vLocal.x);
        float nearRoot = smoothstep(0.08, 0.22, -vLocal.x) * (1.0 - smoothstep(0.34, 0.58, -vLocal.x));
        alpha *= ${trail || part === "head" || part === "chest" ? "1.0" : part === "wing" || part === "wingGlow" ? "1.0 - nearWing * 0.12 - nearRoot * 0.16" : "1.0 - nearWing * 0.08 - nearRoot * 0.18"};
        float wingRoot = smoothstep(0.1, 0.22, abs(vLocal.x)) * (1.0 - smoothstep(0.36, 0.62, abs(vLocal.x)));
        alpha *= ${part === "wing" || part === "wingGlow" ? "1.0 - wingRoot * 0.42" : "1.0"};
        float trailEdge = smoothstep(0.22, 0.7, abs(vLocal.x)) * (1.0 - smoothstep(-0.06, 0.12, vLocal.y));
        alpha *= ${part === "wing" || part === "wingGlow" ? "1.0 - trailEdge * 0.4" : "1.0"};
        float face = head * smoothstep(0.34, 0.46, vLocal.z);
        alpha *= ${part === "head" ? "1.0 - face * 0.42" : "1.0"};
        alpha *= ${part === "head" || part === "chest" ? "mix(1.0, 0.58, step(1.5, uCopyMode))" : part === "wing" || part === "wingGlow" ? "mix(1.0, 0.7, step(1.5, uCopyMode))" : "1.0"};
        float legs = 1.0 - smoothstep(-0.2, -0.02, vLocal.y);
        alpha *= ${trail ? "1.0" : "1.0 - legs * 0.96"};
        color *= ${trail ? "1.14" : "1.18"} * uGain;
        if (${trail ? "true" : "false"}) color = mix(color, vec3(0.62, 0.84, 1.0), 0.36);
        if (${trail ? "false" : "true"}) color = mix(color, vec3(0.94, 0.97, 1.0), 0.42 * (1.0 - wing));
        if (${trail ? "false" : "true"}) color = mix(color, vec3(0.96, 0.98, 1.0), head * 0.34);
        if (${trail ? "false" : "true"}) color = mix(color, vec3(0.95, 0.98, 1.0), chest * 0.38);
        if (${trail ? "false" : "true"}) color = mix(color, vec3(0.78, 0.88, 1.0), (1.0 - smoothstep(0.22, 0.58, abs(vLocal.x))) * 0.16);
        if (${trail ? "false" : "true"}) color = mix(color, vec3(0.46, 0.74, 1.0), smoothstep(0.28, 0.86, abs(vLocal.x)) * 0.38);
        if (${beak ? "true" : "false"}) color = vec3(1.0, 0.74, 0.24);
        float leave = smoothstep(0.008, 0.04, uScroll);
        alpha *= 1.0 - leave * ${trail ? "0.42" : "0.88"};
        alpha *= 1.0 - smoothstep(0.04, 0.095, uScroll);
        alpha *= labelClear(gl_FragCoord.xy, uLabelFade, uLabelEdge, uLabelSoft);
        alpha *= copyClear(gl_FragCoord.xy, uResolution, uScroll, uCopyMode);
        if (alpha < 0.016) discard;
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
      uniform vec2 uResolution;
      uniform float uCopyMode;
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
        vec3 color = lightTint(vLocal, tex, vSeed, uTime);
        if (${spark ? "true" : "false"}) color = vec3(1.0, 0.82, 0.38);
        if (${core ? "true" : "false"}) color = mix(color, vec3(0.98, 0.99, 1.0), 0.22);
        if (${trail ? "true" : "false"}) color = mix(color, vec3(0.4, 0.72, 1.0), 0.5);
        color *= uGain;
        float twinkle = 0.8 + 0.2 * sin(uTime * 2.8 + vSeed * 18.0);
        float wingMask = smoothstep(0.16, 0.72, abs(vLocal.x));
        float head = headMask(vLocal);
        float chest = (1.0 - wingMask) * (1.0 - head);
        float alpha = glow * twinkle * uOpacity * (${glow ? "0.01" : spark ? "0.62" : trail ? "0.3" : strand ? "0.11" : core ? "0.16" : "0.12"});
        alpha *= ${trail || spark ? "1.0" : "mix(1.0, 0.11, wingMask)"};
        alpha *= ${core || (!glow && !drift && !trail && !spark && !strand) ? "mix(1.0, 0.82, chest)" : "1.0"};
        float legs = 1.0 - smoothstep(-0.22, -0.02, vLocal.y);
        alpha *= ${spark || trail || drift ? "1.0" : "1.0 - legs * 0.97"};
        alpha *= ${strand ? "mix(0.14, 0.22, wingMask)" : "1.0"};
        alpha *= ${core ? "mix(0.62, 0.045, wingMask)" : "1.0"};
        alpha *= ${glow ? "mix(0.22, 0.02, wingMask)" : "1.0"};
        alpha *= ${spark ? "0.5 + 0.5 * step(0.32, vSeed)" : "1.0"};
        alpha *= ${spark || trail || drift ? "1.0" : "mix(1.0, 0.18, head)"};
        alpha *= ${glow ? "mix(1.0, 0.12, head)" : "1.0"};
        if (${spark || trail || drift ? "false" : "true"}) color = mix(color, vec3(0.96, 0.98, 1.0), max(head, chest) * 0.22);
        float eyeHole = 1.0 - smoothstep(0.01, 0.024, distance(vLocal, vec3(-0.036, 0.198, 0.462)));
        alpha *= ${spark || trail || drift ? "1.0" : "1.0 - eyeHole"};
        alpha *= 1.0 - vDrift * 0.28;
        float leave = smoothstep(0.008, 0.04, uScroll);
        alpha *= 1.0 - ${drift || trail ? "leave * 0.04" : "leave * 0.42"};
        alpha *= ${drift || trail ? "mix(1.0, 1.7, leave)" : "1.0"};
        alpha *= 1.0 - smoothstep(${drift ? "0.09, 0.2" : "0.05, 0.12"}, uScroll);
        alpha *= labelClear(gl_FragCoord.xy, uLabelFade, uLabelEdge, uLabelSoft);
        alpha *= copyClear(gl_FragCoord.xy, uResolution, uScroll, uCopyMode);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

function makeEyeGeometry() {
  const positions = new Float32Array(11 * 3);
  const uvs = new Float32Array(11 * 2);
  for (let i = 0; i < 10; i += 1) {
    const angle = (i / 10) * Math.PI * 2;
    positions[i * 3] = -0.034 + Math.cos(angle) * 0.012;
    positions[i * 3 + 1] = 0.2 + Math.sin(angle) * 0.011;
    positions[i * 3 + 2] = 0.472;
  }
  positions[10 * 3] = -0.034;
  positions[10 * 3 + 1] = 0.2;
  positions[10 * 3 + 2] = 0.474;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return geometry;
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
        float pupil = 1.0 - step(0.0001, length(position - vec3(-0.034, 0.2, 0.474)));
        gl_PointSize = mix(11.4, 7.2, pupil) * uPixel * (3.4 / max(0.7, -view.z));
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
        float pupil = 1.0 - smoothstep(0.006, 0.014, distance(vLocal, vec3(-0.034, 0.2, 0.474)));
        float ring = smoothstep(0.012, 0.018, distance(vLocal, vec3(-0.034, 0.2, 0.474)));
        float alpha = uOpacity * (1.0 - smoothstep(0.02, 0.06, uScroll));
        if (alpha < 0.06) discard;
        vec3 color = mix(vec3(0.92, 0.96, 1.0), vec3(0.01, 0.015, 0.03), pupil);
        gl_FragColor = vec4(color, min(1.0, alpha * mix(0.72, 1.0, pupil) * max(ring, pupil)));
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
  const debugLayer = new URLSearchParams(window.location.search).get("layer") || "";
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
    uGain: { value: quality === "high" ? 1.14 : 1.36 },
    uLabelFade: { value: 0 },
    uLabelEdge: { value: 0 },
    uLabelSoft: { value: 1 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uCopyMode: { value: 0 },
    uRibbon: { value: 3.2 },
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
  const filamentMaterial = makeLineMaterial(uniforms, false, false, true);
  const headFilamentMaterial = makeLineMaterial(uniforms, false, false, true, "head");
  const chestFilamentMaterial = makeLineMaterial(uniforms, false, false, true, "chest");
  const wingFilamentMaterial = makeLineMaterial(uniforms, false, false, true, "wing");
  const wingGlowMaterial = makeLineMaterial(uniforms, false, false, true, "wingGlow");
  const beakMaterial = makeLineMaterial(uniforms, false, true);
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

  const surfaceCount = quality === "high" ? 20000 : 14000;
  const surfaceGeometry = sampleSurface(source, surfaceCount, 0.35, 3.2, 4.6);
  const surface = new THREE.Points(surfaceGeometry, pointMaterial);
  eagle.add(surface);

  const glowCount = quality === "high" ? 640 : 420;
  const glowGeometry = sampleSurface(source, glowCount, 0.12, 2.4, 3.2);
  const glow = new THREE.Points(glowGeometry, glowMaterial);
  eagle.add(glow);

  const coreCount = quality === "high" ? 12000 : 8000;
  const coreGeometry = sampleSurface(source, coreCount, 0.04, 4.2, 6.4);
  const core = new THREE.Points(coreGeometry, coreMaterial);
  eagle.add(core);

  const eyeGeometry = makeEyeGeometry();
  const eyes = new THREE.Points(eyeGeometry, eyeMaterial);
  eyes.renderOrder = 8;
  eagle.add(eyes);

  const filamentSource = sampleSurface(source, quality === "high" ? 14000 : 8600, 5.4, 3.4, 5.2);
  const feathers = makeFeatherGeometry(filamentSource, quality === "high" ? 14800 : 8800, quality === "high" ? 20 : 12);
  filamentSource.dispose();
  const featherRibbons = makeRibbonGeometry(feathers.lines);
  feathers.lines.dispose();
  const featherLines = new THREE.Mesh(featherRibbons, featherLineMaterial);
  featherLines.frustumCulled = false;
  featherLines.visible = true;
  const strands = new THREE.Points(feathers.points, strandMaterial);
  strands.visible = true;
  eagle.add(featherLines);
  eagle.add(strands);

  const headLines = makeHeadFilamentGeometry(source, quality);
  const headRibbons = makeRibbonGeometry(headLines);
  headLines.dispose();
  const headMesh = new THREE.Mesh(headRibbons, headFilamentMaterial);
  headMesh.frustumCulled = false;
  headMesh.renderOrder = 6;
  eagle.add(headMesh);

  const chestLines = makeChestFilamentGeometry(source, quality);
  const chestRibbons = makeRibbonGeometry(chestLines);
  chestLines.dispose();
  const chestMesh = new THREE.Mesh(chestRibbons, chestFilamentMaterial);
  chestMesh.frustumCulled = false;
  chestMesh.renderOrder = 5;
  eagle.add(chestMesh);

  const wingLines = makeWingFlowGeometry(source, quality);
  const wingRibbons = makeRibbonGeometry(wingLines);
  wingLines.dispose();
  const wingGlow = new THREE.Mesh(wingRibbons, wingGlowMaterial);
  wingGlow.frustumCulled = false;
  wingGlow.renderOrder = 3;
  eagle.add(wingGlow);
  const wingMesh = new THREE.Mesh(wingRibbons, wingFilamentMaterial);
  wingMesh.frustumCulled = false;
  wingMesh.renderOrder = 4;
  eagle.add(wingMesh);

  const beakLines = makeBeakGeometry();
  const beakRibbons = makeRibbonGeometry(beakLines);
  beakLines.dispose();
  const beakMesh = new THREE.Mesh(beakRibbons, beakMaterial);
  beakMesh.frustumCulled = false;
  beakMesh.renderOrder = 9;
  eagle.add(beakMesh);

  const driftCount = quality === "high" ? 900 : 420;
  const driftGeometry = sampleSurface(source, driftCount, 1.4, 0.6);
  const drift = new THREE.Points(driftGeometry, driftMaterial);
  eagle.add(drift);

  const sparkCount = quality === "high" ? 1200 : 760;
  const sparkGeometry = sampleSurface(source, sparkCount, 2.6, 1.2);
  const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
  eagle.add(sparks);

  const trails = makeTrailGeometry(quality);
  const trailRibbons = makeRibbonGeometry(trails.lines);
  trails.lines.dispose();
  const trailLines = new THREE.Mesh(trailRibbons, trailLineMaterial);
  trailLines.frustumCulled = false;
  const trailPoints = new THREE.Points(trails.points, trailPointMaterial);
  eagle.add(trailLines);
  eagle.add(trailPoints);

  if (debugLayer) {
    const show = (name: string, obj: THREE.Object3D) => {
      obj.visible = debugLayer.split(",").includes(name);
    };
    show("points", surface);
    show("glow", glow);
    show("core", core);
    show("eyes", eyes);
    show("feather", featherLines);
    show("strand", strands);
    show("head", headMesh);
    show("chest", chestMesh);
    show("wing", wingMesh);
    show("wingglow", wingGlow);
    show("beak", beakMesh);
    show("drift", drift);
    show("spark", sparks);
    show("trail", trailLines);
    show("trailpts", trailPoints);
  }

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
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.046, 0.22, 0.9);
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
      root.position.set(-0.04, 1.92, 0);
      root.rotation.set(pitch, yaw, roll * 0.5);
      camera.position.set(-2.28, 1.84, -2.12);
      camera.lookAt(-0.02, 1.56, 0);
    } else if (width <= 960) {
      root.position.set(0.0, 1.7, 0);
      root.rotation.set(pitch, yaw, roll * 0.62);
      camera.position.set(-2.08, 1.64, -2.18);
      camera.lookAt(0.06, 1.38, 0);
    } else {
      root.position.set(1.52, 0.1, 0);
      root.rotation.set(pitch, yaw, roll);
      camera.position.set(-0.28, 0.2, -1.62);
      camera.lookAt(2.05, 0.06, 0);
    }
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    const nextPixel = Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.75 : 1.2);
    const viewScale = width < 800 ? 0.36 : width <= 960 ? 0.64 : 1.42;
    uniforms.uPixel.value = nextPixel * Math.max(0.3, viewScale / 1.42);
    const labelsOn = width > 960;
    const labelStrip = 18 + 168;
    const labelSoft = 44;
    uniforms.uLabelFade.value = labelsOn ? 1 : 0;
    uniforms.uLabelEdge.value = Math.max(0, width - labelStrip - labelSoft) * nextPixel;
    uniforms.uLabelSoft.value = labelSoft * nextPixel;
    uniforms.uResolution.value.set(width * nextPixel, height * nextPixel);
    uniforms.uCopyMode.value = width > 960 ? 1 : 2;
    uniforms.uGain.value = (width <= 960 ? 0.78 : 1) * (quality === "high" ? 1.14 : 1.36);
    uniforms.uRibbon.value = (width < 800 ? 2.2 : width <= 960 ? 2.6 : 4.2) * nextPixel;
    bloom.strength = width < 800 ? 0.028 : width <= 960 ? 0.034 : 0.05;
    bloom.threshold = 0.9;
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
    uniforms.uOpacity.value = 1 - scroll * 0.48;
    const viewWidthNow = canvas.clientWidth || window.innerWidth;
    bloom.strength = (viewWidthNow < 800 ? 0.028 : viewWidthNow <= 960 ? 0.034 : 0.05) * (1 - Math.min(1, scroll * 12));
    const breath = 1 + Math.sin(time * 0.9) * 0.01;
    const viewWidth = canvas.clientWidth || window.innerWidth;
    const mobile = viewWidth < 800;
    const tablet = viewWidth >= 800 && viewWidth <= 960;
    const viewScale = mobile ? 0.36 : tablet ? 0.64 : 1.42;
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
      featherRibbons.dispose();
      headRibbons.dispose();
      chestRibbons.dispose();
      wingRibbons.dispose();
      beakRibbons.dispose();
      feathers.points.dispose();
      driftGeometry.dispose();
      sparkGeometry.dispose();
      trailRibbons.dispose();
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
      filamentMaterial.dispose();
      headFilamentMaterial.dispose();
      chestFilamentMaterial.dispose();
      wingFilamentMaterial.dispose();
      wingGlowMaterial.dispose();
      beakMaterial.dispose();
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
