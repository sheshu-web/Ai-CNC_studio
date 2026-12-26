"""CNC Engineering Copilot powered by Google Gemini API + deterministic geometry inspector."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from app.config import get_gemini_api_key, load_server_settings
from app.models.schemas import AIAnalysisResult, ExtractedDimensionItem, Project

# Heavy optional libraries load lazily on first use so the API starts
# within small free-tier memory limits; nothing is removed.
import importlib.util


def _spec_available(mod: str) -> bool:
    try:
        return importlib.util.find_spec(mod) is not None
    except Exception:
        return False


HAS_GENAI = _spec_available("google.genai")
genai = None
types = None
ezdxf = None
trimesh = None


def _load_genai() -> bool:
    global genai, types, HAS_GENAI
    if genai is not None:
        return True
    if not HAS_GENAI:
        return False
    try:
        from google import genai as _genai
        from google.genai import types as _types

        genai, types = _genai, _types
        return True
    except Exception:
        HAS_GENAI = False
        return False


def _load_ezdxf():
    global ezdxf
    if ezdxf is None and _spec_available("ezdxf"):
        try:
            import ezdxf as _ezdxf

            ezdxf = _ezdxf
        except Exception:
            ezdxf = None
    return ezdxf


def _load_trimesh():
    global trimesh
    if trimesh is None and _spec_available("trimesh"):
        try:
            import trimesh as _trimesh

            trimesh = _trimesh
        except Exception:
            trimesh = None
    return trimesh


def _inspect_uploaded_files_deterministically(project: Project) -> dict[str, Any]:
    """Extract factual metadata from uploaded DXF, STL, OBJ, STEP, and image files."""
    detected: list[str] = []
    extracted: list[ExtractedDimensionItem] = []
    missing: list[str] = []
    conflicts: list[str] = []
    recs: list[str] = []

    for ref in project.references:
        p = Path(ref.stored_path)
        ext = ref.extension.lower()
        if not p.exists():
            continue

        if ext == ".dxf" and _load_ezdxf() is not None:
            try:
                doc = ezdxf.readfile(str(p))
                msp = doc.modelspace()
                circles = [e for e in msp if e.dxftype() == "CIRCLE"]
                lines = [e for e in msp if e.dxftype() == "LINE"]
                detected.append(f"DXF 2D entities in {ref.filename}: {len(lines)} lines, {len(circles)} circles")
                xs, ys = [], []
                for ln in lines:
                    xs.extend([ln.dxf.start.x, ln.dxf.end.x])
                    ys.extend([ln.dxf.start.y, ln.dxf.end.y])
                if xs and ys:
                    lx = round(max(xs) - min(xs), 3)
                    wy = round(max(ys) - min(ys), 3)
                    extracted.append(ExtractedDimensionItem(key="length_x", label="DXF Envelope Length X", value=lx, unit=project.units, confidence=0.98, source=ref.filename))
                    extracted.append(ExtractedDimensionItem(key="width_y", label="DXF Envelope Width Y", value=wy, unit=project.units, confidence=0.98, source=ref.filename))
                if circles:
                    diams = sorted({round(c.dxf.radius * 2.0, 3) for c in circles})
                    extracted.append(ExtractedDimensionItem(key="hole_diameter", label="DXF Detected Circle Diameters", value=", ".join(str(d) for d in diams), unit=project.units, confidence=0.97, source=ref.filename))
                missing.append("Material thickness / Z depth (not encoded in 2D DXF entities)")
            except Exception as exc:
                detected.append(f"DXF parse notice ({ref.filename}): {exc}")

        elif ext in (".stl", ".obj") and _load_trimesh() is not None:
            try:
                tm = trimesh.load(str(p), force="mesh")
                extents = tm.extents
                detected.append(f"3D Mesh {ref.filename}: {len(tm.faces)} triangles, watertight={tm.is_watertight}")
                extracted.extend([
                    ExtractedDimensionItem(key="length_x", label="Mesh Bounding X", value=round(float(extents[0]), 3), unit=project.units, confidence=0.99, source=ref.filename),
                    ExtractedDimensionItem(key="width_y", label="Mesh Bounding Y", value=round(float(extents[1]), 3), unit=project.units, confidence=0.99, source=ref.filename),
                    ExtractedDimensionItem(key="height_z", label="Mesh Bounding Z", value=round(float(extents[2]), 3), unit=project.units, confidence=0.99, source=ref.filename),
                ])
                if not tm.is_watertight:
                    recs.append(f"Mesh '{ref.filename}' is non-watertight; verify manifold normals before CAM.")
            except Exception as exc:
                detected.append(f"3D Mesh parse notice ({ref.filename}): {exc}")

        elif ext in (".png", ".jpg", ".jpeg", ".webp"):
            try:
                from PIL import Image
                with Image.open(p) as im:
                    detected.append(f"Raster engineering reference {ref.filename} ({im.width}×{im.height} px, {im.mode})")
            except Exception:
                detected.append(f"Image reference {ref.filename}")

        elif ext in (".step", ".stp"):
            detected.append(f"STEP B-Rep reference {ref.filename} ({ref.size_bytes} bytes)")

        elif ext == ".pdf":
            detected.append(f"PDF engineering document {ref.filename} ({ref.size_bytes} bytes)")

    # Cross-check explicit project dimensions without fabricating missing values
    d = project.dimensions
    if d.length_x is not None:
        extracted.append(ExtractedDimensionItem(key="length_x", label="Configured Length X", value=d.length_x, unit=project.units, confidence=1.0, source="Project Dimensions", confirmed=True))
    elif not any(e.key == "length_x" for e in extracted) and d.diameter is None:
        missing.append("Overall Length X is missing")

    if d.width_y is not None:
        extracted.append(ExtractedDimensionItem(key="width_y", label="Configured Width Y", value=d.width_y, unit=project.units, confidence=1.0, source="Project Dimensions", confirmed=True))
    elif not any(e.key == "width_y" for e in extracted) and d.diameter is None:
        missing.append("Overall Width Y is missing")

    hz = d.material_thickness or d.height_z
    if hz is not None:
        extracted.append(ExtractedDimensionItem(key="material_thickness", label="Material Thickness / Z", value=hz, unit=project.units, confidence=1.0, source="Project Dimensions", confirmed=True))
    elif not any(e.key == "height_z" for e in extracted):
        missing.append("Material Thickness / Height Z is missing")

    if d.hole_positions:
        detected.append(f"{len(d.hole_positions)} mounting hole feature(s) defined")
        for h in d.hole_positions:
            if d.length_x and (h.x - h.diameter / 2 < 0 or h.x + h.diameter / 2 > d.length_x):
                conflicts.append(f"Hole {h.id} X={h.x} breaks part boundary [0, {d.length_x}].")
            if d.width_y and (h.y - h.diameter / 2 < 0 or h.y + h.diameter / 2 > d.width_y):
                conflicts.append(f"Hole {h.id} Y={h.y} breaks part boundary [0, {d.width_y}].")

    if not detected:
        detected.append(f"Parametric configuration: {project.part_template.replace('_', ' ').title()}")

    # Manufacturing feasibility checks
    tool_d = project.machine_config.tool.diameter
    if d.hole_positions:
        min_hd = min(h.diameter for h in d.hole_positions)
        if tool_d > min_hd:
            recs.append(f"Primary tool Ø{tool_d:.1f} mm cannot machine Ø{min_hd:.1f} mm hole; add a Ø{min_hd:.1f} mm drill or smaller endmill.")
    if d.radius and d.radius < tool_d / 2.0:
        recs.append(f"Internal corner radius R{d.radius:.1f} mm is tighter than tool radius R{tool_d/2.0:.1f} mm; reduce tool diameter.")
    if not recs:
        recs.append(f"Geometry is suitable for {project.machine_config.machine_type.upper()} machining in {project.material} using {project.machine_config.wcs}.")
    recs.append("Perform human confirmation of all extracted dimensions before updating CAD stock & toolpaths.")

    score = 92
    score -= min(40, len(missing) * 15)
    score -= min(30, len(conflicts) * 20)

    return {
        "detected_geometry": detected,
        "extracted_dimensions": extracted,
        "missing_dimensions": list(dict.fromkeys(missing)),
        "conflicting_dimensions": conflicts,
        "manufacturing_recommendations": recs,
        "feasibility_score": max(20, score),
    }


def run_ai_engineering_analysis(project: Project, prompt_note: str = "") -> AIAnalysisResult:
    """Analyze uploaded photos/drawings/models via Google Gemini API or deterministic inspector."""
    now_iso = datetime.now(timezone.utc).isoformat()
    det = _inspect_uploaded_files_deterministically(project)
    api_key = get_gemini_api_key()
    settings = load_server_settings()
    model_name = settings.get("gemini_model", "gemini-3.5-flash-lite")

    if not (api_key and _load_genai()):
        return AIAnalysisResult(
            engine_mode="geometric_inspector",
            model_used="deterministic-cad-inspector",
            analyzed_at=now_iso,
            summary=(
                "Gemini API key is not configured on the server. Ran deterministic CAD/DXF/Mesh geometry "
                "inspection on project files and explicit dimensions without inventing missing values."
            ),
            detected_geometry=det["detected_geometry"],
            extracted_dimensions=det["extracted_dimensions"],
            missing_dimensions=det["missing_dimensions"],
            conflicting_dimensions=det["conflicting_dimensions"],
            manufacturing_recommendations=det["manufacturing_recommendations"],
            feasibility_score=det["feasibility_score"],
            human_confirmed=False,
        )

    # Multimodal Gemini API call
    client = genai.Client(api_key=api_key)
    contents: list[Any] = []

    system_prompt = (
        "You are CNC Engineering Copilot, a senior CAD/CAM manufacturing engineer. "
        "Analyze the attached engineering drawings, photographs, and project metadata. "
        "NEVER invent or guess dimensions that are not explicitly visible or provided. "
        "Return strict JSON matching this schema:\n"
        "{\n"
        '  "summary": "concise engineering summary",\n'
        '  "detected_geometry": ["list of geometric features detected"],\n'
        '  "extracted_dimensions": [{"key": "length_x|width_y|height_z|diameter|hole_diameter|chamfer|radius|other", "label": "human label", "value": number_or_string, "unit": "mm|inch", "confidence": 0.0_to_1.0, "source": "filename or view"}],\n'
        '  "missing_dimensions": ["explicit list of dimensions needed for manufacturing that are absent"],\n'
        '  "conflicting_dimensions": ["any dimension conflicts across views/files"],\n'
        '  "manufacturing_recommendations": ["practical DFM/CAM recommendations"],\n'
        '  "feasibility_score": 0_to_100\n'
        "}"
    )

    context_blob = {
        "project_name": project.name,
        "material": project.material,
        "units": project.units,
        "machine_type": project.machine_config.machine_type,
        "explicit_dimensions": project.dimensions.model_dump(exclude_none=True),
        "deterministic_findings": {
            "detected": det["detected_geometry"],
            "missing": det["missing_dimensions"],
            "conflicts": det["conflicting_dimensions"],
        },
        "operator_note": prompt_note,
    }
    contents.append(system_prompt + "\n\nProject Context:\n" + json.dumps(context_blob, indent=2))

    for ref in project.references[:4]:
        p = Path(ref.stored_path)
        if not p.exists():
            continue
        if ref.extension.lower() in (".png", ".jpg", ".jpeg", ".webp", ".pdf"):
            mime = ref.mime_type or ("application/pdf" if ref.extension.lower() == ".pdf" else "image/png")
            contents.append(types.Part.from_bytes(data=p.read_bytes(), mime_type=mime))

    candidate_models = list(dict.fromkeys([model_name, "gemini-3.5-flash", "gemini-2.5-pro"]))
    last_exc: Exception | None = None
    for active_model in candidate_models:
        try:
            resp = client.models.generate_content(
                model=active_model,
                contents=contents,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            parsed = json.loads(resp.text or "{}")
            ext_items = []
            for item in parsed.get("extracted_dimensions", []):
                ext_items.append(ExtractedDimensionItem(
                    key=str(item.get("key", "other")),
                    label=str(item.get("label", "Dimension")),
                    value=item.get("value", ""),
                    unit=str(item.get("unit", project.units)),
                    confidence=float(item.get("confidence", 0.75)),
                    source=str(item.get("source", "Gemini Vision")),
                    confirmed=False,
                ))
            if not ext_items:
                ext_items = det["extracted_dimensions"]

            return AIAnalysisResult(
                engine_mode="gemini_live",
                model_used=active_model,
                analyzed_at=now_iso,
                summary=str(parsed.get("summary", "Gemini engineering analysis complete.")),
                detected_geometry=list(parsed.get("detected_geometry", det["detected_geometry"])),
                extracted_dimensions=ext_items,
                missing_dimensions=list(parsed.get("missing_dimensions", det["missing_dimensions"])),
                conflicting_dimensions=list(parsed.get("conflicting_dimensions", det["conflicting_dimensions"])),
                manufacturing_recommendations=list(parsed.get("manufacturing_recommendations", det["manufacturing_recommendations"])),
                feasibility_score=int(parsed.get("feasibility_score", det["feasibility_score"])),
                human_confirmed=False,
            )
        except Exception as exc:
            last_exc = exc
            continue

    return AIAnalysisResult(
        engine_mode="geometric_inspector",
        model_used=f"{model_name} (fallback: {type(last_exc).__name__})",
        analyzed_at=now_iso,
        summary=f"Gemini API call failed ({last_exc}); fell back to deterministic CAD/DXF geometry inspector.",
        detected_geometry=det["detected_geometry"],
        extracted_dimensions=det["extracted_dimensions"],
        missing_dimensions=det["missing_dimensions"],
        conflicting_dimensions=det["conflicting_dimensions"],
        manufacturing_recommendations=det["manufacturing_recommendations"],
        feasibility_score=det["feasibility_score"],
        human_confirmed=False,
    )
