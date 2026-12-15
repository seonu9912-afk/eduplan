# 일반 업무 검토

## 재현 환경

main `a260d19`의 로컬 가상 학교를 사용했다. `/recovery-preview/operations`에서 오늘, 할 일 화면 실습, 월중·주간, 공개 주간계획, 알림을 차례로 선택한다. 실습 탭에서 업무계획 관리 컴포넌트를 작은 폭으로 연 것은 레이아웃 점검용이다. 모바일 메뉴, 운영 권한과 접근 범위는 그대로 둔다.

## 발견과 수정

- 홈의 다음 수업이 768px에서 교시·시간·과목·남은 시간 네 줄로 벌어졌다. `src/components/features/school-operations.css`에서 과목과 교시를 왼쪽, 시작 시각과 남은 시간을 오른쪽에 둔다. 긴 수업명은 과목 칸 안에서 줄바꿈을 허용한다. 주간 일정의 `ReaderPeriodNavigator`가 작은 화면에서 전체 줄을 강제 점유하던 규칙을 지워 주말 전환을 놓을 공간을 확보했다.
- `my-tasks.tsx`, `my-tasks.css`에서 기존 `WorkspaceSidebar` 및 `PageToolbar`를 유지하고 `ToolbarGroup`으로 검색과 정렬을 묶었다. 예전 집계 카드와 독립 검색창 규칙을 정리했다. 홈의 배포 메뉴는 공통 `ReaderMoreMenu`와 `Button`으로 교체했다. `calendar-reader-layout.css`에 남아 있던 이전 메뉴 전용 선택자도 제거했다.
- 업무계획 편집 화면에서 1280px인데도 토요일 일부가 잘리고 주간 기간의 마지막 ‘일’만 줄바꿈됐다. `work-plans.tsx`에서 `SaveStatus`를 업무 작업 행에 두고 공통 날짜 표시 함수 `dateLabel`과 `ReaderViewSegment`를 적용했다. `src/app/globals.css`의 중복 탭 스타일과 주간·월간 고정 열 너비를 정리했다. `schedule-surfaces.css`에서 태블릿 표의 셀 안쪽을 조정했다. 글자 확대 시 열이 읽기 힘들게 좁아지지 않도록 표 안의 스크롤과 인쇄용 너비 규칙은 보존한다.

## 검증 기록

- 수정 전 Chromium 캡처 기준은 320, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1920, 2560px이다. 가상 학교의 홈, 할 일, 공개 주간계획, 주간 업무 입력 화면을 포함한다. 할 일 추가, 업무 배포, 배포 관리, 상세, 검색 결과 없음, 월중계획, 알림은 대표 해상도에서 별도로 열었다.
- 재검증 대상은 `tests/e2e/home-dashboard-responsive.spec.ts`의 작은 폭 검색·정렬 위치와 더보기 Esc 복귀 및 배포 대화상자, `tests/e2e/work-batch.spec.ts`의 7일 열 표시와 Enter 이동 및 저장 실습이다.
- 실제 알림 발송·수신, 인증된 사용자별 배포·저장, 외부 급식 및 기상 데이터 응답은 이 실습으로 확인할 수 없다.
