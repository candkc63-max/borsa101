import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export type EagleHandle = {
  setScroll: (value: number) => void;
  setPaused: (value: boolean) => void;
  dispose: () => void;
};

type Quality = "high" | "low";

type FlapUniforms = {
  uTime: { value: number };
  uFlap: { value: number };
  uScroll: { value: number };
};

function hash(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function applyWingShader(material: THREE.MeshStandardMaterial, uniforms: FlapUniforms) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uFlap = uniforms.uFlap;
    shader.uniforms.uScroll = uniforms.uScroll;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform float uFlap;
uniform float uScroll;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
float wing = smoothstep(0.28, 0.78, abs(transformed.x));
float angle = uFlap * wing * sign(transformed.x);
float cs = cos(angle);
float sn = sin(angle);
float px = transformed.x;
float py = transformed.y - 0.02;
transformed.x = px * cs - py * sn;
transformed.y = 0.02 + px * sn + py * cs;
transformed.y += sin(uTime * 0.9) * 0.012;
float dissolve = smoothstep(0.08, 0.9, uScroll);
transformed += normalize(transformed + vec3(0.001)) * dissolve * (0.35 + wing * 0.8);
transformed.x += dissolve * sign(transformed.x) * 0.25;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `float rim = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.4);
outgoingLight += vec3(0.42, 0.7, 1.0) * rim * 0.48;
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => "eagle-wing-flap-rim";
}

function sampleDust(root: THREE.Object3D, count: number) {
  const positions: number[] = [];
  const seeds: number[] = [];
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
  });
  let cursor = 0;
  for (const mesh of meshes) {
    const attr = mesh.geometry.getAttribute("position");
    if (!attr) continue;
    const step = Math.max(1, Math.floor(attr.count / Math.max(1, count)));
    for (let i = 0; i < attr.count && positions.length / 3 < count; i += step) {
      const v = new THREE.Vector3().fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld);
      positions.push(v.x, v.y, v.z);
      seeds.push(hash(cursor + 1));
      cursor += 1;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
  return geometry;
}

export async function createEagle(canvas: HTMLCanvasElement, quality: Quality): Promise<EagleHandle | null> {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: quality === "high",
    powerPreference: "high-performance",
  });
  if (!renderer.getContext()) {
    renderer.forceContextLoss();
    renderer.dispose();
    return null;
  }

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const yaw = 3.22;
  const pitch = 0.02;
  const roll = 0;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40);
  camera.position.set(2.4, 0.28, -1.7);

  scene.add(new THREE.HemisphereLight(0xc5ddff, 0x0a1018, 0.78));
  const key = new THREE.DirectionalLight(0xf4f7ff, 1.85);
  key.position.set(-1.5, 2.5, -1.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x6eb0ff, 2.1);
  rim.position.set(-2.0, 1.3, 1.9);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xd5e4ff, 1.15);
  fill.position.set(1.5, 0.35, -1.5);
  scene.add(fill);
  const eyeGlow = new THREE.PointLight(0x9fd4ff, 0.55, 1.8);
  scene.add(eyeGlow);

  const loader = new GLTFLoader();
  let gltf;
  try {
    gltf = await loader.loadAsync("/eagle.glb");
  } catch {
    renderer.forceContextLoss();
    renderer.dispose();
    return null;
  }

  const eagle = gltf.scene;
  const flap: FlapUniforms = {
    uTime: { value: 0 },
    uFlap: { value: 0 },
    uScroll: { value: 0 },
  };
  const materials: THREE.Material[] = [];
  eagle.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.material;
    const list = Array.isArray(source) ? source : [source];
    const next = list.map((item) => {
      const material = (item as THREE.MeshStandardMaterial).clone();
      material.roughness = 0.46;
      material.metalness = 0.08;
      material.color = new THREE.Color(0.92, 0.96, 1);
      material.emissive = new THREE.Color(0x102038);
      material.emissiveIntensity = 0.08;
      material.transparent = true;
      material.side = THREE.DoubleSide;
      applyWingShader(material, flap);
      materials.push(material);
      return material;
    });
    mesh.material = Array.isArray(source) ? next : next[0];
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

  const dustCount = quality === "high" ? 1400 : 420;
  const dustGeometry = sampleDust(eagle, dustCount);
  const dustMaterial = new THREE.PointsMaterial({
    color: 0xb9dcff,
    size: quality === "high" ? 0.011 : 0.013,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  root.add(dust);

  const starCount = quality === "high" ? 220 : 80;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    starPos[i * 3] = (hash(i + 3) - 0.35) * 6;
    starPos[i * 3 + 1] = (hash(i + 11) - 0.5) * 3.4;
    starPos[i * 3 + 2] = (hash(i + 19) - 0.5) * 4;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0x8eb7ff,
    size: 0.02,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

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
      root.position.set(0.1, 1.42, 0);
      root.rotation.set(pitch, yaw, roll * 0.4);
      camera.position.set(-1.05, 1.58, -1.85);
      camera.lookAt(0.26, 1.36, 0);
    } else {
      root.position.set(0.78, 0.12, 0);
      root.rotation.set(pitch, yaw, roll);
      camera.position.set(-0.18, 0.26, -1.08);
      camera.lookAt(1.02, 0.06, 0);
    }
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    const pixel = Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.75 : 1.2);
    renderer.setPixelRatio(pixel);
    renderer.setSize(width, height, false);
  };

  const onMove = (event: PointerEvent) => {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -((event.clientY / window.innerHeight) * 2 - 1);
  };

  const draw = (now: number) => {
    const elapsed = (now - start) / 1000;
    const time = reduced ? 1.2 : elapsed;
    flap.uTime.value = time;
    flap.uFlap.value = reduced ? 0.03 : Math.sin(time * 0.62) * 0.08;
    flap.uScroll.value = scroll;
    const breath = 1 + Math.sin(time * 0.9) * 0.012;
    const mobileScale = (canvas.clientWidth || window.innerWidth) < 800 ? 0.78 : 1;
    const pulse = scale * mobileScale * breath * (1 - scroll * 0.18);
    root.scale.set(pulse, pulse, pulse);
    const baseYaw = yaw;
    const mobile = (canvas.clientWidth || window.innerWidth) < 800;
    root.rotation.y = baseYaw + Math.sin(time * 0.35) * 0.025 + mouse.x * 0.04;
    root.rotation.x = pitch + mouse.y * 0.025;
    root.rotation.z = (mobile ? roll * 0.45 : roll) + Math.sin(time * 0.45) * 0.018;
    dustMaterial.opacity = 0.28 * (1 - scroll);
    starMaterial.opacity = 0.4 * (1 - scroll * 0.7);
    for (const material of materials) {
      (material as THREE.MeshStandardMaterial).opacity = 1 - scroll * 0.92;
    }
    eyeGlow.position.set(root.position.x - 0.28, root.position.y + 0.22, root.position.z - 0.2);
    eyeGlow.intensity = 0.55;
    renderer.render(scene, camera);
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
      dustGeometry.dispose();
      dustMaterial.dispose();
      starGeometry.dispose();
      starMaterial.dispose();
      for (const material of materials) material.dispose();
      eagle.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
      });
      renderer.forceContextLoss();
      renderer.dispose();
    },
  };
}
