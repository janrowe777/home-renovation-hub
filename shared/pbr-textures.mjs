/**
 * Procedural Canvas2D PBR texture generator (zero external network assets).
 * Generates seamless tileable THREE.CanvasTexture sets (color + bump/roughness)
 * with SRGBColorSpace, anisotropy, and safe fallback in Node/headless test runs.
 */
import * as THREE from 'three';

export const PBR_TEXTURE_KEYS = [
  'tileLight',
  'tileBath',
  'walnutPlank',
  'walnutFluted',
  'linenFabric',
  'gymRubber',
  'plasterWall',
];

function createSeededRandom(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(width, height) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return { canvas: c, ctx };
}

function wrapTexture(canvas, repeatX, repeatY, isColor, maxAnisotropy) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy || 4));
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1) 浅暖灰柔光大砖（公区大横厅 / 餐厅 / 玄关 / 阳台）
 */
function paintTileLight(size) {
  const pair = makeCanvas(size, size);
  const bumpPair = makeCanvas(size, size);
  if (!pair || !bumpPair) return null;
  const { canvas, ctx } = pair;
  const { canvas: bumpCanvas, ctx: bctx } = bumpPair;
  const rand = createSeededRandom(1021);

  ctx.fillStyle = '#F2EFE9';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#DCDCDC';
  bctx.fillRect(0, 0, size, size);

  // Subtle tile-to-tile tonal warmth variation (2x2 grid per tile sheet)
  const half = size / 2;
  const tileTones = ['#F4F1EC', '#F0EDE7', '#F2EFEA', '#F5F2ED'];
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      ctx.fillStyle = tileTones[ty * 2 + tx];
      ctx.fillRect(tx * half, ty * half, half, half);
    }
  }

  // Soft travertine / micro-stone mineral clouding
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 14 + rand() * 58;
    const ry = 4 + rand() * 18;
    const ang = (rand() - 0.5) * 0.4;
    const bright = rand() > 0.45;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = bright ? 'rgba(255,253,249,0.08)' : 'rgba(155,146,133,0.065)';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Delicate mineral veins
  ctx.lineWidth = 1;
  for (let v = 0; v < 26; v++) {
    let vx = rand() * size;
    let vy = rand() * size;
    ctx.strokeStyle = v % 3 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(148,139,126,0.10)';
    ctx.beginPath();
    ctx.moveTo(vx, vy);
    for (let s = 0; s < 6; s++) {
      vx += 18 + rand() * 34;
      vy += (rand() - 0.5) * 24;
      ctx.lineTo(vx, vy);
    }
    ctx.stroke();
  }

  // Crisp fine grout seams (1.2m large format feel — subtle airy tone)
  ctx.strokeStyle = 'rgba(156,149,139,0.26)';
  ctx.lineWidth = 1.6;
  bctx.strokeStyle = '#606060';
  bctx.lineWidth = 3;
  for (const pos of [0, half]) {
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(pos, 0);
    bctx.lineTo(pos, size);
    bctx.moveTo(0, pos);
    bctx.lineTo(size, pos);
    bctx.stroke();
  }

  return { map: canvas, bumpMap: bumpCanvas };
}

/**
 * 2) 细腻浅岩板 / 微纹大理石（厨房高低台面 / 餐岛台面 / 卫浴地墙砖与双台盆）
 */
