"""Verified materials database, machine presets, and cutting parameter calculations."""

from __future__ import annotations

import math
from typing import Any

MATERIALS_DB: dict[str, dict[str, Any]] = {
    "Aluminium 6061-T6": {
        "category": "Non-Ferrous Metal",
        "density_g_cm3": 2.70,
        "hardness_hb": 95,
        "vc_m_min": {"carbide": 240.0, "coated_carbide": 300.0, "hss": 90.0, "ceramic": 350.0},
        "fz_base_mm": 0.045,
        "kc_n_mm2": 700.0,
        "stepdown_factor": 0.5,
        "coolant_rec": "mist",
        "color_hex": "#B8C4D0",
        "machinability_rating": 90,
    },
    "Mild Steel 1018": {
        "category": "Carbon Steel",
        "density_g_cm3": 7.87,
        "hardness_hb": 126,
        "vc_m_min": {"carbide": 110.0, "coated_carbide": 150.0, "hss": 32.0, "ceramic": 220.0},
        "fz_base_mm": 0.032,
        "kc_n_mm2": 1800.0,
        "stepdown_factor": 0.25,
        "coolant_rec": "flood",
        "color_hex": "#7E8A97",
        "machinability_rating": 72,
    },
    "Stainless Steel 304": {
        "category": "Stainless Steel",
        "density_g_cm3": 8.00,
        "hardness_hb": 201,
        "vc_m_min": {"carbide": 65.0, "coated_carbide": 95.0, "hss": 18.0, "ceramic": 140.0},
        "fz_base_mm": 0.024,
        "kc_n_mm2": 2200.0,
        "stepdown_factor": 0.18,
        "coolant_rec": "flood",
        "color_hex": "#9BA7B4",
        "machinability_rating": 45,
    },
    "Brass 360": {
        "category": "Copper Alloy",
        "density_g_cm3": 8.50,
        "hardness_hb": 78,
        "vc_m_min": {"carbide": 200.0, "coated_carbide": 240.0, "hss": 75.0, "ceramic": 260.0},
        "fz_base_mm": 0.050,
        "kc_n_mm2": 600.0,
        "stepdown_factor": 0.5,
        "coolant_rec": "off",
        "color_hex": "#C8A45D",
        "machinability_rating": 100,
    },
    "Copper C110": {
        "category": "Copper Alloy",
        "density_g_cm3": 8.94,
        "hardness_hb": 85,
        "vc_m_min": {"carbide": 150.0, "coated_carbide": 190.0, "hss": 55.0, "ceramic": 210.0},
        "fz_base_mm": 0.035,
        "kc_n_mm2": 950.0,
        "stepdown_factor": 0.35,
        "coolant_rec": "mist",
        "color_hex": "#C87D55",
        "machinability_rating": 65,
    },
    "Hardwood (Maple/Oak)": {
        "category": "Timber",
        "density_g_cm3": 0.72,
        "hardness_hb": 12,
        "vc_m_min": {"carbide": 400.0, "coated_carbide": 450.0, "hss": 180.0, "ceramic": 450.0},
        "fz_base_mm": 0.080,
        "kc_n_mm2": 180.0,
        "stepdown_factor": 0.75,
        "coolant_rec": "air",
        "color_hex": "#9B7653",
        "machinability_rating": 95,
    },
    "Acrylic (PMMA)": {
        "category": "Polymer",
        "density_g_cm3": 1.18,
        "hardness_hb": 22,
        "vc_m_min": {"carbide": 280.0, "coated_carbide": 300.0, "hss": 140.0, "ceramic": 300.0},
        "fz_base_mm": 0.060,
        "kc_n_mm2": 240.0,
        "stepdown_factor": 0.5,
        "coolant_rec": "air",
        "color_hex": "#66B8CC",
        "machinability_rating": 88,
    },
    "Plastic (Delrin/POM)": {
        "category": "Engineering Polymer",
        "density_g_cm3": 1.41,
        "hardness_hb": 28,
        "vc_m_min": {"carbide": 320.0, "coated_carbide": 350.0, "hss": 160.0, "ceramic": 350.0},
        "fz_base_mm": 0.065,
        "kc_n_mm2": 210.0,
        "stepdown_factor": 0.65,
        "coolant_rec": "air",
        "color_hex": "#D8DEE6",
        "machinability_rating": 96,
    },
}

