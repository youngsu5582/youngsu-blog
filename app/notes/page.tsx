import {
  getNotesForDisplay,
  getAllNoteTags,
  getUrlSlug,
  getNoteTranslationGroup,
  type Note,
} from "@/lib/content";
import { NotesView } from "@/components/notes/notes-view";

export const metadata = {
  title: "학습 노트",
  description: "간단한 학습 기록과 메모",
};

export default function NotesPage() {
  const notes = getNotesForDisplay();
  const tags = getAllNoteTags();

  // 표시 목록에는 그룹 대표(한국어)만 남으므로, 번역본은 노트 자체에서 직렬화한다.
  const serializeNote = (note: Note) => ({
    slug: getUrlSlug(note.slug),
    title: note.title || getUrlSlug(note.slug),
    date: note.date,
    categories: note.categories,
    tags: note.tags,
    body: note.body,
    readingTime: note.metadata.readingTime,
    references: (note as any).references || [],
  });
  const serialized = notes.map((note: Note) => ({
    ...serializeNote(note),
    translations: Object.fromEntries(
      Object.entries(getNoteTranslationGroup(note)?.translations ?? {})
        .filter(([, translation]) => translation)
        .map(([lang, translation]) => [lang, serializeNote(translation!)]),
    ),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight theme-heading">학습 노트</h1>
        <p className="text-muted-foreground mt-3 text-sm">
          {notes.length}개의 메모 · 부담 없이 기록하는 학습 조각들
        </p>
      </div>

      <NotesView notes={serialized} tags={tags} />
    </div>
  );
}
