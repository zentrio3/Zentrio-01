import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface Logo3DCanvasProps {
  /** 0 = center inside hero slot, 1 = shrunk & docked in desktop corner slot */
  scrollDockRef: React.MutableRefObject<number>;
  /** True once morph transition begins */
  introActive: boolean;
  /** True once hero chrome / wordmark reveal begins */
  wordmarkActive?: boolean;
  /** Normalized viewport cursor [-1..1] */
  cursorRef: React.MutableRefObject<{ x: number; y: number }>;
  /** Responsive DOM slot inside the unified Hero flex group */
  heroSlotRef: React.RefObject<HTMLDivElement | null>;
  /** Responsive DOM slot inside the left desktop column when scrolled */
  cornerSlotRef: React.RefObject<HTMLDivElement | null>;
  /** Responsive 3D ZENTRIO Name slot inside Hero flex group */
  heroNameSlotRef?: React.RefObject<HTMLDivElement | null>;
  /** Responsive 3D ZENTRIO Name slot inside docked desktop corner */
  cornerNameSlotRef?: React.RefObject<HTMLDivElement | null>;
  /** Active scroll section (0=Hero, 1=Company, 2=Services, 3=Direction) */
  activeSectionRef?: React.MutableRefObject<number>;
  /** Called once both 3D GLB models have finished loading */
  onModelsReady?: () => void;
}

/**
 * Obsidian Concept 3D Blender Logo + Wordmark Stage:
 * - Reads exact responsive DOM slot rects so both the 3D Emblem and 3D Name model
 *   move synchronously inside the unified responsive Flexbox hero group.
 * - Clamps docked corner lockup strictly between navbar bottom and footer top on scroll.
 */
