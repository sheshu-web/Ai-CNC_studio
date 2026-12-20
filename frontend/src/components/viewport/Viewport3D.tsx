import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Maximize2, RotateCw } from "lucide-react";
import type { CadMeshPayload, Project, ToolpathSegment } from "../../types/cnc";

export type ViewportMode = "stock" | "cad" | "simulation" | "backplot";
export type DisplayMode = "solid_edges" | "solid" | "wireframe" | "xray";
export type ToolMode = "inspect" | "distance" | "angle" | "probe";
export type SectionAxis = "x" | "y" | "z";
export type FinishPreset = "auto" | "aluminium" | "steel" | "brass" | "copper" | "anodized";

export interface MeasurementRecord {
  id: string;
  kind: "distance" | "angle" | "probe";
  pointsCad: Array<[number, number, number]>;
  label: string;
  detail: string;
}

export interface ViewportAdvancedOptions {
  displayMode: DisplayMode;
  finishPreset: FinishPreset;
  toolMode: ToolMode;
  sectionEnabled: boolean;
  sectionAxis: SectionAxis;
  sectionFlip: boolean;
  sectionRatio: number;
  showEdges: boolean;
  showGrid: boolean;
  showAxes: boolean;
  showBbox: boolean;
  showCallouts: boolean;
  selectedFeatureId: string | null;
  onSelectFeature?: (id: string | null) => void;
  measurements: MeasurementRecord[];
  onAddMeasurement?: (m: MeasurementRecord) => void;
}

interface Viewport3DProps {
  project: Project;
  cadData: CadMeshPayload | null;
  cadLoading?: boolean;
  mode: ViewportMode;
  /** Simulation current tool position in backend coordinates & segment index */
  simToolPos?: [number, number, number];
  simSegIdx?: number;
  /** Backplot highlighted segment index (Step 4 cursor line) */
  highlightSegIdx?: number;
  /** Live preview override for stock dimensions in Step 1 */
  stockOverride?: {
    stock_x: number;
    stock_y: number;
    stock_z: number;
    stock_diameter?: number | null;
  };
  advanced?: Partial<ViewportAdvancedOptions>;
  emptyMessage?: string;
}

const FINISH_MATERIALS: Record<Exclude<FinishPreset, "auto">, { color: string; metalness: number; roughness: number }> = {
  aluminium: { color: "#C5D0DC", metalness: 0.78, roughness: 0.24 },
  steel: { color: "#8894A2", metalness: 0.84, roughness: 0.3 },
  brass: { color: "#C9A55A", metalness: 0.85, roughness: 0.25 },
  copper: { color: "#C87D55", metalness: 0.86, roughness: 0.24 },
  anodized: { color: "#2A3442", metalness: 0.55, roughness: 0.42 },
};

