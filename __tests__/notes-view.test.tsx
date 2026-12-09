import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/common/animate-in", () => ({
  AnimateIn: ({ children, ...props }: { children: React.ReactNode }) => (
    <div {...props}>{children}</div>
  ),
}));
vi.mock("@/components/mdx/mdx-content", () => ({
  MDXContent: ({ code }: { code: string }) => <div data-testid="note-body">{code}</div>,
}));

import { NotesView } from "@/components/notes/notes-view";

const notes = [
  {
    slug: "kafka-send",
    title: "카프카 send",
    date: "2026-01-01",
    categories: [],
    tags: [],
    body: "한국어 본문",
    readingTime: 1,
    translations: {
      ko: {
        slug: "kafka-send",
        title: "카프카 send",
        body: "한국어 본문",
        categories: [],
        tags: [],
        date: "2026-01-01",
        readingTime: 1,
      },
      en: {
        slug: "kafka-send-en",
        title: "Kafka send",
        body: "English body",
        categories: [],
        tags: [],
        date: "2026-01-01",
        readingTime: 1,
      },
    },
  },
];

describe("NotesView inline translations", () => {
  it.each(["list", "card", "timeline"])(
    "switches the expanded %s view without navigating",
    (view) => {
      render(<NotesView notes={notes as never} tags={[]} />);
      fireEvent.click(
        screen.getByRole("button", {
          name: view === "list" ? "리스트" : view === "card" ? "카드" : "타임라인",
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "카프카 send" }));

      expect(screen.getByTestId("note-body").textContent).toContain("한국어 본문");
      fireEvent.click(screen.getByRole("button", { name: "English" }));

      expect(screen.getByTestId("note-body").textContent).toContain("English body");
      expect(screen.queryByRole("link", { name: "EN" })).toBeNull();
    },
  );

  it("페이지 언어가 en 이면 번역본이 있는 노트를 영어로 보여 주고, 노트별로 다시 바꿀 수 있다", () => {
    render(<NotesView notes={notes as never} tags={[]} lang="en" />);
    fireEvent.click(screen.getByRole("button", { name: "Kafka send" }));

    expect(screen.getByTestId("note-body").textContent).toContain("English body");
    fireEvent.click(screen.getByRole("button", { name: "한국어" }));

    expect(screen.getByTestId("note-body").textContent).toContain("한국어 본문");
  });
});
