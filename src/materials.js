import * as THREE from 'three';

/**
 * 程序化“工地材料”贴图与 PBR 材质。
 *
 * 不依赖外部图片：混凝土、镀锌钢、涂装钢、耐候钢、压型钢板都在
 * Canvas 上生成，离线也能跑。
 */

function makeTexture(w, h, draw, { srgb = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

function addNoise(ctx, w, h, amount = 16) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

/** 涂装钢：浅灰底 + 刷痕 + 掉漆 + 锈迹，靠 material.color 上色 */
function makePaintWearTexture() {
  return makeTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#d6d6d6';
    ctx.fillRect(0, 0, w, h);

    // 拉丝 / 刷痕
    for (let y = 0; y < h; y += 2) {
      ctx.strokeStyle = `rgba(90,90,90,${0.02 + Math.random() * 0.05})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    addNoise(ctx, w, h, 12);

    // 掉漆
    for (let i = 0; i < 160; i += 1) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 1.2 + Math.random() * 7;
      ctx.fillStyle = Math.random() < 0.5 ? '#6b4a36' : '#8a5a3a';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.6, Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // 锈水痕
    for (let i = 0; i < 28; i += 1) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const len = 16 + Math.random() * 44;
      const g = ctx.createLinearGradient(x, y, x, y + len);
      g.addColorStop(0, 'rgba(110,55,28,.22)');
      g.addColorStop(1, 'rgba(110,55,28,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 1, y, 2 + Math.random() * 2, len);
    }
  });
}

/** 热镀锌：锌花 + 细划痕 */
function makeGalvanizedTexture() {
  return makeTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#cfd4d6';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 260; i += 1) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 5 + Math.random() * 20;
      const n = 3 + Math.floor(Math.random() * 3);
      ctx.beginPath();
      for (let k = 0; k < n; k += 1) {
        const a = (k / n) * Math.PI * 2;
        const rr = r * (0.6 + Math.random() * 0.6);
        const px = x + Math.cos(a) * rr;
        const py = y + Math.sin(a) * rr;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle =
        Math.random() < 0.5
          ? 'rgba(185,195,200,.22)'
          : 'rgba(235,240,243,.20)';
      ctx.fill();
    }

    addNoise(ctx, w, h, 8);

    for (let i = 0; i < 30; i += 1) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.strokeStyle = 'rgba(90,100,105,.18)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 8 + Math.random() * 26, y + (Math.random() - 0.5) * 2);
      ctx.stroke();
    }
  });
}

/** 耐候钢 / 锈蚀钢：灰底 + 锈斑 + 深色点蚀 */
function makeRustTexture() {
  return makeTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#b2a598';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 160; i += 1) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 10 + Math.random() * 46;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${100 + Math.random() * 40},${45 + Math.random() * 30},20,.22)`);
      g.addColorStop(1, 'rgba(100,45,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 150; i += 1) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.fillStyle = 'rgba(45,30,22,.28)';
      ctx.beginPath();
      ctx.arc(x, y, 0.8 + Math.random() * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    addNoise(ctx, w, h, 14);
  });
}

/** 压型钢板：竖向肋 + 镀锌底 */
function makeDeckTexture() {
  return makeTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#b9c1c6';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      const g = ctx.createLinearGradient(x, 0, x + 32, 0);
      g.addColorStop(0, 'rgba(70,80,86,.26)');
      g.addColorStop(0.18, 'rgba(235,240,242,.30)');
      g.addColorStop(0.5, 'rgba(190,200,205,.10)');
      g.addColorStop(0.82, 'rgba(70,80,86,.26)');
      g.addColorStop(1, 'rgba(70,80,86,.26)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 32, h);
    }
    addNoise(ctx, w, h, 7);
  });
}

/** 混凝土：浅灰 + 气孔 + 水渍 */
function makeConcreteTexture() {
  return makeTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c8c5be';
    ctx.fillRect(0, 0, w, h);
    addNoise(ctx, w, h, 18);

    for (let i = 0; i < 70; i += 1) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 14 + Math.random() * 50;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(70,70,68,.08)');
      g.addColorStop(1, 'rgba(70,70,68,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 240; i += 1) {
      ctx.fillStyle = 'rgba(70,70,66,.20)';
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 0.5 + Math.random() * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** 灰度凹凸：金属/混凝土表面微起伏 */
function makeBumpTexture() {
  return makeTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      addNoise(ctx, w, h, 80);
    },
    { srgb: false },
  );
}

