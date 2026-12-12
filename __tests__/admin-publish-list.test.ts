import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/content", () => ({ getAllCategories: () => [], getAllTags: () => [] }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("원격 main과 같은 파일은 숨기고 영어만 바뀐 글은 보여준다", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "publish-list-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  try {
    git("init", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    fs.mkdirSync(path.join(root, "content/posts"), { recursive: true });
    const write = (name: string, body: string) =>
      fs.writeFileSync(path.join(root, "content/posts", name), `---\ntitle: Test\n---\n\n${body}\n`);
    write("same.mdx", "published");
    write("pair.mdx", "original");
    write("pair-en.mdx", "translated");
    git("add", ".");
    git("commit", "-m", "fixture");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    git("rm", "--cached", "content/posts/same.mdx");
    write("pair-en.mdx", "updated translation");

    vi.stubEnv("BLOG_REPO_ROOT", root);
    vi.resetModules();
    const { GET } = await import("@/app/api/admin/posts/route");
    const data = await (await GET()).json();
    expect(data.posts.map((post: { filename: string }) => post.filename)).toEqual(["pair"]);
    expect(data.posts[0]).toMatchObject({ hasEnVersion: true, enFilePath: "content/posts/pair-en.mdx" });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
