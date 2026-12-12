import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PublishPage from "@/app/admin/publish/page";

const posts = [
  {
    filePath: "content/posts/new-post.mdx",
    filename: "new-post.mdx",
    gitStatus: "new",
    collection: "posts",
    title: "새 글",
    description: "",
    categories: ["Blog"],
    tags: ["admin"],
    image: undefined,
    hasEnVersion: false,
  },
  {
    filePath: "content/posts/translated-post.mdx",
    filename: "translated-post.mdx",
    gitStatus: "modified",
    collection: "posts",
    title: "번역 있는 글",
    description: "설명",
    categories: ["Blog"],
    tags: ["admin"],
    image: "/assets/img/thumbnail/translated-post.png",
    hasEnVersion: true,
    enFilePath: "content/posts/translated-post-en.mdx",
  },
];

const openPr = {
  number: 58,
  title: "docs: '번역 있는 글' 발행",
  body: "- 번역 있는 글",
  url: "https://github.com/owner/repo/pull/58",
  branch: "publish/2026-11-29-translated-post-044911",
  files: ["content/posts/translated-post.mdx", "public/assets/img/thumbnail/translated-post.png"],
  updatedAt: "2026-11-29T04:49:11Z",
};

describe("Admin publish page", () => {
  let publishResponse: Response | null;
  let openPrs: unknown[];

  beforeEach(() => {
    localStorage.clear();
    publishResponse = null;
    openPrs = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url === "/api/admin/posts") {
          return Promise.resolve(new Response(JSON.stringify({ posts, categories: ["Blog"], tags: ["admin"] }), { status: 200 }));
        }
        if (url.startsWith("/api/admin/edit?file=")) {
          return Promise.resolve(new Response(JSON.stringify({ frontmatter: { title: "새 글", categories: ["Blog"], tags: ["admin"] }, body: "본문" }), { status: 200 }));
        }
        if (url === "/api/admin/edit" && init?.method === "POST") {
          return Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 }));
        }

        if (url === "/api/admin/ai/providers") {
          return Promise.resolve(new Response(JSON.stringify({
            providers: [{ id: "test-ai", label: "테스트 AI", available: true, type: "api" }]
          }), { status: 200 }));
        }

        if (url === "/api/admin/ai/suggest" && init?.method === "POST") {
          return Promise.resolve(new Response(JSON.stringify({
            success: true,
            model: "test-ai-model",
            suggestion: {
              description: "AI 설명",
              categories: ["Blog", "AI"],
              tags: ["admin", "ai-tag"]
            }
          }), { status: 200 }));
        }

        if (url === "/api/admin/ai/review" && init?.method === "POST") {
          return Promise.resolve(new Response(JSON.stringify({
            success: true,
            provider: "test-ai",
            review: "## ✅ 발행 전 체크리스트\n- 제목/description/tags/categories 적절\n\n## ⭐ 종합 평가\n- 4/5\n- 최종 판단: 보완 후 발행"
          }), { status: 200 }));
        }

        if (url === "/api/admin/translate" && init?.method === "POST") {
          return Promise.resolve(new Response(JSON.stringify({
            success: true,
            translation: {
              title: "Translated title",
              description: "Translated description",
              categories: ["Blog"],
              tags: ["admin"],
              content: "Translated content"
            }
          }), { status: 200 }));
        }

        if (url === "/api/admin/translate/save" && init?.method === "POST") {
          // 실제 저장 라우트와 같은 모양 — 성공하면 영어 파일의 저장소 경로를 filePath 로 준다.
          return Promise.resolve(new Response(JSON.stringify({
            success: true,
            filePath: "content/posts/translated-post-en.mdx",
            existed: true
          }), { status: 200 }));
        }

        if (url === "/api/admin/thumbnail/models") {
          return Promise.resolve(new Response(JSON.stringify({ models: [] }), { status: 200 }));
        }

        if (url === "/api/admin/publish/prs") {
          return Promise.resolve(new Response(JSON.stringify({ success: true, prs: openPrs }), { status: 200 }));
        }

        if (url === "/api/admin/publish" && init?.method === "POST") {
          return Promise.resolve(publishResponse || new Response(JSON.stringify({}), { status: 200 }));
        }

        return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("직접 커밋 모드에서는 main 반영 위험과 자동 푸시 위험을 계속 보여준다", async () => {
    render(<PublishPage />);

    fireEvent.click(await screen.findByRole("button", { name: /새 글/ }));

    expect(screen.getByText("자동 푸시 시 main에 바로 반영")).toBeTruthy();
    expect(screen.getByText("최신 origin/main과 동기화한 뒤 푸시하며, 동시 변경이 있으면 강제 푸시하지 않고 실패 이유를 보여줘요.")).toBeTruthy();
  });

  it("최종 확인에서 발행 방식, 자동 푸시, 미충족 품질 체크를 다시 보여준다", async () => {
    render(<PublishPage />);

    fireEvent.click(await screen.findByRole("button", { name: /새 글/ }));
    fireEvent.click(screen.getByLabelText("발행 후 자동 푸시"));
    fireEvent.click(screen.getByRole("button", { name: /발행하기/ }));

    expect(await screen.findByText("실행 예정: 최신 origin/main 기준 커밋 후 origin/main으로 푸시")).toBeTruthy();
    expect(screen.getByText("경고 2개: 썸네일 URL이 비어 있음, 설명(description)이 비어 있음")).toBeTruthy();
  });

  it("AI 제안을 바로 덮어쓰지 않고 diff 확인 후 적용한다", async () => {
    render(<PublishPage />);

    fireEvent.click(await screen.findByRole("button", { name: /새 글/ }));
    fireEvent.click(screen.getByRole("button", { name: "AI 도움받기" }));

    expect(await screen.findByRole("region", { name: "AI 제안 diff" })).toBeTruthy();
    expect(screen.getByText("설명: (비어 있음) → AI 설명")).toBeTruthy();
    expect(screen.getByText("카테고리: Blog → Blog, AI")).toBeTruthy();
    expect(screen.getByText("태그: admin → admin, ai-tag")).toBeTruthy();
    expect(screen.queryByDisplayValue("AI 설명")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "제안 적용" }));

    expect(await screen.findByDisplayValue("AI 설명")).toBeTruthy();
    expect(screen.getByText("ai-tag")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.click(screen.getByRole("button", { name: /새 글/ }));
    expect(screen.getByDisplayValue("AI 설명")).toBeTruthy();
  });

  it("AI 제안의 새 태그와 목록에 없어 뺀 카테고리를 diff 에서 알린다", async () => {
    const base = fetch as unknown as (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/admin/ai/suggest" && init?.method === "POST") {
        return Promise.resolve(new Response(JSON.stringify({
          success: true,
          model: "test-ai-model",
          suggestion: { categories: ["백엔드"], tags: ["java", "graalvm-native"], newTags: ["graalvm-native"], droppedCategories: ["동시성"] },
        }), { status: 200 }));
      }
      return base(input, init);
    }));

    render(<PublishPage />);
    fireEvent.click(await screen.findByRole("button", { name: /새 글/ }));
    fireEvent.click(screen.getByRole("button", { name: "AI 도움받기" }));

    expect(await screen.findByText("새 태그 graalvm-native")).toBeTruthy();
    expect(screen.queryByText("새 태그 java")).toBeNull();
    expect(screen.getByText("카테고리 목록에 없어 뺀 제안: 동시성")).toBeTruthy();
  });

  it("AI 리뷰 결과를 점수와 최종 판단 요약으로 보여준다", async () => {
    render(<PublishPage />);

    fireEvent.click(await screen.findByRole("button", { name: /새 글/ }));
    fireEvent.click(screen.getByRole("button", { name: "AI 리뷰" }));

    const summary = await screen.findByRole("region", { name: "AI 리뷰 발행 판단 요약" });
    expect(summary).toBeTruthy();
    expect(within(summary).getByText("리뷰 점수 4/5")).toBeTruthy();
    expect(within(summary).getByText("최종 판단: 보완 후 발행")).toBeTruthy();
    expect(within(summary).getByText("체크리스트 포함")).toBeTruthy();
  });

  it("기존 번역본 재번역은 덮어쓰기 확인 후 overwrite 플래그를 보낸다", async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);

    render(<PublishPage />);

    fireEvent.click(await screen.findByRole("button", { name: /번역 있는 글/ }));
    fireEvent.click(screen.getByRole("button", { name: "재번역" }));

    await screen.findByText("번역 완료!");
    expect(confirm).toHaveBeenCalledWith("이미 영어 번역본이 있습니다. 재번역하면 기존 번역본을 덮어씁니다. 계속할까요?");
    const saveCall = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => url === "/api/admin/translate/save");
    expect(JSON.parse(String(saveCall?.[1]?.body)).overwrite).toBe(true);
  });

  it("워크벤치로 만든 썸네일은 저장된 주소로 frontmatter 를 채우고 발행 커밋에 넣는다", async () => {
    const base = fetch as unknown as (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    const respond = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/admin/thumbnail/models") {
        return respond({ models: [{ id: "workbench", displayName: "Workbench · gpt-image-2", description: "" }] });
      }
      if (url === "/api/admin/thumbnail" && init?.method === "POST") {
        return respond({ success: true, workbench: { jobUuid: "job-t", feature: "thumbnail" } });
      }
      if (url === "/api/admin/workbench/jobs/job-t?feature=thumbnail") {
        return respond({ success: true, base64: "iVBORw0KGgo=", mime: "image/png", prompt: "", method: "workbench · gpt-image-2" });
      }
      if (url === "/api/admin/thumbnail/save" && init?.method === "POST") {
        // 실제 저장 라우트와 같은 모양 — 공개 주소를 filePath 로 준다.
        return respond({ success: true, filePath: "/assets/img/thumbnail/new-post.png", existed: false, frontmatterUpdated: true, updatedFiles: [] });
      }
      return base(input, init);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<PublishPage />);
    fireEvent.click(await screen.findByRole("button", { name: /새 글/ }));
    fireEvent.click(await screen.findByRole("button", { name: "생성하기" }));

    expect(await screen.findByText("썸네일 생성 완료!", undefined, { timeout: 5000 })).toBeTruthy();
    expect((screen.getByPlaceholderText("https://... 또는 /assets/img/...") as HTMLInputElement).value)
      .toBe("/assets/img/thumbnail/new-post.png");

    fireEvent.click(screen.getByRole("button", { name: /발행하기/ }));
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    await vi.waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === "/api/admin/publish")).toBe(true));
    const publishCall = fetchMock.mock.calls.find(([url]) => url === "/api/admin/publish");
    const body = JSON.parse(String(publishCall?.[1]?.body));
    expect(body.posts[0].frontmatter.image).toBe("/assets/img/thumbnail/new-post.png");
    expect(body.posts[0].generatedFiles).toContain("public/assets/img/thumbnail/new-post.png");
  }, 10_000);

  it("품질 보완 필요 필터로 설명/썸네일 누락 글만 볼 수 있다", async () => {
    render(<PublishPage />);

    expect(await screen.findByRole("button", { name: /새 글/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /번역 있는 글/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "품질 보완 필요 (1)" }));

    expect(screen.getByRole("button", { name: /새 글/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /번역 있는 글/ })).toBeNull();
    expect(screen.getByText("경고 2개")).toBeTruthy();
  });

  it("발행 전 dry-run 요약으로 실행 방식과 커밋 대상을 보여준다", async () => {
    render(<PublishPage />);

    fireEvent.click(await screen.findByRole("button", { name: /새 글/ }));

    expect(await screen.findByRole("region", { name: "발행 dry-run 요약" })).toBeTruthy();
    expect(screen.getByText("실행 방식: 최신 origin/main 기준 로컬 publish 브랜치에 커밋 (푸시 없음)")).toBeTruthy();
    expect(screen.getByText("선택한 포스트 1개")).toBeTruthy();
    expect(screen.getByText("커밋 대상: content/posts/new-post.mdx")).toBeTruthy();
  });

  it("발행 요약은 영어 번역 선택에 따라 실제 대상 파일을 표시한다", async () => {
    render(<PublishPage />);
    fireEvent.click(await screen.findByRole("button", { name: /번역 있는 글/ }));
    const summary = screen.getByRole("region", { name: "발행 dry-run 요약" });
    expect(within(summary).getByText("영어 번역: content/posts/translated-post-en.mdx")).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/영어 번역 포함/));
    expect(within(summary).queryByText("영어 번역: content/posts/translated-post-en.mdx")).toBeNull();
  });

  it("push 실패를 성공으로 표시하지 않고 선택한 포스트를 유지한다", async () => {
    publishResponse = new Response(JSON.stringify({
      success: false,
      phase: "push",
      error: "커밋은 생성됐지만 origin/main 푸시에 실패했습니다.\nnon-fast-forward",
      hash: "abc1234",
      pushed: false,
    }), { status: 409 });

    render(<PublishPage />);

    fireEvent.click(await screen.findByRole("button", { name: /새 글/ }));
    fireEvent.click(screen.getByLabelText("발행 후 자동 푸시"));
    fireEvent.click(screen.getByRole("button", { name: /발행하기/ }));
    fireEvent.click(screen.getByRole("button", { name: "확인" }));

    expect(await screen.findByText(/커밋은 생성됐지만 origin\/main 푸시에 실패했습니다/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /새 글/ })).toBeTruthy();
  });
  it("열린 PR 이 없으면 '기존 PR 에 커밋' 을 고를 수 없다", async () => {
    render(<PublishPage />);
    fireEvent.click(await screen.findByRole("button", { name: /새 글/ }));

    expect((screen.getByRole("button", { name: /기존 PR 에 커밋/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("region", { name: "열린 발행 PR" })).toBeNull();
  });

  it("이미 PR 에 올라간 글은 배지를 달고, 고르면 그 PR 에 커밋하는 방식이 기본이 된다", async () => {
    openPrs = [openPr];
    publishResponse = new Response(JSON.stringify({
      success: true, mode: "pr-update", changed: true, hash: "def5678", prNumber: 58, prUrl: openPr.url, branch: openPr.branch, files: [],
    }), { status: 200 });

    render(<PublishPage />);

    expect(await screen.findByText("PR #58")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /번역 있는 글/ }));

    expect((screen.getByLabelText("커밋을 더할 PR") as HTMLSelectElement).value).toBe("58");
    expect(screen.getByText("실행 방식: 열린 PR #58 브랜치에 커밋을 더해 푸시 (force 없음)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /PR #58 에 커밋/ }));
    fireEvent.click(screen.getByRole("button", { name: "확인" }));

    expect(await screen.findByText(/PR #58 에 커밋을 더했습니다 \(def5678\)/)).toBeTruthy();
    const publishCall = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => url === "/api/admin/publish");
    const body = JSON.parse(String(publishCall?.[1]?.body));
    expect(body).toMatchObject({ mode: "pr-update", prNumber: 58 });
    // PR 에 올린 글은 목록에 남아 계속 고칠 수 있다.
    expect(screen.getByRole("button", { name: /번역 있는 글/ })).toBeTruthy();
  });

  it("PR 이 열린 글로 새 PR 을 고르면 경고한다", async () => {
    openPrs = [openPr];
    render(<PublishPage />);

    fireEvent.click(await screen.findByRole("button", { name: /번역 있는 글/ }));
    fireEvent.click(screen.getByRole("button", { name: /PR 생성/ }));

    expect(screen.getByText(/선택한 글이 이미 열린 PR #58 에 올라가 있습니다/)).toBeTruthy();
  });

  it("PR 에서 가져오기는 덮어쓰기를 확인받은 뒤 부른다", async () => {
    openPrs = [openPr];
    const base = fetch as unknown as (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/admin/publish/prs/58/pull" && init?.method === "POST") {
        return Promise.resolve(new Response(JSON.stringify({
          success: true, prNumber: 58, written: ["content/posts/translated-post.mdx"], unchanged: [], skipped: [],
        }), { status: 200 }));
      }
      return base(input, init);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<PublishPage />);
    const panel = await screen.findByRole("region", { name: "열린 발행 PR" });
    fireEvent.click(within(panel).getByRole("button", { name: /PR 에서 가져오기/ }));

    expect(fetchMock.mock.calls.some(([url]) => url === "/api/admin/publish/prs/58/pull")).toBe(false);
    expect(within(panel).getByRole("alert").textContent).toContain("PR #58 의 내용으로 덮어씁니다");

    fireEvent.click(within(panel).getByRole("button", { name: /덮어쓰고 가져오기/ }));
    expect(await screen.findByText("PR #58 에서 가져옴 — 1개 덮어씀")).toBeTruthy();
  });
});
