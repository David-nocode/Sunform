import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { BuildingType } from '../shared/solarTypes.ts';

export type FlowMode = 'day' | 'night';

export type SubsystemKey = 'pv' | 'inverter' | 'battery' | 'load' | null;

interface SolarClaySceneProps {
  buildingType: BuildingType;
  panelCount: number;
  batteryPackCount: number;
  inverterKw: number;
  actualArrayKw: number;
  actualBatteryKwh: number;
  flowMode: FlowMode;
  onFlowModeChange: (mode: FlowMode) => void;
  onBuildingTypeChange: (type: BuildingType) => void;
}

const _vec3 = new THREE.Vector3();
const _tmpColor = new THREE.Color();

function createSolarPanelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#131b28';
  ctx.fillRect(0, 0, 256, 512);

  // Clean monocrystalline cell grid
  ctx.strokeStyle = '#25334a';
  ctx.lineWidth = 2;
  const cols = 4;
  const rows = 8;
  for (let c = 1; c < cols; c++) {
    const x = (c * 256) / cols;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let r = 1; r < rows; r++) {
    const y = (r * 512) / rows;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(190, 208, 230, 0.2)';
  ctx.lineWidth = 1;
  for (let c = 0; c < cols; c++) {
    const cx = ((c + 0.5) * 256) / cols;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
  grad.addColorStop(0, 'rgba(20, 22, 28, 0.24)');
  grad.addColorStop(0.55, 'rgba(20, 22, 28, 0.09)');
  grad.addColorStop(1, 'rgba(20, 22, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ConduitBundle {
  pvCurve: THREE.CatmullRomCurve3;
  batCurve: THREE.CatmullRomCurve3;
  loadCurve: THREE.CatmullRomCurve3;
  pvTubeMat: THREE.MeshStandardMaterial;
  batTubeMat: THREE.MeshStandardMaterial;
  loadTubeMat: THREE.MeshStandardMaterial;
  windowMat: THREE.MeshStandardMaterial;
  inverterLedMat: THREE.MeshStandardMaterial;
  interiorLight: THREE.PointLight;
  pvPulses: THREE.Mesh[];
  batPulses: THREE.Mesh[];
  loadPulses: THREE.Mesh[];
}

export const SolarClayScene: React.FC<SolarClaySceneProps> = ({
  buildingType,
  panelCount,
  batteryPackCount,
  inverterKw,
  actualArrayKw,
  actualBatteryKwh,
  flowMode,
  onFlowModeChange,
  onBuildingTypeChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const propsRef = useRef({
    buildingType,
    panelCount,
    batteryPackCount,
    flowMode,
  });
  propsRef.current = {
    buildingType,
    panelCount,
    batteryPackCount,
    flowMode,
  };

  const rebuildDynamicPartsRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    rebuildDynamicPartsRef.current?.();
  }, [buildingType, panelCount, batteryPackCount]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 260);

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.outline = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgDayColor = new THREE.Color('#ffffff');
    const bgNightColor = new THREE.Color('#f4f6fa');
    scene.background = bgDayColor.clone();
    scene.fog = new THREE.Fog('#ffffff', 16, 36);

    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 100);
    camera.position.set(6.7, 4.15, 7.25);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.05, 0);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minPolarAngle = Math.PI * 0.18;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.update();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight('#f4f7ff', '#e4e0d8', 0.95);
    hemiLight.position.set(0, 15, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff8ed', 2.05);
    keyLight.position.set(7.5, 11.5, 6.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 28;
    const d = 5.6;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#dbe7ff', 0.78);
    rimLight.position.set(-7, 5, -6);
    scene.add(rimLight);

    const shadowTex = createContactShadowTexture();
    const contactPlaneGeo = new THREE.PlaneGeometry(7.6, 6.4);
    const contactPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    });
    const contactPlane = new THREE.Mesh(contactPlaneGeo, contactPlaneMat);
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.004;
    scene.add(contactPlane);

    const shadowFloorGeo = new THREE.PlaneGeometry(24, 24);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.08 });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    const panelTex = createSolarPanelTexture();
    panelTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // Modern Clay Architectural Material Palette
    const clayPureMat = new THREE.MeshStandardMaterial({
      color: '#f7f6f3',
      roughness: 0.86,
      metalness: 0.02,
    });
    const claySoftMat = new THREE.MeshStandardMaterial({
      color: '#eceae4',
      roughness: 0.9,
      metalness: 0.02,
    });
    const clayPlinthMat = new THREE.MeshStandardMaterial({
      color: '#e2dfd8',
      roughness: 0.93,
      metalness: 0.02,
    });
    const frameMetalMat = new THREE.MeshStandardMaterial({
      color: '#cfd5dd',
      roughness: 0.3,
      metalness: 0.85,
    });
    const darkAnodizedMat = new THREE.MeshStandardMaterial({
      color: '#23272f',
      roughness: 0.38,
      metalness: 0.52,
    });
    const solarCellMat = new THREE.MeshStandardMaterial({
      map: panelTex,
      roughness: 0.16,
      metalness: 0.45,
    });
    const cabinetMat = new THREE.MeshStandardMaterial({
      color: '#f9fafb',
      roughness: 0.36,
      metalness: 0.18,
    });
    const glassOuterMat = new THREE.MeshPhysicalMaterial({
      color: '#e5eff8',
      roughness: 0.06,
      metalness: 0.02,
      transparent: true,
      opacity: 0.34,
      clearcoat: 1.0,
    });

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    let activeConduits: ConduitBundle | null = null;
    const clickables: THREE.Object3D[] = [];

    function tagSubsystem(obj: THREE.Object3D, key: SubsystemKey) {
      obj.traverse((child) => {
        child.userData.subsystem = key;
        if ((child as THREE.Mesh).isMesh) {
          clickables.push(child);
        }
      });
    }

    function createPulsePool(colorHex: string, count: number): THREE.Mesh[] {
      const geo = new THREE.SphereGeometry(0.05, 12, 12);
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      const list: THREE.Mesh[] = [];
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(geo, mat);
        stageGroup.add(m);
        list.push(m);
      }
      return list;
    }

    function disposeStageGroup() {
      clickables.length = 0;
      const toRemove: THREE.Object3D[] = [...stageGroup.children];
      for (const obj of toRemove) {
        stageGroup.remove(obj);
        obj.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.geometry && mesh.geometry !== contactPlaneGeo) {
            mesh.geometry.dispose();
          }
          if (mesh.material) {
            const mats = Array.isArray(mesh.material)
              ? mesh.material
              : [mesh.material];
            for (const m of mats) {
              if (
                m !== clayPureMat &&
                m !== claySoftMat &&
                m !== clayPlinthMat &&
                m !== frameMetalMat &&
                m !== darkAnodizedMat &&
                m !== solarCellMat &&
                m !== cabinetMat &&
                m !== glassOuterMat
              ) {
                m.dispose();
              }
            }
          }
        });
      }
      activeConduits = null;
    }

    function buildModernSolarArray(
      parent: THREE.Group,
      count: number,
      widthSpan: number,
      depthSpan: number,
      tiltRad: number,
      originX: number,
      originY: number,
      originZ: number,
    ) {
      const panelGroup = new THREE.Group();
      const visualCount = Math.min(16, Math.max(2, count));
      const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(visualCount * 1.45))));
      const rows = Math.ceil(visualCount / cols);

      const pw = Math.min(0.62, (widthSpan - 0.14) / cols);
      const pd = Math.min(0.86, (depthSpan - 0.1) / rows);

      const railGeo = new THREE.BoxGeometry(cols * (pw + 0.045) + 0.08, 0.025, 0.035);
      for (let r = 0; r < rows; r++) {
        const rz = (r - (rows - 1) / 2) * (pd + 0.055);
        const rail = new THREE.Mesh(railGeo, frameMetalMat);
        rail.position.set(0, -0.02, rz);
        rail.castShadow = true;
        panelGroup.add(rail);

        // Sleek architectural tilt struts
        const strutGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.19, 8);
        for (const sx of [-cols * (pw * 0.36), cols * (pw * 0.36)]) {
          const strut = new THREE.Mesh(strutGeo, darkAnodizedMat);
          strut.position.set(sx, -0.09, rz);
          panelGroup.add(strut);
        }
      }

      const cellGeo = new THREE.BoxGeometry(pw * 0.94, 0.024, pd * 0.94);
      const rimGeo = new THREE.BoxGeometry(pw, 0.018, pd);

      let placed = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (placed >= visualCount) break;
          const x = (c - (cols - 1) / 2) * (pw + 0.045);
          const z = (r - (rows - 1) / 2) * (pd + 0.055);

          const rim = new THREE.Mesh(rimGeo, darkAnodizedMat);
          rim.position.set(x, 0.004, z);
          rim.castShadow = true;
          panelGroup.add(rim);

          const cell = new THREE.Mesh(cellGeo, solarCellMat);
          cell.position.set(x, 0.011, z);
          cell.castShadow = true;
          panelGroup.add(cell);

          placed++;
        }
      }

      panelGroup.position.set(originX, originY, originZ);
      panelGroup.rotation.x = tiltRad;
      tagSubsystem(panelGroup, 'pv');
      parent.add(panelGroup);
    }

    function buildClayModel() {
      disposeStageGroup();
      const { buildingType: bType, panelCount: pCount, batteryPackCount: batCount } =
        propsRef.current;

      const root = new THREE.Group();
      stageGroup.add(root);

      const windowMat = new THREE.MeshStandardMaterial({
        color: '#fff4da',
        emissive: '#ffb84d',
        emissiveIntensity: 0.36,
        roughness: 0.22,
        metalness: 0.05,
      });

      const inverterLedMat = new THREE.MeshStandardMaterial({
        color: '#10b981',
        emissive: '#10b981',
        emissiveIntensity: 1.45,
        roughness: 0.2,
      });

      const pvTubeMat = new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#f59e0b',
        emissiveIntensity: 0.78,
        roughness: 0.28,
      });
      const batTubeMat = new THREE.MeshStandardMaterial({
        color: '#10b981',
        emissive: '#10b981',
        emissiveIntensity: 0.72,
        roughness: 0.28,
      });
      const loadTubeMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 0.65,
        roughness: 0.28,
      });

      const interiorLight = new THREE.PointLight('#ffcb7d', 1.4, 6.0, 2);

      let pvCurve: THREE.CatmullRomCurve3;
      let batCurve: THREE.CatmullRomCurve3;
      let loadCurve: THREE.CatmullRomCurve3;

      if (bType === 'house') {
        // MODERN CANTILEVERED MINIMALIST VILLA
        // 1. Wide terraced plinth + floating walkway step
        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(4.8, 0.12, 3.7),
          clayPlinthMat,
        );
        plinth.position.set(0, 0.06, 0);
        plinth.receiveShadow = true;
        plinth.castShadow = true;
        root.add(plinth);

        const terraceDeck = new THREE.Mesh(
          new THREE.BoxGeometry(2.1, 0.06, 1.3),
          claySoftMat,
        );
        terraceDeck.position.set(-0.9, 0.15, 1.05);
        terraceDeck.receiveShadow = true;
        root.add(terraceDeck);

        // 2. Ground floor living core + recessed glass curtain wall
        const groundCore = new THREE.Mesh(
          new THREE.BoxGeometry(2.95, 1.12, 2.15),
          clayPureMat,
        );
        groundCore.position.set(0.15, 0.12 + 0.56, -0.2);
        groundCore.castShadow = true;
        groundCore.receiveShadow = true;
        tagSubsystem(groundCore, 'load');
        root.add(groundCore);

        // Floor-to-ceiling corner glazing (ground level)
        const groundFrame = new THREE.Mesh(
          new THREE.BoxGeometry(1.75, 0.94, 0.08),
          darkAnodizedMat,
        );
        groundFrame.position.set(-0.35, 0.65, 0.88);
        root.add(groundFrame);

        const groundGlow = new THREE.Mesh(
          new THREE.PlaneGeometry(1.62, 0.84),
          windowMat,
        );
        groundGlow.position.set(-0.35, 0.65, 0.925);
        tagSubsystem(groundGlow, 'load');
        root.add(groundGlow);

        const groundGlass = new THREE.Mesh(
          new THREE.PlaneGeometry(1.62, 0.84),
          glassOuterMat,
        );
        groundGlass.position.set(-0.35, 0.65, 0.935);
        root.add(groundGlass);

        // Slim dark vertical mullions
        for (const mx of [-0.75, 0.05]) {
          const mullion = new THREE.Mesh(
            new THREE.BoxGeometry(0.035, 0.92, 0.04),
            darkAnodizedMat,
          );
          mullion.position.set(mx, 0.65, 0.93);
          root.add(mullion);
        }

        // Architectural front patio fins (vertical louvre screen)
        for (let f = 0; f < 5; f++) {
          const fin = new THREE.Mesh(
            new THREE.BoxGeometry(0.04, 1.12, 0.18),
            claySoftMat,
          );
          fin.position.set(-1.55 + f * 0.15, 0.68, 0.86);
          fin.castShadow = true;
          root.add(fin);
        }

        // 3. Cantilevered Upper Volume (offset left & forward for modern silhouette)
        const upperVolume = new THREE.Mesh(
          new THREE.BoxGeometry(2.85, 0.88, 2.2),
          clayPureMat,
        );
        upperVolume.position.set(-0.42, 1.24 + 0.44, 0.05);
        upperVolume.castShadow = true;
        upperVolume.receiveShadow = true;
        tagSubsystem(upperVolume, 'load');
        root.add(upperVolume);

        // Floating flat roof overhang slab with dark fascia reveal
        const roofReveal = new THREE.Mesh(
          new THREE.BoxGeometry(2.92, 0.05, 2.26),
          darkAnodizedMat,
        );
        roofReveal.position.set(-0.42, 2.13, 0.05);
        root.add(roofReveal);

        const roofSlab = new THREE.Mesh(
          new THREE.BoxGeometry(3.22, 0.09, 2.58),
          claySoftMat,
        );
        roofSlab.position.set(-0.42, 2.19, 0.08);
        roofSlab.castShadow = true;
        roofSlab.receiveShadow = true;
        root.add(roofSlab);

        // Upper panoramic ribbon window
        const upperFrame = new THREE.Mesh(
          new THREE.BoxGeometry(2.1, 0.48, 0.08),
          darkAnodizedMat,
        );
        upperFrame.position.set(-0.45, 1.68, 1.15);
        root.add(upperFrame);

        const upperGlow = new THREE.Mesh(
          new THREE.PlaneGeometry(1.96, 0.38),
          windowMat,
        );
        upperGlow.position.set(-0.45, 1.68, 1.195);
        tagSubsystem(upperGlow, 'load');
        root.add(upperGlow);

        const upperGlass = new THREE.Mesh(
          new THREE.PlaneGeometry(1.96, 0.38),
          glassOuterMat,
        );
        upperGlass.position.set(-0.45, 1.68, 1.205);
        root.add(upperGlass);

        // Minimalist courtyard feature wall + cylindrical clay planter
        const featureWall = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.92, 1.45),
          claySoftMat,
        );
        featureWall.position.set(1.92, 0.12 + 0.46, 0.2);
        featureWall.castShadow = true;
        root.add(featureWall);

        const planter = new THREE.Mesh(
          new THREE.CylinderGeometry(0.2, 0.16, 0.24, 16),
          clayPlinthMat,
        );
        planter.position.set(-1.85, 0.24, 1.35);
        planter.castShadow = true;
        root.add(planter);

        const shrub = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 16, 14),
          claySoftMat,
        );
        shrub.position.set(-1.85, 0.45, 1.35);
        shrub.castShadow = true;
        root.add(shrub);

        interiorLight.position.set(-0.3, 1.05, 1.45);
        root.add(interiorLight);

        // 4. Flush-tilted Modern Flat Roof Solar Array
        buildModernSolarArray(root, pCount, 2.55, 1.65, 0.22, -0.42, 2.34, 0.05);

        // 5. Architectural Side Utility Wall (Inverter + Stacked Modular LiFePO4 Batteries)
        const invBox = new THREE.Mesh(
          new THREE.BoxGeometry(0.36, 0.5, 0.15),
          cabinetMat,
        );
        invBox.position.set(1.42, 0.96, 0.92);
        invBox.castShadow = true;
        tagSubsystem(invBox, 'inverter');
        root.add(invBox);

        const invScreen = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.1, 0.02),
          darkAnodizedMat,
        );
        invScreen.position.set(1.42, 1.04, 1.0);
        root.add(invScreen);

        const invLed = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.024, 0.02),
          inverterLedMat,
        );
        invLed.position.set(1.42, 0.86, 1.0);
        root.add(invLed);

        const visualBats = Math.min(4, Math.max(1, batCount));
        for (let b = 0; b < visualBats; b++) {
          const batPack = new THREE.Mesh(
            new THREE.BoxGeometry(0.4, 0.15, 0.17),
            cabinetMat,
          );
          batPack.position.set(1.42, 0.21 + b * 0.175, 0.92);
          batPack.castShadow = true;
          tagSubsystem(batPack, 'battery');
          root.add(batPack);

          const batStrip = new THREE.Mesh(
            new THREE.BoxGeometry(0.28, 0.016, 0.015),
            inverterLedMat,
          );
          batStrip.position.set(1.42, 0.21 + b * 0.175, 1.01);
          root.add(batStrip);
        }

        // Power Flow Curves (Modern Villa)
        pvCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.45, 2.28, 0.45),
          new THREE.Vector3(1.12, 2.18, 0.72),
          new THREE.Vector3(1.42, 1.55, 0.92),
          new THREE.Vector3(1.42, 1.2, 0.92),
        ]);
        batCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(1.28, 0.76, 0.96),
          new THREE.Vector3(1.28, 0.52, 0.96),
          new THREE.Vector3(1.28, 0.28, 0.96),
        ]);
        loadCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(1.24, 0.96, 0.92),
          new THREE.Vector3(0.75, 0.92, 0.93),
          new THREE.Vector3(0.25, 0.85, 0.94),
        ]);
      } else {
        // MODERN FLAGSHIP CONCEPT STORE
        // 1. Wide terraced plaza plinth
        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(5.0, 0.12, 3.8),
          clayPlinthMat,
        );
        plinth.position.set(0, 0.06, 0);
        plinth.receiveShadow = true;
        plinth.castShadow = true;
        root.add(plinth);

        // 2. Sculptural Minimalist Store Monolith
        const storeBody = new THREE.Mesh(
          new THREE.BoxGeometry(3.85, 1.88, 2.45),
          clayPureMat,
        );
        storeBody.position.set(-0.2, 0.12 + 0.94, -0.1);
        storeBody.castShadow = true;
        storeBody.receiveShadow = true;
        tagSubsystem(storeBody, 'load');
        root.add(storeBody);

        // Architectural cantilevered canopy blade with recessed soffit light
        const canopyBlade = new THREE.Mesh(
          new THREE.BoxGeometry(4.18, 0.08, 0.88),
          claySoftMat,
        );
        canopyBlade.position.set(-0.18, 1.62, 1.38);
        canopyBlade.castShadow = true;
        root.add(canopyBlade);

        const soffitLight = new THREE.Mesh(
          new THREE.PlaneGeometry(3.2, 0.06),
          windowMat,
        );
        soffitLight.rotation.x = Math.PI / 2;
        soffitLight.position.set(-0.32, 1.578, 1.48);
        root.add(soffitLight);

        // Modern Vertical Architectural Brise-Soleil Fins on right bay
        for (let f = 0; f < 6; f++) {
          const fin = new THREE.Mesh(
            new THREE.BoxGeometry(0.045, 1.86, 0.28),
            claySoftMat,
          );
          fin.position.set(0.88 + f * 0.16, 1.05, 1.18);
          fin.castShadow = true;
          root.add(fin);
        }

        // Recessed Double-Height Vitrine Storefront Portal
        const portalFrame = new THREE.Mesh(
          new THREE.BoxGeometry(2.55, 1.36, 0.1),
          darkAnodizedMat,
        );
        portalFrame.position.set(-0.62, 0.82, 1.12);
        root.add(portalFrame);

        const vitrineGlow = new THREE.Mesh(
          new THREE.PlaneGeometry(2.4, 1.24),
          windowMat,
        );
        vitrineGlow.position.set(-0.62, 0.82, 1.175);
        tagSubsystem(vitrineGlow, 'load');
        root.add(vitrineGlow);

        const vitrineGlass = new THREE.Mesh(
          new THREE.PlaneGeometry(2.4, 1.24),
          glassOuterMat,
        );
        vitrineGlass.position.set(-0.62, 0.82, 1.185);
        root.add(vitrineGlass);

        // Slim dark mullions
        for (const mx of [-1.25, -0.62, 0.02]) {
          const mullion = new THREE.Mesh(
            new THREE.BoxGeometry(0.035, 1.26, 0.04),
            darkAnodizedMat,
          );
          mullion.position.set(mx, 0.82, 1.18);
          root.add(mullion);
        }

        // Minimalist rooftop fascia & thin floating parapet trim
        const parapetTrim = new THREE.Mesh(
          new THREE.BoxGeometry(3.96, 0.14, 2.56),
          claySoftMat,
        );
        parapetTrim.position.set(-0.2, 2.04, -0.1);
        parapetTrim.castShadow = true;
        root.add(parapetTrim);

        // Illuminated sleek storefront wordmark bar
        const fasciaBar = new THREE.Mesh(
          new THREE.BoxGeometry(1.4, 0.14, 0.05),
          darkAnodizedMat,
        );
        fasciaBar.position.set(-0.62, 1.84, 1.15);
        root.add(fasciaBar);

        const fasciaGlow = new THREE.Mesh(
          new THREE.PlaneGeometry(1.22, 0.06),
          windowMat,
        );
        fasciaGlow.position.set(-0.62, 1.84, 1.18);
        root.add(fasciaGlow);

        interiorLight.position.set(-0.6, 1.05, 1.55);
        root.add(interiorLight);

        // 3. Modern Commercial Roof Solar Pergola Array
        buildModernSolarArray(root, pCount, 3.15, 1.8, 0.22, -0.2, 2.22, -0.1);

        // 4. Side Utility Alcove (Commercial Inverter + Stacked LiFePO4 Battery Rack)
        const invBox = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, 0.56, 0.44),
          cabinetMat,
        );
        invBox.position.set(1.84, 1.12, 0.24);
        invBox.castShadow = true;
        tagSubsystem(invBox, 'inverter');
        root.add(invBox);

        const invLed = new THREE.Mesh(
          new THREE.BoxGeometry(0.02, 0.036, 0.28),
          inverterLedMat,
        );
        invLed.position.set(1.955, 0.98, 0.24);
        root.add(invLed);

        const visualBats = Math.min(4, Math.max(1, batCount));
        for (let b = 0; b < visualBats; b++) {
          const batPack = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 0.17, 0.48),
            cabinetMat,
          );
          batPack.position.set(1.84, 0.22 + b * 0.19, 0.24);
          batPack.castShadow = true;
          tagSubsystem(batPack, 'battery');
          root.add(batPack);

          const batStrip = new THREE.Mesh(
            new THREE.BoxGeometry(0.02, 0.02, 0.32),
            inverterLedMat,
          );
          batStrip.position.set(1.965, 0.22 + b * 0.19, 0.24);
          root.add(batStrip);
        }

        // Power Flow Curves (Modern Store)
        pvCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(1.1, 2.15, 0.24),
          new THREE.Vector3(1.84, 2.08, 0.24),
          new THREE.Vector3(1.84, 1.44, 0.24),
        ]);
        batCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(1.9, 0.86, 0.38),
          new THREE.Vector3(1.9, 0.58, 0.38),
          new THREE.Vector3(1.9, 0.32, 0.38),
        ]);
        loadCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(1.84, 1.12, 0.48),
          new THREE.Vector3(1.84, 1.12, 1.15),
          new THREE.Vector3(0.6, 1.05, 1.18),
        ]);
      }

      const pvTube = new THREE.Mesh(
        new THREE.TubeGeometry(pvCurve, 24, 0.022, 8, false),
        pvTubeMat,
      );
      const batTube = new THREE.Mesh(
        new THREE.TubeGeometry(batCurve, 16, 0.022, 8, false),
        batTubeMat,
      );
      const loadTube = new THREE.Mesh(
        new THREE.TubeGeometry(loadCurve, 20, 0.022, 8, false),
        loadTubeMat,
      );
      root.add(pvTube, batTube, loadTube);

      activeConduits = {
        pvCurve,
        batCurve,
        loadCurve,
        pvTubeMat,
        batTubeMat,
        loadTubeMat,
        windowMat,
        inverterLedMat,
        interiorLight,
        pvPulses: createPulsePool('#fbbf24', 4),
        batPulses: createPulsePool('#10b981', 3),
        loadPulses: createPulsePool('#38bdf8', 4),
      };
    }

    rebuildDynamicPartsRef.current = buildClayModel;
    buildClayModel();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let lastRaycastMs = 0;

    function onPointerMove(e: PointerEvent) {
      const now = performance.now();
      if (now - lastRaycastMs < 55) return;
      lastRaycastMs = now;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    }

    function onPointerLeave() {
      renderer.domElement.style.cursor = 'grab';
    }

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const updateResponsiveScale = (w: number) => {
      const mobileScale = w < 540 ? 0.72 : 1;
      stageGroup.scale.setScalar(mobileScale);
      contactPlane.scale.setScalar(mobileScale);
    };
    updateResponsiveScale(width);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 260);
        const h = Math.max(entry.contentRect.height, 180);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        updateResponsiveScale(w);
      }
    });
    resizeObserver.observe(container);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    let dayFactor = propsRef.current.flowMode === 'day' ? 1 : 0;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      const targetDay = propsRef.current.flowMode === 'day' ? 1 : 0;
      dayFactor = THREE.MathUtils.damp(dayFactor, targetDay, 5.0, delta);

      _tmpColor.copy(bgNightColor).lerp(bgDayColor, dayFactor);
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(_tmpColor);
      }
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(_tmpColor);
      }

      keyLight.intensity = THREE.MathUtils.lerp(0.65, 2.05, dayFactor);
      keyLight.color.setRGB(
        THREE.MathUtils.lerp(0.72, 1.0, dayFactor),
        THREE.MathUtils.lerp(0.8, 0.97, dayFactor),
        THREE.MathUtils.lerp(0.96, 0.93, dayFactor),
      );
      hemiLight.intensity = THREE.MathUtils.lerp(0.45, 0.95, dayFactor);

      stageGroup.rotation.y = Math.sin(elapsed * 0.24) * 0.13;

      if (activeConduits) {
        const isDay = dayFactor > 0.5;
        const pvStrength = dayFactor;
        const nightStrength = 1 - dayFactor;

        activeConduits.windowMat.emissiveIntensity = THREE.MathUtils.lerp(
          1.45,
          0.36,
          dayFactor,
        );
        activeConduits.interiorLight.intensity = THREE.MathUtils.lerp(
          3.0,
          0.85,
          dayFactor,
        );

        activeConduits.pvTubeMat.emissiveIntensity = 0.15 + pvStrength * 0.85;
        activeConduits.batTubeMat.emissiveIntensity = 0.55 + (isDay ? 0.3 : 0.5);
        activeConduits.batTubeMat.color.setRGB(
          0.06,
          THREE.MathUtils.lerp(0.68, 0.72, dayFactor),
          THREE.MathUtils.lerp(0.92, 0.5, dayFactor),
        );
        activeConduits.batTubeMat.emissive.copy(activeConduits.batTubeMat.color);
        activeConduits.loadTubeMat.emissiveIntensity = 0.55 + nightStrength * 0.4;

        activeConduits.pvPulses.forEach((pulse, idx) => {
          pulse.visible = dayFactor > 0.12;
          if (pulse.visible) {
            const t = (elapsed * 0.55 + idx / activeConduits!.pvPulses.length) % 1;
            activeConduits!.pvCurve.getPointAt(t, _vec3);
            pulse.position.copy(_vec3);
            pulse.scale.setScalar(0.75 + dayFactor * 0.35);
          }
        });

        activeConduits.batPulses.forEach((pulse, idx) => {
          const rawT = (elapsed * 0.52 + idx / activeConduits!.batPulses.length) % 1;
          const t = isDay ? rawT : 1 - rawT;
          activeConduits!.batCurve.getPointAt(t, _vec3);
          pulse.position.copy(_vec3);
          const mat = pulse.material as THREE.MeshBasicMaterial;
          mat.color.copy(activeConduits!.batTubeMat.color);
        });

        activeConduits.loadPulses.forEach((pulse, idx) => {
          const t = (elapsed * 0.62 + idx / activeConduits!.loadPulses.length) % 1;
          activeConduits!.loadCurve.getPointAt(t, _vec3);
          pulse.position.copy(_vec3);
        });
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      controls.dispose();
      disposeStageGroup();
      contactPlaneGeo.dispose();
      contactPlaneMat.dispose();
      shadowFloorGeo.dispose();
      shadowFloorMat.dispose();
      shadowTex.dispose();
      panelTex.dispose();
      clayPureMat.dispose();
      claySoftMat.dispose();
      clayPlinthMat.dispose();
      frameMetalMat.dispose();
      darkAnodizedMat.dispose();
      solarCellMat.dispose();
      cabinetMat.dispose();
      glassOuterMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full max-w-[780px] mx-auto select-none">
      {/* 3D Clay Viewport */}
      <div className="relative w-full h-[180px] sm:h-[275px] md:h-[320px] overflow-hidden rounded-[20px]">
        {webglUnavailable ? (
          <div className="w-full h-full flex flex-col items-center justify-center bg-[#fafafa] border border-black/[0.06] rounded-[20px] px-6 text-center">
            <p className="font-serif text-2xl text-[#111111]">
              {buildingType === 'house' ? 'Modern Clay Residence' : 'Modern Clay Store'}
            </p>
            <p className="text-sm text-[#666666] mt-1">
              {panelCount} × 580W Array · {inverterKw.toFixed(1)} kW Inverter ·{' '}
              {actualBatteryKwh.toFixed(1)} kWh LiFePO₄
            </p>
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full" />
        )}
      </div>
    </div>
  );
};
