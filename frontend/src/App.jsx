import React, { useState, useRef } from 'react';
import {
  Upload, Activity, FileText, Layers, Eye, EyeOff,
  AlertTriangle, CheckCircle2, Mic, Square, ZoomIn, ZoomOut, RotateCcw,
  Download, Sparkles, Sliders, ShieldAlert, Copy, Check, Send, Loader2
} from 'lucide-react';

const CLASS_BADGES = {
  malignant: {
    label: 'Malignant (Суспектен малигнитет)',
    color: 'text-rose-300 bg-rose-950/70 border-rose-700/80'
  },
  benign: {
    label: 'Benign (Бениген наод)',
    color: 'text-amber-300 bg-amber-950/70 border-amber-700/80'
  },
  normal: {
    label: 'Normal (Уреден наод)',
    color: 'text-emerald-300 bg-emerald-950/70 border-emerald-700/80'
  }
};

export default function App() {
  // Чекор 1: Ултразвучна слика и AI анализа
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [maskUrl, setMaskUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const [analysisResult, setAnalysisResult] = useState(null);

  // Чекор 2: Дополнителни белешки од доктор (текст + аудио преку Whisper)
  const [doctorNotes, setDoctorNotes] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  // Чекор 3: Конечен извештај (Qwen4-8) во уредлив едитор
  const [finalReport, setFinalReport] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  // Viewer контроли
  const [showMask, setShowMask] = useState(true);
  const [maskOpacity, setMaskOpacity] = useState(65);
  const [zoom, setZoom] = useState(1);

  const apiBase = ''; // Ист сервер (http://127.0.0.1:8000 или RepoRun URL)

  // Избор на ултразвучна слика
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setMaskUrl('');
    setAnalysisResult(null);
    setFinalReport('');
    setZoom(1);
  };

  // Праќање слика до /api/analyze-image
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
      if (data.original_image_url) setPreviewUrl(`${apiBase}${data.original_image_url}`);
      if (data.mask_url) setMaskUrl(`${apiBase}${data.mask_url}`);
    } catch (err) {
      alert(err.message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Снимање аудио од микрофон -> /api/transcribe (Whisper)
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

  // Праќање на слика-резултат + белешки од доктор -> /api/generate-report (Qwen4-8)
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

  // Копирање и симнување на конечниот извештај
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

  const badge = analysisResult
    ? CLASS_BADGES[analysisResult.classification] || CLASS_BADGES.benign
    : null;

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col font-sans selection:bg-cyan-500/30">
      {/* Горен Header */}
      <header className="h-16 border-b border-slate-800/80 bg-slate-900/90 backdrop-blur px-6 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
            <Activity className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-lg tracking-tight text-white">
                Med<span className="text-cyan-400">AI</span>
              </span>
              <span className="text-[11px] font-medium bg-cyan-950/80 text-cyan-300 px-2 py-0.5 rounded border border-cyan-800/60">
                Breast Ultrasound Assistant
              </span>
            </div>
            <p className="text-[11px] text-slate-400">Ultrasound Vision • Whisper Dictation • Qwen4-8 Reporting</p>
          </div>
        </div>

        <div className="hidden md:flex text-xs text-amber-300/90 items-center gap-1.5 bg-amber-950/40 px-3 py-1.5 rounded-lg border border-amber-800/50">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
          <span>AI-помошен систем – Конечната верификација ја врши лекар специјалист</span>
        </div>
      </header>

      {/* Главен 3-колонски распоред */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 max-w-[1600px] w-full mx-auto">

        {/* 1. ЛЕВ ПАНЕЛ: Прикачување ултразвучна слика и класификација */}
        <section className="lg:col-span-3 bg-slate-900/90 border border-slate-800/90 rounded-xl p-4 flex flex-col gap-4">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2 mb-3">
              <Upload className="w-4 h-4 text-cyan-400" /> 1. Ултразвучна снимка
            </h2>

            <label className="block border-2 border-dashed border-slate-700 hover:border-cyan-500/80 transition-all rounded-xl p-5 text-center cursor-pointer bg-slate-950/60 group">
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="w-10 h-10 rounded-full bg-slate-800 group-hover:bg-cyan-950 flex items-center justify-center mx-auto mb-2 transition-colors">
                <Upload className="w-5 h-5 text-cyan-400" />
              </div>
              <p className="text-xs font-medium text-slate-200 truncate px-2">
                {selectedFile ? selectedFile.name : 'Прикачи ултразвук на дојка'}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">PNG, JPG, JPEG</p>
            </label>

            <button
              onClick={handleAnalyzeImage}
              disabled={!selectedFile || isAnalyzing}
              className="w-full mt-3 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold py-2.5 rounded-lg transition-all flex items-center justify-center gap-2 shadow-lg shadow-cyan-950/30"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Анализирање на снимка...
                </>
              ) : (
                'Анализирај ултразвук'
              )}
            </button>
          </div>

          {/* Резултат од AI моделот за визија */}
          {analysisResult && (
            <div className="border-t border-slate-800 pt-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                AI Класификација
              </h3>

              <div className={`p-3 rounded-lg border text-xs font-semibold ${badge.color}`}>
                {badge.label}
              </div>

              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800/80 flex justify-between items-center">
                <span className="text-xs text-slate-400">Веројатност (Confidence):</span>
                <span className="text-sm font-bold text-cyan-400">
                  {Math.round(analysisResult.confidence * 100)}%
                </span>
              </div>

              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800/80 space-y-1.5">
                <span className="text-[11px] font-bold uppercase text-cyan-400">
                  Почетен нацрт-извештај:
                </span>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {analysisResult.initial_draft}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* 2. ЦЕНТРАЛЕН ПАНЕЛ: Ултразвук + Маска + Белешки од доктор */}
        <section className="lg:col-span-5 bg-slate-900/90 border border-slate-800/90 rounded-xl p-4 flex flex-col gap-4">
          {/* Преглед на слика и маска */}
          <div className="flex flex-col">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" /> Приказ и сегментација
              </h2>

              {maskUrl && (
                <button
                  onClick={() => setShowMask(!showMask)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1.5 border transition-colors ${
                    showMask
                      ? 'bg-rose-950/70 text-rose-300 border-rose-700/80'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {showMask ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  AI Маска
                </button>
              )}
            </div>

            <div className="relative bg-[#03050a] rounded-xl border border-slate-800 overflow-hidden flex items-center justify-center h-[280px]">
              {analysisResult && (
                <div className="absolute top-2.5 left-2.5 z-10 text-[10px] font-mono text-cyan-400/80">
                  ID: {analysisResult.study_id}
                </div>
              )}

              <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 bg-slate-900/90 p-1 rounded-lg border border-slate-700/80">
                <button
                  onClick={() => setZoom((z) => Math.max(0.8, +(z - 0.2).toFixed(1)))}
                  className="p-1 hover:bg-slate-800 rounded text-slate-300"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono px-1 text-slate-300">{Math.round(zoom * 100)}%</span>
                <button
                  onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(1)))}
                  className="p-1 hover:bg-slate-800 rounded text-slate-300"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setZoom(1)}
                  className="p-1 hover:bg-slate-800 rounded text-slate-300"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {previewUrl ? (
                <div
                  style={{ transform: `scale(${zoom})` }}
                  className="relative w-full h-full flex items-center justify-center transition-transform duration-200"
                >
                  <img
                    src={previewUrl}
                    alt="Ultrasound"
                    className="max-h-[260px] max-w-full object-contain select-none"
                  />
                  {showMask && maskUrl && (
                    <img
                      src={maskUrl}
                      alt="Segmentation Mask"
                      style={{ opacity: maskOpacity / 100 }}
                      className="absolute max-h-[260px] max-w-full object-contain pointer-events-none"
                    />
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Прикачете ултразвучна слика од левиот панел</p>
              )}
            </div>

            {maskUrl && (
              <div className="mt-2 bg-slate-950 px-3 py-2 rounded-lg border border-slate-800 flex items-center gap-3">
                <Sliders className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-[11px] text-slate-400">Проѕирност на маска:</span>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={maskOpacity}
                  onChange={(e) => setMaskOpacity(e.target.value)}
                  className="w-full accent-cyan-500 cursor-pointer"
                />
                <span className="text-[11px] font-mono text-slate-300 w-8 text-right">{maskOpacity}%</span>
              </div>
            )}
          </div>

          {/* Чекор 2: Клинички белешки од доктор (Пишување + Whisper аудио) */}
          <div className="border-t border-slate-800 pt-3 flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                2. Дополнителни белешки од доктор
              </h3>

              {!isRecording ? (
                <button
                  onClick={startRecording}
                  disabled={isTranscribing}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 flex items-center gap-1.5 transition-colors"
                >
                  <Mic className="w-3.5 h-3.5" />
                  {isTranscribing ? 'Whisper транскрибира...' : 'Сними глас (Whisper)'}
                </button>
              ) : (
                <button
                  onClick={stopRecording}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1.5 animate-pulse"
                >
                  <Square className="w-3.5 h-3.5" /> Стопирај снимање
                </button>
              )}
            </div>

            <textarea
              value={doctorNotes}
              onChange={(e) => setDoctorNotes(e.target.value)}
              placeholder="Внесете клиничка анамнеза, симптоми, палпаторен наод или кликнете на микрофонот за диктирање..."
              className="w-full flex-1 min-h-[110px] bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl p-3 text-xs text-slate-200 leading-relaxed resize-none focus:outline-none"
            />

            <button
              onClick={handleGenerateFinalReport}
              disabled={!analysisResult || isGenerating}
              className="w-full mt-3 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold py-2.5 rounded-lg transition-all flex items-center justify-center gap-2 shadow-lg"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Qwen4-8 генерира конечен извештај...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Генерирај конечен извештај
                </>
              )}
            </button>
          </div>
        </section>

        {/* 3. ДЕСЕН ПАНЕЛ: Уредлив конечен извештај (Editor) */}
        <section className="lg:col-span-4 bg-slate-900/90 border border-slate-800/90 rounded-xl p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-400" /> 3. Конечен извештај (Уредлив)
            </h2>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleCopyReport}
                disabled={!finalReport}
                className="text-xs bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 px-2.5 py-1 rounded-md border border-slate-700 flex items-center gap-1 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-cyan-400" />}
                {copied ? 'Копирано' : 'Копирај'}
              </button>

              <button
                onClick={handleDownloadReport}
                disabled={!finalReport}
                className="text-xs bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 px-2.5 py-1 rounded-md border border-slate-700 flex items-center gap-1 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" /> Симни
              </button>
            </div>
          </div>

          <textarea
            value={finalReport}
            onChange={(e) => setFinalReport(e.target.value)}
            placeholder="Тука ќе се појави структурираниот конечен извештај од Qwen4-8. Докторот може директно да го измени и дополни текстот пред копирање или симнување..."
            className="w-full flex-1 min-h-[420px] bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl p-3.5 text-xs text-slate-100 leading-relaxed resize-none focus:outline-none font-sans"
          />

          <div className="mt-3 bg-amber-950/25 p-2.5 rounded-lg border border-amber-900/50 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-amber-200/80 leading-snug">
              Извештајот е уредлив нацрт генериран со AI поддршка. Проверете ги сите клинички детали пред финализирање.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}