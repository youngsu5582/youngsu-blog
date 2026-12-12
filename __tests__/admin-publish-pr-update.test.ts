// @vitest-environment node
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 열린 발행 PR 에 커밋을 더하고(pr-update), PR 파일을 checkout 으로 가져오는(pull) 흐름을 실제 git 으로 확인한다.
 * GitHub(gh) 만 가짜로 두고, origin 은 임시 bare 저장소다.
 */

const BRANCH = "publish/2026-11-29-pr-post-000000";
const POST_PATH = "content/posts/pr-post.mdx";
const THUMB_PATH = "public/assets/img/thumbnail/pr-post.png";

const fakePr = {
  number: 7,
  title: "docs: 'PR 글' 발행",
  body: "- PR 글",
  url: "https://github.com/owner/repo/pull/7",
  branch: BRANCH,
  files: [POST_PATH, THUMB_PATH, "app/page.tsx"],
  updatedAt: "2026-11-29T00:00:00Z",
};

const prLookup = vi.hoisted(() => ({ result: null as unknown }));

vi.mock("@/lib/publish-pr", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/publish-pr")>();
  return {
    ...actual,
    getOpenPublishPr: vi.fn(() => {
      if (prLookup.result instanceof Error) throw prLookup.result;
      return prLookup.result;
    }),
  };
});

let tmp: string;
let origin: string;
let admin: string;
let seed: string;

function git(args: string[], cwd: string) {
  return execFileSync("git", args, { cwd, encoding: "utf-8" }).trim();
}

/** 이 기계의 전역 설정(서명 · 훅)과 상관없이 커밋되게 저장소마다 맞춘다. */
function configure(repo: string) {
  git(["config", "user.name", "test"], repo);
  git(["config", "user.email", "test@example.com"], repo);
  git(["config", "commit.gpgsign", "false"], repo);
  git(["config", "core.hooksPath", "/dev/null"], repo);
}

function write(repo: string, repoPath: string, content: string | Buffer) {
  const abs = path.join(repo, repoPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}

const post = (body: string) => `---\ntitle: PR 글\ndraft: true\n---\n\n${body}\n`;

function request(body: unknown) {
  return new Request("http://localhost/api/admin/publish", { method: "POST", body: JSON.stringify(body) });
}

const updateBody = {
  mode: "pr-update",
  prNumber: 7,
  posts: [{ slug: "pr-post", collection: "posts", frontmatter: { title: "PR 글" }, includeEn: false, gitStatus: "new" }],
};

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "publish-pr-update-"));
  origin = path.join(tmp, "origin.git");
  execFileSync("git", ["init", "--bare", "--initial-branch=main", origin]);

  // main 에 한 번, 발행 PR 브랜치에 글 하나를 올려 둔다.
  seed = path.join(tmp, "seed");
  execFileSync("git", ["clone", origin, seed], { stdio: "ignore" });
  configure(seed);
  git(["checkout", "-b", "main"], seed);
  write(seed, "README.md", "blog\n");
  git(["add", "."], seed);
  git(["commit", "-m", "init"], seed);
  git(["push", "origin", "main"], seed);
  git(["checkout", "-b", BRANCH], seed);
  write(seed, POST_PATH, post("처음 본문"));
  write(seed, THUMB_PATH, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]));
  git(["add", "."], seed);
  git(["commit", "-m", "docs: 'PR 글' 발행"], seed);
  git(["push", "origin", BRANCH], seed);

  // Admin checkout 은 main 만 받은 상태로 시작한다(PR 브랜치는 원격 추적 브랜치가 없다).
  admin = path.join(tmp, "admin");
  execFileSync("git", ["clone", "--single-branch", "--branch", "main", origin, admin], { stdio: "ignore" });
  configure(admin);

  process.env.BLOG_REPO_ROOT = admin;
});

afterAll(() => {
  delete process.env.BLOG_REPO_ROOT;
  fs.rmSync(tmp, { recursive: true, force: true });
});

beforeEach(() => {
  prLookup.result = fakePr;
  vi.resetModules();
});

describe("PR 에서 가져오기", () => {
  it("PR 의 글 · 이미지를 checkout 으로 가져오고, 글 · 이미지가 아닌 파일은 건너뛴다", async () => {
    const { POST } = await import("@/app/api/admin/publish/prs/[number]/pull/route");
    const res = await POST(new Request("http://localhost"), { params: Promise.resolve({ number: "7" }) });
    const data = await res.json();

    expect(data.success).toBe(true);
    expect(data.written.sort()).toEqual([POST_PATH, THUMB_PATH].sort());
    expect(data.skipped.map((s: { file: string }) => s.file)).toEqual(["app/page.tsx"]);
    expect(fs.readFileSync(path.join(admin, POST_PATH), "utf-8")).toContain("처음 본문");
    // 이미지는 바이트 그대로 온다.
    expect(fs.readFileSync(path.join(admin, THUMB_PATH)).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]))).toBe(true);

    const again = await (await POST(new Request("http://localhost"), { params: Promise.resolve({ number: "7" }) })).json();
    expect(again.written).toEqual([]);
    expect(again.unchanged.sort()).toEqual([POST_PATH, THUMB_PATH].sort());
  });
});

