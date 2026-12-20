import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  Box,
  CircleDot,
  Compass,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Focus,
  Grid,
  Layers,
  Maximize2,
  MousePointer,
  PanelLeft,
  PanelRight,
  RefreshCw,
  RotateCw,
  Ruler,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Triangle,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api } from "../../api/client";
import type { CadMeshPayload, Project } from "../../types/cnc";

interface CadModelStudioProps {
  project: Project;
  onProjectUpdated: (p: Project) => void;
  notify: (title: string, detail: string, severity?: "info" | "warning" | "error" | "success") => void;
}

type CameraView = "iso" | "front" | "back" | "top" | "bottom" | "left" | "right";
type DisplayMode = "solid_edges" | "solid" | "wireframe" | "xray";
type ToolMode = "inspect" | "distance" | "angle" | "probe";
type SectionAxis = "x" | "y" | "z";
type FinishPreset = "auto" | "aluminium" | "steel" | "brass" | "copper" | "anodized";

interface MeasurementRecord {
  id: string;
  kind: "distance" | "angle" | "probe";
  pointsCad: Array<[number, number, number]>;
  label: string;
  detail: string;
}

interface ProjectedTag {
  id: string;
  x: number;
  y: number;
  text: string;
  sub?: string;
  kind: "dim" | "hole" | "measure";
}

// Convert CAD (X, Y, Z_up) <-> Three.js (X, Z_up, -Y)
const cadToThree = (p: [number, number, number]) => new THREE.Vector3(p[0], p[2], -p[1]);
const threeToCad = (v: THREE.Vector3): [number, number, number] => [
  Number(v.x.toFixed(3)),
  Number((-v.z).toFixed(3)),
  Number(v.y.toFixed(3)),
];

const FINISH_MATERIALS: Record<Exclude<FinishPreset, "auto">, { color: string; metalness: number; roughness: number }> = {
  aluminium: { color: "#C5D0DC", metalness: 0.78, roughness: 0.24 },
  steel: { color: "#8894A2", metalness: 0.84, roughness: 0.30 },
  brass: { color: "#C9A55A", metalness: 0.85, roughness: 0.25 },
  copper: { color: "#C87D55", metalness: 0.86, roughness: 0.24 },
  anodized: { color: "#2A3442", metalness: 0.55, roughness: 0.42 },
};

