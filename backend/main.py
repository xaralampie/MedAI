import os
import re
import uuid
import shutil
import json
from pathlib import Path
from typing import Optional, List, Dict, Any
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, field_validator
from backend.database import get_connection, init_db

from backend.ai_bridge import analyze_ultrasound, transcribe_audio, generate_final_report

app = FastAPI(title="MedAI Ultrasound API")


@app.on_event("startup")
def startup():
    init_db()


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


def extract_birth_date_from_embg(embg: Optional[str]) -> Optional[str]:
    """Автоматски го вади датумот на раѓање (ДД.ММ.ГГГГ) од 13-цифрен ЕМБГ."""
    if not embg or not re.fullmatch(r"\d{13}", embg):
        return None
    day = embg[0:2]
    month = embg[2:4]
    year_part = int(embg[4:7])
    year = f"1{embg[4:7]}" if year_part >= 900 else f"2{embg[4:7]}"
    return f"{day}.{month}.{year}"


def validate_embg_value(embg: Optional[str]) -> Optional[str]:
    if embg is None:
        return None
    cleaned = re.sub(r"\s+", "", embg)
    if cleaned == "":
        return None
    if not re.fullmatch(r"\d{13}", cleaned):
        raise ValueError("ЕМБГ мора да содржи точно 13 цифри.")
    return cleaned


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


class ReportSaveRequest(BaseModel):
    study_id: str
    patient_id: Optional[int] = None
    embg: Optional[str] = None
    full_name: Optional[str] = None
    birth_date: Optional[str] = None
    doctor_notes: str = ""
    final_report: str

    @field_validator("embg")
    @classmethod
    def check_embg(cls, v: Optional[str]) -> Optional[str]:
        return validate_embg_value(v)


class PatientCreate(BaseModel):
    full_name: str
    embg: Optional[str] = None
    ezbo: Optional[str] = None
    birth_date: Optional[str] = None
    sex: Optional[str] = None

    @field_validator("embg")
    @classmethod
    def check_embg(cls, v: Optional[str]) -> Optional[str]:
        return validate_embg_value(v)


def _fetch_studies_for_patient(conn, patient_id: int) -> List[Dict[str, Any]]:
    studies = conn.execute(
        """
        SELECT
            s.id,
            s.study_id,
            s.classification,
            s.confidence,
            s.birads_code,
            s.lesion_dimensions,
            s.mask_coverage_pct,
            s.created_at,
            s.result_json,
            r.doctor_notes,
            r.final_report
        FROM studies s
        LEFT JOIN reports r ON r.study_id = s.study_id
        WHERE s.patient_id = ?
        ORDER BY s.created_at DESC
        """,
        (patient_id,)
    ).fetchall()

    results = []
    for study in studies:
        item = dict(study)
        parsed = json.loads(item["result_json"]) if item.get("result_json") else {}
        item["result"] = parsed
        if not item.get("birads_code") and isinstance(parsed.get("birads"), dict):
            item["birads_code"] = parsed["birads"].get("code")
        if not item.get("lesion_dimensions"):
            item["lesion_dimensions"] = parsed.get("lesion_dimensions")
        if item.get("mask_coverage_pct") is None:
            item["mask_coverage_pct"] = parsed.get("mask_coverage_pct", 0.0)
        item.pop("result_json", None)
        results.append(item)

    return results


@app.post("/api/patients")
def create_patient(payload: PatientCreate):
    full_name = payload.full_name.strip()
    if not full_name:
        raise HTTPException(status_code=400, detail="Името и презимето се задолжителни.")

    birth_date = payload.birth_date or extract_birth_date_from_embg(payload.embg)

    with get_connection() as conn:
        if payload.embg:
            existing = conn.execute(
                "SELECT * FROM patients WHERE embg = ?",
                (payload.embg,)
            ).fetchone()
            if existing:
                return dict(existing)

        patient_code = f"PT-{uuid.uuid4().hex[:6].upper()}"
        cursor = conn.execute(
            """
            INSERT INTO patients (patient_code, embg, ezbo, full_name, birth_date, sex)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                patient_code,
                payload.embg,
                payload.ezbo,
                full_name,
                birth_date,
                payload.sex
            )
        )
        patient_id = cursor.lastrowid
        patient = conn.execute(
            "SELECT * FROM patients WHERE id = ?",
            (patient_id,)
        ).fetchone()

    return dict(patient)


@app.get("/api/patients")
def get_patients():
    with get_connection() as conn:
        patients = conn.execute(
            "SELECT * FROM patients ORDER BY created_at DESC"
        ).fetchall()

    return [dict(patient) for patient in patients]


@app.get("/api/patients/search")
def search_patients(q: str = Query("", description="ЕМБГ или Име и презиме")):
    term = q.strip()
    with get_connection() as conn:
        if not term:
            rows = conn.execute(
                "SELECT * FROM patients ORDER BY created_at DESC LIMIT 20"
            ).fetchall()
        elif term.isdigit():
            rows = conn.execute(
                """
                SELECT * FROM patients
                WHERE embg LIKE ?
                ORDER BY created_at DESC
                """,
                (f"%{term}%",)
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT * FROM patients
                WHERE LOWER(full_name) LIKE ? OR LOWER(patient_code) LIKE ?
                ORDER BY created_at DESC
                """,
                (f"%{term.lower()}%", f"%{term.lower()}%")
            ).fetchall()

        response = []
        for row in rows:
            p = dict(row)
            p["studies"] = _fetch_studies_for_patient(conn, p["id"])
            response.append(p)

    return response


