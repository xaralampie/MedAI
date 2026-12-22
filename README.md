# MedAI — AI-Assisted Breast Ultrasound Analysis

**Developed by Haralampie Chochoroski and Marija Filoska**  
**AJ HACK 2026 | Team 45**

MedAI is an AI-assisted medical imaging application designed to support the analysis and documentation of breast ultrasound examinations. It combines computer vision, speech recognition, and large language models in a unified application, helping streamline the workflow from ultrasound image analysis to medical report generation.

The application allows doctors to analyze ultrasound images, visualize segmented regions, manage patient examination history, dictate clinical notes, and generate structured medical report drafts in Macedonian.

## Features

- **Ultrasound Image Classification:** Classifies uploaded breast ultrasound images into benign, malignant, or normal categories.
- **Lesion Segmentation:** Highlights regions identified by the segmentation model and calculates segmentation coverage and estimated dimensions.
- **Patient Management:** Registers patients, searches records by name or identification number, and maintains examination history.
- **Voice Transcription:** Converts spoken clinical notes into text using Whisper.
- **AI-Assisted Report Generation:** Uses Qwen to generate structured medical report drafts in Macedonian based on examination results and doctor-provided notes.
- **Report Management:** Allows doctors to review, edit, save, copy, download, and print reports.

## How It Works

1. The doctor selects an existing patient or registers a new one.
2. An ultrasound image is uploaded through the application.
3. The classification model predicts whether the image is benign, malignant, or normal.
4. The segmentation model generates a mask highlighting the detected region.
5. Analysis results, including classification probabilities and segmentation measurements, are presented to the doctor.
6. The doctor adds clinical notes manually or dictates them using voice transcription.
7. The language model generates a structured medical report in Macedonian.
8. The doctor reviews and edits the report before saving it to the patient's examination history.

## Technology Stack

| Technology | Purpose |
|---|---|
| React 19 | Interactive frontend and application state management |
| Vite | Frontend development and production builds |
| Tailwind CSS | User interface styling |
| Python | Backend logic and AI integration |
| FastAPI | REST API connecting the frontend, database, and AI services |
| SQLite | Persistent storage for patients, examinations, and reports |
| ONNX Runtime | Execution of the image classification and segmentation models |
| NumPy and Pillow | Image preprocessing and segmentation calculations |
| Whisper | Speech-to-text transcription |
| Qwen | AI-assisted medical report generation |
| LiteLLM | OpenAI-compatible access to hosted AI models |

## Computer Vision Models

MedAI uses two separate ONNX models sourced from **Ammar Hannun's breast ultrasound classification and segmentation project**.

**Classification — ResNet-50**

- Accepts images resized to 224 × 224 pixels.
- Uses RGB conversion and ImageNet normalization.
- Classifies images into benign, malignant, and normal categories.
- Produces class probabilities using softmax.

**Segmentation — U-Net with ResNet-34 Encoder**

- Accepts images resized to 256 × 256 pixels.
- Generates pixel-level segmentation predictions.
- Uses sigmoid activation and a 0.5 threshold to produce a binary mask.
- The resulting mask is used to calculate coverage and estimate the dimensions of the segmented region.

Both models are executed using ONNX Runtime with the CPU execution provider. The generated segmentation mask is converted into a transparent PNG overlay for visualization in the frontend.

### Original Model and Dataset

The original models were trained by Ammar Hannun using the **Breast Ultrasound Images (BUSI) dataset**, containing 780 ultrasound images across benign, malignant, and normal categories.

The original author's reported test results include:

| Model | Metric | Reported Result |
|---|---|---:|
| ResNet-50 Classifier | Test accuracy | 84.6% |
| ResNet-50 Classifier | Malignant recall | 81.0% |
| U-Net / ResNet-34 | Segmentation IoU | 0.673 |
| U-Net / ResNet-34 | Segmentation Dice | 0.759 |

These figures are reported by the original model author on their held-out test set. They are not independent validation results for MedAI.

**Original resources:**
- [Hugging Face — Breast Ultrasound Models](https://huggingface.co/AmmarHannun/breast-ultrasound-models)
- [GitHub — Original Source Code](https://github.com/Ammarhannun/breast-cancer-classification-segmentation)
- [Original Live Demo](https://huggingface.co/spaces/AmmarHannun/breast-ultrasound-analyser)
- [BUSI Dataset](https://huggingface.co/datasets/gymprathap/Breast-Cancer-Ultrasound-Images-Dataset)

### Model Attribution and License

The classification and segmentation models used in MedAI were developed and published by **Ammar Hannun**. We use the pretrained ONNX model files and acknowledge the original author's work.

The model repository specifies the **MIT License**, which permits use, modification, and redistribution, including commercial use, subject to its terms. The original copyright and license notice must be retained when redistributing the covered model files.

The MIT license of the upstream models does not automatically determine the license of MedAI's own source code.

## Database

MedAI uses **SQLite** for relational data storage. It was selected because it is lightweight, requires no separate database server, and was practical to integrate within the limited development time of the hackathon.

The database consists of three main tables:

- **Patients:** Stores patient identification and demographic information.
- **Studies:** Stores ultrasound examinations, classification results, confidence scores, segmentation measurements, and image references.
- **Reports:** Stores doctor notes and generated or edited medical reports.

Foreign key relationships connect patients to their examinations and examinations to their reports. This allows the application to maintain searchable, patient-specific examination history.

## Getting Started

### Requirements

- Python 3.10+
- Node.js and npm
- ONNX model files
- LiteLLM-compatible API credentials

### Backend Setup

```bash
cd backend
pip install -r requirements.txt
```

Create a `.env` file inside the backend directory:

```env
LITELLM_BASE_URL=your_litellm_base_url
LITELLM_API_KEY=your_litellm_api_key

WHISPER_MODEL=whisper
QWEN_MODEL=qwen4-8
```

Place the model files in `backend/models/`:

```text
classifier.onnx
segmenter.onnx
```

Start the backend:

```bash
uvicorn main:app --reload
```

The API will be available at `http://127.0.0.1:8000`.

### Frontend Setup

Open a separate terminal:

```bash
cd frontend
npm install
npm run dev
```

Vite will provide the local frontend address, normally `http://localhost:5173`.

---

**Disclaimer:** MedAI is an academic hackathon prototype and has not been clinically validated. Its predictions and generated reports are intended for research and demonstration purposes, require professional medical review, and must not be used as a substitute for medical diagnosis.
