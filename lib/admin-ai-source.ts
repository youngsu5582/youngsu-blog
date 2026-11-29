import fs from "fs";
import matter from "gray-matter";
import { isAllowedCollection, resolveRepoFilePath } from "@/lib/admin-content-paths";

/**
 * Admin AI 기능(제안 · 리뷰 · 번역 · 썸네일)이 읽을 글.
 *
 * 화면이 편집 중인 내용(frontmatter + content)을 보내면 그것을 쓴다 — 저장 전이어도, PR 에 올라간 뒤 고치는 중이어도 된다.
 * 보내지 않으면 저장된 파일을 읽는다. 파일 경로는 어느 쪽이든 content/ 아래만 받는다.
 */

export interface AiSource {
  /** 저장소 안 글 경로. 아직 저장하지 않은 새 글이면 null. */
  repoPath: string | null;
  collection: string;
  data: Record<string, unknown>;
  content: string;
}

export type AiSourceResult = { ok: true; source: AiSource } | { ok: false; status: number; error: string };

export interface AiSourceRequest {
  filePath?: unknown;
  collection?: unknown;
  frontmatter?: unknown;
  content?: unknown;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function collectionOfPath(repoPath: string): string {
  const collection = repoPath.split("/")[1];
  return collection && isAllowedCollection(collection) ? collection : "posts";
}

export function loadAiSource(body: AiSourceRequest): AiSourceResult {
  const filePath = typeof body.filePath === "string" && body.filePath.trim() ? body.filePath : null;
  const resolved = filePath ? resolveRepoFilePath(filePath, ["content/"]) : null;
  if (filePath && !resolved) return { ok: false, status: 400, error: "글 경로가 올바르지 않습니다" };

  if (isPlainObject(body.frontmatter) && typeof body.content === "string") {
    const collection = typeof body.collection === "string" && isAllowedCollection(body.collection)
      ? body.collection
      : resolved ? collectionOfPath(resolved.repoPath) : "posts";
    return { ok: true, source: { repoPath: resolved?.repoPath ?? null, collection, data: body.frontmatter, content: body.content } };
  }

  if (!resolved || !fs.existsSync(resolved.absPath)) return { ok: false, status: 404, error: "파일을 찾을 수 없습니다" };
  const { data, content } = matter(fs.readFileSync(resolved.absPath, "utf-8"));
  return { ok: true, source: { repoPath: resolved.repoPath, collection: collectionOfPath(resolved.repoPath), data, content } };
}
