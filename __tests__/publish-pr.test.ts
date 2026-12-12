import { describe, expect, it, vi } from "vitest";

import {
  fetchPublishBranch,
  findPrForPaths,
  getOpenPublishPr,
  isPublishBranch,
  listOpenPublishPrs,
  PublishPrError,
  toPublishPr,
  type CommandRunner,
  type PublishPr,
} from "@/lib/publish-pr";

const openPr = {
  number: 58,
  title: "docs: '글' 발행",
  body: "- 글",
  url: "https://github.com/owner/repo/pull/58",
  headRefName: "publish/2026-11-29-netty-oom-044911",
  baseRefName: "main",
  state: "OPEN",
  isCrossRepository: false,
  files: [{ path: "content/posts/netty-oom.mdx" }, { path: "public/assets/img/thumbnail/netty-oom.png" }],
  updatedAt: "2026-11-29T04:49:11Z",
};

function pr(overrides: Partial<PublishPr>): PublishPr {
  return { number: 1, title: "", body: "", url: "", branch: "publish/a", files: [], updatedAt: "", ...overrides };
}

describe("발행 PR 판별", () => {
  it("발행 라우트가 만드는 브랜치 이름만 발행 브랜치로 본다", () => {
    expect(isPublishBranch("publish/2026-11-29-netty-oom-044911")).toBe(true);
    expect(isPublishBranch("publish/2026-11-29-한글-글-044911")).toBe(true);
    expect(isPublishBranch("main")).toBe(false);
    expect(isPublishBranch("feature/publish/x")).toBe(false);
    expect(isPublishBranch("publish/../main")).toBe(false);
    expect(isPublishBranch("publish/a b")).toBe(false);
    expect(isPublishBranch(undefined)).toBe(false);
  });

  it("열린 · main 으로 가는 · 같은 저장소의 publish 브랜치 PR 만 받는다", () => {
    expect(toPublishPr(openPr)).toEqual({
      number: 58,
      title: "docs: '글' 발행",
      body: "- 글",
      url: "https://github.com/owner/repo/pull/58",
      branch: "publish/2026-11-29-netty-oom-044911",
      files: ["content/posts/netty-oom.mdx", "public/assets/img/thumbnail/netty-oom.png"],
      updatedAt: "2026-11-29T04:49:11Z",
    });
    expect(toPublishPr({ ...openPr, state: "MERGED" })).toBeNull();
    expect(toPublishPr({ ...openPr, baseRefName: "develop" })).toBeNull();
    expect(toPublishPr({ ...openPr, isCrossRepository: true })).toBeNull();
    expect(toPublishPr({ ...openPr, headRefName: "perf/tag-category" })).toBeNull();
  });

  it("목록에서 발행 PR 이 아닌 것은 걸러낸다", () => {
    const run = vi.fn<CommandRunner>(() => JSON.stringify([openPr, { ...openPr, number: 59, headRefName: "fix/admin" }]));
    const prs = listOpenPublishPrs("/repo", run);

    expect(prs.map((p) => p.number)).toEqual([58]);
    const [command, args] = run.mock.calls[0];
    expect(command).toBe("gh");
    expect(args).toEqual(expect.arrayContaining(["pr", "list", "--state", "open", "--base", "main"]));
  });
});

describe("PR 번호로 대상 PR 확인", () => {
  it("열린 발행 PR 이면 GitHub 에서 다시 읽은 브랜치를 돌려준다", () => {
    const run = vi.fn<CommandRunner>(() => JSON.stringify(openPr));
    expect(getOpenPublishPr("/repo", "58", run).branch).toBe("publish/2026-11-29-netty-oom-044911");
    expect(run.mock.calls[0][1].slice(0, 3)).toEqual(["pr", "view", "58"]);
  });

  it("번호가 올바르지 않으면 gh 를 부르지 않고 거절한다", () => {
    const run = vi.fn<CommandRunner>();
    for (const value of [undefined, "abc", 0, -1, 1.5, "58; rm -rf /"]) {
      expect(() => getOpenPublishPr("/repo", value, run)).toThrow(PublishPrError);
    }
    expect(run).not.toHaveBeenCalled();
  });

  it("머지됐거나 발행 PR 이 아니면 409 로 거절한다", () => {
    const run = vi.fn<CommandRunner>(() => JSON.stringify({ ...openPr, state: "MERGED" }));
    try {
      getOpenPublishPr("/repo", 58, run);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(PublishPrError);
      expect((err as PublishPrError).status).toBe(409);
    }
  });

  it("PR 을 찾지 못하면 404", () => {
    const run = vi.fn<CommandRunner>(() => {
      throw new Error("no pull requests found");
    });
    expect(() => getOpenPublishPr("/repo", 404, run)).toThrow(expect.objectContaining({ status: 404 }));
  });
});

describe("글 ↔ PR 매칭", () => {
  it("한국어 · 영어 · 썸네일 중 하나라도 바꾸는 PR 을 찾는다", () => {
    const prs = [
      pr({ number: 1, files: ["content/posts/a.mdx"] }),
      pr({ number: 2, files: ["content/posts/b-en.mdx"] }),
    ];
    expect(findPrForPaths(prs, ["content/posts/a.mdx", undefined])?.number).toBe(1);
    expect(findPrForPaths(prs, ["content/posts/b.mdx", "content/posts/b-en.mdx"])?.number).toBe(2);
    expect(findPrForPaths(prs, ["content/posts/c.mdx"])).toBeUndefined();
  });

  it("여러 PR 에 걸려 있으면 가장 최근에 바뀐 PR", () => {
    const prs = [
      pr({ number: 1, files: ["content/posts/a.mdx"], updatedAt: "2026-11-01T00:00:00Z" }),
      pr({ number: 2, files: ["content/posts/a.mdx"], updatedAt: "2026-11-20T00:00:00Z" }),
    ];
    expect(findPrForPaths(prs, ["content/posts/a.mdx"])?.number).toBe(2);
  });
});

it("PR 브랜치는 refspec 을 적어 원격 추적 브랜치로 가져온다", () => {
  const run = vi.fn<CommandRunner>(() => "");
  fetchPublishBranch("/repo", "publish/2026-11-29-a-000000", run);
  expect(run).toHaveBeenCalledWith(
    "git",
    ["fetch", "origin", "+refs/heads/publish/2026-11-29-a-000000:refs/remotes/origin/publish/2026-11-29-a-000000"],
    "/repo"
  );
  expect(() => fetchPublishBranch("/repo", "main", run)).toThrow(PublishPrError);
});
