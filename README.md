# MedAI — AI-Assisted Breast Ultrasound Analysis

**AJ HACK 2026 | Team 45**

MedAI is an AI-assisted medical imaging prototype designed to support the analysis and documentation of breast ultrasound examinations. It combines computer vision, speech recognition, and large language models in a unified web application.

## Features

- **Ultrasound Image Analysis** – Classifies uploaded breast ultrasound images into normal, benign, or malignant categories.
- **Image Segmentation** – Generates a segmentation mask to highlight potentially relevant regions in the ultrasound image.
- **AI-Assisted Reporting** – Generates structured medical reports in Macedonian based on the analysis results and additional clinical notes.
- **Voice Dictation** – Converts spoken clinical observations into text.
- **Report Management** – Allows users to review, copy, download, and print generated reports.

## Technology Stack

### Frontend
- React
- Vite
- Tailwind CSS
- Lucide React

### Backend
- Python
- FastAPI
- Uvicorn
- Pydantic

### Artificial Intelligence
- ONNX Runtime
- Breast ultrasound classification and segmentation models
- VEZILKA LiteLLM API
- Moonshine Base for speech transcription
- Qwen for structured report generation

## System Architecture

MedAI consists of three main components:

1. **Frontend:** Provides the interface for uploading ultrasound images, viewing analysis results, recording clinical notes, and reviewing reports.
2. **Backend:** Handles image uploads, AI inference, audio transcription, and report generation.
3. **AI Services:** Performs image classification and segmentation locally through ONNX models, while external language and speech models provide transcription and report generation.

## Workflow

1. The user uploads a breast ultrasound image.
2. The backend processes the image using ONNX-based classification and segmentation models.
3. The application displays the predicted classification and segmentation result.
4. The user can provide additional clinical observations through text or voice dictation.
5. The AI generates a structured medical report in Macedonian.
6. The user reviews and exports the final report.

## Deployment

The application is containerized using Docker and Docker Compose.

The Docker build uses a multi-stage process:
- React frontend is built using Node.js.
- FastAPI backend runs using Python 3.12.
- The compiled frontend is served through the backend application.

## Medical Disclaimer

MedAI is an experimental hackathon prototype intended for demonstration and research purposes.

It is **not a certified medical device** and must not be used as a substitute for professional medical judgment, diagnosis, or treatment. All AI-generated predictions and reports require verification by a qualified medical professional.

## Team

**Team 45 — AJ HACK 2026**
