import os
import re
import base64
from pathlib import Path
from dotenv import load_dotenv
from openai import OpenAI

from src.vision import predict_ultrasound

load_dotenv()

llm_client = OpenAI(
    base_url=os.getenv("LITELLM_BASE_URL"),
    api_key=os.getenv("LITELLM_API_KEY")
)


def _clean_report_text(text: str) -> str:
    # Отстранува Markdown ознаки (#, **, __, ---)
    text = re.sub(r"^#{1,6}\s*", "", text, flags=re.MULTILINE)
    text = re.sub(r"^-{3,}\s*$", "", text, flags=re.MULTILINE)
    text = text.replace("**", "").replace("__", "")
    # Заменува чести руски/туѓи букви со македонски
    text = text.replace("Й", "Ј").replace("й", "ј")
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def analyze_ultrasound(image_path: str, static_dir: str, study_id: str) -> dict:
    res = predict_ultrasound(image_path)

    mask_url = ""
    if res.get("mask_base64"):
        mask_filename = f"{study_id}_mask.png"
        mask_path = Path(static_dir) / mask_filename
        mask_path.write_bytes(base64.b64decode(res["mask_base64"]))
        mask_url = f"/static/{mask_filename}"

    label_map = {
        "benign": "бениген наод",
        "malignant": "малиген наод",
        "normal": "уреден (нормален) наод",
    }
    raw_label = res["label"]
    classification_mk = label_map.get(raw_label.lower(), raw_label)
    confidence = float(res["confidence"])
    confidence_pct = f"{confidence * 100:.2f}%"

    initial_draft = (
        f"Почетен нацрт (Студија {study_id}): На ултразвучната снимка на дојка е детектиран "
        f"наод класифициран како '{classification_mk}' со проценета доверба од {confidence_pct}. "
        f"Потребна е клиничка корелација и дополнителни белешки од лекар."
    )

    return {
        "study_id": study_id,
        "classification": raw_label,
        "confidence": confidence,
        "mask_url": mask_url,
        "initial_draft": initial_draft
    }


def transcribe_audio(audio_path: str) -> str:
    try:
        with open(audio_path, "rb") as audio_file:
            transcript = llm_client.audio.transcriptions.create(
                model=os.getenv("WHISPER_MODEL", "whisper"),
                file=audio_file
            )
            return transcript.text
    except Exception as e:
        return f"[Тест транскрипција]: Пациентката пријавува палпабилна промена во лева дојка. ({str(e)})"


def generate_final_report(data: dict) -> str:
    model_name = os.getenv("QWEN_MODEL") or os.getenv("MODEL_NAME", "qwen4-8")
    confidence_val = float(data.get("confidence", 0.0))
    confidence_pct = f"{confidence_val * 100:.2f}%"

    label_map = {
        "benign": "бениген наод",
        "malignant": "малиген наод",
        "normal": "уреден (нормален) наод",
    }
    raw_cls = str(data.get("classification", ""))
    classification_mk = label_map.get(raw_cls.lower(), raw_cls)

    system_prompt = (
        "Ти си медицински асистент за ултразвук на дојка во Република Северна Македонија. "
        "Пишувај ИСКЛУЧИВО на стандарден македонски литературен јазик и исклучиво на македонска кирилица. "
        "Строго забрането е користење на латиница (освен за ID кодот на студијата), српски или хрватски зборови "
        "(како 'okvir', 'праћење', 'подаци') или руски букви ('Й', 'Ы', 'Э'). "
        "Строго забрането е користење на Markdown форматирање: не користи #, ##, ###, **, *, или ---. "
        "Пишувај чист, уреден професионален медицински текст со обични големи букви за насловите. "
        "Не измислувај терапии, дози или рокови што не се наведени во белешките."
    )

    user_prompt = f"""
Состави чист, структуриран медицински извештај на македонски јазик (само кирилица, без #, без ** и без ---).

Податоци:
- Студија број: {data.get('study_id')}
- Класификација: {classification_mk}
- Проценета доверба: {confidence_pct}
- Почетен нацрт: {data.get('initial_draft')}
- Клинички белешки од доктор: {data.get('doctor_notes') or 'Нема дополнителни белешки.'}

Користи ја точно оваа структура без симболи за форматирање:

МЕДИЦИНСКИ ИЗВЕШТАЈ — УЛТРАЗВУК НА ДОЈКА

1. КЛИНИЧКИ ПОДАТОЦИ И АНАМНЕЗА
2. УЛТРАЗВУЧЕН НАОД
3. ЗАКЛУЧОК И ПРЕПОРАКИ
4. НАПОМЕНА
"""
    try:
        response = llm_client.chat.completions.create(
            model=model_name,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ]
        )
        return _clean_report_text(response.choices[0].message.content)
    except Exception as e:
        return (
            f"МЕДИЦИНСКИ ИЗВЕШТАЈ — УЛТРАЗВУК НА ДОЈКА\n\n"
            f"1. КЛИНИЧКИ ПОДАТОЦИ И АНАМНЕЗА:\n{data.get('doctor_notes') or 'Нема внесени белешки.'}\n\n"
            f"2. УЛТРАЗВУЧЕН НАОД:\n{data.get('initial_draft')}\n\n"
            f"3. ЗАКЛУЧОК И ПРЕПОРАКИ:\nКласификација: {classification_mk} (доверба: {confidence_pct}). Се препорачува специјалистичка евалуација.\n\n"
            f"4. НАПОМЕНА:\nОвој извештај е подготвен со помош на вештачка интелигенција и подлежи на верификација од лекар специјалист. ({str(e)})"
        )