/** 背景：深色黄昏天空 + 左侧暖光，避免 HDRI 自带的城市/水面抢戏 */
function makeBackdropTexture() {
  return makeTexture(1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0a121a');
    g.addColorStop(0.4, '#182229');
    g.addColorStop(0.5, '#2e2c25');
    g.addColorStop(0.56, '#1a1a17');
    g.addColorStop(1, '#0d0f11');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(190, 250, 0, 190, 250, 180);
    glow.addColorStop(0, 'rgba(255,170,80,.2)');
    glow.addColorStop(0.45, 'rgba(200,120,50,.07)');
    glow.addColorStop(1, 'rgba(200,120,50,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  });
}

/** 环境贴图：天空—地平线—地面，给金属提供反射 */
function makeEnvironmentTexture() {
  return makeTexture(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#6f8699');
    g.addColorStop(0.42, '#b7b7ae');
    g.addColorStop(0.54, '#4b4a45');
    g.addColorStop(1, '#242423');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const sun = ctx.createRadialGradient(110, 70, 0, 110, 70, 46);
    sun.addColorStop(0, 'rgba(255,244,220,.95)');
    sun.addColorStop(1, 'rgba(255,244,220,0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(110, 70, 46, 0, Math.PI * 2);
    ctx.fill();
  });
}

const cache = new Map();

function keyed(kind, color) {
  return `${kind}:${color}`;
}

export function createMaterialLibrary() {
  const paint = makePaintWearTexture();
  const galv = makeGalvanizedTexture();
  const rust = makeRustTexture();
  const deck = makeDeckTexture();
  const concrete = makeConcreteTexture();
  const bump = makeBumpTexture();
  const env = makeEnvironmentTexture();
  const backdrop = makeBackdropTexture();

  paint.repeat.set(2, 1);
  galv.repeat.set(2, 1);
  rust.repeat.set(1, 1);
  deck.repeat.set(1, 1);
  concrete.repeat.set(2, 2);
  bump.repeat.set(4, 4);

  const base = (opts) =>
    new THREE.MeshStandardMaterial({
      envMapIntensity: 0.55,
      ...opts,
    });

  return {
    env,
    backdrop,

    /** 涂装钢：蓝/橙/青，带掉漆和锈迹 */
    painted(color) {
      const k = keyed('painted', color);
      if (cache.has(k)) return cache.get(k).clone();
      const m = new THREE.MeshPhysicalMaterial({
        color,
        map: paint,
        bumpMap: bump,
        bumpScale: 0.012,
        metalness: 0.45,
        roughness: 0.46,
        clearcoat: 0.22,
        clearcoatRoughness: 0.38,
        envMapIntensity: 0.45,
      });
      cache.set(k, m);
      return m.clone();
    },

    /** 镀锌钢：腹杆、横梁 */
    galvanized(color = 0xb9c2c9) {
      const k = keyed('galv', color);
      if (cache.has(k)) return cache.get(k).clone();
      const m = base({
        color,
        map: galv,
        bumpMap: bump,
        bumpScale: 0.01,
        metalness: 0.88,
        roughness: 0.34,
        envMapIntensity: 0.7,
      });
      cache.set(k, m);
      return m.clone();
    },

    /** 耐候钢 / 锈蚀钢：节点板 */
    weathered(color = 0xc06a2a) {
      const k = keyed('rust', color);
      if (cache.has(k)) return cache.get(k).clone();
      const m = base({
        color,
        map: rust,
        bumpMap: bump,
        bumpScale: 0.02,
        metalness: 0.55,
        roughness: 0.66,
        envMapIntensity: 0.42,
      });
      cache.set(k, m);
      return m.clone();
    },

    /** 压型钢板：屋面板 */
    deck(color = 0xb9c1c6) {
      const k = keyed('deck', color);
      if (cache.has(k)) return cache.get(k).clone();
      const m = base({
        color,
        map: deck,
        bumpMap: bump,
        bumpScale: 0.018,
        metalness: 0.78,
        roughness: 0.4,
        envMapIntensity: 0.65,
      });
      cache.set(k, m);
      return m.clone();
    },

    /** 混凝土：支座垫块 / 地坪 */
    concrete(color = 0xc8c5be) {
      const k = keyed('concrete', color);
      if (cache.has(k)) return cache.get(k).clone();
      const m = base({
        color,
        map: concrete,
        bumpMap: bump,
        bumpScale: 0.03,
        metalness: 0.02,
        roughness: 0.96,
        envMapIntensity: 0.18,
      });
      cache.set(k, m);
      return m.clone();
    },

    /** 铸钢 / 铸铁：支座 */
    castIron(color = 0x5e6b75) {
      const k = keyed('iron', color);
      if (cache.has(k)) return cache.get(k).clone();
      const m = base({
        color,
        map: galv,
        bumpMap: bump,
        bumpScale: 0.02,
        metalness: 0.62,
        roughness: 0.56,
        envMapIntensity: 0.4,
      });
      cache.set(k, m);
      return m.clone();
    },

    /** 镀锌螺栓 / 销：银白色，高金属度 */
    zinc() {
      return base({
        color: 0xd3d9dd,
        metalness: 0.96,
        roughness: 0.24,
        envMapIntensity: 0.8,
      });
    },

    /** 深色孔 / 阴影件 */
    dark() {
      return base({
        color: 0x12181c,
        metalness: 0.5,
        roughness: 0.7,
        envMapIntensity: 0.2,
      });
    },
  };
}



