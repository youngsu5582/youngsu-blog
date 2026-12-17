"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Link from "next/link";
import WriteEditor from "@/components/admin/write-editor";
import {
  Loader2,
  Plus,
  Save,
  Search,
  FileText,
  BookOpen,
  StickyNote,
  Library,
  ArrowRight,
  Eye,
  EyeOff,
  Clock,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  Trash2,
} from "lucide-react";
import { TagInput } from "@/components/admin/tag-input";
import { WorkbenchPanel } from "@/components/admin/workbench-panel";
import { RelatedPostsField } from "@/components/admin/related-posts-field";
import { ThumbnailField } from "@/components/admin/thumbnail-field";
import { MarkdownToolbar } from "@/components/admin/markdown-toolbar";
import { handleMarkdownIndentKeyDown } from "@/components/admin/markdown-editor-keyboard";
import {
  attachImageUploadHandlers,
  uploadAdminImage,
} from "@/components/admin/image-upload-handler";
import {
  SeriesFields,
  type SeriesFormValue,
  type SeriesMode,
} from "@/components/admin/series-fields";
import type { AdminSeriesOption } from "@/lib/admin-series";
import {
  formatAdminContentDate,
  sortAdminContentItems,
  type AdminContentListItem,
  type ContentSortOrder,
} from "@/lib/admin-content-list";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type ContentItem = AdminContentListItem;
const itemPath = (item: ContentItem) => item.filePath || `content/${item.collection}/${item.slug}.mdx`;

interface EditDraft {
  frontmatter: Record<string, any>;
  body: string;
  editSlug: string;
  savedAt: string;
}

const COLLECTIONS = [
  { id: "posts", label: "포스트", icon: FileText },
  { id: "articles", label: "아티클", icon: BookOpen },
  { id: "notes", label: "노트", icon: StickyNote },
  { id: "library", label: "서재", icon: Library },
];

const COLLECTION_BADGE: Record<string, string> = {
  posts: "bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400",
  articles: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  notes: "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400",
  library: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
};

const AUTOSAVE_DELAY = 5000; // 5 seconds
const UNSAVED_CHANGES_MESSAGE = "저장되지 않은 변경사항이 있습니다. 계속 이동할까요?";

function createEditSnapshot(frontmatter: Record<string, unknown>, body: string, slug: string) {
  return JSON.stringify({ frontmatter, body, slug });
}

