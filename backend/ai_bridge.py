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
    cleaned = re.sub(
        r"\b(ACR|BI-RADS|B-mode|MHz|Core|Needle|Biopsy|CNB|US-[A-Z0-9]+|ID|AI|mm|cm|px|N63|N60|D24|D48|Z01|N64)\b",
        "",
        text
    )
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

    raw_cls = str(data.get("classification", "")).lower()
    label_map = {
        "benign": "бениген наод",
        "malignant": "суспектен малигнитет",
        "normal": "уреден (нормален) наод",
    }
    classification_mk = label_map.get(raw_cls, raw_cls)

    birads_obj = data.get("birads") or {}
    birads_code = birads_obj.get("code") or (
        "BI-RADS 5" if raw_cls == "malignant" else ("BI-RADS 3" if raw_cls == "benign" else "BI-RADS 1")
    )
    dimensions = data.get("lesion_dimensions") or "Не се дефинирани"
    coverage_pct = float(data.get("mask_coverage_pct") or 0.0)

    mkb_map = {
        "malignant": "N63 / D48.6",
        "benign": "N60.2 / D24",
        "normal": "Z01.8"
    }
    mkb_code = mkb_map.get(raw_cls, "N64.9")

    rec_map = {
        "malignant": "Индицирана е коре-иглена биопсија (Core Needle Biopsy - CNB) под ултразвучна контрола за хистопатолошка верификација и понатамошна евалуација од онколошки конзилиум.",
        "benign": "Се препорачува контролен ултразвучен преглед за 6 месеци заради следење на морфолошката стабилност на промената.",
        "normal": "Уреден ултрасонографски наод. Се препорачува редовна годишна скрининг контрола согласно возраста."
    }
    default_recommendation = rec_map.get(
        raw_cls,
        "Потребна е корелација со клиничкиот преглед и дополнителна дијагностика по проценка на радиолог."
    )

    xai_list = data.get("xai_metrics") or []
    xai_summary = "; ".join(
        f"{m.get('title', '')} ({m.get('detail', '')})" for m in xai_list if isinstance(m, dict)
    ) or "Нема дополнителни морфометриски маркери."

    system_prompt = (
        "Ти си специјалист радиолог во Република Северна Македонија кој пишува официјален ултразвучен извештај за дојки и аксили според ACR BI-RADS лексиконот. "
        "Пишувај ИСКЛУЧИВО на стандарден македонски литературен медицински јазик и на македонска кирилица. "
        "Дозволени латинични термини се само стандардните медицински ознаки: ACR BI-RADS, B-mode, MHz, Core Needle Biopsy, CNB, mm, cm, px и шифри на студија/МКБ-10. "
        "Строго забрането е користење на кинески знаци, српски/хрватски зборови или руски букви ('Й', 'Ы', 'Э'). "
        "Не користи Markdown ознаки (#, ##, **, *, ---). "
        "Не измислувај локализација (лева/десна дојка, квадрант, позиција по часовник) доколку не е наведена во белешките на докторот — ако не е наведена, напиши 'во анализираната зона на интерес'. "
        "Вклучи ги сите анатомски слоеви (кожа, поткожно масно ткиво, жлезден паренхим, ретромамарен простор) и статусот на аксиларните лимфни јазли."
    )

    user_prompt = f"""
Состави професионален радиолошки ултразвучен извештај на македонски јазик (без #, без **, без ---) врз основа на следниве податоци:

- Студија број: {data.get('study_id')}
- AI Класификација: {classification_mk} (доверба: {confidence_pct})
- ACR BI-RADS категорија: {birads_code}
- МКБ-10 шифра: {mkb_code}
- Димензии на лезијата: {dimensions} (сегментирана површина: {coverage_pct:.1f}%)
- Морфометриски параметри (Explainable AI): {xai_summary}
- Почетен AI нацрт: {data.get('initial_draft')}
- Гласовни/клинички белешки од радиологот: {data.get('doctor_notes') or 'Нема дополнителни белешки.'}
- Стандардна клиничка препорака: {default_recommendation}

Користи ја точно оваа структура и стил на пишување:

УЛТРАЗВУЧЕН ПРЕГЛЕД НА ДОЈКИ И АКСИЛИ

Техника на преглед: Прегледот е изведен во реално време со високофреквентна линеарна сонда (7.5–14 MHz) во B-mode, со компјутерска морфометриска асистенција.

Наод:
[Опиши ги кожата, поткожното масно ткиво и жлездениот паренхим. Доколку наодот е бениген или малиген, опиши ја фокалната лезија со локализацијата од белешките или 'во анализираната зона на интерес', ехогеност, облик, контури/рабови, ориентација и задни акустични феномени усогласени со морфометриските параметри. Доколку наодот е уреден, наведи дека не се детектираат солидни или цистични фокални лезии. Наведи дека ретромамарниот простор е слободен.]
Димензии на лезијата: {dimensions} (сегментирана површина: {coverage_pct:.1f}%).

Аксили: [Наведи го статусот на аксиларните лимфни јазли според белешките на докторот, или ако не е наведено, напиши дека билатерално не се визуелизираат патолошки зголемени или морфолошки изменети лимфни јазли.]

Заклучок (ACR BI-RADS):
[Кратко резиме на ултрасонографскиот наод] — {birads_code} (МКБ-10: {mkb_code}).

Препорака:
{default_recommendation}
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
                            "Ти си лектор по македонски литературен медицински јазик. "
                            "Препиши го текстот на чист македонски јазик (само македонска кирилица, освен ACR BI-RADS, B-mode, MHz, Core Needle Biopsy, CNB, mm, cm, px и МКБ-10). "
                            "Замени ги сите други странски зборови или знаци со македонски медицински термини. "
                            "Задржи ја истата структура без #, ** или ---."
                        )
                    },
                    {"role": "user", "content": report}
                ]
            )

            report = fix_response.choices[0].message.content or report
            report = _basic_cleanup(report)

        return report
    except Exception:
        if raw_cls == "normal":
            finding_text = (
                "Кожата и поткожното масно ткиво се со уредна дебелина и ехоструктура, без знаци за едем или ретракција. "
                "Жлездениот паренхим е со хомогена фиброгландуларна градба, без детектирани солидни или цистични фокални формации. "
                "Ретромамарниот простор е слободен."
            )
        elif raw_cls == "malignant":
            finding_text = (
                "Кожата и поткожното масно ткиво се со уредна ехоструктура. Жлездениот паренхим е со мешовита фиброгландуларна градба. "
                "Во анализираната зона на интерес се визуелизира солитарна, солидна, изразено хипоехогена фокална промена со неправилен облик, "
                "нејасни контури и вертикална ориентација (taller-than-wide)."
            )
        else:
            finding_text = (
                "Кожата и поткожното масно ткиво се со уредна ехоструктура. Жлездениот паренхим е со мешовита фиброгландуларна градба. "
                "Во анализираната зона на интерес се визуелизира јасно ограничена, овална, хипоехогена фокална промена со паралелна ориентација "
                "во однос на кожата (wider-than-tall)."
            )

        notes_line = f"\nКлиничка белешка: {data.get('doctor_notes')}" if data.get("doctor_notes") else ""

        return (
            f"УЛТРАЗВУЧЕН ПРЕГЛЕД НА ДОЈКИ И АКСИЛИ\n\n"
            f"Техника на преглед: Прегледот е изведен во реално време со високофреквентна линеарна сонда (7.5–14 MHz) во B-mode, со компјутерска морфометриска асистенција.\n\n"
            f"Наод:\n{finding_text}{notes_line}\n"
            f"Димензии на лезијата: {dimensions} (сегментирана површина: {coverage_pct:.1f}%).\n\n"
            f"Аксили: Билатерално не се визуелизираат патолошки зголемени или морфолошки изменети лимфни јазли.\n\n"
            f"Заклучок (ACR BI-RADS):\nУлтрасонографски наод класифициран како {birads_code} (МКБ-10: {mkb_code}).\n\n"
            f"Препорака:\n{default_recommendation}"
        )