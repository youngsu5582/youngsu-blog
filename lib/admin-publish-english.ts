/** 한글 글과 묶어 발행할 때 영어 글이 한글 글을 따라갈 수 있는 값 */
const SHARED_FIELDS = ["categories", "tags", "image"] as const;

type Frontmatter = Record<string, unknown>;

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * 한글 글과 묶어 발행할 때 영어 글 frontmatter 에 덮어쓸 값.
 *
 * 영어 글의 값이 발행 전 한글 글과 같았으면 함께 쓰던 값이므로 한글 글의 새 값을 따른다.
 * 다르면 영어 글에서 따로 고친 값(번역한 태그 등)이므로 그대로 둔다.
 * 썸네일은 영어 글에 비어 있으면 한글 글 것을 채운다.
 *
 * @param koBefore 작업 폴더의 한글 글 — 발행 화면에서 고치기 전
 * @param enCurrent 작업 폴더의 영어 글
 * @param koNext 발행 화면이 보낸 한글 글 frontmatter
 */
export function englishFrontmatterUpdate(koBefore: Frontmatter, enCurrent: Frontmatter, koNext: Frontmatter): Frontmatter {
  const update: Frontmatter = {};
  for (const field of SHARED_FIELDS) {
    const shared = sameValue(enCurrent[field], koBefore[field]);
    const missingImage = field === "image" && !enCurrent.image;
    if (shared || missingImage) update[field] = koNext[field];
  }
  return update;
}
