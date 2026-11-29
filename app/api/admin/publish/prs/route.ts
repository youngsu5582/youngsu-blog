import { NextResponse } from "next/server";
import { BLOG_REPO_ROOT } from "@/lib/blog-repo-root";
import { listOpenPublishPrs } from "@/lib/publish-pr";

/** 열린 발행 PR(`publish/*` → main) 목록. 발행 화면이 글마다 어느 PR 에 걸려 있는지 표시하는 데 쓴다. */
export async function GET() {
  try {
    return NextResponse.json({ success: true, prs: listOpenPublishPrs(BLOG_REPO_ROOT) });
  } catch (err) {
    // gh 가 없거나 인증이 풀려도 발행 화면은 떠야 한다. 빈 목록과 사유를 같이 준다.
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, prs: [], error: `열린 PR 을 읽지 못했습니다: ${message}` });
  }
}
