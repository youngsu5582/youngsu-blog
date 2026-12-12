// @vitest-environment node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import matter from "gray-matter";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("공개된 한·영 글을 함께 옮기고 발행 커밋에 삭제와 이전 주소를 담는다", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "admin-move-"));
  const origin = path.join(tmp, "origin.git");
  const repo = path.join(tmp, "repo");
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    git(tmp, "init", "--bare", "--initial-branch=main", origin);
    git(tmp, "clone", origin, repo);
    git(repo, "config", "user.name", "test");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "commit.gpgsign", "false");
    git(repo, "config", "core.hooksPath", "/dev/null");
    fs.mkdirSync(path.join(repo, "content/posts"), { recursive: true });
    fs.mkdirSync(path.join(repo, "config"), { recursive: true });
    fs.writeFileSync(path.join(repo, "config/content-redirects.json"), "[]\n");
    for (const suffix of ["", "-en"]) {
      fs.writeFileSync(path.join(repo, `content/posts/example${suffix}.mdx`),
        `---\ntitle: Example\ndate: 2026-01-01\ncategories: [백엔드]\ntags: [java]\n---\n\n본문\n`);
    }
    git(repo, "add", ".");
    git(repo, "commit", "-m", "initial");
    git(repo, "push", "origin", "main");
    vi.stubEnv("BLOG_REPO_ROOT", repo);
    vi.resetModules();
    const edit = await import("@/app/api/admin/edit/route");
    const original = await (await edit.GET(new Request("http://localhost?file=content%2Fposts%2Fexample.mdx"))).json();
    fs.appendFileSync(path.join(repo, "content/posts/example.mdx"), "\n다른 탭의 변경\n");
    const conflict = await edit.POST(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ file: "content/posts/example.mdx", frontmatter: original.frontmatter, body: original.body, revision: original.revision }),
    }));
    expect(conflict.status).toBe(409);
    expect(fs.readFileSync(path.join(repo, "content/posts/example.mdx"), "utf-8")).toContain("다른 탭의 변경");
    const moved = await edit.PUT(new Request("http://localhost", {
      method: "PUT", body: JSON.stringify({ fromFile: "content/posts/example.mdx", toCollection: "notes" }),
    }));
    expect((await moved.json()).movedEnglish).toBe(true);
    expect(fs.existsSync(path.join(repo, "content/notes/example-en.mdx"))).toBe(true);
    const frontmatter = matter(fs.readFileSync(path.join(repo, "content/notes/example.mdx"), "utf-8")).data;
    const { POST } = await import("@/app/api/admin/publish/route");
    const withoutEnglish = await POST(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({
        mode: "direct", autoPush: false,
        posts: [{ slug: "example", collection: "notes", frontmatter, includeEn: false }],
      }),
    }));
    expect(withoutEnglish.status).toBe(400);
    const response = await POST(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({
        mode: "direct", autoPush: false,
        posts: [{ slug: "example", collection: "notes", frontmatter, includeEn: true, enSlug: "example-en" }],
      }),
    }));
    const result = await response.json();
    expect(result.success, JSON.stringify(result)).toBe(true);
    const files = git(repo, "diff-tree", "--no-renames", "--no-commit-id", "--name-only", "-r", result.hash).split("\n");
    expect(files).toEqual(expect.arrayContaining([
      "content/posts/example.mdx", "content/posts/example-en.mdx",
      "content/notes/example.mdx", "content/notes/example-en.mdx", "config/content-redirects.json",
    ]));
    const redirects = JSON.parse(git(repo, "show", `${result.hash}:config/content-redirects.json`));
    expect(redirects).toEqual(expect.arrayContaining([
      { source: "/posts/example", destination: "/notes/example" },
      { source: "/posts/example-en", destination: "/notes/example-en" },
    ]));
    const published = matter(git(repo, "show", `${result.hash}:content/notes/example.mdx`)).data;
    expect(published.tags).toEqual(["java"]);
    expect(published.adminMovedFrom).toBeUndefined();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
