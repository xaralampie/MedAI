import os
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


def analyze_ultrasound(image_path: str, static_dir: str, study_id: str) -> dict:
    res = predict_ultrasound(image_path)

    mask_url = ""
    if res.get("mask_base64"):
        mask_filename = f"{study_id}_mask.png"
        mask_path = Path(static_dir) / mask_filename
        mask_path.write_bytes(base64.b64decode(res["mask_base64"]))
        mask_url = f"/static/{mask_filename}"

    classification = res["label"]
    confidence = float(res["confidence"])
    confidence_pct = f"{confidence * 100:.2f}%"
    coverage_pct = float(res.get("mask_coverage_pct", 0.0))

    initial_draft = (
        f"Почетен AI нацрт (Студија {study_id}): На ултразвучната снимка на дојка е детектиран "
        f"наод класифициран како '{classification}' со проценета доверба од {confidence_pct}. "
        f"Потребна е клиничка корелација и дополнителни белешки од лекар."
    )

    return {
        "study_id": study_id,
        "classification": classification,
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

    system_prompt = (
        "Ти си медицински AI асистент за ултразвук на дојка. "
        "Пишувај исклучиво на правилен македонски јазик (кирилица во целиот текст). "
        "Не користи англиски зборови, латински фрази или мешани зборови како "
        "'МЕДИЦИСКИ ИЗВЕШТАЙ', 'симптомatology', 'maligno', 'бенign', 'фолуирање', 'tiempo', 'замона' или 'лекаrot'. "
        "Користи соодветни македонски термини како 'бенигно', 'малигно', 'контролен преглед / следење', 'замена' и 'лекарот'. "
        "Довербата на моделот секогаш прикажувај ја само форматирана како процент на две децимали. "
        "Ако во белешките на докторот има нецелосни или неодредени податоци (на пр. неспецифицирана терапија или времетраење), "
        "не измислувај терапии, дози или рокови — остави јасно место за потврда и дополнување од лекар."
    )

    user_prompt = f"""
        Врз основа на наодот од ултразвук на дојка и белешките од докторот, состави јасен, структуриран медицински извештај на македонски јазик.

        Податоци:
        - Студија ID: {data.get('study_id')}
        - Класификација од модел: {data.get('classification')}
        - Проценета доверба на моделот: {confidence_pct}
        - Почетен нацрт: {data.get('initial_draft')}
        - Дополнителни клинички белешки од доктор: {data.get('doctor_notes') or 'Нема дополнителни белешки.'}

        Структурирај го извештајот со следните секции:
        1. КЛИНИЧКИ ПОДАТОЦИ И АНАМНЕЗА
        2. УЛТРАЗВУЧЕН НАОД
        3. ЗАКЛУЧОК И ПРЕПОРАКИ
        4. НАПОМЕНА (наведи дека ова е AI-помошен нацрт што подлежи на верификација од лекар специјалист).

        Не измислувај нови мерења, терапии, времетраења или дијагнози што не се наведени.
        """
    try:
        response = llm_client.chat.completions.create(
            model=model_name,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ]
        )
        return response.choices[0].message.content
    except Exception as e:
        return (
            f"1. КЛИНИЧКИ ПОДАТОЦИ:\n{data.get('doctor_notes') or 'Нема внесени белешки.'}\n\n"
            f"2. УЛТРАЗВУЧЕН НАОД:\n{data.get('initial_draft')}\n\n"
            f"3. ЗАКЛУЧОК:\nКласификација: {data.get('classification')} (доверба: {confidence_pct}). Се препорачува специјалистичка евалуација.\n\n"
            f"4. НАПОМЕНА:\nИстражувачки AI прототип (LLM fallback: {str(e)})."
        )