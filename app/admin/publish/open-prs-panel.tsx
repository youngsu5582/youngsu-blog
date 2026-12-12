"use client";

import { useState } from "react";
import { Download, ExternalLink, GitPullRequest, Loader2, Pencil } from "lucide-react";
import type { PublishPr } from "@/lib/publish-pr-shared";

interface Props {
  prs: PublishPr[];
  error?: string | null;
  /** 가져오기 · 수정 뒤 PR 목록과 글 목록을 다시 읽는다. */
  onChanged: () => void;
  onResult: (result: { success: boolean; message: string }) => void;
}

/**
 * 열린 발행 PR 을 보여 주고, PR 쪽에서 고친 내용을 checkout 으로 가져오거나 PR 제목 · 본문을 고친다.
 * 글 내용을 PR 에 더하는 것은 발행 방식의 '기존 PR 에 커밋' 이 맡는다.
 */
export function OpenPrsPanel({ prs, error, onChanged, onResult }: Props) {
  const [confirmPull, setConfirmPull] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ number: number; title: string; body: string } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  if (prs.length === 0 && !error) return null;

  const pull = async (pr: PublishPr) => {
    setBusy(pr.number);
    try {
      const res = await fetch(`/api/admin/publish/prs/${pr.number}/pull`, { method: "POST" });
      const data = await res.json();
      if (!data.success) {
        onResult({ success: false, message: data.error || "PR 에서 가져오지 못했습니다" });
      } else {
        const parts = [
          data.written.length > 0 ? `${data.written.length}개 덮어씀` : "바뀐 파일 없음",
          data.skipped.length > 0 ? `${data.skipped.length}개 건너뜀` : null,
        ].filter(Boolean);
        onResult({ success: true, message: `PR #${pr.number} 에서 가져옴 — ${parts.join(" · ")}` });
        onChanged();
      }
    } catch {
      onResult({ success: false, message: "PR 에서 가져오는 중 오류가 났습니다" });
    }
    setBusy(null);
    setConfirmPull(null);
  };

  const save = async () => {
    if (!editing) return;
    setBusy(editing.number);
    try {
      const res = await fetch(`/api/admin/publish/prs/${editing.number}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editing.title, body: editing.body }),
      });
      const data = await res.json();
      if (data.success) {
        onResult({ success: true, message: `PR #${editing.number} 제목 · 본문을 고쳤습니다` });
        setEditing(null);
        onChanged();
      } else {
        onResult({ success: false, message: data.error || "PR 을 고치지 못했습니다" });
      }
    } catch {
      onResult({ success: false, message: "PR 을 고치는 중 오류가 났습니다" });
    }
    setBusy(null);
  };

  return (
    <section aria-label="열린 발행 PR" className="rounded-lg border border-border/60 p-4 space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <GitPullRequest className="h-4 w-4" />
        열린 발행 PR ({prs.length})
      </h3>
      {error && <p className="text-xs text-amber-600 dark:text-amber-400">{error}</p>}
      <ul className="space-y-2">
        {prs.map((pr) => (
          <li key={pr.number} className="rounded-md border border-border/40 p-3 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <a href={pr.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium hover:underline">
                  #{pr.number} {pr.title}
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
                <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{pr.files.join(", ")}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => setConfirmPull(pr.number)}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted/50 disabled:opacity-50"
                >
                  <Download className="h-3 w-3" /> PR 에서 가져오기
                </button>
                <button
                  type="button"
                  onClick={() => setEditing({ number: pr.number, title: pr.title, body: pr.body })}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted/50 disabled:opacity-50"
                >
                  <Pencil className="h-3 w-3" /> 제목 · 본문
                </button>
              </div>
            </div>

            {confirmPull === pr.number && (
              <div role="alert" className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300 space-y-2">
                <p>Admin 에 있는 같은 파일을 PR #{pr.number} 의 내용으로 덮어씁니다. 아직 PR 에 올리지 않은 수정은 사라집니다.</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => pull(pr)} disabled={busy !== null} className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-1 font-medium text-white disabled:opacity-50">
                    {busy === pr.number && <Loader2 className="h-3 w-3 animate-spin" />} 덮어쓰고 가져오기
                  </button>
                  <button type="button" onClick={() => setConfirmPull(null)} className="rounded border border-border px-2 py-1">취소</button>
                </div>
              </div>
            )}

            {editing?.number === pr.number && (
              <div className="space-y-2">
                <input
                  aria-label={`PR #${pr.number} 제목`}
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                />
                <textarea
                  aria-label={`PR #${pr.number} 본문`}
                  value={editing.body}
                  onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                  rows={4}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs font-mono"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={save} disabled={busy !== null || !editing.title.trim()} className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50">
                    {busy === pr.number && <Loader2 className="h-3 w-3 animate-spin" />} PR 에 저장
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className="rounded border border-border px-2 py-1 text-xs">취소</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
