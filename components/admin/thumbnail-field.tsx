"use client";

import { useId, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { uploadAdminImage } from "@/components/admin/image-upload-handler";

interface ThumbnailFieldProps {
  value: string;
  onChange: (value: string) => void;
}

/**
 * 썸네일 주소 칸. 주소를 직접 적거나, 파일을 고르면 본문 이미지와 같은 업로드 API 로 올리고
 * 돌려받은 주소로 채운다.
 * 업로드 중에는 칸을 잠근다 — 그 사이 적은 주소를 업로드 결과가 덮어쓰지 않게.
 */
export function ThumbnailField({ value, onChange }: ThumbnailFieldProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // 같은 파일을 다시 골라도 change 가 일어나도록 비운다.
    event.target.value = "";
    if (!file) return;

    setUploading(true);
    setError(null);
    try {
      onChange(await uploadAdminImage(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "업로드 실패");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="text-xs font-medium text-muted-foreground">
        썸네일 URL
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={uploading}
          placeholder="https://... 또는 /assets/img/..."
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-60"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="shrink-0 whitespace-nowrap text-xs px-3 py-1.5 rounded-md border border-border text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5 disabled:opacity-60"
        >
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
          {uploading ? "업로드 중..." : "파일 선택"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          aria-label="썸네일 파일"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
