# 시간표·수업 운영 점검 기록

기준은 main `a260d19`이며 교직원 관리(교원 수급 포함)는 학교 설정 점검에서 다룬다. 업무별 메뉴, 접근 범위, 편성·배정 계산과 저장·공개는 변경 대상에서 제외한다.

| 대상 | 조회 경로와 자료 | 상태 |
| --- | --- | --- |
| 시간표 조회 | `/recovery-preview/mobile-access/timetable`과 `/recovery-preview/operations`의 시간표 조회 | 조회·더보기 확인 |
| 시간표 편성 | `/recovery-preview/mobile-access/timetable/manage` | 로컬에서 저장본 읽기 응답을 빈 성공으로 대체해 편집 UI 점검 |
| 수업 운영 | `/recovery-preview/mobile-access/lesson-operations/manage`와 `/recovery-preview/operations-large`의 20학급 자료 | 작업표·시정표·시수 확인 |

공통 도구는 `src/components/ui/page-toolbar.tsx`, `search-field.tsx`, `src/components/features/reader-controls.tsx`에서 제공한다. 시간표 조회의 실제 구성은 `src/components/features/official-timetable.tsx`와 `timetable-grid.tsx`를 따른다. 편성·운영은 `timetable.tsx`에서 `ManagementTabs`와 전용 편집 표, `LessonLedger`를 연결한다. 실습용 탭에서 노출된 상태만으로 실제 진입 화면을 판단하지 않는다.

## 1차 발견 및 변경

- Chromium에서 모바일 320·390px 시간표 더보기가 44px 폭으로 줄었다. 인쇄 버튼은 보이는 폭 24px 안에서 내용이 64px을 차지해 텍스트가 잘렸다. `src/app/mobile.css`의 부모 기준 폭 제한과 툴바의 아이콘 너비가 충돌했다. 공통 폭 제한 정리와 함께 `official-timetable.tsx`에서 공통 더보기 메뉴 표면을 재사용한다. 날짜 이동과 보기 전환 시 메뉴를 코드로 닫고, 닫히면 날짜 입력을 제거하는 기존 동작 때문에 `useReaderMore`와 `ReaderMoreButton`은 그대로 사용한다.
- 교사·학급 라벨과 선택 상자가 붙고 넓은 화면에서 이름 검색이 과도하게 늘어났다. `ToolbarGroup`, `SearchField`와 필드 간격 토큰을 사용하고 검색 너비에 상한을 둔다. 빈 시간표에 사용했던 전체 너비의 개별 카드 대신 `src/components/common.tsx`의 `Empty`를 재사용한다.
- `official-timetable.css`에서 현재 JSX에 없는 날짜 버튼·모드 전환·더보기 패널과 과거 그리드 툴바의 중복 규칙을 삭제했다. 수업 상태별 색, 표 셀 크기, 인쇄용 헤더를 유지한다.
- `tests/e2e/timetable-responsive.spec.ts`에서 모바일 네 해상도의 더보기 폭, 인쇄 문구 잘림, Escape 후 포커스 복귀를 검사한다. 실행 결과는 후속 기록을 따른다.

## 후속 결과

- `legacy/workspace/components/TimetableStudio.jsx`에서 학급·교사·특별실·활동반 전환과 현재·초안 비교에 ReaderViewSegment를 적용했다. 로컬 가상 학교의 시간표 저장본 읽기에 빈 응답을 사용한 편성 화면 5단계, 자동편성 팝업 및 조회 방식 4개를 768·1440px에서 캡처했다. 저장·확정 동작은 검증하지 않았다.
- 수업 운영은 일과 작업표, 특별 시정표와 운영 시수 확인의 첫 화면을 점검했다. `planning-resources.tsx`의 시정표 만들기·상세에 ListTable을 적용하고 `design-system.css`가 포털 내부의 공통 표에도 적용되게 했다. 기존 1050px 최소 너비가 팝업의 종료 시각을 가렸다. 변경 후 768px에서 내부 영역과 표 폭이 모두 550px이며 시작·종료 시각이 함께 보인다. 계산 대안 두 가지를 전환한 전후도 캡처했다.