describe("기존 PR 에 커밋 (pr-update)", () => {
  it("checkout 에서 고친 글을 PR 브랜치에 커밋을 더해 푸시하고, main 은 그대로 둔다", async () => {
    write(admin, POST_PATH, post("고친 본문"));
    const mainBefore = git(["rev-parse", "main"], origin);

    const { POST } = await import("@/app/api/admin/publish/route");
    const res = await POST(request(updateBody));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toMatchObject({ success: true, mode: "pr-update", changed: true, prNumber: 7, branch: BRANCH });
    expect(git(["log", "--format=%s", BRANCH], origin).split("\n")).toEqual(["docs: 'PR 글' 수정", "docs: 'PR 글' 발행", "init"]);
    const pushed = git(["show", `${BRANCH}:${POST_PATH}`], origin);
    expect(pushed).toContain("고친 본문");
    expect(pushed).toContain("draft: false");
    expect(git(["rev-parse", "main"], origin)).toBe(mainBefore);
    // 임시 worktree 는 지운다.
    expect(git(["worktree", "list"], admin).split("\n")).toHaveLength(1);
  });

  it("PR 과 달라진 게 없으면 빈 커밋을 만들지 않는다", async () => {
    const before = git(["rev-parse", BRANCH], origin);
    const { POST } = await import("@/app/api/admin/publish/route");
    const data = await (await POST(request(updateBody))).json();

    expect(data).toMatchObject({ success: true, mode: "pr-update", changed: false });
    expect(git(["rev-parse", BRANCH], origin)).toBe(before);
  });

  it("열린 발행 PR 이 아니면 푸시하지 않고 거절한다", async () => {
    const { PublishPrError } = await import("@/lib/publish-pr");
    prLookup.result = new PublishPrError("PR #7 은 열려 있는 발행 PR(publish/* → main)이 아니라 고칠 수 없습니다", 409);
    write(admin, POST_PATH, post("머지된 뒤 고친 본문"));
    const before = git(["rev-parse", BRANCH], origin);

    const { POST } = await import("@/app/api/admin/publish/route");
    const res = await POST(request(updateBody));

    expect(res.status).toBe(409);
    expect((await res.json()).success).toBe(false);
    expect(git(["rev-parse", BRANCH], origin)).toBe(before);
  });
});

describe("기존 PR 에 커밋할 때 PR 쪽 변경 감지", () => {
  /** GitHub 웹에서 PR 브랜치의 글을 고친 것처럼, Admin 밖에서 PR 브랜치에 커밋한다. */
  function editPrOutsideAdmin(body: string) {
    git(["fetch", "origin", BRANCH], seed);
    git(["reset", "--hard", `origin/${BRANCH}`], seed);
    write(seed, POST_PATH, post(body));
    git(["commit", "-am", "GitHub 에서 고침"], seed);
    git(["push", "origin", BRANCH], seed);
  }

  const baselineFile = () =>
    path.resolve(admin, git(["rev-parse", "--git-path", "admin-publish-pr-baselines.json"], admin));

  it("Admin 이 마지막으로 맞춘 뒤 PR 에서 바뀐 글은 덮어쓰지 않고 409 로 알려 준다", async () => {
    editPrOutsideAdmin("GitHub 에서 고친 본문");
    write(admin, POST_PATH, post("Admin 에서 이어서 고친 본문"));
    const before = git(["rev-parse", BRANCH], origin);

    const { POST } = await import("@/app/api/admin/publish/route");
    const res = await POST(request(updateBody));
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data).toMatchObject({ success: false, phase: "conflict", conflicts: [POST_PATH], prNumber: 7 });
    expect(git(["rev-parse", BRANCH], origin)).toBe(before);
    expect(git(["show", `${BRANCH}:${POST_PATH}`], origin)).toContain("GitHub 에서 고친 본문");
  });

  it("사용자가 그 파일을 덮어써도 된다고 확인하면 커밋한다", async () => {
    const { POST } = await import("@/app/api/admin/publish/route");
    const data = await (await POST(request({ ...updateBody, overwritePrFiles: [POST_PATH] }))).json();

    expect(data).toMatchObject({ success: true, mode: "pr-update", changed: true });
    expect(git(["show", `${BRANCH}:${POST_PATH}`], origin)).toContain("Admin 에서 이어서 고친 본문");
  });

  it("PR 에서 가져온 뒤 고친 글은 충돌 없이 커밋한다", async () => {
    editPrOutsideAdmin("다시 GitHub 에서 고친 본문");
    const pull = await import("@/app/api/admin/publish/prs/[number]/pull/route");
    await pull.POST(new Request("http://localhost"), { params: Promise.resolve({ number: "7" }) });
    expect(fs.readFileSync(path.join(admin, POST_PATH), "utf-8")).toContain("다시 GitHub 에서 고친 본문");

    write(admin, POST_PATH, post("가져온 뒤 Admin 에서 고친 본문"));
    const { POST } = await import("@/app/api/admin/publish/route");
    const data = await (await POST(request(updateBody))).json();

    expect(data).toMatchObject({ success: true, changed: true });
    expect(git(["show", `${BRANCH}:${POST_PATH}`], origin)).toContain("가져온 뒤 Admin 에서 고친 본문");
  });

  it("기록이 없는 PR 이어도 PR 이 건드리지 않은 새 글은 그대로 더하고, PR 이 바꾼 글만 확인을 받는다", async () => {
    fs.rmSync(baselineFile(), { force: true });
    write(admin, "content/posts/second-post.mdx", "---\ntitle: 둘째 글\n---\n\n본문\n");
    const second = { slug: "second-post", collection: "posts", frontmatter: { title: "둘째 글" }, includeEn: false, gitStatus: "new" };

    const { POST } = await import("@/app/api/admin/publish/route");
    const onlyNew = await (await POST(request({ ...updateBody, posts: [second] }))).json();
    expect(onlyNew).toMatchObject({ success: true, changed: true });

    write(admin, POST_PATH, post("기록 없이 고친 본문"));
    const res = await POST(request(updateBody));
    const data = await res.json();
    expect(res.status).toBe(409);
    expect(data.conflicts).toEqual([POST_PATH]);
    expect(data.error).toContain("이전 기록 없음");
  });
});
