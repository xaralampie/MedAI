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
    birads = res.get("birads", {
        "code": None,
        "description": "Потребна е процена од лекар специјалист."
    })

    initial_draft = (
        f"AI анализа на ултразвучна слика: предвидена класа {classification_mk} "
        f"(проценета доверба {confidence_pct}). "
        f"Проценета површина на сегментираната регија: {coverage_pct:.1f}%. "
        f"Проценети димензии: {lesion_dimensions}. "
        "BI-RADS категорија не е одредена од AI моделот."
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
            raise RuntimeError(f"Транскрипцијата не успеа: {str(e)}")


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
    classification_mk = label_map.get(raw_cls.lower(), "непозната класификација")

    doctor_notes = str(data.get("doctor_notes") or "").strip()
    initial_draft = str(data.get("initial_draft") or "").strip()
    study_id = str(data.get("study_id") or "Нема податок")

    system_prompt = """
Ти си асистент за подготовка на медицинска документација за ултразвук на дојка.

ПИШУВАЈ:
- Исклучиво на стандарден македонски литературен јазик.
- Исклучиво на македонска кирилица, освен кратенката BI-RADS, идентификаторите и мерните единици.
- Јасно, професионално и граматички правилно.
- Без Markdown форматирање.

СТРОГИ ПРАВИЛА:
1. Користи ги само информациите што се доставени во влезните податоци.
2. Не измислувај симптоми, анамнеза, морфолошки карактеристики или резултати.
3. Ако некој податок недостасува, напиши дека не е доставен.
4. Не заклучувај дека пациентот има рак или друга потврдена болест.
5. Класификацијата и довербата се резултати од AI модел, а не потврдена медицинска дијагноза.
6. Не претставувај моделска процена како официјална BI-RADS категорија.
   BI-RADS категорија може да биде наведена како официјална само ако е експлицитно потврдена од лекар.
7. Не измислувај терапија, дози, рокови или конкретни медицински препораки.
8. Не додавај placeholder текст, инструкции за пополнување или коментари кон корисникот.
9. Не повторувај неразбирливи клинички белешки како да се точни медицински информации.
10. Не додавај непотребни информации за органи или структури што не се опишани.
11. Не копирај го почетниот AI нацрт дословно.
12. Не повторувај ги истите податоци во повеќе секции.
13. Разликувај ги резултатите од AI моделот од потврдените клинички наоди.
14. Не наведувај BI-RADS категорија, бидејќи не е одредена од радиолог.
15. Димензиите и површината на маската прикажи ги како технички процени од AI моделот, не како клинички потврдени мерења.

Извештајот мора да содржи:

МЕДИЦИНСКИ ИЗВЕШТАЈ — УЛТРАЗВУК НА ДОЈКА

1. КЛИНИЧКИ ПОДАТОЦИ И АНАМНЕЗА
2. УЛТРАЗВУЧЕН НАОД
3. ЗАКЛУЧОК И ПРЕПОРАКИ
4. НАПОМЕНА

Во напомената задолжително наведи дека извештајот е AI-генериран и бара проверка и потврда од лекар специјалист.
"""

    user_prompt = f"""
Податоци за подготовка на извештајот:

Број на студија: {study_id}

AI класификација: {classification_mk}

AI проценета доверба: {confidence_pct}

Податоци од AI анализа:
{initial_draft or "Нема достапен почетен нацрт."}

Клинички белешки од лекар:
{doctor_notes or "Нема дополнителни клинички белешки."}

Подготви целосен извештај според зададената структура.
Не додавај информации што не се содржани во податоците.
Не прикажувај AI класификација како потврдена дијагноза.
Врати само текст на извештајот.
"""

    try:
        response = llm_client.chat.completions.create(
            model=model_name,
            temperature=0.1,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ]
        )

        report = response.choices[0].message.content or ""

        report = _basic_cleanup(report)

        if not report:
            raise ValueError("Моделот врати празен извештај.")

        if _has_foreign_scripts(report):
            fix_response = llm_client.chat.completions.create(
                model=model_name,
                temperature=0.1,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Лекторирај го следниот медицински извештај "
                            "на стандарден македонски литературен јазик. "
                            "Поправи ги правописните и граматичките грешки. "
                            "Не менувај медицински податоци, бројки или значење. "
                            "Не додавај нови информации. "
                            "Зачувај ги кратенките BI-RADS и мерните единици."
                        )
                    },
                    {"role": "user", "content": report}
                ]
            )

            report = fix_response.choices[0].message.content or report
            report = _basic_cleanup(report)

        return report

    except Exception:
        return (
            "МЕДИЦИНСКИ ИЗВЕШТАЈ — УЛТРАЗВУК НА ДОЈКА\n\n"
            "1. КЛИНИЧКИ ПОДАТОЦИ И АНАМНЕЗА\n"
            f"Број на студија: {study_id}\n"
            f"Клинички белешки: {doctor_notes or 'Нема доставени белешки.'}\n\n"
            "2. УЛТРАЗВУЧЕН НАОД\n"
            f"AI класификација: {classification_mk}\n"
            f"Проценета доверба на моделот: {confidence_pct}\n"
            f"{initial_draft}\n\n"
            "3. ЗАКЛУЧОК И ПРЕПОРАКИ\n"
            "Потребна е процена и интерпретација од лекар специјалист. "
            "AI класификацијата не претставува конечна дијагноза.\n\n"
            "4. НАПОМЕНА\n"
            "Овој извештај е подготвен со помош на вештачка интелигенција "
            "и задолжително бара проверка од лекар специјалист."
        )