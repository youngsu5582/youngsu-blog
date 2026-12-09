import { describe, expect, it } from "vitest";
import NotesPage from "@/app/notes/page";
import { NotesView } from "@/components/notes/notes-view";

type ElementLike = { type?: unknown; props?: { children?: unknown; [key: string]: unknown } };

function findNotesViewProps(node: unknown): Record<string, unknown> | undefined {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findNotesViewProps(child);
      if (found) return found;
    }
    return undefined;
  }
  const element = node as ElementLike;
  if (element.type === NotesView) return element.props;
  return findNotesViewProps(element.props?.children);
}

describe("NotesPage translations", () => {
  // 회귀: 표시 목록에서 빠진 영어 노트를 찾지 못해 EN 버튼이 사라졌었다
  it("한·영 노트 쌍은 목록 대표 노트에 두 언어 본문을 모두 실어 보낸다", async () => {
    const props = findNotesViewProps(await NotesPage({ searchParams: Promise.resolve({}) }));
    const notes = props?.notes as Array<{ slug: string; translations?: Record<string, { slug: string }> }>;
    const kafkaSend = notes.find((note) => note.slug === "kafka-producer-send");

    expect(notes.some((note) => note.slug === "kafka-producer-send-en")).toBe(false);
    expect(kafkaSend?.translations?.ko?.slug).toBe("kafka-producer-send");
    expect(kafkaSend?.translations?.en?.slug).toBe("kafka-producer-send-en");
  });

  it("lang=en 이면 노트 화면에 영어를 기본 언어로 넘긴다", async () => {
    const english = findNotesViewProps(
      await NotesPage({ searchParams: Promise.resolve({ lang: "en" }) }),
    );
    const korean = findNotesViewProps(await NotesPage({ searchParams: Promise.resolve({}) }));

    expect(english?.lang).toBe("en");
    expect(korean?.lang).toBe("ko");
  });
});
