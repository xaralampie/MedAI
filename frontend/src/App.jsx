import React, { useState, useRef } from 'react';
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
  const [previewUrl, setPreviewUrl] = useState('');
  const [maskUrl, setMaskUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [anonymizeHeader, setAnonymizeHeader] = useState(true);

  const [analysisResult, setAnalysisResult] = useState(null);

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
    setFinalReport('');
    setZoom(1);
  };

  const handleAnalyzeImage = async () => {
    if (!selectedFile) return;
    setIsAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('image', selectedFile);

      const res = await fetch(`${apiBase}/api/analyze-image`, {
        method: 'POST',
        body: formData
      });
      if (!res.ok) throw new Error('Грешка при анализа на сликата.');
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
          doctor_notes: doctorNotes
        })
      });
      if (!res.ok) throw new Error('Грешка при генерирање на конечниот извештај.');
      const data = await res.json();
      setFinalReport(data.final_report || '');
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

  const handlePrintPdf = () => {
    if (!finalReport) return;
    const printWindow = window.open('', '_blank', 'width=900,height=1000');
    const today = new Date().toLocaleDateString('mk-MK');
    const studyId = analysisResult?.study_id || 'N/A';
    const biradsCode = analysisResult?.birads?.code || '';
    const dimensions = analysisResult?.lesion_dimensions || '';

    const escapeHtml = (str) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const lines = finalReport.split('\n');
    const blocks = [];
    let currentBlock = [];

    lines.forEach((line) => {
      const trimmed = line.trim();
      if (/^[1-4]\.\s+[А-ШЃЅЈЉЊЌЏ]/.test(trimmed) && currentBlock.length > 0) {
        blocks.push(currentBlock.join('\n'));
        currentBlock = [line];
      } else {
        currentBlock.push(line);
      }
    });
    if (currentBlock.length > 0) {
      blocks.push(currentBlock.join('\n'));
    }

    const formattedSectionsHtml = blocks
      .map((block, index) => {
        const blockLines = block.trim().split('\n');
        const firstLine = blockLines[0]?.trim() || '';
        const rest = blockLines.slice(1).join('\n').trim();

        if (index === 0 && !/^[1-4]\./.test(firstLine)) {
          return `<div class="doc-title">${escapeHtml(block.trim())}</div>`;
        }

        return `
          <div class="section-block">
            <div class="section-heading">${escapeHtml(firstLine)}</div>
            <div class="section-content">${escapeHtml(rest)}</div>
          </div>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="mk">
      <head>
        <meta charset="UTF-8" />
        <title>MedAI Извештај - ${studyId}</title>
        <style>
          @page {
            size: A4;
            margin: 18mm 16mm;
          }
          * {
            box-sizing: border-box;
          }
          body {
            font-family: 'Segoe UI', Arial, sans-serif;
            color: #1e293b;
            margin: 0;
            padding: 0;
            line-height: 1.55;
            font-size: 12.5px;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #2563eb;
            padding-bottom: 10px;
            margin-bottom: 16px;
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .brand {
            font-size: 19px;
            font-weight: 700;
            color: #0f172a;
          }
          .brand span {
            color: #2563eb;
          }
          .meta {
            text-align: right;
            font-size: 11.5px;
            color: #475569;
          }
          .summary-box {
            display: flex;
            gap: 18px;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 12px;
            margin-bottom: 18px;
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .img-wrap {
            position: relative;
            width: 195px;
            height: 145px;
            background: #0f172a;
            border-radius: 6px;
            overflow: hidden;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .img-inner {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
          }
          .img-inner img.base {
            max-width: 195px;
            max-height: 145px;
            display: block;
          }
          .img-inner img.mask {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            object-fit: fill;
          }
          .metrics {
            font-size: 12px;
            display: flex;
            flex-direction: column;
            justify-content: center;
          }
          .metrics p {
            margin: 3px 0;
          }
          .doc-title {
            font-size: 15px;
            font-weight: 700;
            color: #0f172a;
            margin-bottom: 14px;
            padding-bottom: 6px;
            border-bottom: 1px solid #e2e8f0;
            break-after: avoid;
            page-break-after: avoid;
          }
          .section-block {
            margin-bottom: 14px;
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .section-heading {
            font-size: 13px;
            font-weight: 700;
            color: #1e3a8a;
            background: #eff6ff;
            padding: 5px 10px;
            border-left: 3px solid #2563eb;
            margin-bottom: 6px;
            break-after: avoid;
            page-break-after: avoid;
          }
          .section-content {
            white-space: pre-wrap;
            padding-left: 10px;
            color: #0f172a;
          }
          .footer {
            margin-top: 28px;
            padding-top: 12px;
            border-top: 1px solid #cbd5e1;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            font-size: 11px;
            color: #475569;
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .signature {
            text-align: right;
          }
          .sig-line {
            margin-top: 26px;
            border-top: 1px solid #334155;
            width: 210px;
            padding-top: 4px;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="brand">Med<span>AI</span> — Дијагностички систем</div>
          <div class="meta">
            <div><strong>Студија ID:</strong> ${studyId}</div>
            <div><strong>Датум:</strong> ${today}</div>
          </div>
        </div>

        <div class="summary-box">
          ${previewUrl ? `
            <div class="img-wrap">
              <div class="img-inner">
                <img class="base" src="${previewUrl}" />
                ${maskUrl && showMask ? `<img class="mask" src="${maskUrl}" style="opacity:${maskOpacity / 100}" />` : ''}
              </div>
            </div>
          ` : ''}
          <div class="metrics">
            <p><strong>Ориентирна категорија:</strong> ${biradsCode}</p>
            <p><strong>Димензии на регија:</strong> ${dimensions}</p>
            <p><strong>Зафатена површина:</strong> ${(analysisResult?.mask_coverage_pct || 0).toFixed(1)}%</p>
            <p><strong>GDPR статус:</strong> ${anonymizeHeader ? 'Анонимизирана снимка' : 'Стандарден приказ'}</p>
          </div>
        </div>

        ${formattedSectionsHtml}

        <div class="footer">
          <div>Генерирано со помош на MedAI. Потребна е верификација од лекар специјалист.</div>
          <div class="signature">
            <div class="sig-line">Потпис и печат на лекар специјалист</div>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
              window.close();
            }, 300);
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
          • Потребна е лекарска верификација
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
              disabled={!selectedFile || isAnalyzing}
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

            <div className="relative bg-slate-900 rounded-md overflow-hidden flex items-center justify-center h-[260px]">
              {analysisResult && (
                <span className="absolute top-2 left-2 z-10 text-[11px] font-mono text-slate-300 bg-black/60 px-1.5 py-0.5 rounded">
                  {analysisResult.study_id}
                </span>
              )}

              <div className="absolute top-2 right-2 z-10 flex items-center gap-1 bg-white/90 px-1.5 py-0.5 rounded text-slate-700">
                <button
                  onClick={() => setZoom((z) => Math.max(0.8, +(z - 0.2).toFixed(1)))}
                  className="p-1 hover:bg-slate-200 rounded"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono px-1">{Math.round(zoom * 100)}%</span>
                <button
                  onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(1)))}
                  className="p-1 hover:bg-slate-200 rounded"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setZoom(1)}
                  className="p-1 hover:bg-slate-200 rounded"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {previewUrl ? (
                <div
                  style={{ transform: `scale(${zoom})` }}
                  className="relative w-full h-full flex items-center justify-center transition-transform duration-150"
                >
                  <div className="relative inline-flex items-center justify-center">
                    <img
                      src={previewUrl}
                      alt="Ultrasound"
                      className="max-h-[245px] max-w-full block select-none"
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
                className="text-xs border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-slate-700 px-2.5 py-1 rounded flex items-center gap-1"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Копирано' : 'Копирај'}
              </button>

              <button
                onClick={handleDownloadReport}
                disabled={!finalReport}
                className="text-xs border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-slate-700 px-2.5 py-1 rounded flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Симни
              </button>

              <button
                onClick={handlePrintPdf}
                disabled={!finalReport}
                className="text-xs border border-blue-200 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 text-blue-700 px-2.5 py-1 rounded flex items-center gap-1 font-medium"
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