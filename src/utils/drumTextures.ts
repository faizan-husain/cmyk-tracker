import * as THREE from 'three';

let cachedGlassCanvas: HTMLCanvasElement | null = null;
let cachedMetalCanvas: HTMLCanvasElement | null = null;
let cachedStudioCanvas: HTMLCanvasElement | null = null;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates a fresh per-renderer roughness/imperfection map for the outer acrylic/glass shell
 * (subtle hairline micro-scratches and faint handling imperfections).
 */
export function createGlassImperfectionTexture(): THREE.CanvasTexture {
  if (!cachedGlassCanvas) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rng = mulberry32(90421);

    ctx.fillStyle = 'rgb(18, 18, 18)';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 16; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 18 + rng() * 34;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(0, 'rgba(68, 68, 68, 0.24)');
      grad.addColorStop(1, 'rgba(18, 18, 18, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 10 + rng() * 40;
      const angle = (rng() - 0.5) * 0.65;
      const shade = Math.round(58 + rng() * 68);
      ctx.strokeStyle = `rgba(${shade}, ${shade}, ${shade}, ${(0.14 + rng() * 0.22).toFixed(2)})`;
      ctx.lineWidth = 0.6 + rng() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      ctx.stroke();
    }

    cachedGlassCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(cachedGlassCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a fresh per-renderer brushed aluminum roughness/bump map for end caps.
 */
export function createBrushedMetalTexture(): THREE.CanvasTexture {
  if (!cachedMetalCanvas) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rng = mulberry32(31415);

    ctx.fillStyle = 'rgb(88, 88, 88)';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y++) {
      const v = Math.round(64 + rng() * 48);
      ctx.fillStyle = `rgb(${v}, ${v}, ${v})`;
      ctx.fillRect(0, y, size, 1);
    }
    cachedMetalCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(cachedMetalCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds an isolated per-renderer studio PMREM reflection environment from a cached canvas.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  if (!cachedStudioCanvas) {
    const width = 256;
    const height = 128;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, '#ffffff');
    skyGrad.addColorStop(0.42, '#e2e8f0');
    skyGrad.addColorStop(0.55, '#cbd5e1');
    skyGrad.addColorStop(1, '#475569');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    const panels = [
      { x: 38, y: 20, w: 38, h: 74, alpha: 0.96 },
      { x: 164, y: 18, w: 28, h: 78, alpha: 0.88 },
      { x: 106, y: 10, w: 48, h: 24, alpha: 0.92 },
      { x: 220, y: 30, w: 20, h: 62, alpha: 0.7 },
    ];
    for (const p of panels) {
      const grad = ctx.createLinearGradient(p.x, p.y, p.x + p.w, p.y);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(0.25, `rgba(255, 255, 255, ${p.alpha})`);
      grad.addColorStop(0.75, `rgba(255, 255, 255, ${p.alpha})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }

    cachedStudioCanvas = canvas;
  }

  const equirect = new THREE.CanvasTexture(cachedStudioCanvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT;
}
