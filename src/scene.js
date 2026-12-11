import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createMaterialLibrary } from './materials.js';

const EDGE_COLOR = 0x071018;
const GHOST_COLOR = 0x3e4a56;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeOutCubic = (t) => 1 - (1 - t) ** 3;

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.42,
    metalness: 0.22,
    ...opts,
  });
}

function addEdgeLines(mesh, group, color = EDGE_COLOR, opacity = 0.55) {
  const geo = new THREE.EdgesGeometry(mesh.geometry, 28);
  const line = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
  );
  line.position.copy(mesh.position);
  line.rotation.copy(mesh.rotation);
  line.scale.copy(mesh.scale);
  group.add(line);
  return line;
}

function markShadows(group) {
  group.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

function markSiteProps(group) {
  group.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
    }
  });
}

/* ------------------------------------------------------------------ */
/* 工地背景：程序化贴图与型材                                          */
/* ------------------------------------------------------------------ */

function makeCanvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeConcreteTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#303337';
    ctx.fillRect(0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 20;
      d[i] += n;
      d[i + 1] += n;
      d[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);

    // 水泥渍
    for (let i = 0; i < 24; i += 1) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 12 + Math.random() * 44;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(12,14,16,.10)');
      g.addColorStop(1, 'rgba(12,14,16,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 细裂纹
    ctx.strokeStyle = 'rgba(16,18,20,.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i += 1) {
      let x = Math.random() * w;
      let y = Math.random() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 5; k += 1) {
        x += (Math.random() - 0.5) * 34;
        y += (Math.random() - 0.5) * 34;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
}

function makeHazardTexture() {
  return makeCanvasTexture(128, 32, (ctx, w, h) => {
    ctx.fillStyle = '#1a1b1d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e89a2b';
    for (let x = -h; x < w + h; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 16, 0);
      ctx.lineTo(x + 16 - h, h);
      ctx.lineTo(x - h, h);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function makeNetTexture() {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(232, 140, 60, .4)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 12) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  });
}

function makeSignTexture() {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1b1d1f';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e89a2b';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f0b35a';
    ctx.font = 'bold 66px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('施工重地', w / 2, 108);
    ctx.fillStyle = '#e8e4da';
    ctx.font = 'bold 44px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('禁止入内', w / 2, 174);
    ctx.fillStyle = '#7d858c';
    ctx.font = '20px "Bahnschrift", "Segoe UI", sans-serif';
    ctx.fillText('CONSTRUCTION AREA · KEEP OUT', w / 2, 220);
  });
}

function tubeBetween(a, b, radius, material, segments = 6) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, len, segments),
    material,
  );
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize(),
  );
  return mesh;
}

class PartView {
  constructor(scene, part, group) {
    this.scene = scene;
    this.part = part;
    this.group = group;
    this.base = group.position.clone();
    this.state = 'active';
    this.token = 0;
    this.materials = [];
    this.seen = new Set();

    group.traverse((obj) => {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || this.seen.has(mat)) continue;
        this.seen.add(mat);
        this.materials.push({
          mat,
          color: mat.color ? mat.color.clone() : null,
          opacity: mat.opacity,
          transparent: mat.transparent,
          depthWrite: mat.depthWrite,
          emissive: mat.emissive ? mat.emissive.clone() : null,
          emissiveIntensity: mat.emissiveIntensity,
        });
      }
    });
  }

  tween(duration, update, done) {
    const token = ++this.token;
    const start = performance.now();
    const step = (now) => {
      if (token !== this.token) return;
      const t = clamp01((now - start) / duration);
      update(easeOutCubic(t));
      if (t < 1) requestAnimationFrame(step);
      else done?.();
    };
    requestAnimationFrame(step);
  }

  setHover(on) {
    if (this.state !== 'active') return;
    for (const entry of this.materials) {
      if (entry.emissive) {
        entry.mat.emissive.copy(on ? new THREE.Color(0x1d4a73) : entry.emissive);
        entry.mat.emissiveIntensity = on ? 1.0 : entry.emissiveIntensity;
      }
    }
  }

  setState(next, animate = true) {
    if (next === this.state) return;
    const prev = this.state;
    this.state = next;

    if (next === 'removed') {
      this.tween(
        animate ? 420 : 0,
        (t) => {
          this.group.position.y = this.base.y - t * 4.5;
          for (const entry of this.materials) {
            entry.mat.transparent = true;
            entry.mat.opacity = entry.opacity * (1 - t);
          }
        },
        () => {
          this.group.visible = false;
          this.group.traverse((obj) => {
            if (obj.isMesh) obj.castShadow = false;
          });
        },
      );
      return;
    }

    if (prev === 'removed') {
      this.group.visible = true;
      this.group.position.copy(this.base);
      for (const entry of this.materials) {
        entry.mat.opacity = 0;
        entry.mat.transparent = true;
      }
    }

    if (next === 'orphaned') {
      this.group.visible = true;
      this.group.traverse((obj) => {
        if (obj.isMesh) obj.castShadow = false;
      });
      const fromColors = this.materials.map((e) =>
        e.mat.color ? e.mat.color.clone() : null,
      );
      const fromOpacity = this.materials.map((e) => e.mat.opacity);
      const ghostOpacity =
        this.part.category === 'deck'
          ? 0.07
          : this.part.category === 'cross'
            ? 0.12
            : 0.15;
      this.tween(
        animate ? 340 : 0,
        (t) => {
          this.group.position.y = this.base.y;
          this.materials.forEach((entry, i) => {
            entry.mat.transparent = true;
            entry.mat.depthWrite = false;
            entry.mat.opacity = fromOpacity[i] + (ghostOpacity - fromOpacity[i]) * t;
            if (entry.mat.color && fromColors[i]) {
              entry.mat.color.copy(fromColors[i]).lerp(new THREE.Color(GHOST_COLOR), t);
            }
          });
        },
        () => {
          this.group.traverse((obj) => {
            if (obj.isMesh) obj.receiveShadow = false;
          });
        },
      );
      return;
    }

    // active
    this.group.visible = true;
    this.group.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    const fromColors = this.materials.map((e) =>
      e.mat.color ? e.mat.color.clone() : null,
    );
    const fromOpacity = this.materials.map((e) => e.mat.opacity);
    this.tween(
      animate ? 300 : 0,
      (t) => {
        this.group.position.copy(this.base);
        this.materials.forEach((entry, i) => {
          entry.mat.opacity =
            fromOpacity[i] + ((entry.opacity ?? 1) - fromOpacity[i]) * t;
          if (entry.mat.color && entry.color && fromColors[i]) {
            entry.mat.color.copy(fromColors[i]).lerp(entry.color, t);
          }
        });
      },
      () => {
        this.materials.forEach((entry) => {
          entry.mat.opacity = entry.opacity;
          entry.mat.transparent = entry.transparent;
          entry.mat.depthWrite = entry.depthWrite;
          if (entry.mat.color && entry.color) entry.mat.color.copy(entry.color);
          if (entry.mat.emissive && entry.emissive) {
            entry.mat.emissive.copy(entry.emissive);
            entry.mat.emissiveIntensity = entry.emissiveIntensity;
          }
        });
      },
    );
  }
}

