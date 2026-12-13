import os
import uuid
import shutil
from pathlib import Path
from typing import Optional, List, Dict, Any
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from backend.ai_bridge import analyze_ultrasound, transcribe_audio, generate_final_report

app = FastAPI(title="MedAI Ultrasound API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
STATIC_DIR.mkdir(exist_ok=True)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


class ReportRequest(BaseModel):
    study_id: str
    classification: str
    confidence: float
    initial_draft: str
    doctor_notes: str = ""
    lesion_dimensions: Optional[str] = None
    mask_coverage_pct: Optional[float] = 0.0
    birads: Optional[Dict[str, Any]] = None
    xai_metrics: Optional[List[Dict[str, Any]]] = None


@app.post("/api/analyze-image")
async def api_analyze_image(image: UploadFile = File(...)):
    study_id = f"US-{uuid.uuid4().hex[:6].upper()}"
    ext = Path(image.filename).suffix or ".png"
    saved_path = STATIC_DIR / f"{study_id}_input{ext}"

    with open(saved_path, "wb") as buffer:
        shutil.copyfileobj(image.file, buffer)

    result = analyze_ultrasound(
        image_path=str(saved_path),
        static_dir=str(STATIC_DIR),
        study_id=study_id
    )
    result["original_image_url"] = f"/static/{saved_path.name}"
    return result


@app.post("/api/transcribe")
async def api_transcribe(audio: UploadFile = File(...)):
    temp_name = f"audio_{uuid.uuid4().hex[:6]}.webm"
    temp_path = STATIC_DIR / temp_name

    try:
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(audio.file, buffer)

        try:
            text = transcribe_audio(str(temp_path))
            return {"transcript": text}
        except RuntimeError as e:
            raise HTTPException(status_code=502, detail=str(e))
    finally:
        if temp_path.exists():
            temp_path.unlink()


@app.post("/api/generate-report")
async def api_generate_report(payload: ReportRequest):
    final_text = generate_final_report(payload.model_dump())
    return {"final_report": final_text}


FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"
if not FRONTEND_DIST.exists():
    FRONTEND_DIST = BASE_DIR.parent / "medai-frontend" / "dist"

if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")

    @app.get("/")
    def serve_frontend():
        return FileResponse(str(FRONTEND_DIST / "index.html"))