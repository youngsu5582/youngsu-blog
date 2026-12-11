# 글을 고친 뒤 어디에 남는가

2026-12-12 기준. 발행 기준 브랜치인 `main@481bfe2`와 개발 작업본 `bowfin@6969b7b`를 구분했다. 조사 범위는 작성, 편집, 가져오기, 분류, AI, 미리보기, 발행과 공개 URL까지의 저작 흐름이다.

## 두 글에서 실제로 확인한 값

두 글 모두 원격 main의 `content/posts/`에 한국어·영어 파일이 있다. 같은 이름의 Note 파일은 없다. 스크린샷의 빈 입력란과 현재 커밋의 상태는 다음처럼 다르다.

| 글 | 한국어 파일 | 영어 파일 |
|---|---|---|
| Thread Pool, Connection Pool | 설명 있음 · 백엔드 · `thread-pool`, `connection-pool`, `tomcat`, `spring` | 설명 없음 · 카테고리 0개 · 태그 0개 |
| EventLoop | 설명 있음 · 자바 · `java`, `네트워크`, `async`, `event-loop` | 설명 없음 · 카테고리 0개 · 태그 0개 |

한국어 발행본에는 분류가 살아 있다. 화면을 열었던 시점의 Admin 작업 파일, 브라우저 입력값, 영어 파일 생성 순서는 커밋에 기록되지 않는다. 아래 재현은 같은 증상이 생기는 경로를 확인한 결과다. [Thread Pool 커밋](https://github.com/youngsu5582/youngsu-blog/commit/54781e5) · [EventLoop 커밋](https://github.com/youngsu5582/youngsu-blog/commit/481bfe2)

## 화면에서 말하는 ‘저장’의 실제 목적지

| 누른 동작 | 실제로 바뀌는 곳 | 다음 화면에서 만나는 결과 |
|---|---|---|
| 작성·편집의 자동 저장 | 현재 브라우저의 로컬 저장소. 작성 초안과 편집 초안은 별도 키를 쓴다 | 같은 브라우저의 해당 화면에서 복원한다. 발행 목록과 다른 기기는 이 값을 읽지 않는다 |
| 작성의 저장하기 | Admin 작업 폴더에 새 파일 생성 | 같은 자리에서 내용을 더 고쳐 다시 저장하면 같은 파일이 이미 있다는 오류가 난다 |
| 편집의 저장 | Admin 작업 폴더의 기존 파일 | 발행 시점에 복사할 원본이 된다 |
| 발행의 AI 제안 적용·수동 분류 수정 | 현재 페이지에서 선택한 글의 메모리 상태 | 선택 해제·재진입 시 파일에서 읽었던 초기값으로 돌아간다 |
| 발행의 번역·썸네일 생성 | 번역 파일 또는 이미지가 즉시 기록된다. 썸네일은 기존 한·영 파일의 이미지 주소도 갱신할 수 있다 | 발행을 취소해도 이미 쓴 파일은 남는다 |
| 직접 커밋·PR 생성 | 원격 main에서 만든 임시 작업 트리(worktree)에 원본을 복사하고 발행 폼 값을 합친다 | 커밋에만 들어간 분류는 Admin 원본에 반영되지 않는다. 자동 푸시를 껐으면 로컬 브랜치까지만 간다 |

main에는 작성·편집의 AI 진입점이 없다. bowfin에는 공용 AI 패널과 기존 발행 PR에 추가 커밋하는 기능이 있다. 이 패널은 편집 중 본문을 읽지만 발행 화면은 여전히 별도로 동작한다. 두 화면이 같은 제안이나 적용 이력을 다시 여는 기능은 없다. [main 발행 화면](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/publish/page.tsx#L287) · [작성·편집 패널 추가 커밋](https://github.com/youngsu5582/youngsu-blog/commit/acd75dc)

## 먼저 고쳐야 할 데이터 문제

| 발견 | 사용자에게 생기는 일 | 확인 근거 |
|---|---|---|
| **제안 적용과 저장이 분리됨** | 적용 직후에는 새 태그가 보인다. 체크를 풀었다 다시 고르거나 페이지를 다시 열면 사라진다. 발행까지 성공해도 다음 편집은 예전 Admin 원본으로 시작할 수 있다 | main 화면에서 선택 해제·재진입 재현. 임시 Git에서 발행 커밋의 카테고리는 `Backend`, Admin 파일은 `[]` 확인. [적용](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/publish/page.tsx#L374) · [커밋 준비](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/publish/route.ts#L70) |
| **Post → Note 이동이 공개 결과까지 이어지지 않음** | 편집은 현재 파일 하나를 옮긴다. 미저장 수정은 이동 요청에 없고, 번역은 옛 폴더에 남는다. 발행은 기존 Post 삭제를 커밋에 싣지 않는다. 이미 발행한 글에는 Post와 Note가 동시에 남을 수 있다 | main 이동·발행 API로 기존 Post와 새 Note가 커밋에 공존하는 것 확인. Kafka 노트에서는 실제로 옛 한·영 Post를 삭제하고 URL 전환을 별도 커밋했다. [이동](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/edit/route.ts#L131) · [Kafka 수정 사례](https://github.com/youngsu5582/youngsu-blog/commit/78b5586) |
| **번역 포함 체크와 실제 파일 목록이 어긋남** | 발행 화면에서 만든 번역은 생성 파일 목록에도 들어간다. ‘영어 번역 포함’을 풀어도 이 경로로 영어 파일이 커밋된다. 체크하면 한글 분류를 영어에 쓴 뒤 생성 파일을 다시 복사해 그 값을 덮을 수 있다 | 생성 번역이 있는 합성 글에서 체크 해제 후 한·영 모두 커밋됨. 체크한 경우에도 커밋의 한국어 태그는 1개, 영어는 0개로 재현. [생성 파일 등록](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/publish/page.tsx#L525) · [복사 순서](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/publish/route.ts#L86) |
| **대상 누락도 묶음 발행 성공이 될 수 있음** | 목록은 `.md`와 `.mdx`를 모두 받는다. 편집·발행은 slug로 `.mdx` 경로를 재구성한다. 찾지 못한 글을 건너뛰고 다른 한 건만 커밋해도 화면은 선택한 글 전체를 목록에서 뺀다 | 일반 글과 `.md` Note를 함께 보낸 임시 저장소에서 성공 응답과 Note 누락 확인. [경로 생성](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/lib/admin-content-paths.ts#L26) · [누락 처리](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/publish/route.ts#L177) |
| **메타데이터를 다시 쓰는 과정에서 타입이 바뀜** | 제목이나 태그 하나를 고쳐도 전체 메타데이터를 다시 쓴다. 구조화된 참고문헌의 제목·URL이 사라지고, 유효한 문자열 태그가 불리언이나 객체로 바뀔 수 있다 | 실제 직렬화 함수에 참고문헌 1개와 문자열 태그 `true`, `a: b`를 넣고 다시 읽어 확인. 일괄 수정에도 같은 문자열 조립 방식이 있다. [공통 저장](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/lib/frontmatter.ts#L8) · [일괄 수정](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/bulk-edit/route.ts#L6) |
| **본문 이미지 업로드 중 쓴 문장이 되돌아갈 수 있음** | 붙여넣기·드롭 시점의 본문을 보관했다가 업로드 완료 후 그 본문에 이미지를 삽입한다. 그 사이 계속 타이핑한 글이 교체된다. 로컬 저장 방식을 쓸 때는 새 본문 이미지가 발행 파일 목록에서도 빠질 수 있다 | 코드 추적. 서버는 명시된 생성 파일과 썸네일을 수집하며 본문 이미지 경로를 수집하지 않는다. [본문 삽입](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/components/admin/image-upload-handler.ts#L89) · [발행 파일 수집](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/publish/route.ts#L101) |
| **같은 글을 두 곳에서 고치면 마지막 저장이 앞선 수정을 덮을 수 있음** | 편집 저장은 파일 전체를 교체하며 읽었을 때의 버전을 확인하지 않는다. 발행도 최신 main 위에 Admin 파일 전체를 복사한다. 푸시 충돌 방지는 이미 복사 시점에 덮인 문장을 찾아주지 못한다 | 코드 추적. [전체 파일 저장](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/edit/route.ts#L35) · [발행 원본 복사](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/publish/route.ts#L47) |

## 작성자가 반복해서 판단하거나 다시 해야 하는 일

| 구간 | 지금 보이는 동작과 영향 |
|---|---|
| 작성과 임시 저장 | 기본 유형은 Post다. 본문부터 쓰고 제목·slug가 없으면 자동 저장 함수가 반환한다. 작성 초안은 컬렉션 구분 없이 slug 또는 제목으로 매칭하고 최대 10개를 보관한다. 같은 slug의 Post와 Note 초안이 서로 대체될 수 있다. 첫 파일 저장 뒤의 수정은 편집 화면에서 같은 글을 다시 찾아야 한다. [작성 초안](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/write/page.tsx#L284) · [기존 파일 거부](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/write/route.ts#L72) |
| 편집 복원 | 편집 자동 저장은 변경 여부나 복원 대기 여부를 검사하지 않는다. 서버 버전을 연 채 기다리면 이전 초안 키가 서버 내용으로 다시 저장될 수 있다. 같은 화면의 복원 버튼은 메모리 사본을 갖지만, 복원 전 다시 나가면 이전 사본을 잃을 수 있다. 파일 조회의 오류 응답도 빈 폼처럼 처리한다. [자동 저장](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/edit/page.tsx#L183) · [파일 열기](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/edit/page.tsx#L314) |
| 카테고리·태그 입력 | 새 단어는 Enter나 후보 클릭 때 칩으로 확정된다. 타이핑한 뒤 다음 필드를 클릭하면 글자가 입력칸에 보여도 저장할 배열에는 없다. 기존 칩 수정은 포커스를 잃을 때 확정되어 같은 입력창 안에서도 규칙이 다르다. [태그 입력](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/components/admin/tag-input.tsx#L133) |
| AI 적용 → 리뷰·번역 | 발행 AI는 방금 화면에서 수정한 값 대신 파일 경로를 보낸다. 설명·태그를 적용한 직후에도 리뷰와 번역은 저장된 옛 값을 읽을 수 있다. 리뷰·제안과 진행 중인 작업을 다시 열 단위도 글에 연결되어 있지 않다. [리뷰 입력](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/ai/review/route.ts#L35) · [번역 입력](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/translate/route.ts#L26) |
| 번역 발견·표시 | 번역 존재 여부를 변경된 파일끼리만, 컬렉션을 제외한 파일명으로 묶는다. 원문만 수정하면 기존 번역이 ‘없음’으로 보이고, 영어만 수정하면 발행 목록에 한 줄도 생기지 않는다. 동명 글이 다른 컬렉션에 있으면 오인할 수 있다. 영어 새 탭은 Note도 `/posts/…-en`으로 연다. [파일 짝짓기](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/posts/route.ts#L72) · [새 탭](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/publish/page.tsx#L994) |
| 번역 메타데이터 | 번역 모델에는 분류·태그의 영어 번역을 요청한다. 발행기는 한국어 분류를 영어판에 복사한다. 재번역 저장은 정해진 필드로 영어 파일 전체를 다시 만들어, 영어판에만 보완해 둔 시리즈·참고문헌 등이 빠질 수 있다. 공통 분류와 언어별 텍스트의 보존 규칙이 필요하다. [번역 지시](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/translate/route.ts#L45) · [번역 저장](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/translate/save/route.ts#L78) |
| 선택과 경고 | 목록에서 제목을 누르는 것만으로 발행 대상에도 추가된다. 오른쪽은 한 글을 편집하지만 실행 범위는 왼쪽의 모든 체크다. 경고 배지와 필터는 초기 파일 값, 오른쪽 체크리스트는 편집 중 값으로 계산한다. 같은 글의 설명을 채워도 두 숫자가 달라질 수 있다. Note에도 썸네일 등 Post와 같은 경고를 주고 Note 공개 스키마에는 이미지 필드가 없다. [목록](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/publish/page.tsx#L708) · [체크리스트](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/publish/page.tsx#L1147) · [Note 스키마](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/velite.config.ts#L86) |
| 발행 완료의 의미 | main 화면은 로컬 커밋만 만든 경우, PR을 연 경우, main에 푸시한 경우 모두 선택한 글을 목록에서 지운다. 다시 열면 Admin 작업 폴더의 Git 상태로 목록을 다시 만든다. Git 목록 조회 실패도 ‘발행할 포스트가 없습니다’로 보일 수 있다. Note의 `draft: true`는 발행기가 해제하지 않아 커밋 후에도 공개 목록에서 빠질 수 있다. [성공 처리](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/publish/page.tsx#L601) · [목록 오류](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/posts/route.ts#L33) · [공개 Note 필터](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/lib/content.ts#L291) |
| 발행 전 확인 | 한국어 원본의 MDX 본문을 검증하지만, 적용할 메타데이터와 영어 파일까지 합쳐진 최종 파일 집합을 검증하지 않는다. 본문 미리보기는 Markdown 렌더러, 별도 미리보기는 공개 경로 iframe이다. 발행 전 변경을 검토할 때 어느 버전을 보는지 표시가 필요하다. [MDX 검증](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/publish/route.ts#L177) · [본문 미리보기](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/publish/page.tsx#L38) · [공개 경로 미리보기](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/preview/page.tsx#L35) |
| 가져오기와 보조 도구 | Obsidian 가져오기는 원본의 제목·일자·설명만 읽고 분류와 태그는 빈 배열로 쓴다. ‘편집’ 링크에는 파일 경로가 있지만 편집 페이지는 이 인자로 글을 열지 않는다. 별도 번역·썸네일·일괄 수정의 선택기는 Post 디렉터리만 읽고, 태그 관리의 이름 변경은 네 컬렉션 전체에 적용된다. 같은 Note를 어느 메뉴에서 관리할 수 있는지 예측하기 어렵다. [가져오기](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/obsidian/route.ts#L81) · [Post 선택기](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/content/route.ts#L66) · [태그 관리](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/api/admin/taxonomies/route.ts#L9) |

## 권하는 화면과 구현 순서

첨부 화면에서 필요한 정보는 ‘어느 글을, 어떤 유형으로, 몇 개 발행하는가’다. 그런데 왼쪽 목록은 유형을 표시하지 않고, 오른쪽 제목은 네 개의 도구 옆에서 `Thread …`로 잘린다. 위에는 ‘2개 선택됨’이 보이지만 아래 입력값은 한 글의 값이다. 왼쪽 카드 아래에는 빈 공간이 남고, 오른쪽에서는 발행 방식이 번역 미리보기 아래로 밀린다. 현재 작업본의 줄바꿈 개선은 제목 공간을 확보하지만 선택 범위와 작업 대상은 여전히 따로 읽어야 한다. [main의 목록과 헤더](https://github.com/youngsu5582/youngsu-blog/blob/481bfe2/app/admin/publish/page.tsx#L733) · [bowfin의 레이아웃 수정](https://github.com/youngsu5582/youngsu-blog/commit/95fab61)

**1. 저장과 발행 결과를 일치시킨다.** 글 하나에 대해 편집 중인 값, 마지막 파일 저장 시각, 공개된 버전을 구분한다. AI에서 ‘적용하고 저장’을 누르면 수동 수정과 같은 저장 경로를 타고, 어디서 다시 열어도 그 값이 보이게 한다. 원본 파일의 버전을 함께 검사해 다른 탭의 변경이 있으면 차이를 보여준다. 발행 전에는 실제로 커밋할 한·영 파일, 추가·수정·삭제, 빠질 파일을 계산하고 그 결과를 그대로 실행한다. 이 단계에서 메타데이터 왕복과 번역 체크를 먼저 고친다.

**2. Post → Note를 글 한 건의 작업으로 만든다.** 콘텐츠 목록에서 여러 글을 골라 유형을 바꾸고, 글별로 한국어 원본·영어 짝·기존 URL을 확인한다. 공통 필드와 미저장 입력은 보존한다. 시리즈처럼 Note에서 표시하지 않는 필드는 어떻게 처리할지 변경 전에 보여준다. 이미 공개된 글은 옛 경로 삭제와 리디렉션을 한 변경에 포함하고, 처음 발행할 글은 새 경로로만 올린다. 이 두 사례라면 확인 화면에 ‘글 2개 · 언어 파일 4개’와 각각의 이전·새 경로가 보여야 한다.

**3. 콘텐츠 목록 → 글 편집기 → 발행 검토로 줄인다.** 제목을 누르면 글을 열고 체크박스는 일괄 작업에만 쓴다. 작성 후 첫 저장은 같은 글의 편집 상태로 이어진다. 글 헤더에 전체 제목·유형·언어·저장 상태를 두고 AI 제안·리뷰·번역·썸네일은 해당 글 안에서 연다. 뒤로 가면 목록의 필터와 보던 글을 복원한다. 발행 화면에는 선택한 버전, 언어, 파일 차이, 발행 대상만 둔다. 결과는 ‘로컬 커밋’, ‘PR 검토 중’, ‘main 반영’으로 구분하고 배포 성공은 배포 결과가 확인될 때 표시한다.

| 개선 완료를 판단할 사용자 동작 | 통과 조건 |
|---|---|
| 발행 준비에서 태그를 적용하고 뒤로 가기 → 편집 → 새로고침 | 세 화면에서 같은 태그와 마지막 저장 상태가 보인다. AI를 다시 호출할 필요가 없다 |
| 위의 두 글을 한 번에 Note로 전환 | 한·영 본문·분류 보존, 대상 충돌 시 쓰기 전 안내, 옛 공개 URL 네 개에서 각 언어의 새 글로 이동, Post 목록에 중복 없음 |
| 이미 번역된 글에서 원문만 바꾸거나 영어만 고치기 | 기존 번역을 정확히 찾고 영어 단독 수정도 발행할 수 있다. 번역 포함 해제 시 최종 파일 차이에 영어 변경이 없다 |
| 한 묶음에 없는 파일 또는 잘못된 MDX가 섞이기 | 커밋 전에 해당 글과 이유가 표시되고 나머지 선택·수정 내용이 유지된다 |
| 글 A를 저장하고 계속 쓰기, 글 B로 옮겨 갔다가 돌아오기 | 같은 파일을 다시 저장할 수 있고 다른 글의 제안·초안이 섞이지 않는다 |
| ‘로컬 커밋’ 또는 ‘PR 생성’ 후 창을 다시 열기 | 어떤 버전까지 어디에 반영됐는지와 다음 행동이 해당 글에 남는다 |

## 검증 범위

현재 작업 브랜치의 기존 테스트는 51개 파일, 667개 테스트가 통과했다. 별도로 main의 실제 화면 컴포넌트와 모의 AI 응답으로 적용 후 선택 해제·재진입을 재현했다. main의 이동·발행 API는 임시 Git 원격과 합성 파일로 실행해 커밋 트리와 Admin 파일을 각각 읽었다. 실서비스 AI 응답, 당시 브라우저 저장소, 홈서버에서 실행 중인 배포 커밋은 미확인이다. 보고서 작성만 반영했으므로 프로덕션 빌드는 생략했다.
