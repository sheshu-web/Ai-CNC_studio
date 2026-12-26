"""Automated backend verification suite for AI CNC Studio."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_and_engines() -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["engines"]["cad_kernel"]["available"] is True
    assert data["engines"]["cam_geometry"]["available"] is True
    assert data["engines"]["dxf_engine"]["available"] is True
    assert data["engines"]["pdf_engine"]["available"] is True


def test_samples_synchronized_and_cad_mesh_valid() -> None:
    res = client.get("/api/projects")
    assert res.status_code == 200
    projects = res.json()
    assert len(projects) >= 7

    s1 = client.get("/api/projects/sample-01-2d-plate").json()
    s2 = client.get("/api/projects/sample-02-3d-plate").json()
    assert s1["dimensions"]["length_x"] == s2["dimensions"]["length_x"] == 160.0
    assert s1["dimensions"]["width_y"] == s2["dimensions"]["width_y"] == 100.0
    assert s1["dimensions"]["material_thickness"] == s2["dimensions"]["material_thickness"] == 12.0
    assert len(s1["dimensions"]["hole_positions"]) == 4

    mesh = client.get("/api/projects/sample-02-3d-plate/cad-mesh").json()
    assert mesh["status"] == "valid"
    assert mesh["triangle_count"] > 100
    assert mesh["bounding_box"]["size"] == [160.0, 100.0, 12.0]
    assert mesh["volume_cm3"] > 150.0


def test_drawing_cam_gcode_and_export_gate() -> None:
    drw = client.get("/api/projects/sample-01-2d-plate/drawing")
    assert drw.status_code == 200
    assert drw.json()["bounds"] == {"lx": 160.0, "wy": 100.0, "hz": 12.0}

    cam = client.post("/api/projects/sample-02-3d-plate/cam/generate")
    assert cam.status_code == 200
    tp = cam.json()["toolpath_result"]
    assert len(tp["segments"]) > 20
    assert tp["valid_for_export"] is True

    # Ensure machinist sign-off starts false so G-code download is blocked until sign-off
    client.patch(
        "/api/projects/sample-02-3d-plate",
        json={
            "machinist_signoff": {
                "qualified_review": False,
                "machine_verified": False,
                "dry_run_acknowledged": False,
                "reviewer_name": "",
                "signed_at": None,
            }
        },
    )
    blocked = client.get("/api/projects/sample-02-3d-plate/export/nc")
    assert blocked.status_code == 400

    # Real STEP, STL, DXF, PDF exports work
    for fmt in ("step", "stl", "dxf", "pdf"):
        exp = client.get(f"/api/projects/sample-02-3d-plate/export/{fmt}")
        assert exp.status_code == 200
        assert len(exp.content) > 200

    # Sign off and verify NC export succeeds
    patch = client.patch(
        "/api/projects/sample-02-3d-plate",
        json={
            "machinist_signoff": {
                "qualified_review": True,
                "machine_verified": True,
                "dry_run_acknowledged": True,
                "reviewer_name": "J. Miller",
                "signed_at": "2026-12-05T12:00:00Z",
            }
        },
    )
    assert patch.status_code == 200
    nc = client.get("/api/projects/sample-02-3d-plate/export/nc")
    assert nc.status_code == 200
    assert "G00" in nc.text and "G01" in nc.text


def test_ai_analysis_feeds_and_project_lifecycle() -> None:
    calc = client.post(
        "/api/cam/calculate-feeds",
        json={
            "material": "Aluminium 6061-T6",
            "tool_diameter_mm": 8.0,
            "flutes": 3,
            "cutting_material": "carbide",
            "max_spindle_rpm": 8100,
            "max_feed_rate": 16500.0,
            "machine_type": "milling",
        },
    )
    assert calc.status_code == 200
    assert calc.json()["spindle_speed"] == 8100
    assert calc.json()["feed_rate"] > 500

    created = client.post(
        "/api/projects",
        json={
            "name": "Test Custom Plate",
            "description": "Integration test",
            "material": "Aluminium 6061-T6",
            "units": "mm",
            "quantity": 2,
            "machine_type": "milling",
            "part_template": "custom_parametric",
            "dimensions": {"length_x": 120.0, "width_y": 80.0, "material_thickness": 10.0},
        },
    )
    assert created.status_code == 200
    pid = created.json()["id"]

    analyzed = client.post(f"/api/projects/{pid}/ai-analyze", json={"note": "Check dimensions"})
    assert analyzed.status_code == 200
    assert analyzed.json()["ai_analysis"]["feasibility_score"] >= 70

    confirmed = client.post(f"/api/projects/{pid}/ai-confirm", json={"confirmed_keys": ["length_x"], "apply_to_dimensions": True})
    assert confirmed.status_code == 200
    assert confirmed.json()["ai_analysis"]["human_confirmed"] is True

    dup = client.post(f"/api/projects/{pid}/duplicate")
    assert dup.status_code == 200
    dup_id = dup.json()["id"]

    assert client.delete(f"/api/projects/{dup_id}").status_code == 200
    assert client.delete(f"/api/projects/{pid}").status_code == 200



def test_sample_short_alias_resolves_and_mutations_persist() -> None:
    """Regression: list shows samples; short alias sample-01 must not 404.

    Canonical sample IDs are descriptive (sample-01-2d-plate). Direct
    operations addressed to the short alias must resolve to the same
    seeded project, and CAM/G-code mutations must persist on that row
    without creating a duplicate alias project.
    """
    listed = client.get("/api/projects").json()
    ids = [p["id"] for p in listed]
    assert "sample-01-2d-plate" in ids
    assert len(ids) == len(set(ids))

    got = client.get("/api/projects/sample-01")
    assert got.status_code == 200
    assert got.json()["id"] == "sample-01-2d-plate"

    assert client.get("/api/projects/sample-01/drawing").status_code == 200
    # cad-mesh may honestly report engine_unavailable without CadQuery,
    # but the project itself must be found (never 404).
    assert client.get("/api/projects/sample-01/cad-mesh").status_code == 200

    cam = client.post("/api/projects/sample-01/cam/generate")
    assert cam.status_code == 200
    assert cam.json()["id"] == "sample-01-2d-plate"
    assert len(cam.json()["toolpath_result"]["segments"]) > 0

    gcode = client.post("/api/projects/sample-01/gcode/postprocess", json={})
    assert gcode.status_code == 200
    assert gcode.json()["id"] == "sample-01-2d-plate"
    assert len(gcode.json()["gcode_versions"]) >= 1

    after = [p["id"] for p in client.get("/api/projects").json()]
    assert "sample-01" not in after
    assert after.count("sample-01-2d-plate") == 1
    assert len(after) == len(set(after))
