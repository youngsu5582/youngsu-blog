# 개발 가이드

## 기술 스택

| 영역 | 기술 |
|------|------|
| Framework | Next.js 16.1 (App Router, Turbopack) |
| Language | TypeScript |
| Styling | Tailwind CSS v4 + shadcn/ui v4 |
| Content | MDX (Velite) |
| Code Highlight | Shiki (rehype-pretty-code) |
| Search | Fuse.js (클라이언트) |
| Comments | Giscus (GitHub Discussions) |
| Map | Leaflet + react-leaflet |
| Theme | Sora (空) v2 — Glassmorphism Sky 테마 |
| Test | Vitest (347 tests) |
| Deploy | Vercel |

## 프로젝트 구조

```
youngsu-blog/
├── app/                    # Next.js App Router 페이지
│   ├── posts/              # 포스트 목록 + 상세
│   ├── articles/           # 아티클 목록 + 상세
│   ├── library/            # 서재 (책/영화/라이프)
│   ├── notes/              # 학습 노트 (제텔카스텐)
│   ├── categories/         # 카테고리 (계층형)
│   ├── tags/               # 태그 클라우드
│   ├── archives/           # 연도별 타임라인
│   ├── about/              # 소개
│   ├── activities/         # 활동
│   ├── admin/              # 백오피스 (dev 전용)
│   └── api/admin/          # 관리 API
├── components/             # React 컴포넌트
│   ├── layout/             # 사이드바, 탑바, 푸터
│   ├── post/               # 포스트 카드, 헤더, TOC, 네비게이션
│   ├── search/             # 검색 다이얼로그
│   ├── notes/              # 학습 노트 뷰
│   ├── library/            # 서재 카드/그리드
│   ├── mdx/                # MDX 렌더러
│   ├── admin/              # 백오피스 컴포넌트
│   ├── common/             # 테마 토글, 언어 전환, 댓글, 스크롤탑
│   └── ui/                 # shadcn/ui 기본 컴포넌트
├── content/                # 콘텐츠 (MDX)
│   ├── posts/              # 블로그 포스트 (ko/en)
│   ├── articles/           # 장문 아티클
│   ├── library/            # 독서/영화/라이프 리뷰
│   └── notes/              # 학습 메모
├── config/                 # 설정 파일
│   ├── site.ts             # 사이트 기본 정보
│   ├── navigation.ts       # 네비게이션 메뉴
│   ├── search.ts           # 검색 설정
│   └── theme.ts            # 테마 설정
├── lib/                    # 유틸리티
│   ├── content.ts          # 콘텐츠 조회 함수
│   ├── search.ts           # 검색 인덱스
│   ├── mdx-components.tsx  # MDX 커스텀 컴포넌트
│   └── i18n.ts             # 다국어
├── styles/themes/          # 테마 CSS
│   ├── sora.css            # 현재 테마 (空 하늘)
│   └── _template.css       # 새 테마 템플릿
├── scripts/                # CLI 도구
│   ├── migrate-posts.ts    # Jekyll → MDX 마이그레이션
│   ├── new-post.ts         # 새 포스트 생성
│   ├── translate-post.ts   # 번역
│   └── validate-content.ts # 콘텐츠 검증
├── public/assets/          # 정적 에셋 (이미지, PDF 등)
├── velite.config.ts        # Velite 콘텐츠 파이프라인 설정
├── next.config.ts          # Next.js 설정
└── .github/workflows/      # CI/CD
```

## CI/CD

GitHub Actions가 모든 PR/push에서 자동 실행:

1. **콘텐츠 검증** — `validate-content.ts` (frontmatter, 코드 블록, 이미지 경로)
2. **Velite 빌드** — MDX → 콘텐츠 데이터 생성
3. **테스트** — Vitest
4. **빌드** — Next.js 프로덕션 빌드

Vercel이 main 브랜치 push 시 자동 프로덕션 배포. PR에는 프리뷰 URL 자동 생성.

## AI 작업 컨텍스트

새 AI 세션/다른 계정과 sync할 때는 아래 문서를 먼저 읽힙니다.

1. `README.md`
2. `docs/development.md`
3. `AGENTS.md`
4. `CONTEXT.md`
5. `docs/AI_SYNC.md`