function paintTileBath(size) {
  const pair = makeCanvas(size, size);
  const bumpPair = makeCanvas(size, size);
  if (!pair || !bumpPair) return null;
  const { canvas, ctx } = pair;
  const { canvas: bumpCanvas, ctx: bctx } = bumpPair;
  const rand = createSeededRandom(2039);

  ctx.fillStyle = '#F5F2EC';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#E0E0E0';
  bctx.fillRect(0, 0, size, size);

  // Soft cloudy marble base
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 54;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, rand() > 0.5 ? 'rgba(218,211,200,0.14)' : 'rgba(255,255,255,0.16)');
    grad.addColorStop(1, 'rgba(245,242,236,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Elegant diagonal marble veining
  for (let v = 0; v < 22; v++) {
    let x = rand() * size;
    let y = rand() * size;
    ctx.strokeStyle = v % 4 === 0 ? 'rgba(150,136,118,0.22)' : 'rgba(176,168,158,0.16)';
    ctx.lineWidth = v % 4 === 0 ? 1.6 : 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 9; s++) {
      x += 22 + rand() * 28;
      y += 10 + (rand() - 0.35) * 24;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Micro-bump noise
  for (let n = 0; n < 300; n++) {
    bctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(120,120,120,0.05)';
    bctx.fillRect(rand() * size, rand() * size, 6, 3);
  }

  return { map: canvas, bumpMap: bumpCanvas };
}

/**
 * 3) 温润中暖胡桃木直拼木地板（主卧、北次卧 B — 明亮舒展不发黑）
 */
function paintWalnutPlank(size) {
  const pair = makeCanvas(size, size);
  const bumpPair = makeCanvas(size, size);
  if (!pair || !bumpPair) return null;
  const { canvas, ctx } = pair;
  const { canvas: bumpCanvas, ctx: bctx } = bumpPair;
  const rand = createSeededRandom(3089);

  const plankCount = 8;
  const plankH = size / plankCount;
  const palette = [
    [198, 165, 132],
    [190, 156, 122],
    [206, 174, 140],
    [184, 150, 118],
    [202, 169, 136],
    [193, 160, 127],
  ];

  bctx.fillStyle = '#D4D4D4';
  bctx.fillRect(0, 0, size, size);

  for (let row = 0; row < plankCount; row++) {
    const y0 = row * plankH;
    const seamX = Math.floor(((row * 163 + 85) % size));
    const segments = [
      { x0: 0, x1: seamX, col: palette[(row * 2) % palette.length] },
      { x0: seamX, x1: size, col: palette[(row * 2 + 1) % palette.length] },
    ];

    for (const seg of segments) {
      const w = seg.x1 - seg.x0;
      if (w <= 0) continue;
      const [r, g, b] = seg.col;
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(seg.x0, y0, w, plankH);

      // Longitudinal wood grain streaks
      for (let gIdx = 0; gIdx < 34; gIdx++) {
        const gy = y0 + rand() * plankH;
        const dark = rand() > 0.35;
        ctx.strokeStyle = dark
          ? `rgba(${Math.max(0, r - 48)},${Math.max(0, g - 42)},${Math.max(0, b - 34)},${0.11 + rand() * 0.14})`
          : `rgba(${Math.min(255, r + 26)},${Math.min(255, g + 22)},${Math.min(255, b + 16)},${0.08 + rand() * 0.1})`;
        ctx.lineWidth = 0.8 + rand() * 1.6;
        ctx.beginPath();
        ctx.moveTo(seg.x0, gy);
        const cp1y = gy + (rand() - 0.5) * 7;
        const cp2y = gy + (rand() - 0.5) * 7;
        ctx.bezierCurveTo(seg.x0 + w * 0.33, cp1y, seg.x0 + w * 0.66, cp2y, seg.x1, gy + (rand() - 0.5) * 3);
        ctx.stroke();

        bctx.strokeStyle = dark ? 'rgba(90,90,90,0.16)' : 'rgba(240,240,240,0.12)';
        bctx.lineWidth = 1;
        bctx.beginPath();
        bctx.moveTo(seg.x0, gy);
        bctx.lineTo(seg.x1, gy);
        bctx.stroke();
      }

      // Subtle knot
      if (rand() > 0.62 && w > 80) {
        const kx = seg.x0 + 25 + rand() * (w - 50);
        const ky = y0 + plankH * (0.3 + rand() * 0.4);
        ctx.strokeStyle = `rgba(${Math.max(0, r - 64)},${Math.max(0, g - 56)},${Math.max(0, b - 44)},0.22)`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(kx, ky, 9 + rand() * 7, 3 + rand() * 2.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Staggered butt joint seam
    ctx.strokeStyle = 'rgba(72,49,33,0.48)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(seamX, y0);
    ctx.lineTo(seamX, y0 + plankH);
    ctx.stroke();

    bctx.strokeStyle = '#505050';
    bctx.lineWidth = 2;
    bctx.beginPath();
    bctx.moveTo(seamX, y0);
    bctx.lineTo(seamX, y0 + plankH);
    bctx.stroke();

    // Horizontal plank bevel seam
    ctx.strokeStyle = 'rgba(72,49,33,0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.lineTo(size, y0);
    ctx.stroke();

    bctx.strokeStyle = '#484848';
    bctx.lineWidth = 2.4;
    bctx.beginPath();
    bctx.moveTo(0, y0);
    bctx.lineTo(size, y0);
    bctx.stroke();
  }

  return { map: canvas, bumpMap: bumpCanvas };
}

/**
 * 4) 深胡桃木竖向格栅 / 护墙板（餐岛立面、电视墙、主卧床头西墙、水吧背板）
 */
function paintWalnutFluted(size) {
  const pair = makeCanvas(size, size);
  const bumpPair = makeCanvas(size, size);
  if (!pair || !bumpPair) return null;
  const { canvas, ctx } = pair;
  const { canvas: bumpCanvas, ctx: bctx } = bumpPair;
  const rand = createSeededRandom(4177);

  const slats = 12;
  const slatW = size / slats;

  for (let i = 0; i < slats; i++) {
    const x0 = i * slatW;
    const toneShift = (rand() - 0.5) * 14;
    const baseR = Math.round(112 + toneShift);
    const baseG = Math.round(80 + toneShift * 0.78);
    const baseB = Math.round(57 + toneShift * 0.58);

    // Warm satin walnut slat shading (natural wood variation, never harsh barcode stripes)
    const grad = ctx.createLinearGradient(x0, 0, x0 + slatW, 0);
    grad.addColorStop(0.0, '#3B281B');
    grad.addColorStop(0.11, `rgb(${baseR - 14},${baseG - 10},${baseB - 7})`);
    grad.addColorStop(0.42, `rgb(${baseR + 12},${baseG + 9},${baseB + 6})`);
    grad.addColorStop(0.84, `rgb(${baseR - 4},${baseG - 3},${baseB - 2})`);
    grad.addColorStop(0.93, '#473020');
    grad.addColorStop(1.0, '#362418');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, slatW, size);

    // Vertical wood grain inside each slat
    for (let g = 0; g < 8; g++) {
      const gx = x0 + slatW * (0.2 + rand() * 0.6);
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(42,26,16,0.22)' : 'rgba(176,138,104,0.12)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx + (rand() - 0.5) * 2.5, size);
      ctx.stroke();
    }

    // Matching high-contrast bump profile for realistic fluted light catching
    const bGrad = bctx.createLinearGradient(x0, 0, x0 + slatW, 0);
    bGrad.addColorStop(0.0, '#181818');
    bGrad.addColorStop(0.18, '#B8B8B8');
    bGrad.addColorStop(0.5, '#F2F2F2');
    bGrad.addColorStop(0.82, '#B8B8B8');
    bGrad.addColorStop(1.0, '#181818');
    bctx.fillStyle = bGrad;
    bctx.fillRect(x0, 0, slatW, size);
  }

  return { map: canvas, bumpMap: bumpCanvas };
}

/**
 * 5) 浅亚麻布艺编织纹理（沙发、折叠沙发床、床品、地毯）
 */
function paintLinenFabric(size) {
  const pair = makeCanvas(size, size);
  const bumpPair = makeCanvas(size, size);
  if (!pair || !bumpPair) return null;
  const { canvas, ctx } = pair;
  const { canvas: bumpCanvas, ctx: bctx } = bumpPair;
  const rand = createSeededRandom(5231);

  ctx.fillStyle = '#EFEBE4';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#C8C8C8';
  bctx.fillRect(0, 0, size, size);

  const step = 4;
  for (let y = 0; y < size; y += step) {
    const shade = Math.round((rand() - 0.5) * 10);
    ctx.fillStyle = `rgba(${210 + shade},${202 + shade},${192 + shade},0.34)`;
    ctx.fillRect(0, y, size, 1.5);
    bctx.fillStyle = y % (step * 2) === 0 ? 'rgba(245,245,245,0.28)' : 'rgba(130,130,130,0.22)';
    bctx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += step) {
    const shade = Math.round((rand() - 0.5) * 10);
    ctx.fillStyle = `rgba(${198 + shade},${190 + shade},${180 + shade},0.28)`;
    ctx.fillRect(x, 0, 1.5, size);
    bctx.fillStyle = x % (step * 2) === 0 ? 'rgba(235,235,235,0.24)' : 'rgba(120,120,120,0.22)';
    bctx.fillRect(x, 0, 1.5, size);
  }

  return { map: canvas, bumpMap: bumpCanvas };
}

/**
 * 6) 深灰高密橡胶健身地垫颗粒纹理（卧室 A）
 */
function paintGymRubber(size) {
  const pair = makeCanvas(size, size);
  const bumpPair = makeCanvas(size, size);
  if (!pair || !bumpPair) return null;
  const { canvas, ctx } = pair;
  const { canvas: bumpCanvas, ctx: bctx } = bumpPair;
  const rand = createSeededRandom(6317);

  ctx.fillStyle = '#3B3A38';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 2.2;
    const p = rand();
    if (p > 0.90) {
      ctx.fillStyle = 'rgba(218,212,202,0.52)'; // subtle warm ivory EPDM fleck
      bctx.fillStyle = '#C8C8C8';
    } else if (p > 0.75) {
      ctx.fillStyle = 'rgba(130,126,120,0.45)';
      bctx.fillStyle = '#A0A0A0';
    } else {
      ctx.fillStyle = 'rgba(32,31,30,0.48)';
      bctx.fillStyle = '#606060';
    }
    ctx.fillRect(x, y, s, s);
    bctx.fillRect(x, y, s, s);
  }

  // Interlocking mat tile border seam (2x2 tiles)
  const half = size / 2;
  ctx.strokeStyle = 'rgba(20,19,18,0.55)';
  ctx.lineWidth = 2;
  bctx.strokeStyle = '#303030';
  bctx.lineWidth = 3;
  for (const pos of [0, half]) {
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(pos, 0);
    bctx.lineTo(pos, size);
    bctx.moveTo(0, pos);
    bctx.lineTo(size, pos);
    bctx.stroke();
  }

  return { map: canvas, bumpMap: bumpCanvas };
}

/**
 * 7) 细腻滚涂暖白艺术漆微肌理（墙面与吊顶，无粗噪点）
 */
function paintPlasterWall(size) {
  const pair = makeCanvas(size, size);
  const bumpPair = makeCanvas(size, size);
  if (!pair || !bumpPair) return null;
  const { canvas, ctx } = pair;
  const { canvas: bumpCanvas, ctx: bctx } = bumpPair;
  const rand = createSeededRandom(7411);

  ctx.fillStyle = '#FAF8F4';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#C8C8C8';
  bctx.fillRect(0, 0, size, size);

  // Subtle broad plaster clouding (imperceptible up close, prevents flat CG look)
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 68;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, rand() > 0.5 ? 'rgba(255,254,251,0.06)' : 'rgba(214,207,196,0.035)');
    grad.addColorStop(1, 'rgba(250,248,244,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ultra-fine eggshell roller micro-bump (1px subtle grain only)
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(195,188,178,0.025)';
    ctx.fillRect(x, y, 1.2, 1.2);
    bctx.fillStyle = rand() > 0.5 ? 'rgba(218,218,218,0.14)' : 'rgba(182,182,182,0.14)';
    bctx.fillRect(x, y, 1.5, 1.5);
  }

  return { map: canvas, bumpMap: bumpCanvas };
}

