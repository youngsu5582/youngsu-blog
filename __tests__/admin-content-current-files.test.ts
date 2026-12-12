// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("배포 시점의 색인과 상관없이 현재 작업 폴더의 글을 표시한다", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "admin-content-"));
  try {
    fs.mkdirSync(path.join(root, "content/notes/topic"), { recursive: true });
    fs.writeFileSync(path.join(root, "content/notes/topic/current.md"),
      "---\ntitle: 현재 글\ndate: 2026-01-01\n---\n\n내용\n");
    vi.stubEnv("BLOG_REPO_ROOT", root);
    vi.resetModules();
    const { GET } = await import("@/app/api/admin/content/route");
    const data = await (await GET(new Request("http://localhost/api/admin/content"))).json();
    expect(data.items).toEqual([expect.objectContaining({
      title: "현재 글", slug: "topic/current", filePath: "content/notes/topic/current.md",
    })]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
