# MedAI — AI-Assisted Breast Ultrasound Analysis

**AJ HACK 2026 · Team 45**

**Developed by:** Haralampie Chochoroski and Marija Filoska

MedAI is an AI-assisted medical imaging prototype developed to support the analysis and documentation of breast ultrasound examinations.

The application integrates computer vision, machine learning, speech recognition, database management, and large language models into a unified web-based system. It combines automated ultrasound image analysis with clinical note input and AI-assisted medical report generation in Macedonian.

The goal is to provide a supporting tool for medical professionals by bringing image analysis, clinical observations, and report generation together in one workflow.

## Features

### Medical Image Analysis

- **Image Classification** — Analyzes uploaded breast ultrasound images and classifies them into normal, benign, or malignant categories.
- **Image Segmentation** — Generates segmentation masks to highlight potentially relevant regions in ultrasound images.
- **Visual Results** — Presents classification predictions and segmentation results through the application interface.

### AI-Assisted Medical Reporting

- **Preliminary Clinical Notes** — Generates initial notes based on the image analysis results.
- **Clinical Note Input** — Allows doctors to add their own observations and additional context.
- **Voice Dictation** — Converts spoken clinical observations into text using speech recognition.
- **Structured Report Generation** — Uses a large language model to generate structured medical reports in Macedonian based on the available analysis results and clinical notes.

### Report Management

- Review generated medical reports.
- Copy report content.
- Download reports.
- Print reports.

### Data Management

- Database integration for structured application data.
- Backend communication with the database.
- Data persistence and retrieval as part of the application's workflow.

## System Architecture

MedAI consists of four main components:

### 1. Frontend

The frontend provides the web interface through which users interact with the application.

Responsibilities include:

- Uploading breast ultrasound images.
- Displaying classification and segmentation results.
- Presenting preliminary clinical notes.
- Recording voice observations and entering text manually.
- Displaying and managing generated medical reports.

**Technologies:**
- React
- Vite
- Tailwind CSS
- Lucide React

### 2. Backend

The backend handles application logic and coordinates communication between the frontend, database, and AI services.

Responsibilities include:

- Processing image and audio uploads.
- Preparing images for model inference.
- Executing classification and segmentation workflows.
- Handling speech transcription requests.
- Managing communication with external AI services.
- Integrating analysis results and clinical observations.
- Coordinating structured report generation.
- Handling database operations and data retrieval.

**Technologies:**
- Python
- FastAPI
- Uvicorn
- Pydantic

### 3. Database

The database provides the application's data management and persistence layer.

It is integrated with the backend to support the storage and retrieval of structured application data throughout the analysis and reporting workflow.

Its role within the system is to:

- Maintain application data.
- Support backend data operations.
- Provide persistent storage and retrieval.
- Support the application's reporting and data management functionality.

### 4. AI Services

MedAI combines locally executed machine learning models with external AI services.

| Component | Technology | Purpose |
|---|---|---|
| Image classification | ONNX Runtime | Breast ultrasound classification |
| Image segmentation | ONNX Runtime | Segmentation mask generation |
| Speech recognition | Moonshine Base | Voice-to-text transcription |
| AI service integration | VEZILKA LiteLLM API | Access to language model services |
| Report generation | Qwen | Structured medical report generation |

## Application Workflow

The application follows an integrated workflow from image upload to medical report generation.

1. **Image Upload** — The user uploads a breast ultrasound image through the web interface.
2. **Image Processing** — The backend receives and prepares the image for inference.
3. **Classification** — The ONNX-based classification model predicts whether the finding is normal, benign, or malignant.
4. **Segmentation** — The segmentation model generates a mask highlighting potentially relevant image regions.
5. **Results Presentation** — The application displays the classification and segmentation results.
6. **Preliminary Notes** — Initial clinical notes are generated based on the available analysis.
7. **Clinical Observations** — The doctor can provide additional information by typing observations or using voice dictation.
8. **Speech Transcription** — Moonshine Base converts recorded speech into text.
9. **Report Generation** — The collected information is passed through the language model integration to generate a structured medical report in Macedonian.
10. **Review and Export** — The doctor reviews the generated report and can copy, download, or print it.

## Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS, Lucide React |
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| Image Inference | ONNX Runtime |
| Machine Learning | Breast ultrasound classification and segmentation models |
| Speech Recognition | Moonshine Base |
| LLM Integration | VEZILKA LiteLLM API |
| Report Generation | Qwen |
| Database | Database integration and persistence layer |
| Containerization | Docker, Docker Compose |

## Deployment

MedAI is containerized using Docker and Docker Compose.

The application uses a multi-stage Docker build:

- The frontend is built using Node.js and Vite.
- The backend runs using Python 3.12 and FastAPI.
- The compiled frontend is served through the backend application.
- Docker Compose coordinates the application deployment.

This approach provides a unified deployment process for the application's components.

## Medical Disclaimer

MedAI is an experimental hackathon prototype developed for demonstration and research purposes.

It is not a certified medical device and has not been established as clinically validated. Its predictions and generated reports must not be considered medical diagnoses or used as a substitute for professional medical judgment.

All AI-generated outputs require review and verification by a qualified medical professional.

Developed as **Team 45 — AJ HACK 2026**.
