# 홈, 할 일과 검색 동선 점검

기준은 운영과 main `213cc940` 위에 모바일 개선안을 합친 PR #139의 `2c9d3b2`이다. [앞선 검토 기록](apple-design.md)에서 검증한 시간표·교육과정표·평가계획의 업무 기능을 유지한다.

[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/c0bde09) 스킬을 작업공간에만 설치했다. 학교 업무용 대시보드 검색 결과 중 높은 정보 밀도, 영역별 위계와 강조 색상 절제, 키보드 초점, 표준 터치 영역과 대비 지침을 선택했다. 한글 글꼴과 의미 색상은 기존 에듀플랜 토큰을 사용한다.

## 변경 전 관찰

- `/recovery-preview/mobile-access/teaching`의 검색 필터는 320px 큰 글자에서 하단 초기화와 보관 여부가 처음에 보이지 않고, 옵션을 내리면 닫기가 사라졌다.
- `MenuFinder`의 트리거는 Radix 슬롯 이름이 바뀌면서 공통 버튼 선택자가 적용되지 않았다. 1440px 상단 메뉴 찾기는 높이 32px, 학교 선택과 다른 도구는 36px였다. 한글 브랜드 글자의 대비는 2.56대 1이었다.
- 홈의 긴 주간 기간 표시는 390px에서 제어 버튼과 두 줄에 걸쳤다. 할 일 목록은 추가 버튼, 탭, 검색과 중복 제목이 목록 위에 쌓였다.

## 수정과 개발 서버 확인

- 공통 `src/components/ui/search-field.tsx`와 `use-toolbar-panel.ts`에서 선택지 영역만 스크롤하고 닫기와 초기화는 그대로 남긴다. 모바일 하단 내비게이션의 높이와 안전 영역을 뺀 공간을 사용한다. 키보드로 열면 첫 그룹에서 선택한 조건으로 이동하고 Esc는 검색 내용을 유지한다. 선택된 태그는 터치 높이를 44px로 늘렸다.
- `src/components/ui/menu-finder.tsx`는 같은 업무 분류를 반복해서 읽지 않게 묶고 방향키·Enter·Esc 도움말을 표시한다. 권한에 따른 목적지와 순서를 유지했다. `design-system.css`의 버튼 선택자는 Radix의 data-slot에 의존하지 않도록 고쳤다. `globals.css`의 한글 브랜드 글자는 테마별 보조 텍스트 색을 쓴다.
- 홈 `personal-day.tsx`에서 같은 달의 반복 표기를 생략하고 공통 WeekendToggle에 짧은 표시를 추가했다. 375px의 두 달에 걸친 주간 일정에서 도구 모음 높이는 92→44px였다. 홈 전용 규칙은 `school-operations.css`와 `home-dashboard.css`에서 수정했다.
- `my-tasks.tsx`와 `my-tasks.css`에서 공통 ToolbarGroup, SearchField, StatusText를 사용해 제목, 추가 버튼 및 검색 결과를 정리했다. 할 일이 비어 있는 계정에서는 모두 0인 마감 요약을 생략한다. 마감 필터의 선택 여부는 선과 배경색을 함께 사용한다.
- 개발 서버에서 홈 2건, 할 일 4건, 메뉴 찾기와 검색 필터 4건을 통과했다. 320×568·390×850·667×375px의 큰 글자 필터를 포함한다. 이후 추가한 키보드 열기와 태그 높이 단언은 빌드 검증에 포함한다.

## 최종 빌드와 회귀 검사

- 최초 린트에서 할 일 건수에 쓴 `aria-description` 경고 1건을 확인했다. `useId` 및 `aria-describedby`로 건수를 버튼과 연결했다. 빈 탭의 설명도 검사하도록 테스트를 추가했다. 재실행한 `npm run check`에서 마이그레이션 이력, 소스 참조, 타입 검사와 린트가 경고 없이 완료됐고 Vitest 776개, Node 검사 47개가 통과했다. `npm run build` 성공.
- `/recovery-preview/operations`의 가상 학교와 `/recovery-preview/mobile-access`의 빈 화면을 사용했다. 홈 및 할 일의 너비는 320·375·390·430·768·1024·1280·1366·1440·1920·2560px이다. 320·430·1024px에서는 다크 모드와 큰 글자를 적용했다. 320px에서 날짜가 길 때는 이동 버튼을 아래로 내리고 시간표도 교시가 더 많으면 자연스럽게 줄을 나눈다.
- 밝은 화면에서 `.brand-korean`의 흰 배경 대비가 2.56에서 6.60으로 개선됐다. 1440px에서 메뉴 찾기 높이는 32→36px로 학교 선택과 일치한다. 768px에서는 아이콘만 표시한다. `axe-core`의 명암비와 컨트롤 이름 등 일부 규칙 검사 및 시각 검토를 함께 사용했다. 320·390·1024·1440px에서 화면과 상태를 조합한 36개 표본에 11개 규칙을 적용했다. 변경 전 1440px 화면 10개에서 같은 한글 브랜드의 대비 위반이 1개씩 있었고 수정 후 해당 검사에서 위반 0건을 확인했다. 접근성 전체 인증이나 실기기 검증을 의미하지 않는다.
- Playwright WebKit에서 320×568, 390×844, 667×375px로 필터를 열고 과목 선택, 하단 메뉴와 초기화 버튼 위치, 초기화, 닫기를 확인했다. 세로 모드 두 크기에서는 할 일 추가 창을 터치로 열고 닫았다.
- 검색·필터를 변경할 때 `tests/e2e/workspace-search.spec.ts`, `shared-toolbar.spec.ts`, `staffing-responsive.spec.ts`를 확인한다. 홈과 할 일은 `home-dashboard-responsive.spec.ts`, `task-notification-ui.spec.ts`, 메뉴 찾기는 `mobile-workspace-access.spec.ts`에 회귀 검사를 추가했다. 실행별 결과는 [PR #139](https://github.com/seonu9912-afk/eduplan/pull/139)와 해당 커밋의 Main verification에서 확인할 수 있다.
- 아직 확인할 항목은 실기기 Safari와 안드로이드의 소프트 키보드 및 화면 낭독기, 실제 학교의 권한별 자료와 저장이다. 모바일 지원 범위·권한·저장 로직은 유지했고 운영 배포는 보류한다.

## 같은 데이터로 비교한 화면

왼쪽이 변경 전, 오른쪽이 변경 후다. 홈과 할 일은 검증용 페이지의 해당 영역을 잘라 비교했다.

| 화면 | 관찰한 부분 |
| --- | --- |
| [주간 일정](images/pro-week.webp) | 375px에서 두 달에 걸친 날짜와 이동 도구를 한 줄에 배치 |
| [오늘 수업](images/pro-periods.webp) | 320px 큰 글자에서 6교시 수업을 한 줄로 정렬 |
| [나의 할 일](images/pro-tasks.webp) | 390px에서 추가 버튼과 목록의 위계, 마감 필터 |
| [빈 할 일 목록](images/pro-empty.webp) | 불필요한 0건 표시 정리 |
| [검색 필터](images/pro-filters.webp) | 320px에서 닫기와 초기화 버튼을 유지한 채 옵션 스크롤 |
| [메뉴 찾기](images/pro-finder.webp) | 같은 업무의 중복 분류를 제거하고 선택과 이동 방법 표시 |
