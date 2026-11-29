import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WorkbenchPanel, type WorkbenchPanelProps } from "@/components/admin/workbench-panel";

const respond = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

let fetchMock: ReturnType<typeof vi.fn>;
let routes: Record<string, (init?: RequestInit) => Promise<Response>>;

const bodyOf = (url: string, nth = 0) => {
  const call = fetchMock.mock.calls.filter(([u]) => u === url)[nth];
  return JSON.parse(String(call?.[1]?.body));
};

function renderPanel(overrides: Partial<WorkbenchPanelProps> = {}) {
  const props: WorkbenchPanelProps = {
    collection: "posts",
    filePath: "content/posts/pr-post.mdx",
    slug: "pr-post",
    frontmatter: { title: "PR 글", description: "", categories: ["Blog"], tags: ["admin"] },
    body: "아직 저장 안 한 본문",
    onApplyMetadata: vi.fn(),
    onThumbnailSaved: vi.fn(),
    ...overrides,
  };
  render(<WorkbenchPanel {...props} />);
  return props;
}

beforeEach(() => {
  localStorage.clear();
  routes = {
    "/api/admin/ai/providers": () => respond({ providers: [{ id: "workbench", label: "Workbench", available: true, type: "api" }] }),
    "/api/admin/thumbnail/models": () => respond({ models: [{ id: "workbench", displayName: "Workbench · gpt-image" }] }),
  };
  fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const handler = routes[String(input)];
    return handler ? handler(init) : respond({});
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("워크벤치 패널", () => {
  it("저장된 파일이 아니라 지금 편집 중인 내용으로 제안을 받고, 확인한 뒤 적용한다", async () => {
    routes["/api/admin/ai/suggest"] = () =>
      respond({ success: true, model: "workbench · gpt", suggestion: { description: "AI 설명", categories: ["Blog", "AI"], tags: ["admin", "ai"] } });
    const props = renderPanel();

    await screen.findByRole("option", { name: "Workbench" });
    fireEvent.click(screen.getByRole("button", { name: /메타데이터 제안/ }));

    const diff = await screen.findByRole("region", { name: "워크벤치 제안 diff" });
    expect(bodyOf("/api/admin/ai/suggest")).toMatchObject({
      provider: "workbench",
      filePath: "content/posts/pr-post.mdx",
      collection: "posts",
      content: "아직 저장 안 한 본문",
      frontmatter: { title: "PR 글" },
    });
    expect(within(diff).getByText("설명: (비어 있음) → AI 설명")).toBeTruthy();
    expect(props.onApplyMetadata).not.toHaveBeenCalled();

    fireEvent.click(within(diff).getByRole("button", { name: "제안 적용" }));
    expect(props.onApplyMetadata).toHaveBeenCalledWith({ description: "AI 설명", categories: ["Blog", "AI"], tags: ["admin", "ai"] });
  });

  it("워크벤치 작업은 끝날 때까지 기다린 뒤 리뷰를 보여준다", async () => {
    routes["/api/admin/ai/review"] = () => respond({ success: true, workbench: { jobUuid: "job-r", feature: "review" } });
    routes["/api/admin/workbench/jobs/job-r?feature=review"] = () =>
      respond({ success: true, provider: "workbench · terra", review: "## 종합 평가\n- 최종 판단: 발행" });
    renderPanel();

    await screen.findByRole("option", { name: "Workbench" });
    fireEvent.click(screen.getByRole("button", { name: /발행 전 리뷰/ }));

    expect(await screen.findByText("종합 평가", undefined, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText("리뷰 (workbench · terra)")).toBeTruthy();
  }, 10_000);

  it("저장 전 새 글은 번역을 막고, 저장된 글은 번역해 덮어쓰기를 확인받고 저장한다", async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    routes["/api/admin/translate"] = () =>
      respond({ success: true, provider: "workbench", translation: { title: "PR post", description: "d", categories: [], tags: [], content: "Body" } });
    let saves = 0;
    routes["/api/admin/translate/save"] = () =>
      ++saves === 1
        ? respond({ success: false, requiresOverwrite: true, error: "이미 있음" }, 409)
        : respond({ success: true, filePath: "content/posts/pr-post-en.mdx" });

    const { unmount } = render(
      <WorkbenchPanel collection="posts" filePath={null} slug="new-post" frontmatter={{}} body="" onApplyMetadata={vi.fn()} onThumbnailSaved={vi.fn()} />
    );
    await screen.findByRole("option", { name: "Workbench" });
    expect((screen.getByRole("button", { name: /영어 번역/ }) as HTMLButtonElement).disabled).toBe(true);
    unmount();

    renderPanel();
    await screen.findByRole("option", { name: "Workbench" });
    fireEvent.click(screen.getByRole("button", { name: /영어 번역/ }));
    fireEvent.click(await screen.findByRole("button", { name: "영어 파일로 저장" }));

    expect(await screen.findByText("영어 번역을 저장했습니다: content/posts/pr-post-en.mdx")).toBeTruthy();
    expect(confirm).toHaveBeenCalled();
    expect(bodyOf("/api/admin/translate/save", 1)).toMatchObject({ originalPath: "content/posts/pr-post.mdx", overwrite: true, title: "PR post" });
  });

  it("썸네일을 만들면 저장하고 공개 주소를 편집 화면에 돌려준다", async () => {
    routes["/api/admin/thumbnail"] = () => respond({ success: true, base64: "iVBORw0KGgo=", mime: "image/png", method: "workbench" });
    routes["/api/admin/thumbnail/save"] = () => respond({ success: true, filePath: "/assets/img/thumbnail/pr-post.png", updatedFiles: [] });
    const props = renderPanel();

    await screen.findByRole("option", { name: "Workbench · gpt-image" });
    fireEvent.click(screen.getByRole("button", { name: /썸네일/ }));

    expect(await screen.findByText("썸네일을 저장했습니다: /assets/img/thumbnail/pr-post.png")).toBeTruthy();
    expect(props.onThumbnailSaved).toHaveBeenCalledWith("/assets/img/thumbnail/pr-post.png");
    expect(bodyOf("/api/admin/thumbnail")).toMatchObject({ model: "workbench", content: "아직 저장 안 한 본문" });
    expect(bodyOf("/api/admin/thumbnail/save")).toMatchObject({ filename: "pr-post", originalPath: "content/posts/pr-post.mdx" });
  });
});
