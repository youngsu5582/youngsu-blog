"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { FileSearch, Image as ImageIcon, Languages, Loader2, Sparkles } from "lucide-react";
import { readAiResult } from "@/lib/admin-ai-client";

/**
 * 어느 Admin 화면에서든 워크벤치(또는 고른 AI)로 메타데이터 제안 · 리뷰 · 영어 번역 · 썸네일을 부르는 패널.
 *
 * 화면이 편집 중인 내용을 그대로 보낸다 — 저장 전이어도, 이미 PR 에 올라간 글을 고치는 중이어도 된다.
 * 결과 중 메타데이터 · 썸네일 주소는 콜백으로 편집 화면에 돌려주고, 저장은 그 화면이 한다.
 * 번역 파일과 썸네일 이미지는 checkout 에 바로 저장되며, 발행 화면에서 커밋(새 PR · 기존 PR)할 때 같이 들어간다.
 */

type Feature = "suggest" | "review" | "translate" | "thumbnail";

interface Provider {
  id: string;
  label: string;
  available: boolean;
}

interface ThumbnailModel {
  id: string;
  displayName: string;
}

export interface MetadataPatch {
  description?: string;
  categories?: string[];
  tags?: string[];
}

interface Suggestion extends MetadataPatch {
  newTags?: string[];
  droppedCategories?: string[];
}

interface Translation {
  title: string;
  description: string;
  categories: string[];
  tags: string[];
  content: string;
}

export interface WorkbenchPanelProps {
  collection: string;
  /** 저장된 글 경로(content/...). 저장 전 새 글이면 없다 — 영어 번역 저장은 저장된 글에만 된다. */
  filePath?: string | null;
  /** 썸네일 파일 이름으로 쓴다. 보통 글 slug. */
  slug: string;
  frontmatter: Record<string, unknown>;
  body: string;
  onApplyMetadata: (patch: MetadataPatch) => void;
  onThumbnailSaved: (publicUrl: string) => void;
}

const PROVIDER_KEY = "ai-provider-preference";
const THUMBNAIL_MODEL_KEY = "admin-thumbnail-model";

function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 저장소를 못 쓰면 다음에 다시 고르면 된다.
  }
}

const asList = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const listText = (values: string[]) => (values.length > 0 ? values.join(", ") : "(비어 있음)");

