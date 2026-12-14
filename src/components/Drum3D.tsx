import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';
import type { DrumId } from '../types/tracker.ts';
import {
  createBrushedMetalTexture,
  createGlassImperfectionTexture,
  createStudioEnvironment,
} from '../utils/drumTextures.ts';

interface Drum3DProps {
  drumId: DrumId;
  name: string;
  color: string;
  fillPercentage: number; // 0 to 100
  cycleNumber?: number;
  size?: 'card' | 'large';
  ariaLabel?: string;
}

const CHAMBER_HEIGHT = 2.1;
const CHAMBER_BOTTOM = -1.05;
const CHAMBER_TOP = CHAMBER_BOTTOM + CHAMBER_HEIGHT;
const POWDER_RADIUS = 0.765;
const OUTER_RADIUS = 0.86;
const OUTER_HEIGHT = 2.48;
const DEFAULT_ROT_X = 0.22;
const DEFAULT_ROT_Y = -0.35;

const DRUM_PHASE: Record<DrumId, number> = {
  C: 0.0,
  M: 1.57,
  Y: 3.14,
  K: 4.71,
};

// Custom GLSL Viscous Toner Fluid/Powder Shader
const TONER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uFillHeight;
  uniform vec2 uSlosh;
  uniform float uEnergy;
  uniform float uIsTop;
  uniform float uSwirl;
  uniform float uRadius;
  uniform float uChamberBottom;
  uniform float uChamberTop;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;
  varying float vHeightRatio;
  varying float vIsTop;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float calcWaveOffset(vec2 xz) {
    float r = length(xz);
    float rNorm = clamp(r / uRadius, 0.0, 1.0);
    float ampScale = clamp(uFillHeight / 0.28, 0.0, 1.0);

    // Physical gravity/inertia tilt plane
    float tilt = (xz.x * uSlosh.x + xz.y * uSlosh.y);

    // Thick viscous multi-frequency fluid waves
    float w1 = sin(xz.x * 3.8 + uTime * 2.1 + uPhase) * cos(xz.y * 3.4 - uTime * 1.7 + uPhase);
    float w2 = sin(r * 6.5 - uTime * 2.8 + uPhase * 1.3) * (1.0 - rNorm * 0.45);
    float n = (vnoise(xz * 2.8 + vec2(uTime * 0.55 + uSwirl * 0.35, -uTime * 0.42)) - 0.5) * 2.0;

    // Gentle dome + meniscus lip near the glass wall
    float viscousDome = (1.0 - rNorm * rNorm) * 0.032 + smoothstep(0.75, 1.0, rNorm) * 0.012;

    float wave = (tilt + (w1 * 0.028 + w2 * 0.016 + n * 0.022) * (0.45 + uEnergy * 0.95) + viscousDome) * ampScale;
    return wave;
  }

  void main() {
    vec3 pos = position;
    vec3 localNorm = normal;
    float hFactor = 1.0;

    if (uIsTop > 0.5) {
      // Top surface disk lies in XZ plane; deform Y dynamically
      float baseSurfaceY = uChamberBottom + uFillHeight;
      float wave = calcWaveOffset(pos.xz);
      float finalY = clamp(baseSurfaceY + wave, uChamberBottom + 0.012, uChamberTop - 0.02);
      pos.y = finalY;

      // Finite-difference normal for realistic fluid highlights
      float eps = 0.035;
      float hL = calcWaveOffset(pos.xz - vec2(eps, 0.0));
      float hR = calcWaveOffset(pos.xz + vec2(eps, 0.0));
      float hD = calcWaveOffset(pos.xz - vec2(0.0, eps));
      float hU = calcWaveOffset(pos.xz + vec2(0.0, eps));
      localNorm = normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
      hFactor = 1.0;
    } else {
      // Cylinder side wall: position.y spans [-0.5, +0.5]
      hFactor = clamp(pos.y + 0.5, 0.0, 1.0);
      float wave = calcWaveOffset(pos.xz);
      float topY = clamp(uChamberBottom + uFillHeight + wave, uChamberBottom + 0.012, uChamberTop - 0.02);
      pos.y = mix(uChamberBottom, topY, hFactor);
      localNorm = normalize(vec3(pos.x, 0.0, pos.z));
    }

    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * localNorm);
    vLocalPos = pos;
    vHeightRatio = hFactor;
    vIsTop = uIsTop;

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const TONER_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uColor;
  uniform float uTime;
  uniform float uPhase;
  uniform float uSwirl;
  uniform float uEnergy;
  uniform float uIsDark;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;
  varying float vHeightRatio;
  varying float vIsTop;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      v += a * noise3(p);
      p = p * 2.05 + vec3(1.7, 9.2, 4.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);

    // Swirling internal viscous toner eddies + micro-granules
    float swirlAngle = uSwirl * 0.45 + vLocalPos.y * 1.4;
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);
    vec3 swirledPos = vec3(
      vLocalPos.x * cs - vLocalPos.z * sn,
      vLocalPos.y - uTime * 0.14,
      vLocalPos.x * sn + vLocalPos.z * cs
    );
    float eddy = fbm3(swirledPos * 3.4 + vec3(uPhase));
    float granules = noise3(swirledPos * 22.0 + vec3(uTime * 0.25));

    // Depth & subsurface color gradient (richer near meniscus/top, deeper below)
    vec3 deepTone = uColor * (uIsDark > 0.5 ? 0.62 : 0.68);
    vec3 midTone = uColor;
    vec3 brightTone = mix(uColor, vec3(1.0), uIsDark > 0.5 ? 0.18 : 0.24);

    vec3 baseCol = mix(deepTone, midTone, smoothstep(0.0, 0.85, vHeightRatio));
    baseCol = mix(baseCol, brightTone, smoothstep(0.45, 0.85, eddy) * 0.42);
    baseCol += (granules - 0.5) * (uIsDark > 0.5 ? 0.07 : 0.09);

    // Studio 3-point lighting for thick viscous finish
    vec3 L1 = normalize(vec3(3.2, 4.8, 4.2));
    vec3 L2 = normalize(vec3(-3.6, 2.0, 2.5));
    vec3 Lrim = normalize(vec3(-1.5, 3.0, -4.2));

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);

    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    float specPow = vIsTop > 0.5 ? 42.0 : 28.0;
    float spec1 = pow(max(dot(N, H1), 0.0), specPow) * (vIsTop > 0.5 ? 0.48 : 0.22);
    float spec2 = pow(max(dot(N, H2), 0.0), 18.0) * 0.12;

    // Fresnel viscous sheen & rim glow
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
    float rimLight = max(dot(N, Lrim), 0.0) * fresnel * 0.35;

    // Subtle ambient occlusion at bottom floor & outer wall contact
    float floorAO = mix(0.76, 1.0, smoothstep(0.0, 0.22, vHeightRatio));
    float lighting = (0.48 + diff1 * 0.56 + diff2 * 0.22) * floorAO;

    vec3 finalCol = baseCol * lighting;
    vec3 specTint = mix(vec3(1.0), brightTone, 0.25);
    finalCol += specTint * (spec1 + spec2 + rimLight);
    finalCol += brightTone * fresnel * (0.16 + uEnergy * 0.08);

    // Slight top-edge meniscus highlight
    if (vIsTop > 0.5) {
      float radial = clamp(length(vLocalPos.xz) / 0.765, 0.0, 1.0);
      finalCol += brightTone * smoothstep(0.82, 1.0, radial) * 0.14;
    }

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

