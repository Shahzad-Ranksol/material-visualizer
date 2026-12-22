// The live command center's 3D world (ported from SnapServe's): loaded only by the command
// center page, through a dynamic import, so three.js never reaches the customer apps' bundle.
//
//   hub      -- the showroom (the visualizer), centre stage
//   designs  -- the most designed scenes, framed pictures orbiting it, size = designs finished
//   regions  -- one van per install region, driving the route ring, speed = quote requests
//   sources  -- one glass column per traffic source, height = visitors
//
// Clicking anything focuses the camera on it and calls `onSelect`, which opens the Live Stats drawer.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import type { WorldNode } from './liveData';

export interface WorldData {
  hub: WorldNode;
  designs: WorldNode[];
  regions: WorldNode[];
  sources: WorldNode[];
}

export interface World {
  update: (data: WorldData) => void;
  focus: (id: string) => void;
  reset: () => void;
  dispose: () => void;
}

const RING = { hub: 3.2, design: 6.5, route: 10.5, source: 14.5 };
const HOME_POSITION = new THREE.Vector3(0, 14, 24);
const HOME_TARGET = new THREE.Vector3(0, 1.2, 0);

const C = {
  brass: new THREE.Color('#c39553'),
  brassLight: new THREE.Color('#e4cda4'),
  sage: new THREE.Color('#8fb3a1'),
  spruce: new THREE.Color('#1e2b29'),
  paper: new THREE.Color('#f6f3ec'),
  clay: new THREE.Color('#c96f4a'),
};
const PALETTE = [C.brass, C.sage, C.clay];

