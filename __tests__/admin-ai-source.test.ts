// @vitest-environment node
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let root: string;

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "ai-source-"));
  fs.mkdirSync(path.join(root, "content/notes"), { recursive: true });
  fs.writeFileSync(path.join(root, "content/notes/saved.mdx"), "---\ntitle: 저장된 글\n---\n\n저장된 본문\n");
  fs.writeFileSync(path.join(root, "secret.txt"), "secret");
  process.env.BLOG_REPO_ROOT = root;
  vi.resetModules();
});

afterAll(() => {
  delete process.env.BLOG_REPO_ROOT;
  fs.rmSync(root, { recursive: true, force: true });
});

const load = async () => (await import("@/lib/admin-ai-source")).loadAiSource;

describe("AI 기능이 읽을 글", () => {
  it("편집 중인 내용을 보내면 저장된 파일 대신 그것을 쓴다", async () => {
    const loadAiSource = await load();
    const result = loadAiSource({
      filePath: "content/notes/saved.mdx",
      frontmatter: { title: "고치는 중" },
      content: "아직 저장 안 한 본문",
    });

    expect(result).toEqual({
      ok: true,
      source: { repoPath: "content/notes/saved.mdx", collection: "notes", data: { title: "고치는 중" }, content: "아직 저장 안 한 본문" },
    });
  });

  it("저장 전 새 글은 경로 없이 컬렉션만 받는다", async () => {
    const loadAiSource = await load();
    const result = loadAiSource({ collection: "articles", frontmatter: { title: "새 글" }, content: "본문" });

    expect(result).toMatchObject({ ok: true, source: { repoPath: null, collection: "articles" } });
    expect(loadAiSource({ collection: "../etc", frontmatter: {}, content: "" })).toMatchObject({ ok: true, source: { collection: "posts" } });
  });

  it("내용을 보내지 않으면 저장된 파일을 읽는다", async () => {
    const loadAiSource = await load();
    const result = loadAiSource({ filePath: "content/notes/saved.mdx" });

    expect(result).toMatchObject({ ok: true, source: { collection: "notes", data: { title: "저장된 글" } } });
    expect(result.ok && result.source.content.trim()).toBe("저장된 본문");
  });

  it("content/ 밖 경로는 내용을 같이 보내도 거절한다", async () => {
    const loadAiSource = await load();

    expect(loadAiSource({ filePath: "secret.txt" })).toMatchObject({ ok: false, status: 400 });
    expect(loadAiSource({ filePath: "content/../secret.txt", frontmatter: {}, content: "" })).toMatchObject({ ok: false, status: 400 });
    expect(loadAiSource({ filePath: "/etc/passwd" })).toMatchObject({ ok: false, status: 400 });
  });

  it("없는 파일이고 내용도 없으면 404", async () => {
    const loadAiSource = await load();
    expect(loadAiSource({ filePath: "content/notes/none.mdx" })).toMatchObject({ ok: false, status: 404 });
    expect(loadAiSource({})).toMatchObject({ ok: false, status: 404 });
  });
});