export class TrussScene {
  constructor(container, parts, edges, callbacks = {}) {
    this.container = container;
    this.parts = parts;
    this.edges = edges;
    this.callbacks = callbacks;
    this.views = new Map();
    this.pickables = [];
    this.hovered = null;
    this.selected = null;
    this.pointer = new THREE.Vector2();
    this.raycaster = new THREE.Raycaster();
    this.dragStart = null;
    this.pointerDown = false;
    this.showEdges = false;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x171b1f, 75, 195);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
    this.camera.position.set(35, 20, 39);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(16, 5.0, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 22;
    this.controls.maxDistance = 135;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.update();

    this.matLib = createMaterialLibrary();
    this.setupEnvironment();
    this.setupLights();
    this.setupSite();
    this.buildParts();
    this.buildDependencyLines();
    this.usePost = !new URLSearchParams(location.search).has('nopost');
    if (this.usePost) this.setupPostprocessing();

    this.selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0xf0a33c);
    this.selectionBox.visible = false;
    this.selectionBox.material.depthTest = false;
    this.selectionBox.material.transparent = true;
    this.selectionBox.material.opacity = 0.95;
    this.selectionBox.renderOrder = 999;
    this.scene.add(this.selectionBox);

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.animate();
  }

  setupEnvironment() {
    const env = this.matLib.env;
    env.mapping = THREE.EquirectangularReflectionMapping;
    env.needsUpdate = true;
    this.scene.environment = env;

    const backdrop = this.matLib.backdrop;
    backdrop.mapping = THREE.EquirectangularReflectionMapping;
    backdrop.needsUpdate = true;
    this.scene.background = backdrop;

    // 真实 HDRI：黄昏天空 + 地面反射；加载失败则退回程序化环境
    const loader = new RGBELoader();
    loader.load(
      './vendor/textures/venice_sunset_1k.hdr',
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        this.hdri = tex;
        // 只用于金属反射；背景保留程序化黄昏天空，避免 HDRI 自带的城市/水面抢戏
        this.scene.environment = tex;
        this.renderer.toneMappingExposure = 1.12;
      },
      undefined,
      (err) => {
        console.warn('HDRI 加载失败，使用程序化环境贴图', err);
      },
    );
  }

  setupPostprocessing() {
    if (this.composer) return;
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.composer = new EffectComposer(this.renderer);
    this.composer.setSize(w, h);

    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.ssaoPass = new SSAOPass(this.scene, this.camera, w, h);
    this.ssaoPass.kernelRadius = 7;
    this.ssaoPass.minDistance = 0.0025;
    this.ssaoPass.maxDistance = 0.11;
    this.composer.addPass(this.ssaoPass);

    this.composer.addPass(new OutputPass());
  }

  setPostEnabled(enabled) {
    const current = Boolean(this.composer);
    if (enabled === current) return;
    if (enabled) {
      this.usePost = true;
      this.setupPostprocessing();
      this.resize();
    } else {
      this.usePost = false;
      this.composer = null;
      this.ssaoPass = null;
    }
  }

  setupLights() {
    const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x1b2733, 0.75);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(28, 52, 34);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -55;
    key.shadow.camera.right = 55;
    key.shadow.camera.top = 55;
    key.shadow.camera.bottom = -55;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 160;
    key.shadow.bias = -0.0006;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0x6fa8ff, 0.45);
    fill.position.set(-34, 22, -28);
    this.scene.add(fill);

    // 正面暖光，模拟工地碘钨灯/夕阳补光，避免钢结构正面过暗
    const front = new THREE.DirectionalLight(0xffe6c4, 0.9);
    front.position.set(12, 18, 42);
    this.scene.add(front);

    const rim = new THREE.PointLight(0xffb35c, 45, 120, 1.8);
    rim.position.set(30, 18, -34);
    this.scene.add(rim);

    const amb = new THREE.AmbientLight(0xffffff, 0.1);
    this.scene.add(amb);
  }

  setupSite() {
    this.site = new THREE.Group();
    this.scene.add(this.site);

    this.textures = {
      concrete: makeConcreteTexture(),
      hazard: makeHazardTexture(),
      net: makeNetTexture(),
      sign: makeSignTexture(),
    };

    this.createSlab();
    this.createPedestals();
    this.createScaffold(-18, -16);
    this.createScaffold(44, -18);
    this.createTowerCrane(4, -30);
    this.createSteelStack(46, -22);
    this.createCone(-2, 9);
    this.createCone(34, 9);
    this.createBarrier(-8, 11, 12, true);
    this.createBarrier(40, 12, 10, false);
    this.createDust();
    this.addSiteLights();
  }

  createSlab() {
    const concrete = this.textures.concrete;
    const slabTex = concrete.clone();
    slabTex.needsUpdate = true;
    slabTex.repeat.set(7, 5);

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(96, 0.6, 66),
      new THREE.MeshStandardMaterial({
        map: slabTex,
        color: 0xffffff,
        roughness: 0.96,
        metalness: 0.03,
      }),
    );
    slab.position.set(16, -3.85, -6);
    slab.receiveShadow = true;
    this.site.add(slab);

    // 作业面 / 硬化地坪
    const padTex = concrete.clone();
    padTex.needsUpdate = true;
    padTex.repeat.set(3, 1.6);
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(54, 0.22, 28),
      new THREE.MeshStandardMaterial({
        map: padTex,
        color: 0xd8dadd,
        roughness: 0.92,
        metalness: 0.02,
      }),
    );
    pad.position.set(16, -3.42, 0);
    pad.receiveShadow = true;
    this.site.add(pad);

    // 黄色警示边
    const hazard = this.textures.hazard.clone();
    hazard.needsUpdate = true;
    hazard.repeat.set(16, 1);
    const hazardMat = new THREE.MeshBasicMaterial({
      map: hazard,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    const strips = [
      { w: 54, h: 0.55, x: 16, z: 14.1, rot: 0 },
      { w: 54, h: 0.55, x: 16, z: -14.1, rot: 0 },
      { w: 0.55, h: 28, x: -11.1, z: 0, rot: Math.PI / 2 },
      { w: 0.55, h: 28, x: 43.1, z: 0, rot: Math.PI / 2 },
    ];
    for (const s of strips) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), hazardMat);
      strip.rotation.x = -Math.PI / 2;
      strip.rotation.z = s.rot;
      strip.position.set(s.x, -3.3, s.z);
      this.site.add(strip);
    }

    // 分仓缝
    const jointMat = new THREE.MeshBasicMaterial({ color: 0x1b1e20 });
    for (const x of [16 - 24, 16 + 24]) {
      const j = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 66), jointMat);
      j.position.set(x, -3.54, -6);
      this.site.add(j);
    }
    for (const z of [-6 - 16, -6 + 16]) {
      const j = new THREE.Mesh(new THREE.BoxGeometry(96, 0.02, 0.08), jointMat);
      j.position.set(16, -3.54, z);
      this.site.add(j);
    }

    const grid = new THREE.GridHelper(120, 60, 0x4a5056, 0x30353a);
    grid.position.set(16, -3.5, -6);
    grid.material.transparent = true;
    grid.material.opacity = 0.2;
    this.site.add(grid);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.ShadowMaterial({ opacity: 0.38 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(16, -3.51, -6);
    shadowPlane.receiveShadow = true;
    this.site.add(shadowPlane);
  }

  createPedestals() {
    const mat = this.matLib.concrete(0x8d8f8c);
    for (const x of [0, 32]) {
      const pedestal = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.2, 13), mat);
      pedestal.position.set(x, -2.95, 0);
      pedestal.castShadow = false;
      pedestal.receiveShadow = true;
      this.site.add(pedestal);
    }
  }

  createScaffold(x, z) {
    const g = new THREE.Group();
    g.position.set(x, -3.4, z);
    const steel = this.matLib.galvanized(0x6f7a82);
    const wood = new THREE.MeshStandardMaterial({
      color: 0x6d573a,
      roughness: 0.9,
    });
    const netMat = new THREE.MeshBasicMaterial({
      map: this.textures.net,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    for (const px of [0, 8]) {
      for (const pz of [0, 4]) {
        g.add(
          tubeBetween(
            new THREE.Vector3(px, 0, pz),
            new THREE.Vector3(px, 22, pz),
            0.16,
            steel,
          ),
        );
      }
    }

    for (let y = 0; y <= 20; y += 4) {
      g.add(
        tubeBetween(new THREE.Vector3(0, y, 0), new THREE.Vector3(8, y, 0), 0.1, steel),
      );
      g.add(
        tubeBetween(new THREE.Vector3(0, y, 4), new THREE.Vector3(8, y, 4), 0.1, steel),
      );
      g.add(
        tubeBetween(new THREE.Vector3(0, y, 0), new THREE.Vector3(0, y, 4), 0.1, steel),
      );
      g.add(
        tubeBetween(new THREE.Vector3(8, y, 0), new THREE.Vector3(8, y, 4), 0.1, steel),
      );
    }

    for (let y = 0; y < 20; y += 8) {
      g.add(
        tubeBetween(
          new THREE.Vector3(0, y, 0),
          new THREE.Vector3(8, y + 4, 0),
          0.09,
          steel,
        ),
      );
      g.add(
        tubeBetween(
          new THREE.Vector3(8, y, 0),
          new THREE.Vector3(0, y + 4, 0),
          0.09,
          steel,
        ),
      );
    }

    for (const y of [8, 14, 20]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.22, 1.3), wood);
      plank.position.set(4, y, 2);
      g.add(plank);
      const toe = new THREE.Mesh(
        new THREE.BoxGeometry(8.4, 0.3, 0.12),
        new THREE.MeshStandardMaterial({ color: 0xe89a2b, roughness: 0.7 }),
      );
      toe.position.set(4, y + 0.45, 2.65);
      g.add(toe);
    }

    const net = new THREE.Mesh(new THREE.PlaneGeometry(8, 22), netMat);
    net.position.set(4, 11, 4.02);
    net.castShadow = false;
    g.add(net);

    const tag = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.7, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xe89a2b, roughness: 0.6 }),
    );
    tag.position.set(0.3, 12, 4.12);
    g.add(tag);

    markSiteProps(g);
    net.castShadow = false;
    this.site.add(g);
  }

  createTowerCrane(x, z) {
    const g = new THREE.Group();
    g.position.set(x, -3.4, z);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x343a40,
      roughness: 0.78,
      metalness: 0.35,
    });
    const box = (w, h, d, px, py, pz) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(px, py, pz);
      g.add(m);
      return m;
    };

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(0.22, 48, 0.22, sx, 24, sz);
      }
    }
    for (let y = 2; y <= 46; y += 4) {
      box(2.2, 0.14, 0.14, 0, y, -1);
      box(2.2, 0.14, 0.14, 0, y, 1);
      box(0.14, 0.14, 2.2, -1, y, 0);
      box(0.14, 0.14, 2.2, 1, y, 0);
    }
    for (let y = 2; y < 46; y += 8) {
      g.add(
        tubeBetween(
          new THREE.Vector3(-1, y, -1),
          new THREE.Vector3(1, y + 4, -1),
          0.06,
          mat,
        ),
      );
      g.add(
        tubeBetween(
          new THREE.Vector3(1, y, 1),
          new THREE.Vector3(-1, y + 4, 1),
          0.06,
          mat,
        ),
      );
    }

    box(3.2, 2, 3.2, 0, 47.4, 0);

    // 主臂 / 平衡臂
    box(48, 0.18, 0.18, 24, 48.7, 0);
    box(48, 0.18, 0.18, 24, 49.7, 0);
    box(16, 0.18, 0.18, -8, 48.7, 0);
    box(16, 0.18, 0.18, -8, 49.7, 0);

    for (let i = 0; i < 12; i += 1) {
      const x0 = i * 4;
      g.add(
        tubeBetween(
          new THREE.Vector3(x0, 48.7, 0),
          new THREE.Vector3(x0 + 4, 49.7, 0),
          0.06,
          mat,
        ),
      );
    }
    for (let i = 0; i < 4; i += 1) {
      const x0 = -i * 4;
      g.add(
        tubeBetween(
          new THREE.Vector3(x0, 49.7, 0),
          new THREE.Vector3(x0 - 4, 48.7, 0),
          0.06,
          mat,
        ),
      );
    }

    const apex = new THREE.Vector3(0, 55, 0);
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      g.add(
        tubeBetween(
          new THREE.Vector3(sx, 48.4, sz),
          apex,
          0.08,
          mat,
        ),
      );
    }

    const lineMat = new THREE.LineBasicMaterial({ color: 0x1c2024 });
    const cable = (a, b) => {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([a, b]),
        lineMat,
      );
      g.add(line);
    };
    cable(apex, new THREE.Vector3(47, 49.7, 0));
    cable(apex, new THREE.Vector3(-15.8, 49.7, 0));
    cable(new THREE.Vector3(32, 49.7, 0), new THREE.Vector3(32, 29.5, 0));

    const hook = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1, 1.4), mat);
    hook.position.set(32, 28.6, 0);
    g.add(hook);

    const light = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 8, 8),
      new THREE.MeshStandardMaterial({
        color: 0xff4a3d,
        emissive: 0xff2a1f,
        emissiveIntensity: 2,
      }),
    );
    light.position.copy(apex);
    g.add(light);
    this.craneLight = light;

    g.scale.setScalar(0.4);
    markSiteProps(g);
    this.site.add(g);
  }

  createSteelStack(x, z) {
    const g = new THREE.Group();
    g.position.set(x, -3.3, z);
    g.rotation.y = -0.22;
    const rust = this.matLib.weathered(0x7b4b36);
    const wood = new THREE.MeshStandardMaterial({
      color: 0x5e4a31,
      roughness: 0.9,
    });

    for (let i = 0; i < 4; i += 1) {
      const y = i * 0.95;
      const top = new THREE.Mesh(new THREE.BoxGeometry(13, 0.16, 0.8), rust);
      top.position.set(0, y + 0.55, 0);
      const web = new THREE.Mesh(new THREE.BoxGeometry(13, 0.55, 0.16), rust);
      web.position.set(0, y + 0.2, 0);
      const bot = new THREE.Mesh(new THREE.BoxGeometry(13, 0.16, 0.8), rust);
      bot.position.set(0, y - 0.12, 0);
      g.add(top, web, bot);
      for (const sx of [-4.5, 4.5]) {
        const dunnage = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 1.2), wood);
        dunnage.position.set(sx, y - 0.3, 0);
        g.add(dunnage);
      }
    }

    markSiteProps(g);
    this.site.add(g);
  }

  createCone(x, z) {
    const g = new THREE.Group();
    g.position.set(x, -3.3, z);
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.12, 1.3),
      new THREE.MeshStandardMaterial({ color: 0x1f2225, roughness: 0.8 }),
    );
    g.add(base);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.5, 1.4, 14),
      new THREE.MeshStandardMaterial({
        color: 0xe8641f,
        roughness: 0.55,
        emissive: 0x3a1204,
        emissiveIntensity: 0.35,
      }),
    );
    cone.position.y = 0.75;
    g.add(cone);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.42, 0.22, 14),
      new THREE.MeshStandardMaterial({ color: 0xf2ede4, roughness: 0.5 }),
    );
    band.position.y = 0.7;
    g.add(band);
    markSiteProps(g);
    this.site.add(g);
  }

  createBarrier(x, z, len, withSign) {
    const g = new THREE.Group();
    g.position.set(x, -3.3, z);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x3b4147,
      roughness: 0.7,
      metalness: 0.35,
    });
    const hazard = this.textures.hazard.clone();
    hazard.needsUpdate = true;
    hazard.repeat.set(len / 2.2, 1);
    const barMat = new THREE.MeshStandardMaterial({
      map: hazard,
      roughness: 0.7,
      metalness: 0.1,
    });

    for (const px of [-len / 2, 0, len / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.18), postMat);
      post.position.set(px, 1.2, 0);
      g.add(post);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.8), postMat);
      foot.position.set(px, 0.07, 0);
      g.add(foot);
    }

    for (const y of [1.15, 2.0]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.32, 0.14), barMat);
      bar.position.set(0, y, 0);
      g.add(bar);
    }

    if (withSign) {
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(5.4, 2.7),
        new THREE.MeshBasicMaterial({
          map: this.textures.sign,
          transparent: true,
          side: THREE.DoubleSide,
        }),
      );
      sign.position.set(0, 3.55, 0.08);
      g.add(sign);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(5.7, 3.0, 0.08), postMat);
      frame.position.set(0, 3.55, -0.02);
      g.add(frame);
    }

    markSiteProps(g);
    this.site.add(g);
  }

  createDust() {
    const count = 220;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = -30 + Math.random() * 92;
      positions[i * 3 + 1] = -2 + Math.random() * 40;
      positions[i * 3 + 2] = -40 + Math.random() * 62;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd8c4a0,
      size: 0.13,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.dust = new THREE.Points(geo, mat);
    this.scene.add(this.dust);
  }

  addSiteLights() {
    const warm = new THREE.PointLight(0xff9a4a, 85, 130, 1.7);
    warm.position.set(-16, 28, -18);
    this.scene.add(warm);

    const cool = new THREE.PointLight(0x6fa8ff, 38, 110, 1.8);
    cool.position.set(52, 20, 8);
    this.scene.add(cool);
  }

  buildParts() {
    for (const part of this.parts) {
      const group = this.createPart(part);
      group.userData.partId = part.id;
      group.userData.part = part;
      this.scene.add(group);
      this.pickables.push(group);
      const view = new PartView(this.scene, part, group);
      this.views.set(part.id, view);
      part.center = group.position.toArray();
    }
  }

  materialFor(part) {
    const back = part.id.includes('-B-');
    switch (part.category) {
      case 'bottomChord':
      case 'topChord':
        // 蓝灰防锈底漆
        return this.matLib.painted(back ? 0x3f566b : 0x4f6b82);
      case 'vertical':
      case 'diagonal':
        // 热镀锌
        return this.matLib.galvanized(back ? 0x9aa6ae : 0xb9c2c9);
      case 'bottomGusset':
      case 'topGusset':
        // 红丹防锈漆
        return this.matLib.painted(back ? 0x85452f : 0xa85a3c);
      case 'cross':
        return this.matLib.painted(back ? 0x66777d : 0x7f9298);
      case 'deck':
        return this.matLib.deck(0xb9c1c6);
      case 'bearing':
        return this.matLib.castIron(0x5e6b75);
      default:
        return this.matLib.painted(0x6b7a85);
    }
  }

  createPart(part) {
    switch (part.kind) {
      case 'beam':
        return this.createBeam(part);
      case 'gusset':
        return this.createGusset(part);
      case 'cross':
        return this.createCross(part);
      case 'deck':
        return this.createDeck(part);
      case 'bearing':
        return this.createBearing(part);
      default:
        throw new Error(`未知构件类型: ${part.kind}`);
    }
  }

  colorOf(part) {
    if (part.id.includes('-B-')) {
      return new THREE.Color(part.color).multiplyScalar(0.8).getHex();
    }
    return part.color;
  }

  createBeam(part) {
    const from = new THREE.Vector3(...part.a);
    const to = new THREE.Vector3(...part.b);
    const dir = to.clone().sub(from);
    const len = dir.length();
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const group = new THREE.Group();
    group.position.copy(mid);
    group.rotation.z = Math.atan2(dir.y, dir.x);

    const chord = part.category === 'bottomChord' || part.category === 'topChord';
    const depth = chord ? 1.5 : 1.05;
    const width = chord ? 0.95 : 0.7;
    const flange = chord ? 0.14 : 0.11;
    const web = chord ? 0.1 : 0.08;
    const mat = this.materialFor(part);
    const plateMat = this.matLib.castIron(0x3a4147);

    const addBox = (w, h, d, x, y, z, material = mat, edges = true) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      group.add(mesh);
      if (edges) addEdgeLines(mesh, group, EDGE_COLOR, 0.45);
      return mesh;
    };

    // 上下翼缘 + 腹板，构成真实工字钢截面
    addBox(len, flange, width, 0, depth / 2 - flange / 2, 0);
    addBox(len, flange, width, 0, -depth / 2 + flange / 2, 0);
    addBox(len, depth - 2 * flange, web, 0, 0, 0);

    // 端板 + 加劲肋
    addBox(0.14, depth * 0.96, width * 1.06, -len / 2 + 0.07, 0, 0, plateMat);
    addBox(0.14, depth * 0.96, width * 1.06, len / 2 - 0.07, 0, 0, plateMat);
    addBox(0.08, depth - 2 * flange, width * 0.92, -len / 2 + 0.42, 0, 0, plateMat);
    addBox(0.08, depth - 2 * flange, width * 0.92, len / 2 - 0.42, 0, 0, plateMat);

    markShadows(group);
    return group;
  }

  createGusset(part) {
    const [w, h] = part.size;
    const side = part.side || 1;
    const group = new THREE.Group();
    group.position.set(...part.pos);

    const plateMat = this.materialFor(part);
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.2),
      plateMat,
    );
    group.add(plate);
    addEdgeLines(plate, group);

    // 4 套 M20 高强螺栓：垫圈 + 六角头 + 螺母 + 螺杆
    const boltMat = this.matLib.zinc();
    const washerMat = this.matLib.castIron(0x3b4248);
    const nutMat = this.matLib.castIron(0x4a5259);
    const hx = w * 0.27;
    const hy = h * 0.27;
    for (const x of [-hx, hx]) {
      for (const y of [-hy, hy]) {
        const shank = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.1, 0.62, 10),
          boltMat,
        );
        shank.rotation.x = Math.PI / 2;
        shank.position.set(x, y, 0);
        group.add(shank);

        const washer = new THREE.Mesh(
          new THREE.CylinderGeometry(0.26, 0.26, 0.06, 12),
          washerMat,
        );
        washer.rotation.x = Math.PI / 2;
        washer.position.set(x, y, side * 0.13);
        group.add(washer);

        const head = new THREE.Mesh(
          new THREE.CylinderGeometry(0.2, 0.2, 0.18, 6),
          boltMat,
        );
        head.rotation.x = Math.PI / 2;
        head.position.set(x, y, side * 0.23);
        group.add(head);

        const nut = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.22, 0.16, 6),
          nutMat,
        );
        nut.rotation.x = Math.PI / 2;
        nut.position.set(x, y, -side * 0.2);
        group.add(nut);
      }
    }

    markShadows(group);
    return group;
  }

  createCross(part) {
    const [, , d] = part.size;
    const group = new THREE.Group();
    group.position.set(...part.pos);

    const depth = 0.95;
    const width = 0.75;
    const flange = 0.1;
    const web = 0.07;
    const mat = this.materialFor(part);
    const plateMat = this.matLib.castIron(0x3d444a);

    const addBox = (w, h, dd, x, y, z, material = mat) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), material);
      mesh.position.set(x, y, z);
      group.add(mesh);
      addEdgeLines(mesh, group, EDGE_COLOR, 0.45);
      return mesh;
    };

    addBox(width, flange, d, 0, depth / 2 - flange / 2, 0);
    addBox(width, flange, d, 0, -depth / 2 + flange / 2, 0);
    addBox(web, depth - 2 * flange, d, 0, 0, 0);

    for (const z of [-d / 2 + 0.07, d / 2 - 0.07]) {
      addBox(width + 0.35, depth + 0.35, 0.14, 0, 0, z, plateMat);
    }

    const boltMat = this.matLib.zinc();
    for (const z of [-d / 2 - 0.04, d / 2 + 0.04]) {
      for (const x of [-0.25, 0.25]) {
        const head = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.16, 0.16, 6),
          boltMat,
        );
        head.rotation.x = Math.PI / 2;
        head.position.set(x, 0, z);
        group.add(head);
      }
    }

    markShadows(group);
    return group;
  }

  createDeck(part) {
    const [w, , d] = part.size;
    const group = new THREE.Group();
    group.position.set(...part.pos);
    const deckMat = this.materialFor(part);
    const studMat = this.matLib.zinc();

    // 压型钢板底板
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), deckMat);
    base.position.y = -0.08;
    group.add(base);
    addEdgeLines(base, group, EDGE_COLOR, 0.45);

    // 5 道竖向肋
    for (let i = 0; i < 5; i += 1) {
      const x = -w / 2 + 0.8 + (i * (w - 1.6)) / 4;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, d), deckMat);
      rib.position.set(x, 0.02, 0);
      group.add(rib);
      addEdgeLines(rib, group, EDGE_COLOR, 0.4);

      // 每道肋上 3 个剪力钉
      for (let j = 0; j < 3; j += 1) {
        const stud = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.12, 0.34, 10),
          studMat,
        );
        stud.position.set(x, 0.28, -d / 2 + 1.2 + j * ((d - 2.4) / 2));
        group.add(stud);
      }
    }

    markShadows(group);
    return group;
  }

  createBearing(part) {
    const [w, h, d] = part.size;
    const group = new THREE.Group();
    group.position.set(...part.pos);

    const steelMat = this.matLib.castIron(0x3c4a58);
    const plateMat = this.matLib.castIron(0x4a5259);

    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), plateMat);
    base.position.y = -h * 0.4;
    group.add(base);
    addEdgeLines(base, group);

    // 两块竖向耳板 + 加劲肋
    for (const x of [-w * 0.32, w * 0.32]) {
      const side = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, h * 0.9, d * 0.92),
        steelMat,
      );
      side.position.set(x, 0, 0);
      group.add(side);
      addEdgeLines(side, group);
    }
    for (const x of [-w * 0.15, w * 0.15]) {
      const stiff = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, h * 0.78, d * 0.82),
        steelMat,
      );
      stiff.position.set(x, 0.1, 0);
      group.add(stiff);
      addEdgeLines(stiff, group, EDGE_COLOR, 0.4);
    }

    // 销轴
    const pinMat = this.matLib.zinc();
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, d * 0.98, 12),
      pinMat,
    );
    pin.rotation.x = Math.PI / 2;
    pin.position.y = 0.15;
    group.add(pin);

    // 4 根锚栓 + 螺母
    for (const x of [-w * 0.38, w * 0.38]) {
      for (const z of [-d * 0.36, d * 0.36]) {
        const bolt = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, h * 1.05, 8),
          pinMat,
        );
        bolt.position.set(x, -h * 0.25, z);
        group.add(bolt);
        const nut = new THREE.Mesh(
          new THREE.CylinderGeometry(0.15, 0.15, 0.12, 6),
          pinMat,
        );
        nut.position.set(x, -h * 0.4 + 0.2, z);
        group.add(nut);
      }
    }

    markShadows(group);
    return group;
  }

  buildDependencyLines() {
    const positions = [];
    const colors = [];
    const byId = new Map(this.parts.map((p) => [p.id, p]));
    for (const e of this.edges) {
      const a = byId.get(e.from)?.center;
      const b = byId.get(e.to)?.center;
      if (!a || !b) continue;
      positions.push(...a, ...b);
      colors.push(0.5, 0.88, 1, 0.5, 0.88, 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.6,
      depthTest: false,
      depthWrite: false,
    });
    this.depLines = new THREE.LineSegments(geo, mat);
    this.depLines.visible = false;
    this.depLines.renderOrder = 20;
    this.scene.add(this.depLines);
    this.depOrder = this.edges.map((e) => e);
  }

  updateDependencyLines(engine) {
    const colorAttr = this.depLines.geometry.getAttribute('color');
    const red = new THREE.Color(0xff6b63);
    const orange = new THREE.Color(0xc46a4a);
    const normal = new THREE.Color(0x6fd0f0);
    this.depOrder.forEach((e, i) => {
      const fromState = engine.getState(e.from);
      const toState = engine.getState(e.to);
      const c =
        fromState === 'removed'
          ? red
          : fromState === 'orphaned' || toState === 'orphaned'
            ? orange
            : normal;
      colorAttr.setXYZ(i * 2, c.r, c.g, c.b);
      colorAttr.setXYZ(i * 2 + 1, c.r, c.g, c.b);
    });
    colorAttr.needsUpdate = true;
  }

  setDependencyLines(visible) {
    this.showEdges = visible;
    this.depLines.visible = visible;
  }

  sync(engine) {
    for (const [id, view] of this.views) {
      view.setState(engine.getState(id));
    }
    this.updateDependencyLines(engine);
    if (this.selected) {
      const view = this.views.get(this.selected);
      if (!view || engine.getState(this.selected) === 'removed') {
        this.selectionBox.visible = false;
      } else {
        this.selectionBox.setFromObject(view.group);
        this.selectionBox.visible = true;
      }
    }
  }

  setSelected(id) {
    this.selected = id;
    if (!id) {
      this.selectionBox.visible = false;
      return;
    }
    const view = this.views.get(id);
    if (!view || view.state === 'removed') {
      this.selectionBox.visible = false;
      return;
    }
    this.selectionBox.setFromObject(view.group);
    this.selectionBox.visible = true;
  }

  setHover(id) {
    if (this.hovered === id) return;
    if (this.hovered) this.views.get(this.hovered)?.setHover(false);
    this.hovered = id;
    if (id) this.views.get(id)?.setHover(true);
    this.renderer.domElement.style.cursor = id
      ? this.views.get(id)?.state === 'active'
        ? 'pointer'
        : 'not-allowed'
      : 'grab';
  }

  pickAt(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    for (const hit of hits) {
      let obj = hit.object;
      while (obj && !obj.userData.partId) obj = obj.parent;
      if (!obj) continue;
      const view = this.views.get(obj.userData.partId);
      if (view && view.state !== 'removed') return obj.userData.partId;
    }
    return null;
  }

  bindEvents() {
    const el = this.renderer.domElement;

    el.addEventListener('pointerdown', (e) => {
      this.pointerDown = true;
      this.dragStart = { x: e.clientX, y: e.clientY };
    });

    el.addEventListener('pointerup', (e) => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      const moved = this.dragStart
        ? Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y)
        : 0;
      this.dragStart = null;
      if (moved > 6) return;
      const id = this.pickAt(e);
      if (id) this.callbacks.onPick?.(id, e);
    });

    el.addEventListener('pointermove', (e) => {
      if (this.pointerDown) return;
      const id = this.pickAt(e);
      this.setHover(id);
      if (id) this.callbacks.onHover?.(id, e);
      else this.callbacks.onHover?.(null, e);
    });

    el.addEventListener('pointerleave', () => {
      this.pointerDown = false;
      this.setHover(null);
      this.callbacks.onHover?.(null);
    });

    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  focus(id) {
    const view = this.views.get(id);
    if (!view) return;
    const p = new THREE.Vector3();
    view.group.getWorldPosition(p);
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = Math.min(52, Math.max(30, offset.length()));
    offset.normalize().multiplyScalar(dist);
    const target = p.clone().add(new THREE.Vector3(0, 5, 0));
    this.tweenCamera(target.clone().add(offset), target);
  }

  resetView() {
    this.tweenCamera(new THREE.Vector3(35, 20, 39), new THREE.Vector3(16, 5.0, 0));
  }

  tweenCamera(position, target = this.controls.target.clone(), duration = 650) {
    const p0 = this.camera.position.clone();
    const t0 = this.controls.target.clone();
    const start = performance.now();
    const step = (now) => {
      const t = clamp01((now - start) / duration);
      const e = easeOutCubic(t);
      this.camera.position.lerpVectors(p0, position, e);
      this.controls.target.lerpVectors(t0, target, e);
      this.controls.update();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.composer) this.composer.setSize(w, h);
    if (this.ssaoPass) this.ssaoPass.setSize(w, h);
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    this.controls.update();

    if (this.dust) this.dust.rotation.y += 0.00012;
    if (this.craneLight) {
      this.craneLight.material.emissiveIntensity =
        1.4 + Math.sin(performance.now() * 0.0025) * 1.1;
    }

    if (this.selectionBox.visible && this.selected) {
      const view = this.views.get(this.selected);
      if (view && view.state !== 'removed') this.selectionBox.setFromObject(view.group);
    }

    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}