interface Node {
  id: string;
  type: WorldNode['type'];
  data: WorldNode;
  group: THREE.Group;
  glow: THREE.Sprite;
  label: CSS2DObject;
  hover: boolean;
  scale: number;
  targetScale: number;
  frame?: THREE.Group;
  phase?: number;
  angle?: number;
  lane?: number;
  speed?: number;
  column?: THREE.Group;
  height?: number;
  targetHeight?: number;
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function labelElement(node: WorldNode) {
  const el = document.createElement('div');
  el.className = 'pointer-events-none whitespace-nowrap rounded-full border border-white/15 bg-[#1e2b29]/85 px-2.5 py-1 text-[12px] font-medium text-white shadow-lg backdrop-blur-md transition-opacity duration-200';
  el.append(document.createElement('span'), document.createElement('span'));
  (el.lastChild as HTMLElement).className = 'ml-1.5 text-white/60';
  setLabel(el, node);
  return el;
}

function setLabel(el: HTMLElement, node: WorldNode) {
  el.firstChild!.textContent = node.label;
  el.lastChild!.textContent = node.type === 'design' ? `#${node.rank}` : (node.stats[0]?.[1] ?? '');
}

export function mountWorld(container: HTMLElement, initial: WorldData, { reducedMotion = false, onSelect }: { reducedMotion?: boolean; onSelect: (id: string | null) => void }): World | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  const glowMap = glowTexture();
  const loader = new THREE.TextureLoader();

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'block h-full w-full outline-none';
  container.appendChild(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.className = 'pointer-events-none absolute inset-0';
  container.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  const background = C.spruce.clone().multiplyScalar(0.6);
  scene.background = background;
  scene.fog = new THREE.Fog(background, 26, 60);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  camera.position.copy(HOME_POSITION);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(HOME_TARGET);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 6;
  controls.maxDistance = 60;
  controls.maxPolarAngle = Math.PI * 0.44;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.35;

  scene.add(new THREE.HemisphereLight(0xfff6ea, 0x0f1715, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(8, 16, 10);
  scene.add(sun);
  const hubLight = new THREE.PointLight(C.brass, 40, 18, 1.6);
  hubLight.position.set(0, 4, 0);
  scene.add(hubLight);

  // Floor: a glowing grid with a pulse sweeping outwards
  const floorMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uColor: { value: C.sage.clone().lerp(C.paper, 0.3) }, uAccent: { value: C.brass } },
    vertexShader: `
      varying vec2 vPos;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPos = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uAccent;
      varying vec2 vPos;
      float grid(vec2 p, float size) {
        vec2 g = abs(fract(p / size - 0.5) - 0.5) / fwidth(p / size);
        return 1.0 - min(min(g.x, g.y), 1.0);
      }
      void main() {
        float d = length(vPos);
        float fade = 1.0 - smoothstep(8.0, 40.0, d);
        float lines = grid(vPos, 1.0) * 0.25 + grid(vPos, 5.0) * 0.55;
        float pulse = smoothstep(1.6, 0.0, abs(d - mod(uTime * 3.5, 42.0)));
        vec3 color = mix(uColor, uAccent, pulse);
        float alpha = (lines * (0.35 + pulse * 0.9) + pulse * 0.05) * fade;
        gl_FragColor = vec4(color, alpha);
      }`,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Rings, the route as a road, and two tilted orbitals around the showroom
  const rings = new THREE.Group();
  scene.add(rings);
  ([[RING.hub, C.brass, 0.55], [RING.design, C.brassLight, 0.3], [RING.route, C.brass, 0.45], [RING.source, C.sage, 0.3]] as const).forEach(([r, color, opacity]) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.035, r + 0.035, 160),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    rings.add(ring);
  });
  const road = new THREE.Mesh(new THREE.RingGeometry(RING.route - 0.9, RING.route + 0.9, 160), new THREE.MeshBasicMaterial({ color: C.spruce, transparent: true, opacity: 0.6, depthWrite: false }));
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.01;
  rings.add(road);
  const orbitals = [0.35, -0.5].map((tilt, i) => {
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(RING.hub + 0.6 + i * 0.5, 0.025, 8, 160),
      new THREE.MeshBasicMaterial({ color: i ? C.sage : C.brass, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    torus.position.y = 2;
    torus.rotation.set(Math.PI / 2 + tilt, 0, 0);
    scene.add(torus);
    return torus;
  });

  // Rising particles
  const particleCount = 420;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    const r = 2 + Math.random() * 30;
    const a = Math.random() * Math.PI * 2;
    positions.set([Math.cos(a) * r, Math.random() * 12, Math.sin(a) * r], i * 3);
  }
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  scene.add(new THREE.Points(particleGeometry, new THREE.PointsMaterial({ color: C.brassLight, size: 0.08, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, map: glowMap })));

  // ---- nodes ----
  const nodes = new Map<string, Node>();
  const designOrbit = new THREE.Group();
  scene.add(designOrbit);

  const glowSprite = (color: THREE.Color, size: number) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    sprite.scale.setScalar(size);
    sprite.userData.baseOpacity = 0.6;
    sprite.raycast = () => {};
    return sprite;
  };
  const standard = (color: THREE.ColorRepresentation, options: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, ...options });

  function register(data: WorldNode, group: THREE.Group, glow: THREE.Sprite, extra: Partial<Node> & { labelHeight?: number } = {}) {
    group.traverse((child) => { child.userData.nodeId = data.id; });
    const label = new CSS2DObject(labelElement(data));
    label.position.set(0, extra.labelHeight ?? 1.6, 0);
    label.element.classList.toggle('opacity-0', data.type !== 'hub');
    group.add(label);
    const { labelHeight: _, ...rest } = extra;
    const node: Node = { id: data.id, type: data.type, data, group, glow, label, hover: false, scale: 1, targetScale: 1, ...rest };
    nodes.set(data.id, node);
    return node;
  }

  function buildHub(data: WorldNode) {
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.35, 48), standard(C.spruce.clone().multiplyScalar(1.8)));
    base.position.y = 0.18;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 2.1), standard(C.paper));
    body.position.y = 1.25;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.1, 4), standard(C.brass));
    roof.position.y = 2.7;
    roof.rotation.y = Math.PI / 4;
    const windowMaterial = standard(C.brassLight, { emissive: C.brassLight, emissiveIntensity: 1.1 });
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.05), windowMaterial);
    door.position.set(0, 0.85, 1.06);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.05), windowMaterial);
    left.position.set(-0.85, 1.2, 1.06);
    const right = left.clone();
    right.position.x = 0.85;
    group.add(base, body, roof, door, left, right);
    // A little picket fence before the showroom
    const picket = standard(C.paper);
    for (let i = -5; i <= 5; i++) {
      if (Math.abs(i) < 2) continue;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.05), picket);
      p.position.set(i * 0.2, 0.56, 1.75);
      group.add(p);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.04), picket);
    rail.position.set(0, 0.62, 1.73);
    group.add(rail);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 20), new THREE.MeshBasicMaterial({ color: C.brass }));
    beacon.position.y = 3.45;
    const glow = glowSprite(C.brass, 3.2);
    glow.position.y = 3.45;
    group.add(beacon, glow);
    scene.add(group);
    return register(data, group, glow, { labelHeight: 4.3 });
  }

  function buildDesign(data: WorldNode, index: number, count: number, max: number) {
    const pivot = new THREE.Group();
    const angle = (index / Math.max(count, 1)) * Math.PI * 2;
    pivot.position.set(Math.cos(angle) * RING.design, 1.6, Math.sin(angle) * RING.design);
    const frame = new THREE.Group();
    const tint = PALETTE[index % PALETTE.length];
    const border = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 0.08), standard(C.paper));
    const pictureMaterial = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.8 });
    const picture = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 1.32), pictureMaterial);
    picture.position.z = 0.045;
    frame.add(border, picture);
    if (data.photo) {
      loader.load(data.photo, (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        const { width, height } = texture.image as { width: number; height: number };
        if (width > height) {
          texture.repeat.set(height / width, 1);
          texture.offset.set((1 - height / width) / 2, 0);
        } else if (height > width) {
          texture.repeat.set(1, width / height);
          texture.offset.set(0, (1 - width / height) / 2);
        }
        pictureMaterial.map = texture;
        pictureMaterial.color.set(0xffffff);
        pictureMaterial.needsUpdate = true;
      });
    }
    pivot.add(frame);
    const glow = glowSprite(tint, 2.8);
    glow.position.z = -0.2;
    pivot.add(glow);
    designOrbit.add(pivot);
    return register(data, pivot, glow, { frame, targetScale: 0.65 + 0.75 * Math.sqrt((data.weight || 0) / max), phase: Math.random() * Math.PI * 2, labelHeight: 1.3 });
  }

  function buildVan(data: WorldNode, index: number, count: number, max: number) {
    const group = new THREE.Group();
    const body = new THREE.Group();
    const color = PALETTE[index % PALETTE.length];
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.72), standard(color, { emissive: color, emissiveIntensity: 0.15 }));
    cargo.position.set(-0.2, 0.62, 0);
    // Boards on the roof rack: it's an install van
    const boards = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.5), standard('#b07a4a'));
    boards.position.set(-0.1, 1.03, 0);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.56, 0.68), standard(C.paper));
    cab.position.set(0.66, 0.54, 0);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.56), standard(0x2b3a4a, { emissive: 0x6fb3ff, emissiveIntensity: 0.35 }));
    windshield.position.set(0.92, 0.64, 0);
    body.add(cargo, boards, cab, windshield);
    const wheelGeometry = new THREE.CylinderGeometry(0.15, 0.15, 0.1, 16);
    const wheelMaterial = standard(0x101514);
    ([[-0.5, 0.36], [-0.5, -0.36], [0.6, 0.36], [0.6, -0.36]] as const).forEach(([x, z]) => {
      const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, 0.16, z);
      body.add(wheel);
    });
    const headlight = glowSprite(C.brassLight, 0.9);
    headlight.position.set(1.0, 0.45, 0);
    body.add(headlight);
    group.add(body);
    const glow = glowSprite(color, 2.4);
    glow.position.y = 0.3;
    group.add(glow);
    scene.add(group);
    return register(data, group, glow, {
      angle: (index / Math.max(count, 1)) * Math.PI * 2,
      lane: index % 2 ? 0.45 : -0.45,
      speed: 0.06 + 0.3 * ((data.weight || 0) / max),
      labelHeight: 1.6,
    });
  }

  function buildSource(data: WorldNode, index: number, count: number, max: number) {
    const group = new THREE.Group();
    const angle = (index / Math.max(count, 1)) * Math.PI * 2 + Math.PI / Math.max(count, 1);
    group.position.set(Math.cos(angle) * RING.source, 0, Math.sin(angle) * RING.source);
    const color = [C.sage, C.brass, C.clay][index % 3];
    const height = 0.6 + 3.2 * ((data.weight || 0) / max);
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const box = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.32, emissive: color, emissiveIntensity: 0.4, depthWrite: false }));
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 }));
    const column = new THREE.Group();
    column.add(box, edges);
    column.scale.set(1, height, 1);
    column.position.y = height / 2 + 0.5;
    group.add(column);
    const glow = glowSprite(color, 3);
    glow.position.y = 0.4;
    group.add(glow);
    scene.add(group);
    return register(data, group, glow, { column, height, targetHeight: height, phase: Math.random() * Math.PI * 2, labelHeight: height + 1.3 });
  }

  function disposeObject(object: THREE.Object3D) {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      ([] as THREE.Material[]).concat((mesh.material as THREE.Material | THREE.Material[]) ?? []).forEach((m) => {
        (m as THREE.MeshStandardMaterial).map?.dispose();
        m.dispose();
      });
    });
  }

  function removeNode(node: Node) {
    node.label.element.remove();
    node.group.removeFromParent();
    disposeObject(node.group);
    nodes.delete(node.id);
  }

  const maxWeight = (list: WorldNode[]) => Math.max(1, ...list.map((n) => n.weight || 0));

  // Rebuild a type only when its ids changed; otherwise retarget sizes and speeds so updates animate
  function syncType(type: WorldNode['type'], list: WorldNode[], build: (d: WorldNode, i: number, n: number, max: number) => Node) {
    const existing = [...nodes.values()].filter((n) => n.type === type);
    const same = existing.length === list.length && list.every((item) => nodes.get(item.id)?.type === type);
    const max = maxWeight(list);
    if (!same) {
      existing.forEach(removeNode);
      list.forEach((item, i) => build(item, i, list.length, max));
      return;
    }
    list.forEach((item) => {
      const node = nodes.get(item.id)!;
      node.data = item;
      setLabel(node.label.element, item);
      const share = (item.weight || 0) / max;
      if (type === 'design') node.targetScale = 0.65 + 0.75 * Math.sqrt(share);
      if (type === 'region') node.speed = 0.06 + 0.3 * share;
      if (type === 'source') node.targetHeight = 0.6 + 3.2 * share;
    });
  }

  function sync(data: WorldData) {
    const hub = nodes.get('hub');
    if (hub) {
      hub.data = data.hub;
      setLabel(hub.label.element, data.hub);
    } else {
      buildHub(data.hub);
    }
    syncType('design', data.designs, buildDesign);
    syncType('region', data.regions, buildVan);
    syncType('source', data.sources, buildSource);
    if (selectedId && !nodes.has(selectedId)) reset();
  }

  // ---- hover, selection, camera focus ----
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hovered: Node | null = null;
  let selectedId: string | null = null;
  let tween: { start: number; duration: number; fromTarget: THREE.Vector3; fromPosition: THREE.Vector3; toTarget: THREE.Vector3; toPosition: THREE.Vector3 } | null = null;
  const down = { x: 0, y: 0 };

  function pick(event: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects([...nodes.values()].map((n) => n.group), true).find((h) => h.object.userData.nodeId);
    return hit ? nodes.get(hit.object.userData.nodeId) ?? null : null;
  }

  const showLabel = (node: Node, visible: boolean) => {
    if (node.type !== 'hub') node.label.element.classList.toggle('opacity-0', !visible);
  };

  function setHovered(node: Node | null) {
    if (hovered === node) return;
    if (hovered) {
      hovered.hover = false;
      showLabel(hovered, hovered.id === selectedId);
    }
    hovered = node;
    if (node) {
      node.hover = true;
      showLabel(node, true);
    }
    renderer.domElement.style.cursor = node ? 'pointer' : '';
  }

  const worldPosition = (node: Node, target = new THREE.Vector3()) => node.group.getWorldPosition(target);

  function startTween(toTarget: THREE.Vector3, toPosition: THREE.Vector3) {
    tween = { start: performance.now(), duration: reducedMotion ? 0 : 1100, fromTarget: controls.target.clone(), fromPosition: camera.position.clone(), toTarget, toPosition };
  }

  function focus(id: string, notify = false) {
    const node = nodes.get(id);
    if (!node) return;
    const previous = selectedId ? nodes.get(selectedId) : undefined;
    selectedId = id;
    if (previous && previous !== node) showLabel(previous, false);
    showLabel(node, true);
    controls.autoRotate = false;
    const target = worldPosition(node);
    const outward = new THREE.Vector3(target.x, 0, target.z);
    if (outward.lengthSq() < 0.01) outward.set(0, 0, 1);
    outward.normalize();
    const distance = node.type === 'hub' ? 9 : 6;
    startTween(target, target.clone().add(outward.multiplyScalar(distance)).add(new THREE.Vector3(0, distance * 0.55, 0)));
    if (notify) onSelect(id);
  }

  function reset(notify = false) {
    if (selectedId && nodes.get(selectedId)) showLabel(nodes.get(selectedId)!, false);
    selectedId = null;
    controls.autoRotate = !reducedMotion;
    startTween(HOME_TARGET.clone(), homePosition.clone());
    if (notify) onSelect(null);
  }

  const onPointerMove = (e: PointerEvent) => { if (e.pointerType === 'mouse') setHovered(pick(e)); };
  const onPointerDown = (e: PointerEvent) => { down.x = e.clientX; down.y = e.clientY; };
  const onPointerUp = (e: PointerEvent) => {
    // A drag to orbit the camera is not a click
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const node = pick(e);
    if (node) focus(node.id, true);
    else if (selectedId) reset(true);
  };
  const onPointerLeave = () => setHovered(null);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);
  controls.addEventListener('start', () => { tween = null; });

  // ---- sizing, visibility, loop ----
  const homePosition = HOME_POSITION.clone();
  function resize() {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    renderer.setSize(width, height, false);
    labels.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    // Narrow views pull the camera back so the whole world stays in frame
    homePosition.copy(HOME_POSITION).multiplyScalar(THREE.MathUtils.clamp(1.5 / camera.aspect, 1, 1.75));
    if (!selectedId && !tween) {
      camera.position.copy(homePosition);
      controls.target.copy(HOME_TARGET);
    }
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  let onScreen = true;
  const intersectionObserver = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    updateLoop();
  });
  intersectionObserver.observe(container);
  function updateLoop() {
    renderer.setAnimationLoop(onScreen && !document.hidden ? tick : null);
  }
  document.addEventListener('visibilitychange', updateLoop);

  const clock = new THREE.Clock();
  const scratch = new THREE.Vector3();
  const motion = reducedMotion ? 0 : 1;

  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;
    floorMaterial.uniforms.uTime.value = time * motion;
    orbitals[0].rotation.z += dt * 0.35 * motion;
    orbitals[1].rotation.z -= dt * 0.25 * motion;
    designOrbit.rotation.y += dt * 0.06 * motion;

    if (motion) {
      const pos = particleGeometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i++) {
        const y = pos.getY(i) + dt * 0.25;
        pos.setY(i, y > 12 ? 0 : y);
      }
      pos.needsUpdate = true;
    }

    nodes.forEach((node) => {
      const active = node.hover || node.id === selectedId;
      const wanted = node.targetScale * (active ? 1.18 : 1);
      node.scale += (wanted - node.scale) * Math.min(1, dt * 8);
      const glowMat = node.glow.material as THREE.SpriteMaterial;
      if (node.type === 'hub') glowMat.opacity = 0.45 + 0.25 * Math.sin(time * 2.4 * motion) + (active ? 0.3 : 0);
      else glowMat.opacity = node.glow.userData.baseOpacity * (active ? 1.6 : 1);

      if (node.type === 'design') {
        node.group.scale.setScalar(node.scale);
        node.group.position.y = 1.6 + Math.sin(time * 1.3 + node.phase!) * 0.18 * motion;
        // Pictures face the camera, so the design always reads
        node.frame!.lookAt(camera.position);
      } else if (node.type === 'region') {
        node.angle! += dt * node.speed! * motion;
        const r = RING.route + node.lane!;
        node.group.position.set(Math.cos(node.angle!) * r, 0, Math.sin(node.angle!) * r);
        node.group.rotation.y = -(node.angle! + Math.PI / 2);
        node.group.scale.setScalar(node.scale);
      } else if (node.type === 'source') {
        node.height! += (node.targetHeight! - node.height!) * Math.min(1, dt * 3);
        node.column!.scale.set(1, node.height!, 1);
        node.column!.position.y = node.height! / 2 + 0.5 + Math.sin(time + node.phase!) * 0.12 * motion;
        node.column!.rotation.y += dt * 0.3 * motion;
        node.label.position.y = node.height! + 1.3;
        node.group.scale.setScalar(node.scale);
      } else {
        node.group.scale.setScalar(node.scale);
      }
    });

    if (tween) {
      const t = tween.duration === 0 ? 1 : Math.min(1, (performance.now() - tween.start) / tween.duration);
      const k = ease(t);
      // A moving node (a van, an orbiting design) is chased, not where it was
      const target = selectedId && nodes.get(selectedId) ? worldPosition(nodes.get(selectedId)!, scratch) : tween.toTarget;
      const offset = tween.toPosition.clone().sub(tween.toTarget);
      controls.target.lerpVectors(tween.fromTarget, target, k);
      camera.position.lerpVectors(tween.fromPosition, target.clone().add(offset), k);
      if (t >= 1) tween = null;
    } else if (selectedId && nodes.get(selectedId)) {
      const target = worldPosition(nodes.get(selectedId)!, scratch);
      const delta = target.sub(controls.target).multiplyScalar(Math.min(1, dt * 4));
      controls.target.add(delta);
      camera.position.add(delta);
    }

    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
  }

  sync(initial);
  updateLoop();

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    renderer.setAnimationLoop(null);
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    document.removeEventListener('visibilitychange', updateLoop);
    controls.dispose();
    disposeObject(scene);
    glowMap.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    labels.domElement.remove();
    nodes.clear();
  }

  return {
    update: (data) => { if (!disposed) sync(data); },
    focus: (id) => focus(id),
    reset: () => reset(),
    dispose,
  };
}
