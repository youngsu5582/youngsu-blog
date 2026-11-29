import { NextResponse } from "next/server";
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { BLOG_REPO_ROOT } from "@/lib/blog-repo-root";
import { getOpenPublishPr, PublishPrError } from "@/lib/publish-pr";

/** 열린 발행 PR 의 제목 · 본문을 고친다. 커밋은 건드리지 않는다. */
export async function PATCH(req: Request, { params }: { params: Promise<{ number: string }> }) {
  const cwd = BLOG_REPO_ROOT;
  let bodyFile: string | null = null;
  try {
    const { number } = await params;
    const { title, body } = await req.json();

    if (title !== undefined && (typeof title !== "string" || !title.trim())) {
      return NextResponse.json({ success: false, error: "PR 제목이 비어 있습니다" }, { status: 400 });
    }
    if (body !== undefined && typeof body !== "string") {
      return NextResponse.json({ success: false, error: "PR 본문이 올바르지 않습니다" }, { status: 400 });
    }
    if (title === undefined && body === undefined) {
      return NextResponse.json({ success: false, error: "고칠 내용이 없습니다" }, { status: 400 });
    }

    const pr = getOpenPublishPr(cwd, number);
    const args = ["pr", "edit", String(pr.number)];
    if (typeof title === "string") args.push("--title", title.trim());
    if (typeof body === "string") {
      bodyFile = path.join(os.tmpdir(), `admin-pr-body-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.md`);
      fs.writeFileSync(bodyFile, body, "utf-8");
      args.push("--body-file", bodyFile);
    }
    execFileSync("gh", args, { cwd, encoding: "utf-8" });

    return NextResponse.json({ success: true, pr: getOpenPublishPr(cwd, pr.number) });
  } catch (err) {
    if (err instanceof PublishPrError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: `PR 을 고치지 못했습니다: ${message}` }, { status: 500 });
  } finally {
    if (bodyFile && fs.existsSync(bodyFile)) fs.unlinkSync(bodyFile);
  }
}
