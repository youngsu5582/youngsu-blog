import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import { execFileSync } from "child_process";
import { updateFrontmatter } from "@/lib/frontmatter";
import { validateMdx } from "@/lib/mdx-validator";
import { buildContentFilePath, isAllowedGeneratedPath, normalizeRepoRelativePath } from "@/lib/admin-content-paths";
import { BLOG_REPO_ROOT } from "@/lib/blog-repo-root";
import { fetchPublishBranch, getOpenPublishPr, PublishPrError } from "@/lib/publish-pr";
import { findPrConflicts, recordPrBaselineAt } from "@/lib/publish-pr-baseline";
import { englishFrontmatterUpdate } from "@/lib/admin-publish-english";
import matter from "gray-matter";

function git(args: string[], cwd: string) {
  return execFileSync("git", args, { cwd, encoding: "utf-8" });
}

/** 푸시는 이미 끝났으므로 기준선 기록 실패로 발행을 실패시키지 않는다. 다음 커밋 때 HEAD 비교로 대신한다. */
function rememberPrFiles(cwd: string, branch: string, worktreePath: string, files: string[]) {
  try {
    recordPrBaselineAt(cwd, branch, worktreePath, "HEAD", files);
  } catch {
    // 기록하지 못해도 PR 은 올라갔다.
  }
}

function gh(args: string[], cwd: string) {
  return execFileSync("gh", args, { cwd, encoding: "utf-8" }).trim();
}

function commandErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const details = error as { stderr?: string | Buffer; stdout?: string | Buffer; message?: string };
    const stderr = details.stderr?.toString().trim();
    const stdout = details.stdout?.toString().trim();
    if (stderr) return stderr;
    if (stdout) return stdout;
    if (details.message) return details.message;
  }
  return String(error);
}

function resolveRepoPath(repoRoot: string, filePath: string): string | null {
  const normalized = normalizeRepoRelativePath(filePath);
  if (!normalized || !isAllowedGeneratedPath(normalized)) return null;

  const root = path.resolve(repoRoot);
  const absPath = path.resolve(root, normalized);
  return absPath.startsWith(root + path.sep) ? absPath : null;
}

function normalizeGeneratedFile(filePath: string, repoRoot = BLOG_REPO_ROOT): string | null {
  const normalized = normalizeRepoRelativePath(filePath);
  if (!normalized || !isAllowedGeneratedPath(normalized)) return null;
  return fs.existsSync(resolveRepoPath(repoRoot, normalized) || "") ? normalized : null;
}

function copyRepoFile(repoPath: string, sourceRoot: string, targetRoot: string): boolean {
  const sourcePath = resolveRepoPath(sourceRoot, repoPath);
  const targetPath = resolveRepoPath(targetRoot, repoPath);
  if (!sourcePath || !targetPath || !fs.existsSync(sourcePath)) return false;

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  if (sourcePath !== targetPath) fs.copyFileSync(sourcePath, targetPath);
  return true;
}

function addCommitFile(filesToCommit: string[], filePath: string) {
  if (!filesToCommit.includes(filePath)) filesToCommit.push(filePath);
}

interface PublishPost {
  slug: string;
  filePath?: string;
  collection?: string;
  frontmatter: Record<string, unknown>;
  includeEn: boolean;
  enSlug?: string;
  generatedFiles?: string[];
  gitStatus?: "new" | "modified";
}

