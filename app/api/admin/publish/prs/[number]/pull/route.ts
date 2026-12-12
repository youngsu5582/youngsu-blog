import { NextResponse } from "next/server";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { isAllowedGeneratedPath, normalizeRepoRelativePath } from "@/lib/admin-content-paths";
import { BLOG_REPO_ROOT } from "@/lib/blog-repo-root";
import { fetchPublishBranch, getOpenPublishPr, PublishPrError } from "@/lib/publish-pr";
import { blobAt, recordPrBaseline } from "@/lib/publish-pr-baseline";

/**
 * 열린 발행 PR 의 파일을 Admin checkout 으로 가져온다.
 *
 * GitHub 웹이나 다른 곳에서 PR 을 고쳤을 때, 그 내용을 편집기 · 워크벤치에서 이어서 쓰고 다시 PR 에 커밋하려고 쓴다.
 * checkout 의 같은 파일을 PR 버전으로 덮어쓴다. 글 · 이미지(content/, public/assets/img/)만 가져온다.
 * 가져온 PR 버전을 기준선으로 남겨, 다음 '기존 PR 에 커밋' 이 그 뒤의 PR 변경만 충돌로 본다.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ number: string }> }) {
  const cwd = BLOG_REPO_ROOT;
  try {
    const { number } = await params;
    const pr = getOpenPublishPr(cwd, number);
    fetchPublishBranch(cwd, pr.branch);

    const root = path.resolve(cwd);
    const written: string[] = [];
    const unchanged: string[] = [];
    const skipped: Array<{ file: string; reason: string }> = [];
    const synced: Record<string, string | null> = {};

    for (const file of pr.files) {
      const repoPath = normalizeRepoRelativePath(file);
      const absPath = repoPath ? path.resolve(root, repoPath) : null;
      if (!repoPath || !absPath || !isAllowedGeneratedPath(repoPath) || !absPath.startsWith(root + path.sep)) {
        skipped.push({ file, reason: "글 · 이미지 경로가 아니라 가져오지 않습니다" });
        continue;
      }

      let content: Buffer;
      try {
        // 이미지도 있으므로 문자열로 바꾸지 않고 바이트 그대로 받는다.
        content = execFileSync("git", ["show", `origin/${pr.branch}:${repoPath}`], { cwd, maxBuffer: 64 * 1024 * 1024 });
      } catch {
        skipped.push({ file: repoPath, reason: "PR 에서 지운 파일이라 가져오지 않습니다" });
        synced[repoPath] = null;
        continue;
      }
      synced[repoPath] = blobAt(cwd, `origin/${pr.branch}`, repoPath);

      if (fs.existsSync(absPath) && fs.readFileSync(absPath).equals(content)) {
        unchanged.push(repoPath);
        continue;
      }
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, content);
      written.push(repoPath);
    }

    try {
      recordPrBaseline(cwd, pr.branch, synced);
    } catch {
      // 기록하지 못하면 다음 커밋 때 checkout HEAD 와 비교한다.
    }
    return NextResponse.json({ success: true, prNumber: pr.number, written, unchanged, skipped });
  } catch (err) {
    if (err instanceof PublishPrError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: `PR 파일을 가져오지 못했습니다: ${message}` }, { status: 500 });
  }
}