// Custom GLSL Fresnel Glass Rim & Studio Softbox Highlight Shader
const GLASS_FRESNEL_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GLASS_FRESNEL_FRAGMENT = /* glsl */ `
  precision highp float;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = abs(dot(N, V));

    // Optical glass Fresnel rim
    float fresnel = pow(1.0 - ndotv, 3.2);

    // Dual studio softbox vertical reflections (guard zero-length xz)
    vec3 R = reflect(-V, N);
    vec2 rxz = length(R.xz) > 0.0001 ? normalize(R.xz) : vec2(0.0, 1.0);
    float softbox1 = smoothstep(0.82, 0.96, dot(rxz, normalize(vec2(0.55, 0.83))));
    float softbox2 = smoothstep(0.88, 0.98, dot(rxz, normalize(vec2(-0.72, 0.69))));

    // Subtle edge thickness band near top/bottom caps
    float edgeBand = smoothstep(0.08, 0.0, vUv.y) + smoothstep(0.92, 1.0, vUv.y);

    float alpha = clamp(fresnel * 0.44 + softbox1 * 0.22 + softbox2 * 0.12 + edgeBand * 0.08, 0.0, 0.62);
    vec3 glassCol = mix(vec3(0.92, 0.96, 1.0), vec3(1.0), softbox1 + fresnel);

    gl_FragColor = vec4(glassCol, alpha);
  }
`;

