import React, { useState, useRef, useEffect } from 'react';
import {
  Upload, Activity, FileText, Layers, Eye, EyeOff,
  AlertTriangle, Mic, Square, ZoomIn, ZoomOut, RotateCcw,
  Download, Sparkles, Sliders, Copy, Check, Loader2, Printer,
  ShieldCheck, Crosshair, Search, UserPlus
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

const extractBirthDateFromEmbg = (embg) => {
  if (!embg || !/^\d{13}$/.test(embg)) return '';
  const day = embg.slice(0, 2);
  const month = embg.slice(2, 4);
  const yearPart = parseInt(embg.slice(4, 7), 10);
  const year = yearPart >= 900 ? `1${embg.slice(4, 7)}` : `2${embg.slice(4, 7)}`;
  return `${day}.${month}.${year}`;
};

const maskEmbgStars = (embg) => {
  const digits = (embg || '').replace(/\D/g, '').slice(0, 13);
  return '*'.repeat(digits.length);
};

export default function App() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [patientStudies, setPatientStudies] = useState([]);
  const [isLoadingStudies, setIsLoadingStudies] = useState(false);

  // Пребарување во хедер
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);

  // Форма за нов пациент / ЕМБГ
  const [showNewPatientForm, setShowNewPatientForm] = useState(false);
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientEmbg, setNewPatientEmbg] = useState('');
  const [isCreatingPatient, setIsCreatingPatient] = useState(false);

  const [previewUrl, setPreviewUrl] = useState('');
  const [maskUrl, setMaskUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [anonymizeHeader, setAnonymizeHeader] = useState(true);

  const [analysisResult, setAnalysisResult] = useState(null);
  const [xaiMetrics, setXaiMetrics] = useState(null);
  const [caliperBox, setCaliperBox] = useState(null);
  const [showCaliper, setShowCaliper] = useState(true);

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

  const cachedImageRef = useRef({ key: '', dataUrl: '' });
  const searchBoxRef = useRef(null);
  const isManualEditRef = useRef(false);

  const apiBase = window.location.port === '5173' ? 'http://127.0.0.1:8000' : '';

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

  const loadStudiesForPatient = async (patientId) => {
    if (!patientId) {
      setPatientStudies([]);
      return;
    }
    setIsLoadingStudies(true);
    try {
      const res = await fetch(`${apiBase}/api/patients/${patientId}/studies`);
      if (!res.ok) throw new Error('Грешка при вчитување на историјата.');
      const data = await res.json();
      setPatientStudies(data);
    } catch (err) {
      console.error(err);
      setPatientStudies([]);
    } finally {
      setIsLoadingStudies(false);
    }
  };

  useEffect(() => {
    loadPatients();
  }, []);

  useEffect(() => {
    loadStudiesForPatient(selectedPatientId);
  }, [selectedPatientId]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setShowSearchDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `${apiBase}/api/patients/search?q=${encodeURIComponent(trimmed)}`
        );
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data);
          setShowSearchDropdown(true);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setIsSearching(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const getMkbInfo = (cls) => {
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
    return mkbMap[cls] || {
      code: 'N64.9',
      desc: 'Нарушување на дојка, неспецифицирано'
    };
  };

  const getRecommendationText = (cls) => {
    const clinicalRecommendations = {
      malignant:
        'Индицирана е коре-иглена биопсија (Core Needle Biopsy - CNB) под ултразвучна контрола за хистопатолошка верификација и понатамошна евалуација од онколошки конзилиум.',
      benign:
        'Се препорачува контролен ултразвучен преглед за 6 месеци заради следење на морфолошката стабилност на промената.',
      normal:
        'Уреден ултрасонографски наод. Се препорачува редовна годишна скрининг контрола согласно возраста.'
    };
    return (
      clinicalRecommendations[cls] ||
      'Потребна е корелација со клиничкиот преглед и дополнителна дијагностика по проценка на радиолог.'
    );
  };

  const formatClinicalReport = (aiGeneratedText, analysis, customNotes = null) => {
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
    const mkb = getMkbInfo(analysis?.classification);
    const recommendation = getRecommendationText(analysis?.classification);

    const findingBody = (cleanAiText || analysis?.initial_draft || '').trim();
    const trimmedNotes = (customNotes !== null ? customNotes : doctorNotes || '').trim();
    const notesBlock = trimmedNotes
      ? `\n\nКлиничка опсервација на радиологот:\n${trimmedNotes}`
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
      `${biradsCode}${biradsLabel ? ` (${biradsLabel})` : ''} — МКБ-10: ${mkb.code}.`,
      ``,
      `Препорака:`,
      `${recommendation}`
    ].join('\n');
  };

  const saveReportToDatabase = async (reportTextToSave, targetStudyId = null, targetPatientId = null) => {
    const sid = targetStudyId || analysisResult?.study_id;
    const pid = targetPatientId || selectedPatientId;
    if (!sid || !reportTextToSave || !reportTextToSave.trim()) return;

    try {
      const currentPatient = patients.find((p) => String(p.id) === String(pid));
      await fetch(`${apiBase}/api/reports/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          study_id: sid,
          patient_id: currentPatient ? currentPatient.id : null,
          embg: currentPatient?.embg || null,
          full_name: currentPatient?.full_name || null,
          birth_date: currentPatient?.birth_date || null,
          doctor_notes: doctorNotes.trim(),
          final_report: reportTextToSave.trim()
        })
      });
      await loadStudiesForPatient(pid);
    } catch (err) {
      console.error('Автоматско зачувување:', err);
    }
  };

  // Автоматско зачувување при рачно уредување на текстот во Образец СИ
  useEffect(() => {
    if (!isManualEditRef.current || !analysisResult?.study_id || !finalReport.trim()) {
      return;
    }
    const timer = setTimeout(() => {
      isManualEditRef.current = false;
      saveReportToDatabase(finalReport);
    }, 900);
    return () => clearTimeout(timer);
  }, [finalReport]);

  const handleOpenStudy = async (studyId, overridePatientId = null) => {
    try {
      const res = await fetch(`${apiBase}/api/studies/${studyId}`);
      if (!res.ok) {
        throw new Error('Не може да се отвори старата анализа.');
      }

      const data = await res.json();
      const result = data.result || {};
      const resolvedPatientId = overridePatientId
        ? String(overridePatientId)
        : data.patient_id
        ? String(data.patient_id)
        : selectedPatientId;

      if (resolvedPatientId) {
        setSelectedPatientId(resolvedPatientId);
      }

      const savedNotes = data.doctor_notes || '';
      const storedReport = (data.final_report || '').trim();
      const fullReport = storedReport
        ? formatClinicalReport(storedReport, result, savedNotes)
        : formatClinicalReport('', result, savedNotes);

      isManualEditRef.current = false;
      setAnalysisResult(result);
      setDoctorNotes(savedNotes);
      setFinalReport(fullReport);
      setXaiMetrics(null);
      setShowMask(true);
      setZoom(1);
      setShowSearchDropdown(false);

      // Ако претходно бил само нацрт без зачуван извештај, веднаш го зачувуваме целосниот во база
      if (!storedReport && fullReport) {
        saveReportToDatabase(fullReport, result.study_id || studyId, resolvedPatientId);
      }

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

  const handleCreatePatient = async (e) => {
    e.preventDefault();
    const fullName = newPatientName.trim();
    const cleanEmbg = newPatientEmbg.replace(/\s+/g, '');

    if (!fullName) {
      alert('Внесете име и презиме на пациентот.');
      return;
    }
    if (cleanEmbg && !/^\d{13}$/.test(cleanEmbg)) {
      alert('ЕМБГ мора да содржи точно 13 цифри.');
      return;
    }

    setIsCreatingPatient(true);
    try {
      const res = await fetch(`${apiBase}/api/patients`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          full_name: fullName,
          embg: cleanEmbg || null,
          birth_date: extractBirthDateFromEmbg(cleanEmbg) || null
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.detail || 'Грешка при креирање пациент.');
      }

      const patient = await res.json();

      setPatients((prev) => {
        const exists = prev.some((p) => p.id === patient.id);
        return exists
          ? prev.map((p) => (p.id === patient.id ? patient : p))
          : [patient, ...prev];
      });
      setSelectedPatientId(String(patient.id));
      setNewPatientName('');
      setNewPatientEmbg('');
      setShowNewPatientForm(false);
    } catch (err) {
      alert(err.message);
    } finally {
      setIsCreatingPatient(false);
    }
  };

  useEffect(() => {
    cachedImageRef.current = { key: '', dataUrl: '' };
  }, [previewUrl, maskUrl, showMask, maskOpacity, showCaliper, caliperBox]);

  useEffect(() => {
    if (!analysisResult || !maskUrl) {
      setXaiMetrics(null);
      setCaliperBox(null);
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
        setCaliperBox(null);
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

      const clampedMinX = Math.max(2, (minX / w) * 100);
      const clampedMaxX = Math.min(98, ((maxX + 1) / w) * 100);
      const clampedMinY = Math.max(2, (minY / h) * 100);
      const clampedMaxY = Math.min(98, ((maxY + 1) / h) * 100);

      setCaliperBox({
        minXPct: clampedMinX,
        maxXPct: clampedMaxX,
        minYPct: clampedMinY,
        maxYPct: clampedMaxY,
        midXPct: (clampedMinX + clampedMaxX) / 2,
        midYPct: (clampedMinY + clampedMaxY) / 2
      });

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
          title: `${
            cls === 'malignant' ? 'Висока веројатност за малигнитет' : 'Доминантен бениген профил'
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
    setCaliperBox(null);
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
      await loadStudiesForPatient(selectedPatientId);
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
    } catch {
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

  const handleGenerateFinalReport = async () => {
    if (!analysisResult) return;

    isManualEditRef.current = false;
    const instantDraft = formatClinicalReport('', analysisResult);
    setFinalReport(instantDraft);

    const hasDoctorNotes = Boolean((doctorNotes || '').trim());
    if (!hasDoctorNotes) {
      setIsGenerating(false);
      saveReportToDatabase(instantDraft);
      return;
    }

    setIsGenerating(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    try {
      const res = await fetch(`${apiBase}/api/generate-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          study_id: analysisResult.study_id,
          classification: analysisResult.classification,
          confidence: analysisResult.confidence,
          initial_draft: analysisResult.initial_draft,
          doctor_notes: doctorNotes.trim(),
          lesion_dimensions: analysisResult.lesion_dimensions || null,
          mask_coverage_pct: analysisResult.mask_coverage_pct || 0,
          birads: analysisResult.birads || null,
          xai_metrics: xaiMetrics || []
        })
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        const finalText = data?.final_report
          ? formatClinicalReport(data.final_report, analysisResult)
          : instantDraft;
        setFinalReport(finalText);
        setIsGenerating(false);
        saveReportToDatabase(finalText);
      } else {
        setIsGenerating(false);
        saveReportToDatabase(instantDraft);
      }
    } catch {
      clearTimeout(timeoutId);
      setIsGenerating(false);
      saveReportToDatabase(instantDraft);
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
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${analysisResult?.study_id || 'MedAI'}_Izvestaj.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  const drawCaliperOnCanvas = (ctx, w, h) => {
    if (!showCaliper || !caliperBox) return;

    const x1 = (caliperBox.minXPct / 100) * w;
    const x2 = (caliperBox.maxXPct / 100) * w;
    const y1 = (caliperBox.minYPct / 100) * h;
    const y2 = (caliperBox.maxYPct / 100) * h;
    const mx = (caliperBox.midXPct / 100) * w;
    const my = (caliperBox.midYPct / 100) * h;

    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(1.5, w * 0.004);
    ctx.setLineDash([4, 3]);

    ctx.beginPath();
    ctx.moveTo(x1, my);
    ctx.lineTo(x2, my);
    ctx.moveTo(mx, y1);
    ctx.lineTo(mx, y2);
    ctx.stroke();

    ctx.setLineDash([]);
    const drawPlus = (px, py) => {
      const r = Math.max(3, w * 0.01);
      ctx.beginPath();
      ctx.moveTo(px - r, py);
      ctx.lineTo(px + r, py);
      ctx.moveTo(px, py - r);
      ctx.lineTo(px, py + r);
      ctx.stroke();
    };
    drawPlus(x1, my);
    drawPlus(x2, my);
    drawPlus(mx, y1);
    drawPlus(mx, y2);

    const dimLabel = analysisResult?.lesion_dimensions;
    if (dimLabel && dimLabel !== 'Нема податок') {
      const fullLabel = `+ ${dimLabel}`;
      const fontSize = Math.max(10, Math.round(w * 0.032));
      ctx.font = `bold ${fontSize}px monospace`;
      const textWidth = ctx.measureText(fullLabel).width;
      const padX = 5;
      const padY = 3;
      const boxW = Math.min(textWidth + padX * 2, w - 8);
      const boxH = fontSize + padY * 2;
      const preferredX = x2 + 4 + boxW <= w - 4 ? x2 + 4 : x1 - boxW - 4;
      const preferredY = y2 + 4 + boxH <= h - 4 ? y2 + 4 : y1 - boxH - 4;
      const bx = Math.min(Math.max(4, preferredX), w - boxW - 4);
      const by = Math.min(Math.max(4, preferredY), h - boxH - 4);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.fillStyle = '#fef08a';
      ctx.fillText(fullLabel, bx + padX, by + fontSize);
    }

    ctx.restore();
  };

  const getCombinedImageDataUrl = async () => {
    if (!previewUrl) return '';
    const cacheKey = `${previewUrl}|${maskUrl}|${showMask}|${maskOpacity}|${showCaliper}`;
    if (cachedImageRef.current.key === cacheKey && cachedImageRef.current.dataUrl) {
      return cachedImageRef.current.dataUrl;
    }

    return new Promise((resolve) => {
      let resolved = false;
      const safeResolve = (val) => {
        if (!resolved) {
          resolved = true;
          if (val) cachedImageRef.current = { key: cacheKey, dataUrl: val };
          resolve(val);
        }
      };

      const fallbackTimer = setTimeout(() => safeResolve(''), 450);

      const baseImg = new Image();
      baseImg.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = baseImg.naturalWidth || 320;
        canvas.height = baseImg.naturalHeight || 240;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(baseImg, 0, 0, canvas.width, canvas.height);

        const finalizeCanvas = () => {
          drawCaliperOnCanvas(ctx, canvas.width, canvas.height);
          clearTimeout(fallbackTimer);
          try {
            safeResolve(canvas.toDataURL('image/png'));
          } catch {
            safeResolve('');
          }
        };

        if (showMask && maskUrl) {
          const maskImg = new Image();
          maskImg.crossOrigin = 'anonymous';
          maskImg.onload = () => {
            try {
              ctx.globalAlpha = maskOpacity / 100;
              ctx.drawImage(maskImg, 0, 0, canvas.width, canvas.height);
              ctx.globalAlpha = 1;
            } catch {
            }
            finalizeCanvas();
          };
          maskImg.onerror = () => {
            finalizeCanvas();
          };
          maskImg.src = maskUrl;
        } else {
          finalizeCanvas();
        }
      };
      baseImg.onerror = () => {
        clearTimeout(fallbackTimer);
        safeResolve('');
      };
      baseImg.src = previewUrl;
    });
  };

  const buildFzorsmHtml = (combinedImgDataUrl, mode = 'print') => {
    const today = new Date().toLocaleDateString('mk-MK');
    const studyId = analysisResult?.study_id || '';
    const biradsCode = analysisResult?.birads?.code || 'BI-RADS 0';
    const dimensions = analysisResult?.lesion_dimensions || '/';
    const coverage = (analysisResult?.mask_coverage_pct || 0).toFixed(1);
    const mkb = getMkbInfo(analysisResult?.classification);

    const activePatient = patients.find((p) => String(p.id) === String(selectedPatientId));
    const patientDisplayName = anonymizeHeader
      ? 'АНОНИМИЗИРАН ПАЦИЕНТ (GDPR)'
      : activePatient?.full_name || '';

    const rawEmbg = (activePatient?.embg || '').replace(/\D/g, '').slice(0, 13);
    const maskedEmbgChars = maskEmbgStars(rawEmbg);
    const birthRaw =
      activePatient?.birth_date || extractBirthDateFromEmbg(rawEmbg) || '';
    const birthDigits = birthRaw.replace(/\D/g, '').slice(0, 8);

    const recommendationMatch = finalReport.match(/Препорака:\s*([\s\S]*)$/);
    const furtherTreatmentText = recommendationMatch
      ? recommendationMatch[1].trim()
      : getRecommendationText(analysisResult?.classification);

    const escapeHtml = (str) =>
      String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const renderDigitBoxes = (count, charsStr) =>
      Array.from({ length: count })
        .map((_, i) => {
          const ch = charsStr[i] || '';
          return mode === 'word'
            ? `[${ch || ' '}]`
            : `<span class="digit-box">${escapeHtml(ch)}</span>`;
        })
        .join('');

    const formattedReportHtml =
      mode === 'word'
        ? escapeHtml(finalReport).replace(/\n/g, '<br/>')
        : escapeHtml(finalReport);

    const isBenign = analysisResult?.classification === 'benign';
    const isMalignant = analysisResult?.classification === 'malignant';

    return `<!DOCTYPE html>
<html lang="mk"${mode === 'word' ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"' : ''}>
<head>
  <meta charset="UTF-8" />
  <title>ФЗОРСМ - Образец СИ (${escapeHtml(studyId)})</title>
  ${mode === 'word' ? `<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->` : ''}
  <style>
    @page {
      size: A4 portrait;
      margin: 7mm 9mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: Arial, 'Helvetica Neue', sans-serif;
      color: #000000;
      margin: 0;
      padding: 0;
      font-size: 8.8pt;
      line-height: 1.22;
      background: #ffffff;
    }
    .sheet {
      width: 100%;
      max-width: 192mm;
      margin: 0 auto;
      background: #ffffff;
    }
    .top-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 4px;
    }
    .upat-wrap {
      display: flex;
      align-items: center;
      font-weight: 700;
      font-size: 8.5pt;
    }
    .upat-box {
      border: 1px solid #000000;
      height: 19px;
      width: 230px;
      margin-left: 6px;
      padding: 1px 6px;
      font-family: 'Courier New', monospace;
      font-size: 9pt;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      background: #ffffff;
    }
    .box {
      border: 1px solid #000000;
      margin-bottom: 4px;
      background: #ffffff;
    }
    .inst-pad {
      padding: 4px 7px;
    }
    .line-row {
      display: flex;
      align-items: flex-end;
      margin-bottom: 4px;
      font-size: 8.1pt;
    }
    .line-row:last-child {
      margin-bottom: 0;
    }
    .lbl {
      white-space: nowrap;
      margin-right: 5px;
    }
    .fill {
      flex: 1;
      border-bottom: 1px solid #000000;
      min-height: 13px;
      padding-left: 4px;
      font-weight: 600;
      font-size: 8.3pt;
    }
    .sec-title {
      font-weight: 700;
      font-size: 8pt;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    .two-col {
      display: table;
      width: 100%;
      table-layout: fixed;
    }
    .col-half {
      display: table-cell;
      width: 50%;
      vertical-align: top;
    }
    .col-half:first-child {
      padding-right: 8px;
    }
    .col-half:last-child {
      padding-left: 8px;
    }
    .digit-boxes {
      display: inline-flex;
    }
    .digit-box {
      width: 12.5px;
      height: 15px;
      border: 1px solid #000000;
      border-right: none;
      display: inline-block;
      text-align: center;
      font-size: 8pt;
      font-weight: 700;
      line-height: 14px;
      background: #ffffff;
    }
    .digit-box:last-child {
      border-right: 1px solid #000000;
    }
    .chk {
      width: 12px;
      height: 12px;
      border: 1px solid #000000;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 8.5pt;
      font-weight: 700;
      margin-right: 4px;
      vertical-align: middle;
      background: #ffffff;
    }
    .header-grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 4px;
    }
    .header-grid td {
      vertical-align: middle;
    }
    .spec-title {
      font-size: 8pt;
      font-weight: 700;
      line-height: 1.2;
      width: 35%;
    }
    .izvestaj-title {
      font-size: 14.5pt;
      font-weight: 700;
      text-align: center;
      letter-spacing: 0.8px;
      width: 24%;
    }
    .proc-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 7.7pt;
    }
    .proc-table td {
      border: 1px solid #000000;
      padding: 2px 5px;
      background: #ffffff;
    }
    .proc-num {
      width: 24px;
      text-align: center;
      font-weight: 700;
    }
    .proc-active {
      font-weight: 700;
    }
    table.grid-tbl {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 4px;
      font-size: 7.9pt;
    }
    table.grid-tbl th,
    table.grid-tbl td {
      border: 1px solid #000000;
      padding: 3px 5px;
      text-align: left;
      vertical-align: top;
      background: #ffffff;
    }
    table.grid-tbl th {
      font-weight: 700;
    }
    .naod-head {
      border-bottom: 1px solid #000000;
      padding: 3px 6px;
      font-weight: 700;
      font-size: 8.1pt;
      display: flex;
      justify-content: space-between;
      background: #ffffff;
    }
    .naod-wrap {
      display: table;
      width: 100%;
      min-height: 220px;
    }
    .naod-left {
      display: table-cell;
      padding: 6px 7px;
      vertical-align: top;
      white-space: pre-wrap;
      font-size: 8.6pt;
      line-height: 1.32;
    }
    .naod-right {
      display: table-cell;
      width: 172px;
      padding: 5px;
      vertical-align: top;
      border-left: 1px solid #000000;
      background: #ffffff;
      text-align: center;
    }
    .naod-right img {
      width: 160px;
      height: auto;
      border: 1px solid #000000;
      display: block;
      margin: 0 auto 4px auto;
    }
    .img-meta {
      text-align: left;
      font-size: 7.2pt;
      line-height: 1.28;
    }
    .further-pad {
      padding: 4px 7px;
      min-height: 34px;
      font-size: 8.2pt;
    }
    .further-lbl {
      font-weight: 700;
      font-size: 8pt;
      margin-bottom: 2px;
    }
    .sign-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 8px;
      font-size: 8.1pt;
    }
    .sign-table td {
      vertical-align: bottom;
    }
    .sign-line {
      border-top: 1px solid #000000;
      padding-top: 2px;
      text-align: center;
      font-size: 7.5pt;
    }
    .footer-note {
      margin-top: 6px;
      border-top: 1px solid #000000;
      padding-top: 3px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      font-size: 6.7pt;
      line-height: 1.2;
    }
    .fzorsm-tag {
      font-weight: 700;
      font-size: 8pt;
      white-space: nowrap;
      margin-left: 10px;
    }
    .save-strip {
      border-bottom: 1px solid #000000;
      padding: 6px 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      margin-bottom: 8px;
      background: #ffffff;
    }
    .save-strip button {
      background: #ffffff;
      color: #000000;
      border: 1px solid #000000;
      padding: 4px 10px;
      font-weight: 700;
      cursor: pointer;
    }
    @media print {
      .save-strip {
        display: none !important;
      }
    }
  </style>
</head>
<body>
  ${mode === 'save' ? `
  <div class="save-strip">
    <span>Изберете <strong>"Save as PDF"</strong> во дијалогот за зачувување</span>
    <button onclick="window.print()">Зачувај PDF</button>
  </div>` : ''}

  <div class="sheet">
    <div class="top-bar">
      <div class="upat-wrap">
        <span>УПАТ БР.</span>
        <span class="upat-box">${escapeHtml(studyId)}</span>
      </div>
    </div>

    <div class="box inst-pad">
      <div class="line-row">
        <span class="lbl">Здравствена установа</span>
        <span class="fill">ЈЗУ / ПЗУ Оддел за дијагностичка радиологија — MedAI Clinical</span>
      </div>
      <div class="line-row">
        <span class="lbl">Место, Општина</span>
        <span class="fill">Скопје</span>
        <span class="lbl" style="margin-left:12px;">Специјалност</span>
        <span class="fill">Радиодијагностика (Ултразвук)</span>
      </div>
    </div>

    <div class="box inst-pad">
      <div class="sec-title">ПОДАТОЦИ ЗА ПАЦИЕНТОТ</div>
      <div class="two-col">
        <div class="col-half">
          <div class="line-row">
            <span class="lbl">Име и Презиме</span>
            <span class="fill">${escapeHtml(patientDisplayName)}</span>
          </div>
          <div class="line-row">
            <span class="lbl">Датум на раѓање</span>
            <span class="digit-boxes">${renderDigitBoxes(8, birthDigits)}</span>
          </div>
          <div class="line-row">
            <span class="lbl">Држава на осиг.</span>
            <span class="fill">РС Македонија</span>
          </div>
          <div class="line-row">
            <span class="lbl">Регистарски број</span>
            <span class="fill">${escapeHtml(activePatient?.patient_code || '')}</span>
          </div>
        </div>
        <div class="col-half">
          <div class="line-row">
            <span class="lbl">ЕЗБО/ЕМБГ</span>
            <span class="digit-boxes">${renderDigitBoxes(13, maskedEmbgChars)}</span>
          </div>
          <div class="line-row">
            <span class="lbl">Новороденче</span>
            <span class="chk"></span>
            <span class="lbl" style="margin-left:10px;">Странски осигуреник</span>
            <span class="chk"></span>
          </div>
          <div class="line-row">
            <span class="lbl">ЕНИС / Бр. на осиг. / Бр. на пасош</span>
            <span class="fill"></span>
          </div>
        </div>
      </div>
    </div>

    <table class="header-grid">
      <tr>
        <td class="spec-title">
          СПЕЦИЈАЛИСТИЧКИ /<br/>
          СУПСПЕЦИЈАЛИСТИЧКИ /<br/>
          ИНТЕРСПЕЦИЈАЛИСТИЧКИ<br/>
          ПРЕГЛЕД
        </td>
        <td class="izvestaj-title">ИЗВЕШТАЈ</td>
        <td style="width:41%;">
          <table class="proc-table">
            <tr>
              <td class="proc-num">1</td>
              <td>Специјалист / супспецијалист</td>
            </tr>
            <tr>
              <td class="proc-num">1A</td>
              <td>Избран лекар гинеколог</td>
            </tr>
            <tr>
              <td class="proc-num">2</td>
              <td>Дијагностичка лабораторија</td>
            </tr>
            <tr>
              <td class="proc-num proc-active">3 ✓</td>
              <td class="proc-active">Дијагностичка процедура</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <table class="grid-tbl">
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

    <div class="box">
      <div class="naod-head">
        <span>Анамнеза и наод:</span>
        <span>${escapeHtml(biradsCode)}</span>
      </div>
      <div class="naod-wrap">
        <div class="naod-left">${formattedReportHtml}</div>
        ${combinedImgDataUrl ? `
        <div class="naod-right">
          <img src="${combinedImgDataUrl}" alt="Ултразвучен приказ" />
          <div class="img-meta">
            <div><strong>Категорија:</strong> ${escapeHtml(biradsCode)}</div>
            <div><strong>Димензии:</strong> ${escapeHtml(dimensions)}</div>
            <div><strong>Површина:</strong> ${coverage}%</div>
          </div>
        </div>` : ''}
      </div>
    </div>

    <table class="grid-tbl">
      <thead>
        <tr>
          <th style="width:32%;">Аплицирана терапија Генерика</th>
          <th style="width:52%;">Форма и јачина, сигнатура, времетраење</th>
          <th style="width:16%;">Поз.листа (Д/Н)</th>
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

    <div class="box further-pad">
      <div class="further-lbl">Упатство за понатамошно лекување</div>
      <div>${escapeHtml(furtherTreatmentText)}</div>
    </div>

    <table class="grid-tbl">
      <thead>
        <tr>
          <th colspan="4">Препорачана терапија:</th>
        </tr>
        <tr>
          <th style="width:26%;">Генерика</th>
          <th style="width:40%;">Форма и јачина, сигнатура, времетраење</th>
          <th style="width:20%;">Шема:</th>
          <th style="width:14%;">Поз.листа (Д/Н)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>/</td>
          <td>/</td>
          <td>/</td>
          <td>/</td>
        </tr>
      </tbody>
    </table>

    <table class="grid-tbl">
      <tr>
        <td rowspan="2" style="width:14%; font-weight:700;">Препораки:</td>
        <td style="width:28%;"><span class="chk"></span> Боледување</td>
        <td style="width:29%;">Денови, месеци: ____________</td>
        <td style="width:29%;">Шифра: ________________</td>
      </tr>
      <tr>
        <td><span class="chk">${isBenign ? '✓' : ''}</span> Контролен преглед</td>
        <td><span class="chk"></span> Ортопедско помагало</td>
        <td><span class="chk">${isMalignant ? '✓' : ''}</span> Конзилиум</td>
      </tr>
    </table>

    <div style="font-size:7pt; margin-bottom:6px;">
      Лек, болед., орт.пом., рехаб., лекув во странство
    </div>

    <table class="sign-table">
      <tr>
        <td style="width:38%; line-height:1.7;">
          <div><strong>Датум на извештај:</strong> ${today}</div>
          <div><strong>Лекар:</strong> Спец. радиолог</div>
        </td>
        <td style="width:22%; text-align:center; font-weight:700; padding-bottom:10px;">
          М.П.
        </td>
        <td style="width:40%;">
          <div style="height:24px;"></div>
          <div class="sign-line">Име и презиме / Факсимил</div>
        </td>
      </tr>
    </table>

    <div class="footer-note">
      <div>
        <strong>Напомена:</strong> Осигуреното лице е должно во рок од 3 дена по извршениот специјалистичко консултативен преглед во здравствената установа од секундарно или терциерно ниво да го посети избраниот лекар со медицинската документација, со цел остварување на правата од задолжителното здравствено осигурување
      </div>
      <div class="fzorsm-tag">ФЗОРСМ - Образец СИ</div>
    </div>
  </div>

  ${mode !== 'word' ? `
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
        ${mode === 'print' ? 'window.close();' : ''}
      }, 150);
    };
  </script>` : ''}
</body>
</html>`;
  };

  const handleDownloadWord = async () => {
    if (!finalReport) return;
    const studyId = analysisResult?.study_id || 'MedAI';
    const combinedImgDataUrl = await getCombinedImageDataUrl();
    const wordHtml = buildFzorsmHtml(combinedImgDataUrl, 'word');

    const blob = new Blob(['\ufeff', wordHtml], {
      type: 'application/msword;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${studyId}_FZORSM_Obrazec_SI.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  const handleSavePdf = async () => {
    if (!finalReport) return;
    const studyId = analysisResult?.study_id || 'MedAI';
    const saveWindow = window.open('', '_blank', 'width=950,height=1100');

    const combinedImgDataUrl = await getCombinedImageDataUrl();
    const htmlContent = buildFzorsmHtml(combinedImgDataUrl, 'save');

    if (saveWindow) {
      saveWindow.document.open();
      saveWindow.document.write(htmlContent);
      saveWindow.document.close();
      saveWindow.document.title = `${studyId}_FZORSM_Obrazec_SI`;
    } else {
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${studyId}_FZORSM_Obrazec_SI.html`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 500);
    }
  };

  const handlePrintPdf = async () => {
    if (!finalReport) return;
    const studyId = analysisResult?.study_id || 'MedAI';
    const printWindow = window.open('', '_blank', 'width=950,height=1100');

    if (!printWindow) {
      alert('Прелистувачот ги блокираше pop-up прозорците. Дозволете pop-ups за оваа страница.');
      return;
    }

    const combinedImgDataUrl = await getCombinedImageDataUrl();
    const htmlContent = buildFzorsmHtml(combinedImgDataUrl, 'print');

    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
    printWindow.document.title = `${studyId}_FZORSM_Obrazec_SI`;
  };

  const badge = analysisResult
    ? CLASS_BADGES[analysisResult.classification] || CLASS_BADGES.benign
    : null;

  const probs = analysisResult?.probabilities || {};
  const previewMkb = getMkbInfo(analysisResult?.classification);
  const previewRecMatch = finalReport.match(/Препорака:\s*([\s\S]*)$/);
  const previewFurtherText = finalReport
    ? previewRecMatch
      ? previewRecMatch[1].trim()
      : getRecommendationText(analysisResult?.classification)
    : '';
  const todayStr = new Date().toLocaleDateString('mk-MK');
  const activePatient = patients.find((p) => String(p.id) === String(selectedPatientId));
  const rawActiveEmbg = (activePatient?.embg || '').replace(/\D/g, '').slice(0, 13);
  const activeMaskedEmbg = maskEmbgStars(rawActiveEmbg);
  const activeBirthDigits = (
    activePatient?.birth_date || extractBirthDateFromEmbg(rawActiveEmbg) || ''
  )
    .replace(/\D/g, '')
    .slice(0, 8);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-blue-600" />
          <span className="font-semibold text-lg text-slate-900">MedAI</span>
          <span className="text-xs bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full hidden sm:inline">
            RIS Радиолошки асистент
          </span>
        </div>

        {/* RIS Пребарување по ЕМБГ или Име и презиме */}
        <div ref={searchBoxRef} className="relative flex-1 max-w-md min-w-[240px]">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => searchQuery.trim() && setShowSearchDropdown(true)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Барај пациент по ЕМБГ или Име и презиме..."
              className="w-full pl-8 pr-8 py-1.5 text-xs bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-500 rounded-md focus:outline-none"
            />
            {isSearching && (
              <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin absolute right-2.5" />
            )}
          </div>

          {showSearchDropdown && searchQuery.trim() && (
            <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-40 max-h-80 overflow-y-auto divide-y divide-slate-100">
              {searchResults.length === 0 && !isSearching ? (
                <div className="p-3 text-xs text-slate-500 text-center">
                  Нема пронајден пациент за „{searchQuery}“
                </div>
              ) : (
                searchResults.map((p) => (
                  <div key={p.id} className="p-2.5 hover:bg-slate-50">
                    <div
                      onClick={() => {
                        setSelectedPatientId(String(p.id));
                        setShowSearchDropdown(false);
                      }}
                      className="flex items-center justify-between cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-800">
                          {p.full_name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {p.embg ? `ЕМБГ: ${maskEmbgStars(p.embg)}` : p.patient_code}
                          {p.birth_date ? ` • Род. ${p.birth_date}` : ''}
                        </div>
                      </div>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        {p.studies?.length || 0} прегледи
                      </span>
                    </div>

                    {p.studies && p.studies.length > 0 && (
                      <div className="mt-1.5 pl-2 border-l-2 border-blue-200 space-y-1">
                        {p.studies.slice(0, 3).map((st) => (
                          <button
                            key={st.study_id}
                            type="button"
                            onClick={() => handleOpenStudy(st.study_id, p.id)}
                            className="w-full text-left text-[10px] text-slate-600 hover:text-blue-700 flex items-center justify-between py-0.5"
                          >
                            <span>
                              {new Date(st.created_at).toLocaleDateString('mk-MK')} —{' '}
                              <strong>{st.birads_code || st.classification}</strong>
                              {st.lesion_dimensions ? ` (${st.lesion_dimensions})` : ''}
                            </span>
                            <span className="text-blue-600 underline">Отвори</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <span className="text-xs text-slate-500 hidden md:inline">
          Потребна е лекарска верификација
        </span>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 max-w-[1440px] w-full mx-auto">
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
                    {patient.full_name} {patient.embg ? `(${maskEmbgStars(patient.embg)})` : `(${patient.patient_code})`}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowNewPatientForm((v) => !v)}
                className="w-full mt-2 border border-blue-200 text-blue-700 hover:bg-blue-50 text-xs font-medium py-2 rounded-md flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {showNewPatientForm ? 'Затвори форма' : '+ Нов пациент (Име и ЕМБГ)'}
              </button>

              {showNewPatientForm && (
                <form
                  onSubmit={handleCreatePatient}
                  className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-2"
                >
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      Име и презиме *
                    </label>
                    <input
                      type="text"
                      value={newPatientName}
                      onChange={(e) => setNewPatientName(e.target.value)}
                      placeholder="пр. Ана Петровска"
                      className="w-full border border-slate-300 rounded px-2 py-1.5 text-xs bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      ЕМБГ (13 цифри)
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={13}
                      value={newPatientEmbg}
                      onChange={(e) => setNewPatientEmbg(e.target.value.replace(/\D/g, ''))}
                      placeholder="*************"
                      className="w-full border border-slate-300 rounded px-2 py-1.5 text-xs font-mono tracking-widest bg-white"
                    />
                    {newPatientEmbg.length > 0 && newPatientEmbg.length !== 13 && (
                      <span className="text-[10px] text-amber-600">
                        Внесени {newPatientEmbg.length}/13 цифри
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={isCreatingPatient}
                    className="w-full bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium py-1.5 rounded"
                  >
                    {isCreatingPatient ? 'Се зачувува...' : 'Зачувај картон'}
                  </button>
                </form>
              )}

              <div className="mt-4 border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Историја на прегледи {selectedPatientId ? `(${patientStudies.length})` : ''}
                  </h3>
                </div>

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
                            {new Date(study.created_at).toLocaleDateString('mk-MK')}
                          </span>

                          {study.birads_code && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-white">
                              {study.birads_code}
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] text-slate-600 mt-1">
                          {study.lesion_dimensions || study.classification || 'Непознат наод'}
                        </p>

                        <div className="flex items-center justify-between mt-1">
                          <span className="text-[10px] text-slate-500 font-mono">
                            {study.study_id}
                          </span>
                          <span
                            className={`text-[10px] ${
                              study.final_report ? 'text-emerald-700 font-medium' : 'text-slate-400'
                            }`}
                          >
                            {study.final_report ? '✓ Зачуван извештај' : 'Нацрт'}
                          </span>
                        </div>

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

        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-slate-500" /> Приказ и маска
              </h2>

              <div className="flex items-center gap-1.5">
                {caliperBox && (
                  <button
                    onClick={() => setShowCaliper(!showCaliper)}
                    className={`px-2 py-1 rounded text-xs border flex items-center gap-1 ${
                      showCaliper
                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    Калипер
                  </button>
                )}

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
            </div>

            <div
              className={`relative bg-slate-950 rounded-md overflow-hidden w-full ${
                !previewUrl ? 'h-[260px] flex items-center justify-center' : ''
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
                    className="relative w-full overflow-hidden transition-transform duration-150"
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
                    {showCaliper && caliperBox && (
                      <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full pointer-events-none z-10"
                      >
                        <line
                          x1={caliperBox.minXPct}
                          y1={caliperBox.midYPct}
                          x2={caliperBox.maxXPct}
                          y2={caliperBox.midYPct}
                          stroke="#facc15"
                          strokeWidth="0.45"
                          strokeDasharray="1.4 1"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={caliperBox.midXPct}
                          y1={caliperBox.minYPct}
                          x2={caliperBox.midXPct}
                          y2={caliperBox.maxYPct}
                          stroke="#facc15"
                          strokeWidth="0.45"
                          strokeDasharray="1.4 1"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={caliperBox.minXPct - 1.2}
                          y1={caliperBox.midYPct}
                          x2={caliperBox.minXPct + 1.2}
                          y2={caliperBox.midYPct}
                          stroke="#facc15"
                          strokeWidth="0.6"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={caliperBox.minXPct}
                          y1={caliperBox.midYPct - 1.2}
                          x2={caliperBox.minXPct}
                          y2={caliperBox.midYPct + 1.2}
                          stroke="#facc15"
                          strokeWidth="0.6"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={caliperBox.maxXPct - 1.2}
                          y1={caliperBox.midYPct}
                          x2={caliperBox.maxXPct + 1.2}
                          y2={caliperBox.midYPct}
                          stroke="#facc15"
                          strokeWidth="0.6"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={caliperBox.maxXPct}
                          y1={caliperBox.midYPct - 1.2}
                          x2={caliperBox.maxXPct}
                          y2={caliperBox.midYPct + 1.2}
                          stroke="#facc15"
                          strokeWidth="0.6"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={caliperBox.midXPct - 1.2}
                          y1={caliperBox.minYPct}
                          x2={caliperBox.midXPct + 1.2}
                          y2={caliperBox.minYPct}
                          stroke="#facc15"
                          strokeWidth="0.6"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={caliperBox.midXPct}
                          y1={caliperBox.minYPct - 1.2}
                          x2={caliperBox.midXPct}
                          y2={caliperBox.minYPct + 1.2}
                          stroke="#facc15"
                          strokeWidth="0.6"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={caliperBox.midXPct - 1.2}
                          y1={caliperBox.maxYPct}
                          x2={caliperBox.midXPct + 1.2}
                          y2={caliperBox.maxYPct}
                          stroke="#facc15"
                          strokeWidth="0.6"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={caliperBox.midXPct}
                          y1={caliperBox.maxYPct - 1.2}
                          x2={caliperBox.midXPct}
                          y2={caliperBox.maxYPct + 1.2}
                          stroke="#facc15"
                          strokeWidth="0.6"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                    )}
                    {showCaliper && caliperBox && analysisResult?.lesion_dimensions && analysisResult.lesion_dimensions !== 'Нема податок' && (
                      <div
                        style={
                          caliperBox.maxXPct > 58
                            ? {
                                right: `${Math.min(Math.max(100 - caliperBox.minXPct + 1.5, 2), 62)}%`,
                                ...(caliperBox.maxYPct > 80
                                  ? { bottom: `${Math.min(Math.max(100 - caliperBox.minYPct + 1.5, 2), 84)}%` }
                                  : { top: `${Math.min(Math.max(caliperBox.maxYPct + 1.5, 2), 84)}%` })
                              }
                            : {
                                left: `${Math.min(Math.max(caliperBox.maxXPct + 1.5, 2), 62)}%`,
                                ...(caliperBox.maxYPct > 80
                                  ? { bottom: `${Math.min(Math.max(100 - caliperBox.minYPct + 1.5, 2), 84)}%` }
                                  : { top: `${Math.min(Math.max(caliperBox.maxYPct + 1.5, 2), 84)}%` })
                              }
                        }
                        className="absolute z-20 pointer-events-none bg-black/85 border border-yellow-400/75 text-yellow-200 font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded shadow max-w-[92%] truncate"
                      >
                        + {analysisResult.lesion_dimensions}
                      </div>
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
                2. Белешки од доктор <span className="text-xs font-normal text-slate-400">(опционално)</span>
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
              placeholder="Внесете клинички белешки или оставете празно..."
              className="w-full flex-1 min-h-[110px] bg-white border border-slate-300 focus:border-blue-500 rounded-md p-2.5 text-xs font-sans text-slate-800 leading-relaxed resize-none focus:outline-none"
            />

            <button
              onClick={handleGenerateFinalReport}
              disabled={!analysisResult || isGenerating}
              className="w-full mt-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-medium py-2.5 rounded-md flex items-center justify-center gap-2"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Ажурирање...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Генерирај конечен извештај
                </>
              )}
            </button>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
            <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-slate-500" /> 3. Конечен извештај (Образец СИ)
            </h2>

            <div className="flex items-center gap-1 flex-wrap">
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
                onClick={handleSavePdf}
                disabled={!finalReport}
                className="text-xs border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-700 px-2 py-1 rounded flex items-center gap-1 font-medium"
                title="Зачувај PDF"
              >
                <Download className="w-3.5 h-3.5" /> Save PDF
              </button>

              <button
                onClick={handlePrintPdf}
                disabled={!finalReport}
                className="text-xs border border-blue-200 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 text-blue-700 px-2 py-1 rounded flex items-center gap-1 font-medium"
                title="Печати PDF"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[640px] bg-white border border-black p-3 text-black text-[10px] leading-tight font-sans shadow-sm">
            <div className="flex items-center mb-1.5 font-bold text-[10px]">
              <span>УПАТ БР.</span>
              <span className="ml-1.5 border border-black h-4 w-44 px-1.5 font-mono text-[10px] flex items-center">
                {analysisResult?.study_id || ''}
              </span>
            </div>

            <div className="border border-black p-1.5 mb-1.5 space-y-1">
              <div className="flex items-end">
                <span className="whitespace-nowrap mr-1">Здравствена установа</span>
                <span className="flex-1 border-b border-black font-semibold px-1 truncate">
                  {analysisResult ? 'ЈЗУ / ПЗУ Оддел за радиологија — MedAI' : ''}
                </span>
              </div>
              <div className="flex items-end gap-2">
                <div className="flex items-end flex-1">
                  <span className="whitespace-nowrap mr-1">Место, Општина</span>
                  <span className="flex-1 border-b border-black font-semibold px-1">
                    {analysisResult ? 'Скопје' : ''}
                  </span>
                </div>
                <div className="flex items-end flex-1">
                  <span className="whitespace-nowrap mr-1">Специјалност</span>
                  <span className="flex-1 border-b border-black font-semibold px-1">
                    {analysisResult ? 'Радиодијагностика' : ''}
                  </span>
                </div>
              </div>
            </div>

            <div className="border border-black p-1.5 mb-1.5">
              <div className="font-bold text-[9.5px] uppercase mb-1">ПОДАТОЦИ ЗА ПАЦИЕНТОТ</div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[9.5px]">
                <div className="flex items-end">
                  <span className="whitespace-nowrap mr-1">Име и Презиме</span>
                  <span className="flex-1 border-b border-black font-semibold px-1 truncate">
                    {analysisResult
                      ? anonymizeHeader
                        ? 'АНОНИМИЗИРАН (GDPR)'
                        : activePatient?.full_name || ''
                      : ''}
                  </span>
                </div>
                <div className="flex items-center">
                  <span className="whitespace-nowrap mr-1">ЕЗБО/ЕМБГ</span>
                  <span className="inline-flex">
                    {Array.from({ length: 13 }).map((_, idx) => (
                      <span
                        key={idx}
                        className="w-2.5 h-3 border border-black border-r-0 last:border-r inline-flex items-center justify-center text-[8px] font-bold"
                      >
                        {activeMaskedEmbg[idx] || ''}
                      </span>
                    ))}
                  </span>
                </div>
                <div className="flex items-center">
                  <span className="whitespace-nowrap mr-1">Датум на раѓање</span>
                  <span className="inline-flex">
                    {Array.from({ length: 8 }).map((_, idx) => (
                      <span
                        key={idx}
                        className="w-2.5 h-3 border border-black border-r-0 last:border-r inline-flex items-center justify-center text-[8px] font-bold"
                      >
                        {activeBirthDigits[idx] || ''}
                      </span>
                    ))}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center">
                    Новороденче <span className="w-2.5 h-2.5 border border-black ml-1 inline-block" />
                  </span>
                  <span className="inline-flex items-center">
                    Странски осиг. <span className="w-2.5 h-2.5 border border-black ml-1 inline-block" />
                  </span>
                </div>
                <div className="flex items-end">
                  <span className="whitespace-nowrap mr-1">Држава на осиг.</span>
                  <span className="flex-1 border-b border-black font-semibold px-1">
                    {analysisResult ? 'РС Македонија' : ''}
                  </span>
                </div>
                <div className="flex items-end">
                  <span className="whitespace-nowrap mr-1">ЕНИС / Бр. на осиг.</span>
                  <span className="flex-1 border-b border-black font-mono text-[8.5px] px-1">
                    {activePatient?.patient_code || ''}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-12 items-center gap-1 mb-1.5">
              <div className="col-span-4 font-bold text-[8.5px] leading-tight">
                СПЕЦИЈАЛИСТИЧКИ /<br />
                СУПСПЕЦИЈАЛИСТИЧКИ /<br />
                ИНТЕРСПЕЦИЈАЛИСТИЧКИ<br />
                ПРЕГЛЕД
              </div>
              <div className="col-span-3 text-center font-bold text-sm tracking-wide">
                ИЗВЕШТАЈ
              </div>
              <div className="col-span-5">
                <table className="w-full border-collapse text-[8.5px]">
                  <tbody>
                    <tr>
                      <td className="border border-black px-1 text-center font-bold w-5">1</td>
                      <td className="border border-black px-1">Специјалист / супспецијалист</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-1 text-center font-bold">1A</td>
                      <td className="border border-black px-1">Избран лекар гинеколог</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-1 text-center font-bold">2</td>
                      <td className="border border-black px-1">Дијагностичка лабораторија</td>
                    </tr>
                    <tr className="font-bold">
                      <td className="border border-black px-1 text-center">3 ✓</td>
                      <td className="border border-black px-1">Дијагностичка процедура</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <table className="w-full border-collapse text-[9px] mb-1.5">
              <thead>
                <tr>
                  <th className="border border-black px-1.5 py-0.5 text-left w-[24%]">Дијагноза по МКБ 10</th>
                  <th className="border border-black px-1.5 py-0.5 text-left w-[20%]">Шифра по МКБ 10</th>
                  <th className="border border-black px-1.5 py-0.5 text-left">Опис на МКБ 10</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black px-1.5 py-0.5 font-semibold">Упатна / Работна:</td>
                  <td className="border border-black px-1.5 py-0.5 font-bold">
                    {analysisResult ? previewMkb.code : ''}
                  </td>
                  <td className="border border-black px-1.5 py-0.5">
                    {analysisResult ? previewMkb.desc : ''}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="border border-black mb-1.5">
              <div className="border-b border-black px-1.5 py-0.5 font-bold text-[9.5px] flex justify-between">
                <span>Анамнеза и наод:</span>
                <span>{analysisResult?.birads?.code || ''}</span>
              </div>
              <textarea
                value={finalReport}
                onChange={(e) => {
                  isManualEditRef.current = true;
                  setFinalReport(e.target.value);
                }}
                placeholder="Кликнете на 'Генерирај конечен извештај' за да се пополни Анамнеза и наод..."
                className="w-full min-h-[195px] p-2 text-[11px] font-sans text-black bg-white leading-relaxed resize-y focus:outline-none"
              />
            </div>

            <table className="w-full border-collapse text-[8.5px] mb-1.5">
              <thead>
                <tr>
                  <th className="border border-black px-1 py-0.5 text-left w-[32%]">Аплицирана терапија Генерика</th>
                  <th className="border border-black px-1 py-0.5 text-left w-[52%]">Форма и јачина, сигнатура, времетраење</th>
                  <th className="border border-black px-1 py-0.5 text-left w-[16%]">Поз.листа (Д/Н)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black px-1 py-0.5">/</td>
                  <td className="border border-black px-1 py-0.5">Не е аплицирана терапија</td>
                  <td className="border border-black px-1 py-0.5">/</td>
                </tr>
              </tbody>
            </table>

            <div className="border border-black p-1.5 mb-1.5 text-[9px]">
              <div className="font-bold mb-0.5">Упатство за понатамошно лекување</div>
              <div className="min-h-[24px]">{previewFurtherText}</div>
            </div>

            <table className="w-full border-collapse text-[8.5px] mb-1.5">
              <tbody>
                <tr>
                  <td rowSpan={2} className="border border-black px-1 py-0.5 font-bold w-[16%]">
                    Препораки:
                  </td>
                  <td className="border border-black px-1 py-0.5 w-[28%]">
                    <span className="inline-block w-2.5 h-2.5 border border-black mr-1 align-middle" />
                    Боледување
                  </td>
                  <td className="border border-black px-1 py-0.5 w-[28%]">Денови, месеци: ____</td>
                  <td className="border border-black px-1 py-0.5 w-[28%]">Шифра: ________</td>
                </tr>
                <tr>
                  <td className="border border-black px-1 py-0.5">
                    <span className="inline-flex items-center justify-center w-2.5 h-2.5 border border-black mr-1 align-middle text-[8px] font-bold">
                      {analysisResult?.classification === 'benign' ? '✓' : ''}
                    </span>
                    Контролен преглед
                  </td>
                  <td className="border border-black px-1 py-0.5">
                    <span className="inline-block w-2.5 h-2.5 border border-black mr-1 align-middle" />
                    Ортопедско помагало
                  </td>
                  <td className="border border-black px-1 py-0.5">
                    <span className="inline-flex items-center justify-center w-2.5 h-2.5 border border-black mr-1 align-middle text-[8px] font-bold">
                      {analysisResult?.classification === 'malignant' ? '✓' : ''}
                    </span>
                    Конзилиум
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="flex justify-between items-end mt-3 pt-1 text-[9px]">
              <div className="space-y-1">
                <div><strong>Датум на извештај:</strong> {todayStr}</div>
                <div><strong>Лекар:</strong> Спец. радиолог</div>
              </div>
              <div className="font-bold pb-2">М.П.</div>
              <div className="w-36 text-center">
                <div className="h-5" />
                <div className="border-t border-black pt-0.5 text-[8px]">Име и презиме / Факсимил</div>
              </div>
            </div>

            <div className="mt-2 pt-1 border-t border-black flex justify-between items-start text-[7.5px] leading-tight">
              <span>
                <strong>Напомена:</strong> Осигуреното лице е должно во рок од 3 дена по извршениот специјалистичко консултативен преглед во здравствената установа од секундарно или терциерно ниво да го посети избраниот лекар со медицинската документација, со цел остварување на правата од задолжителното здравствено осигурување
              </span>
              <span className="font-bold whitespace-nowrap ml-2">ФЗОРСМ - Образец СИ</span>
            </div>
          </div>

          <p className="mt-2.5 text-[11px] text-slate-500 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            Проверете ги сите клинички податоци пред финализирање.
          </p>
        </section>
      </main>
    </div>
  );
}