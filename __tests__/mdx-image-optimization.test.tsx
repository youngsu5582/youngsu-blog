import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/mdx/image-zoom", () => ({
  ImageZoom: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { mdxComponents } from "@/lib/mdx-components";

const Img = mdxComponents.img as (props: { src?: string; alt?: string }) => React.ReactElement;

describe("MDX 본문 이미지 최적화", () => {
  it("외부 이미지는 Vercel 이미지 변환을 거치지 않고 원본 URL 을 그대로 쓴다", () => {
    const { container } = render(<Img src="https://i.imgur.com/abc.png" alt="스크린샷" />);
    const img = container.querySelector("img")!;

    expect(img.getAttribute("src")).toBe("https://i.imgur.com/abc.png");
    expect(img.getAttribute("srcset")).toBeNull();
  });

  it("로컬 이미지는 계속 Next 이미지 최적화를 쓴다", () => {
    const { container } = render(<Img src="/assets/img/example.png" alt="로컬" />);

    expect(container.querySelector("img")!.getAttribute("src")).toContain("/_next/image");
  });
});