export const Viewport3D: React.FC<Viewport3DProps> = ({
  project,
  cadData,
  cadLoading = false,
  mode,
  simToolPos,
  simSegIdx = 0,
  highlightSegIdx,
  stockOverride,
  advanced,
  emptyMessage,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sceneGroupRef = useRef<THREE.Group | null>(null);
  const toolGroupRef = useRef<THREE.Group | null>(null);
  const spindleBitRef = useRef<THREE.Mesh | null>(null);
  const highlightMarkerRef = useRef<THREE.Mesh | null>(null);
  const snapRingRef = useRef<THREE.Mesh | null>(null);
  const stockCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stockDispTexRef = useRef<THREE.CanvasTexture | null>(null);
  const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, -1, 0), 99999));

  const [autoRotate, setAutoRotate] = useState(false);
  const [pendingPts, setPendingPts] = useState<Array<[number, number, number]>>([]);
  const [hoverText, setHoverText] = useState<string | null>(null);

  const isLathe = project.machine_config.machine_type === "lathe";
  const displayMode = advanced?.displayMode ?? "solid_edges";
  const finishPreset = advanced?.finishPreset ?? "auto";
  const toolMode = advanced?.toolMode ?? "inspect";
  const sectionEnabled = advanced?.sectionEnabled ?? false;
  const sectionAxis = advanced?.sectionAxis ?? "z";
  const sectionFlip = advanced?.sectionFlip ?? false;
  const sectionRatio = advanced?.sectionRatio ?? 0.55;
  const showEdges = advanced?.showEdges ?? true;
  const showGrid = advanced?.showGrid ?? true;
  const showAxes = advanced?.showAxes ?? false;
  const showBbox = advanced?.showBbox ?? false;
  const selectedFeatureId = advanced?.selectedFeatureId ?? null;
  const measurements = advanced?.measurements ?? [];

  const toolModeRef = useRef(toolMode);
  toolModeRef.current = toolMode;
  const cadDataRef = useRef(cadData);
  cadDataRef.current = cadData;
  const pendingPtsRef = useRef(pendingPts);
  pendingPtsRef.current = pendingPts;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const isLatheRef = useRef(isLathe);
  isLatheRef.current = isLathe;

  // Map CAD coordinates -> Three.js coordinates
  // For Lathe: CAD X (0..L) maps to Three X (0..-L) so Z0 free end is on the right and chuck is on the left.
  // For Mill/Router: CAD (X, Y, Z_up) -> Three (X, Z_up, -Y).
  const cadToThree = useCallback(
    (p: [number, number, number]) =>
      isLatheRef.current
        ? new THREE.Vector3(-p[0], p[2], p[1])
        : new THREE.Vector3(p[0], p[2], -p[1]),
    [],
  );

  const threeToCad = useCallback(
    (v: THREE.Vector3): [number, number, number] =>
      isLatheRef.current
        ? [Number((-v.x).toFixed(2)), Number(v.z.toFixed(2)), Number(v.y.toFixed(2))]
        : [Number(v.x.toFixed(2)), Number((-v.z).toFixed(2)), Number(v.y.toFixed(2))],
    [],
  );

  const toolpathSegToThree = useCallback(
    (pt: [number, number, number]): [number, number, number] => {
      if (isLatheRef.current) {
        // Backend lathe segments are [X_radial, 0, Z_axial] with Z_axial <= 0.
        // Map Z_axial -> Three X, X_radial -> Three Y, 0 -> Three Z.
        return [pt[2], pt[0], 0];
      }
      return [pt[0], pt[2], -pt[1]];
    },
    [],
  );

  const latheLength = useMemo(() => {
    const stepsLen = (project.dimensions.steps || []).reduce((acc, s) => acc + s.length, 0);
    const sz = stockOverride?.stock_z ?? project.machine_config.machining.stock_z;
    const sx = stockOverride?.stock_x ?? project.machine_config.machining.stock_x;
    return Math.max(
      stepsLen || 0,
      project.dimensions.length_x || 0,
      sz > 30 ? sz : sx,
      120,
    );
  }, [project, stockOverride]);

  const latheDiameter = useMemo(() => {
    const maxStepD = Math.max(...(project.dimensions.steps || []).map((s) => s.diameter), 0);
    return (
      stockOverride?.stock_diameter ??
      project.machine_config.machining.stock_diameter ??
      project.dimensions.diameter ??
      (maxStepD > 0 ? maxStepD + 4 : 52)
    );
  }, [project, stockOverride]);

  const fitCamera = useCallback(() => {
    const cam = cameraRef.current;
    const ctrls = controlsRef.current;
    if (!cam || !ctrls) return;

    if (isLathe) {
      const L = latheLength;
      const D = latheDiameter;
      const diag = Math.max(80, Math.hypot(L, D));
      ctrls.target.set(-L * 0.48, 0, 0);
      cam.position.set(-L * 0.12, diag * 0.52, diag * 0.92);
      ctrls.update();
      return;
    }

    const bb = cadDataRef.current?.bounding_box;
    const sx = bb?.size?.[0] ?? stockOverride?.stock_x ?? project.machine_config.machining.stock_x ?? 160;
    const sy = bb?.size?.[1] ?? stockOverride?.stock_y ?? project.machine_config.machining.stock_y ?? 100;
    const sz = bb?.size?.[2] ?? stockOverride?.stock_z ?? project.machine_config.machining.stock_z ?? 20;
    const mx = bb?.min?.[0] ?? 0;
    const my = bb?.min?.[1] ?? 0;
    const mz = bb?.min?.[2] ?? 0;

    const diag = Math.max(60, Math.sqrt(sx * sx + sy * sy + sz * sz));
    const dist = diag * 1.45;
    const target = new THREE.Vector3(mx + sx / 2, mz + sz / 2, -(my + sy / 2));
    ctrls.target.copy(target);
    cam.position.set(target.x + dist * 0.62, target.y + dist * 0.56, target.z + dist * 0.62);
    ctrls.update();
  }, [isLathe, latheLength, latheDiameter, stockOverride, project.machine_config.machining]);

  // Initialize Three.js WebGL Viewport once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0B0F16");

    const w = container.clientWidth || 720;
    const h = container.clientHeight || 480;
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.5, 6000);
    camera.position.set(160, 120, 200);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight("#c8d8ea", 0.9));
    const keyLight = new THREE.DirectionalLight("#ffffff", 1.35);
    keyLight.position.set(250, 380, 260);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight("#4285F4", 0.55);
    fillLight.position.set(-220, 160, -200);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight("#26C6DA", 0.35);
    rimLight.position.set(0, -180, -240);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(600, 30, "#26C6DA", "#1B2430");
    grid.name = "ref_grid";
    grid.position.set(0, -0.05, 0);
    (grid.material as THREE.Material).opacity = 0.25;
    (grid.material as THREE.Material).transparent = true;
    scene.add(grid);

    const axesHelper = new THREE.AxesHelper(60);
    axesHelper.name = "axes_helper";
    axesHelper.visible = false;
    scene.add(axesHelper);

    const sceneGroup = new THREE.Group();
    sceneGroupRef.current = sceneGroup;
    scene.add(sceneGroup);

    const snapRing = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 2.5, 24),
      new THREE.MeshBasicMaterial({ color: "#26C6DA", side: THREE.DoubleSide, depthTest: false }),
    );
    snapRing.visible = false;
    snapRingRef.current = snapRing;
    scene.add(snapRing);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const getHit = (ev: PointerEvent) => {
      if (!sceneGroupRef.current) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const solids = sceneGroupRef.current.children.filter((c) => c.name === "cad_solid");
      const hits = raycaster.intersectObjects(solids, true);
      if (hits.length === 0) return null;
      return threeToCad(hits[0].point);
    };

    const onMove = (ev: PointerEvent) => {
      const pt = getHit(ev);
      if (!pt) {
        setHoverText(null);
        if (snapRingRef.current) snapRingRef.current.visible = false;
        return;
      }
      setHoverText(
        isLatheRef.current
          ? `Length ${pt[0].toFixed(1)} · Radius ${Math.hypot(pt[1], pt[2]).toFixed(1)} ${project.units}`
          : `X ${pt[0].toFixed(1)} · Y ${pt[1].toFixed(1)} · Z ${pt[2].toFixed(1)} ${project.units}`,
      );
      if (snapRingRef.current) {
        snapRingRef.current.visible = toolModeRef.current !== "inspect";
        snapRingRef.current.position.copy(cadToThree(pt));
        snapRingRef.current.quaternion.copy(camera.quaternion);
      }
    };

    const onDown = (ev: PointerEvent) => {
      downPos = { x: ev.clientX, y: ev.clientY };
    };

    const onUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y) > 5) return;
      const pt = getHit(ev);
      if (!pt) return;
      const tm = toolModeRef.current;

      if (tm === "inspect") {
        const tree = cadDataRef.current?.feature_tree ?? [];
        let bestFeat: string | null = null;
        let bestDist = Infinity;
        for (const f of tree) {
          if (f.center) {
            const d = Math.hypot(f.center[0] - pt[0], f.center[1] - pt[1], f.center[2] - pt[2]);
            if (d < (f.diameter ?? 25) * 0.9 && d < bestDist) {
              bestDist = d;
              bestFeat = f.id;
            }
          }
        }
        advanced?.onSelectFeature?.(bestFeat);
        return;
      }

      if (tm === "probe" && advanced?.onAddMeasurement) {
        const r = Math.hypot(pt[1], pt[2]);
        advanced.onAddMeasurement({
          id: `m-${Date.now()}`,
          kind: "probe",
          pointsCad: [pt],
          label: isLatheRef.current ? `Ø${(r * 2).toFixed(2)} mm` : `Z = ${pt[2].toFixed(2)} mm`,
          detail: `(${pt[0].toFixed(1)}, ${pt[1].toFixed(1)}, ${pt[2].toFixed(1)})`,
        });
        return;
      }

      if (tm === "distance" && advanced?.onAddMeasurement) {
        const cur = pendingPtsRef.current;
        if (cur.length === 0) {
          setPendingPts([pt]);
        } else {
          const p0 = cur[0];
          const dist = Math.hypot(pt[0] - p0[0], pt[1] - p0[1], pt[2] - p0[2]);
          advanced.onAddMeasurement({
            id: `m-${Date.now()}`,
            kind: "distance",
            pointsCad: [p0, pt],
            label: `${dist.toFixed(2)} mm`,
            detail: `From (${p0[0].toFixed(1)}, ${p0[1].toFixed(1)}) to (${pt[0].toFixed(1)}, ${pt[1].toFixed(1)})`,
          });
          setPendingPts([]);
        }
        return;
      }

      if (tm === "angle" && advanced?.onAddMeasurement) {
        const cur = pendingPtsRef.current;
        if (cur.length < 2) {
          setPendingPts([...cur, pt]);
        } else {
          const [a, b] = cur;
          const v1 = new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]).normalize();
          const v2 = new THREE.Vector3(pt[0] - b[0], pt[1] - b[1], pt[2] - b[2]).normalize();
          const ang = (Math.acos(Math.max(-1, Math.min(1, v1.dot(v2)))) * 180) / Math.PI;
          advanced.onAddMeasurement({
            id: `m-${Date.now()}`,
            kind: "angle",
            pointsCad: [a, b, pt],
            label: `${ang.toFixed(1)}°`,
            detail: `Angle at (${b[0].toFixed(1)}, ${b[1].toFixed(1)}, ${b[2].toFixed(1)})`,
          });
          setPendingPts([]);
        }
      }
    };

    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    const ro = new ResizeObserver(() => {
      const nw = container.clientWidth;
      const nh = container.clientHeight;
      if (nw > 0 && nh > 0) {
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      }
    });
    ro.observe(container);

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      if (spindleBitRef.current) {
        spindleBitRef.current.rotation.y += 0.3;
      }
      controls.autoRotate = autoRotateRef.current;
      controls.autoRotateSpeed = 1.5;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      renderer.dispose();
    };
  }, [cadToThree, threeToCad]);

  // Build scene contents whenever project, mode, cadData, or display options change
  useEffect(() => {
    const group = sceneGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) group.remove(group.children[0]);
    toolGroupRef.current = null;
    spindleBitRef.current = null;
    highlightMarkerRef.current = null;
    stockCanvasRef.current = null;
    stockDispTexRef.current = null;

    const parent = group.parent;
    if (parent) {
      const gr = parent.getObjectByName("ref_grid");
      if (gr) {
        gr.visible = showGrid;
        gr.position.y = isLathe ? -latheDiameter * 0.75 : -0.05;
      }
      const ax = parent.getObjectByName("axes_helper");
      if (ax) ax.visible = showAxes;
    }

    const sx = stockOverride?.stock_x ?? project.machine_config.machining.stock_x ?? 160;
    const sy = stockOverride?.stock_y ?? project.machine_config.machining.stock_y ?? 100;
    const sz = stockOverride?.stock_z ?? project.machine_config.machining.stock_z ?? 14;

    // 1. Stock visualization (shown in "stock" and "simulation" modes)
    if (mode === "stock" || mode === "simulation") {
      if (isLathe) {
        const L = latheLength;
        const R = latheDiameter / 2;
        const cylGeo = new THREE.CylinderGeometry(R, R, L, 48);
        cylGeo.rotateZ(Math.PI / 2);
        const cylMat = new THREE.MeshStandardMaterial({
          color: "#7F8EA0",
          metalness: 0.75,
          roughness: 0.3,
          transparent: true,
          opacity: mode === "stock" ? 0.52 : 0.32,
        });
        const cyl = new THREE.Mesh(cylGeo, cylMat);
        cyl.position.set(-L / 2, 0, 0);
        group.add(cyl);

        // Lathe Chuck indicator on the left (-L)
        const chuckGeo = new THREE.CylinderGeometry(R * 1.45, R * 1.45, 22, 32);
        chuckGeo.rotateZ(Math.PI / 2);
        const chuck = new THREE.Mesh(
          chuckGeo,
          new THREE.MeshStandardMaterial({ color: "#283240", metalness: 0.85, roughness: 0.38 }),
        );
        chuck.position.set(-L - 11, 0, 0);
        group.add(chuck);

        // Chuck jaws (3 jaws at 120°)
        for (let j = 0; j < 3; j++) {
          const ang = (j * 2 * Math.PI) / 3;
          const jaw = new THREE.Mesh(
            new THREE.BoxGeometry(10, R * 0.55, 8),
            new THREE.MeshStandardMaterial({ color: "#4A586B", metalness: 0.8, roughness: 0.35 }),
          );
          jaw.position.set(-L - 2, Math.cos(ang) * (R * 1.15), Math.sin(ang) * (R * 1.15));
          jaw.rotation.x = ang;
          group.add(jaw);
        }
      } else {
        if (mode === "stock") {
          const boxGeo = new THREE.BoxGeometry(sx, sz, sy);
          const boxMat = new THREE.MeshStandardMaterial({
            color: "#7F8EA0",
            metalness: 0.65,
            roughness: 0.38,
            transparent: true,
            opacity: 0.45,
          });
          const stockMesh = new THREE.Mesh(boxGeo, boxMat);
          stockMesh.position.set(sx / 2, sz / 2, -sy / 2);
          group.add(stockMesh);

          const edgesGeo = new THREE.EdgesGeometry(boxGeo);
          const edgesLine = new THREE.LineSegments(
            edgesGeo,
            new THREE.LineBasicMaterial({ color: "#26C6DA", transparent: true, opacity: 0.7 }),
          );
          edgesLine.position.copy(stockMesh.position);
          group.add(edgesLine);
        } else {
          // Milling/Router Simulation progressive stock
          const sideGeo = new THREE.BoxGeometry(sx, sz, sy);
          const sideMesh = new THREE.Mesh(
            sideGeo,
            new THREE.MeshStandardMaterial({ color: "#64748B", metalness: 0.65, roughness: 0.4, transparent: true, opacity: 0.32 }),
          );
          sideMesh.position.set(sx / 2, -sz / 2, -sy / 2);
          group.add(sideMesh);

          const canvas = document.createElement("canvas");
          canvas.width = 256;
          canvas.height = 256;
          stockCanvasRef.current = canvas;
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, 256, 256);

          const dispTex = new THREE.CanvasTexture(canvas);
          stockDispTexRef.current = dispTex;
          const topGeo = new THREE.PlaneGeometry(sx, sy, 96, 96);
          topGeo.rotateX(-Math.PI / 2);
          const topPlane = new THREE.Mesh(
            topGeo,
            new THREE.MeshStandardMaterial({
              color: "#A8B5C4",
              metalness: 0.75,
              roughness: 0.28,
              displacementMap: dispTex,
              displacementScale: sz,
            }),
          );
          topPlane.position.set(sx / 2, -sz, -sy / 2);
          group.add(topPlane);
        }
      }
    }

    // 2. Real Open CASCADE CAD Solid (shown in "cad", "stock" inner ghost, and lathe "simulation" inner target)
    if (cadData?.status === "valid" && cadData.vertices && cadData.indices) {
      const rawV = cadData.vertices;
      const rawN = cadData.normals ?? [];
      const transV = new Float32Array(rawV.length);
      const transN = new Float32Array(rawN.length);

      for (let i = 0; i < rawV.length; i += 3) {
        if (isLathe) {
          transV[i] = -rawV[i];
          transV[i + 1] = rawV[i + 2];
          transV[i + 2] = rawV[i + 1];
          if (rawN.length > i + 2) {
            transN[i] = -rawN[i];
            transN[i + 1] = rawN[i + 2];
            transN[i + 2] = rawN[i + 1];
          }
        } else {
          transV[i] = rawV[i];
          transV[i + 1] = rawV[i + 2];
          transV[i + 2] = -rawV[i + 1];
          if (rawN.length > i + 2) {
            transN[i] = rawN[i];
            transN[i + 1] = rawN[i + 2];
            transN[i + 2] = -rawN[i + 1];
          }
        }
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.BufferAttribute(transV, 3));
      if (transN.length === transV.length) {
        geom.setAttribute("normal", new THREE.BufferAttribute(transN, 3));
      } else {
        geom.computeVertexNormals();
      }
      if (isLathe) {
        // Flip triangle winding when mirroring CAD X -> -X so front faces stay outward
        const flipped = new Array<number>(cadData.indices.length);
        for (let i = 0; i < cadData.indices.length; i += 3) {
          flipped[i] = cadData.indices[i];
          flipped[i + 1] = cadData.indices[i + 2];
          flipped[i + 2] = cadData.indices[i + 1];
        }
        geom.setIndex(flipped);
      } else {
        geom.setIndex(cadData.indices);
      }

      // Section clipping (Step 2 advanced)
      const bb = cadData.bounding_box;
      if (mode === "cad" && sectionEnabled && bb) {
        const axisMin = sectionAxis === "x" ? bb.min[0] : sectionAxis === "y" ? bb.min[1] : bb.min[2];
        const axisMax = sectionAxis === "x" ? bb.max[0] : sectionAxis === "y" ? bb.max[1] : bb.max[2];
        const cutVal = axisMin + (axisMax - axisMin) * sectionRatio;
        const sign = sectionFlip ? 1 : -1;
        if (sectionAxis === "x") clipPlaneRef.current.set(new THREE.Vector3(isLathe ? -sign : sign, 0, 0), -sign * cutVal);
        else if (sectionAxis === "y") clipPlaneRef.current.set(new THREE.Vector3(0, 0, isLathe ? sign : -sign), -sign * cutVal);
        else clipPlaneRef.current.set(new THREE.Vector3(0, sign, 0), -sign * cutVal);
      } else {
        clipPlaneRef.current.set(new THREE.Vector3(0, -1, 0), 99999);
      }

      const finish =
        finishPreset === "auto"
          ? { color: cadData.material_color || "#B8C4D0", metalness: 0.72, roughness: 0.28 }
          : FINISH_MATERIALS[finishPreset];

      const isGhost = mode === "stock" || (mode === "simulation" && isLathe);
      const isXray = mode === "cad" && displayMode === "xray";

      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(isXray ? "#26C6DA" : finish.color),
        metalness: isXray ? 0.2 : finish.metalness,
        roughness: isXray ? 0.45 : finish.roughness,
        wireframe: mode === "cad" && displayMode === "wireframe",
        transparent: isGhost || isXray,
        opacity: isGhost ? (mode === "simulation" ? 0.72 : 0.35) : isXray ? 0.34 : 1.0,
        side: THREE.DoubleSide,
        clippingPlanes: mode === "cad" && sectionEnabled ? [clipPlaneRef.current] : [],
        depthWrite: !(isGhost || isXray),
      });

      if (mode === "cad" || isGhost) {
        const solidMesh = new THREE.Mesh(geom, mat);
        solidMesh.name = "cad_solid";
        group.add(solidMesh);
      }

      if (
        (mode === "cad" && showEdges && (displayMode === "solid_edges" || displayMode === "xray")) ||
        isGhost
      ) {
        if (cadData.edges && cadData.edges.length >= 6) {
          const rawE = cadData.edges;
          const transE = new Float32Array(rawE.length);
          for (let i = 0; i < rawE.length; i += 3) {
            if (isLathe) {
              transE[i] = -rawE[i];
              transE[i + 1] = rawE[i + 2];
              transE[i + 2] = rawE[i + 1];
            } else {
              transE[i] = rawE[i];
              transE[i + 1] = rawE[i + 2];
              transE[i + 2] = -rawE[i + 1];
            }
          }
          const eGeo = new THREE.BufferGeometry();
          eGeo.setAttribute("position", new THREE.BufferAttribute(transE, 3));
          group.add(
            new THREE.LineSegments(
              eGeo,
              new THREE.LineBasicMaterial({
                color: "#26C6DA",
                transparent: true,
                opacity: isGhost ? 0.35 : 0.55,
                clippingPlanes: mode === "cad" && sectionEnabled ? [clipPlaneRef.current] : [],
              }),
            ),
          );
        }
      }

      if (mode === "cad" && showBbox && bb) {
        const p1 = cadToThree(bb.min);
        const p2 = cadToThree(bb.max);
        const box3 = new THREE.Box3(
          new THREE.Vector3(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.min(p1.z, p2.z)),
          new THREE.Vector3(Math.max(p1.x, p2.x), Math.max(p1.y, p2.y), Math.max(p1.z, p2.z)),
        );
        const bh = new THREE.Box3Helper(box3, new THREE.Color("#4285F4"));
        (bh.material as THREE.Material).opacity = 0.4;
        (bh.material as THREE.Material).transparent = true;
        group.add(bh);
      }

      if (mode === "cad" && selectedFeatureId) {
        const feat = cadData.feature_tree.find((f) => f.id === selectedFeatureId);
        if (feat?.center) {
          const sph = new THREE.Mesh(
            new THREE.SphereGeometry(Math.max(5, (feat.diameter ?? 16) / 2), 18, 18),
            new THREE.MeshBasicMaterial({ color: "#26C6DA", wireframe: true }),
          );
          sph.position.copy(cadToThree([feat.center[0], feat.center[1], feat.center[2]]));
          group.add(sph);
        }
      }

      if (mode === "cad") {
        const drawPts = (pts: Array<[number, number, number]>, color: string) => {
          const vecs = pts.map(cadToThree);
          vecs.forEach((v) => {
            const dot = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 12), new THREE.MeshBasicMaterial({ color }));
            dot.position.copy(v);
            group.add(dot);
          });
          if (vecs.length >= 2) {
            group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(vecs), new THREE.LineBasicMaterial({ color })));
          }
        };
        measurements.forEach((m) => drawPts(m.pointsCad, "#26C6DA"));
        if (pendingPts.length > 0) drawPts(pendingPts, "#F59E0B");
      }
    }

    // 3. Toolpath Segments + Tool / Marker (shown in "simulation" and "backplot" modes)
    if (mode === "simulation" || mode === "backplot") {
      const segs: ToolpathSegment[] = project.toolpath_result?.segments ?? [];
      const buckets: Record<string, number[]> = { rapid: [], cut: [], plunge: [], retract: [] };
      segs.forEach((s) => {
        const a = toolpathSegToThree(s.start as [number, number, number]);
        const b = toolpathSegToThree(s.end as [number, number, number]);
        buckets[s.move_type]?.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      });

      const colorMap: Record<string, string> = {
        rapid: "#F59E0B",
        cut: "#26C6DA",
        plunge: "#8B5CF6",
        retract: "#10B981",
      };
      Object.entries(buckets).forEach(([k, pts]) => {
        if (pts.length < 6) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
        group.add(
          new THREE.LineSegments(
            g,
            new THREE.LineBasicMaterial({
              color: colorMap[k],
              transparent: true,
              opacity: k === "rapid" ? 0.5 : 0.95,
            }),
          ),
        );
      });

      if (mode === "simulation") {
        const toolGroup = new THREE.Group();
        if (isLathe) {
          // Lathe turning insert tip at (0,0,0) pointing down at the spinning bar
          const tip = new THREE.Mesh(
            new THREE.ConeGeometry(3.2, 8, 4),
            new THREE.MeshStandardMaterial({ color: "#F59E0B", metalness: 0.7, roughness: 0.25 }),
          );
          tip.rotation.x = Math.PI;
          tip.rotation.y = Math.PI / 4;
          tip.position.y = 4;
          toolGroup.add(tip);

          const shank = new THREE.Mesh(
            new THREE.BoxGeometry(10, 26, 10),
            new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.85, roughness: 0.3 }),
          );
          shank.position.y = 20;
          toolGroup.add(shank);
        } else {
          const td = Math.max(2, project.machine_config.tool.diameter);
          const fl = Math.max(12, project.machine_config.tool.flute_length);
          const cutter = new THREE.Mesh(
            new THREE.CylinderGeometry(td / 2, td / 2, fl, 24),
            new THREE.MeshStandardMaterial({ color: "#26C6DA", metalness: 0.85, roughness: 0.2 }),
          );
          cutter.position.y = fl / 2;
          spindleBitRef.current = cutter;
          toolGroup.add(cutter);

          const holder = new THREE.Mesh(
            new THREE.CylinderGeometry(td * 1.4, td * 0.9, 24, 24),
            new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.8, roughness: 0.35 }),
          );
          holder.position.y = fl + 12;
          toolGroup.add(holder);
        }
        group.add(toolGroup);
        toolGroupRef.current = toolGroup;
      }

      if (mode === "backplot") {
        const marker = new THREE.Mesh(
          new THREE.SphereGeometry(2.8, 16, 16),
          new THREE.MeshBasicMaterial({ color: "#FFFFFF" }),
        );
        marker.visible = false;
        group.add(marker);
        highlightMarkerRef.current = marker;
      }
    }
  }, [
    project.id,
    project.machine_config.machine_type,
    project.machine_config.machining,
    project.machine_config.tool.diameter,
    project.machine_config.tool.flute_length,
    project.toolpath_result,
    cadData,
    mode,
    isLathe,
    latheLength,
    latheDiameter,
    stockOverride,
    displayMode,
    finishPreset,
    sectionEnabled,
    sectionAxis,
    sectionFlip,
    sectionRatio,
    showEdges,
    showGrid,
    showAxes,
    showBbox,
    selectedFeatureId,
    measurements,
    pendingPts,
    cadToThree,
    toolpathSegToThree,
  ]);

  // Reframe camera when project, mode, or CAD model updates
  useEffect(() => {
    fitCamera();
  }, [project.id, mode, cadData?.triangle_count, isLathe]);

  // Update simulation tool position & progressive milling stock removal
  useEffect(() => {
    if (mode !== "simulation") return;
    const tg = toolGroupRef.current;
    if (tg && simToolPos) {
      const p = toolpathSegToThree(simToolPos);
      tg.position.set(p[0], p[1], p[2]);
    }

    const canvas = stockCanvasRef.current;
    const dispTex = stockDispTexRef.current;
    const segs = project.toolpath_result?.segments ?? [];
    if (canvas && dispTex && !isLathe) {
      const ctx = canvas.getContext("2d")!;
      const sx = project.machine_config.machining.stock_x || 166;
      const sy = project.machine_config.machining.stock_y || 106;
      const sz = project.machine_config.machining.stock_z || 14;
      const td = Math.max(2, project.machine_config.tool.diameter);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 256, 256);
      ctx.lineCap = "round";

      for (let i = 0; i <= simSegIdx && i < segs.length; i++) {
        const s = segs[i];
        if (s.move_type === "rapid" || s.move_type === "retract") continue;
        const zDepth = Math.max(0, Math.min(sz, -Math.min(s.start[2], s.end[2])));
        const gray = Math.max(0, Math.min(255, Math.round(255 * (1 - zDepth / sz))));
        ctx.strokeStyle = `rgb(${gray},${gray},${gray})`;
        ctx.lineWidth = Math.max(3, (td / sx) * 256);
        ctx.beginPath();
        ctx.moveTo((s.start[0] / sx) * 256, ((sy - s.start[1]) / sy) * 256);
        ctx.lineTo((s.end[0] / sx) * 256, ((sy - s.end[1]) / sy) * 256);
        ctx.stroke();
      }
      dispTex.needsUpdate = true;
    }
  }, [mode, simToolPos, simSegIdx, isLathe, project.toolpath_result, project.machine_config, toolpathSegToThree]);

  // Update Step 4 G-code cursor marker
  useEffect(() => {
    const marker = highlightMarkerRef.current;
    if (!marker) return;
    const seg = highlightSegIdx !== undefined ? project.toolpath_result?.segments?.[highlightSegIdx] : undefined;
    if (seg) {
      const p = toolpathSegToThree(seg.end as [number, number, number]);
      marker.visible = true;
      marker.position.set(p[0], p[1], p[2]);
    } else {
      marker.visible = false;
    }
  }, [highlightSegIdx, project.toolpath_result, toolpathSegToThree]);

  return (
    <div className="relative w-full h-full min-h-[360px] rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[#0B0F16]">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Right Floating Camera Buttons */}
      <div className="absolute top-3 right-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setAutoRotate((r) => !r)}
          className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 backdrop-blur-sm transition-colors ${
            autoRotate
              ? "bg-[#26C6DA] text-[#091017] border-[#26C6DA]"
              : "bg-[#131922]/85 border-[#2C394B] text-[#F0F5FA] hover:border-[#26C6DA]"
          }`}
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>Spin</span>
        </button>
        <button
          type="button"
          onClick={fitCamera}
          className="px-3 py-1.5 rounded-lg bg-[#131922]/85 border border-[#2C394B] hover:border-[#26C6DA] text-xs font-medium text-[#F0F5FA] flex items-center gap-1.5 backdrop-blur-sm transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5 text-[#26C6DA]" />
          <span>Reset View</span>
        </button>
      </div>

      {/* Mode-specific Legend */}
      {(mode === "simulation" || mode === "backplot") && (project.toolpath_result?.segments?.length ?? 0) > 0 && (
        <div className="absolute top-3 left-3 bg-[#131922]/90 border border-[#253041] rounded-lg px-3 py-1.5 flex flex-wrap items-center gap-3 text-xs backdrop-blur-sm">
          <span className="flex items-center gap-1.5 text-[#26C6DA]">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#26C6DA]" /> Cutting
          </span>
          <span className="flex items-center gap-1.5 text-[#F59E0B]">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" /> Fast Move
          </span>
          <span className="flex items-center gap-1.5 text-[#8B5CF6]">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#8B5CF6]" /> Plunge
          </span>
          <span className="flex items-center gap-1.5 text-emerald-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" /> Retract
          </span>
        </div>
      )}

      {/* Loading Indicator */}
      {cadLoading && (
        <div className="absolute inset-0 bg-[#0B0F16]/75 flex items-center justify-center pointer-events-none">
          <div className="px-5 py-3 rounded-xl bg-[#161E29] border border-[#26C6DA]/45 text-sm font-medium text-[#26C6DA]">
            Building 3D Model...
          </div>
        </div>
      )}

      {/* Empty / Incomplete State */}
      {!cadLoading && emptyMessage && (
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-[#161E29]/95 border border-amber-500/40 rounded-xl p-5 max-w-sm text-center space-y-1.5 shadow-xl">
            <div className="text-sm font-semibold text-amber-300">Add Part Dimensions</div>
            <p className="text-xs text-[#98A6B8]">{emptyMessage}</p>
          </div>
        </div>
      )}

      {/* Bottom Info & Mouse Hint */}
      <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="px-3 py-1.5 rounded-lg bg-[#131922]/85 border border-[#253041] text-xs text-[#98A6B8] backdrop-blur-sm">
          {hoverText ? (
            <span className="text-[#26C6DA] font-mono-tech">{hoverText}</span>
          ) : (
            <span>Drag to rotate · Right-drag to pan · Scroll to zoom</span>
          )}
        </div>

        {cadData?.status === "valid" && cadData.bounding_box && (
          <div className="px-3 py-1.5 rounded-lg bg-[#131922]/85 border border-[#253041] text-xs font-mono-tech text-[#F0F5FA] backdrop-blur-sm">
            {isLathe
              ? `Ø${Math.max(cadData.bounding_box.size[1], cadData.bounding_box.size[2]).toFixed(1)} × ${cadData.bounding_box.size[0].toFixed(1)} ${project.units}`
              : `${cadData.bounding_box.size[0]} × ${cadData.bounding_box.size[1]} × ${cadData.bounding_box.size[2]} ${project.units}`}
            {cadData.mass_grams ? ` · ${cadData.mass_grams} g` : ""}
          </div>
        )}
      </div>
    </div>
  );
};
