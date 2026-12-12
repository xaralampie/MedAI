import base64
from pathlib import Path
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
    mask_uint8 = (mask_prob > 0.5).astype(np.uint8) * 255

    mask_img = Image.fromarray(mask_uint8, mode="L")
    mask_tmp = Path("/tmp/medai_mask.png")
    mask_img.save(mask_tmp)
    mask_b64 = base64.b64encode(mask_tmp.read_bytes()).decode("utf-8")

    coverage_pct = float(np.mean(mask_prob > 0.5) * 100.0)
    initial_report = (
        f"Почетен нацрт од ултразвучна слика: предвидена класа '{label}' "
        f"(доверба {confidence:.1%}), проценета површина на маска {coverage_pct:.1f}%."
    )

    return {
        "label": label,
        "confidence": confidence,
        "probabilities": {LABELS[i]: float(probs[i]) for i in range(len(LABELS))},
        "mask_base64": mask_b64,
        "mask_coverage_pct": coverage_pct,
        "initial_report": initial_report,
    }