민감한 `.env.local`, API 키, 비공개 초안/회사 세부정보는 다른 계정에 넘기지 않습니다.

## 시작하기

### 사전 요구사항

- Node.js 22+
- pnpm 10+

### 설치

```bash
git clone https://github.com/youngsu5582/youngsu-blog.git
cd youngsu-blog
pnpm install
```

### 개발 서버

```bash
pnpm dev              # http://localhost:3000
pnpm dev --port 3001  # 포트 지정
```

### 빌드

```bash
pnpm build    # 프로덕션 빌드
pnpm start    # 빌드된 서버 실행
```

## 환경 변수

`.env.local` 파일 생성:

```bash
# Admin AI 기능의 기본 경로 (선택 — 없으면 아래 키의 프로바이더를 쓴다)
WORKBENCH_BASE_URL=https://workbench.youngsu5582.today
WORKBENCH_API_KEY=pawb_...     # 워크벤치 콘솔에서 블로그용 서비스의 키를 발급

# AI 기능 (선택 — 없으면 해당 기능 비활성화)
OPENAI_API_KEY=sk-...          # AI 메타데이터 제안, 번역
GEMINI_API_KEY=AIza...         # AI 메타데이터 제안, 썸네일 생성
GOOGLE_API_KEY=AIza...         # Google Translate 번역
```

> AI API 키가 없어도 블로그의 모든 기본 기능은 정상 작동합니다.

## Admin AI 와 워크벤치

