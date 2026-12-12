import { NextResponse } from "next/server";
import { getAllCategories, getAllTags } from "@/lib/content";
import { execFile, execFileSync, execSync } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import matter from "gray-matter";
import { BLOG_REPO_ROOT } from "@/lib/blog-repo-root";

export async function GET() {
  const cwd = BLOG_REPO_ROOT;
  let referenceWarning: string | undefined;
  try {
    await promisify(execFile)("git", ["fetch", "origin", "main"], { cwd, timeout: 8000 });
  } catch {
    referenceWarning = "최신 발행 상태를 확인하지 못해 마지막으로 확인한 기준을 사용합니다.";
  }
  // Find new/modified content files from git status
  let changedFiles: Array<{ path: string; status: string }> = [];
  try {
    const gitStatus = execSync("git -c core.quotePath=false status --porcelain --untracked-files=all content/", { cwd, encoding: "utf-8" });
    changedFiles = gitStatus
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        let filePath = line.substring(3).trim();
        // Strip surrounding quotes if present (safety measure)
        if (filePath.startsWith('"') && filePath.endsWith('"')) {
          filePath = filePath.slice(1, -1);
        }
        return {
          status: line.substring(0, 2).trim(),
          path: filePath,
        };
      })
      .filter((f) => f.path.endsWith(".mdx") || f.path.endsWith(".md"));
  } catch (e) {
    return NextResponse.json({ posts: [], categories: [], tags: [], error: `git status 실패: ${e}` });
  }

  // Admin checkout이 오래되어도 원격 main과 내용이 같은 파일은 발행 대기에서 제외한다.
  try {
    execFileSync("git", ["rev-parse", "--verify", "refs/remotes/origin/main"], { cwd, stdio: "ignore" });
    changedFiles = changedFiles.filter(({ path: filePath }) => {
      const absPath = path.join(cwd, filePath);
      if (!fs.existsSync(absPath)) return false;
      try {
        const remoteHash = execFileSync("git", ["rev-parse", `origin/main:${filePath}`], { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
        const localHash = execFileSync("git", ["hash-object", "--", filePath], { cwd, encoding: "utf-8" }).trim();
        return remoteHash !== localHash;
      } catch {
        return true;
      }
    });
  } catch {
    // 원격 기준을 모르면 변경 파일을 그대로 보여준다.
  }

  for (const file of [...changedFiles]) {
    if (!/-en\.mdx?$/.test(file.path)) continue;
    const originalPath = file.path.replace(/-en(\.mdx?)$/, "$1");
    if (!changedFiles.some((candidate) => candidate.path === originalPath) &&
      fs.existsSync(path.join(cwd, originalPath))) {
      changedFiles.push({ path: originalPath, status: "M" });
    }
  }

  // Parse each file's frontmatter
  const posts = changedFiles.map((file) => {
    const absPath = path.join(cwd, file.path);
    let frontmatter: Record<string, unknown> = {};
    try {
      const raw = fs.readFileSync(absPath, "utf-8");
      frontmatter = matter(raw).data;
    } catch (e) {
      console.warn(`frontmatter 파싱 실패: ${file.path}`, e);
    }

    // Detect collection from path
    let collection = "posts";
    if (file.path.includes("content/articles")) collection = "articles";
    else if (file.path.includes("content/library")) collection = "library";
    else if (file.path.includes("content/notes")) collection = "notes";

    const filename = file.path.slice(`content/${collection}/`.length).replace(/\.mdx?$/, "");
    const isEn = filename.endsWith("-en");

    return {
      filePath: file.path,
      filename,
      gitStatus: file.status === "??" ? "new" : "modified",
      collection,
      isEn,
      title: (frontmatter.title as string) || filename,
      description: (frontmatter.description as string) || "",
      categories: (frontmatter.categories as string[]) || [],
      tags: (frontmatter.tags as string[]) || [],
      image: (frontmatter.image as string) || undefined,
      date: (frontmatter.date as string) || new Date().toISOString().split("T")[0],
      draft: frontmatter.draft !== false, // new files are draft by default
      movedFrom: typeof frontmatter.adminMovedFrom === "string" ? frontmatter.adminMovedFrom : undefined,
    };
  });

  // Only show Korean (non -en) posts, group en as linked
  const koPosts = posts.filter((p) => !p.isEn);
  const enPosts = posts.filter((p) => p.isEn);

  const result = koPosts.map((post) => {
    const baseSlug = post.filename;
    const enVersion = enPosts.find((ep) => ep.collection === post.collection && ep.filename === `${baseSlug}-en`);
    const existingEnPath = post.filePath.replace(/\.mdx?$/, "-en.mdx");
    const hasExistingEn = fs.existsSync(path.join(cwd, existingEnPath));
    return {
      ...post,
      hasEnVersion: !!enVersion || hasExistingEn,
      enFilePath: enVersion?.filePath || (hasExistingEn ? existingEnPath : undefined),
    };
  });

  const categories = getAllCategories().map((c) => c.name);
  const tags = getAllTags().map((t) => t.name);

  return NextResponse.json({ posts: result, categories, tags, referenceWarning });
}