@app.get("/api/patients/{patient_id}")
def get_patient(patient_id: int):
    with get_connection() as conn:
        patient = conn.execute(
            "SELECT * FROM patients WHERE id = ?",
            (patient_id,)
        ).fetchone()

    if patient is None:
        raise HTTPException(status_code=404, detail="Patient not found")

    return dict(patient)


@app.get("/api/patients/{patient_id}/studies")
def get_patient_studies(patient_id: int):
    with get_connection() as conn:
        patient = conn.execute(
            "SELECT id FROM patients WHERE id = ?",
            (patient_id,)
        ).fetchone()

        if patient is None:
            raise HTTPException(status_code=404, detail="Patient not found")

        return _fetch_studies_for_patient(conn, patient_id)


@app.get("/api/studies/{study_id}")
def get_study(study_id: str):
    with get_connection() as conn:
        study = conn.execute(
            """
            SELECT
                s.*,
                p.full_name AS patient_name,
                p.embg AS patient_embg,
                p.birth_date AS patient_birth_date,
                p.patient_code,
                r.doctor_notes,
                r.final_report
            FROM studies s
            LEFT JOIN patients p ON p.id = s.patient_id
            LEFT JOIN reports r ON r.study_id = s.study_id
            WHERE s.study_id = ?
            ORDER BY r.created_at DESC
            LIMIT 1
            """,
            (study_id,)
        ).fetchone()

    if study is None:
        raise HTTPException(status_code=404, detail="Study not found")

    result = dict(study)
    if result.get("result_json"):
        result["result"] = json.loads(result["result_json"])

    return result


@app.post("/api/analyze-image")
async def api_analyze_image(
    image: UploadFile = File(...),
    patient_id: int = Form(...)
):
    with get_connection() as conn:
        patient = conn.execute(
            "SELECT id FROM patients WHERE id = ?",
            (patient_id,)
        ).fetchone()

    if patient is None:
        raise HTTPException(status_code=404, detail="Patient not found")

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
    birads_code = result.get("birads", {}).get("code") if isinstance(result.get("birads"), dict) else None

    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO studies (
                study_id, patient_id, classification, confidence,
                birads_code, lesion_dimensions, mask_coverage_pct,
                result_json, original_image_path
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                study_id,
                patient_id,
                result.get("classification"),
                result.get("confidence"),
                birads_code,
                result.get("lesion_dimensions"),
                result.get("mask_coverage_pct"),
                json.dumps(result),
                str(saved_path)
            )
        )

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
    with get_connection() as conn:
        study = conn.execute(
            "SELECT study_id FROM studies WHERE study_id = ?",
            (payload.study_id,)
        ).fetchone()

    if study is None:
        raise HTTPException(status_code=404, detail="Study not found")

    final_text = generate_final_report(payload.model_dump())

    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO reports (study_id, doctor_notes, final_report)
            VALUES (?, ?, ?)
            ON CONFLICT(study_id) DO UPDATE SET
                doctor_notes = excluded.doctor_notes,
                final_report = excluded.final_report,
                updated_at = CURRENT_TIMESTAMP
            """,
            (payload.study_id, payload.doctor_notes, final_text)
        )

    return {"final_report": final_text}


@app.post("/api/reports/save")
def save_report_to_record(payload: ReportSaveRequest):
    if not payload.final_report.strip():
        raise HTTPException(status_code=400, detail="Извештајот не може да биде празен.")

    with get_connection() as conn:
        study = conn.execute(
            "SELECT * FROM studies WHERE study_id = ?",
            (payload.study_id,)
        ).fetchone()

        if study is None:
            raise HTTPException(status_code=404, detail="Прегледот (study_id) не е пронајден.")

        target_patient_id = study["patient_id"]

        # Ако е внесен ЕМБГ, проверува дали постои картон со тој ЕМБГ или го ажурира тековниот пациент
        if payload.embg:
            existing_by_embg = conn.execute(
                "SELECT * FROM patients WHERE embg = ?",
                (payload.embg,)
            ).fetchone()

            if existing_by_embg:
                target_patient_id = existing_by_embg["id"]
                conn.execute(
                    "UPDATE studies SET patient_id = ? WHERE study_id = ?",
                    (target_patient_id, payload.study_id)
                )
            else:
                birth_date = payload.birth_date or extract_birth_date_from_embg(payload.embg)
                conn.execute(
                    """
                    UPDATE patients
                    SET embg = ?,
                        birth_date = COALESCE(?, birth_date),
                        full_name = COALESCE(NULLIF(?, ''), full_name)
                    WHERE id = ?
                    """,
                    (
                        payload.embg,
                        birth_date,
                        (payload.full_name or "").strip(),
                        target_patient_id
                    )
                )

        conn.execute(
            """
            INSERT INTO reports (study_id, doctor_notes, final_report)
            VALUES (?, ?, ?)
            ON CONFLICT(study_id) DO UPDATE SET
                doctor_notes = excluded.doctor_notes,
                final_report = excluded.final_report,
                updated_at = CURRENT_TIMESTAMP
            """,
            (payload.study_id, payload.doctor_notes, payload.final_report.strip())
        )

        patient = conn.execute(
            "SELECT * FROM patients WHERE id = ?",
            (target_patient_id,)
        ).fetchone()

    return {
        "status": "saved",
        "study_id": payload.study_id,
        "patient": dict(patient) if patient else None
    }


FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"
if not FRONTEND_DIST.exists():
    FRONTEND_DIST = BASE_DIR.parent / "medai-frontend" / "dist"

if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")

    @app.get("/")
    def serve_frontend():
        return FileResponse(str(FRONTEND_DIST / "index.html"))