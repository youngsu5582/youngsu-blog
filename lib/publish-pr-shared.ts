/**
 * 발행 PR 정보 중 브라우저에서도 쓰는 부분. `lib/publish-pr.ts` 는 child_process 를 쓰므로 화면에서 가져오지 않는다.
 */

export interface PublishPr {
  number: number;
  title: string;
  body: string;
  url: string;
  branch: string;
  files: string[];
  updatedAt: string;
}

/** 글(한국어 · 영어 · 썸네일) 경로 중 하나라도 바꾸는 열린 발행 PR. 여러 개면 가장 최근에 바뀐 PR. */
export function findPrForPaths(prs: PublishPr[], paths: Array<string | null | undefined>): PublishPr | undefined {
  const wanted = new Set(paths.filter((p): p is string => Boolean(p)));
  return prs
    .filter((pr) => pr.files.some((file) => wanted.has(file)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}
