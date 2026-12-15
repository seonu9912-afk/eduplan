# 에듀플랜 화면 검토 기록

## 기준과 재개 방법

- GitHub main `a260d191bb1db0365da46f476dd0ee2ac91041e6`과 Vercel eduplan production `dpl_6ByrsbFQJwazPDkNfMSJRomqKULs` READY 일치. main에서 분기한 `codex/eduplan-ui-review`. 운영 배포 및 병합 보류.
- Node 24, npm ci, Chromium. `EDUPLAN_LOCAL_PREVIEW=1 npm run dev` 후 `/recovery-preview/mobile-access/{section}` 사용. 이 로컬 전용 가상 학교 경로에 plans, tasks, notifications를 추가해 일반 업무도 실제 WorkspaceApp으로 검증한다. 비교용 main에도 동일한 경로만 적용. 운영 데이터나 인증 정보는 사용하지 않는다.
- src/components/workspace-app.tsx의 일반 메뉴 7개와 알림, 담당 업무 6개, 설정을 기준으로 검사. 학교/학년도 전환과 권한에 따른 실제 DB 결과는 별도 확인 대상. PC 전용 화면의 모바일 대체 화면은 조회 화면에 붙는 보조 문구와 역할이 달라 유지한다.
- 1차 정적 감사에서 운영 경로 소스 425개, 검증 전용 14개. 화면 검증과 구분한다. 작업 중인 영역은 각 파일에 결과가 기록될 때까지 미확인으로 취급한다.

## 공통 UI 1차 반영

- 수정 전 Playwright로 15개 경로 × 11폭을 캡처했다. `node scripts/capture-workspace.mjs .artifacts/workspace`로 재현한다. 마지막에 경로 이름을 하나 이상 전달하면 해당 경로만 검사할 수 있다. 예를 들어 `node scripts/capture-workspace.mjs .artifacts/tasks tasks`로 할 일만 검사한다. 화면 폭은 320, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1920, 2560px이다. 1차 tasks는 myTasks가 없어 실제 본문이 렌더링되지 않았으므로 빈 배열을 제공해 11장 모두 다시 캡처했다. 독립 실행 시 본문이 비어 있으면 기다리도록 했다.
- `src/app/globals.css`, `design-system.css`, `mobile.css`, `mobile-menu.css`에서 헤더 높이를 120px로 가정하던 본문 최소 높이, 작은 화면의 고정 64px 헤더, 메뉴마다 달랐던 패딩·높이, 중복 여백을 정리했다. 수정 전 미공개 교육과정의 1440×900 문서 높이가 946px이고 320×640에서는 645px이었다. 768px 큰 글자는 담당 업무가 67px 잘렸다. 메뉴 구성은 유지한다.
- `src/app/design-tokens.css`의 화면 기준으로 덮어써지는 예전 설정을 제거했다. 인쇄 기본값은 유지한다. `src/components/common.tsx`의 Empty와 Modal 설명이 한글 단어 사이에서 균형 있게 줄을 바꾸게 하고, Field와 모달의 한 줄 입력은 `design-components.css`에서 컨트롤 토큰에 맞춘다. 특수 표와 검색 입력, 파일, 체크박스는 제외한다.
- 320×568 전체 메뉴의 네 항목은 한 줄에 표시해 마지막 학교 만들기 버튼까지 보인다. 작은 화면의 큰 글자는 두 열을 사용한다. 짧은 기기에서 프로필 본문은 내부 스크롤을 유지한다. 768px 다크·큰 글자의 프로필 입력 3개와 메뉴 높이는 44px, 기본 PC 프로필 입력 3개는 36px로 확인했다.
