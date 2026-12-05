import { describe, expect, it } from "vitest";

import {
  getNoteTranslationGroups,
  getNoteForLanguage,
  type NoteTranslationInput,
} from "@/lib/note-translations";

const note = (slug: string, lang: "ko" | "en", title = slug): NoteTranslationInput => ({
  slug: `notes/${slug}`,
  lang,
  title,
  date: "2026-01-01T00:00:00.000Z",
});

describe("note translation grouping", () => {
  it("groups a Korean note and its English note into one entry", () => {
    const [group] = getNoteTranslationGroups([
      note("kafka-send", "ko", "카프카 send"),
      note("kafka-send-en", "en", "Kafka send"),
    ]);

    expect(group.note.title).toBe("카프카 send");
    expect(group.translations).toEqual({
      ko: expect.objectContaining({ slug: "notes/kafka-send" }),
      en: expect.objectContaining({ slug: "notes/kafka-send-en" }),
    });
  });

  it("keeps standalone notes and unpaired English slugs as separate entries", () => {
    const groups = getNoteTranslationGroups([note("standalone", "ko"), note("only-en-en", "en")]);

    expect(groups).toHaveLength(2);
    expect(groups.map(({ note: item }) => item.slug)).toEqual([
      "notes/only-en-en",
      "notes/standalone",
    ]);
  });

  it("does not pair two notes unless their declared languages are opposite", () => {
    const groups = getNoteTranslationGroups([note("same-slug", "ko"), note("same-slug-en", "ko")]);

    expect(groups).toHaveLength(2);
  });

  it("selects the requested language while falling back to the only available translation", () => {
    const groups = getNoteTranslationGroups([note("only-en-en", "en")]);

    expect(getNoteForLanguage(groups[0], "en")?.slug).toBe("notes/only-en-en");
    expect(getNoteForLanguage(groups[0], "ko")?.slug).toBe("notes/only-en-en");
  });
});
