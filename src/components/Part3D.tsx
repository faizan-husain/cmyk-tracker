import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Wrench } from 'lucide-react';
import {
  createBrushedMetalTexture,
  createStudioEnvironment,
} from '../utils/drumTextures.ts';

type PartKind = 'roller' | 'drum' | 'fuser' | 'blade' | 'belt' | 'gear';

interface Part3DProps {
  partName: string;
}

function detectPartKind(name: string): PartKind {
  const lower = name.toLowerCase();
  if (/(roller|pickup|feed|charge|paper)/.test(lower)) return 'roller';
  if (/(drum|opc|photo|imaging)/.test(lower)) return 'drum';
  if (/(fuser|heat|film|sleeve)/.test(lower)) return 'fuser';
  if (/(blade|wiper|clean|squeegee)/.test(lower)) return 'blade';
  if (/(belt|transfer|itb)/.test(lower)) return 'belt';
  return 'gear';
}

function hashColorFromName(name: string): number {
  const palette = [0x0284c7, 0x0d9488, 0xd97706, 0x4f46e5, 0xbe185d, 0x475569];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

export function Part3D({ partName }: Part3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const rotationRef = useRef({
    currentX: 0.28,
    currentY: -0.4,
    targetX: 0.28,
    targetY: -0.4,
    isDragging: false,
    lastPointerX: 0,
    lastPointerY: 0,
  });

  useEffect(() => {
    const container = hostRef.current;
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
      40
    );
    camera.position.set(0, 0.35, 5.2);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    const key = new THREE.DirectionalLight(0xffffff, 1.45);
    key.position.set(3.2, 4.5, 4.0);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xe0f2fe, 0.9);
    rim.position.set(-2.5, 2.5, -3.5);
    scene.add(rim);

    const root = new THREE.Group();
    scene.add(root);

    const disposables: Array<{ dispose: () => void }> = [envRT];
    const metalTex = createBrushedMetalTexture();
    disposables.push(metalTex);

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      roughness: 0.28,
      roughnessMap: metalTex,
      metalness: 0.9,
      envMapIntensity: 1.3,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.42,
      roughnessMap: metalTex,
      metalness: 0.8,
      envMapIntensity: 1.1,
    });
    disposables.push(steelMat, darkMetalMat);

    const kind = detectPartKind(partName);

    if (kind === 'roller') {
      // Steel central shaft + end bearings + ribbed rubber/silicone sleeve
      const shaftGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.65, 20);
      const shaft = new THREE.Mesh(shaftGeo, steelMat);
      shaft.rotation.z = Math.PI / 2;
      root.add(shaft);

      const rubberMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.78,
        metalness: 0.05,
        bumpMap: metalTex,
        bumpScale: 0.015,
      });
      const sleeveGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.85, 28);
      const sleeve = new THREE.Mesh(sleeveGeo, rubberMat);
      sleeve.rotation.z = Math.PI / 2;
      root.add(sleeve);

      // Tread rings on roller
      const ringGeo = new THREE.TorusGeometry(0.425, 0.018, 8, 28);
      for (const x of [-0.65, -0.32, 0, 0.32, 0.65]) {
        const rMesh = new THREE.Mesh(ringGeo, darkMetalMat);
        rMesh.rotation.y = Math.PI / 2;
        rMesh.position.x = x;
        root.add(rMesh);
      }

      const collarGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 20);
      for (const x of [-1.05, 1.05]) {
        const c = new THREE.Mesh(collarGeo, steelMat);
        c.rotation.z = Math.PI / 2;
        c.position.x = x;
        root.add(c);
      }
      disposables.push(shaftGeo, rubberMat, sleeveGeo, ringGeo, collarGeo);
    } else if (kind === 'drum') {
      // Anodized glossy green/teal OPC photoconductor cylinder + helical gear end
      const opcMat = new THREE.MeshPhysicalMaterial({
        color: 0x0d9488,
        roughness: 0.16,
        metalness: 0.72,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.45,
      });
      const cylGeo = new THREE.CylinderGeometry(0.56, 0.56, 2.05, 32);
      const cyl = new THREE.Mesh(cylGeo, opcMat);
      cyl.rotation.z = Math.PI / 2;
      root.add(cyl);

      const flangeGeo = new THREE.CylinderGeometry(0.59, 0.59, 0.16, 32);
      for (const x of [-1.02, 1.02]) {
        const f = new THREE.Mesh(flangeGeo, darkMetalMat);
        f.rotation.z = Math.PI / 2;
        f.position.x = x;
        root.add(f);
      }

      const toothGeo = new THREE.BoxGeometry(0.14, 0.1, 0.14);
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const tooth = new THREE.Mesh(toothGeo, steelMat);
        tooth.position.set(1.02, Math.cos(ang) * 0.61, Math.sin(ang) * 0.61);
        tooth.rotation.x = ang;
        root.add(tooth);
      }

      const axleGeo = new THREE.CylinderGeometry(0.12, 0.12, 2.45, 20);
      const axle = new THREE.Mesh(axleGeo, steelMat);
      axle.rotation.z = Math.PI / 2;
      root.add(axle);

      disposables.push(opcMat, cylGeo, flangeGeo, toothGeo, axleGeo);
    } else if (kind === 'fuser') {
      // Terracotta PTFE fuser roller + lower pressure roller + end brackets
      const fuserMat = new THREE.MeshPhysicalMaterial({
        color: 0xc2410c,
        roughness: 0.24,
        metalness: 0.25,
        clearcoat: 0.85,
        envMapIntensity: 1.2,
      });
      const pressureMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.72,
        metalness: 0.1,
      });

      const topGeo = new THREE.CylinderGeometry(0.36, 0.36, 1.95, 28);
      const topR = new THREE.Mesh(topGeo, fuserMat);
      topR.rotation.z = Math.PI / 2;
      topR.position.y = 0.26;

      const botGeo = new THREE.CylinderGeometry(0.28, 0.28, 1.95, 28);
      const botR = new THREE.Mesh(botGeo, pressureMat);
      botR.rotation.z = Math.PI / 2;
      botR.position.y = -0.34;

      const bracketGeo = new THREE.BoxGeometry(0.12, 1.05, 0.9);
      for (const x of [-1.05, 1.05]) {
        const br = new THREE.Mesh(bracketGeo, steelMat);
        br.position.x = x;
        root.add(br);
      }
      root.add(topR, botR);
      disposables.push(fuserMat, pressureMat, topGeo, botGeo, bracketGeo);
    } else if (kind === 'blade') {
      // Brushed stainless steel bar + amber polyurethane wiper edge
      const barGeo = new THREE.BoxGeometry(2.3, 0.36, 0.14);
      const bar = new THREE.Mesh(barGeo, steelMat);
      bar.position.y = 0.14;

      const edgeMat = new THREE.MeshPhysicalMaterial({
        color: 0xf59e0b,
        roughness: 0.25,
        transparent: true,
        opacity: 0.88,
        clearcoat: 0.8,
      });
      const edgeGeo = new THREE.BoxGeometry(2.26, 0.26, 0.06);
      const edge = new THREE.Mesh(edgeGeo, edgeMat);
      edge.position.set(0, -0.14, 0.02);

      const screwGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.18, 16);
      for (const x of [-0.92, 0, 0.92]) {
        const sc = new THREE.Mesh(screwGeo, darkMetalMat);
        sc.rotation.x = Math.PI / 2;
        sc.position.set(x, 0.16, 0);
        root.add(sc);
      }
      root.add(bar, edge);
      disposables.push(barGeo, edgeMat, edgeGeo, screwGeo);
    } else if (kind === 'belt') {
      // Matte carbon transfer belt stretched around twin rollers
      const beltMat = new THREE.MeshStandardMaterial({
        color: 0x18181b,
        roughness: 0.55,
        metalness: 0.15,
      });
      const rollerGeo = new THREE.CylinderGeometry(0.28, 0.28, 1.8, 24);
      for (const z of [-0.55, 0.55]) {
        const r = new THREE.Mesh(rollerGeo, steelMat);
        r.rotation.z = Math.PI / 2;
        r.position.z = z;
        root.add(r);
      }
      const spanGeo = new THREE.BoxGeometry(1.75, 0.05, 1.1);
      for (const y of [-0.28, 0.28]) {
        const sp = new THREE.Mesh(spanGeo, beltMat);
        sp.position.y = y;
        root.add(sp);
      }
      const wrapGeo = new THREE.CylinderGeometry(0.305, 0.305, 1.75, 24, 1, true);
      for (const z of [-0.55, 0.55]) {
        const w = new THREE.Mesh(wrapGeo, beltMat);
        w.rotation.z = Math.PI / 2;
        w.position.z = z;
        root.add(w);
      }
      disposables.push(beltMat, rollerGeo, spanGeo, wrapGeo);
    } else {
      // Custom precision mechanical gear + hub assembly
      const accentColor = hashColorFromName(partName);
      const accentMat = new THREE.MeshStandardMaterial({
        color: accentColor,
        roughness: 0.32,
        metalness: 0.45,
        envMapIntensity: 1.2,
      });
      const hubGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.34, 32);
      const hub = new THREE.Mesh(hubGeo, darkMetalMat);
      hub.rotation.x = Math.PI / 2;

      const coreGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.52, 24);
      const core = new THREE.Mesh(coreGeo, accentMat);
      core.rotation.x = Math.PI / 2;

      const boreGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.65, 20);
      const bore = new THREE.Mesh(boreGeo, steelMat);
      bore.rotation.x = Math.PI / 2;

      const toothGeo = new THREE.BoxGeometry(0.16, 0.22, 0.3);
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        const t = new THREE.Mesh(toothGeo, steelMat);
        t.position.set(Math.cos(ang) * 0.74, Math.sin(ang) * 0.74, 0);
        t.rotation.z = ang + Math.PI / 2;
        root.add(t);
      }
      root.add(hub, core, bore);
      disposables.push(accentMat, hubGeo, coreGeo, boreGeo, toothGeo);
    }

    const updateSize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    updateSize();

    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);

    let isVisible = true;
    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) scheduleRender();
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    let rafId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let spin = 0;

    const renderFrame = (now: number) => {
      rafId = 0;
      if (disposed || !isVisible || document.hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const t = now * 0.001;

      const rot = rotationRef.current;
      rot.currentX += (rot.targetX - rot.currentX) * 0.2;
      rot.currentY += (rot.targetY - rot.currentY) * 0.2;

      if (!rot.isDragging) {
        spin += dt * 0.55;
      }
      root.rotation.x = rot.currentX + (!rot.isDragging ? Math.sin(t * 0.9) * 0.06 : 0);
      root.rotation.y = rot.currentY + spin;

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(renderFrame);
    };

    const scheduleRender = () => {
      if (disposed || rafId !== 0) return;
      lastNow = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };
    scheduleRender();

    const onVis = () => {
      if (!document.hidden && isVisible) scheduleRender();
    };
    document.addEventListener('visibilitychange', onVis);

    const canvas = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      rotationRef.current.isDragging = true;
      rotationRef.current.lastPointerX = e.clientX;
      rotationRef.current.lastPointerY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      const rot = rotationRef.current;
      if (!rot.isDragging) return;
      rot.targetY += (e.clientX - rot.lastPointerX) * 0.014;
      rot.targetX = Math.max(
        -0.65,
        Math.min(0.75, rot.targetX + (e.clientY - rot.lastPointerY) * 0.011)
      );
      rot.lastPointerX = e.clientX;
      rot.lastPointerY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      rotationRef.current.isDragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    return () => {
      disposed = true;
      if (rafId !== 0) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
      resizeObserver.disconnect();
      io.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      for (const item of disposables) item.dispose();
      renderer.dispose();
      if (canvas.parentNode === container) container.removeChild(canvas);
    };
  }, [partName]);

  if (webglFailed) {
    return (
      <div className="part-3d-stage part-3d-fallback" role="img" aria-label={`3D ${partName}`}>
        <Wrench size={24} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      className="part-3d-stage"
      ref={hostRef}
      role="img"
      aria-label={`Interactive 3D model of ${partName}`}
    />
  );
}
