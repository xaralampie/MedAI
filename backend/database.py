import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "medai.db"


def get_connection():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def init_db():
    with get_connection() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS patients (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_code TEXT UNIQUE NOT NULL,
                embg TEXT UNIQUE,
                ezbo TEXT,
                full_name TEXT NOT NULL,
                birth_date TEXT,
                sex TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS studies (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                study_id TEXT UNIQUE NOT NULL,
                patient_id INTEGER NOT NULL,
                classification TEXT,
                confidence REAL,
                birads_code TEXT,
                lesion_dimensions TEXT,
                mask_coverage_pct REAL,
                result_json TEXT,
                original_image_path TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (patient_id) REFERENCES patients(id)
                    ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                study_id TEXT UNIQUE NOT NULL,
                doctor_notes TEXT,
                final_report TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (study_id) REFERENCES studies(study_id)
                    ON DELETE CASCADE
            );
        """)

        # Безбедна миграција за постоечка medai.db база (без губење стари податоци)
        patient_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(patients)").fetchall()
        }
        if "embg" not in patient_cols:
            conn.execute("ALTER TABLE patients ADD COLUMN embg TEXT")
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_embg ON patients(embg)")
        if "ezbo" not in patient_cols:
            conn.execute("ALTER TABLE patients ADD COLUMN ezbo TEXT")

        study_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(studies)").fetchall()
        }
        if "birads_code" not in study_cols:
            conn.execute("ALTER TABLE studies ADD COLUMN birads_code TEXT")
        if "lesion_dimensions" not in study_cols:
            conn.execute("ALTER TABLE studies ADD COLUMN lesion_dimensions TEXT")
        if "mask_coverage_pct" not in study_cols:
            conn.execute("ALTER TABLE studies ADD COLUMN mask_coverage_pct REAL")

        report_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(reports)").fetchall()
        }
        if "doctor_notes" not in report_cols:
            conn.execute("ALTER TABLE reports ADD COLUMN doctor_notes TEXT")
        if "updated_at" not in report_cols:
            conn.execute("ALTER TABLE reports ADD COLUMN updated_at TEXT DEFAULT CURRENT_TIMESTAMP")