function prepareFiles(posts: PublishPost[], sourceRoot: string, targetRoot: string, checkConflicts = true): string[] {
  const filesToCommit: string[] = [];
  const redirectsPath = path.join(targetRoot, "config/content-redirects.json");
  const redirects: Array<{ source: string; destination: string }> = fs.existsSync(redirectsPath)
    ? JSON.parse(fs.readFileSync(redirectsPath, "utf-8")) : [];
  let redirectsChanged = false;

  function prepareMove(repoPath: string, absPath: string) {
    const parsed = matter(fs.readFileSync(absPath, "utf-8"));
    const original = parsed.data.adminMovedFrom;
    if (typeof original !== "string") return;
    const match = /^content\/(posts|articles|notes|library)\/(.+)\.(mdx|md)$/.exec(original);
    const destination = /^content\/(posts|articles|notes|library)\/(.+)\.(mdx|md)$/.exec(repoPath);
    if (!match || !destination || original === repoPath) throw new Error("이동 전 글 경로가 올바르지 않습니다");
    const originalSource = resolveRepoPath(sourceRoot, original);
    const oldTarget = resolveRepoPath(targetRoot, original);
    if (!originalSource || !oldTarget || fs.existsSync(originalSource)) {
      throw new Error(`이동 전 파일이 작업 폴더에 남아 있어 발행할 수 없습니다: ${original}`);
    }
    if (fs.existsSync(oldTarget)) {
      if (checkConflicts) {
        let baseline: Buffer;
        try {
          baseline = execFileSync("git", ["show", `HEAD:${original}`], { cwd: sourceRoot, stdio: ["ignore", "pipe", "ignore"] });
        } catch {
          throw new Error(`이전 글의 기준 버전을 찾을 수 없습니다: ${original}`);
        }
        if (!baseline.equals(fs.readFileSync(oldTarget))) {
          throw new Error(`이전 글이 최신 발행본에서 변경되어 이동을 멈췄습니다: ${original}`);
        }
      }
      fs.unlinkSync(oldTarget);
      addCommitFile(filesToCommit, original);
      const source = `/${match[1]}/${match[2]}`;
      const target = `/${destination[1]}/${destination[2]}`;
      const reverseIndex = redirects.findIndex((redirect) => redirect.source === target);
      if (reverseIndex >= 0) {
        redirects.splice(reverseIndex, 1);
        redirectsChanged = true;
      }
      for (const redirect of redirects) {
        if (redirect.destination === source && redirect.source !== target) {
          redirect.destination = target;
          redirectsChanged = true;
        }
      }
      const existing = redirects.find((redirect) => redirect.source === source);
      if (existing && existing.destination !== target) throw new Error(`기존 이동 주소와 충돌합니다: ${source}`);
      if (!existing) {
        redirects.push({ source, destination: target });
        redirectsChanged = true;
      }
    }
    const cleanData = { ...parsed.data };
    delete cleanData.adminMovedFrom;
    fs.writeFileSync(absPath, matter.stringify(parsed.content, cleanData), "utf-8");
  }

  function checkSourceVersion(repoPath: string) {
    if (!checkConflicts) return;
    const targetPath = resolveRepoPath(targetRoot, repoPath);
    const sourcePath = resolveRepoPath(sourceRoot, repoPath);
    if (!targetPath || !sourcePath || !fs.existsSync(sourcePath)) return;
    let baseline: Buffer | null = null;
    try {
      baseline = execFileSync("git", ["show", `HEAD:${repoPath}`], { cwd: sourceRoot, stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      // 작업 폴더의 기준 커밋에 없는 새 글일 수 있다.
    }
    const target = fs.existsSync(targetPath) ? fs.readFileSync(targetPath) : null;
    const source = fs.readFileSync(sourcePath);
    const baselineMatches = baseline === null ? target === null : target !== null && baseline.equals(target);
    if (!baselineMatches && (!target || !source.equals(target))) {
      throw new Error(`최신 발행본이 작업 폴더에서 읽은 버전 이후 바뀌었습니다. 글을 동기화하고 확인하세요: ${repoPath}`);
    }
  }

  for (const { slug, collection = "posts", filePath, frontmatter, includeEn, enSlug, generatedFiles } of posts) {
    const extension = filePath?.endsWith(".md") ? ".md" : ".mdx";
    const sourceKoPath = buildContentFilePath(collection, slug, sourceRoot, extension);
    const targetKoPath = buildContentFilePath(collection, slug, targetRoot, extension);
    if (!sourceKoPath || !targetKoPath) continue;

    checkSourceVersion(sourceKoPath.repoPath);
    if (copyRepoFile(sourceKoPath.repoPath, sourceRoot, targetRoot)) {
      const koUpdate = collection === "posts" || collection === "notes"
        ? { ...frontmatter, draft: false }
        : { ...frontmatter };
      updateFrontmatter(targetKoPath.absPath, koUpdate);
      prepareMove(targetKoPath.repoPath, targetKoPath.absPath);
      addCommitFile(filesToCommit, targetKoPath.repoPath);
      const raw = fs.readFileSync(sourceKoPath.absPath, "utf-8");
      for (const match of raw.matchAll(/\/assets\/img\/uploads\/[a-zA-Z0-9._/-]+/g)) {
        const imagePath = `public${match[0]}`;
        if (normalizeGeneratedFile(imagePath, sourceRoot) && copyRepoFile(imagePath, sourceRoot, targetRoot)) {
          addCommitFile(filesToCommit, imagePath);
        }
      }
    }

    if (includeEn && enSlug) {
      const sourceEnPath = buildContentFilePath(collection, enSlug, sourceRoot);
      const targetEnPath = buildContentFilePath(collection, enSlug, targetRoot);
      if (sourceEnPath) checkSourceVersion(sourceEnPath.repoPath);
      if (sourceEnPath && targetEnPath && copyRepoFile(sourceEnPath.repoPath, sourceRoot, targetRoot)) {
        const enUpdate = englishFrontmatterUpdate(
          matter(fs.readFileSync(sourceKoPath.absPath, "utf-8")).data,
          matter(fs.readFileSync(targetEnPath.absPath, "utf-8")).data,
          frontmatter,
        );
        if (collection === "posts" || collection === "notes") enUpdate.draft = false;
        updateFrontmatter(targetEnPath.absPath, enUpdate);
        prepareMove(targetEnPath.repoPath, targetEnPath.absPath);
        addCommitFile(filesToCommit, targetEnPath.repoPath);
      }
    }

    // Add generated files (thumbnails, translations).
    for (const genFile of generatedFiles || []) {
      const safeFile = normalizeGeneratedFile(genFile, sourceRoot);
      if (safeFile && safeFile === buildContentFilePath(collection, enSlug || "", sourceRoot)?.repoPath) continue;
      if (safeFile && copyRepoFile(safeFile, sourceRoot, targetRoot)) {
        addCommitFile(filesToCommit, safeFile);
      }
    }

    // Include the thumbnail referenced by frontmatter when it exists locally.
    if (typeof frontmatter.image === "string" && frontmatter.image.startsWith("/")) {
      const thumbRelPath = `public${frontmatter.image}`;
      const safeThumb = normalizeGeneratedFile(thumbRelPath, sourceRoot);
      if (safeThumb && copyRepoFile(safeThumb, sourceRoot, targetRoot)) {
        addCommitFile(filesToCommit, safeThumb);
      }
    }
  }

  if (redirectsChanged) {
    fs.mkdirSync(path.dirname(redirectsPath), { recursive: true });
    fs.writeFileSync(redirectsPath, JSON.stringify(redirects, null, 2) + "\n", "utf-8");
    addCommitFile(filesToCommit, "config/content-redirects.json");
  }

  return filesToCommit;
}

type PublishMode = "direct" | "pr" | "pr-update";
const PUBLISH_MODES: readonly PublishMode[] = ["direct", "pr", "pr-update"];

/** `forceAction` 은 이미 열린 PR 에 더하는 커밋처럼 글의 git 상태와 상관없이 동작이 정해진 경우에 쓴다. */
function buildCommitMessage(posts: PublishPost[], forceAction?: "수정"): string {
  if (posts.length === 1) {
    const post = posts[0];
    const action = forceAction ?? (post.gitStatus === "modified" ? "수정" : "발행");
    return `docs: '${post.frontmatter.title || post.slug}' ${action}`;
  }
  const hasModified = posts.some((p) => p.gitStatus === "modified");
  const hasNew = posts.some((p) => p.gitStatus !== "modified");
  const action = forceAction ?? (hasModified && hasNew ? "발행/수정" : hasModified ? "수정" : "발행");
  const titles = posts.map((p) => `- ${p.frontmatter.title || p.slug}`).join("\n");
  return `docs: ${posts.length}개 포스트 ${action}\n\n${titles}`;
}

function makeWorktreePath(): string {
  return path.join(os.tmpdir(), `admin-publish-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
}

function makeBranchName(posts: PublishPost[]): string {
  const date = new Date().toISOString().slice(0, 10);
  const time = new Date().toTimeString().slice(0, 8).replace(/:/g, "");
  const slug = posts.length === 1 ? posts[0].slug : `${posts.length}-posts`;
  return `publish/${date}-${slug}-${time}`;
}

/** 파일을 올리고 실제로 달라진 게 있을 때만 커밋한다. 기준 브랜치와 같으면 null — 빈 커밋을 만들지 않는다. */
function commitFiles(worktreePath: string, filesToCommit: string[], commitMsg: string): string | null {
  for (const file of filesToCommit) {
    git(["add", "--", file], worktreePath);
  }
  if (!git(["diff", "--cached", "--name-only"], worktreePath).trim()) return null;

  const tmpFile = path.join(os.tmpdir(), `admin-publish-${Date.now()}.txt`);
  try {
    fs.writeFileSync(tmpFile, commitMsg, "utf-8");
    git(["commit", "-F", tmpFile], worktreePath);
    return git(["rev-parse", "--short", "HEAD"], worktreePath).trim();
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

function prNumberFromUrl(url: string): number | undefined {
  const match = url.match(/\/pull\/(\d+)/);
  return match ? Number(match[1]) : undefined;
}

function removeWorktree(cwd: string, worktreePath: string) {
  try {
    git(["worktree", "remove", "--force", worktreePath], cwd);
  } catch {
    // Cleanup must not hide the original publish error.
  }
}

function deleteLocalBranch(cwd: string, branchName: string) {
  try {
    git(["branch", "-D", branchName], cwd);
  } catch {
    // The branch may not have been created yet.
  }
}

async function validatePosts(posts: PublishPost[]) {
  const validationErrors: Array<{ slug: string; errors: Array<{ line?: number; column?: number; message: string }> }> = [];

  for (const { slug, collection = "posts", filePath, includeEn, enSlug, generatedFiles } of posts) {
    if (slug.includes("/")) {
      validationErrors.push({ slug, errors: [{ message: "하위 폴더 글은 현재 공개 주소를 만들 수 없습니다" }] });
      continue;
    }
    const extension = filePath?.endsWith(".md") ? ".md" : ".mdx";
    const contentPath = buildContentFilePath(collection, slug, BLOG_REPO_ROOT, extension);
    if (filePath && contentPath?.repoPath !== filePath) {
      validationErrors.push({ slug, errors: [{ message: "선택한 글의 경로가 올바르지 않습니다" }] });
      continue;
    }
    if (!contentPath || !fs.existsSync(contentPath.absPath)) {
      validationErrors.push({ slug, errors: [{ message: "선택한 원본 파일을 찾을 수 없습니다" }] });
      continue;
    }
    const englishPath = includeEn && enSlug ? buildContentFilePath(collection, enSlug) : null;
    const originalData = matter(fs.readFileSync(contentPath.absPath, "utf-8")).data;
    const pairedEnglish = buildContentFilePath(collection, `${slug}-en`);
    if (originalData.adminMovedFrom && pairedEnglish && fs.existsSync(pairedEnglish.absPath) && !includeEn) {
      validationErrors.push({ slug, errors: [{ message: "옮긴 글의 영어 번역을 함께 선택하세요" }] });
    }
    if (includeEn && (!englishPath || !fs.existsSync(englishPath.absPath))) {
      validationErrors.push({ slug, errors: [{ message: "선택한 영어 번역 파일을 찾을 수 없습니다" }] });
    }
    for (const generated of generatedFiles || []) {
      if (!normalizeGeneratedFile(generated)) {
        validationErrors.push({ slug, errors: [{ message: `첨부 파일을 찾을 수 없습니다: ${generated}` }] });
      }
    }
    for (const file of [contentPath, englishPath].filter((item): item is NonNullable<typeof item> => item !== null && fs.existsSync(item.absPath))) {
      const raw = fs.readFileSync(file.absPath, "utf-8");
      const bodyMatch = raw.match(/^---[\s\S]*?---\s*([\s\S]*)$/);
      const result = await validateMdx(bodyMatch ? bodyMatch[1] : raw);
      if (!result.valid) validationErrors.push({ slug: file.repoPath, errors: result.errors });
    }
  }

  return validationErrors;
}

function validationResponse(validationErrors: Array<{ slug: string; errors: Array<{ line?: number; column?: number; message: string }> }>) {
  const detail = validationErrors.map((v) =>
    `${v.slug}: ${v.errors.map((e) => `${e.line ? `L${e.line}` : ""} ${e.message}`).join(", ")}`
  ).join("\n");
  return NextResponse.json({
    success: false,
    phase: "validation",
    error: `MDX 파싱 에러가 있어 발행할 수 없습니다:\n${detail}`,
    validationErrors,
  }, { status: 400 });
}

export async function POST(req: Request) {
  const cwd = BLOG_REPO_ROOT;
  let worktreePath: string | null = null;
  let branchName: string | null = null;
  let keepLocalBranch = false;

  try {
    const body = await req.json();
    const posts: PublishPost[] = body.posts ?? [
      { slug: body.slug, frontmatter: body.frontmatter, includeEn: body.includeEn, enSlug: body.enSlug },
    ];
    const mode: PublishMode = body.mode ?? "direct";
    const autoPush: boolean = body.autoPush ?? false;

    const validationErrors = await validatePosts(posts);
    if (validationErrors.length > 0) return validationResponse(validationErrors);

    if (!PUBLISH_MODES.includes(mode)) {
      return NextResponse.json({ success: false, phase: "request", error: "지원하지 않는 발행 방식입니다" }, { status: 400 });
    }

    if (mode === "pr-update") {
      // 이미 열린 발행 PR 의 브랜치 위에 커밋을 더한다. 브랜치는 화면이 아니라 GitHub 에서 다시 읽은 값을 쓴다.
      const pr = getOpenPublishPr(cwd, body.prNumber);
      if (body.prUpdatedAt && pr.updatedAt !== body.prUpdatedAt) {
        return NextResponse.json({
          success: false, phase: "prepare",
          error: `PR #${pr.number}이 변경되었습니다. PR을 다시 확인하고 필요한 내용을 가져온 뒤 발행하세요.`,
        }, { status: 409 });
      }
      fetchPublishBranch(cwd, pr.branch);
      worktreePath = makeWorktreePath();
      git(["worktree", "add", "--detach", worktreePath, `origin/${pr.branch}`], cwd);

      const filesToCommit = prepareFiles(posts, cwd, worktreePath, false);
      if (filesToCommit.length === 0) {
        return NextResponse.json({ success: false, phase: "prepare", error: "발행할 파일이 없습니다" }, { status: 400 });
      }

      // Admin 이 마지막으로 맞춘 뒤 PR 쪽에서 바뀐 파일은 사용자가 그 파일을 덮어써도 된다고 확인한 경우에만 올린다.
      const prInfo = { mode: "pr-update", prNumber: pr.number, prUrl: pr.url, branch: pr.branch, files: filesToCommit };
      const confirmed = new Set(Array.isArray(body.overwritePrFiles) ? body.overwritePrFiles : []);
      const conflicts = findPrConflicts(cwd, worktreePath, pr.branch, filesToCommit);
      if (conflicts.some((conflict) => !confirmed.has(conflict.file))) {
        return NextResponse.json({
          success: false,
          ...prInfo,
          phase: "conflict",
          conflicts: conflicts.map((conflict) => conflict.file),
          error: `PR #${pr.number}에서 Admin이 마지막으로 맞춘 뒤 바뀐 파일이 있습니다. 그대로 커밋하면 PR의 수정을 덮어씁니다.\n`
            + conflicts.map((conflict) => `- ${conflict.file}${conflict.noBaseline ? " (이전 기록 없음)" : ""}`).join("\n")
            + "\n'PR에서 가져오기'로 맞춘 뒤 다시 고치거나, 덮어써도 되면 확인 후 커밋하세요.",
        }, { status: 409 });
      }

      let hash = commitFiles(worktreePath, filesToCommit, buildCommitMessage(posts, "수정"));
      if (!hash) {
        rememberPrFiles(cwd, pr.branch, worktreePath, filesToCommit);
        return NextResponse.json({ success: true, ...prInfo, changed: false, message: `PR #${pr.number} 과 달라진 내용이 없어 커밋하지 않았습니다` });
      }

      // force 로 밀지 않는다. 그 사이 PR 브랜치가 바뀌었으면 한 번만 그 위로 옮겨 다시 푸시한다.
      try {
        git(["push", "origin", `HEAD:refs/heads/${pr.branch}`], worktreePath);
      } catch (firstError) {
        try {
          fetchPublishBranch(cwd, pr.branch);
          git(["rebase", `origin/${pr.branch}`], worktreePath);
          git(["push", "origin", `HEAD:refs/heads/${pr.branch}`], worktreePath);
          hash = git(["rev-parse", "--short", "HEAD"], worktreePath).trim();
        } catch (retryError) {
          try { git(["rebase", "--abort"], worktreePath); } catch {}
          return NextResponse.json({
            success: false,
            ...prInfo,
            phase: "push",
            error: `PR #${pr.number} 브랜치에 푸시하지 못했습니다. PR 이 다른 곳에서 바뀌었다면 'PR 에서 가져오기' 로 맞춘 뒤 다시 하세요.\n`
              + [commandErrorMessage(firstError), commandErrorMessage(retryError)].join("\n재시도 결과: "),
          }, { status: 409 });
        }
      }

      rememberPrFiles(cwd, pr.branch, worktreePath, filesToCommit);
      return NextResponse.json({ success: true, ...prInfo, changed: true, hash });
    }

    // Every publish operation starts from the latest remote main. This avoids
    // committing on whichever branch happens to be checked out in the shared
    // Admin checkout and protects unrelated drafts in that checkout.
    git(["fetch", "origin", "main"], cwd);

    worktreePath = makeWorktreePath();
    branchName = makeBranchName(posts);
    git(["worktree", "add", "--detach", worktreePath, "origin/main"], cwd);
    git(["checkout", "-b", branchName], worktreePath);

    const filesToCommit = prepareFiles(posts, cwd, worktreePath);
    if (filesToCommit.length === 0) {
      return NextResponse.json({ success: false, phase: "prepare", error: "발행할 파일이 없습니다" }, { status: 400 });
    }

    const commitMsg = buildCommitMessage(posts);
    const committed = commitFiles(worktreePath, filesToCommit, commitMsg);
    if (!committed) {
      return NextResponse.json({ success: false, phase: "prepare", error: "origin/main 과 달라진 내용이 없어 커밋하지 않았습니다" }, { status: 400 });
    }
    let hash = committed;
    keepLocalBranch = true;

    if (mode === "pr") {
      git(["push", "-u", "origin", branchName], worktreePath);
      rememberPrFiles(cwd, branchName, worktreePath, filesToCommit);
      const prTitle = posts.length === 1
        ? `docs: '${posts[0].frontmatter.title || posts[0].slug}' 발행`
        : `docs: ${posts.length}개 포스트 발행`;
      const prBody = posts.map((p) => `- ${p.frontmatter.title || p.slug}`).join("\n");
      const prUrl = gh(["pr", "create", "--title", prTitle, "--body", prBody], worktreePath);

      keepLocalBranch = false;
      return NextResponse.json({
        success: true,
        mode: "pr",
        hash,
        files: filesToCommit,
        branch: branchName,
        prUrl,
        prNumber: prNumberFromUrl(prUrl),
      });
    }

    if (!autoPush) {
      return NextResponse.json({
        success: true,
        mode: "direct",
        hash,
        files: filesToCommit,
        pushed: false,
        branch: branchName,
        message: "origin/main 기준 로컬 publish 브랜치에 커밋했습니다. 아직 원격 main에는 반영하지 않았습니다.",
      });
    }

    let pushError: string | undefined;
    try {
      // Push the commit we just created, not the stale local main ref.
      git(["push", "origin", "HEAD:main"], worktreePath);
    } catch (firstError) {
      // A concurrent main push may happen after fetch. Rebase once onto the
      // latest remote main, then retry without force-pushing.
      try {
        git(["fetch", "origin", "main"], cwd);
        git(["rebase", "origin/main"], worktreePath);
        git(["push", "origin", "HEAD:main"], worktreePath);
        hash = git(["rev-parse", "--short", "HEAD"], worktreePath).trim();
      } catch (retryError) {
        try { git(["rebase", "--abort"], worktreePath); } catch {}
        pushError = [commandErrorMessage(firstError), commandErrorMessage(retryError)].join("\n재시도 결과: ");
      }
    }

    if (pushError) {
      return NextResponse.json({
        success: false,
        mode: "direct",
        phase: "push",
        error: `커밋은 생성됐지만 origin/main 푸시에 실패했습니다.\n${pushError}`,
        hash,
        files: filesToCommit,
        branch: branchName,
        pushed: false,
      }, { status: 409 });
    }

    keepLocalBranch = false;
    return NextResponse.json({
      success: true,
      mode: "direct",
      hash,
      files: filesToCommit,
      pushed: true,
      branch: branchName,
    });
  } catch (err) {
    if (err instanceof PublishPrError) {
      return NextResponse.json({ success: false, phase: "request", error: err.message }, { status: err.status });
    }
    return NextResponse.json({
      success: false,
      phase: "git",
      error: commandErrorMessage(err),
      branch: branchName,
    }, { status: 500 });
  } finally {
    if (worktreePath) removeWorktree(cwd, worktreePath);
    if (branchName && !keepLocalBranch) deleteLocalBranch(cwd, branchName);
  }
}
