"use client";

import { useRef, useState } from "react";
import { OPERA_PGN } from "@/app/import/config";

const MAX_FILE_BYTES = 1024 * 1024; // 1 MB
const ACCEPTED_EXTENSIONS = [".pgn", ".txt"];

type UploadError = string | null;

function validateFile(file: File): UploadError {
  if (file.size === 0) {
    return "الملف فارغ. اختر ملفاً يحتوي على مباراة.";
  }
  if (file.size > MAX_FILE_BYTES) {
    return "الملف كبير جداً. الحد الأقصى 1 ميجابايت.";
  }
  const lower = file.name.toLowerCase();
  const hasAcceptedExt = ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAcceptedExt) {
    return "صيغة الملف غير مدعومة. استخدم .pgn أو .txt.";
  }
  return null;
}

export function ImportView({
  onAnalyze,
}: {
  onAnalyze: (pgn: string) => void;
}) {
  const [pgn, setPgn] = useState("");
  const [error, setError] = useState<UploadError>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canSubmit = pgn.trim().length > 0;

  async function handleFile(file: File): Promise<void> {
    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) {
        setError("الملف فارغ. اختر ملفاً يحتوي على مباراة.");
        return;
      }
      setPgn(text);
      setError(null);
    } catch {
      setError("تعذّر قراءة الملف. حاول مرة أخرى.");
    }
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>): void {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>): void {
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    setIsDragging(false);
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>): Promise<void> {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await handleFile(file);
  }

  async function handleFileInputChange(
    e: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;
    await handleFile(file);
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 pt-8">
      <header className="text-center space-y-2">
        <h1 className="text-3xl font-bold text-[#2C2A26]">تحليل مباراة</h1>
        <p className="text-[#6B6357]">
          ارفع ملف PGN، أو الصق النص، أو جرّب المثال.
        </p>
      </header>

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`bg-white border p-5 space-y-4 transition-colors ${
          isDragging
            ? "border-[#5A8A3A] bg-[#E8F4E0]"
            : "border-[#E8E1D5]"
        }`}
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-sm text-[#6B6357] hover:text-[#2C2A26] underline transition-colors"
          >
            رفع ملف PGN
          </button>
          <span className="text-xs text-[#8E8578]">
            {isDragging ? "أفلت الملف هنا" : "أو اسحب الملف داخل هذا الصندوق"}
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pgn,.txt"
          onChange={handleFileInputChange}
          hidden
          aria-label="رفع ملف PGN"
        />

        {error && (
          <p className="text-sm text-[#C7362A] bg-[#FCEAE8] border border-[#C7362A]/30 px-3 py-2">
            {error}
          </p>
        )}

        <textarea
          value={pgn}
          onChange={(e) => {
            setPgn(e.target.value);
            if (error) setError(null);
          }}
          placeholder={'[Event "..."]  —  مثال\n1.e4 e5 2.Nf3 ...'}
          className="w-full h-52 p-3 bg-[#FAF7F2] border border-[#E8E1D5] text-[#2C2A26] text-sm resize-none focus:outline-none focus:border-[#5A8A3A]"
          dir="ltr"
          style={{ fontFamily: "var(--font-jetbrains-mono)" }}
        />

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button
            onClick={() => {
              setPgn(OPERA_PGN);
              if (error) setError(null);
            }}
            className="text-sm text-[#6B6357] hover:text-[#2C2A26] underline transition-colors"
          >
            جرّب مثال — مباراة الأوبرا
          </button>

          <button
            onClick={() => onAnalyze(pgn)}
            disabled={!canSubmit}
            className="bg-[#5A8A3A] hover:bg-[#4A7530] disabled:bg-[#E8E1D5] disabled:cursor-not-allowed text-white px-6 py-2 font-semibold transition-colors"
          >
            ابدأ التحليل
          </button>
        </div>
      </div>

      <p className="text-xs text-[#8E8578] text-center leading-relaxed">
        التحليل يعمل في متصفحك — المباراة لا تُرسل إلى أي خادم.
      </p>
    </div>
  );
}