Admin 의 메타데이터 제안 · 발행 전 리뷰 · 영어 번역 · 썸네일은 [워크벤치](https://github.com/youngsu5582/personal-ai-workbench)(내 AI 작업 서버)의 템플릿으로 부른다.
워크벤치가 설정돼 있으면 프로바이더 · 썸네일 모델 목록의 맨 앞에 `Workbench` 가 오고, 없으면 기존 프로바이더가 그대로 쓰인다.

```
Admin 버튼 → 블로그 API 라우트 ──(서비스 키)──▶ 워크벤치  POST /api/templates/{uuid}/jobs  {variables}
                                   ◀── 작업 uuid
화면이 몇 초마다 → /api/admin/workbench/jobs/{uuid} ──▶ 워크벤치  GET /api/jobs/{uuid}
                                   ◀── 끝나면 기능마다 기존과 같은 모양의 응답 → 제안 diff · 번역 저장 · 썸네일 저장
```

- 키는 블로그 서버에만 있고 브라우저로 나가지 않는다. 요청을 수 분씩 붙잡지 않으므로 긴 번역 · 이미지 생성도 응답 시간 제한에 끊기지 않는다.
- 템플릿은 한 번 만든 뒤 **워크벤치 콘솔에서 고친다**. 프롬프트 · 모델 · 크기를 바꿔도 블로그를 다시 배포할 필요가 없다.
  `lib/workbench-templates.ts` 는 처음 정의이고, `pnpm workbench:sync` 는 이름으로 찾아 **없는 템플릿만** 만든다(`--dry-run` 으로 미리 본다).
  콘솔에서 고친 것을 버리고 정의로 되돌리려면 `pnpm workbench:sync --overwrite` 를 쓴다.
- 콘솔에서 고칠 때 **템플릿 이름과 변수 이름은 그대로 둔다**. 블로그는 이름으로 템플릿을 찾고, 변수가 다르면 워크벤치가 거절한다.
  처음 정의의 변수와 라우트가 보내는 변수는 `__tests__/workbench-templates.test.ts` 가 대조한다.
- 비용 · 실패 사유 · 결과물은 워크벤치 콘솔의 작업 내역과 사용량에 남는다.

처음 붙일 때:

1. 워크벤치 콘솔에서 블로그용 서비스를 만들고 그 서비스의 키를 발급한다.
2. Admin 이 도는 환경에 `WORKBENCH_BASE_URL` · `WORKBENCH_API_KEY` 를 넣는다.
3. 같은 값으로 `pnpm workbench:sync` 를 한 번 실행한다 — 템플릿이 키의 서비스에 만들어진다.
4. Admin 을 다시 띄우고, 설정 화면에서 두 값이 설정됨으로 보이는지 확인한다.

### 어디서 부르나

- `/admin/publish` — 발행 목록의 글. PR 에 올린 글도 목록에 남아 계속 부를 수 있다.
- `/admin/edit` · `/admin/write` — 편집 화면 위의 **워크벤치 AI** 패널(`components/admin/workbench-panel.tsx`).
  저장된 파일이 아니라 **지금 편집 중인 내용**을 보낸다. 그래서 저장 전 새 글, 공개된 글, PR 에 올라간 글 어디서든 된다.
  영어 번역 저장만은 한국어 글이 한 번 저장돼 있어야 한다(번역 파일을 그 옆에 만든다).
- `/admin/translate` · `/admin/thumbnail` — 한 기능만 쓰는 화면.

AI 라우트는 `filePath` 만 오면 파일을, `frontmatter` · `content` 가 같이 오면 그 내용을 읽는다(`lib/admin-ai-source.ts`). 경로는 어느 쪽이든 `content/` 아래만 받는다.

## 발행 PR 이어서 고치기

발행 화면에서 PR 을 만든 뒤에도 같은 PR 에 계속 커밋한다. 새 PR 을 또 만들지 않는다.

```
편집 · 워크벤치로 고침 ─▶ Admin checkout 파일 ─▶ 발행 화면 '기존 PR 에 커밋'
                                                   └▶ origin/publish/* 위 임시 worktree 에 복사 · 커밋 ─▶ push HEAD:refs/heads/publish/*
GitHub 웹 · 다른 곳에서 고친 PR ─▶ '열린 발행 PR' 카드의 'PR 에서 가져오기' ─▶ Admin checkout 파일을 PR 버전으로 덮어씀
```

- 글 목록에 `PR #번호` 배지가 붙는다. 그 글을 고르면 발행 방식이 **기존 PR 에 커밋**으로 바뀌고 그 PR 이 골라진다.
- 화면은 PR 번호만 보낸다. 서버가 `gh pr view` 로 다시 읽어 **열려 있고 · base 가 main 이고 · 같은 저장소의 `publish/*` 브랜치**일 때만 푸시한다.
- force push 는 하지 않는다. 그 사이 PR 브랜치가 바뀌었으면 한 번 rebase 해 다시 푸시하고, 그래도 안 되면 실패로 알린다 → 'PR 에서 가져오기' 로 맞춘 뒤 다시 한다.
- **PR 쪽 변경 감지**: Admin 이 PR 을 만들거나 · 커밋을 더하거나 · PR 에서 가져올 때 그 시점 PR 파일의 blob 을 기준선으로 남긴다(`.git/admin-publish-pr-baselines.json`, 커밋되지 않음). 다음 커밋 때 PR 의 파일이 기준선과 다르면(=GitHub 웹 등에서 고침) 푸시하지 않고 409 와 파일 목록을 돌려준다. 화면에서 'PR 의 수정을 덮어쓰고 커밋' 을 누르면 그 파일들만 덮어써도 된다고 보내 다시 커밋한다. 덮어쓰지 않으려면 'PR 에서 가져오기' 로 맞춘 뒤 다시 고친다.
  - 기준선이 없는 PR(이 기능 전에 만든 PR · 기록 삭제)은 Admin checkout 의 HEAD 파일과 비교한다. PR 이 건드리지 않은 글 · 새 글은 그대로 통과하고, PR 이 바꾼 글은 확인을 받는다.
  - `config/content-redirects.json` 은 PR 쪽 내용과 합쳐 다시 쓰므로 검사하지 않는다.
- PR 과 달라진 게 없으면 빈 커밋을 만들지 않는다. 커밋은 머지 때 squash 로 합친다.
- '열린 발행 PR' 카드에서 PR 제목 · 본문을 고칠 수 있다(`gh pr edit`).
- 관련 코드: `lib/publish-pr.ts`, `lib/publish-pr-baseline.ts`, `app/api/admin/publish/route.ts`(`mode: "pr-update"`), `app/api/admin/publish/prs/**`.
- 글 slug 에는 `/` 를 쓸 수 없다. 공개 라우트(`/posts/[slug]` 등)가 한 단계 주소만 만들기 때문에, Admin 은 하위 폴더 글을 만들지 않는다(`buildContentFilePath`). 직접 만든 하위 폴더 글은 이동 · 발행 단계에서도 막는다.

## 콘텐츠 관리

### 새 포스트 작성

```bash
# CLI로 생성
pnpm blog:new "포스트 제목"
pnpm blog:new "포스트 제목" --category 프로그래밍 --tags "java,spring"

# 또는 content/posts/ 에 직접 .mdx 파일 생성
```

### Frontmatter 스키마

```yaml
---
title: 포스트 제목           # 필수
date: 2026-03-19             # 필수 (YYYY-MM-DD)
description: "한줄 요약"     # 선택
categories:                  # 선택 (첫번째가 부모 카테고리)
  - 프로그래밍
  - 클린코드
tags:                        # 선택
  - java
  - spring
image: /assets/img/thumb.png # 선택 (썸네일)
author: 이영수               # 기본값: 이영수
lang: ko                     # 기본값: ko (en으로 영어 포스트)
draft: true                  # true면 발행 안 됨
toc: true                    # 기본값: true (목차 표시)
comments: true               # 기본값: true (댓글 표시)
---
```

### 컬렉션별 위치

| 컬렉션 | 경로 | 추가 필드 | 설명 |
|--------|------|-----------|------|
| 포스트 | `content/posts/*.mdx` | — | 기술 블로그 글 |
| 아티클 | `content/articles/*.mdx` | `moc`, `status`, `subTopic` | 장문 기술 문서 |
| 서재 | `content/library/*.mdx` | `mediaType` (book/movie/life), `rating` | 리뷰 |
| 노트 | `content/notes/*.mdx` | — (title도 선택) | 짧은 학습 메모 |

### 학습 노트

부담 없이 짧은 메모를 작성:

```yaml
---
title: HashMap vs ConcurrentHashMap  # 선택 — 없으면 파일명 사용
date: 2026-03-18
tags:
  - java
---

여기에 짧은 내용 작성...
```

3가지 뷰 모드: 메모 리스트 / 카드 그리드 / 타임라인

### 다국어 (ko/en)

- 한국어: `content/posts/my-post.mdx`
- 영어: `content/posts/my-post-en.mdx` (같은 slug + `-en` 접미사)
- 포스트 목록에서 KO/EN 토글로 전환
- 검색도 현재 언어 기반 필터링

### 파일명 규칙

- **영문 kebab-case만 사용**: `my-post-title.mdx`
- 한글 파일명은 URL 인코딩 이슈로 404 발생 가능
- permalink에서 slug 추출: `/posts/my-slug/` → `my-slug.mdx`

## CLI 도구

```bash
pnpm blog:new "제목"          # 새 포스트 스캐폴딩
pnpm blog:validate            # 콘텐츠 검증 (frontmatter, 코드블록 페어링)
pnpm blog:migrate             # Jekyll → MDX 전체 마이그레이션
pnpm blog:migrate --limit 10  # 10개만 마이그레이션
pnpm blog:translate <file>    # Google Translate 기반 번역
```

## 테마 시스템

테마는 CSS 변수 + 컴포넌트 클래스로 분리되어 있어 교체가 간편합니다.

### 테마 교체 방법

1. `styles/themes/_template.css` 복사 → `styles/themes/my-theme.css`
2. CSS 변수 (`:root`, `.dark`) + `.theme-*` 컴포넌트 스타일 구현
3. `app/globals.css`에서 import 한 줄 변경:

```css
/* 이 한 줄만 바꾸면 전체 테마 교체 */
@import "../styles/themes/sora.css";
→ @import "../styles/themes/my-theme.css";
```

### 테마 컴포넌트 클래스

| 클래스 | 용도 |
|--------|------|
| `.theme-sidebar` | 사이드바 배경 (그라디언트 등) |
| `.theme-avatar-ring` | 프로필 아바타 테두리 장식 |
| `.theme-nav-active` | 네비게이션 활성 항목 스타일 |
| `.theme-card` | 포스트 카드 기본/호버 |
| `.theme-heading::after` | 페이지 제목 아래 장식 라인 |
| `.theme-tag` | 태그 필 스타일 |
| `.theme-category` | 카테고리 뱃지 |
| `.theme-gradient-text` | 그라디언트 텍스트 (히어로 등) |
| `.theme-timeline-dot` | 타임라인 도트 |
| `.theme-divider` | 구분선 |
| `.theme-footer` | 푸터 배경 |

## 백오피스 (Admin)

개발 환경(`pnpm dev`)에서만 접근 가능한 관리 페이지.
프로덕션 배포 시 자동 비활성화.

| 페이지 | 기능 |
|--------|------|
| `/admin` | 대시보드 — 포스트 현황, SEO 점검, 이미지 업로드 |
| `/admin/publish` | 발행 — 메타데이터 편집 + AI 제안 + PR 생성/기존 PR 에 커밋/직접 커밋 + 다중 선택 + 열린 발행 PR 관리 |
| `/admin/write` | 간편 작성기 — 마크다운 에디터 + 미리보기 + 자동 저장 + 다중 드래프트 + 워크벤치 AI |
| `/admin/edit` | 콘텐츠 편집 — 검색 + slug 변경 + 컬렉션 이동 + 워크벤치 AI |
| `/admin/preview` | 미리보기 — iframe 기반 콘텐츠 미리보기 |
| `/admin/activities` | 활동 관리 — CRUD + 다국어 + 좌표 + 이미지 업로드 |
| `/admin/bulk-edit` | 일괄 수정 — 여러 포스트 태그/카테고리 변경 |
| `/admin/obsidian` | 옵시디언 — vault에서 .md 파일 가져오기 |
| `/admin/settings` | 설정 — API 키 상태, Git 정보 |
| `/admin/thumbnail` | 썸네일 생성 — AI 모델로 생성 (API 키 필요) |
| `/admin/translate` | 번역 — AI 번역 (API 키 필요) |

## 설정 파일 가이드

### `config/site.ts` — 사이트 기본 정보

```typescript
export const siteConfig = {
  name: "블로그 이름",
  description: "블로그 설명",
  url: "https://your-domain.com",
  author: {
    name: "이름",
    email: "email@example.com",
    github: "https://github.com/username",
  },
  giscus: {
    repo: "username/repo",          // GitHub Discussions 활성화된 레포
    repoId: "R_...",                // giscus.app 에서 확인
    category: "Post",
    categoryId: "DIC_...",          // giscus.app 에서 확인
  },
  analytics: {
    googleAnalyticsId: "G-XXXXXXXXXX",
  },
};
```

### `config/navigation.ts` — 사이드바 메뉴

```typescript
export const navigation = [
  { name: "홈", href: "/", icon: Home },
  { name: "포스트", href: "/posts", icon: FileText, description: "기술 아티클" },
  // 추가/삭제/순서변경 자유
];
```

### `velite.config.ts` — 콘텐츠 파이프라인

새 컬렉션 추가:
1. `defineCollection`으로 스키마 정의
2. `collections` 객체에 추가
3. `lib/content.ts`에 조회 함수 추가
4. `app/` 아래 라우트 페이지 생성

### `next.config.ts` — 외부 이미지 도메인

새 외부 이미지 소스 사용 시:

```typescript
images: {
  remotePatterns: [
    { hostname: "new-image-host.com" },
  ],
},
```

## 포스트 UX 기능

| 기능 | 설명 |
|------|------|
| 읽기 진행률 바 | 상단 고정, 스크롤 연동 |
| 목차 (TOC) | 우측 사이드바, 스크롤 추적 하이라이트 |
| 이전/다음 네비게이션 | 포스트 하단 카드 |
| 관련 포스트 추천 | 수동(frontmatter related) + 자동(카테고리 기반) |
| 시리즈 연재 | frontmatter series → 접이식 시리즈 네비게이션 |
| 소셜 공유 | Twitter, LinkedIn, 링크 복사 |
| GitHub 수정 링크 | 포스트 하단 GitHub edit 링크 |
| Giscus 댓글 | GitHub Discussions 기반 |
| 맨 위로 버튼 | 우측 하단 플로팅 |
| 코드 복사 버튼 | 코드 블록 hover 시 복사 아이콘 |
| 이미지 줌 | 이미지 클릭 시 풀스크린 오버레이 |
| 앵커 링크 | 헤딩 hover 시 # 아이콘 |
| 코드 하이라이팅 | Shiki (라이트/다크 테마 + 언어 라벨) |
| OG 이미지 | 포스트별 자동 생성 (하늘색 카드) |
| 키보드 단축키 | / 검색, ⌘K 검색 |