export function Drum3D({
  drumId,
  name,
  color,
  fillPercentage,
  cycleNumber = 1,
  size = 'card',
  ariaLabel,
}: Drum3DProps) {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const targetFillRef = useRef(Math.max(0, Math.min(100, fillPercentage)));
  const prevCycleRef = useRef(cycleNumber);

  const animRef = useRef<{
    startFill: number;
    currentFill: number;
    targetFill: number;
    queuedResetFill: number | null;
    startTime: number;
    duration: number;
    isFilling: boolean;
    burstActive: boolean;
    burstStart: number;
    energyBoost: number;
  }>({
    startFill: Math.max(0, Math.min(100, fillPercentage)),
    currentFill: Math.max(0, Math.min(100, fillPercentage)),
    targetFill: Math.max(0, Math.min(100, fillPercentage)),
    queuedResetFill: null,
    startTime: 0,
    duration: 850,
    isFilling: false,
    burstActive: false,
    burstStart: 0,
    energyBoost: 0,
  });

  const rotationRef = useRef({
    currentX: DEFAULT_ROT_X,
    currentY: DEFAULT_ROT_Y,
    targetX: DEFAULT_ROT_X,
    targetY: DEFAULT_ROT_Y,
    prevFrameX: DEFAULT_ROT_X,
    prevFrameY: DEFAULT_ROT_Y,
    velX: 0,
    velY: 0,
    isDragging: false,
    lastPointerX: 0,
    lastPointerY: 0,
  });

  const scheduleRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const clamped = Math.max(0, Math.min(100, fillPercentage));
    const prevTarget = targetFillRef.current;
    const cycleAdvanced = cycleNumber > prevCycleRef.current;
    prevCycleRef.current = cycleNumber;
    targetFillRef.current = clamped;

    const anim = animRef.current;
    if (
      !cycleAdvanced &&
      Math.abs(clamped - anim.currentFill) < 0.01 &&
      Math.abs(clamped - prevTarget) < 0.01
    ) {
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (cycleAdvanced && !reducedMotion) {
      anim.startFill = anim.currentFill;
      anim.targetFill = 100;
      anim.queuedResetFill = clamped;
      anim.startTime = performance.now();
      anim.duration = 480;
      anim.isFilling = true;
      anim.burstActive = true;
      anim.burstStart = performance.now();
      anim.energyBoost = 1.0;
      scheduleRenderRef.current?.();
      return;
    }

    anim.queuedResetFill = null;
    anim.startFill = anim.currentFill;
    anim.targetFill = clamped;
    anim.startTime = performance.now();
    anim.duration = reducedMotion ? 0 : 880;
    anim.isFilling = true;
    anim.energyBoost = Math.max(anim.energyBoost, 0.75);

    if (!reducedMotion && clamped > anim.startFill + 0.5) {
      anim.burstActive = true;
      anim.burstStart = performance.now();
    }

    scheduleRenderRef.current?.();
  }, [fillPercentage, cycleNumber]);

  useEffect(() => {
    const container = canvasHostRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'drum-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envRT = createStudioEnvironment(renderer);
    scene.environment = envRT.texture;

    const camera = new THREE.PerspectiveCamera(
      34,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      50
    );
    camera.position.set(0, 0.3, size === 'large' ? 5.65 : 5.85);
    camera.lookAt(0, 0, 0);

    // Studio three-point lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.65);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(3.4, 4.8, 4.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.6);
    fillLight.position.set(-4.0, 1.5, 2.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 1.15);
    rimLight.position.set(-1.5, 3.2, -4.5);
    scene.add(rimLight);

    const drumRoot = new THREE.Group();
    drumRoot.rotation.x = rotationRef.current.currentX;
    drumRoot.rotation.y = rotationRef.current.currentY;
    scene.add(drumRoot);

    const disposables: Array<{ dispose: () => void }> = [envRT];
    const radialSegs = size === 'large' ? 44 : 34;

    // 1. Soft studio contact shadow + ambient occlusion base disc
    const shadowGeo = new THREE.CircleGeometry(1.18, 40);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = -1.43;
    drumRoot.add(shadowMesh);
    disposables.push(shadowGeo, shadowMat);

    // 2. Internal Viscous Toner Volume (Custom GLSL ShaderMaterial)
    const cmykColor = new THREE.Color(color);
    const isDark = cmykColor.r + cmykColor.g + cmykColor.b < 0.75 ? 1.0 : 0.0;

    const createTonerShaderMat = (isTop: number) =>
      new THREE.ShaderMaterial({
        vertexShader: TONER_VERTEX_SHADER,
        fragmentShader: TONER_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: cmykColor },
          uTime: { value: 0 },
          uPhase: { value: DRUM_PHASE[drumId] },
          uFillHeight: { value: 0.5 },
          uSlosh: { value: new THREE.Vector2(0, 0) },
          uEnergy: { value: 0.25 },
          uIsTop: { value: isTop },
          uSwirl: { value: 0 },
          uRadius: { value: POWDER_RADIUS },
          uChamberBottom: { value: CHAMBER_BOTTOM },
          uChamberTop: { value: CHAMBER_TOP },
          uIsDark: { value: isDark },
        },
        side: isTop > 0.5 ? THREE.DoubleSide : THREE.FrontSide,
      });

    const sideTonerMat = createTonerShaderMat(0.0);
    const topTonerMat = createTonerShaderMat(1.0);
    disposables.push(sideTonerMat, topTonerMat);

    const powderSideGeo = new THREE.CylinderGeometry(
      POWDER_RADIUS,
      POWDER_RADIUS,
      1,
      radialSegs,
      14,
      true
    );
    const powderSideMesh = new THREE.Mesh(powderSideGeo, sideTonerMat);
    disposables.push(powderSideGeo);

    // Multi-ring polar disk in XZ plane for smooth fluid top surface deformation
    const topPoints: THREE.Vector2[] = [];
    const topRings = 12;
    for (let i = 0; i <= topRings; i++) {
      topPoints.push(new THREE.Vector2((i / topRings) * POWDER_RADIUS, 0));
    }
    const powderTopGeo = new THREE.LatheGeometry(topPoints, radialSegs);
    const powderTopMesh = new THREE.Mesh(powderTopGeo, topTonerMat);
    disposables.push(powderTopGeo);

    const powderBottomGeo = new THREE.CircleGeometry(POWDER_RADIUS, radialSegs);
    const powderBottomMat = new THREE.MeshStandardMaterial({
      color: cmykColor.clone().multiplyScalar(0.62),
      roughness: 0.85,
      metalness: 0.02,
    });
    const powderBottomMesh = new THREE.Mesh(powderBottomGeo, powderBottomMat);
    powderBottomMesh.rotation.x = Math.PI / 2;
    powderBottomMesh.position.y = CHAMBER_BOTTOM + 0.005;
    disposables.push(powderBottomGeo, powderBottomMat);

    const powderGroup = new THREE.Group();
    powderGroup.add(powderSideMesh, powderTopMesh, powderBottomMesh);
    drumRoot.add(powderGroup);

    // 3. Subtle suspended internal toner granules (independent delayed swirl)
    const suspendedCount = 36;
    const suspendedPos = new Float32Array(suspendedCount * 3);
    const suspendedSeeds = new Float32Array(suspendedCount * 3);
    for (let i = 0; i < suspendedCount; i++) {
      suspendedSeeds[i * 3] = Math.random() * Math.PI * 2;
      suspendedSeeds[i * 3 + 1] = 0.28 + Math.random() * 0.65;
      suspendedSeeds[i * 3 + 2] = Math.random();
    }
    const suspendedGeo = new THREE.BufferGeometry();
    suspendedGeo.setAttribute('position', new THREE.BufferAttribute(suspendedPos, 3));
    const particleTint = cmykColor.clone().lerp(new THREE.Color(0xffffff), isDark > 0.5 ? 0.34 : 0.28);
    const suspendedMat = new THREE.PointsMaterial({
      color: particleTint,
      size: size === 'large' ? 0.048 : 0.06,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const suspendedParticles = new THREE.Points(suspendedGeo, suspendedMat);
    drumRoot.add(suspendedParticles);
    disposables.push(suspendedGeo, suspendedMat);

    // 4. Refill falling powder burst
    const burstCount = 44;
    const burstPos = new Float32Array(burstCount * 3);
    const burstSeeds = new Float32Array(burstCount * 3);
    for (let i = 0; i < burstCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * (POWDER_RADIUS * 0.72);
      burstSeeds[i * 3] = Math.cos(ang) * rad;
      burstSeeds[i * 3 + 1] = Math.random();
      burstSeeds[i * 3 + 2] = Math.sin(ang) * rad;
    }
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
    const burstMat = new THREE.PointsMaterial({
      color: cmykColor,
      size: size === 'large' ? 0.055 : 0.068,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const burstParticles = new THREE.Points(burstGeo, burstMat);
    burstParticles.visible = false;
    drumRoot.add(burstParticles);
    disposables.push(burstGeo, burstMat);

    // 5. Inner cylindrical acrylic wall + thickness lip rings
    const innerGlassGeo = new THREE.CylinderGeometry(
      OUTER_RADIUS - 0.032,
      OUTER_RADIUS - 0.032,
      OUTER_HEIGHT - 0.1,
      radialSegs,
      1,
      true
    );
    const innerGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.12,
      roughness: 0.14,
      metalness: 0.04,
      envMapIntensity: 0.9,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const innerGlassMesh = new THREE.Mesh(innerGlassGeo, innerGlassMat);
    drumRoot.add(innerGlassMesh);
    disposables.push(innerGlassGeo, innerGlassMat);

    // 6. Outer Realistic Transparent Glass/Acrylic Shell with micro-scratches
    const glassScratchTex = createGlassImperfectionTexture();
    disposables.push(glassScratchTex);

    const outerGlassGeo = new THREE.CylinderGeometry(
      OUTER_RADIUS,
      OUTER_RADIUS,
      OUTER_HEIGHT,
      radialSegs,
      1,
      true
    );
    const outerGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.21,
      roughness: 0.18,
      roughnessMap: glassScratchTex,
      bumpMap: glassScratchTex,
      bumpScale: 0.004,
      metalness: 0.02,
      ior: 1.49,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const outerGlassMesh = new THREE.Mesh(outerGlassGeo, outerGlassMat);
    drumRoot.add(outerGlassMesh);
    disposables.push(outerGlassGeo, outerGlassMat);

    // 7. Custom GLSL Fresnel Glass Rim & Studio Softbox Highlight Layer
    const fresnelGlassMat = new THREE.ShaderMaterial({
      vertexShader: GLASS_FRESNEL_VERTEX,
      fragmentShader: GLASS_FRESNEL_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const fresnelGlassGeo = new THREE.CylinderGeometry(
      OUTER_RADIUS + 0.003,
      OUTER_RADIUS + 0.003,
      OUTER_HEIGHT,
      radialSegs,
      1,
      true
    );
    const fresnelGlassMesh = new THREE.Mesh(fresnelGlassGeo, fresnelGlassMat);
    drumRoot.add(fresnelGlassMesh);
    disposables.push(fresnelGlassGeo, fresnelGlassMat);

    // 8. Detailed Industrial Anodized & Brushed Metal Top/Bottom Caps + AO Junction Rings
    const metalTex = createBrushedMetalTexture();
    disposables.push(metalTex);

    const capDarkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x263142,
      roughness: 0.42,
      roughnessMap: metalTex,
      bumpMap: metalTex,
      bumpScale: 0.006,
      metalness: 0.82,
      envMapIntensity: 1.2,
    });
    const capSilverMetalMat = new THREE.MeshStandardMaterial({
      color: 0xd1d9e4,
      roughness: 0.28,
      roughnessMap: metalTex,
      bumpMap: metalTex,
      bumpScale: 0.004,
      metalness: 0.9,
      envMapIntensity: 1.35,
    });
    const accentCollarMat = new THREE.MeshStandardMaterial({
      color: cmykColor,
      roughness: 0.34,
      metalness: 0.28,
      envMapIntensity: 1.1,
    });
    const aoRingMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    disposables.push(capDarkMetalMat, capSilverMetalMat, accentCollarMat, aoRingMat);

    // Stepped bottom pedestal cap via LatheGeometry
    const bottomProfile = [
      new THREE.Vector2(0, -1.41),
      new THREE.Vector2(OUTER_RADIUS + 0.075, -1.41),
      new THREE.Vector2(OUTER_RADIUS + 0.075, -1.34),
      new THREE.Vector2(OUTER_RADIUS + 0.045, -1.3),
      new THREE.Vector2(OUTER_RADIUS + 0.045, -1.16),
      new THREE.Vector2(OUTER_RADIUS - 0.03, -1.16),
      new THREE.Vector2(OUTER_RADIUS - 0.03, -1.07),
      new THREE.Vector2(0, -1.07),
    ];
    const bottomCapGeo = new THREE.LatheGeometry(bottomProfile, radialSegs);
    const bottomCapMesh = new THREE.Mesh(bottomCapGeo, capDarkMetalMat);
    drumRoot.add(bottomCapMesh);

    const bottomAccentGeo = new THREE.TorusGeometry(OUTER_RADIUS + 0.048, 0.022, 12, radialSegs);
    const bottomAccentMesh = new THREE.Mesh(bottomAccentGeo, accentCollarMat);
    bottomAccentMesh.rotation.x = Math.PI / 2;
    bottomAccentMesh.position.y = -1.21;
    drumRoot.add(bottomAccentMesh);
    disposables.push(bottomCapGeo, bottomAccentGeo);

    // Stepped top industrial cap + machined chrome trim + recessed fill port
    const topProfile = [
      new THREE.Vector2(0, 1.12),
      new THREE.Vector2(OUTER_RADIUS - 0.03, 1.12),
      new THREE.Vector2(OUTER_RADIUS - 0.03, 1.22),
      new THREE.Vector2(OUTER_RADIUS + 0.05, 1.22),
      new THREE.Vector2(OUTER_RADIUS + 0.05, 1.32),
      new THREE.Vector2(OUTER_RADIUS + 0.02, 1.36),
      new THREE.Vector2(0.42, 1.36),
      new THREE.Vector2(0.39, 1.31),
      new THREE.Vector2(0, 1.31),
    ];
    const topCapGeo = new THREE.LatheGeometry(topProfile, radialSegs);
    const topCapMesh = new THREE.Mesh(topCapGeo, capDarkMetalMat);
    drumRoot.add(topCapMesh);

    const topTrimGeo = new THREE.TorusGeometry(OUTER_RADIUS + 0.048, 0.02, 12, radialSegs);
    const topTrimMesh = new THREE.Mesh(topTrimGeo, capSilverMetalMat);
    topTrimMesh.rotation.x = Math.PI / 2;
    topTrimMesh.position.y = 1.24;
    drumRoot.add(topTrimMesh);

    // Center fill-port collar & gasket seal
    const portCollarGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.14, 28);
    const portCollar = new THREE.Mesh(portCollarGeo, capSilverMetalMat);
    portCollar.position.y = 1.39;
    drumRoot.add(portCollar);

    const portSealGeo = new THREE.CylinderGeometry(0.24, 0.25, 0.06, 28);
    const portSeal = new THREE.Mesh(portSealGeo, accentCollarMat);
    portSeal.position.y = 1.47;
    drumRoot.add(portSeal);

    const portRingGeo = new THREE.TorusGeometry(0.29, 0.016, 10, 28);
    const portRing = new THREE.Mesh(portRingGeo, accentCollarMat);
    portRing.rotation.x = Math.PI / 2;
    portRing.position.y = 1.37;
    drumRoot.add(portRing);

    // Subtle ambient occlusion rings at glass-cap seams
    const aoRingGeo = new THREE.TorusGeometry(OUTER_RADIUS - 0.015, 0.025, 8, radialSegs);
    const aoTop = new THREE.Mesh(aoRingGeo, aoRingMat);
    aoTop.rotation.x = Math.PI / 2;
    aoTop.position.y = 1.18;
    const aoBot = new THREE.Mesh(aoRingGeo, aoRingMat);
    aoBot.rotation.x = Math.PI / 2;
    aoBot.position.y = -1.14;
    drumRoot.add(aoTop, aoBot);

    disposables.push(
      topCapGeo,
      topTrimGeo,
      portCollarGeo,
      portSealGeo,
      portRingGeo,
      aoRingGeo
    );

    const applyPowderFill = (fillPct: number) => {
      const clamped = Math.max(0, Math.min(100, fillPct));
      if (clamped <= 0.05) {
        powderGroup.visible = false;
        return;
      }
      powderGroup.visible = true;
      const height = Math.max(0.015, (clamped / 100) * CHAMBER_HEIGHT);
      sideTonerMat.uniforms.uFillHeight.value = height;
      topTonerMat.uniforms.uFillHeight.value = height;
    };

    applyPowderFill(animRef.current.currentFill);

    const updateSize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    updateSize();

    const resizeObserver = new ResizeObserver(() => {
      updateSize();
      scheduleRender();
    });
    resizeObserver.observe(container);

    let isVisible = true;
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) scheduleRender();
      },
      { threshold: 0.05 }
    );
    intersectionObserver.observe(container);

    // Independent damped spring-pendulum slosh physics state
    const slosh = {
      tiltX: 0,
      tiltZ: 0,
      velX: 0,
      velZ: 0,
      swirlAngle: DRUM_PHASE[drumId],
      energy: 0.24,
    };

    let rafId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let spinAngle = 0;
    const phase = DRUM_PHASE[drumId];

    const renderFrame = (now: number) => {
      rafId = 0;
      if (disposed || !isVisible || document.hidden) return;

      const dt = Math.min(0.033, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const t = now * 0.001;
      const anim = animRef.current;

      // 1. Powder fill level transition (supports 2-phase fill-to-100 -> reset for new cycle)
      if (anim.isFilling) {
        const elapsed = Math.max(0, now - anim.startTime);
        const progress = anim.duration <= 0 ? 1 : Math.min(1, elapsed / anim.duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        anim.currentFill = anim.startFill + (anim.targetFill - anim.startFill) * eased;
        applyPowderFill(anim.currentFill);

        if (progress >= 1) {
          if (anim.queuedResetFill !== null) {
            anim.currentFill = 100;
            applyPowderFill(100);
            anim.startFill = 100;
            anim.targetFill = anim.queuedResetFill;
            anim.queuedResetFill = null;
            anim.startTime = now + 140;
            anim.duration = 460;
          } else {
            anim.currentFill = anim.targetFill;
            applyPowderFill(anim.currentFill);
            anim.isFilling = false;
          }
        }
      }

      // 2. Container rotation (smooth damped pointer follow + continuous gentle rotation)
      const rot = rotationRef.current;
      const dx = rot.targetX - rot.currentX;
      const dy = rot.targetY - rot.currentY;
      if (Math.abs(dx) > 0.0005 || Math.abs(dy) > 0.0005 || rot.isDragging) {
        rot.currentX += dx * 0.2;
        rot.currentY += dy * 0.2;
      } else {
        rot.currentX = rot.targetX;
        rot.currentY = rot.targetY;
      }

      if (!rot.isDragging) {
        spinAngle += dt * 0.42;
      }
      const gentleTilt = !rot.isDragging ? Math.sin(t * 0.8 + phase) * 0.045 : 0;
      const finalRotX = rot.currentX + gentleTilt;
      const finalRotY = rot.currentY + spinAngle;

      drumRoot.rotation.x = finalRotX;
      drumRoot.rotation.y = finalRotY;

      // Measure container angular velocity & acceleration for realistic fluid inertia
      const instVelX = (finalRotX - rot.prevFrameX) / dt;
      const instVelY = (finalRotY - rot.prevFrameY) / dt;
      const accelX = (instVelX - rot.velX) / dt;
      const accelY = (instVelY - rot.velY) / dt;
      rot.velX = instVelX;
      rot.velY = instVelY;
      rot.prevFrameX = finalRotX;
      rot.prevFrameY = finalRotY;

      // 3. Independent damped spring-oscillator slosh physics
      // Fluid resists container rotation with inertia and tilts naturally toward gravity
      const gravityTiltZ = -Math.sin(finalRotX) * 0.22;
      const gravityTiltX = Math.sin(finalRotY) * Math.sin(finalRotX) * 0.06;

      // Inject rotational acceleration impulse into slosh velocity
      const impulseX = THREE.MathUtils.clamp(-accelY * 0.0045, -1.8, 1.8);
      const impulseZ = THREE.MathUtils.clamp(-accelX * 0.0055, -1.8, 1.8);
      slosh.velX += impulseX * dt * 20;
      slosh.velZ += impulseZ * dt * 20;

      // Underdamped spring forces -> gentle oscillation & smooth settling after drag stops
      const stiffness = 24.0;
      const damping = 2.6;
      const forceX = (gravityTiltX - slosh.tiltX) * stiffness - slosh.velX * damping;
      const forceZ = (gravityTiltZ - slosh.tiltZ) * stiffness - slosh.velZ * damping;
      slosh.velX += forceX * dt;
      slosh.velZ += forceZ * dt;
      slosh.tiltX = THREE.MathUtils.clamp(slosh.tiltX + slosh.velX * dt, -0.26, 0.26);
      slosh.tiltZ = THREE.MathUtils.clamp(slosh.tiltZ + slosh.velZ * dt, -0.26, 0.26);

      // Update kinetic agitation energy & independent swirl
      const speedMag = Math.abs(instVelX) + Math.abs(instVelY) * 0.55;
      const sloshSpeed = Math.hypot(slosh.velX, slosh.velZ);
      anim.energyBoost = Math.max(0, anim.energyBoost - dt * 0.75);
      const targetEnergy = THREE.MathUtils.clamp(
        0.24 + speedMag * 0.14 + sloshSpeed * 0.28 + anim.energyBoost,
        0.24,
        1.5
      );
      slosh.energy += (targetEnergy - slosh.energy) * Math.min(1, dt * 6.0);
      slosh.swirlAngle += dt * (0.45 + slosh.energy * 0.85);

      // Push live physics state into custom GLSL uniforms
      if (powderGroup.visible) {
        const updateUniforms = (mat: THREE.ShaderMaterial) => {
          mat.uniforms.uTime.value = t;
          mat.uniforms.uSlosh.value.set(slosh.tiltX, slosh.tiltZ);
          mat.uniforms.uEnergy.value = slosh.energy;
          mat.uniforms.uSwirl.value = slosh.swirlAngle;
        };
        updateUniforms(sideTonerMat);
        updateUniforms(topTonerMat);
      }

      // 4. Update suspended internal particles with delayed swirl inertia
      if (anim.currentFill > 0.5) {
        suspendedParticles.visible = true;
        const activeH = Math.max(0.05, (anim.currentFill / 100) * CHAMBER_HEIGHT);
        const pAttr = suspendedGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < suspendedCount; i++) {
          const baseAng = suspendedSeeds[i * 3];
          const rad = suspendedSeeds[i * 3 + 1] * (POWDER_RADIUS * 0.94);
          const seed = suspendedSeeds[i * 3 + 2];
          const ang = baseAng + slosh.swirlAngle * (0.45 + seed * 0.35);
          const bob = (Math.sin(t * (1.2 + seed) + seed * 10) * 0.5 + 0.5) * (activeH * 0.88);
          const px = Math.cos(ang) * rad;
          const pz = Math.sin(ang) * rad;
          const sloshOffset = (px * slosh.tiltX + pz * slosh.tiltZ) * 0.5;
          const py = THREE.MathUtils.clamp(
            CHAMBER_BOTTOM + 0.04 + bob + sloshOffset,
            CHAMBER_BOTTOM + 0.02,
            CHAMBER_BOTTOM + activeH - 0.02
          );
          pAttr.setXYZ(i, px, py, pz);
        }
        pAttr.needsUpdate = true;
      } else {
        suspendedParticles.visible = false;
      }

      // 5. Refill falling powder burst
      if (anim.burstActive) {
        const burstElapsed = now - anim.burstStart;
        const burstDuration = 950;
        const p = Math.min(1, burstElapsed / burstDuration);
        const surfaceY = CHAMBER_BOTTOM + (anim.currentFill / 100) * CHAMBER_HEIGHT + 0.04;
        const topStartY = OUTER_HEIGHT / 2 - 0.16;

        if (p < 1 && topStartY > surfaceY + 0.05) {
          burstParticles.visible = true;
          const bAttr = burstGeo.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < burstCount; i++) {
            const seedY = burstSeeds[i * 3 + 1];
            const localP = Math.min(1, Math.max(0, p * 1.35 - seedY * 0.35));
            const fallY = topStartY - (topStartY - surfaceY) * (localP * localP);
            bAttr.setXYZ(
              i,
              burstSeeds[i * 3] * (1 - localP * 0.15),
              fallY,
              burstSeeds[i * 3 + 2] * (1 - localP * 0.15)
            );
          }
          bAttr.needsUpdate = true;
          burstMat.opacity = (1 - p) * 0.92;
        } else {
          burstParticles.visible = false;
          anim.burstActive = false;
        }
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(renderFrame);
    };

    const scheduleRender = () => {
      if (disposed || rafId !== 0) return;
      lastNow = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };
    scheduleRenderRef.current = scheduleRender;

    scheduleRender();

    const handleVisibilityChange = () => {
      if (!document.hidden && isVisible) {
        scheduleRender();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const canvas = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      rotationRef.current.isDragging = true;
      rotationRef.current.lastPointerX = e.clientX;
      rotationRef.current.lastPointerY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      scheduleRender();
    };

    const onPointerMove = (e: PointerEvent) => {
      const rot = rotationRef.current;
      if (!rot.isDragging) return;
      const deltaX = e.clientX - rot.lastPointerX;
      const deltaY = e.clientY - rot.lastPointerY;
      rot.lastPointerX = e.clientX;
      rot.lastPointerY = e.clientY;

      rot.targetY += deltaX * 0.013;
      rot.targetX = Math.max(-0.52, Math.min(0.65, rot.targetX + deltaY * 0.01));
      scheduleRender();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!rotationRef.current.isDragging) return;
      rotationRef.current.isDragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      scheduleRender();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    return () => {
      disposed = true;
      scheduleRenderRef.current = null;
      if (rafId !== 0) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);

      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [color, size, drumId]);

  const handleResetView = () => {
    rotationRef.current.targetX = DEFAULT_ROT_X;
    rotationRef.current.targetY = DEFAULT_ROT_Y;
    scheduleRenderRef.current?.();
  };

  if (webglFailed) {
    return (
      <div
        className={`drum-3d-stage drum-3d-stage--${size} drum-3d-fallback`}
        role="img"
        aria-label={ariaLabel ?? `${name} (${drumId}) drum at ${Math.round(fillPercentage)}% fill`}
      >
        <div className="drum-fallback-cylinder">
          <div
            className="drum-fallback-powder"
            style={{
              height: `${Math.max(0, Math.min(100, fillPercentage))}%`,
              backgroundColor: color,
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={`drum-3d-stage drum-3d-stage--${size}`}>
      <div
        className="drum-canvas-host"
        ref={canvasHostRef}
        role="img"
        onDoubleClick={handleResetView}
        aria-label={
          ariaLabel ??
          `Interactive 3D ${name} (${drumId}) toner drum, ${Math.round(fillPercentage)}% estimated fill`
        }
      />
      {size === 'large' ? (
        <button
          type="button"
          className="drum-reset-angle-btn"
          onClick={handleResetView}
          aria-label={`Reset ${name} 3D view angle`}
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
