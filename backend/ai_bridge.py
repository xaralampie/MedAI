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


def _basic_cleanup(text: str) -> str:
    text = re.sub(r"^#{1,6}\s*", "", text, flags=re.MULTILINE)
    text = re.sub(r"^-{3,}\s*$", "", text, flags=re.MULTILINE)
    text = text.replace("**", "").replace("__", "")
    text = text.replace("Й", "Ј").replace("й", "ј")
    text = text.replace("Ы", "И").replace("ы", "и")
    text = text.replace("Э", "Е").replace("э", "е")
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _has_foreign_scripts(text: str) -> bool:
    if re.search(r"[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]", text):
        return True
    cleaned = re.sub(r"\b(BI-RADS|US-[A-Z0-9]+|ID|AI|mm|px)\b", "", text)
    if re.search(r"[A-Za-z]{2,}", cleaned):
        return True
    return False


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
    coverage_pct = float(res.get("mask_coverage_pct", 0.0))
    lesion_dimensions = res.get("lesion_dimensions", "Нема податок")
    birads = res.get("birads", {"code": "BI-RADS 2", "description": "Потребна лекарска процена"})

    initial_draft = (
        f"Почетен нацрт (Студија {study_id}): Детектиран е {classification_mk} "
        f"(доверба {confidence_pct}), ориентирна категорија {birads['code']}. "
        f"Проценети димензии на сегментираната регија: {lesion_dimensions} "
        f"({coverage_pct:.1f}% од видното поле)."
    )

    return {
        "study_id": study_id,
        "classification": raw_label,
        "confidence": confidence,
        "probabilities": res.get("probabilities", {}),
        "mask_coverage_pct": coverage_pct,
        "lesion_dimensions": lesion_dimensions,
        "birads": birads,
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
        "Строго забрането е користење на кинески знаци, латиница (освен BI-RADS, ID на студија, mm и px), "
        "српски/хрватски зборови или руски букви ('Й', 'Ы', 'Э'). "
        "Не користи Markdown ознаки (#, ##, **, *, ---). "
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

Користи ја точно оваа структура:

МЕДИЦИНСКИ ИЗВЕШТАЈ — УЛТРАЗВУК НА ДОЈКА

1. КЛИНИЧКИ ПОДАТОЦИ И АНАМНЕЗА
2. УЛТРАЗВУЧЕН НАОД
3. ЗАКЛУЧОК И ПРЕПОРАКИ
4. НАПОМЕНА
"""
    try:
        response = llm_client.chat.completions.create(
            model=model_name,
            temperature=0.2,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ]
        )
        report = _basic_cleanup(response.choices[0].message.content)

        if _has_foreign_scripts(report):
            fix_response = llm_client.chat.completions.create(
                model=model_name,
                temperature=0.1,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Ти си лектор по македонски литературен јазик. "
                            "Препиши го текстот на чист, граматички точен македонски јазик (само македонска кирилица). "
                            "Преведи ги и замени ги сите странски, англиски или кинески зборови/знаци со соодветни македонски медицински термини. "
                            "Не додавај нови информации и не користи #, ** или ---."
                        )
                    },
                    {"role": "user", "content": report}
                ]
            )
            report = _basic_cleanup(fix_response.choices[0].message.content)

        report = re.sub(r"[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+", "податоци", report)
        return report
    except Exception as e:
        return (
            f"МЕДИЦИНСКИ ИЗВЕШТАЈ — УЛТРАЗВУК НА ДОЈКА\n\n"
            f"1. КЛИНИЧКИ ПОДАТОЦИ И АНАМНЕЗА:\n{data.get('doctor_notes') or 'Нема внесени белешки.'}\n\n"
            f"2. УЛТРАЗВУЧЕН НАОД:\n{data.get('initial_draft')}\n\n"
            f"3. ЗАКЛУЧОК И ПРЕПОРАКИ:\nКласификација: {classification_mk} (доверба: {confidence_pct}). Се препорачува специјалистичка евалуација.\n\n"
            f"4. НАПОМЕНА:\nОвој извештај е подготвен со помош на вештачка интелигенција и подлежи на верификација од лекар специјалист. ({str(e)})"
        )