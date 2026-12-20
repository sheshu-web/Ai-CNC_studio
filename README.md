# AI CNC Studio

## Live demo

**[Open live demo (sample projects)](https://muse.ai/s/ai-cnc-studio-lxl6xm506xjoxtxf/GCprm8tBbjOGn0Px7yqLILfUUjIqnf9yBqCqE-mGUWY)**

Sample projects demo with 8 CAD projects, drawing, toolpath and G-code views. Creating new projects / new G-code generation runs with the local backend.

## What it is

AI CNC Studio is a CAD/CAM workstation that takes a part design toward manufacturing in one place: 3D CAD model, technical drawing, toolpath generation and validated G-code.

## Problem it solves

Manual CNC G-code programming is slow and error-prone. AI CNC Studio generates machine instructions from part inputs, reducing programming time and errors, with collision/travel-limit checks and qualified machinist review before cutting.

## Tools used

- Frontend: React, TypeScript, Tailwind CSS, Three.js
- Backend: Python FastAPI with CadQuery / Open CASCADE
- Output: G-code (NC) generation and backplotting

**From Design to Manufacturing. Powered by AI.**

AI CNC Studio is a production-oriented CAD/CAM manufacturing workstation combining Open CASCADE B-Rep solid modeling, computational Shapely CAM toolpath generation, real-time Three.js 3D CAD & machining simulation, Monaco G-code postprocessing, and server-side Google Gemini multimodal drawing analysis.

## Architecture

- **Frontend (`frontend/`)**: React 18, TypeScript, Tailwind CSS, Three.js, Lucide Icons, and Monaco Editor (`@monaco-editor/react`).
- **Backend (`backend/`)**: Python 3.12, FastAPI, Pydantic, CadQuery / Open CASCADE (`OCP`), Trimesh, Shapely, `ezdxf`, ReportLab, and `google-genai`.

## Synchronized Sample Projects

- **SAMPLE 01 (`sample-01-2d-plate`)**: 2D Engineering Drawing of a `160 × 100 × 12 mm` 6061-T6 Aluminium Mounting Plate with 4× Ø10.5 mm through holes at `(20,20)`, `(140,20)`, `(20,80)`, `(140,80)` and `2.0 mm × 45°` chamfers.
- **SAMPLE 02 (`sample-02-3d-plate`)**: Matching 3D Open CASCADE B-Rep CAD model of the identical component, plus 5 additional sample parts (Spur Gear, Stepped Shaft, L-Bracket, Circular Flange, Electronics Enclosure, Bearing Housing).

## Local Setup & Run

### 1. Backend (FastAPI + Open CASCADE + CAM)

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Optional: Set `GEMINI_API_KEY` in your environment or configure it server-side via **Settings → Server-Side Gemini API Configuration**. When unset, AI Engineering Analysis runs honestly in `geometric_inspector` mode without inventing missing dimensions.

### 2. Frontend (Vite + React + TypeScript)

```powershell
cd frontend
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests directly to `http://127.0.0.1:8000`.

### 3. Production Build & Tests

```powershell
# Backend tests
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend TypeScript check & production bundle
cd ..\frontend
npm run build
```

## Machining Safety Mandate

All generated NC / G-code programs enforce pre-download collision/travel-limit validation and require:
1. Qualified machinist review of tooling, workholding, and cutting parameters.
2. Machine-specific controller & WCS verification.
3. Controlled dry-run execution prior to live spindle stock cutting.