/**
 * Create the complete PBR texture library.
 * In Node/headless environments without Canvas2D, safely returns null entries + dispose().
 */
export function createPbrTextureLibrary(opts = {}) {
  const maxAnisotropy = opts.maxAnisotropy || 4;
  const size = opts.size || 512;
  const created = [];

  function buildPair(painter, rx, ry) {
    const res = painter(size);
    if (!res) return { map: null, bumpMap: null };
    const map = wrapTexture(res.map, rx, ry, true, maxAnisotropy);
    const bumpMap = wrapTexture(res.bumpMap, rx, ry, false, maxAnisotropy);
    created.push(map, bumpMap);
    return { map, bumpMap };
  }

  const textures = {
    tileLight: buildPair(paintTileLight, 4, 4),
    tileBath: buildPair(paintTileBath, 2, 2),
    walnutPlank: buildPair(paintWalnutPlank, 2.5, 2.5),
    walnutFluted: buildPair(paintWalnutFluted, 2, 1),
    linenFabric: buildPair(paintLinenFabric, 3, 3),
    gymRubber: buildPair(paintGymRubber, 2.5, 2.5),
    plasterWall: buildPair(paintPlasterWall, 2, 2),
  };

  function cloneRepeat(pair, rx, ry) {
    if (!pair || !pair.map) return { map: null, bumpMap: null };
    const m = pair.map.clone();
    m.repeat.set(rx, ry);
    m.colorSpace = THREE.SRGBColorSpace;
    m.needsUpdate = true;
    let b = null;
    if (pair.bumpMap) {
      b = pair.bumpMap.clone();
      b.repeat.set(rx, ry);
      b.needsUpdate = true;
      created.push(b);
    }
    created.push(m);
    return { map: m, bumpMap: b };
  }

  function dispose() {
    for (let i = 0; i < created.length; i++) {
      try {
        created[i].dispose();
      } catch {
        // ignore dispose errors in stubbed contexts
      }
    }
    created.length = 0;
  }

  return {
    textures,
    cloneRepeat,
    dispose,
    hasCanvasTextures: created.length > 0,
  };
}
