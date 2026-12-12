import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

/**
 * 발행 PR 파일의 "Admin 이 마지막으로 맞춘 버전"(기준선)을 기록하고, PR 에 커밋을 더하기 전에 충돌을 찾는다.
 *
 * Admin 이 PR 을 만들거나 커밋을 더하거나 PR 에서 가져올 때, 그 시점 PR 브랜치의 파일 blob 을 적어 둔다.
 * 다음에 같은 PR 에 커밋할 때 PR 의 파일이 기준선과 다르면, 그 사이 GitHub 웹 등 다른 곳에서 고친 것이다.
 * 이때 작업 폴더 파일을 그대로 올리면 그 수정을 덮으므로 멈춘다.
 *
 * 기록은 `.git` 안(`git rev-parse --git-path`)에 둔다 — 커밋되지 않고, worktree 여도 올바른 위치를 쓴다.
 */

const BASELINE_FILE = "admin-publish-pr-baselines.json";
const MAX_BRANCHES = 50;
/** 발행 라우트가 PR 쪽 내용과 합쳐 다시 쓰는 파일. 충돌 검사 대상이 아니다. */
const MERGED_FILES = new Set(["config/content-redirects.json"]);

type BlobMap = Record<string, string | null>;

interface BaselineStore {
  version: 1;
  branches: Record<string, { updatedAt: string; files: BlobMap }>;
}

function git(args: string[], cwd: string): string {
  return execFileSync("git", args, { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

/** `<rev>:<path>` 의 blob. 그 커밋에 파일이 없으면 null. */
export function blobAt(cwd: string, rev: string, repoPath: string): string | null {
  try {
    return git(["rev-parse", "--verify", "--quiet", `${rev}:${repoPath}`], cwd) || null;
  } catch {
    return null;
  }
}

/** 작업 트리 파일의 blob. 파일이 없으면 null. */
function workingBlob(cwd: string, repoPath: string): string | null {
  if (!fs.existsSync(path.join(cwd, repoPath))) return null;
  return git(["hash-object", "--", repoPath], cwd);
}

function storePath(repoRoot: string): string {
  return path.resolve(repoRoot, git(["rev-parse", "--git-path", BASELINE_FILE], repoRoot));
}

function readStore(repoRoot: string): BaselineStore {
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath(repoRoot), "utf-8"));
    if (parsed?.version === 1 && parsed.branches && typeof parsed.branches === "object") return parsed;
  } catch {
    // 기록이 없거나 깨졌으면 빈 기록에서 시작한다. 기록이 없을 때의 판단은 findPrConflicts 가 맡는다.
  }
  return { version: 1, branches: {} };
}

export function readPrBaseline(repoRoot: string, branch: string): BlobMap {
  return readStore(repoRoot).branches[branch]?.files ?? {};
}

/** 브랜치의 기준선에 파일 blob 을 더한다(같은 파일은 덮어쓴다). 오래된 브랜치 기록은 정리한다. */
export function recordPrBaseline(repoRoot: string, branch: string, files: BlobMap) {
  if (Object.keys(files).length === 0) return;
  const store = readStore(repoRoot);
  const current = store.branches[branch]?.files ?? {};
  store.branches[branch] = { updatedAt: new Date().toISOString(), files: { ...current, ...files } };

  const names = Object.keys(store.branches);
  if (names.length > MAX_BRANCHES) {
    names
      .sort((a, b) => store.branches[a].updatedAt.localeCompare(store.branches[b].updatedAt))
      .slice(0, names.length - MAX_BRANCHES)
      .forEach((name) => delete store.branches[name]);
  }
  fs.writeFileSync(storePath(repoRoot), JSON.stringify(store, null, 2) + "\n", "utf-8");
}

/** worktree 의 `rev` 에 있는 파일들의 blob 을 기준선으로 남긴다. 푸시 · PR 생성 직후에 쓴다. */
export function recordPrBaselineAt(repoRoot: string, branch: string, worktreePath: string, rev: string, files: string[]) {
  const blobs: BlobMap = {};
  for (const file of files) {
    if (MERGED_FILES.has(file)) continue;
    blobs[file] = blobAt(worktreePath, rev, file);
  }
  recordPrBaseline(repoRoot, branch, blobs);
}

export interface PrConflict {
  file: string;
  /** 기준선이 없어 Admin checkout 의 HEAD 버전과 비교했는지 */
  noBaseline: boolean;
}

/**
 * PR 브랜치(worktree 의 HEAD)에 올릴 파일 중, Admin 이 마지막으로 맞춘 뒤 PR 쪽에서 바뀐 파일을 찾는다.
 *
 * 파일마다:
 * - 올릴 결과가 PR 의 현재 파일과 같으면 → 바뀌는 게 없으니 통과
 * - 기대값(기준선, 없으면 Admin checkout HEAD 의 파일)이 PR 의 현재 파일과 같으면 → PR 쪽은 그대로이니 통과
 * - 그 밖 → 충돌
 *
 * 기준선이 없는 경우(이 기능 전에 만든 PR)에도 PR 이 건드리지 않은 파일 · 새 파일은 HEAD 와 같아 통과한다.
 */
export function findPrConflicts(repoRoot: string, worktreePath: string, branch: string, files: string[]): PrConflict[] {
  const baseline = readPrBaseline(repoRoot, branch);
  const conflicts: PrConflict[] = [];
  for (const file of files) {
    if (MERGED_FILES.has(file)) continue;
    const prBlob = blobAt(worktreePath, "HEAD", file);
    if (prBlob === workingBlob(worktreePath, file)) continue;
    const hasBaseline = Object.prototype.hasOwnProperty.call(baseline, file);
    const expected = hasBaseline ? baseline[file] : blobAt(repoRoot, "HEAD", file);
    if (prBlob === expected) continue;
    conflicts.push({ file, noBaseline: !hasBaseline });
  }
  return conflicts;
}
