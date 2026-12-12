import React, { useState, useRef } from 'react';
import {
  Upload, Activity, FileText, Layers, Eye, EyeOff,
  AlertTriangle, Mic, Square, ZoomIn, ZoomOut, RotateCcw,
  Download, Sparkles, Sliders, Copy, Check, Loader2, Printer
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
  const [maskOpacity, setMaskOpacity] = useState(65);
  const [zoom, setZoom] = useState(1);

  const apiBase = window.location.port === '5173' ? 'http://127.0.0.1:8000' : '';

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
      //if (data.original_image_url) setPreviewUrl(`${apiBase}${data.original_image_url}`);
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
    window.print();
  };

  const badge = analysisResult
    ? CLASS_BADGES[analysisResult.classification] || CLASS_BADGES.benign
    : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-blue-600" />
          <span className="font-semibold text-lg text-slate-900">MedAI</span>
          <span className="text-xs text-slate-500 hidden sm:inline"></span>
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
              <h3 className="text-xs font-semibold text-slate-500 uppercase">
                Резултат
              </h3>

              <div className={`p-2.5 rounded-md border text-xs font-medium ${badge.color}`}>
                {badge.label}
              </div>

              <div className="text-xs flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Доверба:</span>
                <span className="font-semibold text-slate-800">
                  {Math.round(analysisResult.confidence * 100)}%
                </span>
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
                <span className="absolute top-2 left-2 z-10 text-[11px] font-mono text-slate-300 bg-black/50 px-1.5 py-0.5 rounded">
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
                  <img
                    src={previewUrl}
                    alt="Ultrasound"
                    className="max-h-[245px] max-w-full object-contain select-none"
                  />
                  {showMask && maskUrl && (
                    <img
                      src={maskUrl}
                      alt="Segmentation Mask"
                      style={{ opacity: maskOpacity / 100 }}
                      className="absolute max-h-[245px] max-w-full object-contain pointer-events-none"
                    />
                  )}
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
              className="w-full flex-1 min-h-[110px] bg-white border border-slate-300 focus:border-blue-500 rounded-md p-2.5 text-xs text-slate-800 leading-relaxed resize-none focus:outline-none"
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
            placeholder={`МЕДИЦИНСКИ УЛТРАЗВУЧЕН ИЗВЕШТАЈ\nДатум: ${new Date().toLocaleDateString('mk-MK')}.\n\n`}
            className="w-full flex-1 min-h-[420px] bg-slate-50/40 border border-slate-300 focus:border-blue-500 focus:bg-white rounded-md p-4 text-sm font-serif text-slate-800 leading-relaxed resize-none focus:outline-none"
          />

          <div className="hidden print:block print-report whitespace-pre-wrap font-serif text-sm text-black leading-relaxed p-8">
            {finalReport}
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