// @vitest-environment node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import matter from "gray-matter";
import { afterEach, describe, expect, it, vi } from "vitest";

import { englishFrontmatterUpdate } from "@/lib/admin-publish-english";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("englishFrontmatterUpdate", () => {
  const ko = { categories: ["회고"], tags: ["회고", "개발"], image: "/assets/img/thumbnail/a.png" };

  it("영어 글에서 따로 고친 카테고리 · 태그는 그대로 둔다", () => {
    const en = { categories: ["Retrospective"], tags: ["retrospective"], image: ko.image };
    expect(englishFrontmatterUpdate(ko, en, { ...ko, tags: ["회고", "개발", "여행"] })).toEqual({ image: ko.image });
  });

  it("한글 글과 함께 쓰던 값은 발행 화면의 새 값을 따른다", () => {
    const shared = { categories: ["Backend"], tags: ["kafka"], image: "/a.png" };
    const next = { categories: ["Backend"], tags: ["kafka", "kraft"], image: "/b.png" };
    expect(englishFrontmatterUpdate(shared, { ...shared }, next)).toEqual(next);
  });

  it("영어 글에 썸네일이 없으면 한글 글 것을 채운다", () => {
    expect(englishFrontmatterUpdate(ko, { categories: ["Retrospective"], tags: ["retrospective"] }, ko)).toEqual({ image: ko.image });
  });

  it("영어 글에서 따로 지정한 썸네일은 그대로 둔다", () => {
    const en = { categories: ["Retrospective"], tags: ["retrospective"], image: "/assets/img/thumbnail/a-en.png" };
    expect(englishFrontmatterUpdate(ko, en, { ...ko, image: "/new.png" })).toEqual({});
  });
});

it("한글 · 영어를 묶어 발행해도 영어 글에서 고친 카테고리 · 태그가 남는다", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "admin-publish-en-"));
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
    fs.writeFileSync(path.join(repo, "content/posts/example.mdx"),
      "---\ntitle: 회고\ndate: 2026-12-17\ncategories: [회고]\ntags: [회고, 개발]\nimage: /assets/img/thumbnail/example.png\ndraft: true\n---\n\n본문\n");
    fs.writeFileSync(path.join(repo, "content/posts/example-en.mdx"),
      "---\ntitle: Retrospective\ndate: 2026-12-17\ncategories: [Retrospective]\ntags: [retrospective, development]\nimage: /assets/img/thumbnail/example.png\ndraft: true\nlang: en\n---\n\nBody\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "initial");
    git(repo, "push", "origin", "main");
    vi.stubEnv("BLOG_REPO_ROOT", repo);
    vi.resetModules();

    const frontmatter = { ...matter(fs.readFileSync(path.join(repo, "content/posts/example.mdx"), "utf-8")).data, tags: ["회고", "개발", "여행"] };
    const { POST } = await import("@/app/api/admin/publish/route");
    const response = await POST(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({
        mode: "direct", autoPush: false,
        posts: [{ slug: "example", collection: "posts", frontmatter, includeEn: true, enSlug: "example-en" }],
      }),
    }));
    const result = await response.json();
    expect(result.success, JSON.stringify(result)).toBe(true);

    const ko = matter(git(repo, "show", `${result.hash}:content/posts/example.mdx`)).data;
    const en = matter(git(repo, "show", `${result.hash}:content/posts/example-en.mdx`)).data;
    expect(ko.tags).toEqual(["회고", "개발", "여행"]);
    expect(en.categories).toEqual(["Retrospective"]);
    expect(en.tags).toEqual(["retrospective", "development"]);
    expect(en.image).toBe("/assets/img/thumbnail/example.png");
    expect(en.draft).toBe(false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