export const Logo3DCanvas: React.FC<Logo3DCanvasProps> = ({
  scrollDockRef,
  introActive,
  wordmarkActive = true,
  cursorRef,
  heroSlotRef,
  cornerSlotRef,
  heroNameSlotRef,
  cornerNameSlotRef,
  activeSectionRef,
  onModelsReady,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const introRef = useRef<boolean>(introActive);
  introRef.current = introActive;
  const wordmarkActiveRef = useRef<boolean>(wordmarkActive);
  wordmarkActiveRef.current = wordmarkActive;

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.05,
      40
    );
    camera.position.set(0, 0, 2.25);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.52;

    scene.add(new THREE.AmbientLight('#e2ecff', 0.78));
    const key = new THREE.DirectionalLight('#ffffff', 1.45);
    key.position.set(-1.2, 1.5, 1.9);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#d8e6f8', 0.95);
    fill.position.set(1.6, 0.3, 1.4);
    scene.add(fill);
    const bottomFill = new THREE.DirectionalLight('#b4c8e2', 0.85);
    bottomFill.position.set(0.1, -1.6, 1.2);
    scene.add(bottomFill);
    const rim = new THREE.DirectionalLight('#ff9a4d', 0.75);
    rim.position.set(1.1, 1.2, -1.8);
    scene.add(rim);

    const logoPivot = new THREE.Group();
    scene.add(logoPivot);

    // Procedural Orbital Precision Ring attachment (visible in Hero, expands & fades on scroll dock)
    const ringGroup = new THREE.Group();
    const outerRingGeo = new THREE.RingGeometry(0.60, 0.612, 72);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: '#141922',
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    ringGroup.add(outerRing);

    const innerArcGeo = new THREE.RingGeometry(0.54, 0.549, 64, 1, 0, Math.PI * 0.65);
    const innerArcMat = new THREE.MeshBasicMaterial({
      color: '#ff7a1a',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const innerArc = new THREE.Mesh(innerArcGeo, innerArcMat);
    ringGroup.add(innerArc);
    ringGroup.position.z = -0.18;
    scene.add(ringGroup);

    const namePivot = new THREE.Group();
    scene.add(namePivot);

    const restPos = new Map<THREE.Object3D, THREE.Vector3>();
    const explodeOffset = new Map<THREE.Object3D, THREE.Vector3>();
    let rootModel: THREE.Group | null = null;
    let nameModel: THREE.Group | null = null;

    const loader = new GLTFLoader();
    let disposed = false;
    let logoLoaded = false;
    let nameLoaded = false;
    const markReady = () => {
      if (!disposed && logoLoaded && nameLoaded && onModelsReady) {
        onModelsReady();
      }
    };

    const obsidianColor = new THREE.Color('#141922');
    const emberColor = new THREE.Color('#ff7a1a');

    loader.load('/models/Zentrio_Logo_Viewer.glb', (gltf) => {
      if (disposed) return;
      rootModel = gltf.scene;
      logoLoaded = true;
      markReady();

      const box = new THREE.Box3().setFromObject(rootModel);
      const center = box.getCenter(new THREE.Vector3());
      rootModel.position.sub(center);

      rootModel.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return;
        const mesh = o as THREE.Mesh;
        restPos.set(mesh, mesh.position.clone());
        const off = new THREE.Vector3(0, 0, 0);
        if (mesh.name.includes('01_TopHook')) off.set(0, 0.24, 0.08);
        else if (mesh.name.includes('02_LeftBlade')) off.set(-0.24, -0.17, 0.04);
        else if (mesh.name.includes('03_RightWing')) off.set(0.24, -0.17, 0.09);
        explodeOffset.set(mesh, off);

        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        if (mat) {
          if (mesh.name.includes('Crease') || mat.name.includes('Crease')) {
            mat.color.copy(emberColor);
            mat.emissive.copy(emberColor);
            mat.emissiveIntensity = 2.6;
          } else {
            mat.color.copy(obsidianColor);
            mat.metalness = 0.54;
            mat.roughness = 0.36;
            if ('specularIntensity' in mat) mat.specularIntensity = 0.42;
          }
          mat.needsUpdate = true;
        }
      });

      logoPivot.add(rootModel);
    });

    loader.load('/models/Zentrio_Name_Viewer.glb', (gltf) => {
      if (disposed) return;
      nameModel = gltf.scene;
      nameLoaded = true;
      markReady();

      const box = new THREE.Box3().setFromObject(nameModel);
      const size = box.getSize(new THREE.Vector3());
      const normScale = size.x > 0.001 ? 1.0 / size.x : 1.0;
      nameModel.scale.setScalar(normScale);

      // Recompute box center after normalization so pivot sits at dead center
      const normBox = new THREE.Box3().setFromObject(nameModel);
      const center = normBox.getCenter(new THREE.Vector3());
      nameModel.position.sub(center);

      nameModel.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return;
        const mesh = o as THREE.Mesh;
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        if (mat) {
          const isEmber =
            mesh.name.includes('Accent') ||
            mesh.name.includes('Dot') ||
            mat.name.includes('Ember');
          if (isEmber) {
            mat.color.set('#ff6800');
            mat.emissive.set('#ff5500');
            mat.emissiveIntensity = 0.28;
            mat.metalness = 0.10;
            mat.roughness = 0.28;
          } else {
            mat.color.copy(obsidianColor);
            mat.metalness = 0.56;
            mat.roughness = 0.34;
            if ('specularIntensity' in mat) mat.specularIntensity = 0.48;
          }
          mat.needsUpdate = true;
        }
      });

      namePivot.add(nameModel);
    });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    const smoothCursor = { x: 0, y: 0 };
    let smoothDock = 0;
    let morphScale = 0.01;
    let nameMorphScale = 0.01;
    let explodeAlpha = 0;
    let sectionYaw = 0;
    let prevTime = performance.now() * 0.001;
    let rafId = 0;
    const _vTarget = new THREE.Vector3();
    const _projPos = new THREE.Vector3();

    const slotToWorld = (
      el: HTMLDivElement | null | undefined,
      visibleW: number,
      visibleH: number,
      offsetY = 0,
      scaleFactor = 1,
      anchorTopPx?: number
    ) => {
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return null;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);

      let centerY = rect.top + rect.height * 0.5 + offsetY;
      if (scaleFactor < 0.999 && anchorTopPx !== undefined) {
        const relTop = rect.top + offsetY - anchorTopPx;
        centerY = anchorTopPx + (relTop + rect.height * 0.5) * scaleFactor;
      }

      const cxNdc = ((rect.left + rect.width * 0.5) / vw) * 2 - 1;
      const cyNdc = -((centerY / vh) * 2 - 1);
      const worldWidth = ((rect.width * scaleFactor) / vw) * visibleW;
      return {
        x: cxNdc * (visibleW * 0.5),
        y: cyNdc * (visibleH * 0.5),
        scale: worldWidth,
      };
    };

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = performance.now() * 0.001;
      const dt = Math.min(0.1, Math.max(0.001, t - prevTime));
      prevTime = t;

      const dockLerp = 1 - Math.exp(-12 * dt);
      const curLerp = 1 - Math.exp(-9 * dt);

      const hasPointer = Math.abs(cursorRef.current.x) <= 1.2 && Math.abs(cursorRef.current.y) <= 1.2;
      const targetCurX = hasPointer ? cursorRef.current.x : 0;
      const targetCurY = hasPointer ? cursorRef.current.y : 0;

      smoothCursor.x += (targetCurX - smoothCursor.x) * curLerp;
      smoothCursor.y += (targetCurY - smoothCursor.y) * curLerp;
      smoothDock += (scrollDockRef.current - smoothDock) * dockLerp;

      const targetMorph = introRef.current ? 1.0 : 0.01;
      morphScale += (targetMorph - morphScale) * dockLerp;
      const targetNameMorph = wordmarkActiveRef.current ? 1.0 : 0.01;
      nameMorphScale += (targetNameMorph - nameMorphScale) * dockLerp;

      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      const visibleH = 2 * Math.tan(vFovRad / 2) * camera.position.z;
      const visibleW = visibleH * camera.aspect;
      const isDesktop = window.innerWidth >= 1024;
      const vh = Math.max(1, window.innerHeight);

      // Compute strict top (navbar bottom) and bottom (footer top) bounds for sticky docked lockup
      let cornerOffsetY = 0;
      let cornerFitScale = 1;
      let clampedLockupTop: number | undefined;
      if (isDesktop && cornerSlotRef.current) {
        const rawLogoRect = cornerSlotRef.current.getBoundingClientRect();
        const rawNameRect = cornerNameSlotRef?.current?.getBoundingClientRect();
        const lockupH = rawNameRect
          ? Math.max(rawLogoRect.height, rawNameRect.bottom - rawLogoRect.top)
          : rawLogoRect.height;

        const navEl = document.querySelector('[data-zentrio-nav]');
        const navBottom = navEl ? navEl.getBoundingClientRect().bottom : 64;
        const footerEl = document.querySelector('footer');
        const footerTop = footerEl ? footerEl.getBoundingClientRect().top : vh + 999;

        const minTop = navBottom + 24;
        const maxTop = footerTop - lockupH - 24;

        if (minTop <= maxTop) {
          clampedLockupTop = Math.max(minTop, Math.min(rawLogoRect.top, maxTop));
        } else {
          const availH = Math.max(72, footerTop - navBottom - 24);
          cornerFitScale = Math.min(1, availH / Math.max(1, lockupH));
          clampedLockupTop = navBottom + 12;
        }
        cornerOffsetY = clampedLockupTop - rawLogoRect.top;
      }

      const heroMeasured = slotToWorld(heroSlotRef.current, visibleW, visibleH);
      const cornerMeasured = isDesktop
        ? slotToWorld(
            cornerSlotRef.current,
            visibleW,
            visibleH,
            cornerOffsetY,
            cornerFitScale,
            clampedLockupTop
          )
        : null;

      const fallbackHero = { x: 0, y: 0.14, scale: 0.65 };
      const hPos = heroMeasured || fallbackHero;
      const cPos = cornerMeasured || hPos;

      const effectiveDock = isDesktop ? smoothDock : 0;

      const posX = THREE.MathUtils.lerp(hPos.x, cPos.x, effectiveDock);
      const posY =
        THREE.MathUtils.lerp(hPos.y, cPos.y, effectiveDock) + Math.sin(t * 1.65) * 0.010;
      const scaleVal = THREE.MathUtils.lerp(hPos.scale, cPos.scale, effectiveDock) * morphScale;

      logoPivot.position.set(posX, posY, 0);
      logoPivot.scale.setScalar(Math.max(0.01, scaleVal));

      const activeSec = activeSectionRef ? activeSectionRef.current : 0;
      const targetSecYaw = activeSec === 1 ? 0.24 : activeSec === 2 ? -0.26 : activeSec === 3 ? 0.14 : 0.0;
      sectionYaw += (targetSecYaw - sectionYaw) * dockLerp;

      const baseYaw = THREE.MathUtils.lerp(0.0, sectionYaw, effectiveDock) + Math.sin(t * 0.6) * 0.08;
      const basePitch = THREE.MathUtils.lerp(0.0, 0.05, effectiveDock);
      logoPivot.rotation.y = baseYaw + smoothCursor.x * 0.44;
      logoPivot.rotation.x = basePitch - smoothCursor.y * 0.28;
      logoPivot.rotation.z = -smoothCursor.x * 0.06;

      // Orbital ring expands and fades smoothly as emblem docks
      const ringOpacityFactor = Math.max(0, 1 - effectiveDock * 1.45) * morphScale;
      ringGroup.visible = ringOpacityFactor > 0.02;
      if (ringGroup.visible) {
        const ringScale = hPos.scale * (1 + effectiveDock * 0.45);
        ringGroup.position.set(hPos.x, hPos.y, -0.18);
        ringGroup.scale.setScalar(Math.max(0.01, ringScale));
        ringGroup.rotation.z = t * 0.18 + smoothCursor.x * 0.15;
        ringGroup.rotation.x = -smoothCursor.y * 0.12;
        outerRingMat.opacity = 0.16 * ringOpacityFactor;
        innerArcMat.opacity = 0.72 * ringOpacityFactor;
      }

      // Fade 3D ZENTRIO Name model out cleanly on dock (replaced by crisp 2D badge in sidebar)
      const heroNameMeasured = slotToWorld(heroNameSlotRef?.current, visibleW, visibleH);
      const dockFade = Math.max(0, 1 - effectiveDock * 1.6);

      if (heroNameMeasured && dockFade > 0.02) {
        const namePosX = heroNameMeasured.x;
        const namePosY = heroNameMeasured.y + Math.sin(t * 1.65 - 0.35) * 0.005;
        const nameScaleVal = heroNameMeasured.scale * nameMorphScale * dockFade;

        namePivot.visible = nameMorphScale > 0.03 && nameScaleVal > 0.01;
        namePivot.position.set(namePosX, namePosY, 0);
        namePivot.scale.setScalar(Math.max(0.005, nameScaleVal));
        namePivot.rotation.y = smoothCursor.x * 0.16;
        namePivot.rotation.x = -smoothCursor.y * 0.10;
        namePivot.rotation.z = -smoothCursor.x * 0.015;
      } else {
        namePivot.visible = false;
      }

      _projPos.copy(logoPivot.position).project(camera);

      const distToCenter = hasPointer
        ? Math.hypot(cursorRef.current.x - _projPos.x, cursorRef.current.y - _projPos.y)
        : 99;
      const explodeRadius = THREE.MathUtils.lerp(0.28, 0.16, effectiveDock);
      const shouldExplode = introRef.current && distToCenter < explodeRadius;
      const sectionExplode = activeSec === 2 && effectiveDock > 0.5 ? 0.36 : 0.0;
      const targetExplode = Math.max(sectionExplode, shouldExplode ? 1.0 : 0.0);
      explodeAlpha += (targetExplode - explodeAlpha) * dockLerp;

      if (rootModel) {
        for (const [obj, rp] of restPos.entries()) {
          _vTarget.copy(rp);
          const off = explodeOffset.get(obj);
          if (off && explodeAlpha > 0.002) {
            _vTarget.addScaledVector(off, explodeAlpha);
          }
          obj.position.lerp(_vTarget, 0.16);
        }
      }

      key.position.set(-1.2 + smoothCursor.x * 1.1, 1.5 + smoothCursor.y * 0.9, 1.9);
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      pmrem.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [cornerNameSlotRef, cornerSlotRef, cursorRef, heroNameSlotRef, heroSlotRef, scrollDockRef]);

  return <div ref={hostRef} className="h-full w-full" />;
};