function extractMarkdownHeadings(markdown: string) {
  return markdown.split("\n").flatMap((line, index) => {
    const match = /^(#{2,4})\s+(.+)$/.exec(line.trim());
    if (!match) return [];
    return [{ level: match[1].length, text: match[2].replace(/#+$/, "").trim(), line: index }];
  });
}

export default function EditPage() {
  const [creating, setCreating] = useState(false);
  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterCollection, setFilterCollection] = useState<string | null>(null);
  const [showDraftOnly, setShowDraftOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<ContentSortOrder>("newest");
  const [relatedSearch, setRelatedSearch] = useState("");

  // Selected item
  const [selectedItem, setSelectedItem] = useState<ContentItem | null>(null);
  const [body, setBody] = useState("");
  const [frontmatter, setFrontmatter] = useState<Record<string, any>>({});
  const [seriesMode, setSeriesMode] = useState<SeriesMode>("none");
  const [seriesOptions, setSeriesOptions] = useState<AdminSeriesOption[]>([]);
  const [editSlug, setEditSlug] = useState("");
  const [loadingContent, setLoadingContent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  // Taxonomy autocomplete
  const [allCategories, setAllCategories] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);

  // Move target
  const [moveTarget, setMoveTarget] = useState<string | null>(null);

  // Delete
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [associatedFiles, setAssociatedFiles] = useState<
    Array<{ path: string; label: string; checked: boolean }>
  >([]);
  const [loadingAssociated, setLoadingAssociated] = useState(false);

  // Preview and auto-save state
  const [showPreview, setShowPreview] = useState(true);
  const [showMeta, setShowMeta] = useState(true);
  const [outlineSearch, setOutlineSearch] = useState("");
  const [autoSaveTime, setAutoSaveTime] = useState<string | null>(null);
  const [pendingEditDraft, setPendingEditDraft] = useState<EditDraft | null>(null);
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastSavedSnapshotRef = useRef<string | null>(null);
  const revisionRef = useRef<string | null>(null);

  // Textarea ref for markdown toolbar
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Attach image upload handlers after the editor textarea has mounted.
  // Selecting an item first renders the loading state, so depending only on
  // selectedItem can run this effect while textareaRef.current is still null.
  useEffect(() => {
    if (!selectedItem || loadingContent) return;

    const cleanup = attachImageUploadHandlers(textareaRef.current, {
      onContentChange: setBody,
      onUploadStart: () => {
        setResult({ success: true, message: "이미지 업로드 중..." });
      },
      onUploadComplete: (imageUrl) => {
        setResult({ success: true, message: `이미지 업로드 완료: ${imageUrl}` });
        setTimeout(() => setResult(null), 2000);
      },
      onUploadError: (error) => {
        setResult({ success: false, message: error });
        setTimeout(() => setResult(null), 3000);
      },
    });

    return cleanup;
  }, [selectedItem, loadingContent]);

  // Auto-save function
  const performAutoSave = useCallback(() => {
    if (!selectedItem || loadingContent || pendingEditDraft || !lastSavedSnapshotRef.current) return;

    const key = `admin-edit-draft-${selectedItem.collection}-${selectedItem.slug}`;
    if (createEditSnapshot(frontmatter, body, editSlug) === lastSavedSnapshotRef.current) {
      localStorage.removeItem(key);
      setAutoSaveTime(null);
      return;
    }
    const data = {
      frontmatter,
      body,
      editSlug,
      savedAt: new Date().toISOString(),
    };

    localStorage.setItem(key, JSON.stringify(data));

    const now = new Date();
    setAutoSaveTime(
      `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`,
    );
  }, [selectedItem, frontmatter, body, editSlug, loadingContent, pendingEditDraft]);

  // Debounced auto-save effect
  useEffect(() => {
    if (!selectedItem) return;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    if (body || frontmatter.title || frontmatter.description) {
      autoSaveTimerRef.current = setTimeout(() => {
        performAutoSave();
      }, AUTOSAVE_DELAY);
    }

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [body, frontmatter, editSlug, selectedItem, performAutoSave]);

  // Save immediately on page unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (selectedItem && (body || frontmatter.title || frontmatter.description)) {
        performAutoSave();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [performAutoSave, selectedItem, body, frontmatter]);

  useEffect(() => {
    Promise.all([
      fetch("/api/admin/content").then((r) => r.json()),
      fetch("/api/admin/content?file=_taxonomies").then((r) => r.json()),
      fetch("/api/admin/series").then((r) => r.json()),
    ])
      .then(async ([contentData, taxData, seriesData]) => {
        const contentItems: ContentItem[] = contentData.items || [];
        await Promise.all(contentItems.map(async (item) => {
          const key = `admin-edit-draft-${item.collection}-${item.slug}`;
          const raw = localStorage.getItem(key);
          if (!raw) return;
          try {
            const draft = JSON.parse(raw) as EditDraft;
            const response = await fetch(`/api/admin/edit?file=${encodeURIComponent(itemPath(item))}`);
            if (!response.ok) return;
            const saved = await response.json();
            if (createEditSnapshot(draft.frontmatter, draft.body, draft.editSlug) ===
              createEditSnapshot(saved.frontmatter, saved.body, item.slug) &&
              localStorage.getItem(key) === raw) {
              localStorage.removeItem(key);
            }
          } catch {
            // 확인할 수 없는 초안은 그대로 보관한다.
          }
        }));
        setItems(contentItems);
        setAllCategories(taxData.categories || []);
        setAllTags(taxData.tags || []);
        setSeriesOptions(seriesData.series || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  // On narrow screens, keep the main editing surface reachable without first
  // scrolling through the full metadata form. Desktop keeps the richer layout.
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 1279px)").matches
    ) {
      setShowMeta(false);
    }
  }, []);

  const hasEditDraft = useCallback((item: ContentItem) => {
    if (typeof window === "undefined") return false;
    return Boolean(localStorage.getItem(`admin-edit-draft-${item.collection}-${item.slug}`));
  }, []);

  const draftCount = items.filter(hasEditDraft).length;

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        const matchSearch =
          !search ||
          item.title.toLowerCase().includes(search.toLowerCase()) ||
          item.slug.toLowerCase().includes(search.toLowerCase());
        const matchCollection = !filterCollection || item.collection === filterCollection;
        const matchDraft = !showDraftOnly || hasEditDraft(item);
        return matchSearch && matchCollection && matchDraft;
      }),
    [items, search, filterCollection, showDraftOnly, hasEditDraft],
  );

  const sortedItems = useMemo(
    () => sortAdminContentItems(filtered, sortOrder),
    [filtered, sortOrder],
  );

  const seriesValue: SeriesFormValue = {
    series: typeof frontmatter.series === "string" ? frontmatter.series : "",
    seriesOrder: frontmatter.seriesOrder === undefined ? "" : String(frontmatter.seriesOrder),
    seriesDescription:
      typeof frontmatter.seriesDescription === "string" ? frontmatter.seriesDescription : "",
    seriesStatus: frontmatter.seriesStatus === "completed" ? "completed" : "ongoing",
  };

  const relatedSlugs = Array.isArray(frontmatter.related)
    ? frontmatter.related.filter((value): value is string => typeof value === "string")
    : [];

  const handleRelatedChange = (slugs: string[]) => {
    setFrontmatter((previous) => {
      const next = { ...previous };
      if (slugs.length > 0) next.related = slugs;
      else delete next.related;
      return next;
    });
  };

  const handleSeriesChange = (value: SeriesFormValue) => {
    setFrontmatter((previous) => {
      const next = { ...previous };
      if (value.series.trim()) next.series = value.series.trim();
      else delete next.series;
      if (value.seriesOrder.trim()) next.seriesOrder = Number(value.seriesOrder);
      else delete next.seriesOrder;
      if (value.seriesDescription.trim()) next.seriesDescription = value.seriesDescription.trim();
      else delete next.seriesDescription;
      if (value.seriesStatus) next.seriesStatus = value.seriesStatus;
      else delete next.seriesStatus;
      return next;
    });
  };

  const hasUnsavedChanges = useCallback(() => {
    if (!selectedItem || !lastSavedSnapshotRef.current) return false;
    return lastSavedSnapshotRef.current !== createEditSnapshot(frontmatter, body, editSlug);
  }, [selectedItem, frontmatter, body, editSlug]);

  const confirmNavigation = useCallback(() => {
    if (!hasUnsavedChanges()) return true;
    return window.confirm(UNSAVED_CHANGES_MESSAGE);
  }, [hasUnsavedChanges]);

  const loadContent = async (item: ContentItem) => {
    if (selectedItem && !confirmNavigation()) return;

    // Save current auto-save before switching
    if (selectedItem && (body || frontmatter.title || frontmatter.description)) {
      performAutoSave();
    }

    setSelectedItem(item);
    setEditSlug(item.slug);
    setLoadingContent(true);
    setResult(null);
    setMoveTarget(null);
    setAutoSaveTime(null);
    setRelatedSearch("");

    try {
      const filePath = itemPath(item);
      const res = await fetch(`/api/admin/edit?file=${encodeURIComponent(filePath)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "글을 불러오지 못했습니다");
      revisionRef.current = data.revision || null;
      const serverFrontmatter = data.frontmatter || {};
      const serverBody = data.body !== undefined ? data.body : "";
      lastSavedSnapshotRef.current = createEditSnapshot(serverFrontmatter, serverBody, item.slug);

      // Check for auto-save
      const autoSaveKey = `admin-edit-draft-${item.collection}-${item.slug}`;
      const autoSaveData = localStorage.getItem(autoSaveKey);

      setPendingEditDraft(null);
      setFrontmatter(serverFrontmatter);
      setSeriesMode(serverFrontmatter.series ? "existing" : "none");
      setBody(serverBody);

      if (autoSaveData) {
        try {
          const saved = JSON.parse(autoSaveData) as EditDraft;
          if (saved?.body !== undefined && saved?.frontmatter && saved?.savedAt) {
            if (createEditSnapshot(saved.frontmatter, saved.body, saved.editSlug) === lastSavedSnapshotRef.current) {
              localStorage.removeItem(autoSaveKey);
            } else {
              setPendingEditDraft(saved);
            }
          }
        } catch {
          // Ignore malformed draft and keep server data.
        }
      }
    } catch (error) {
      setSelectedItem(null);
      setResult({ success: false, message: error instanceof Error ? error.message : "글을 불러오지 못했습니다" });
    }
    setLoadingContent(false);
  };

  const openedLinkRef = useRef(false);
  useEffect(() => {
    if (loading || openedLinkRef.current) return;
    openedLinkRef.current = true;
    const file = new URLSearchParams(window.location.search).get("file");
    if (!file) return;
    const item = items.find((entry) => itemPath(entry) === file);
    if (item) void loadContent(item);
  // 파일 목록을 처음 불러온 뒤 링크를 한 번만 연다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, items]);

  const restorePendingEditDraft = () => {
    if (!pendingEditDraft) return;
    setFrontmatter(pendingEditDraft.frontmatter);
    setSeriesMode(pendingEditDraft.frontmatter.series ? "existing" : "none");
    setBody(pendingEditDraft.body);
    setEditSlug(pendingEditDraft.editSlug);
    setAutoSaveTime(
      new Date(pendingEditDraft.savedAt).toLocaleTimeString("ko-KR", { hour12: false }),
    );
    setPendingEditDraft(null);
    setResult({ success: true, message: "자동저장 초안을 복원했습니다" });
    setTimeout(() => setResult(null), 2000);
  };

  const discardPendingEditDraft = () => {
    if (selectedItem) {
      localStorage.removeItem(`admin-edit-draft-${selectedItem.collection}-${selectedItem.slug}`);
    }
    setPendingEditDraft(null);
  };

  const handleSave = async () => {
    if (!selectedItem) return;
    setSaving(true);
    setResult(null);
    try {
      const filePath = itemPath(selectedItem);
      const newSlug = editSlug !== selectedItem.slug ? editSlug : undefined;
      const res = await fetch("/api/admin/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: filePath, frontmatter, body, newSlug, revision: revisionRef.current }),
      });
      const data = await res.json();
      if (data.success) {
        revisionRef.current = data.revision || null;
        // Clear auto-save on successful save
        const autoSaveKey = `admin-edit-draft-${selectedItem.collection}-${selectedItem.slug}`;
        localStorage.removeItem(autoSaveKey);
        setAutoSaveTime(null);

        const msg = data.renamed ? `저장 완료 (파일명: ${editSlug}.mdx)` : "저장 완료";
        setResult({ success: true, message: msg });
        lastSavedSnapshotRef.current = createEditSnapshot(frontmatter, body, editSlug);
        if (data.renamed) {
          // Clear old auto-save key if renamed
          const oldKey = `admin-edit-draft-${selectedItem.collection}-${selectedItem.slug}`;
          localStorage.removeItem(oldKey);

          const updated = { ...selectedItem, slug: editSlug, filePath: data.newFile };
          setSelectedItem(updated);
          setItems((prev) =>
            prev.map((i) =>
              i.slug === selectedItem.slug && i.collection === selectedItem.collection
                ? updated
                : i,
            ),
          );
        }
      } else {
        setResult({ success: false, message: data.error });
      }
    } catch {
      setResult({ success: false, message: "저장 실패" });
    }
    setSaving(false);
  };

  const openDeleteConfirm = async () => {
    if (!selectedItem) return;
    setLoadingAssociated(true);
    setShowDeleteConfirm(true);

    const slug = selectedItem.slug;
    const col = selectedItem.collection;
    const candidates: Array<{ path: string; label: string }> = [];

    // 영문 번역 파일 (본인이 -en이 아닐 때만)
    if (!slug.endsWith("-en")) {
      candidates.push({ path: `content/${col}/${slug}-en.mdx`, label: "영문 번역" });
    }

    // 썸네일 이미지
    if (frontmatter.image) {
      const imgPath = (frontmatter.image as string).startsWith("/")
        ? `public${frontmatter.image}`
        : (frontmatter.image as string);
      candidates.push({ path: imgPath, label: "썸네일 이미지" });
    }

    // 존재 여부 확인
    const checks = await Promise.all(
      candidates.map(async (c) => {
        try {
          const res = await fetch(`/api/admin/edit?file=${encodeURIComponent(c.path)}`);
          return { ...c, exists: res.ok };
        } catch {
          return { ...c, exists: false };
        }
      }),
    );

    setAssociatedFiles(
      checks.filter((c) => c.exists).map((c) => ({ path: c.path, label: c.label, checked: false })),
    );
    setLoadingAssociated(false);
  };

  const handleDelete = async () => {
    if (!selectedItem) return;
    setDeleting(true);
    setResult(null);
    try {
      const mainFile = itemPath(selectedItem);
      const filesToDelete = [
        mainFile,
        ...associatedFiles.filter((f) => f.checked).map((f) => f.path),
      ];

      const res = await fetch("/api/admin/edit", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: filesToDelete }),
      });
      const data = await res.json();
      if (data.success) {
        const autoSaveKey = `admin-edit-draft-${selectedItem.collection}-${selectedItem.slug}`;
        localStorage.removeItem(autoSaveKey);

        // 삭제된 slug들을 목록에서 제거 (영문 파일 포함)
        const deletedSlugs = new Set(
          (data.deleted as string[])
            .map((f: string) => {
              const match = f.match(/content\/[^/]+\/(.+)\.mdx$/);
              return match ? match[1] : null;
            })
            .filter(Boolean),
        );

        setItems((prev) => prev.filter((i) => !deletedSlugs.has(i.slug)));
        setSelectedItem(null);
        setShowDeleteConfirm(false);
        setAssociatedFiles([]);
        const deletedList = (data.deleted as string[]).join(", ");
        setResult({ success: true, message: `삭제 완료: ${deletedList}` });
      } else {
        setResult({ success: false, message: data.error });
      }
    } catch {
      setResult({ success: false, message: "삭제 실패" });
    }
    setDeleting(false);
  };

  const handleMove = async () => {
    if (!selectedItem || !moveTarget || moveTarget === selectedItem.collection) return;
    if (hasUnsavedChanges()) {
      setResult({ success: false, message: "이동하기 전에 변경사항을 저장하세요" });
      return;
    }
    setSaving(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/edit", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromFile: itemPath(selectedItem),
          toCollection: moveTarget,
          revision: revisionRef.current,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setResult({ success: true, message: `${moveTarget}로 이동 완료${data.movedEnglish ? " · 영어 번역 포함" : ""}. 발행할 때 이전 주소도 연결됩니다.` });
        // Update items list
        setItems((prev) =>
          prev.map((i) =>
            (i.slug === selectedItem.slug || (data.movedEnglish && i.slug === `${selectedItem.slug}-en`)) && i.collection === selectedItem.collection
              ? { ...i, collection: moveTarget, filePath: itemPath(i).replace(`content/${selectedItem.collection}/`, `content/${moveTarget}/`) }
              : i,
          ),
        );
        setSelectedItem({ ...selectedItem, collection: moveTarget, filePath: data.newPath });
        const refreshed = await fetch(`/api/admin/edit?file=${encodeURIComponent(data.newPath)}`);
        const refreshedData = await refreshed.json();
        if (refreshed.ok) {
          setFrontmatter(refreshedData.frontmatter);
          revisionRef.current = refreshedData.revision || null;
          lastSavedSnapshotRef.current = createEditSnapshot(refreshedData.frontmatter, refreshedData.body, selectedItem.slug);
        }
        setMoveTarget(null);
      } else {
        setResult({ success: false, message: data.error });
      }
    } catch {
      setResult({ success: false, message: "이동 실패" });
    }
    setSaving(false);
  };

  const headings = useMemo(() => extractMarkdownHeadings(body), [body]);
  const filteredHeadings = useMemo(() => {
    const q = outlineSearch.trim().toLowerCase();
    if (!q) return headings;
    return headings.filter((heading) => heading.text.toLowerCase().includes(q));
  }, [headings, outlineSearch]);
  const jumpToHeading = (line: number) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = body.split("\n").slice(0, line).join("\n").length + (line > 0 ? 1 : 0);
    textarea.focus();
    textarea.setSelectionRange(start, start);
  };

  const handleEditorKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (handleMarkdownIndentKeyDown(event, body, setBody)) return;

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void handleSave();
    }
  };

  if (creating) {
    return <WriteEditor onBack={() => { window.location.href = "/admin/edit"; }} />;
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{selectedItem ? "글 편집" : "내 글"}</h2>
          <p className="text-sm text-muted-foreground mt-1">
            {selectedItem ? "내용을 저장한 뒤 발행할 수 있어요." : "작성한 글을 찾고 이어서 편집하세요."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* Auto-save indicator */}
          {autoSaveTime && selectedItem && (
            <div className="text-[10px] text-muted-foreground/60 flex items-center gap-1 px-2 py-1 rounded-md bg-muted/50">
              <Clock className="h-3 w-3" />
              자동 저장됨 ({autoSaveTime})
            </div>
          )}

          {/* Preview toggle */}
          {selectedItem && (
            <button
              type="button"
              aria-label={showPreview ? "헤더에서 미리보기 숨기기" : "헤더에서 미리보기 보이기"}
              onClick={() => setShowPreview(!showPreview)}
              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground border border-border transition-colors"
            >
              {showPreview ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {result && (
        <div
          className={`rounded-lg p-3 text-sm ${result.success ? "bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/20" : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"}`}
        >
          {result.message}
        </div>
      )}

      <div className={selectedItem ? "" : "mx-auto max-w-4xl"}>
        {/* Left: Content list */}
        <div
          className={`rounded-2xl border border-border/60 bg-card/70 p-4 shadow-sm space-y-5 sm:p-6 ${selectedItem ? "hidden" : ""}`}
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold">글 목록</h3>
              <p className="mt-1 text-xs text-muted-foreground">총 {items.length}개</p>
            </div>
            <button type="button" onClick={() => setCreating(true)} className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              <Plus className="h-4 w-4" /> 새 글 쓰기
            </button>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="검색..."
              className="w-full rounded-lg border border-border bg-background py-2.5 pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>

          {/* Collection filter */}
          <div className="flex flex-wrap gap-1">
            <button
              onClick={() => setFilterCollection(null)}
              className={`text-[10px] px-2 py-1 rounded-full transition-colors ${!filterCollection ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
            >
              전체 ({items.length})
            </button>
            {COLLECTIONS.map((col) => {
              const count = items.filter((i) => i.collection === col.id).length;
              return (
                <button
                  key={col.id}
                  onClick={() => setFilterCollection(filterCollection === col.id ? null : col.id)}
                  className={`text-[10px] px-2 py-1 rounded-full transition-colors ${filterCollection === col.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                >
                  {col.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1">
            <button
              onClick={() => setShowDraftOnly(false)}
              className={`text-[10px] px-2 py-1 rounded-full transition-colors ${!showDraftOnly ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
            >
              전체 상태
            </button>
            <button
              onClick={() => setShowDraftOnly(!showDraftOnly)}
              className={`text-[10px] px-2 py-1 rounded-full transition-colors ${showDraftOnly ? "bg-blue-600 text-white" : "bg-blue-500/10 text-blue-600 dark:text-blue-400"}`}
            >
              임시저장 있음 ({draftCount})
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
            <label htmlFor="content-sort-order">정렬</label>
            <select
              id="content-sort-order"
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value as ContentSortOrder)}
              className="rounded-md border border-border bg-background px-2 py-1 text-[10px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              <option value="newest">최신 작성일순</option>
              <option value="oldest">오래된 작성일순</option>
            </select>
          </div>

          {/* Items */}
          <div className="max-h-[65vh] space-y-1 overflow-y-auto">
            {sortedItems.map((item) => (
              <button
                key={`${item.collection}-${item.slug}`}
                onClick={() => loadContent(item)}
                className={`w-full rounded-lg border p-3 text-left text-sm transition-colors ${
                  selectedItem?.slug === item.slug && selectedItem?.collection === item.collection
                    ? "bg-primary/10 border border-primary/30"
                    : "hover:bg-muted/50 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[9px] px-1 py-0.5 rounded font-medium ${COLLECTION_BADGE[item.collection] || ""}`}
                  >
                    {item.collection === "posts"
                      ? "P"
                      : item.collection === "articles"
                        ? "A"
                        : item.collection === "notes"
                          ? "N"
                          : "L"}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground">
                    {item.slug.endsWith("-en") ? "EN" : "KO"}
                  </span>
                  {hasEditDraft(item) && (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-blue-500/10 px-1.5 py-0.5 text-[9px] font-medium text-blue-600 dark:text-blue-400">
                      임시저장
                    </span>
                  )}
                </div>
                <div className="mt-0.5 pl-6 text-[10px] text-muted-foreground/70">
                  {formatAdminContentDate(item.date)}
                </div>
              </button>
            ))}
            {sortedItems.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-8">검색 결과가 없습니다</p>
            )}
          </div>
        </div>

        {/* Right: Editor */}
        {selectedItem ? (
          loadingContent ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Back button */}
              <button
                onClick={() => {
                  if (!confirmNavigation()) return;
                  if (selectedItem && (body || frontmatter.title || frontmatter.description)) {
                    performAutoSave();
                  }
                  setSelectedItem(null);
                  setShowMeta(true);
                  lastSavedSnapshotRef.current = null;
                }}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                목록으로
              </button>

              {pendingEditDraft && (
                <section
                  role="region"
                  aria-label="편집 자동저장 복원 안내"
                  className="rounded-lg border border-blue-500/20 bg-blue-500/10 p-3 text-sm text-blue-700 dark:text-blue-300 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    자동저장 초안이 있어요. 현재 파일을 바로 덮어쓰지 않고 필요할 때만 복원할 수
                    있어요.
                    <span className="ml-2 text-xs opacity-80">
                      {new Date(pendingEditDraft.savedAt).toLocaleString("ko-KR")}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={restorePendingEditDraft}
                      className="px-3 py-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-700"
                    >
                      자동저장 복원
                    </button>
                    <button
                      type="button"
                      onClick={discardPendingEditDraft}
                      className="px-3 py-1.5 rounded-md border border-blue-500/30 hover:bg-blue-500/10"
                    >
                      초안 삭제
                    </button>
                  </div>
                </section>
              )}

              <section
                aria-label="편집 작업 바"
                className="sticky top-4 z-20 rounded-xl border border-border/70 bg-background/95 px-4 py-3 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/80"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      편집 중: {frontmatter.title || selectedItem.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span
                        className={`px-1.5 py-0.5 rounded font-medium ${COLLECTION_BADGE[selectedItem.collection]}`}
                      >
                        {selectedItem.collection}
                      </span>
                      <span className="font-mono">
                        {itemPath(selectedItem)}
                      </span>
                      {autoSaveTime ? (
                        <span>이 브라우저에 임시 저장됨 {autoSaveTime}</span>
                      ) : hasUnsavedChanges() ? (
                        <span>저장하지 않은 변경사항</span>
                      ) : (
                        <span>저장됨</span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      aria-label={showPreview ? "미리보기 숨기기" : "미리보기 보이기"}
                      onClick={() => setShowPreview(!showPreview)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {showPreview ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                      {showPreview ? "미리보기 숨김" : "미리보기 표시"}
                    </button>
                    <button
                      type="button"
                      aria-label="상단에서 저장하기"
                      onClick={handleSave}
                      disabled={saving}
                      className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                    >
                      {saving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      저장
                    </button>
                    <Link
                      href={`/admin/publish?file=${encodeURIComponent(itemPath(selectedItem))}`}
                      onClick={(event) => {
                        if (hasUnsavedChanges()) {
                          event.preventDefault();
                          setResult({ success: false, message: "발행하기 전에 변경사항을 저장하세요" });
                        }
                      }}
                      className="inline-flex items-center rounded-lg border border-primary/40 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/5"
                    >
                      발행 준비
                    </Link>
                  </div>
                </div>
              </section>

              {/* Frontmatter */}
              <div className="rounded-lg border border-border/60 p-4">
                <button
                  onClick={() => setShowMeta(!showMeta)}
                  className="flex items-center justify-between w-full"
                >
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">메타데이터</h3>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${COLLECTION_BADGE[selectedItem.collection]}`}
                    >
                      {selectedItem.collection}
                    </span>
                  </div>
                  {showMeta ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>

                {showMeta && (
                  <div className="space-y-3 mt-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground">제목</label>
                        <input
                          value={frontmatter.title || ""}
                          onChange={(e) =>
                            setFrontmatter({ ...frontmatter, title: e.target.value })
                          }
                          className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground">설명</label>
                        <input
                          value={frontmatter.description || ""}
                          onChange={(e) =>
                            setFrontmatter({ ...frontmatter, description: e.target.value })
                          }
                          className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">
                        Slug (파일명)
                      </label>
                      <input
                        value={editSlug}
                        onChange={(e) => setEditSlug(e.target.value)}
                        className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/50"
                      />
                      <p className="text-[10px] text-muted-foreground/50">
                        파일: content/{selectedItem.collection}/{editSlug || "..."}.mdx
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <TagInput
                        label="카테고리"
                        values={frontmatter.categories || []}
                        suggestions={allCategories}
                        onChange={(cats) => setFrontmatter({ ...frontmatter, categories: cats })}
                      />
                      <TagInput
                        label="태그"
                        values={frontmatter.tags || []}
                        suggestions={allTags}
                        onChange={(tags) => setFrontmatter({ ...frontmatter, tags: tags })}
                      />
                    </div>

                    {/* Note 스키마에는 image 가 없다. 비우면 키를 지워 `image: ""` 를 남기지 않는다. */}
                    {selectedItem.collection !== "notes" && (
                      <ThumbnailField
                        value={typeof frontmatter.image === "string" ? frontmatter.image : ""}
                        onChange={(image) => setFrontmatter((prev) => ({ ...prev, image: image || undefined }))}
                      />
                    )}

                    <RelatedPostsField
                      posts={items}
                      selectedSlugs={relatedSlugs}
                      search={relatedSearch}
                      onSearchChange={setRelatedSearch}
                      onChange={handleRelatedChange}
                    />

                    <SeriesFields
                      mode={seriesMode}
                      value={seriesValue}
                      options={seriesOptions}
                      currentSlug={selectedItem.slug}
                      disabled={selectedItem.collection !== "posts"}
                      onModeChange={setSeriesMode}
                      onChange={handleSeriesChange}
                    />

                    {/* Library: mediaType */}
                    {selectedItem.collection === "library" && (
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground">
                          미디어 타입
                        </label>
                        <div className="flex gap-2">
                          {(["book", "movie", "life"] as const).map((type) => (
                            <button
                              key={type}
                              onClick={() => setFrontmatter({ ...frontmatter, mediaType: type })}
                              className={`text-xs px-3 py-1.5 rounded-md transition-colors ${
                                frontmatter.mediaType === type
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {type === "book"
                                ? "📚 책"
                                : type === "movie"
                                  ? "🎬 영화"
                                  : "🏃 라이프"}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Move collection */}
                    <div className="flex items-center gap-2 pt-2 border-t border-border/30">
                      <span className="text-xs text-muted-foreground">컬렉션 이동:</span>
                      {COLLECTIONS.filter((c) => c.id !== selectedItem.collection).map((col) => (
                        <button
                          key={col.id}
                          onClick={() => setMoveTarget(moveTarget === col.id ? null : col.id)}
                          className={`text-[10px] px-2 py-1 rounded-full transition-colors ${moveTarget === col.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}
                        >
                          {col.label}
                        </button>
                      ))}
                      {moveTarget && (
                        <button
                          onClick={handleMove}
                          disabled={saving}
                          className="text-[10px] px-2 py-1 rounded-full bg-amber-500 text-white flex items-center gap-1"
                        >
                          <ArrowRight className="h-3 w-3" /> 이동
                        </button>
                      )}
                    </div>

                    {/* Delete */}
                    <div className="pt-2 border-t border-border/30">
                      <button
                        onClick={openDeleteConfirm}
                        className="text-[10px] px-2 py-1 rounded-full text-red-500 hover:bg-red-500/10 transition-colors flex items-center gap-1"
                      >
                        <Trash2 className="h-3 w-3" /> 삭제
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 워크벤치 AI — 공개된 글 · PR 에 올라간 글 · 초안 어디서든 지금 편집 중인 내용으로 부른다 */}
              <WorkbenchPanel
                key={`${selectedItem.collection}/${selectedItem.slug}`}
                collection={selectedItem.collection}
                filePath={itemPath(selectedItem)}
                slug={selectedItem.slug}
                frontmatter={frontmatter}
                body={body}
                onApplyMetadata={(patch) => setFrontmatter((prev) => ({ ...prev, ...patch }))}
                onThumbnailSaved={(url) => setFrontmatter((prev) => ({ ...prev, image: url }))}
              />

              {/* Body editor + Preview */}
              <div
                className={`grid gap-4 ${showPreview ? "grid-cols-1 xl:grid-cols-[220px_1.2fr_1fr]" : "grid-cols-1 xl:grid-cols-[220px_1fr]"}`}
              >
                <section
                  role="region"
                  aria-label="긴 글 아웃라인"
                  className="order-2 hidden max-h-[calc(100vh-20rem)] min-h-[50vh] space-y-3 overflow-hidden rounded-xl border border-border/60 bg-background p-3 text-xs xl:order-1 xl:block"
                >
                  <div>
                    <h3 className="font-medium">아웃라인</h3>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      heading jump / search
                    </p>
                  </div>
                  <div className="relative">
                    <Search className="absolute left-2 top-2 h-3 w-3 text-muted-foreground" />
                    <input
                      value={outlineSearch}
                      onChange={(e) => setOutlineSearch(e.target.value)}
                      aria-label="아웃라인 검색"
                      placeholder="제목 검색..."
                      className="w-full rounded-md border border-border bg-background py-1.5 pl-7 pr-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/50"
                    />
                  </div>
                  <div className="max-h-[calc(100vh-26rem)] overflow-y-auto space-y-1">
                    {filteredHeadings.length > 0 ? (
                      filteredHeadings.map((heading) => (
                        <button
                          key={`${heading.line}-${heading.text}`}
                          type="button"
                          onClick={() => jumpToHeading(heading.line)}
                          className="block w-full rounded-md px-2 py-1 text-left hover:bg-muted"
                          style={{ paddingLeft: `${(heading.level - 2) * 12 + 8}px` }}
                        >
                          {heading.text}
                        </button>
                      ))
                    ) : (
                      <p className="py-4 text-center text-muted-foreground">
                        표시할 제목이 없습니다
                      </p>
                    )}
                  </div>
                </section>
                {/* Editor */}
                <section
                  aria-label="마크다운 본문 편집"
                  className="order-1 flex max-h-[calc(100vh-20rem)] min-h-[50vh] flex-col overflow-hidden rounded-xl border border-border/60 bg-background shadow-sm transition-shadow focus-within:border-primary/40 focus-within:shadow-md xl:order-2"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-border/40 bg-muted/30 px-3 py-2">
                    <div>
                      <span className="text-xs font-medium text-muted-foreground">마크다운</span>
                      <p className="mt-0.5 text-[10px] text-muted-foreground/50">
                        이미지는 붙여넣기/드롭으로 업로드할 수 있어요.
                      </p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground/50">Ctrl/⌘+S 저장</p>
                    </div>
                    <span className="rounded-full bg-background/70 px-2 py-0.5 text-[10px] text-muted-foreground/60 ring-1 ring-border/40">
                      {body.length.toLocaleString()}자 · 약{" "}
                      {Math.max(1, Math.ceil(body.length / 500))}분
                    </span>
                  </div>
                  <MarkdownToolbar
                    textareaRef={textareaRef}
                    value={body}
                    onChange={setBody}
                    onImageUpload={uploadAdminImage}
                    onImageUploadError={(error) => {
                      setResult({ success: false, message: error });
                      setTimeout(() => setResult(null), 3000);
                    }}
                  />
                  <textarea
                    ref={textareaRef}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    onKeyDown={handleEditorKeyDown}
                    spellCheck={false}
                    placeholder="마크다운으로 작성하세요..."
                    className="min-h-0 flex-1 w-full overflow-y-auto bg-background px-4 py-4 text-sm font-mono leading-relaxed resize-none focus:outline-none"
                  />
                </section>

                {/* Preview */}
                {showPreview && (
                  <section
                    aria-label="마크다운 미리보기"
                    className="order-3 flex max-h-[calc(100vh-20rem)] min-h-[50vh] flex-col overflow-hidden rounded-lg border border-border/60"
                  >
                    <div className="px-3 py-2 border-b border-border/40 bg-muted/30">
                      <span className="text-xs font-medium text-muted-foreground">미리보기</span>
                    </div>
                    <div className="flex-1 px-4 py-3 prose prose-sm prose-neutral dark:prose-invert max-w-none overflow-y-auto">
                      {body ? (
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
                      ) : (
                        <p className="text-muted-foreground text-sm">
                          내용을 입력하면 미리보기가 표시됩니다.
                        </p>
                      )}
                    </div>
                  </section>
                )}
              </div>

              {/* Save */}
              <button
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors w-full justify-center"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                저장하기
              </button>
            </div>
          )
        ) : null}
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={showDeleteConfirm}
        onOpenChange={(open) => {
          setShowDeleteConfirm(open);
          if (!open) setAssociatedFiles([]);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>파일 삭제 확인</DialogTitle>
            <DialogDescription>
              다음 파일을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-4">
            <div className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked disabled className="h-4 w-4 accent-red-500" />
              <span className="font-medium">{selectedItem?.slug}.mdx</span>
            </div>

            {loadingAssociated && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> 연관 파일 확인 중...
              </div>
            )}

            {associatedFiles.map((af) => (
              <label
                key={af.path}
                className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground"
              >
                <input
                  type="checkbox"
                  checked={af.checked}
                  className="h-4 w-4 accent-red-500"
                  onChange={(e) =>
                    setAssociatedFiles((prev) =>
                      prev.map((f) =>
                        f.path === af.path ? { ...f, checked: e.target.checked } : f,
                      ),
                    )
                  }
                />
                <span>{af.label}</span>
                <span className="text-xs text-muted-foreground">({af.path})</span>
              </label>
            ))}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowDeleteConfirm(false);
                setAssociatedFiles([]);
              }}
              disabled={deleting}
            >
              취소
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  삭제 중...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4 mr-2" />
                  삭제
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
