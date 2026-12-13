import React, { useState, useRef, useEffect } from 'react';
import {
  Upload, Activity, FileText, Layers, Eye, EyeOff,
  AlertTriangle, Mic, Square, ZoomIn, ZoomOut, RotateCcw,
  Download, Sparkles, Sliders, Copy, Check, Loader2, Printer, ShieldCheck
} from 'lucide-react';

const CLASS_BADGES = {
  malignant: {
    label: 'Malignant (Суспектен малигнитет)',
    color: 'text-red-800 bg-red-50 border-red-200'
  },
  benign: {
    label: 'Benign (Бениген наод)',
    color: 'text-amber-800 bg-amber-50 border-amber-200'
  },
  normal: {
    label: 'Normal (Уреден наод)',
    color: 'text-emerald-800 bg-emerald-50 border-emerald-200'
  }
};

export default function App() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [patientStudies, setPatientStudies] = useState([]);
  const [isLoadingStudies, setIsLoadingStudies] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [maskUrl, setMaskUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [anonymizeHeader, setAnonymizeHeader] = useState(true);

  const [analysisResult, setAnalysisResult] = useState(null);
  const [xaiMetrics, setXaiMetrics] = useState(null);

  const [doctorNotes, setDoctorNotes] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  const [finalReport, setFinalReport] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const [showMask, setShowMask] = useState(true);
  const [maskOpacity, setMaskOpacity] = useState(70);
  const [zoom, setZoom] = useState(1);

  const apiBase = window.location.port === '5173' ? 'http://127.0.0.1:8000' : '';

  useEffect(() => {
    const loadPatients = async () => {
      try {
        const res = await fetch(`${apiBase}/api/patients`);
        if (!res.ok) return;

        const data = await res.json();
        setPatients(data);
      } catch (err) {
        console.error('Грешка при вчитување пациенти:', err);
      }
    };

    loadPatients();
  }, []);

  useEffect(() => {
    if (!selectedPatientId) {
      setPatientStudies([]);
      return;
    }

    const loadStudies = async () => {
      setIsLoadingStudies(true);

      try {
        const res = await fetch(
          `${apiBase}/api/patients/${selectedPatientId}/studies`
        );

        if (!res.ok) {
          throw new Error('Грешка при вчитување на историјата.');
        }

        const data = await res.json();
        setPatientStudies(data);
      } catch (err) {
        console.error(err);
        setPatientStudies([]);
      } finally {
        setIsLoadingStudies(false);
      }
    };

    loadStudies();
  }, [selectedPatientId]);

  const handleOpenStudy = async (studyId) => {
    try {
      const res = await fetch(`${apiBase}/api/studies/${studyId}`);

      if (!res.ok) {
        throw new Error('Не може да се отвори старата анализа.');
      }

      const data = await res.json();
      const result = data.result || {};

      setAnalysisResult(result);
      setFinalReport(data.final_report || '');
      setDoctorNotes('');
      setXaiMetrics(null);
      setShowMask(true);
      setZoom(1);

      setPreviewUrl(
        result.original_image_url
          ? `${apiBase}${result.original_image_url}`
          : ''
      );

      setMaskUrl(
        result.mask_url
          ? `${apiBase}${result.mask_url}`
          : ''
      );
    } catch (err) {
      alert(err.message);
    }
  };

  const handleCreatePatient = async () => {
    const fullName = window.prompt('Внеси име и презиме на пациентот:');

    if (!fullName || !fullName.trim()) return;

    try {
      const res = await fetch(`${apiBase}/api/patients`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          full_name: fullName.trim()
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.detail || 'Грешка при креирање пациент.');
      }

      const patient = await res.json();

      setPatients((prev) => [patient, ...prev]);
      setSelectedPatientId(String(patient.id));

      alert(`Пациентот е успешно креиран: ${patient.patient_code}`);
    } catch (err) {
      alert(err.message);
    }
  };

  useEffect(() => {
    if (!analysisResult || !maskUrl) {
      setXaiMetrics(null);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || 256;
      const h = img.naturalHeight || 256;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      let area = 0;
      let perimeter = 0;
      let minX = w, maxX = 0, minY = h, maxY = 0;

      try {
        const { data } = ctx.getImageData(0, 0, w, h);
        const isForeground = (x, y) => {
          if (x < 0 || y < 0 || x >= w || y >= h) return false;
          const idx = (y * w + x) * 4;
          return data[idx + 3] > 30 && (data[idx] > 40 || data[idx + 1] > 40 || data[idx + 2] > 40);
        };

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (isForeground(x, y)) {
              area++;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;

              if (
                !isForeground(x - 1, y) ||
                !isForeground(x + 1, y) ||
                !isForeground(x, y - 1) ||
                !isForeground(x, y + 1)
              ) {
                perimeter++;
              }
            }
          }
        }
      } catch {
      }

      const cls = analysisResult.classification;
      const probs = analysisResult.probabilities || {};
      const topConf = Math.round((probs[cls] || analysisResult.confidence || 0) * 100);
      const coverage = (analysisResult.mask_coverage_pct || 0).toFixed(1);

      if (cls === 'normal' || area < 15) {
        setXaiMetrics([
          {
            title: 'Хомогена ехоструктура',
            detail: 'Не се детектирани фокални хипоехогени зони',
            tone: 'emerald'
          },
          {
            title: `Висока сигурност на моделот (${topConf}%)`,
            detail: 'Уредна распределба на ткивните слоеви',
            tone: 'emerald'
          },
          {
            title: 'Отсуство на суспектна маска',
            detail: 'Зафатена регија: 0.0% (BI-RADS 1)',
            tone: 'emerald'
          }
        ]);
        return;
      }

      const bboxW = Math.max(1, maxX - minX + 1);
      const bboxH = Math.max(1, maxY - minY + 1);
      const aspectRatio = bboxH / bboxW;
      const circularity = perimeter > 0 ? (4 * Math.PI * area) / (perimeter * perimeter) : 0.5;

      const isIrregular = circularity < 0.52 || cls === 'malignant';
      const isTallerThanWide = aspectRatio >= 0.98;

      setXaiMetrics([
        {
          title: isIrregular
            ? 'Неправилни рабови (Irregular margins)'
            : 'Остри, овални контури (Circumscribed)',
          detail: `Индекс на циркуларност: ${circularity.toFixed(2)} (ACR BI-RADS морфологија)`,
          tone: cls === 'malignant' ? 'red' : 'amber'
        },
        {
          title: isTallerThanWide
            ? `Вертикална ориентација (Taller-than-wide, ${aspectRatio.toFixed(2)})`
            : `Паралелна ориентација (Wider-than-tall, ${aspectRatio.toFixed(2)})`,
          detail: isTallerThanWide
            ? 'Висината на лезијата ја надминува ширината'
            : 'Оската на лезијата е паралелна со кожата',
          tone: isTallerThanWide && cls === 'malignant' ? 'red' : 'amber'
        },
        {
          title: `${cls === 'malignant' ? 'Висока веројатност за малигнитет' : 'Доминантен бениген профил'
            } (${topConf}%)`,
          detail: `Зафатена површина на сегментација: ${coverage}%`,
          tone: cls === 'malignant' ? 'red' : 'amber'
        }
      ]);
    };

    img.src = maskUrl;
  }, [analysisResult, maskUrl]);

  const prepareImageFile = async (file, shouldAnonymize) => {
    if (!shouldAnonymize) return file;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const maskHeight = Math.round(img.height * 0.11);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, img.width, maskHeight);
        canvas.toBlob((blob) => {
          resolve(new File([blob], file.name, { type: file.type || 'image/png' }));
        }, file.type || 'image/png');
      };
      img.src = URL.createObjectURL(file);
    });
  };

  const handleFileChange = async (e) => {
    const rawFile = e.target.files[0];
    if (!rawFile) return;
    const processedFile = await prepareImageFile(rawFile, anonymizeHeader);
    setSelectedFile(processedFile);
    setPreviewUrl(URL.createObjectURL(processedFile));
    setMaskUrl('');
    setAnalysisResult(null);
    setXaiMetrics(null);
    setFinalReport('');
    setZoom(1);
  };

  const handleAnalyzeImage = async () => {
    if (!selectedFile || !selectedPatientId) return;

    setIsAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('image', selectedFile);
      formData.append('patient_id', selectedPatientId);

      const res = await fetch(`${apiBase}/api/analyze-image`, {
        method: 'POST',
        body: formData
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.detail || 'Грешка при анализа на сликата.');
      }

      const data = await res.json();

      setAnalysisResult(data);
      if (data.mask_url) setMaskUrl(`${apiBase}${data.mask_url}`);
    } catch (err) {
      alert(err.message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        await sendAudioForTranscription(audioBlob);
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      alert('Не може да се пристапи до микрофонот. Дозволи пристап во прелистувачот.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const sendAudioForTranscription = async (audioBlob) => {
    setIsTranscribing(true);
    try {
      const formData = new FormData();
      formData.append('audio', audioBlob, 'doctor_note.webm');

      const res = await fetch(`${apiBase}/api/transcribe`, {
        method: 'POST',
        body: formData
      });
      if (!res.ok) throw new Error('Грешка при транскрипција на аудио.');
      const data = await res.json();

      if (data.transcript) {
        setDoctorNotes((prev) => (prev ? `${prev}\n${data.transcript}` : data.transcript));
      }
    } catch (err) {
      alert(err.message);
    } finally {
      setIsTranscribing(false);
    }
  };

  const formatClinicalReport = (aiGeneratedText, analysis) => {
    const cleanAiText = (aiGeneratedText || '').trim();
    if (
      cleanAiText.includes('УЛТРАЗВУЧЕН ПРЕГЛЕД НА ДОЈКИ') ||
      cleanAiText.includes('ЗАКЛУЧОК (ACR BI-RADS)') ||
      cleanAiText.includes('Техника на преглед:')
    ) {
      return cleanAiText;
    }

    const biradsCode = analysis?.birads?.code || 'BI-RADS 0';
    const biradsLabel = analysis?.birads?.label || '';
    const dimensions = analysis?.lesion_dimensions || 'Не се дефинирани';
    const coverage = (analysis?.mask_coverage_pct || 0).toFixed(1);

    const clinicalRecommendations = {
      malignant:
        'Индицирана е коре-иглена биопсија (Core Needle Biopsy - CNB) под ултразвучна контрола за хистопатолошка верификација и понатамошна евалуација од онколошки конзилиум.',
      benign:
        'Се препорачува контролен ултразвучен преглед за 6 месеци заради следење на морфолошката стабилност на промената.',
      normal:
        'Уреден ултрасонографски наод. Се препорачува редовна годишна скрининг контрола согласно возраста.'
    };

    const mkbCodes = {
      malignant: 'N63 / D48.6',
      benign: 'N60.2 / D24',
      normal: 'Z01.8'
    };

    const recommendation =
      clinicalRecommendations[analysis?.classification] ||
      'Потребна е корелација со клиничкиот преглед и дополнителна дијагностика по проценка на радиолог.';
    const mkbCode = mkbCodes[analysis?.classification] || 'N64.9';

    const findingBody = (cleanAiText || analysis?.initial_draft || '').trim();
    const notesBlock = doctorNotes.trim()
      ? `\n\nКлиничка опсервација на радиологот:\n${doctorNotes.trim()}`
      : '';

    return [
      `УЛТРАЗВУЧЕН ПРЕГЛЕД НА ДОЈКИ И АКСИЛИ`,
      ``,
      `Техника на преглед: Прегледот е изведен во реално време со високофреквентна линеарна сонда (7.5–14 MHz) во B-mode, со компјутерска морфометриска асистенција.`,
      ``,
      `Наод:`,
      `${findingBody}${notesBlock}`,
      ``,
      `Димензии на лезијата: ${dimensions} (сегментирана површина: ${coverage}%).`,
      ``,
      `Заклучок (ACR BI-RADS):`,
      `${biradsCode}${biradsLabel ? ` (${biradsLabel})` : ''} — МКБ-10: ${mkbCode}.`,
      ``,
      `Препорака:`,
      `${recommendation}`
    ].join('\n');
  };

  const handleGenerateFinalReport = async () => {
    if (!analysisResult) return;
    setIsGenerating(true);
    try {
      const res = await fetch(`${apiBase}/api/generate-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          study_id: analysisResult.study_id,
          classification: analysisResult.classification,
          confidence: analysisResult.confidence,
          initial_draft: analysisResult.initial_draft,
          doctor_notes: doctorNotes,
          lesion_dimensions: analysisResult.lesion_dimensions || null,
          mask_coverage_pct: analysisResult.mask_coverage_pct || 0,
          birads: analysisResult.birads || null,
          xai_metrics: xaiMetrics || []
        })
      });
      if (!res.ok) throw new Error('Грешка при генерирање на конечниот извештај.');
      const data = await res.json();

      const professionalReport = formatClinicalReport(data.final_report, analysisResult);
      setFinalReport(professionalReport);
    } catch (err) {
      alert(err.message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyReport = () => {
    if (!finalReport) return;
    navigator.clipboard.writeText(finalReport);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadReport = () => {
    if (!finalReport) return;
    const blob = new Blob([finalReport], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${analysisResult?.study_id || 'MedAI'}_Izvestaj.txt`;
    link.click();
  };

  const getCombinedImageDataUrl = async () => {
    if (!previewUrl) return '';
    return new Promise((resolve) => {
      const baseImg = new Image();
      baseImg.crossOrigin = 'anonymous';
      baseImg.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = baseImg.naturalWidth || 320;
        canvas.height = baseImg.naturalHeight || 240;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(baseImg, 0, 0, canvas.width, canvas.height);

        if (showMask && maskUrl) {
          const maskImg = new Image();
          maskImg.crossOrigin = 'anonymous';
          maskImg.onload = () => {
            ctx.globalAlpha = maskOpacity / 100;
            ctx.drawImage(maskImg, 0, 0, canvas.width, canvas.height);
            ctx.globalAlpha = 1;
            try {
              resolve(canvas.toDataURL('image/png'));
            } catch {
              resolve('');
            }
          };
          maskImg.onerror = () => {
            try {
              resolve(canvas.toDataURL('image/png'));
            } catch {
              resolve('');
            }
          };
          maskImg.src = maskUrl;
        } else {
          try {
            resolve(canvas.toDataURL('image/png'));
          } catch {
            resolve('');
          }
        }
      };
      baseImg.onerror = () => resolve('');
      baseImg.src = previewUrl;
    });
  };

  const handleDownloadWord = async () => {
    if (!finalReport) return;

    const today = new Date().toLocaleDateString('mk-MK');
    const studyId = analysisResult?.study_id || '';
    const biradsCode = analysisResult?.birads?.code || 'BI-RADS 0';
    const dimensions = analysisResult?.lesion_dimensions || '/';
    const coverage = (analysisResult?.mask_coverage_pct || 0).toFixed(1);
    const combinedImgDataUrl = await getCombinedImageDataUrl();

    const mkbMap = {
      malignant: {
        code: 'N63 / D48.6',
        desc: 'Неспецифицирана грутка во дојка / Неоплазма со несигурно однесување (Суспектен малигнитет)'
      },
      benign: {
        code: 'N60.2 / D24',
        desc: 'Фиброаденоза на дојка / Бенигна неоплазма на дојка'
      },
      normal: {
        code: 'Z01.8',
        desc: 'Друг специфициран специјален преглед (Уреден ултразвучен наод)'
      }
    };
    const mkb = mkbMap[analysisResult?.classification] || {
      code: 'N64.9',
      desc: 'Нарушување на дојка, неспецифицирано'
    };

    const recommendationMatch = finalReport.match(/Препорака:\s*([\s\S]*)$/);
    const furtherTreatmentText = recommendationMatch
      ? recommendationMatch[1].trim()
      : 'Потребна е корелација со клиничкиот преглед и контрола по проценка на радиолог.';

    const escapeHtml = (str) =>
      String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const formattedReportHtml = escapeHtml(finalReport).replace(/\n/g, '<br/>');

    const wordHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:w="urn:schemas-microsoft-com:office:word"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="UTF-8" />
        <title>ФЗОРСМ Образец СИ - ${escapeHtml(studyId)}</title>
        <!--[if gte mso 9]>
        <xml>
          <w:WordDocument>
            <w:View>Print</w:View>
            <w:Zoom>100</w:Zoom>
            <w:DoNotOptimizeForBrowser/>
          </w:WordDocument>
        </xml>
        <![endif]-->
        <style>
          @page Section1 {
            size: 210mm 297mm;
            margin: 12mm 12mm 12mm 12mm;
          }
          div.Section1 { page: Section1; }
          body {
            font-family: Arial, sans-serif;
            font-size: 9.5pt;
            color: #000000;
            line-height: 1.3;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 6pt;
            font-size: 9pt;
          }
          td, th {
            border: 1px solid #000000;
            padding: 3pt 5pt;
            vertical-align: top;
          }
          th {
            background-color: #f1f5f9;
            font-weight: bold;
            text-align: left;
          }
          .no-border td {
            border: none;
            padding: 2pt 0;
          }
          .title-main {
            font-size: 14pt;
            font-weight: bold;
            text-align: center;
          }
          .active-proc {
            background-color: #e2e8f0;
            font-weight: bold;
          }
        </style>
      </head>
      <body>
        <div class="Section1">
          <table class="no-border" style="margin-bottom:4pt;">
            <tr>
              <td style="width:15%; font-weight:bold;">УПАТ БР.</td>
              <td style="width:35%; border:1px solid #000; padding:2pt 6pt; font-family:monospace;">${escapeHtml(studyId)}</td>
              <td style="width:50%;"></td>
            </tr>
          </table>

          <table>
            <tr>
              <td colspan="2"><strong>Здравствена установа:</strong> ЈЗУ / ПЗУ Оддел за дијагностичка радиологија — MedAI Clinical</td>
            </tr>
            <tr>
              <td style="width:50%;"><strong>Место, Општина:</strong> Скопје</td>
              <td style="width:50%;"><strong>Специјалност:</strong> Радиодијагностика (Ултразвук)</td>
            </tr>
          </table>

          <table>
            <tr>
              <th colspan="2">ПОДАТОЦИ ЗА ПАЦИЕНТОТ</th>
            </tr>
            <tr>
              <td style="width:50%;"><strong>Име и Презиме:</strong> ${anonymizeHeader ? 'АНОНИМИЗИРАН ПАЦИЕНТ (GDPR)' : '____________________________'}</td>
              <td style="width:50%;"><strong>ЕЗБО / ЕМБГ:</strong> [ ][ ][ ][ ][ ][ ][ ][ ][ ][ ][ ][ ][ ]</td>
            </tr>
            <tr>
              <td><strong>Датум на раѓање:</strong> [ ][ ].[ ][ ].[ ][ ][ ][ ]</td>
              <td><strong>Новороденче:</strong> [ ] &nbsp;&nbsp;&nbsp; <strong>Странски осиг.:</strong> [ ]</td>
            </tr>
            <tr>
              <td><strong>Држава на осиг.:</strong> РС Македонија</td>
              <td><strong>ЕНИС / Бр. на осиг. / пасош:</strong> ____________________</td>
            </tr>
          </table>

          <table>
            <tr>
              <td style="width:32%; font-weight:bold; font-size:8.5pt; vertical-align:middle;">
                СПЕЦИЈАЛИСТИЧКИ /<br/>СУПСПЕЦИЈАЛИСТИЧКИ /<br/>ИНТЕРСПЕЦИЈАЛИСТИЧКИ ПРЕГЛЕД
              </td>
              <td style="width:28%; vertical-align:middle;" class="title-main">ИЗВЕШТАЈ</td>
              <td style="width:40%; padding:0;">
                <table style="margin:0; border:none;">
                  <tr><td style="width:15%; text-align:center; font-weight:bold;">1</td><td>Специјалист / супспецијалист</td></tr>
                  <tr><td style="text-align:center; font-weight:bold;">1A</td><td>Избран лекар гинеколог</td></tr>
                  <tr><td style="text-align:center; font-weight:bold;">2</td><td>Дијагностичка лабораторија</td></tr>
                  <tr><td class="active-proc" style="text-align:center;">3 ✓</td><td class="active-proc">Дијагностичка процедура</td></tr>
                </table>
              </td>
            </tr>
          </table>

          <table>
            <tr>
              <th style="width:22%;">Дијагноза по МКБ 10</th>
              <th style="width:18%;">Шифра по МКБ 10</th>
              <th style="width:60%;">Опис на МКБ 10</th>
            </tr>
            <tr>
              <td><strong>Упатна / Работна:</strong></td>
              <td><strong>${escapeHtml(mkb.code)}</strong></td>
              <td>${escapeHtml(mkb.desc)}</td>
            </tr>
          </table>

          <table>
            <tr>
              <th>Анамнеза и наод:</th>
              <th style="width:32%; text-align:right;">Класификација: ${escapeHtml(biradsCode)}</th>
            </tr>
            <tr>
              <td style="width:68%; height:190pt;">${formattedReportHtml}</td>
              <td style="width:32%; text-align:center; background-color:#fafafa;">
                ${combinedImgDataUrl
        ? `<img src="${combinedImgDataUrl}" width="175" style="max-width:175px; height:auto; border:1px solid #000;" /><br/>`
        : ''
      }
                <div style="text-align:left; font-size:8pt; margin-top:4pt;">
                  <strong>Категорија:</strong> ${escapeHtml(biradsCode)}<br/>
                  <strong>Димензии:</strong> ${escapeHtml(dimensions)}<br/>
                  <strong>Површина:</strong> ${coverage}%
                </div>
              </td>
            </tr>
          </table>

          <table>
            <tr>
              <th style="width:32%;">Аплицирана терапија (Генерика)</th>
              <th style="width:52%;">Форма и јачина, сигнатура, времетраење</th>
              <th style="width:16%;">Поз. листа (Д/Н)</th>
            </tr>
            <tr>
              <td>/</td>
              <td>Не е аплицирана медикаментозна терапија при дијагностичката процедура</td>
              <td>/</td>
            </tr>
          </table>

          <table>
            <tr>
              <th>Упатство за понатамошно лекување и препорачана терапија:</th>
            </tr>
            <tr>
              <td style="height:34pt;">${escapeHtml(furtherTreatmentText)}</td>
            </tr>
          </table>

          <table>
            <tr>
              <td rowspan="2" style="width:15%; font-weight:bold; background-color:#f1f5f9;">Препораки:</td>
              <td style="width:28%;">[ ] Боледување</td>
              <td style="width:28%;">Денови, месеци: __________</td>
              <td style="width:29%;">Шифра: ______________</td>
            </tr>
            <tr>
              <td>[${analysisResult?.classification === 'benign' ? '✓' : ' '}] Контролен преглед</td>
              <td>[ ] Ортопедско помагало</td>
              <td>[${analysisResult?.classification === 'malignant' ? '✓' : ' '}] Конзилиум</td>
            </tr>
          </table>

          <table class="no-border" style="margin-top:12pt;">
            <tr>
              <td style="width:40%;">
                <strong>Датум на извештај:</strong> ${today}<br/>
                <strong>Лекар:</strong> Спец. радиолог
              </td>
              <td style="width:20%; text-align:center; font-weight:bold; vertical-align:middle;">М.П.</td>
              <td style="width:40%; text-align:center;">
                <br/><br/>
                _____________________________________<br/>
                <span style="font-size:8pt;">Име и презиме / Факсимил и потпис</span>
              </td>
            </tr>
          </table>

          <div style="border-top:1px solid #000; padding-top:4pt; margin-top:6pt; font-size:7.5pt;">
            <strong>Напомена:</strong> Осигуреното лице е должно во рок од 3 дена по извршениот специјалистичко-консултативен преглед во здравствената установа од секундарно или терциерно ниво да го посети избраниот лекар со медицинската документација, со цел остварување на правата од задолжителното здравствено осигурување. &nbsp; <strong>(ФЗОРСМ - Образец СИ)</strong>
          </div>
        </div>
      </body>
      </html>
    `;

    const blob = new Blob(['\ufeff', wordHtml], {
      type: 'application/msword;charset=utf-8'
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${studyId || 'MedAI'}_Образец_СИ.doc`;
    link.click();
  };

  const handlePrintPdf = () => {
    if (!finalReport) return;
    const printWindow = window.open('', '_blank', 'width=950,height=1100');
    const today = new Date().toLocaleDateString('mk-MK');
    const studyId = analysisResult?.study_id || '';
    const biradsCode = analysisResult?.birads?.code || 'BI-RADS 0';
    const dimensions = analysisResult?.lesion_dimensions || '/';
    const coverage = (analysisResult?.mask_coverage_pct || 0).toFixed(1);

    const mkbMap = {
      malignant: {
        code: 'N63 / D48.6',
        desc: 'Неспецифицирана грутка во дојка / Неоплазма со несигурно однесување (Суспектен малигнитет)'
      },
      benign: {
        code: 'N60.2 / D24',
        desc: 'Фиброаденоза на дојка / Бенигна неоплазма на дојка'
      },
      normal: {
        code: 'Z01.8',
        desc: 'Друг специфициран специјален преглед (Уреден ултразвучен наод)'
      }
    };
    const mkb = mkbMap[analysisResult?.classification] || {
      code: 'N64.9',
      desc: 'Нарушување на дојка, неспецифицирано'
    };

    const recommendationMatch = finalReport.match(/Препорака:\s*([\s\S]*)$/);
    const furtherTreatmentText = recommendationMatch
      ? recommendationMatch[1].trim()
      : 'Потребна е корелација со клиничкиот преглед и контрола по проценка на радиолог.';

    const escapeHtml = (str) =>
      String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const emptyBoxes = (count) =>
      Array.from({ length: count })
        .map(() => `<span class="digit-box"></span>`)
        .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="mk">
      <head>
        <meta charset="UTF-8" />
        <title>ФЗОРСМ Образец СИ - Извештај ${escapeHtml(studyId)}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 10mm 11mm;
          }
          * {
            box-sizing: border-box;
          }
          body {
            font-family: Arial, 'Helvetica Neue', sans-serif;
            color: #000000;
            margin: 0;
            padding: 0;
            font-size: 9.5pt;
            line-height: 1.28;
          }
          .form-container {
            width: 100%;
          }
          .top-upat-row {
            display: flex;
            align-items: center;
            margin-bottom: 4px;
            font-weight: 700;
            font-size: 9pt;
          }
          .upat-box {
            border: 1px solid #000;
            height: 20px;
            width: 240px;
            margin-left: 8px;
            padding: 2px 6px;
            font-family: monospace;
            font-size: 9.5pt;
            display: flex;
            align-items: center;
          }
          .inst-box {
            border: 1px solid #000;
            padding: 5px 8px;
            margin-bottom: 6px;
          }
          .inst-line {
            display: flex;
            align-items: flex-end;
            margin-bottom: 4px;
          }
          .inst-line:last-child {
            margin-bottom: 0;
          }
          .inst-label {
            font-size: 8.5pt;
            white-space: nowrap;
            margin-right: 6px;
          }
          .fill-line {
            flex: 1;
            border-bottom: 1px solid #000;
            font-size: 9pt;
            font-weight: 600;
            padding-left: 4px;
            min-height: 14px;
          }
          .patient-section {
            border: 1px solid #000;
            padding: 5px 8px;
            margin-bottom: 6px;
          }
          .section-banner {
            font-weight: 700;
            font-size: 8.5pt;
            text-transform: uppercase;
            margin-bottom: 5px;
            letter-spacing: 0.2px;
          }
          .p-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 5px 14px;
          }
          .p-row {
            display: flex;
            align-items: center;
            font-size: 8.5pt;
          }
          .p-label {
            white-space: nowrap;
            margin-right: 5px;
          }
          .digit-boxes {
            display: inline-flex;
          }
          .digit-box {
            width: 14px;
            height: 16px;
            border: 1px solid #000;
            border-right: none;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 8.5pt;
            font-weight: 700;
          }
          .digit-box:last-child {
            border-right: 1px solid #000;
          }
          .check-square {
            width: 13px;
            height: 13px;
            border: 1px solid #000;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 9pt;
            font-weight: 700;
            margin-left: 4px;
          }
          .title-strip {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin: 6px 0;
          }
          .title-left {
            font-size: 8.5pt;
            font-weight: 700;
            line-height: 1.2;
          }
          .title-center {
            font-size: 15pt;
            font-weight: 700;
            letter-spacing: 1px;
            text-align: center;
          }
          .title-right {
            border: 1px solid #000;
            border-collapse: collapse;
            font-size: 8pt;
          }
          .title-right td {
            border: 1px solid #000;
            padding: 2px 6px;
          }
          .title-right td.num {
            font-weight: 700;
            text-align: center;
            width: 24px;
          }
          .title-right td.active-proc {
            background: #e2e8f0;
            font-weight: 700;
          }
          .mkb-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 6px;
            font-size: 8.5pt;
          }
          .mkb-table th, .mkb-table td {
            border: 1px solid #000;
            padding: 3px 6px;
            text-align: left;
          }
          .mkb-table th {
            background: #f1f5f9;
            font-weight: 700;
          }
          .box-block {
            border: 1px solid #000;
            margin-bottom: 6px;
          }
          .box-header {
            background: #f1f5f9;
            border-bottom: 1px solid #000;
            padding: 3px 7px;
            font-weight: 700;
            font-size: 8.5pt;
            display: flex;
            justify-content: space-between;
          }
          .naod-body {
            padding: 7px 8px;
            min-height: 255px;
            display: flex;
            gap: 12px;
          }
          .naod-text {
            flex: 1;
            white-space: pre-wrap;
            font-size: 9.2pt;
            line-height: 1.38;
          }
          .naod-image-panel {
            width: 185px;
            flex-shrink: 0;
            border: 1px solid #000;
            padding: 4px;
            background: #fafafa;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: space-between;
          }
          .img-frame {
            position: relative;
            width: 175px;
            background: #000;
            overflow: hidden;
          }
          .img-frame img.base {
            width: 100%;
            height: auto;
            display: block;
          }
          .img-frame img.mask {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            object-fit: fill;
          }
          .img-caption {
            width: 100%;
            font-size: 7.5pt;
            margin-top: 4px;
            border-top: 1px solid #cbd5e1;
            padding-top: 3px;
          }
          .img-caption div {
            margin-bottom: 1px;
          }
          .therapy-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 6px;
            font-size: 8pt;
          }
          .therapy-table th, .therapy-table td {
            border: 1px solid #000;
            padding: 3px 5px;
          }
          .therapy-table th {
            background: #f1f5f9;
            font-weight: 700;
            text-align: left;
          }
          .therapy-table td {
            height: 18px;
          }
          .further-box {
            border: 1px solid #000;
            padding: 5px 8px;
            margin-bottom: 6px;
            min-height: 46px;
            font-size: 8.8pt;
          }
          .further-title {
            font-weight: 700;
            font-size: 8.5pt;
            margin-bottom: 3px;
          }
          .rec-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 8px;
            font-size: 8pt;
          }
          .rec-table td {
            border: 1px solid #000;
            padding: 3px 6px;
          }
          .sign-section {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            margin-top: 10px;
            font-size: 8.5pt;
          }
          .sign-left {
            line-height: 1.8;
          }
          .sign-right {
            text-align: center;
            width: 240px;
          }
          .mp-circle {
            margin: 4px auto 12px auto;
            font-weight: 700;
            font-size: 9pt;
          }
          .sign-line {
            border-top: 1px solid #000;
            padding-top: 2px;
            font-size: 8pt;
          }
          .fzorsm-footer {
            margin-top: 8px;
            border-top: 1px solid #000;
            padding-top: 4px;
            display: flex;
            justify-content: space-between;
            font-size: 7pt;
            line-height: 1.25;
          }
          .fzorsm-code {
            font-weight: 700;
            white-space: nowrap;
            margin-left: 10px;
          }
        </style>
      </head>
      <body>
        <div class="form-container">
          <div class="top-upat-row">
            <span>УПАТ БР.</span>
            <div class="upat-box">${escapeHtml(studyId)}</div>
          </div>

          <div class="inst-box">
            <div class="inst-line">
              <span class="inst-label">Здравствена установа:</span>
              <span class="fill-line">ЈЗУ / ПЗУ Оддел за дијагностичка радиологија — MedAI Clinical</span>
            </div>
            <div class="inst-line">
              <span class="inst-label">Место, Општина:</span>
              <span class="fill-line">Скопје</span>
              <span class="inst-label" style="margin-left:14px;">Специјалност:</span>
              <span class="fill-line">Радиодијагностика (Ултразвук)</span>
            </div>
          </div>

          <div class="patient-section">
            <div class="section-banner">ПОДАТОЦИ ЗА ПАЦИЕНТОТ</div>
            <div class="p-grid">
              <div>
                <div class="p-row" style="margin-bottom:4px;">
                  <span class="p-label">Име и Презиме:</span>
                  <span class="fill-line">${anonymizeHeader ? 'АНОНИМИЗИРАН ПАЦИЕНТ (GDPR)' : ''}</span>
                </div>
                <div class="p-row" style="margin-bottom:4px;">
                  <span class="p-label">Датум на раѓање:</span>
                  <span class="digit-boxes">${emptyBoxes(8)}</span>
                </div>
                <div class="p-row">
                  <span class="p-label">Држава на осиг.:</span>
                  <span class="fill-line">РС Македонија</span>
                </div>
              </div>

              <div>
                <div class="p-row" style="margin-bottom:4px;">
                  <span class="p-label">ЕЗБО / ЕМБГ:</span>
                  <span class="digit-boxes">${emptyBoxes(13)}</span>
                </div>
                <div class="p-row" style="margin-bottom:4px;">
                  <span class="p-label">Новороденче:</span>
                  <span class="check-square"></span>
                  <span class="p-label" style="margin-left:10px;">Странски осиг.:</span>
                  <span class="check-square"></span>
                </div>
                <div class="p-row">
                  <span class="p-label">ЕНИС / Бр. на осиг. / пасош:</span>
                  <span class="fill-line"></span>
                </div>
              </div>
            </div>
          </div>

          <div class="title-strip">
            <div class="title-left">
              СПЕЦИЈАЛИСТИЧКИ /<br/>
              СУПСПЕЦИЈАЛИСТИЧКИ /<br/>
              ИНТЕРСПЕЦИЈАЛИСТИЧКИ<br/>
              ПРЕГЛЕД
            </div>
            <div class="title-center">ИЗВЕШТАЈ</div>
            <table class="title-right">
              <tr>
                <td class="num">1</td>
                <td>Специјалист / супспецијалист</td>
              </tr>
              <tr>
                <td class="num">1A</td>
                <td>Избран лекар гинеколог</td>
              </tr>
              <tr>
                <td class="num">2</td>
                <td>Дијагностичка лабораторија</td>
              </tr>
              <tr>
                <td class="num active-proc">3 ✓</td>
                <td class="active-proc">Дијагностичка процедура</td>
              </tr>
            </table>
          </div>

          <table class="mkb-table">
            <thead>
              <tr>
                <th style="width:22%;">Дијагноза по МКБ 10</th>
                <th style="width:16%;">Шифра по МКБ 10</th>
                <th>Опис на МКБ 10</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Упатна / Работна:</strong></td>
                <td><strong>${escapeHtml(mkb.code)}</strong></td>
                <td>${escapeHtml(mkb.desc)}</td>
              </tr>
            </tbody>
          </table>

          <div class="box-block">
            <div class="box-header">
              <span>Анамнеза и наод:</span>
              <span>Класификација: ${escapeHtml(biradsCode)}</span>
            </div>
            <div class="naod-body">
              <div class="naod-text">${escapeHtml(finalReport)}</div>
              ${previewUrl ? `
                <div class="naod-image-panel">
                  <div class="img-frame">
                    <img class="base" src="${previewUrl}" />
                    ${maskUrl && showMask ? `<img class="mask" src="${maskUrl}" style="opacity:${maskOpacity / 100}" />` : ''}
                  </div>
                  <div class="img-caption">
                    <div><strong>Категорија:</strong> ${escapeHtml(biradsCode)}</div>
                    <div><strong>Димензии:</strong> ${escapeHtml(dimensions)}</div>
                    <div><strong>Површина:</strong> ${coverage}%</div>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>

          <table class="therapy-table">
            <thead>
              <tr>
                <th style="width:32%;">Аплицирана терапија (Генерика)</th>
                <th style="width:52%;">Форма и јачина, сигнатура, времетраење</th>
                <th style="width:16%;">Поз. листа (Д/Н)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>/</td>
                <td>Не е аплицирана медикаментозна терапија при дијагностичката процедура</td>
                <td>/</td>
              </tr>
            </tbody>
          </table>

          <div class="further-box">
            <div class="further-title">Упатство за понатамошно лекување и препорачана терапија:</div>
            <div>${escapeHtml(furtherTreatmentText)}</div>
          </div>

          <table class="rec-table">
            <tr>
              <td style="width:14%; font-weight:700; background:#f1f5f9;" rowspan="2">Препораки:</td>
              <td style="width:28%;"><span class="check-square" style="margin-right:5px;"></span> Боледување</td>
              <td style="width:28%;">Денови, месеци: ___________</td>
              <td style="width:30%;">Шифра: ______________</td>
            </tr>
            <tr>
              <td><span class="check-square" style="margin-right:5px;">${analysisResult?.classification === 'benign' ? '✓' : ''}</span> Контролен преглед</td>
              <td><span class="check-square" style="margin-right:5px;"></span> Ортопедско помагало</td>
              <td><span class="check-square" style="margin-right:5px;">${analysisResult?.classification === 'malignant' ? '✓' : ''}</span> Конзилиум</td>
            </tr>
          </table>

          <div class="sign-section">
            <div class="sign-left">
              <div><strong>Датум на извештај:</strong> ${today}</div>
              <div><strong>Лекар:</strong> Спец. радиолог</div>
            </div>
            <div class="mp-circle">М.П.</div>
            <div class="sign-right">
              <div style="height:24px;"></div>
              <div class="sign-line">Име и презиме / Факсимил и потпис</div>
            </div>
          </div>

          <div class="fzorsm-footer">
            <div>
              <strong>Напомена:</strong> Осигуреното лице е должно во рок од 3 дена по извршениот специјалистичко-консултативен преглед во здравствената установа од секундарно или терциерно ниво да го посети избраниот лекар со медицинската документација, со цел остварување на правата од задолжителното здравствено осигурување.
            </div>
            <div class="fzorsm-code">ФЗОРСМ - Образец СИ</div>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
              window.close();
            }, 350);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const badge = analysisResult
    ? CLASS_BADGES[analysisResult.classification] || CLASS_BADGES.benign
    : null;

  const probs = analysisResult?.probabilities || {};

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-blue-600" />
          <span className="font-semibold text-lg text-slate-900">MedAI</span>
          <span className="text-xs bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full hidden sm:inline">
            AI Радиолошки асистент
          </span>
        </div>

        <span className="text-xs text-slate-500">
          Потребна е лекарска верификација
        </span>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 max-w-7xl w-full mx-auto">
        <section className="lg:col-span-3 bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-700 mb-3">
              1. Ултразвучна снимка
            </h2>

            <label className="block border border-dashed border-slate-300 hover:border-blue-500 rounded-lg p-4 text-center cursor-pointer bg-slate-50">
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <Upload className="w-5 h-5 text-slate-500 mx-auto mb-1.5" />
              <p className="text-xs font-medium text-slate-700 truncate">
                {selectedFile ? selectedFile.name : 'Избери слика (PNG, JPG)'}
              </p>
            </label>

            <div className="mt-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Пациент
              </label>

              <select
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                className="w-full border border-slate-300 rounded-md p-2 text-xs bg-white"
              >
                <option value="">Избери пациент...</option>
                {patients.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.full_name} ({patient.patient_code})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleCreatePatient}
                className="w-full mt-2 border border-blue-200 text-blue-700 hover:bg-blue-50 text-xs font-medium py-2 rounded-md"
              >
                + Нов пациент
              </button>

              <div className="mt-4 border-t border-slate-200 pt-3">
                <h3 className="text-xs font-semibold text-slate-700 mb-2">
                  Историја на анализи
                </h3>

                {!selectedPatientId ? (
                  <p className="text-[11px] text-slate-500">
                    Изберете пациент за да ја видите неговата историја.
                  </p>
                ) : isLoadingStudies ? (
                  <p className="text-[11px] text-slate-500">
                    Се вчитува историјата...
                  </p>
                ) : patientStudies.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    Нема претходни анализи за овој пациент.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {patientStudies.map((study) => (
                      <div
                        key={study.study_id}
                        className="border border-slate-200 rounded-md p-2 bg-slate-50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-800">
                            {study.study_id}
                          </span>

                          <span className="text-[10px] text-slate-500">
                            {new Date(study.created_at).toLocaleDateString('mk-MK')}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-600 mt-1">
                          Резултат: {study.classification || 'Непознат'}
                        </p>

                        <p className="text-[10px] text-slate-500">
                          Сигурност: {study.confidence != null
                            ? `${(study.confidence * 100).toFixed(1)}%`
                            : 'Нема податок'}
                        </p>

                        <p className="text-[10px] mt-1">
                          {study.final_report
                            ? 'Извештајот е зачуван'
                            : 'Нема конечен извештај'}
                        </p>

                        <button
                          type="button"
                          onClick={() => handleOpenStudy(study.study_id)}
                          className="mt-2 w-full text-[10px] font-medium text-blue-700 border border-blue-200 rounded px-2 py-1 hover:bg-blue-50"
                        >
                          Отвори анализа
                        </button>

                      </div>
                    ))}
                  </div>
                )}
              </div>

              {patients.length === 0 && (
                <p className="text-[10px] text-amber-600 mt-1">
                  Нема регистрирани пациенти.
                </p>
              )}
            </div>

            <label className="mt-2.5 flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={anonymizeHeader}
                onChange={(e) => setAnonymizeHeader(e.target.checked)}
                className="accent-blue-600 rounded"
              />
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>GDPR анонимизација на заглавие</span>
            </label>

            <button
              onClick={handleAnalyzeImage}
              disabled={!selectedFile || !selectedPatientId || isAnalyzing}
              className="w-full mt-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-medium py-2.5 rounded-md flex items-center justify-center gap-2"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Анализирање...
                </>
              ) : (
                'Анализирај'
              )}
            </button>
          </div>

          {analysisResult && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-500 uppercase">
                  Резултат
                </h3>
                {analysisResult.birads?.code && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-white">
                    {analysisResult.birads.code}
                  </span>
                )}
              </div>

              <div className={`p-2.5 rounded-md border text-xs font-medium ${badge.color}`}>
                {badge.label}
              </div>

              <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-md border border-slate-200">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Распределба на веројатности:
                </span>
                {[
                  { key: 'benign', name: 'Бенигно', bar: 'bg-amber-500' },
                  { key: 'malignant', name: 'Малигно', bar: 'bg-red-500' },
                  { key: 'normal', name: 'Уредно', bar: 'bg-emerald-500' }
                ].map((item) => {
                  const pct = Math.round((probs[item.key] || 0) * 100);
                  return (
                    <div key={item.key} className="text-[11px]">
                      <div className="flex justify-between text-slate-700 mb-0.5">
                        <span>{item.name}</span>
                        <span className="font-semibold">{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div className={`h-full ${item.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {xaiMetrics && (
                <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-md border border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Explainable AI (Морфолошки маркери):
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">ACR BI-RADS</span>
                  </div>
                  <div className="space-y-1.5 pt-0.5">
                    {xaiMetrics.map((m, i) => {
                      const dotColor =
                        m.tone === 'red'
                          ? 'bg-red-500'
                          : m.tone === 'amber'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500';
                      return (
                        <div key={i} className="flex items-start gap-2 text-[11px] leading-snug">
                          <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${dotColor}`} />
                          <div>
                            <div className="font-medium text-slate-800">{m.title}</div>
                            <div className="text-[10px] text-slate-500">{m.detail}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="text-xs space-y-1 py-1.5 border-y border-slate-100">
                <div className="flex justify-between">
                  <span className="text-slate-500">Димензии:</span>
                  <span className="font-medium text-slate-800">
                    {analysisResult.lesion_dimensions}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Површина на маска:</span>
                  <span className="font-medium text-slate-800">
                    {(analysisResult.mask_coverage_pct || 0).toFixed(1)}%
                  </span>
                </div>
              </div>

              <div>
                <span className="text-xs font-medium text-slate-500 block mb-1">
                  Почетен нацрт:
                </span>
                <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-md border border-slate-200 leading-relaxed">
                  {analysisResult.initial_draft}
                </p>
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-slate-500" /> Приказ и маска
              </h2>

              {maskUrl && (
                <button
                  onClick={() => setShowMask(!showMask)}
                  className="px-2 py-1 rounded text-xs border border-slate-300 text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                >
                  {showMask ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {showMask ? 'Скриј маска' : 'Прикажи маска'}
                </button>
              )}
            </div>

            <div
              className={`relative bg-slate-950 rounded-md overflow-hidden w-full ${!previewUrl ? 'h-[260px] flex items-center justify-center' : ''
                }`}
            >
              {analysisResult && (
                <span className="absolute top-2.5 left-2.5 z-20 text-[11px] font-mono text-slate-200 bg-black/70 backdrop-blur-sm px-2 py-0.5 rounded border border-white/10">
                  {analysisResult.study_id}
                </span>
              )}

              <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1 bg-white/95 shadow-sm px-1.5 py-0.5 rounded text-slate-700">
                <button
                  onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))}
                  className="p-1 hover:bg-slate-200 rounded"
                  title="Одзумирај"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono px-1 min-w-[38px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  onClick={() => setZoom((z) => Math.min(3.0, +(z + 0.2).toFixed(1)))}
                  className="p-1 hover:bg-slate-200 rounded"
                  title="Зумирај"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setZoom(1)}
                  className="p-1 hover:bg-slate-200 rounded"
                  title="Ресетирај зум"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {previewUrl ? (
                <div className="w-full overflow-auto max-h-[460px]">
                  <div
                    style={{
                      transform: `scale(${zoom})`,
                      transformOrigin: 'center center'
                    }}
                    className="relative w-full transition-transform duration-150"
                  >
                    <img
                      src={previewUrl}
                      alt="Ultrasound"
                      className="w-full h-auto block select-none"
                    />
                    {showMask && maskUrl && (
                      <img
                        src={maskUrl}
                        alt="Segmentation Mask"
                        style={{ opacity: maskOpacity / 100 }}
                        className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                      />
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">Нема прикачена слика</p>
              )}
            </div>

            {maskUrl && (
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                <Sliders className="w-3.5 h-3.5" />
                <span>Проѕирност:</span>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={maskOpacity}
                  onChange={(e) => setMaskOpacity(e.target.value)}
                  className="w-full accent-blue-600 cursor-pointer"
                />
                <span className="font-mono w-8 text-right">{maskOpacity}%</span>
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 pt-3 flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-700">
                2. Белешки од доктор
              </h3>

              {!isRecording ? (
                <button
                  onClick={startRecording}
                  disabled={isTranscribing}
                  className="px-2.5 py-1 rounded text-xs border border-slate-300 text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                >
                  <Mic className="w-3.5 h-3.5 text-blue-600" />
                  {isTranscribing ? 'Транскрипција...' : 'Диктирај (Whisper)'}
                </button>
              ) : (
                <button
                  onClick={stopRecording}
                  className="px-2.5 py-1 rounded text-xs bg-red-600 text-white flex items-center gap-1"
                >
                  <Square className="w-3.5 h-3.5" /> Стоп
                </button>
              )}
            </div>

            <textarea
              value={doctorNotes}
              onChange={(e) => setDoctorNotes(e.target.value)}
              placeholder="Внесете клинички белешки или користете гласовен внес..."
              className="w-full flex-1 min-h-[110px] bg-white border border-slate-300 focus:border-blue-500 rounded-md p-2.5 text-xs font-sans text-slate-800 leading-relaxed resize-none focus:outline-none"
            />

            <button
              onClick={handleGenerateFinalReport}
              disabled={!analysisResult || isGenerating}
              className="w-full mt-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-medium py-2.5 rounded-md flex items-center justify-center gap-2"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Генерирање извештај...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Генерирај конечен извештај
                </>
              )}
            </button>
          </div>
        </section>

        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-slate-500" /> 3. Конечен извештај
            </h2>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleCopyReport}
                disabled={!finalReport}
                className="text-xs border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-slate-700 px-2 py-1 rounded flex items-center gap-1"
                title="Копирај текст"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>

              <button
                onClick={handleDownloadReport}
                disabled={!finalReport}
                className="text-xs border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-slate-700 px-2 py-1 rounded flex items-center gap-1"
                title="Симни TXT"
              >
                <Download className="w-3.5 h-3.5" /> TXT
              </button>

              <button
                onClick={handleDownloadWord}
                disabled={!finalReport}
                className="text-xs border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-40 text-indigo-700 px-2 py-1 rounded flex items-center gap-1 font-medium"
                title="Симни Word документ (.doc)"
              >
                <FileText className="w-3.5 h-3.5" /> Word
              </button>

              <button
                onClick={handlePrintPdf}
                disabled={!finalReport}
                className="text-xs border border-blue-200 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 text-blue-700 px-2 py-1 rounded flex items-center gap-1 font-medium"
                title="Печати / Симни PDF"
              >
                <Printer className="w-3.5 h-3.5" /> PDF
              </button>
            </div>
          </div>

          <textarea
            value={finalReport}
            onChange={(e) => setFinalReport(e.target.value)}
            placeholder="МЕДИЦИНСКИ ИЗВЕШТАЈ"
            className="w-full flex-1 min-h-[420px] bg-slate-50/40 border border-slate-300 focus:border-blue-500 focus:bg-white rounded-md p-4 text-[14px] font-sans text-slate-800 leading-7 tracking-normal resize-none focus:outline-none"
          />

          <p className="mt-2.5 text-[11px] text-slate-500 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            Проверете ги сите клинички податоци пред финализирање.
          </p>
        </section>
      </main>
    </div>
  );
}