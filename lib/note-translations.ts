export type NoteLanguage = "ko" | "en";

/** The smallest note shape needed to safely pair translated notes. */
export interface NoteTranslationInput {
  slug: string;
  lang?: NoteLanguage;
  title?: string;
  date?: string;
  [key: string]: unknown;
}

export interface NoteTranslationGroup<T extends NoteTranslationInput = NoteTranslationInput> {
  note: T;
  translations: Partial<Record<NoteLanguage, T>>;
}

function urlSlug(slug: string) {
  return slug.replace(/^notes\//, "");
}

/** Remove only the conventional English suffix used by translated notes. */
export function getBaseNoteSlug(slug: string) {
  return urlSlug(slug).replace(/-en$/, "");
}

function languageOf(note: NoteTranslationInput): NoteLanguage {
  // Velite supplies the schema default (`ko`) for notes without frontmatter lang.
  return note.lang ?? "ko";
}

/**
 * Pair notes only when one declared Korean and one declared English note share
 * the same base slug. A missing or same-language counterpart stays standalone.
 */
export function getNoteTranslationGroups<T extends NoteTranslationInput>(
  notes: T[],
): NoteTranslationGroup<T>[] {
  const byBase = new Map<string, T[]>();
  for (const note of notes) {
    const base = getBaseNoteSlug(note.slug);
    byBase.set(base, [...(byBase.get(base) ?? []), note]);
  }

  const groups: NoteTranslationGroup<T>[] = [];
  for (const candidates of byBase.values()) {
    const ko = candidates.find((candidate) => languageOf(candidate) === "ko");
    const en = candidates.find((candidate) => languageOf(candidate) === "en");
    const paired = ko && en ? new Set([ko, en]) : new Set<T>();

    if (ko && en) {
      groups.push({ note: ko, translations: { ko, en } });
    }

    for (const candidate of candidates) {
      if (paired.has(candidate)) continue;
      const lang = languageOf(candidate);
      groups.push({ note: candidate, translations: { [lang]: candidate } });
    }
  }

  return groups.sort((a, b) => {
    const dateDiff = new Date(b.note.date ?? 0).getTime() - new Date(a.note.date ?? 0).getTime();
    return dateDiff !== 0 ? dateDiff : a.note.slug.localeCompare(b.note.slug);
  });
}

export function getNoteForLanguage<T extends NoteTranslationInput>(
  group: NoteTranslationGroup<T>,
  lang: NoteLanguage,
) {
  return group.translations[lang] ?? group.note;
}
