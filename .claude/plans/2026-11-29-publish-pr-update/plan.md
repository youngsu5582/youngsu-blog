# 발행 PR 이어서 고치기 — 설계안

## 지금 구조 (2026-11-29 코드 기준)
- 발행 목록 = Admin checkout(`BLOG_REPO_ROOT`)의 `git status content/` 결과 (`app/api/admin/posts/route.ts`).
- 발행 = checkout 파일을 `origin/main` 기준 임시 worktree 로 복사 → `publish/<날짜>-<slug>-<시각>` 브랜치 커밋 → PR 생성 (`app/api/admin/publish/route.ts`).
- PR 을 만든 뒤 화면은 그 글을 목록에서 지운다. 새로고침하면 checkout 은 그대로라 다시 나타나고, 다시 발행하면 **새 브랜치 + 새 PR** 이 생긴다 → 기존 PR 에 이어 붙일 길이 없다.
- Workbench 기능(제안·리뷰·번역·썸네일)은 checkout 파일을 읽고, 결과 파일(번역·썸네일)을 checkout 에 저장한 뒤 발행 때 같이 커밋된다.

## 제안 (A안: checkout 이 정본, PR 브랜치에 추가 커밋)
1. `lib/publish-pr.ts` (신규)
   - 열린 발행 PR 목록: `gh pr list --state open --base main --json number,title,url,headRefName,files,isCrossRepository` → `publish/` 브랜치 + 같은 repo 만.
   - 글 경로 ↔ PR 매칭 (ko / en / 썸네일 경로).
   - 대상 PR 검증: 클라이언트가 보낸 `prNumber` 로 서버가 다시 조회해 OPEN · base main · head `publish/*` 인지 확인. 브랜치 이름을 클라이언트에서 받지 않는다.
2. `GET /api/admin/publish/prs` (신규) — 열린 발행 PR 목록.
3. `POST /api/admin/publish` 에 `mode: "pr-update"` + `prNumber` 추가
   - `fetch origin <head>` → `worktree add --detach origin/<head>` → 기존 `prepareFiles` 재사용 → 변경 없으면 커밋 없이 "변경 없음" 응답.
   - `push origin HEAD:refs/heads/<head>` — **force 없음**. 거절되면 direct 모드처럼 fetch + rebase 1회 재시도, 그래도 안 되면 409.
4. 발행 화면
   - 글 목록에 `PR #58` 배지.
   - 발행 방식 3개: 직접 커밋 / 새 PR / **기존 PR 에 커밋** (PR 선택, 선택한 글이 PR 에 걸려 있으면 자동 선택).
   - 이미 PR 이 열린 글로 "새 PR" 을 고르면 경고.
   - PR 생성·추가 커밋 뒤 글을 목록에서 지우지 않고 PR 배지를 단 채 남긴다 → Workbench 기능을 계속 쓰고 결과를 그 PR 에 다시 커밋.
5. (질문 결과에 따라) PR 제목·본문 수정 `gh pr edit`, "PR 에서 가져오기", 리뷰를 PR 코멘트로.

## 테스트
- `__tests__/admin-publish-route-safety.test.ts`: pr-update 가 force push 를 안 쓰고 `publish/` 브랜치에만 푸시하는지.
- `lib/publish-pr` 단위 테스트: PR 목록 파싱 · 글↔PR 매칭 · 검증 실패 케이스 (exec 주입).
- `__tests__/admin-publish-page.test.tsx`: 배지 · 기존 PR 모드 · 성공 후 목록 유지.

## 범위 밖 (이번에 안 함)
- PR 머지 후 checkout 정리(머지된 글이 목록에 계속 남는 기존 문제).
- PR 브랜치를 직접 여는 별도 편집기(B안).