export function WorkbenchPanel({ collection, filePath, slug, frontmatter, body, onApplyMetadata, onThumbnailSaved }: WorkbenchPanelProps) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [provider, setProvider] = useState("");
  const [models, setModels] = useState<ThumbnailModel[]>([]);
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState<Set<Feature>>(new Set());
  const [status, setStatus] = useState<{ success: boolean; message: string } | null>(null);
  const [suggestion, setSuggestion] = useState<{ model: string; value: Suggestion } | null>(null);
  const [review, setReview] = useState<{ provider: string; text: string } | null>(null);
  const [translation, setTranslation] = useState<{ provider: string; value: Translation } | null>(null);
  const [thumbnail, setThumbnail] = useState<{ src: string; url: string } | null>(null);

  useEffect(() => {
    fetch("/api/admin/ai/providers")
      .then((r) => r.json())
      .then((data) => {
        const list: Provider[] = data.providers || [];
        setProviders(list);
        const saved = readPreference(PROVIDER_KEY);
        const usable = list.filter((p) => p.available);
        setProvider(saved && usable.some((p) => p.id === saved) ? saved : usable[0]?.id || "");
      })
      .catch(() => {});
    fetch("/api/admin/thumbnail/models")
      .then((r) => r.json())
      .then((data) => {
        const list: ThumbnailModel[] = data.models || [];
        setModels(list);
        const saved = readPreference(THUMBNAIL_MODEL_KEY);
        setModel(saved && list.some((m) => m.id === saved) ? saved : list[0]?.id || "");
      })
      .catch(() => {});
  }, []);

  const isEnglish = slug.endsWith("-en");
  const canTranslate = Boolean(filePath) && !isEnglish;
  const canThumbnail = /^[a-zA-Z0-9가-힣_-]+$/.test(slug);
  const source = { filePath: filePath || undefined, collection, frontmatter, content: body };

  const run = async (feature: Feature, task: () => Promise<void>) => {
    setBusy((prev) => new Set(prev).add(feature));
    setStatus(null);
    try {
      await task();
    } catch {
      setStatus({ success: false, message: "AI 요청 중 오류가 났습니다" });
    }
    setBusy((prev) => {
      const next = new Set(prev);
      next.delete(feature);
      return next;
    });
  };

  const post = (url: string, payload: unknown) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });

  const handleSuggest = () =>
    run("suggest", async () => {
      const data = await readAiResult(await post("/api/admin/ai/suggest", { ...source, provider }));
      if (!data.success) return setStatus({ success: false, message: data.error || "메타데이터 제안 실패" });
      setSuggestion({ model: data.model, value: data.suggestion || {} });
      writePreference(PROVIDER_KEY, provider);
    });

  const applySuggestion = () => {
    if (!suggestion) return;
    const { description, categories, tags } = suggestion.value;
    onApplyMetadata({
      ...(description ? { description } : {}),
      ...(categories?.length ? { categories } : {}),
      ...(tags?.length ? { tags } : {}),
    });
    setSuggestion(null);
    setStatus({ success: true, message: "제안을 적용했습니다 — 확인 후 저장하세요" });
  };

  const handleReview = () =>
    run("review", async () => {
      const data = await readAiResult(await post("/api/admin/ai/review", { ...source, provider }));
      if (!data.success) return setStatus({ success: false, message: data.error || "리뷰 실패" });
      setReview({ provider: data.provider, text: data.review });
      writePreference(PROVIDER_KEY, provider);
    });

  const handleTranslate = () =>
    run("translate", async () => {
      const data = await readAiResult(await post("/api/admin/translate", { ...source, provider }));
      if (!data.success) return setStatus({ success: false, message: data.error || "번역 실패" });
      setTranslation({ provider: data.provider, value: data.translation });
      writePreference(PROVIDER_KEY, provider);
    });

  const saveTranslation = () =>
    run("translate", async () => {
      if (!translation || !filePath) return;
      const save = (overwrite: boolean) => post("/api/admin/translate/save", { originalPath: filePath, ...translation.value, overwrite });
      let data = await (await save(false)).json();
      if (!data.success && data.requiresOverwrite) {
        if (!window.confirm("이미 영어 번역본이 있습니다. 덮어쓸까요?")) return;
        data = await (await save(true)).json();
      }
      if (!data.success) return setStatus({ success: false, message: data.error || "번역 저장 실패" });
      setTranslation(null);
      setStatus({ success: true, message: `영어 번역을 저장했습니다: ${data.filePath}` });
    });

  const handleThumbnail = () =>
    run("thumbnail", async () => {
      const data = await readAiResult(await post("/api/admin/thumbnail", { ...source, model }));
      if (!data.success) return setStatus({ success: false, message: data.error || "썸네일 생성 실패" });
      const saved = await (await post("/api/admin/thumbnail/save", {
        base64: data.base64,
        filename: slug,
        ...(filePath ? { originalPath: filePath } : {}),
      })).json();
      if (!saved.success) return setStatus({ success: false, message: saved.error || "썸네일 저장 실패" });
      // 저장 라우트는 공개 주소를 filePath 로 준다.
      setThumbnail({ src: `data:${data.mime || "image/png"};base64,${data.base64}`, url: saved.filePath });
      onThumbnailSaved(saved.filePath);
      writePreference(THUMBNAIL_MODEL_KEY, model);
      setStatus({ success: true, message: `썸네일을 저장했습니다: ${saved.filePath}` });
    });

  const usableProviders = providers.filter((p) => p.available);
  const buttonClass =
    "inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <section aria-label="워크벤치 AI" className="rounded-lg border border-border/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="h-4 w-4" /> 워크벤치 AI
          </h3>
          <p className="text-[10px] text-muted-foreground">지금 편집 중인 내용으로 부릅니다. 저장 전이어도 됩니다.</p>
        </div>
        <select
          aria-label="AI 프로바이더"
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          className="rounded-md border border-border bg-background px-2 py-1 text-xs"
        >
          {usableProviders.length === 0 && <option value="">사용 가능한 AI 없음</option>}
          {usableProviders.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={handleSuggest} disabled={!provider || busy.has("suggest")} className={buttonClass}>
          {busy.has("suggest") ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          메타데이터 제안
        </button>
        <button type="button" onClick={handleReview} disabled={!provider || busy.has("review")} className={buttonClass}>
          {busy.has("review") ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSearch className="h-3.5 w-3.5" />}
          발행 전 리뷰
        </button>
        <button
          type="button"
          onClick={handleTranslate}
          disabled={!provider || !canTranslate || busy.has("translate")}
          title={isEnglish ? "영어 글은 번역하지 않습니다" : !filePath ? "한 번 저장한 뒤 번역할 수 있습니다" : undefined}
          className={buttonClass}
        >
          {busy.has("translate") ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
          영어 번역
        </button>
        <span className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={handleThumbnail}
            disabled={!model || !canThumbnail || busy.has("thumbnail")}
            title={!canThumbnail ? "slug 를 정한 뒤 만들 수 있습니다" : undefined}
            className={buttonClass}
          >
            {busy.has("thumbnail") ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}
            썸네일
          </button>
          <select
            aria-label="썸네일 모델"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="max-w-[10rem] rounded-md border border-border bg-background px-1.5 py-1 text-[10px]"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>{m.displayName}</option>
            ))}
          </select>
        </span>
      </div>

      {!canTranslate && !isEnglish && (
        <p className="text-[10px] text-muted-foreground">영어 번역은 글을 한 번 저장한 뒤 쓸 수 있습니다.</p>
      )}

      {status && (
        <p role="status" className={`text-xs ${status.success ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
          {status.message}
        </p>
      )}

      {suggestion && (
        <div role="region" aria-label="워크벤치 제안 diff" className="rounded-md border border-blue-500/30 bg-blue-500/5 p-3 space-y-1 text-xs">
          <p className="font-medium">제안 ({suggestion.model})</p>
          <p>설명: {String(frontmatter.description || "").trim() || "(비어 있음)"} → {suggestion.value.description || "(변경 없음)"}</p>
          <p>카테고리: {listText(asList(frontmatter.categories))} → {suggestion.value.categories ? listText(suggestion.value.categories) : "(변경 없음)"}</p>
          <p>태그: {listText(asList(frontmatter.tags))} → {suggestion.value.tags ? listText(suggestion.value.tags) : "(변경 없음)"}</p>
          {suggestion.value.newTags?.length ? <p className="text-amber-600 dark:text-amber-400">새 태그: {suggestion.value.newTags.join(", ")}</p> : null}
          {suggestion.value.droppedCategories?.length ? (
            <p className="text-muted-foreground">카테고리 목록에 없어 뺀 제안: {suggestion.value.droppedCategories.join(", ")}</p>
          ) : null}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={applySuggestion} className="rounded bg-primary px-2 py-1 font-medium text-primary-foreground">제안 적용</button>
            <button type="button" onClick={() => setSuggestion(null)} className="rounded border border-border px-2 py-1">버리기</button>
          </div>
        </div>
      )}

      {translation && (
        <div role="region" aria-label="워크벤치 번역 결과" className="rounded-md border border-border/60 p-3 space-y-1 text-xs">
          <p className="font-medium">번역 ({translation.provider})</p>
          <p>Title: {translation.value.title}</p>
          <p className="text-muted-foreground">Description: {translation.value.description}</p>
          <p className="text-muted-foreground">본문 {translation.value.content.length.toLocaleString()}자</p>
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={saveTranslation} disabled={busy.has("translate")} className="rounded bg-primary px-2 py-1 font-medium text-primary-foreground disabled:opacity-50">
              영어 파일로 저장
            </button>
            <button type="button" onClick={() => setTranslation(null)} className="rounded border border-border px-2 py-1">버리기</button>
          </div>
        </div>
      )}

      {thumbnail && (
        <figure className="space-y-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbnail.src} alt="생성한 썸네일" className="max-h-48 rounded-md border border-border/60" />
          <figcaption className="text-[10px] text-muted-foreground">{thumbnail.url}</figcaption>
        </figure>
      )}

      {review && (
        <details open className="rounded-md border border-border/60 p-3 text-xs">
          <summary className="cursor-pointer font-medium">리뷰 ({review.provider})</summary>
          <div className="prose prose-sm dark:prose-invert mt-2 max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{review.text}</ReactMarkdown>
          </div>
        </details>
      )}
    </section>
  );
}
