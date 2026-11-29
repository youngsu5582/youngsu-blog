# Plan: 발행 PR 이어서 고치기 + 워크벤치 어디서든
Created: 2026-11-29
Status: active

## 결정 (2026-11-29, 사용자 "ㅇㅇ")
- 정본은 Admin checkout. PR 브랜치에는 추가 커밋만(force 없음), 머지 때 squash. 'PR 에서 가져오기' 로 반대 방향을 맞춘다.
- PR 제목 · 본문 수정 포함. 리뷰를 PR 코멘트로 남기는 기능은 넣지 않음.
- 추가 요구: 워크벤치 기능을 언제/어디서든 → 편집 · 작성 화면에 패널, AI 라우트가 편집 중 내용을 받는다.

## Progress
- [x] 현재 발행 흐름 · Workbench 연동 · 열린 PR(#58) 구조 파악
- [x] 서버: lib/publish-pr.ts + GET /api/admin/publish/prs + pr-update 모드 + PR 제목·본문 수정 + PR 에서 가져오기
- [x] 화면: PR 배지 · 기존 PR 모드(자동 선택) · 새 PR 경고 · PR 올린 뒤 목록 유지 · 열린 발행 PR 카드
- [x] AI 라우트 4개가 편집 중 내용(frontmatter + content)을 받는다 (lib/admin-ai-source.ts)
- [x] WorkbenchPanel — /admin/edit · /admin/write 에 붙임
- [x] vitest 666 통과 (Node 22.22), next build 통과, 실제 gh 로 PR 목록 · 조회 · 머지된 PR 거절 확인
- [ ] 운영 Admin(홈서버)에서 실제 PR 에 '기존 PR 에 커밋' 한 번 해 보기 — gh 권한 · 브라우저 화면 확인
- [ ] (후속 후보) 발행 화면의 AI 핸들러 4개를 WorkbenchPanel 로 합치기

## Resume Point
코드 · 테스트 · build 완료. 남은 것은 운영 Admin 에서 #58 같은 열린 PR 로 실제 확인.

## Files
- plan.md — 처음 설계안 (A안)