MACHINE_PRESETS: dict[str, list[dict[str, Any]]] = {
    "milling": [
        {
            "machine_model": "Haas VF-2 3-Axis VMC",
            "controller": "fanuc",
            "axes": "X, Y, Z",
            "travel_x": 762.0,
            "travel_y": 406.0,
            "travel_z": 508.0,
            "max_spindle_rpm": 8100,
            "max_feed_rate": 16500.0,
            "spindle_power_kw": 22.4,
            "supported_operations": ["facing", "pocketing", "contour", "drilling", "slotting", "finishing"],
        },
        {
            "machine_model": "Tormach 1100MX",
            "controller": "linuxcnc",
            "axes": "X, Y, Z",
            "travel_x": 457.0,
            "travel_y": 279.0,
            "travel_z": 412.0,
            "max_spindle_rpm": 10000,
            "max_feed_rate": 5000.0,
            "spindle_power_kw": 1.5,
            "supported_operations": ["facing", "pocketing", "contour", "drilling", "slotting", "finishing"],
        },
        {
            "machine_model": "DMG MORI CMX 600 V",
            "controller": "siemens",
            "axes": "X, Y, Z",
            "travel_x": 600.0,
            "travel_y": 560.0,
            "travel_z": 510.0,
            "max_spindle_rpm": 12000,
            "max_feed_rate": 30000.0,
            "spindle_power_kw": 13.0,
            "supported_operations": ["facing", "pocketing", "contour", "drilling", "slotting", "finishing"],
        },
    ],
    "lathe": [
        {
            "machine_model": "Haas ST-10 CNC Turning Center",
            "controller": "fanuc",
            "axes": "X, Z",
            "travel_x": 200.0,
            "travel_y": 0.0,
            "travel_z": 406.0,
            "max_spindle_rpm": 6000,
            "max_feed_rate": 12000.0,
            "spindle_power_kw": 11.2,
            "supported_operations": ["facing", "turning", "grooving", "drilling", "threading"],
        },
        {
            "machine_model": "Tormach 8L Precision Lathe",
            "controller": "linuxcnc",
            "axes": "X, Z",
            "travel_x": 120.0,
            "travel_y": 0.0,
            "travel_z": 254.0,
            "max_spindle_rpm": 2500,
            "max_feed_rate": 3800.0,
            "spindle_power_kw": 1.5,
            "supported_operations": ["facing", "turning", "grooving", "drilling", "threading"],
        },
    ],
    "router": [
        {
            "machine_model": "Avid CNC PRO4848 Gantry Router",
            "controller": "grbl",
            "axes": "X, Y, Z",
            "travel_x": 1220.0,
            "travel_y": 1220.0,
            "travel_z": 200.0,
            "max_spindle_rpm": 24000,
            "max_feed_rate": 15000.0,
            "spindle_power_kw": 3.0,
            "supported_operations": ["profile", "pocketing", "drilling", "engraving"],
        },
        {
            "machine_model": "Shapeoko Pro XXL",
            "controller": "grbl",
            "axes": "X, Y, Z",
            "travel_x": 838.0,
            "travel_y": 838.0,
            "travel_z": 100.0,
            "max_spindle_rpm": 24000,
            "max_feed_rate": 10000.0,
            "spindle_power_kw": 1.2,
            "supported_operations": ["profile", "pocketing", "drilling", "engraving"],
        },
    ],
}