export const CadModelStudio: React.FC<CadModelStudioProps> = ({
  project,
  onProjectUpdated,
  notify,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);
  const overlayGroupRef = useRef<THREE.Group | null>(null);
  const sectionPlaneMeshRef = useRef<THREE.Mesh | null>(null);
  const snapRingRef = useRef<THREE.Mesh | null>(null);
  const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, -1, 0), 9999));

  // Smooth camera tween target
  const tweenRef = useRef<{
    active: boolean;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    t: number;
  } | null>(null);

  const [cadData, setCadData] = useState<CadMeshPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("solid_edges");
  const [finishPreset, setFinishPreset] = useState<FinishPreset>("auto");
  const [toolMode, setToolMode] = useState<ToolMode>("inspect");
  const [autoRotate, setAutoRotate] = useState(false);

  // Scene object visibility toggles
  const [vis, setVis] = useState({
    solid: true,
    edges: true,
    axes: true,
    grid: true,
    bbox: true,
    callouts: true,
    measurements: true,
  });

  // Multi-axis section plane
  const [sectionEnabled, setSectionEnabled] = useState(false);
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>("z");
  const [sectionFlip, setSectionFlip] = useState(false);
  const [sectionRatio, setSectionRatio] = useState(0.55);

  // Selection, cursor telemetry & measurements
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ cad: [number, number, number]; snapLabel: string | null } | null>(null);
  const [pendingMeasurePts, setPendingMeasurePts] = useState<Array<[number, number, number]>>([]);
  const [measurements, setMeasurements] = useState<MeasurementRecord[]>([]);
  const [projectedTags, setProjectedTags] = useState<ProjectedTag[]>([]);

  // Panel visibility & parametric quick-edit
  const [showTree, setShowTree] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showParamEdit, setShowParamEdit] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [paramDraft, setParamDraft] = useState({
    length_x: "",
    width_y: "",
    height_z: "",
    diameter: "",
    chamfer: "",
    radius: "",
  });

  const toolModeRef = useRef(toolMode);
  toolModeRef.current = toolMode;
  const cadDataRef = useRef(cadData);
  cadDataRef.current = cadData;
  const pendingPtsRef = useRef(pendingMeasurePts);
  pendingPtsRef.current = pendingMeasurePts;
  const measurementsRef = useRef(measurements);
  measurementsRef.current = measurements;
  const visRef = useRef(vis);
  visRef.current = vis;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  // Build snap candidates (hole centers + B-Rep edge vertices)
  const snapPointsCad = useMemo(() => {
    const pts: Array<{ pt: [number, number, number]; label: string }> = [];
    if (!cadData) return pts;
    (cadData.feature_tree || []).forEach((f) => {
      if (f.center && f.center.length === 3) {
        pts.push({ pt: [f.center[0], f.center[1], f.center[2]], label: f.type === "hole" ? "HOLE CENTER" : "FEATURE CENTER" });
      }
    });
    if (cadData.edges && cadData.edges.length >= 3) {
      const seen = new Set<string>();
      for (let i = 0; i < cadData.edges.length; i += 3) {
        const x = cadData.edges[i];
        const y = cadData.edges[i + 1];
        const z = cadData.edges[i + 2];
        const key = `${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`;
        if (!seen.has(key)) {
          seen.add(key);
          pts.push({ pt: [x, y, z], label: "EDGE VERTEX" });
          if (pts.length > 600) break;
        }
      }
    }
    return pts;
  }, [cadData]);
  const snapPointsRef = useRef(snapPointsCad);
  snapPointsRef.current = snapPointsCad;

  useEffect(() => {
    setParamDraft({
      length_x: project.dimensions.length_x != null ? String(project.dimensions.length_x) : "",
      width_y: project.dimensions.width_y != null ? String(project.dimensions.width_y) : "",
      height_z:
        (project.dimensions.material_thickness ?? project.dimensions.height_z) != null
          ? String(project.dimensions.material_thickness ?? project.dimensions.height_z)
          : "",
      diameter: project.dimensions.diameter != null ? String(project.dimensions.diameter) : "",
      chamfer: project.dimensions.chamfer != null ? String(project.dimensions.chamfer) : "",
      radius: project.dimensions.radius != null ? String(project.dimensions.radius) : "",
    });
  }, [project.id, project.dimensions]);

  const animateCameraTo = useCallback((endPos: THREE.Vector3, endTarget: THREE.Vector3) => {
    const cam = cameraRef.current;
    const ctrls = controlsRef.current;
    if (!cam || !ctrls) return;
    tweenRef.current = {
      active: true,
      startPos: cam.position.clone(),
      endPos: endPos.clone(),
      startTarget: ctrls.target.clone(),
      endTarget: endTarget.clone(),
      t: 0,
    };
  }, []);

  const setCameraPreset = useCallback(
    (preset: CameraView, sizeVec?: [number, number, number], minVec?: [number, number, number]) => {
      const bb = cadDataRef.current?.bounding_box;
      const sx = sizeVec?.[0] ?? bb?.size?.[0] ?? 160;
      const sy = sizeVec?.[1] ?? bb?.size?.[1] ?? 100;
      const sz = sizeVec?.[2] ?? bb?.size?.[2] ?? 20;
      const mx = minVec?.[0] ?? bb?.min?.[0] ?? 0;
      const my = minVec?.[1] ?? bb?.min?.[1] ?? 0;
      const mz = minVec?.[2] ?? bb?.min?.[2] ?? 0;

      const diag = Math.max(40, Math.sqrt(sx * sx + sy * sy + sz * sz));
      const dist = diag * 1.45;

      const target = cadToThree([mx + sx / 2, my + sy / 2, mz + sz / 2]);
      const endPos = target.clone();

      switch (preset) {
        case "front":
          endPos.z += dist;
          break;
        case "back":
          endPos.z -= dist;
          break;
        case "top":
          endPos.y += dist;
          endPos.z += 0.05;
          break;
        case "bottom":
          endPos.y -= dist;
          endPos.z += 0.05;
          break;
        case "left":
          endPos.x -= dist;
          break;
        case "right":
          endPos.x += dist;
          break;
        case "iso":
        default:
          endPos.set(target.x + dist * 0.62, target.y + dist * 0.55, target.z + dist * 0.62);
          break;
      }
      animateCameraTo(endPos, target);
    },
    [animateCameraTo],
  );

  const zoomStep = (factor: number) => {
    const cam = cameraRef.current;
    const ctrls = controlsRef.current;
    if (!cam || !ctrls) return;
    const dir = cam.position.clone().sub(ctrls.target);
    dir.multiplyScalar(factor);
    animateCameraTo(ctrls.target.clone().add(dir), ctrls.target.clone());
  };

  const focusFeature = (featId: string) => {
    const feat = cadData?.feature_tree.find((f) => f.id === featId);
    if (!feat) return;
    setSelectedFeatureId(featId);
    if (feat.center) {
      const target = cadToThree([feat.center[0], feat.center[1], feat.center[2]]);
      const span = Math.max(32, (feat.diameter ?? 30) * 3.2);
      animateCameraTo(
        new THREE.Vector3(target.x + span * 0.85, target.y + span * 0.8, target.z + span * 0.85),
        target,
      );
    } else if (feat.bounds && feat.bounds.length === 6) {
      const [x0, y0, z0, x1, y1, z1] = feat.bounds;
      setCameraPreset("iso", [x1 - x0, y1 - y0, z1 - z0], [x0, y0, z0]);
    }
  };

  // Load CAD mesh from Open CASCADE / Trimesh backend
  useEffect(() => {
    let active = true;
    setLoading(true);
    setPendingMeasurePts([]);
    setMeasurements([]);
    setSelectedFeatureId(null);
    api
      .getCadMesh(project.id)
      .then((res) => {
        if (active) setCadData(res);
      })
      .catch((err) => {
        if (active) notify("CAD Load Error", err.message, "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [project.id, project.dimensions, project.part_template, project.material]);

  // CAD-specific keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === "f") {
        e.preventDefault();
        setCameraPreset("iso");
      } else if (k === "1") setCameraPreset("front");
      else if (k === "2") setCameraPreset("back");
      else if (k === "3") setCameraPreset("top");
      else if (k === "4") setCameraPreset("bottom");
      else if (k === "5") setCameraPreset("left");
      else if (k === "6") setCameraPreset("right");
      else if (k === "0" || k === "7") setCameraPreset("iso");
      else if (k === "w") {
        setDisplayMode((d) =>
          d === "solid_edges" ? "solid" : d === "solid" ? "wireframe" : d === "wireframe" ? "xray" : "solid_edges",
        );
      } else if (k === "m") {
        setToolMode((m) => (m === "distance" ? "inspect" : "distance"));
        setPendingMeasurePts([]);
      } else if (k === "x") {
        setSectionEnabled((s) => !s);
      } else if (k === "escape") {
        setPendingMeasurePts([]);
        setSelectedFeatureId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setCameraPreset]);

  // Initialize Three.js WebGL Viewport
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0B0E13");

    const w = container.clientWidth || 800;
    const h = container.clientHeight || 520;
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.5, 6000);
    camera.position.set(220, 170, 220);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controlsRef.current = controls;

    // 3-point CAD studio lighting
    scene.add(new THREE.AmbientLight("#c5d6e8", 0.82));
    const keyLight = new THREE.DirectionalLight("#ffffff", 1.38);
    keyLight.position.set(260, 400, 260);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight("#4285F4", 0.58);
    fillLight.position.set(-240, 160, -200);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight("#26C6DA", 0.35);
    rimLight.position.set(0, -180, -250);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(600, 30, "#26C6DA", "#1B2430");
    grid.name = "ref_grid";
    grid.position.set(0, -0.05, 0);
    (grid.material as THREE.Material).opacity = 0.3;
    (grid.material as THREE.Material).transparent = true;
    scene.add(grid);

    const axesHelper = new THREE.AxesHelper(75);
    axesHelper.name = "axes_helper";
    scene.add(axesHelper);

    const meshGroup = new THREE.Group();
    meshGroupRef.current = meshGroup;
    scene.add(meshGroup);

    const overlayGroup = new THREE.Group();
    overlayGroupRef.current = overlayGroup;
    scene.add(overlayGroup);

    // Snap target ring in 3D space
    const snapRing = new THREE.Mesh(
      new THREE.RingGeometry(1.6, 2.7, 24),
      new THREE.MeshBasicMaterial({ color: "#26C6DA", side: THREE.DoubleSide, depthTest: false }),
    );
    snapRing.visible = false;
    snapRingRef.current = snapRing;
    scene.add(snapRing);

    // Section plane translucent frame
    const secMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshBasicMaterial({
        color: "#26C6DA",
        transparent: true,
        opacity: 0.10,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    secMesh.visible = false;
    sectionPlaneMeshRef.current = secMesh;
    scene.add(secMesh);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const getHitWithSnap = (ev: PointerEvent) => {
      if (!meshGroupRef.current) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const solidMeshes = meshGroupRef.current.children.filter((c) => c.name === "cad_solid");
      const hits = raycaster.intersectObjects(solidMeshes, true);
      if (hits.length === 0) return null;

      const hit = hits[0];
      const rawCad = threeToCad(hit.point);
      const bbSize = cadDataRef.current?.bounding_box?.size ?? [160, 100, 12];
      const snapRadius = Math.max(2.5, Math.min(8.0, Math.max(...bbSize) * 0.03));

      let chosenCad: [number, number, number] = rawCad;
      let snapLabel: string | null = null;

      if (toolModeRef.current === "distance" || toolModeRef.current === "angle" || toolModeRef.current === "probe") {
        let bestDist = snapRadius;
        for (const sp of snapPointsRef.current) {
          const d = Math.hypot(sp.pt[0] - rawCad[0], sp.pt[1] - rawCad[1], sp.pt[2] - rawCad[2]);
          if (d < bestDist) {
            bestDist = d;
            chosenCad = sp.pt;
            snapLabel = sp.label;
          }
        }
      }
      return { cad: chosenCad, normal: hit.face?.normal ? threeToCad(hit.face.normal) : null, snapLabel };
    };

    const onPointerMove = (ev: PointerEvent) => {
      const res = getHitWithSnap(ev);
      if (!res) {
        setHoverInfo(null);
        if (snapRingRef.current) snapRingRef.current.visible = false;
        return;
      }
      setHoverInfo({ cad: res.cad, snapLabel: res.snapLabel });
      if (snapRingRef.current) {
        snapRingRef.current.visible = res.snapLabel !== null || toolModeRef.current !== "inspect";
        snapRingRef.current.position.copy(cadToThree(res.cad));
        snapRingRef.current.quaternion.copy(camera.quaternion);
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 5) return;
      const res = getHitWithSnap(ev);
      if (!res) return;

      const mode = toolModeRef.current;
      const pt = res.cad;

      if (mode === "inspect") {
        // Pick nearest feature in feature_tree
        const tree = cadDataRef.current?.feature_tree ?? [];
        let bestFeat: string | null = null;
        let bestDist = Infinity;
        for (const f of tree) {
          if (f.center) {
            const d = Math.hypot(f.center[0] - pt[0], f.center[1] - pt[1], f.center[2] - pt[2]);
            const thresh = (f.diameter ?? 20) * 0.9;
            if (d < thresh && d < bestDist) {
              bestDist = d;
              bestFeat = f.id;
            }
          }
        }
        if (!bestFeat && tree.length > 0) bestFeat = tree[0].id;
        setSelectedFeatureId(bestFeat);
        return;
      }

      if (mode === "probe") {
        const tree = cadDataRef.current?.feature_tree ?? [];
        let matchedHole = tree.find(
          (f) =>
            f.type === "hole" &&
            f.center &&
            Math.hypot(f.center[0] - pt[0], f.center[1] - pt[1], f.center[2] - pt[2]) < (f.diameter ?? 15),
        );
        const label = matchedHole?.diameter
          ? `Ø${matchedHole.diameter.toFixed(2)} mm`
          : `Z = ${pt[2].toFixed(2)} mm`;
        const detail = matchedHole?.center
          ? `Center (${matchedHole.center[0].toFixed(2)}, ${matchedHole.center[1].toFixed(2)})`
          : `Pt (${pt[0].toFixed(1)}, ${pt[1].toFixed(1)}, ${pt[2].toFixed(1)})`;
        setMeasurements((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            kind: "probe",
            pointsCad: [matchedHole?.center ? [matchedHole.center[0], matchedHole.center[1], pt[2]] : pt],
            label,
            detail,
          },
        ]);
        return;
      }

      if (mode === "distance") {
        const cur = pendingPtsRef.current;
        if (cur.length === 0) {
          setPendingMeasurePts([pt]);
        } else {
          const p0 = cur[0];
          const dx = Math.abs(pt[0] - p0[0]);
          const dy = Math.abs(pt[1] - p0[1]);
          const dz = Math.abs(pt[2] - p0[2]);
          const dist = Math.hypot(dx, dy, dz);
          setMeasurements((prev) => [
            ...prev,
            {
              id: `m-${Date.now()}`,
              kind: "distance",
              pointsCad: [p0, pt],
              label: `${dist.toFixed(2)} mm`,
              detail: `ΔX ${dx.toFixed(2)} · ΔY ${dy.toFixed(2)} · ΔZ ${dz.toFixed(2)}`,
            },
          ]);
          setPendingMeasurePts([]);
        }
        return;
      }

      if (mode === "angle") {
        const cur = pendingPtsRef.current;
        if (cur.length < 2) {
          setPendingMeasurePts([...cur, pt]);
        } else {
          const [a, b] = cur;
          const v1 = new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]).normalize();
          const v2 = new THREE.Vector3(pt[0] - b[0], pt[1] - b[1], pt[2] - b[2]).normalize();
          const angDeg = (Math.acos(Math.max(-1, Math.min(1, v1.dot(v2)))) * 180) / Math.PI;
          setMeasurements((prev) => [
            ...prev,
            {
              id: `m-${Date.now()}`,
              kind: "angle",
              pointsCad: [a, b, pt],
              label: `${angDeg.toFixed(1)}°`,
              detail: `Vertex (${b[0].toFixed(1)}, ${b[1].toFixed(1)}, ${b[2].toFixed(1)})`,
            },
          ]);
          setPendingMeasurePts([]);
        }
      }
    };

    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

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

    let rafId = 0;
    const updateProjectedTags = () => {
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (!cw || !ch) return;
      const tags: ProjectedTag[] = [];

      const projectVec = (v: THREE.Vector3): [number, number] | null => {
        const p = v.clone().project(camera);
        if (p.z < -1 || p.z > 1) return null;
        return [(p.x * 0.5 + 0.5) * cw, (-p.y * 0.5 + 0.5) * ch];
      };

      const cd = cadDataRef.current;
      if (visRef.current.callouts && cd?.status === "valid" && cd.bounding_box) {
        const { min, max, size } = cd.bounding_box;
        const pX = projectVec(cadToThree([(min[0] + max[0]) / 2, min[1] - 4, min[2]]));
        const pY = projectVec(cadToThree([max[0] + 5, (min[1] + max[1]) / 2, min[2]]));
        const pZ = projectVec(cadToThree([max[0] + 4, max[1] + 4, (min[2] + max[2]) / 2]));
        if (pX) tags.push({ id: "dim-x", x: pX[0], y: pX[1], text: `X ${size[0]}`, kind: "dim" });
        if (pY) tags.push({ id: "dim-y", x: pY[0], y: pY[1], text: `Y ${size[1]}`, kind: "dim" });
        if (pZ) tags.push({ id: "dim-z", x: pZ[0], y: pZ[1], text: `Z ${size[2]}`, kind: "dim" });

        (cd.feature_tree || [])
          .filter((f) => f.type === "hole" && f.center && f.diameter)
          .slice(0, 8)
          .forEach((f) => {
            const pH = projectVec(cadToThree([f.center![0], f.center![1], max[2] + 3]));
            if (pH) tags.push({ id: `h-${f.id}`, x: pH[0], y: pH[1], text: `Ø${f.diameter!.toFixed(1)}`, kind: "hole" });
          });
      }

      if (visRef.current.measurements) {
        measurementsRef.current.forEach((m) => {
          const anchor =
            m.kind === "distance"
              ? [
                  (m.pointsCad[0][0] + m.pointsCad[1][0]) / 2,
                  (m.pointsCad[0][1] + m.pointsCad[1][1]) / 2,
                  (m.pointsCad[0][2] + m.pointsCad[1][2]) / 2,
                ]
              : m.kind === "angle"
                ? m.pointsCad[1]
                : m.pointsCad[0];
          const pM = projectVec(cadToThree(anchor as [number, number, number]));
          if (pM) tags.push({ id: m.id, x: pM[0], y: pM[1], text: m.label, sub: m.detail, kind: "measure" });
        });
      }

      setProjectedTags(tags);
    };

    let frameCounter = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);

      if (tweenRef.current?.active) {
        const tw = tweenRef.current;
        tw.t = Math.min(1, tw.t + 0.09);
        const ease = 1 - Math.pow(1 - tw.t, 3);
        camera.position.lerpVectors(tw.startPos, tw.endPos, ease);
        controls.target.lerpVectors(tw.startTarget, tw.endTarget, ease);
        if (tw.t >= 1) tw.active = false;
      }

      controls.autoRotate = autoRotateRef.current;
      controls.autoRotateSpeed = 1.6;
      controls.update();
      renderer.render(scene, camera);

      frameCounter++;
      if (frameCounter % 3 === 0) updateProjectedTags();
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // Rebuild Three.js CAD mesh + overlays when state changes
  useEffect(() => {
    const group = meshGroupRef.current;
    const overlay = overlayGroupRef.current;
    if (!group || !overlay) return;

    while (group.children.length > 0) group.remove(group.children[0]);
    while (overlay.children.length > 0) overlay.remove(overlay.children[0]);

    const parentScene = group.parent;
    if (parentScene) {
      const ax = parentScene.getObjectByName("axes_helper");
      if (ax) ax.visible = vis.axes;
      const gr = parentScene.getObjectByName("ref_grid");
      if (gr) gr.visible = vis.grid;
    }

    if (!cadData || cadData.status !== "valid" || !cadData.vertices || !cadData.indices) return;

    const rawV = cadData.vertices;
    const rawN = cadData.normals ?? [];
    const transformedV = new Float32Array(rawV.length);
    const transformedN = new Float32Array(rawN.length);

    for (let i = 0; i < rawV.length; i += 3) {
      transformedV[i] = rawV[i];
      transformedV[i + 1] = rawV[i + 2];
      transformedV[i + 2] = -rawV[i + 1];
      if (rawN.length > i + 2) {
        transformedN[i] = rawN[i];
        transformedN[i + 1] = rawN[i + 2];
        transformedN[i + 2] = -rawN[i + 1];
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(transformedV, 3));
    if (transformedN.length === transformedV.length) {
      geom.setAttribute("normal", new THREE.BufferAttribute(transformedN, 3));
    } else {
      geom.computeVertexNormals();
    }
    geom.setIndex(cadData.indices);

    // Multi-axis clipping plane update
    const bb = cadData.bounding_box!;
    const axisMin = sectionAxis === "x" ? bb.min[0] : sectionAxis === "y" ? bb.min[1] : bb.min[2];
    const axisMax = sectionAxis === "x" ? bb.max[0] : sectionAxis === "y" ? bb.max[1] : bb.max[2];
    const cutVal = axisMin + (axisMax - axisMin) * sectionRatio;
    const sign = sectionFlip ? 1 : -1;

    if (sectionEnabled) {
      if (sectionAxis === "x") {
        clipPlaneRef.current.set(new THREE.Vector3(sign, 0, 0), -sign * cutVal);
      } else if (sectionAxis === "y") {
        // Three Z = -CAD Y
        clipPlaneRef.current.set(new THREE.Vector3(0, 0, -sign), -sign * cutVal);
      } else {
        // Three Y = CAD Z
        clipPlaneRef.current.set(new THREE.Vector3(0, sign, 0), -sign * cutVal);
      }
    } else {
      clipPlaneRef.current.set(new THREE.Vector3(0, -1, 0), 99999);
    }

    if (sectionPlaneMeshRef.current) {
      const spm = sectionPlaneMeshRef.current;
      spm.visible = sectionEnabled;
      const cx = (bb.min[0] + bb.max[0]) / 2;
      const cy = (bb.min[1] + bb.max[1]) / 2;
      const cz = (bb.min[2] + bb.max[2]) / 2;
      const maxDim = Math.max(...bb.size) * 1.25;
      spm.scale.set(maxDim / 240, maxDim / 240, 1);
      if (sectionAxis === "z") {
        spm.rotation.set(-Math.PI / 2, 0, 0);
        spm.position.copy(cadToThree([cx, cy, cutVal]));
      } else if (sectionAxis === "x") {
        spm.rotation.set(0, Math.PI / 2, 0);
        spm.position.copy(cadToThree([cutVal, cy, cz]));
      } else {
        spm.rotation.set(0, 0, 0);
        spm.position.copy(cadToThree([cx, cutVal, cz]));
      }
    }

    const finishStyle = finishPreset === "auto"
      ? { color: cadData.material_color || "#B8C4D0", metalness: 0.72, roughness: 0.28 }
      : FINISH_MATERIALS[finishPreset];

    const solidMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(displayMode === "xray" ? "#26C6DA" : finishStyle.color),
      metalness: displayMode === "xray" ? 0.2 : finishStyle.metalness,
      roughness: displayMode === "xray" ? 0.45 : finishStyle.roughness,
      wireframe: displayMode === "wireframe",
      transparent: displayMode === "xray",
      opacity: displayMode === "xray" ? 0.32 : 1.0,
      side: THREE.DoubleSide,
      clippingPlanes: sectionEnabled ? [clipPlaneRef.current] : [],
      depthWrite: displayMode !== "xray",
    });

    if (vis.solid) {
      const solidMesh = new THREE.Mesh(geom, solidMat);
      solidMesh.name = "cad_solid";
      group.add(solidMesh);
    }

    if (vis.edges && (displayMode === "solid_edges" || displayMode === "xray") && cadData.edges && cadData.edges.length >= 6) {
      const rawE = cadData.edges;
      const transE = new Float32Array(rawE.length);
      for (let i = 0; i < rawE.length; i += 3) {
        transE[i] = rawE[i];
        transE[i + 1] = rawE[i + 2];
        transE[i + 2] = -rawE[i + 1];
      }
      const edgeGeo = new THREE.BufferGeometry();
      edgeGeo.setAttribute("position", new THREE.BufferAttribute(transE, 3));
      group.add(
        new THREE.LineSegments(
          edgeGeo,
          new THREE.LineBasicMaterial({
            color: "#26C6DA",
            opacity: displayMode === "xray" ? 0.85 : 0.55,
            transparent: true,
            clippingPlanes: sectionEnabled ? [clipPlaneRef.current] : [],
          }),
        ),
      );
    }

    if (vis.bbox && cadData.bounding_box) {
      const box3 = new THREE.Box3(
        new THREE.Vector3(bb.min[0], bb.min[2], -bb.max[1]),
        new THREE.Vector3(bb.max[0], bb.max[2], -bb.min[1]),
      );
      const boxHelper = new THREE.Box3Helper(box3, new THREE.Color("#4285F4"));
      (boxHelper.material as THREE.Material).opacity = 0.4;
      (boxHelper.material as THREE.Material).transparent = true;
      overlay.add(boxHelper);
    }

    // Feature Highlight Geometry (Cylindrical bore or Bounding volume)
    const feat = cadData.feature_tree.find((f) => f.id === selectedFeatureId);
    if (feat) {
      if (feat.type === "hole" && feat.center && feat.diameter) {
        const cylGeo = new THREE.CylinderGeometry(feat.diameter / 2 + 0.3, feat.diameter / 2 + 0.3, bb.size[2] + 2, 28, 1, true);
        const cylMat = new THREE.MeshBasicMaterial({ color: "#26C6DA", wireframe: true, transparent: true, opacity: 0.85 });
        const cylMesh = new THREE.Mesh(cylGeo, cylMat);
        cylMesh.position.copy(cadToThree([feat.center[0], feat.center[1], (bb.min[2] + bb.max[2]) / 2]));
        overlay.add(cylMesh);
      } else if (feat.bounds && feat.bounds.length === 6) {
        const [x0, y0, z0, x1, y1, z1] = feat.bounds;
        const fb = new THREE.Box3(new THREE.Vector3(x0, z0, -y1), new THREE.Vector3(x1, z1, -y0));
        overlay.add(new THREE.Box3Helper(fb, new THREE.Color("#26C6DA")));
      } else if (feat.center) {
        const sph = new THREE.Mesh(
          new THREE.SphereGeometry((feat.diameter ?? 16) / 2, 16, 16),
          new THREE.MeshBasicMaterial({ color: "#26C6DA", wireframe: true }),
        );
        sph.position.copy(cadToThree([feat.center[0], feat.center[1], feat.center[2]]));
        overlay.add(sph);
      }
    }

    // Measurement 3D Lines & Points
    if (vis.measurements) {
      const drawMeasurePts = (pts: Array<[number, number, number]>, color: string) => {
        const vecs = pts.map(cadToThree);
        vecs.forEach((v) => {
          const dot = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 14), new THREE.MeshBasicMaterial({ color }));
          dot.position.copy(v);
          overlay.add(dot);
        });
        if (vecs.length >= 2) {
          overlay.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(vecs), new THREE.LineBasicMaterial({ color })));
        }
      };

      measurements.forEach((m) => drawMeasurePts(m.pointsCad, "#26C6DA"));
      if (pendingMeasurePts.length > 0) drawMeasurePts(pendingMeasurePts, "#F59E0B");
    }
  }, [
    cadData,
    displayMode,
    finishPreset,
    vis,
    sectionEnabled,
    sectionAxis,
    sectionFlip,
    sectionRatio,
    selectedFeatureId,
    measurements,
    pendingMeasurePts,
  ]);

  useEffect(() => {
    if (cadData?.status === "valid" && cadData.bounding_box?.size) {
      setCameraPreset("iso", cadData.bounding_box.size, cadData.bounding_box.min);
    }
  }, [cadData?.triangle_count, project.id]);

  const handleCadUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const updated = await api.uploadReference(project.id, file, "model_3d");
      const patched = await api.updateProject(updated.id, { part_template: "uploaded_cad" });
      onProjectUpdated(patched);
      notify("CAD Imported", `${file.name} loaded into Open CASCADE / Trimesh viewport.`, "success");
    } catch (err: any) {
      notify("CAD Import Error", err.message, "error");
    }
  };

  const handleRebuildParametric = async () => {
    setRebuilding(true);
    try {
      const toNum = (s: string, fallback: number | null | undefined) => {
        const t = s.trim();
        if (!t) return fallback ?? null;
        const n = Number(t);
        return Number.isFinite(n) && n > 0 ? n : fallback ?? null;
      };
      const nextDim = {
        ...project.dimensions,
        length_x: toNum(paramDraft.length_x, project.dimensions.length_x),
        width_y: toNum(paramDraft.width_y, project.dimensions.width_y),
        height_z: toNum(paramDraft.height_z, project.dimensions.height_z),
        material_thickness: toNum(paramDraft.height_z, project.dimensions.material_thickness),
        diameter: toNum(paramDraft.diameter, project.dimensions.diameter),
        chamfer: toNum(paramDraft.chamfer, project.dimensions.chamfer),
        radius: toNum(paramDraft.radius, project.dimensions.radius),
      };
      const updated = await api.updateProject(project.id, { dimensions: nextDim });
      onProjectUpdated(updated);
      notify("CAD B-Rep Rebuilt", "Open CASCADE solid updated from modified parameters.", "success");
    } catch (err: any) {
      notify("Rebuild Failed", err.message, "error");
    } finally {
      setRebuilding(false);
    }
  };

  const selectedFeature = cadData?.feature_tree.find((f) => f.id === selectedFeatureId) ?? null;

  const featureIcon = (t: string) => {
    if (t === "hole") return <CircleDot className="w-3.5 h-3.5 text-[#26C6DA] shrink-0" />;
    if (t === "chamfer" || t === "fillet") return <Sparkles className="w-3.5 h-3.5 text-[#4285F4] shrink-0" />;
    return <Box className="w-3.5 h-3.5 text-[#929EAD] shrink-0" />;
  };

  const secMmVal = cadData?.bounding_box
    ? (
        (sectionAxis === "x"
          ? cadData.bounding_box.min[0] + cadData.bounding_box.size[0] * sectionRatio
          : sectionAxis === "y"
            ? cadData.bounding_box.min[1] + cadData.bounding_box.size[1] * sectionRatio
            : cadData.bounding_box.min[2] + cadData.bounding_box.size[2] * sectionRatio)
      ).toFixed(2)
    : "0.00";

  return (
    <div className="h-full flex flex-col bg-[#0B0E13] overflow-hidden">
      {/* Grouped Industrial CAD Toolbar */}
      <div className="min-h-11 py-1.5 shrink-0 cad-toolbar px-3 flex flex-wrap items-center justify-between gap-2">
        {/* Left: Tree Toggle + Interaction Tools + Camera Views */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setShowTree((v) => !v)}
            className={`p-1.5 rounded border text-xs ${showTree ? "bg-[#1B2430] border-[#26C6DA]/45 text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"}`}
            title="Toggle Object & Feature Tree"
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>

          <span className="h-4 w-px bg-[#242E3D] mx-0.5" />

          {/* Metrology / Interaction Tools */}
          {(
            [
              { id: "inspect", label: "Select", icon: MousePointer, tip: "Click 3D features to inspect" },
              { id: "distance", label: "Distance", icon: Ruler, tip: "2-point snapped distance (M)" },
              { id: "angle", label: "Angle", icon: Triangle, tip: "3-point included angle" },
              { id: "probe", label: "Probe", icon: Crosshair, tip: "Inspect hole Ø or face Z" },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = toolMode === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setToolMode(t.id);
                  setPendingMeasurePts([]);
                }}
                title={t.tip}
                className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 transition-colors ${
                  active
                    ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA] font-semibold"
                    : "bg-[#151C26] border-[#263244] text-[#929EAD] hover:text-[#EDF3FA]"
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{t.label}</span>
              </button>
            );
          })}

          <span className="h-4 w-px bg-[#242E3D] mx-0.5 hidden sm:inline" />

          {/* Camera View Presets */}
          {(["iso", "front", "back", "top", "bottom", "left", "right"] as CameraView[]).map((v) => (
            <button
              key={v}
              onClick={() => setCameraPreset(v)}
              className="px-1.5 py-1 rounded bg-[#151C26] hover:bg-[#1B2430] border border-[#263244] hover:border-[#26C6DA]/60 text-[10px] font-mono-tech uppercase text-[#EDF3FA]"
            >
              {v}
            </button>
          ))}
          <button
            onClick={() => setCameraPreset("iso")}
            className="px-2 py-1 rounded bg-[#151C26] border border-[#263244] hover:border-[#26C6DA] text-[10.5px] font-mono-tech text-[#26C6DA] flex items-center gap-1"
            title="Fit to Screen (F)"
          >
            <Maximize2 className="w-3 h-3" /> Fit
          </button>
        </div>

        {/* Right: Shading, Section, Finish, I/O, Inspector */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "solid_edges", label: "Solid+Edges" },
              { id: "solid", label: "Solid" },
              { id: "wireframe", label: "Wire" },
              { id: "xray", label: "X-Ray" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => setDisplayMode(m.id)}
              className={`px-2 py-1 rounded border text-[11px] ${
                displayMode === m.id
                  ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]"
                  : "bg-[#151C26] border-[#263244] text-[#929EAD]"
              }`}
            >
              {m.label}
            </button>
          ))}

          <select
            value={finishPreset}
            onChange={(e) => setFinishPreset(e.target.value as FinishPreset)}
            className="cad-input px-2 py-1 text-[11px]"
            title="Viewport Material Appearance"
          >
            <option value="auto">Finish: Alloy</option>
            <option value="aluminium">Aluminium 6061</option>
            <option value="steel">Brushed Steel</option>
            <option value="brass">Brass 360</option>
            <option value="copper">Copper C110</option>
            <option value="anodized">Dark Anodized</option>
          </select>

          <button
            onClick={() => setSectionEnabled((s) => !s)}
            className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 ${
              sectionEnabled ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"
            }`}
            title="Section Clipping Plane (X)"
          >
            <Scissors className="w-3 h-3" /> Section
          </button>

          <button
            onClick={() => setVis((v) => ({ ...v, callouts: !v.callouts }))}
            className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 ${
              vis.callouts ? "bg-[#4285F4]/15 border-[#4285F4] text-[#4285F4]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"
            }`}
          >
            <Box className="w-3 h-3" /> Dims
          </button>

          <label className="px-2 py-1 rounded bg-[#1B2430] border border-[#2C394B] hover:border-[#26C6DA] text-[11px] text-[#EDF3FA] cursor-pointer flex items-center gap-1">
            <Upload className="w-3 h-3 text-[#26C6DA]" />
            <span>STEP/STL</span>
            <input
              type="file"
              accept=".step,.stp,.stl,.obj"
              onChange={(e) => handleCadUpload(e.target.files?.[0])}
              className="hidden"
            />
          </label>

          <button
            onClick={() => setShowInspector((v) => !v)}
            className={`p-1.5 rounded border text-xs ${showInspector ? "bg-[#1B2430] border-[#26C6DA]/45 text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"}`}
            title="Toggle Properties Inspector"
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main 3-Pane Interactive CAD Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Interactive Object & Feature Tree */}
        {showTree && (
          <aside className="w-56 xl:w-64 shrink-0 bg-[#10151D] border-r border-[#222C3A] flex flex-col overflow-hidden">
            {/* Scene Display Layers */}
            <div className="px-3 py-2 border-b border-[#222C3A] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-[#26C6DA]" />
                <span className="cad-section-label text-[#EDF3FA]">Object Tree</span>
              </div>
              <span className="text-[10px] font-mono-tech text-[#7D8C9E]">
                {cadData?.feature_tree?.length ?? 0} nodes
              </span>
            </div>

            <div className="p-2 border-b border-[#222C3A] space-y-1 bg-[#0E131B]">
              <div className="cad-section-label px-1 pb-0.5">Scene Visibility</div>
              {(
                [
                  { key: "solid", label: "Solid B-Rep Body" },
                  { key: "edges", label: "Feature Edges" },
                  { key: "callouts", label: "3D Dimension Tags" },
                  { key: "bbox", label: "Bounding Box" },
                  { key: "axes", label: "Origin Triad (X/Y/Z)" },
                  { key: "grid", label: "Reference Grid" },
                ] as const
              ).map((item) => {
                const on = vis[item.key];
                return (
                  <button
                    key={item.key}
                    onClick={() => setVis((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                    className="w-full flex items-center justify-between px-2 py-1 rounded hover:bg-[#151C26] text-[11px] text-[#EDF3FA]"
                  >
                    <span className={on ? "text-[#EDF3FA]" : "text-[#5D6D82] line-through"}>{item.label}</span>
                    {on ? <Eye className="w-3 h-3 text-[#26C6DA]" /> : <EyeOff className="w-3 h-3 text-[#5D6D82]" />}
                  </button>
                );
              })}
            </div>

            {/* B-Rep Parametric Feature Tree */}
            <div className="px-3 py-2 border-b border-[#222C3A] cad-section-label">B-Rep Features (Double-Click Focus)</div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {cadData?.feature_tree?.length ? (
                cadData.feature_tree.map((f) => {
                  const active = selectedFeatureId === f.id;
                  return (
                    <div
                      key={f.id}
                      onClick={() => setSelectedFeatureId(active ? null : f.id)}
                      onDoubleClick={() => focusFeature(f.id)}
                      className={`p-2 rounded border text-xs cursor-pointer transition-colors flex items-start gap-2 ${
                        active
                          ? "bg-[#1B2430] border-[#26C6DA] text-[#26C6DA]"
                          : "bg-[#151C26] border-[#222C3A] text-[#EDF3FA] hover:border-[#344358]"
                      }`}
                    >
                      <span className="mt-0.5">{featureIcon(f.type)}</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate">{f.name}</div>
                        {f.dimensions && (
                          <div className="text-[10px] font-mono-tech text-[#929EAD] mt-0.5">{f.dimensions}</div>
                        )}
                      </div>
                      {active && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            focusFeature(f.id);
                          }}
                          className="p-1 rounded bg-[#26C6DA]/15 text-[#26C6DA] hover:bg-[#26C6DA] hover:text-[#0B0E13]"
                          title="Focus camera on feature"
                        >
                          <Focus className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="p-3 text-xs text-[#929EAD]">No B-Rep features available.</div>
              )}
            </div>
          </aside>
        )}

        {/* Center Interactive Three.js Viewport */}
        <div className="flex-1 relative min-w-0 overflow-hidden bg-[#0B0E13]">
          <div ref={mountRef} className="w-full h-full cursor-crosshair" />

          {/* Projected 3D CAD Dimension & Measurement Callout Layer */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {projectedTags.map((tag) => (
              <div
                key={tag.id}
                style={{ left: `${tag.x}px`, top: `${tag.y}px`, transform: "translate(-50%, -50%)" }}
                className={`absolute px-1.5 py-0.5 rounded font-mono-tech text-[10px] whitespace-nowrap shadow-md ${
                  tag.kind === "measure"
                    ? "bg-[#26C6DA] text-[#0B0E13] font-semibold"
                    : tag.kind === "hole"
                      ? "bg-[#10151D]/90 border border-[#26C6DA]/60 text-[#26C6DA]"
                      : "bg-[#10151D]/90 border border-[#4285F4]/60 text-[#EDF3FA]"
                }`}
              >
                {tag.text}
              </div>
            ))}
          </div>

          {/* Interactive ViewCube & Quick Camera Controls HUD */}
          <div className="absolute top-3 right-3 bg-[#10151D]/92 border border-[#263244] rounded p-2 space-y-1.5 shadow-xl w-28">
            <div className="grid grid-cols-2 gap-1 text-[9.5px] font-mono-tech">
              {(["iso", "top", "front", "right", "left", "back"] as CameraView[]).map((v) => (
                <button
                  key={v}
                  onClick={() => setCameraPreset(v)}
                  className="px-1.5 py-1 rounded bg-[#151C26] hover:bg-[#26C6DA] hover:text-[#0B0E13] uppercase text-[#EDF3FA] transition-colors"
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#222C3A]">
              <button
                onClick={() => zoomStep(0.75)}
                className="flex-1 p-1 rounded bg-[#151C26] hover:bg-[#1B2430] text-[#EDF3FA] flex justify-center"
                title="Zoom In"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
              <button
                onClick={() => zoomStep(1.32)}
                className="flex-1 p-1 rounded bg-[#151C26] hover:bg-[#1B2430] text-[#EDF3FA] flex justify-center"
                title="Zoom Out"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <button
                onClick={() => setAutoRotate((r) => !r)}
                className={`flex-1 p-1 rounded flex justify-center ${
                  autoRotate ? "bg-[#26C6DA] text-[#0B0E13]" : "bg-[#151C26] hover:bg-[#1B2430] text-[#EDF3FA]"
                }`}
                title="Toggle Turntable Rotate"
              >
                <RotateCw className="w-3 h-3" />
              </button>
            </div>
          </div>

          {loading && (
            <div className="absolute inset-0 bg-[#0B0E13]/80 flex items-center justify-center">
              <div className="px-4 py-2 rounded bg-[#151C26] border border-[#26C6DA]/40 text-xs font-mono-tech text-[#26C6DA]">
                TESSELLATING OPEN CASCADE B-REP MODEL...
              </div>
            </div>
          )}

          {!loading && cadData && cadData.status !== "valid" && (
            <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
              <div className="cad-panel border-amber-500/40 rounded p-5 max-w-md text-center space-y-2">
                <div className="text-sm font-semibold text-amber-300">CAD Geometry Pending Explicit Dimensions</div>
                <p className="text-xs text-[#929EAD]">{cadData.message}</p>
              </div>
            </div>
          )}

          {/* Multi-Axis Section Plane HUD */}
          {sectionEnabled && (
            <div className="absolute top-3 left-3 bg-[#10151D]/95 border border-[#26C6DA]/45 rounded px-3 py-2 flex flex-wrap items-center gap-2.5 text-xs shadow-xl">
              <span className="font-mono-tech text-[#26C6DA] font-semibold">SECTION</span>
              <div className="flex rounded overflow-hidden border border-[#263244]">
                {(["x", "y", "z"] as SectionAxis[]).map((ax) => (
                  <button
                    key={ax}
                    onClick={() => setSectionAxis(ax)}
                    className={`px-2 py-0.5 font-mono-tech uppercase text-[10.5px] ${
                      sectionAxis === ax ? "bg-[#26C6DA] text-[#0B0E13] font-bold" : "bg-[#151C26] text-[#929EAD]"
                    }`}
                  >
                    {ax}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.01}
                value={sectionRatio}
                onChange={(e) => setSectionRatio(Number(e.target.value))}
                className="w-24 accent-[#26C6DA]"
              />
              <span className="font-mono-tech text-[#EDF3FA] text-[11px]">{secMmVal} mm</span>
              <button
                onClick={() => setSectionFlip((f) => !f)}
                className="px-1.5 py-0.5 rounded bg-[#151C26] border border-[#263244] text-[10px] font-mono-tech text-[#929EAD] hover:text-white"
              >
                Flip
              </button>
            </div>
          )}

          {/* Active Measurement Instruction Banner */}
          {toolMode !== "inspect" && (
            <div className="absolute bottom-11 left-3 bg-[#10151D]/95 border border-[#26C6DA]/50 rounded px-3 py-1.5 text-[11px] font-mono-tech flex items-center gap-3 shadow-lg">
              <span className="text-[#26C6DA] font-semibold uppercase">{toolMode} TOOL</span>
              <span className="text-[#EDF3FA]">
                {toolMode === "distance"
                  ? `Click ${pendingMeasurePts.length === 0 ? "start point" : "end point"} (Vertex/Hole snap active)`
                  : toolMode === "angle"
                    ? `Click point ${pendingMeasurePts.length + 1}/3 (A → Vertex B → C)`
                    : "Click any hole or face to inspect diameter / elevation"}
              </span>
            </div>
          )}

          {/* Live Cursor XYZ Telemetry + Viewport Legend */}
          <div className="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="px-2.5 py-1 rounded bg-[#10151D]/92 border border-[#222C3A] text-[10.5px] font-mono-tech text-[#EDF3FA] flex items-center gap-2.5">
              {hoverInfo ? (
                <>
                  <span className="text-[#26C6DA]">
                    X {hoverInfo.cad[0].toFixed(2)} · Y {hoverInfo.cad[1].toFixed(2)} · Z {hoverInfo.cad[2].toFixed(2)} {project.units}
                  </span>
                  {hoverInfo.snapLabel && (
                    <span className="px-1.5 py-0.2 rounded bg-[#26C6DA]/20 text-[#26C6DA] text-[9.5px]">
                      SNAP: {hoverInfo.snapLabel}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-[#7D8C9E]">Hover part for live XYZ coordinates</span>
              )}
            </div>

            <div className="hidden lg:block px-2.5 py-1 rounded bg-[#10151D]/92 border border-[#222C3A] text-[10px] font-mono-tech text-[#929EAD]">
              LMB Orbit · RMB Pan · Wheel Zoom · Keys: F Fit · 1-6 Views · M Measure · X Section
            </div>
          </div>
        </div>

        {/* Right Properties, Measurements & Parametric Rebuild Inspector */}
        {showInspector && (
          <aside className="w-64 xl:w-76 shrink-0 bg-[#10151D] border-l border-[#222C3A] flex flex-col overflow-y-auto">
            <div className="px-3 py-2.5 border-b border-[#222C3A] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Grid className="w-3.5 h-3.5 text-[#26C6DA]" />
                <span className="cad-section-label text-[#EDF3FA]">Properties Inspector</span>
              </div>
              <button
                onClick={() => setShowParamEdit((s) => !s)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono-tech border flex items-center gap-1 ${
                  showParamEdit ? "bg-[#26C6DA]/15 border-[#26C6DA] text-[#26C6DA]" : "bg-[#151C26] border-[#263244] text-[#929EAD]"
                }`}
              >
                <Sliders className="w-2.5 h-2.5" /> Edit
              </button>
            </div>

            <div className="p-3 space-y-3 text-xs">
              {/* Selected Feature Details */}
              {selectedFeature && (
                <div className="cad-panel rounded p-3 border-[#26C6DA]/50 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="cad-section-label text-[#26C6DA]">Selected Feature</span>
                    <button
                      onClick={() => focusFeature(selectedFeature.id)}
                      className="text-[10px] font-mono-tech text-[#26C6DA] hover:underline flex items-center gap-1"
                    >
                      <Focus className="w-3 h-3" /> Focus
                    </button>
                  </div>
                  <div className="font-semibold text-[#EDF3FA]">{selectedFeature.name}</div>
                  {selectedFeature.dimensions && (
                    <div className="text-[11px] font-mono-tech text-[#929EAD]">{selectedFeature.dimensions}</div>
                  )}
                  {selectedFeature.center && (
                    <div className="text-[10.5px] font-mono-tech text-[#26C6DA]">
                      Center: ({selectedFeature.center[0].toFixed(2)}, {selectedFeature.center[1].toFixed(2)},{" "}
                      {selectedFeature.center[2].toFixed(2)})
                    </div>
                  )}
                </div>
              )}

              {/* Live Parametric Dimension Rebuild */}
              {showParamEdit && (
                <div className="cad-panel rounded p-3 space-y-2.5 border-[#4285F4]/50">
                  <div className="cad-section-label text-[#4285F4]">Parametric Dimensions ({project.units})</div>
                  <div className="grid grid-cols-2 gap-2 font-mono-tech text-[11px]">
                    {[
                      { k: "length_x", lbl: "Length X" },
                      { k: "width_y", lbl: "Width Y" },
                      { k: "height_z", lbl: "Thick/Hgt Z" },
                      { k: "diameter", lbl: "Diameter Ø" },
                      { k: "chamfer", lbl: "Chamfer" },
                      { k: "radius", lbl: "Radius R" },
                    ].map((f) => (
                      <div key={f.k}>
                        <label className="text-[9.5px] text-[#7D8C9E]">{f.lbl}</label>
                        <input
                          type="number"
                          step="0.5"
                          value={(paramDraft as any)[f.k]}
                          onChange={(e) => setParamDraft((d) => ({ ...d, [f.k]: e.target.value }))}
                          placeholder="—"
                          className="w-full cad-input px-2 py-1 mt-0.5"
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={handleRebuildParametric}
                    disabled={rebuilding}
                    className="w-full py-1.5 rounded bg-[#4285F4] hover:bg-[#5A95F5] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? "animate-spin" : ""}`} />
                    <span>{rebuilding ? "Rebuilding B-Rep..." : "Rebuild Open CASCADE Solid"}</span>
                  </button>
                </div>
              )}

              {/* Geometry Status */}
              <div className="cad-panel rounded p-3 space-y-1 font-mono-tech">
                <div className="cad-section-label">Geometry Status</div>
                <div className={cadData?.status === "valid" ? "text-emerald-400 font-semibold" : "text-amber-400"}>
                  {cadData?.status === "valid" ? "MANIFOLD B-REP VALID" : cadData?.status?.toUpperCase() || "LOADING"}
                </div>
                <div className="text-[10px] text-[#929EAD]">{cadData?.kernel}</div>
              </div>

              {cadData?.bounding_box && (
                <div className="cad-panel rounded p-3 space-y-1.5">
                  <div className="cad-section-label text-[#26C6DA]">Bounding Box ({project.units})</div>
                  <div className="grid grid-cols-3 gap-1.5 font-mono-tech text-center pt-1">
                    <div className="bg-[#0B0E13] p-1.5 rounded border border-[#222C3A]">
                      <div className="text-[9px] text-[#7D8C9E]">X LEN</div>
                      <div className="text-[#EDF3FA] font-semibold">{cadData.bounding_box.size[0]}</div>
                    </div>
                    <div className="bg-[#0B0E13] p-1.5 rounded border border-[#222C3A]">
                      <div className="text-[9px] text-[#7D8C9E]">Y WID</div>
                      <div className="text-[#EDF3FA] font-semibold">{cadData.bounding_box.size[1]}</div>
                    </div>
                    <div className="bg-[#0B0E13] p-1.5 rounded border border-[#222C3A]">
                      <div className="text-[9px] text-[#7D8C9E]">Z HGT</div>
                      <div className="text-[#EDF3FA] font-semibold">{cadData.bounding_box.size[2]}</div>
                    </div>
                  </div>
                </div>
              )}

              <div className="cad-panel rounded p-3 space-y-1.5 font-mono-tech">
                <div className="cad-section-label">Physical Properties</div>
                <div className="flex justify-between">
                  <span className="text-[#929EAD]">Volume</span>
                  <span className="text-[#EDF3FA]">{cadData?.volume_cm3 ?? "—"} cm³</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#929EAD]">Surface Area</span>
                  <span className="text-[#EDF3FA]">{cadData?.surface_area_cm2 ?? "—"} cm²</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#929EAD]">Est. Mass</span>
                  <span className="text-[#26C6DA]">{cadData?.mass_grams ?? "—"} g</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#929EAD]">Material</span>
                  <span className="text-[#EDF3FA] text-right truncate max-w-[130px]">{project.material}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#929EAD]">Triangles</span>
                  <span className="text-[#EDF3FA]">{cadData?.triangle_count ?? "—"}</span>
                </div>
              </div>

              {/* Measurements Log */}
              <div className="cad-panel rounded p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="cad-section-label text-[#26C6DA]">Measurements ({measurements.length})</span>
                  {measurements.length > 0 && (
                    <button
                      onClick={() => setMeasurements([])}
                      className="text-[10px] font-mono-tech text-red-400 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {measurements.length === 0 ? (
                  <div className="text-[11px] text-[#7D8C9E]">
                    Select Distance, Angle, or Probe tool to measure directly on the 3D model.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {measurements.map((m) => (
                      <div key={m.id} className="p-2 rounded bg-[#0B0E13] border border-[#222C3A] flex items-start justify-between gap-2">
                        <div className="min-w-0 font-mono-tech">
                          <div className="text-[#26C6DA] font-semibold">{m.label}</div>
                          <div className="text-[10px] text-[#929EAD] truncate">{m.detail}</div>
                        </div>
                        <button
                          onClick={() => setMeasurements((prev) => prev.filter((x) => x.id !== m.id))}
                          className="text-[#7D8C9E] hover:text-red-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* CAD Exports */}
              <div className="space-y-2 pt-1">
                <button
                  onClick={() => api.downloadExport(project.id, "step", `${project.id}.step`).catch((e) => notify("STEP Export Error", e.message, "error"))}
                  className="w-full py-2 rounded bg-[#1B2430] hover:bg-[#26C6DA] hover:text-[#0B0E13] border border-[#2C394B] text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export STEP (.step)</span>
                </button>
                <button
                  onClick={() => api.downloadExport(project.id, "stl", `${project.id}.stl`).catch((e) => notify("STL Export Error", e.message, "error"))}
                  className="w-full py-2 rounded bg-[#1B2430] hover:bg-[#232E3D] border border-[#2C394B] text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#4285F4]" />
                  <span>Export STL Mesh (.stl)</span>
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
