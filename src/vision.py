import io
import base64
import numpy as np
from PIL import Image
import onnxruntime as ort

LABELS = ["benign", "malignant", "normal"]
IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)


def _preprocess(image_path: str, size: int) -> np.ndarray:
    img = Image.open(image_path).convert("RGB").resize((size, size))
    arr = np.asarray(img, dtype=np.float32) / 255.0
    chw = np.transpose(arr, (2, 0, 1))
    norm = (chw - IMAGENET_MEAN) / IMAGENET_STD
    return np.expand_dims(norm, axis=0).astype(np.float32)


def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - np.max(x))
    return e / np.sum(e)


def _estimate_birads(label: str, confidence: float) -> dict:
    if label == "normal":
        return {"code": "BI-RADS 1", "description": "Негативен / уреден ултразвучен наод"}
    if label == "benign":
        if confidence >= 0.80:
            return {"code": "BI-RADS 2", "description": "Бениген наод (рутинско следење)"}
        return {"code": "BI-RADS 3", "description": "Веројатно бениген наод (краткорочна контрола за 6 месеци)"}
    if confidence >= 0.85:
        return {"code": "BI-RADS 5", "description": "Високо суспектен наод за малигнитет (потребна биопсија)"}
    return {"code": "BI-RADS 4", "description": "Суспектен наод (се препорачува хистопатолошка верификација)"}


def predict_ultrasound(
    image_path: str,
    classifier_path: str = "models/classifier.onnx",
    segmenter_path: str = "models/segmenter.onnx",
) -> dict:
    cls_sess = ort.InferenceSession(classifier_path, providers=["CPUExecutionProvider"])
    seg_sess = ort.InferenceSession(segmenter_path, providers=["CPUExecutionProvider"])

    cls_in_name = cls_sess.get_inputs()[0].name
    cls_logits = cls_sess.run(None, {cls_in_name: _preprocess(image_path, 224)})[0][0]
    probs = _softmax(cls_logits)
    idx = int(np.argmax(probs))
    label = LABELS[idx]
    confidence = float(probs[idx])

    seg_in_name = seg_sess.get_inputs()[0].name
    seg_logits = seg_sess.run(None, {seg_in_name: _preprocess(image_path, 256)})[0][0, 0]
    mask_prob = 1.0 / (1.0 + np.exp(-seg_logits))
    binary_mask = mask_prob > 0.5

    ys, xs = np.where(binary_mask)
    if len(xs) > 0 and len(ys) > 0:
        width_px = int(xs.max() - xs.min() + 1)
        height_px = int(ys.max() - ys.min() + 1)
        width_mm = round(width_px * 0.15, 1)
        height_mm = round(height_px * 0.15, 1)
        lesion_dimensions = f"{width_mm} × {height_mm} mm ({width_px} × {height_px} px)"
    else:
        lesion_dimensions = "Нема детектирана фокална лезија"

    h, w = binary_mask.shape
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    if label == "malignant":
        rgba[binary_mask] = [239, 68, 68, 190]
    elif label == "benign":
        rgba[binary_mask] = [14, 165, 233, 185]
    else:
        rgba[binary_mask] = [16, 185, 129, 160]

    mask_img = Image.fromarray(rgba, mode="RGBA")
    buf = io.BytesIO()
    mask_img.save(buf, format="PNG")
    mask_b64 = base64.b64encode(buf.getvalue()).decode("utf-8")

    coverage_pct = float(np.mean(binary_mask) * 100.0)
    birads = _estimate_birads(label, confidence)

    initial_report = (
        f"Почетен нацрт од ултразвучна слика: предвидена класа '{label}' "
        f"(доверба {confidence:.1%}), проценета површина на маска {coverage_pct:.1f}%, "
        f"димензии {lesion_dimensions}, ориентирна категорија {birads['code']}."
    )

    return {
        "label": label,
        "confidence": confidence,
        "probabilities": {LABELS[i]: float(probs[i]) for i in range(len(LABELS))},
        "mask_base64": mask_b64,
        "mask_coverage_pct": coverage_pct,
        "lesion_dimensions": lesion_dimensions,
        "birads": birads,
        "initial_report": initial_report,
    }