CONTROLLER_PROFILES: dict[str, dict[str, Any]] = {
    "grbl": {
        "name": "GRBL 1.1",
        "vendor": "Open Source CNC",
        "supports_tool_change_m6": False,
        "supports_canned_drilling": False,
        "supports_threading_g76": False,
        "file_extension": ".nc",
        "notes": "Expanded linear/pecking moves; no G81/G83 canned cycles.",
    },
    "fanuc": {
        "name": "Fanuc 0i-MF / 31i",
        "vendor": "FANUC",
        "supports_tool_change_m6": True,
        "supports_canned_drilling": True,
        "supports_threading_g76": True,
        "file_extension": ".nc",
        "notes": "Standard industrial ISO G-code with O-number header, G43 Hxx, G81/G83, G28.",
    },
    "siemens": {
        "name": "Siemens Sinumerik 828D / 840D",
        "vendor": "Siemens",
        "supports_tool_change_m6": True,
        "supports_canned_drilling": True,
        "supports_threading_g76": True,
        "file_extension": ".mpf",
        "notes": "Sinumerik dialect with semicolon comments, named tools, and G54-G59.",
    },
    "linuxcnc": {
        "name": "LinuxCNC / PathPilot",
        "vendor": "LinuxCNC",
        "supports_tool_change_m6": True,
        "supports_canned_drilling": True,
        "supports_threading_g76": True,
        "file_extension": ".ngc",
        "notes": "RS274NGC compliant with G64 path blending and G43 tool length comp.",
    },
}


def calculate_cutting_parameters(
    material_name: str,
    tool_diameter_mm: float,
    flutes: int,
    cutting_material: str,
    max_spindle_rpm: int,
    max_feed_rate: float,
    machine_type: str = "milling",
    stock_diameter_mm: float | None = None,
    stepover_pct: float = 45.0,
    cutting_depth_mm: float | None = None,
) -> dict[str, Any]:
    """Compute verified feeds, speeds, MRR, and cutting power using standard machining formulas."""
    mat = MATERIALS_DB.get(material_name, MATERIALS_DB["Aluminium 6061-T6"])
    vc = mat["vc_m_min"].get(cutting_material, mat["vc_m_min"]["carbide"])

    effective_diam = max(0.5, stock_diameter_mm if (machine_type == "lathe" and stock_diameter_mm) else tool_diameter_mm)
    raw_rpm = (1000.0 * vc) / (math.pi * effective_diam)
    spindle_rpm = int(max(300, min(max_spindle_rpm, round(raw_rpm / 50.0) * 50)))
    rpm_clamped = raw_rpm > max_spindle_rpm

    if machine_type == "lathe":
        feed_per_rev = round(mat["fz_base_mm"] * 2.5, 3)
        feed_rate = round(min(max_feed_rate, spindle_rpm * feed_per_rev), 1)
        plunge_rate = round(feed_rate * 0.45, 1)
    else:
        diam_scale = min(1.5, max(0.35, tool_diameter_mm / 6.0))
        fz = mat["fz_base_mm"] * diam_scale
        feed_rate = round(min(max_feed_rate, spindle_rpm * max(1, flutes) * fz), 1)
        plunge_rate = round(feed_rate * 0.35, 1)

    rec_depth = round(min(tool_diameter_mm * mat["stepdown_factor"], 6.0), 2)
    ap = cutting_depth_mm if (cutting_depth_mm and cutting_depth_mm > 0) else rec_depth
    ae = tool_diameter_mm * (stepover_pct / 100.0)
    mrr_cm3_min = round((ap * ae * feed_rate) / 1000.0, 2)
    spindle_efficiency = 0.85
    power_kw = round((mrr_cm3_min * mat["kc_n_mm2"]) / (60000.0 * spindle_efficiency), 2)

    return {
        "recommended_vc_m_min": vc,
        "calculated_raw_rpm": int(round(raw_rpm)),
        "spindle_speed": spindle_rpm,
        "rpm_clamped_to_machine": rpm_clamped,
        "feed_rate": feed_rate,
        "plunge_rate": plunge_rate,
        "recommended_stepdown": rec_depth,
        "mrr_cm3_min": mrr_cm3_min,
        "estimated_power_kw": power_kw,
        "recommended_coolant": mat["coolant_rec"],
        "material_properties": mat,
    }
