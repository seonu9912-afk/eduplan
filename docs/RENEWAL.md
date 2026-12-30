# EduPlan 개편 검증 기록

## 2026-12-30 · 통합 시트 전환 초안

- 기준은 main 3f45863이다. 교육과정의 src/lib/sheet-engine/workbook.ts와 src/components/ui/workbook-frame.tsx를 공용으로 사용한다. 참조형 셀과 계산 열, 서버 저장 형식은 src/lib/dynamic-table.ts를 유지한다. records-model.ts는 붙여넣기 범위 전체를 먼저 검사하고 records.ts가 변경된 셀과 병합을 동기화한다.
- src/components/ui/record-workbook.tsx를 교직원 명부·업무분장·수업배당·업무계획 일괄등록·교수학습계획과 양식에 적용했다. 이전 HTML 편집기, 별도 메뉴·선택기·CSS와 TeacherHoursGrid를 제거했다. #177의 교원 수급안 통계·가상안과 권한 관리 화면은 별도 기능으로 유지했다. 수업배당의 학급별 합계를 단일 표 행으로 구성한다.
- 교육과정의 편성 검토와 자유학기 설정은 리본에서 열고 검토만 할 때는 마감 동작을 보이지 않는다. 기존 검토 창의 문제 위치 이동을 재사용한다. 독립 새로고침과 HTML 편집기 선택 경로는 제거했다.
- 업무용 시트 서식은 저장 모델이 지원하는 범위에 한정한다. 표준 서식 이외의 Excel 기능, 실제 인쇄물과 모든 기기에서의 결과는 별도 확인이 필요하다. 서버 스키마와 기존 마이그레이션은 변경하지 않았다. 빈 로컬 프로젝트 준비 및 전환 전 조건은 SECURITY.md에 기록했다.

### 같은 환경에서 측정한 로컬 결과

scripts/measure-workspace.mjs, Chromium 158.0.8127.0, 각 화면별 새 세션 1회. 화살표는 main에서 수정본으로의 변화를 나타낸다. 정적 JS 파일 수는 246 → 239, 전체 비압축 JS는 17,299,222 → 16,973,733바이트였다. 전송량은 브라우저 transferSize 합계다. 첫 로드 시간은 측정 중 다른 작업의 영향을 받으며 메뉴 전환 지연이나 운영 백분위 수치를 나타내지 않는다. 여덟 경우 모두 가로 넘침이 없었다.

| 폭(px) | 화면 | 전송량(B) | 요청 수 | loadEventEnd(ms) |
|---|---|---|---|---|
| 1440 | home | 670794 → 670722 | 58 → 58 | 406 → 296 |
| 1440 | tasks | 596975 → 596923 | 44 → 44 | 291 → 240 |
| 1440 | timetable | 555563 → 555501 | 40 → 40 | 249 → 210 |
| 1440 | teaching | 811203 → 779572 | 53 → 51 | 307 → 388 |
| 390 | home | 641000 → 640934 | 54 → 54 | 646 → 193 |
| 390 | tasks | 546607 → 546555 | 42 → 42 | 290 → 149 |
| 390 | timetable | 555563 → 555501 | 40 → 40 | 410 → 159 |
| 390 | teaching | 785795 → 754164 | 51 → 49 | 309 → 194 |

### 메뉴 동작 및 검증 범위

node scripts/measure-workspace.mjs --sheets로 1440px의 로컬 가상 학교에서 메뉴를 누른 시점부터 대상 그리드를 표시하고 두 프레임이 지난 시점까지 측정했다. 오늘은 편집기 이탈까지의 시간이다. 각 수치는 첫 방문 / 재방문 3회 중앙값(ms)이다.

| 메뉴 | main | 수정본 |
|---|---|---|
| 교원·수급 | 148 / 86 | 1789 / 635 |
| 2. 업무분장 | 136 / 87 | 1179 / 899 |
| 오늘 | 53 / 68 | 100 / 102 |

명부와 업무분장은 편집기 모듈을 해당 화면과 병렬로 요청하지만 각 진입 시 Univer를 초기화하는 비용이 남는다. 권한 또는 학교가 바뀌었을 때의 자료 격리를 위해 편집 상태를 화면 간 공유하지 않는다. 실제 학교 네트워크와 계정에서의 지연은 별도 확인이 필요하다.

- npm run check 통과. 단위 검사 920개, 시간표 등 Node 검사 39개, 소스 도달 불가 0건. 로컬 프로덕션 빌드 통과.
- 브라우저 검사에서 검토·자유학기 팝업, 조정 시수와 주수, 선택 위치, 붙여넣기와 실행 취소, 실패 후 재저장, 어두운 테마와 큰 글씨, 수업배당, 교직원 명부·수급 연동, 업무분장 복수 담당자와 사용자 열 재열기, 수업계획 병합과 인쇄 미리보기를 확인했다. 수업배당은 로딩 영역과 편집기 영역의 이름이 겹친 검사를 수정해 다시 통과했다.
- 기존 HTML 셀을 대상으로 한 일부 교육과정·교수학습 테스트는 전환이 더 필요하다. 전체 원격 CI, 인증된 학교에서의 인수 검사, 빈 DB 기동은 미확인이다.

이 문서는 1~9단계 이력이다. 이후 변경은 [10~18단계 후속 검증](RENEWAL-FOLLOWUP.md)을 참조한다.

## 2026-12-30 · 홈, 일정, 계정 메뉴와 교직원 관리

- 기준은 운영 main의 2400f23이다. src/lib/home-daily-timeline.ts에서 수업이 없는 날도 공개된 일과표의 교시와 점심시간을 표시한다. src/lib/home-widgets.ts에서 PC 기본 수업 위젯을 2×6으로 늘린다. 기존 배치는 기본 위치이면서 아래 칸이 비어 있을 때만 확장한다.
- src/components/ui/mini-calendar.css와 src/components/features/reader-controls.css에서 공통 MiniCalendar와 ReaderPeriodNavigator를 유지하고 주 범위 양 끝과 날짜 영역 너비를 조정했다. 홈 주간 일정은 선택일 배경을 걷고 2px 선을 남겼다. WorkSidebarLayout에서 단계 번호를 표시하고 현재 아이콘과 문구를 각각 강조한다.
- src/components/workspace-app.tsx의 계정 메뉴는 PC에서 헤더 아래에, 모바일에서는 기존 Modal 하단 시트에 열린다. 개인 설정과 프로필 입력을 분리했다. src/components/features/shared-work-dialog.tsx는 기존 Drawer의 고정 하단 영역을 쓰고 취소 시에도 미저장 입력을 확인한다.
- src/components/ui/dynamic-table.tsx와 dynamic-table-menu.tsx의 공통 편집기 및 메뉴를 재사용해 work-batch.tsx의 개별 입력 표와 staffing.tsx의 명부 조회·일괄 편집 전환을 없앴다. 파일·삽입 메뉴와 붙여넣기 전처리는 선택 기능이다. 기존 수업, 업무분장 등 다른 편집기에서 기본 행 한도와 서식 설정을 유지한다.
- src/components/features/staffing-sheet.tsx는 교과를 열로 배치한다. src/lib/staffing.ts에서 정원과 명부 인원을 구별하고 학기별 교내 지원과 타교 지원을 합산한다. 창체 재배분 시 기존 활동 열에서 중복 시수를 빼야 한다. 화면에서는 항목을 고정하고 인쇄할 때는 긴 표를 교과 8개씩 나눈다. 학교 등록 교과 기준의 검토용 인쇄이며 교육청 원본 파일을 수정하지 않는다.
- 가상 학교에서 320~2560px, 다크 모드, 큰 글자, 키보드, 일정 중복 검사, 명부 입력 후 수급 인원 갱신, 가상안 저장과 재조회, 휴업일 수업 기록 접근을 검사했다. 390·768·1024·1440px에서 주를 바꿔도 이동 버튼의 가로 위치가 유지됐다. 인쇄 모드에서 29개 교과를 네 묶음으로 나눠 가로 넘침이 없는 것을 확인했다.
- Chromium 158 가상 학교 프로덕션 빌드에서 scripts/measure-workspace.mjs로 측정했다. 390px 홈 전송량은 630,494 → 631,432바이트, 요청은 53건으로 같았다. 수업·평가의 전송량은 773,661 → 775,730바이트, 요청은 50건이다. 전체 정적 JS는 16,778,799 → 17,085,134바이트다. 가상 서버에서 하단 메뉴 8회 전환 시 첫 반응은 9~34ms, 본문 표시는 350~627ms였다. 검사를 병행한 개발 환경의 표본으로 운영 성능을 추정할 수 없다.
- npm run build와 브라우저 184개 검사를 통과했다. 이후 파일·편집 메뉴를 기존 TableMenu로 통합한 빌드에서 붙여넣기, 실행 취소, 다시 실행을 포함한 23개 검사를 다시 통과했다.

## 2026-12-30 · 모바일 첫 화면, 메뉴 전환, 알림 및 앱 아이콘

- 기준은 운영 `main`의 `2ebfdfd`다. `src/components/features/home-widget-grid.tsx`는 기기별 위젯 순서·크기가 달라 첫 화면에서 너비가 확인될 때까지만 공통 `ContentSkeleton`을 표시한다. PC 기본 배치를 먼저 그리던 경로를 제거했다. `src/components/brand.tsx`에서 웹 로고의 선 색을 테마에 맞추고 `scripts/build-brand-icons.mjs`로 설치용 파란 바탕과 흰 선 로고를 생성했다.
- `src/components/workspace-app.tsx`와 `src/components/features/notification-center.tsx`에서 공통 Modal, ReaderViewSegment, Button, Disclosure, Empty와 메뉴 아이콘을 재사용한다. 알림창과 내 알림 화면의 읽음 처리 및 배지를 통합하고 긴 변경 내역은 열 때 30건씩 표시한다. 알림창이 열려 있는 동안 뒤 화면의 안내가 버튼을 가리지 않도록 했다.
- `src/lib/data.ts`와 메뉴 페이지에서 권한 확인 후 독립된 조회를 병렬로 처리한다. 중복 학교 링크 조회와 업무계획에서 불필요한 할 일 전체 조회를 덜어냈다. `src/lib/personal-workspace-data.ts`는 선택 열 `home_layouts`의 존재 여부에 관계없이 현재 학교와 사용자의 설정 한 행을 한 번만 읽는다. 편집 화면과 링크 위젯을 필요할 때 불러오고, 공통 글꼴은 기존 Pretendard 분할 파일을 활용한다.
- 동일 환경의 프로덕션 빌드와 Chromium 158, 가상 학교로 측정했다. 390px 홈 전송량은 2,512,148 → 630,494바이트, 요청은 55 → 53건, load 이벤트는 최초 170ms, 변경 후 202ms와 140ms로 측정마다 달랐다. 빌드의 전체 정적 JS는 16,717,361 → 16,778,799바이트다. 운영처럼 배치 열이 없는 별도 가상 API의 응답에 50ms씩 지연을 둔 일정 → 시간표 → 할 일 → 홈 2회 순환에서 화면 전환 완료 시간 중앙값은 440 → 318ms였다. 홈 설정 조회는 2회에서 1회로 줄었다. 운영 성능을 추정하는 수치로 사용하지 않는다.
- `npm run check`(894건 및 기존 47건), `npm run build`, 모바일 재방문·회전·로고·알림 상호작용 검사를 통과했다. 320·375·390·430·768·1440px에서 알림창 넘침, 다크 모드·큰 글자 및 키보드 열기·닫기를 확인했다. 로컬 Chromium의 알림 권한 거부는 기존 코드에서도 재현되어 정식 브라우저 CI에서 재확인한다. 실제 iOS 설치 아이콘 갱신과 체감 속도는 기기 확인이 필요하다.

## 2026-12-29 · 모바일 홈과 상단 로고

- `home-widgets.css`에서 모바일 조회 화면의 오늘 수업·오늘 일정·학급 시간표·급식에 화면 배경을 그대로 쓴다. 학급 시간표와 급식은 가로선으로 구분한다. 기존 위젯 편집 테두리와 개인별 배치, 수업 상태 표시, 학급 선택 및 급식 펼치기를 유지한다.
- `Brand`의 모바일 헤더 심벌은 `mobile.css`에서 화면 테마의 기본색을 따른다. 768px 이상과 앱 설치 아이콘은 기존 이미지를 사용한다. 데이터 이전은 필요 없다. 실제 iOS 기기에서 상단 안전 영역과 홈 이동을 추가 확인한다.

## 2026-12-29 · 공통 엑셀형 편집기·오른쪽 드로어 통일 및 메뉴별 업무 기능 통합 개선

- 기준 `main` `2ca3a9b`(#171 병합 후, 초기 분기 `2b10090`에서 리베이스 완료)이며 `feat/unified-spreadsheet-editor-and-drawers` 브랜치에서 작업했다.
- **공통 오른쪽 드로어(`Drawer`) 신설 및 세부 설정 전환**: `src/components/ui/drawer.tsx`(Radix Dialog 기반, `size: sm|md|lg`, 기본 비차단 `backdrop={false}`, 단일 드로어 가드, `dirty` 이탈 보호, `trackFormChanges`, 모바일 전체 화면 전환)와 `src/app/design-tokens.css`·`src/app/design-components.css`(`.ep-drawer` 토큰 및 `:is(.edu-dialog,.ep-drawer)` 공통 폼 스타일)를 추가했다. 교육과정 시수 조정·자유학기·과목 카탈로그·기준 주수, 교직원·업무분장·권한·연계 자원, 시간표·수업배당·교실·일과, 교수학습·평가 운영 계획(성취기준·세부 배점·운영 옵션·주차 연결·제출 및 점검·서식·공통 기준), 학사일정·월중/주간·활동 신청, 공통 표 상위 헤더 설정의 세부 설정 화면을 공통 `Drawer`로 전환하고, 삭제·초기화·파괴적 작업은 기존 `confirmDialog`를 유지했다.
- **공통 엑셀형 편집기(`DynamicTableEditor`) 통일**: `src/components/ui/dynamic-table.tsx`, `dynamic-table.css`, `dynamic-table-data-panel.tsx`, `dynamic-table-menu.tsx`, `sheet-picker.tsx`, `src/lib/dynamic-table-clipboard.ts`, `dynamic-table-presentation.ts`에서 중립 회색 머리글 통일, 한글 IME 안전 실시간 동기화, `Alt+Enter` 셀 내 줄바꿈, `Ctrl+Shift+V` 값만 붙여넣기, 선택·편집 상태 분리, 상위 헤더 설정 `Drawer` 전환, 모바일 도구 모음 정리(확대/전체화면 유지)를 적용했다. `src/components/features/reader-controls.css`에서 340px 이하 단축 탭의 최소 너비 `44px`를 보장했다.
- **메뉴별 업무 특화 오류 수정 및 레거시 정리**: 교육과정 시수 계산/자유학기/학교스포츠클럽·체육 대체 시수·Univer 리본 정합성, 교직원 명부/업무분장/권한 연동, 수업배당·시간표 브리지·교실/배당 편집, 교수학습·평가 계획(수준별·감점형 루브릭 총점 계산, 신규 평가요소 빈 기본 4수준 일괄 배점 차단 해소, 평가과제 복사, 문서 구조·인쇄), 학사일정 삭제 핸들러 누락 수정 및 연간 학사일정 중복 구현 정리(`annual-academic.tsx` 축소, 미사용 구형 캘린더 파일 4건 `academic-event-periods.tsx`·`annual-calendar.tsx`·`calendar.tsx`·`semester-settings.tsx` 및 `globals.css` 미사용 스타일 479줄, `OfficialTeaching`·`LessonLinks` 등 미참조 코드 제거)를 반영했다. 신규 패키지 의존성 및 DB 마이그레이션은 추가하지 않았다(기존 139개+후속 이력 보존).
- **검증 및 측정**: `npm run check`(마이그레이션 무결성, 소스 감사 `scanned: 889 / production: 489 / unreachable: 0`, TypeScript 0, ESLint 0, Vitest 177개 파일 891건 통과·신규 `tests/unit/unified-editor-and-domain-fixes.test.ts` 포함, 레거시 Node 47건 통과) 및 `npm run build`를 통과했다. 로컬 프로덕션 빌드(Chromium 158.0.8127.36)에서 `teaching-assessment-period`(11건), `teaching-recovery`(3건), `home-dashboard-responsive`(26건), `calendar-date-highlight`(8건), `shared-work`(3건), `task-notification-ui`(4건), `workspace-search`(7건), `curriculum-editing`(4건), `shared-toolbar`(6건), `teaching-grouped-headers`(4건) 및 `timetable-responsive` 등 핵심 E2E 회귀를 통과했다.
- **로컬 단일 측정**(`scripts/measure-workspace.mjs`, Chromium 158.0.8127.36, 기준 `2b10090` → 개선 후·단일 합성 실행이며 운영 백분위가 아님): 정적 JS 224개 `16,734,231 B` → 223개 `16,713,416 B`(-20.8 KB). 1440px 기준 홈 `2,375,696 → 2,312,896 B`(43→48요청, 564→396ms), 할 일 `2,392,239 → 2,315,268 B`(38→44요청, 263→172ms), 시간표 `2,375,694 → 2,303,876 B`(36→41요청, 237→185ms), 교수학습 `2,580,879 → 2,310,966 B`(46→50요청, 220→246ms), 전 구간 가로 넘침 `false`. 실제 운영 계정 권한 회수·교차 학교 격리·실기기 iOS/Android 터치·IME 입력은 운영 인수 항목으로 남긴다.

## 2026-12-29 · 교육과정 편성표와 공통 사이드바

- 기준 `main` `809e61a`. `src/components/ui/work-sidebar.tsx`, `work-sidebar.css`, `src/app/design-tokens.css`에서 분리된 카드와 장식을 제거했다. 학사일정·교육과정·시간표·교직원 및 수급·수업 및 평가·학교 설정에서 같은 탐색 컴포넌트를 쓴다. 학교 설정은 PC도 해시 변경을 직접 구독하고 뒤로 가기를 지원한다. 모바일 탭과 설정 목록, 인쇄 시 내비게이션 숨김을 유지했다.
- `src/components/features/reader-controls.tsx`의 ReaderYearPicker와 ReaderPeriodDialog를 확장해 입학년도 추가를 통합했다. `curriculum-simple-v5.tsx`와 `curriculum-enhanced.tsx`에서 중복 이동·저장 완료 표시를 줄이고 학년 전환을 하단에 배치했다. `src/lib/sheet-engine/curriculum.ts`는 기존 Univer 리본에 업무 명령을 등록한다. 보기에서 선택하는 기본 표와 소형 화면은 기존 DynamicTable을 유지한다.
- `src/lib/curriculum-grid.ts`와 `curriculum-layout.ts`에서 머리글·색·셀 병합을 행과 열의 ID로 관리한다. 입력은 과목 단위로 유지하고 병합 시수는 합계를 표시한다. 의미가 다른 업무 열끼리 가로 병합하지 않는다. 메모 열은 가로 병합할 수 있다. 총시수와 주당 시수 중 하나는 남겨야 한다. 마감과 교육과정표 공개는 독립적이다.
- 합성 자료로 프로덕션 빌드와 브라우저 146건을 실행했다. 최초 143건 통과 후 설정 해시 이동과 지연 로드된 프로필 검사 시점을 고쳐 실패 항목 포함 10건을 재검증했다. 키보드 입력, 붙여넣기 및 실행 취소, 저장 실패 복구, 병합·해제, 채우기 색 변경, 행·열 조작, 마감과 취소, 출력을 포함한다. 1440×900 통합 셸에서 왼쪽 x=0, 상단 y=87, 너비 220px, 접으면 56px. 820px 다크 모드와 큰 글자, 320·390px 탐색, 인쇄 시 사이드바 숨김 확인. 전체 셸의 가상 계정에는 실제 학교 편집권이 없으므로 입력은 교육과정 전용 실습에서 확인했다.
- 같은 Chromium 158에서 `scripts/measure-workspace.mjs`로 전후 1회씩 측정했다. 정적 JS 224개, 16,735,683 → 16,728,941바이트. 1440px 수업 화면은 전송 2,672,956 → 2,672,669바이트, 요청 51 → 51건, 로드 271 → 279ms. 390px은 2,680,377 → 2,680,112바이트, 59 → 59건, 166 → 132ms. 1440px 홈은 294 → 546ms로 변동했다. 교육과정 리본 클릭부터 검토 명령 노출까지 67ms. 다른 검사와 병행한 합성 측정으로 운영 성능을 추정하지 않는다.
- 신규 SQL은 `20261229010000_curriculum_closing.sql` 한 건이다. 앞선 루브릭·홈 위젯 마이그레이션은 별도 관리하며 이력 일괄 반영은 하지 않는다. 실제 학교 사용자 권한과 기기별 터치 동작은 운영 인수 항목이다.

## 2026-12-28 · 홈 화면 위젯 대시보드 4-8-12열 개편 및 핵심 위젯 밀도 복원

- 기준은 `main` `809e61a`(#168 병합 후)이며 `feat/home-dashboard-12col-density` 브랜치에서 작업했다.
- **4-8-12열 그리드 및 세로 밀도 압축**: `src/lib/home-widgets.ts`와 `src/components/features/home-widget-grid.tsx`에서 브레이크포인트별 열 수와 행 높이를 PC(`>=1280px`) 12열·`rowHeight 76px`·간격 `16px`, 태블릿(`768~1279px`) 8열·`74px`·`16px`, 모바일(`<=767px`) 4열·`74px`·`12px`로 개편하고 `HOME_LAYOUT_SCHEMA_VERSION = 2`로 기기별(`pc`, `tablet`, `mobile`) 독립 저장·레거시 10/8/6/4 레이아웃 무충돌 전환을 적용했다. 기본 프리셋은 PC `2:7:3`(좌측 `오늘 수업 2×5`, 중앙 `주간 일정 7×3`+`오늘 일정 7×2`, 우측 `개인 업무 공간 3×2`+`나의 할 일 3×2`+`오늘의 급식 3×2`), 태블릿 8열(상단 가로형 `개인 업무 공간 8×2`, 2행 `오늘 수업 3×5`+`오늘 일정 5×3`, 이후 `주간 일정 8×3`·`나의 할 일 8×2`·`오늘의 급식 8×2`), 모바일 4열(세로형 `개인 업무 공간 4×2`, `오늘 수업 2×5`+`오늘 일정 2×5`, `오늘의 급식 4×1`, `주간 일정`·`나의 할 일` 기본 제외)로 구성하고 나머지 8종 위젯 규격을 4-8-12열 비율에 맞게 매핑했다.
- **핵심 5종 위젯 밀도 및 모바일 경량화**: `home-widgets-renderers.tsx`, `personal-day.tsx`, `meal-selector.tsx`, `home-widgets.css`에서 (1) `오늘 수업` 세로형을 `시작시간 | 교시 뱃지 | 과목 뱃지` 1줄 슬림 행으로 압축하고 빨간 현재 시각선·시각 배지 유지, (2) `주간 일정`을 3개 이벤트 레인 + 6행 `+N` 접기로 압축, (3) `개인 업무 공간`을 `@container (min-width: 520px)` 기준 가로 `3×2`/세로 `2×3` 반응형 전환, (4) `오늘의 급식`을 PC·태블릿 `중식 | 석식` 탭 + 2열 식단 및 모바일 `4×1` 1줄 요약 펼침 아코디언으로 정비, (5) `나의 할 일` 0건 시 하단 `+ 할 일 추가` 인라인 빠른 입력 바 노출, (6) 모바일 일반 보기에서 `오늘 수업`·`오늘 일정` 외곽 테두리·그림자·과도한 패딩을 제거했다.
- **편집 모드 정비**: 상단 열 수 배지(`PC (12열)`·`태블릿 (8열)`·`모바일 (4열)`) 및 기기별 허용 크기 메뉴(`getWidgetSizesForDevice`)를 갱신하고, 모든 카드 상단에 `28px` 전용 `.hw-edit-bar`를 분리 배치해 제목·액션 버튼 겹침을 원천 차단했으며, 편집 중 `.hw-grid`에 `grid-template-rows: repeat(var(--hw-rows), var(--hw-cell-h))`와 모바일 고정 툴바 `--ui-mobile-header-height`를 적용해 가이드 셀 정렬과 하단 여백을 유지했다.
- **검증**: `npm run check`(마이그레이션 139+2, 소스 감사 unreachable 0, TypeScript, ESLint, Vitest 176개 파일 881건, 레거시 Node 47건)와 `npm run build`를 통과했다. 로컬 프로덕션 빌드(Chrome)에서 `home-dashboard-responsive`(24건), `home-widget-scaling`(10건), `design-system`(59건), `responsive-layout`, `schedule-responsive`(40건), `workspace-integration`(5건), `feedback-system` E2E 전수 통과 및 PC(1440/1280 라이트·다크·편집·0건 할 일)·태블릿(1024/820)·모바일(390/320 라이트·다크·급식 아코디언 펼침·편집) 실제 스크린샷 육안 검수를 완료했다. DB 마이그레이션 및 서버 권한 변경 없음.

## 2026-12-28 · 홈 `오늘 수업` 위젯 시각 배지 영역 분리형 및 가로형(4×2) 정비

- 기준은 `main` `5f0604b`(#167 병합 후)이며 `fix/today-lessons-timeline-spec` 브랜치에서 작업했다.
- **세로형(`2×6`, 시각 배지 영역 분리형)**: `src/components/features/home-widgets-renderers.tsx`와 `src/components/features/home-widgets.css`에서 `.hw-lessons-stage`와 좌측 최소 전용 배지 여백(`--hw-badge-gutter`: PC 45px, 모바일 38px, 320px 35px)을 분리해 빨간 현재 시각 배지(`#ef4444`, `border-radius: 4px`, 라이트/다크 모두 흰 글자 `#ffffff`)가 교시명·시간 텍스트를 가리지 않도록 수정했다. `homeTimelinePosition`의 `rows`/`gaps` 비율을 `calc()`로 직접 연결해 수업 전·중·쉬는 시간·종료 후 전 구간에서 빨간 관통선 위치를 정확히 일치시켰다.
- **시간 표기 및 셀 배경 통일**: 모바일을 포함한 모든 뷰포트에서 시작~종료 시각(`HH:mm~HH:mm`)을 숨기지 않고 항상 표시하도록 복원했고(320px 초소형 화면은 셀 내부 2줄 배치로 겹침 방지), 수업 배정 셀의 짙은 회색 덮어쓰기(`--hw-cell-filled-bg`)를 제거해 모든 비현재 셀에 동일한 중립 표면(`--surface-muted`)을 적용하고 현재 교시에만 연파랑 강조(`--ui-selection-surface`)를 유지했다.
- **가로형(`4×2`)**: 상단 전용 배지 여백(`22px`) 위 중앙 정렬된 빨간 시각 배지와 세로 빨간 관통선을 배치하고, 각 교시 칸을 동일 너비 중앙 정렬 세로 카드(교시명 / 시작·종료 시각 2줄 / 학급·교과 2줄 또는 `—`)로 구성했다.
- **검증**: `npm run check`(마이그레이션, 소스 감사, TypeScript, ESLint, Vitest 176개 파일, 레거시 Node 47건) 및 `npm run build`를 통과했다. 로컬 프로덕션 빌드(Chrome)에서 `home-widget-scaling`, `home-dashboard-responsive`(배지 여백 분리·흰 글자·4px 반경·`HH:mm~HH:mm` 무넘침 회귀 단언 포함), `design-system`, `responsive-layout`, `workspace-integration` E2E 103건 전수 통과 및 PC(1440 라이트/다크)·모바일(390 라이트/다크·23:39·가로 4×2)·320px 실제 렌더링 스크린샷 육안 검수를 완료했다. DB 마이그레이션 및 서버 권한 변경 없음.

## 2026-12-28 · 홈 위젯 디자인 시안 정합성 복원 및 PC·태블릿·모바일 시각 정비

- 기준은 `main` `289d44e`(#166 병합 후)이며 `fix/home-widgets-visual-spec` 브랜치에서 작업했다.
- **근본 원인 정리**: 기존 `src/components/features/home-widgets.css`의 미정의 변수(`--surface`, `--surface-subtle`, `--ink`, `--ink-muted`, `--ink-soft`, `--accent`), #165에서 추가된 `zoom: var(--hw-content-scale)` 및 내부 스크롤(`overflow: auto`), `주간 일정` 배지의 5px 점 축소 및 `school-operations.css` 충돌, `개인 업무 공간` 태블릿·PC 3×2 회귀, 모바일 `mobile.css`의 전역 `button { min-height: 44px }` 간섭을 모두 제거했다.
- **시안 정합성 및 공통 토큰 통일**: `src/components/features/home-widgets.css`를 공식 토큰(`--card`, `--surface-muted`, `--foreground`, `--text-secondary`, `--primary`, `--border`, `--ui-card-shadow`, `--ui-selection-*`, `--dept-fg`, `--dept-bg`)으로 전면 재작성했다. `home-widget-grid.tsx`에서 `zoom` 배율을 제거하고(`homeWidgetContentScale` 미사용 헬퍼 삭제), 기기별 가독성 하한(`mobile 84px`, `tablet_portrait 92px`, `pc/tablet_landscape 90px`)과 `1:0.8` 셀 비율을 유지해 기존 PC 3열 홈의 균형감을 복원했다.
- **14종 위젯 정비**: `home-widgets-renderers.tsx`, `personal-day.tsx`, `meal-selector.tsx`를 확정 시안(`오늘 수업` 통합 셀·수업 시간대 내 빨간 현재 시각선·취소/단축 상태 보존, `주간 일정` 전용 `.hw-weekly-grid` 7열 24px 부서색 막대 및 방학/공휴일 중복 제거, `개인 업무 공간` 4×2·2×2 모두 2열×3행, `나의 할 일` 원형 `+` 모달 추가·미완료 건수·체크 즉시 제거, `오늘의 급식` 알레르기 번호 제거 및 2×2 전환/4×2 중식·석식 병렬 표시, `학사 D-day`·`학사 현황`·`다가오는 일정`·`수업 변경 현황`·`미니 달력`·`다음 수업`·`학교 일과`·`학급 시간표`)에 맞췄다. `design-system.css` 일반 토스트 최대 폭(`440px`)과 액션 토스트(`560px`) 분리 및 `mini-calendar.tsx` 일자 `aria-label` 정리를 포함했다.
- **검증**: `npm run check`(마이그레이션 139+2, 소스 감사 unreachable 0, TypeScript, ESLint, Vitest 176개 파일 881건, 레거시 Node 47건)와 `npm run build`를 통과했다. 로컬 프로덕션 빌드(Chromium 158.0.8127.36)에서 `home-widget-scaling`, `home-dashboard-responsive`, `design-system`, `responsive-layout`, `schedule-responsive`, `workspace-integration`, `feedback-system` E2E 전수 통과 및 PC(1440 라이트/다크)·태블릿 가로(1024)·태블릿 세로(820)·모바일(390 라이트/다크)·편집모드·위젯 갤러리·14종 전체 위젯 실제 렌더링 스크린샷 육안 검수를 완료했다.
- **로컬 측정** (`scripts/measure-workspace.mjs`, Chromium 158.0.8127.36, 단일 합성 실행·운영 백분위 아님): 정적 JS 224개 `16,735,415 B`. 홈 1440px 57요청 `2,510,537 B`(316ms), 홈 390px 57요청 `2,510,536 B`(292ms), 할 일 1440px 43요청 `2,467,880 B`(277ms), 시간표 1440px 40요청 `2,451,636 B`(255ms), 교수학습 1440px 52요청 `2,674,255 B`(326ms), 전 구간 문서 가로 넘침 `false`. DB 마이그레이션 및 서버 권한 변경 없음.

## 2026-12-28 · 교육과정 편성의 엑셀 편집 방식

- 기준은 main `40c4899`(#165)이다. `src/components/features/curriculum-sheet.tsx`에서 편집권을 가진 사용자가 과목·시수 편성에 진입하면 화면 너비 768px 이상에서 엑셀을 먼저 연다. 더 작은 화면의 초기값은 기본 표다. 사용자가 선택한 방식은 이 기기에서 우선한다. 검토·인쇄·파일 출력·교과군 병합은 기존 기능을 유지한다.
- `src/components/features/curriculum-excel.tsx`에서 기존 ReaderViewSegment, ToolbarGroup, Button, WeekCountInput과 시수 조정 창을 재사용한다. 앱과 비교 화면이 같은 `src/lib/sheet-engine/workbook.ts`를 필요할 때 불러온다. 비교 화면에 있던 이음오피스 보정과 목록 검색 코드를 옮겨 중복 초기화를 제거했다. 리본, 셀, 컨텍스트 메뉴는 Univer에서 그리고 기능별 CSS는 캔버스 영역과 선택 정보 배치에 사용한다. 의존성 추가는 없다.
- `src/lib/curriculum-grid.ts`는 기존 DynamicTable 행·열과 교육과정 계산 모델을 읽는다. 행 이동·정렬 시 과목 ID로 시수, 추가 메모와 서식을 연결한다. 붙여넣기는 한 번에 검증·취소한다. 새 과목은 입력 행 반영을 거친다. 과목 삭제는 확인창을 거치며, 기본 열과 학기별 총시수·주당 시수 쌍의 마지막 열은 보호한다. 시수 열을 제거해도 원래 수치와 입력 기준은 보관한다.
- 별도 SQL이나 일괄 변환이 필요 없다. `sheet.layout`에 편집용 추가 열과 열 순서, 너비·행 높이, 굵게·기울임·밑줄·정렬·자동 줄바꿈·글자색·배경색 등의 서식을 둔다. 편집용 메모는 공식 출력에 들어가지 않는다. 필터·임의 병합·리본의 모든 서식을 저장하는 범용 통합 문서 기능은 범위 밖이다. 브라우저 간 클립보드 차이, 실제 iPad 한글 입력, 운영 권한 및 동기화 검증은 남아 있다.
- 가상 학교에서 390px 기본 표와 768·1024·1440px 어두운 테마·125% 글자, 1600px 키보드 입력을 검사했다. 28행 붙여넣기, 다중 행 이동과 취소, 과목별 메모 정렬, 재접속, 시수 열 보호, 저장 실패 복구, 게시본·인쇄 및 비교 화면을 점검했다. 로컬 `npm run check`(Vitest 882건, 레거시 47건)와 `npm run build`를 통과했다.

### 로컬 측정

`scripts/measure-workspace.mjs`와 Chromium 158.0.8127.0으로 같은 환경에서 측정했다. 전체 정적 JS는 224개 16,614,270 B에서 225개 16,707,651 B로 바뀌었다. 아래 수치는 빈 캐시에서 각 화면을 한 번씩 연 기록이다. 기기 부하 및 순서에 영향을 받으며 운영 지연 시간으로 해석할 수 없다. 별도 입력 실험에서 국어 주당 시수에 4를 입력하기 시작해 Enter로 다음 행 주소가 표시될 때까지 309ms가 걸렸다.

|화면과 너비(px)|요청 수|전송량(B)|로드(ms)|
|---|---:|---:|---:|
|홈 1440|56 → 56|2,510,677 → 2,510,706|200 → 495|
|할 일 1440|42 → 42|2,466,601 → 2,466,638|124 → 220|
|시간표 1440|39 → 39|2,450,343 → 2,450,374|226 → 134|
|교수학습 1440|51 → 51|2,672,957 → 2,672,997|181 → 412|
|홈 390|56 → 56|2,510,676 → 2,510,706|146 → 194|
|할 일 390|51 → 51|2,474,511 → 2,474,550|309 → 222|
|시간표 390|48 → 48|2,458,252 → 2,458,281|119 → 160|
|교수학습 390|59 → 59|2,680,398 → 2,680,434|127 → 230|

## 2026-12-28 · 홈 위젯 내부 비례 배율

- 기준 main `9c51e7c` (#163, #164 병합 후). `src/lib/home-widgets.ts`와 `home-widget-grid.tsx`에서 기존 격자 실측 너비와 행 높이로 공통 배율을 구한다. CSS `zoom`을 위젯 내부에만 적용하여 텍스트, SVG, 패딩, 간격, 내측 카드와 테두리를 함께 조정한다. 0.75 하한 이하에서는 더 줄이지 않고 내부 스크롤로 내용을 노출한다. 편집 도구는 별도 배율을 유지하고 편집 중 내용은 inert 처리한다. 좁은 카드 옵션 메뉴는 그리드 안쪽으로 정렬하고 다른 위젯보다 앞에 배치한다.
- `home-widgets.css`, `home-widgets-renderers.tsx`에서 기존 PersonalWorkspaceCard, SharedTaskRow, MiniCalendar, HomeWeeklyAgenda, 급식 모듈을 재사용했다. 실제 2×2/4×2 즐겨찾기 그리드에 맞지 않는 미사용 선택자를 삭제했고, 좁은 교시와 주간 날짜, 작은 학사현황 및 미니 달력의 배치를 정리했다. 긴 목록·식단·일과는 고정 규격 내에서 스크롤할 수 있다. 공통 컴포넌트의 다른 사용처, 14종 22규격·기기별 저장 구조나 DB는 변경하지 않았다.
- 가상 학교의 320·375·390·430·768·844(가로)·1440px에서 22개 규격 응답성, 실제 SVG/타이포/간격/반경 배율, 어두운 테마·큰 글자 및 수업 상세 키보드 닫기를 확인했다. 규격 변경·위치 이동·저장 후 재접속 포함 브라우저 테스트 9건 통과. `npm run check`(Vitest 876건, 레거시 47건), 최종 `npm run build`, 편집 메뉴 수정 후 해당 파일 린트를 통과했다. `tests/e2e/home-widget-scaling.spec.ts`를 CI 검증에 추가했다. 브라우저 합성 스크린 테스트는 실제 iOS Safari의 터치 동작이나 운영 계정 동기화를 대체하지 않는다.
- Chromium 158 로컬 생산 빌드 측정(실제 운영 성능 아님): 홈 1440px 56→56 요청 / 2,509,681→2,510,677 B 전송, 390px 56→56 요청 / 2,509,680→2,510,676 B, 첫 로드 193→200ms/164→146ms (단일 합성 실행). 정적 JS 224개, 16,613,513→16,614,270 B. 화면 가로 넘침은 없었다. 기존 홈 구형 레이아웃 전제의 E2E는 #164 반영 이후 재검토 대상이다.

## 2026-12-28 · 교수학습계획 시트 비교 실험

- 기준은 main 08c3628이다. 격리된 미리보기에서 /recovery-preview/editor-verification의 ‘시트 편집기 비교’를 열거나 /recovery-preview/sheet-lab으로 이동한다. ‘이음 시트’와 ‘기존 표’는 src/app/recovery-preview/sheet-lab/sample.ts의 가상 국어 12주 예시를 각각 편집한다. 예시 성취기준 설명은 검색용이다. 공식 원문 및 학교 데이터와 연결하지 않았다.
- src/app/recovery-preview/sheet-lab/sheet-lab.tsx는 src/components/ui의 PageToolbar, ToolbarGroup, Button, confirmDialog, DynamicTableEditor와 src/components/features/reader-controls.tsx의 ReaderViewSegment를 사용한다. src/lib/dynamic-table.ts의 fixedSheet를 공통 원본으로 쓴다. 기존 편집기와 공통 CSS는 그대로 유지한다. 별도 UI 복제나 기존 코드 삭제는 없다. 새 CSS는 시험 화면의 배치와 캔버스 크기를 한정한다.
- runtime.ts는 브라우저에서 지연 로드한다. Univer 0.25.1의 한국어 리본과 캔버스, 드롭다운, 달력, 우클릭 메뉴를 사용한다. 이음오피스 pblsketch/ieumoffice@762b9a59c의 초기화 및 편집 코드 8개를 ieum/에 이식했다. 출처와 변경 사항은 public/licenses/eduplan-sheet-lab.txt에 있다. 데스크톱 셸, AI, 문서 파일 처리나 별도 수식 엔진은 추가하지 않았다. 기본 프리셋의 수식 관련 플러그인은 편집기 포커스에도 쓰여 유지하고 탭과 수식 입력줄은 숨긴다.
- list-input.tsx는 목록에 직접 타이핑할 때 편집 중인 셀에서 검색어를 얻는다. 목록 버튼으로 연 경우에는 내장 검색창을 사용한다. 구분 기호 앞의 코드가 유일하게 일치할 때만 설명까지 채운다. 예시 복원은 저장본을 덮어쓰지 않는다. 시트 전환은 현재 값을 보존하고 이음 시트 실행 취소 이력은 재시작한다. 기존 표 변경은 창을 닫으면 사라진다.
- tests/e2e/sheet-lab.spec.ts 4건과 sheet-input, teaching-editor-* 24건이 로컬 프로덕션 빌드의 Chromium에서 통과했다. 행 드래그와 여러 행 이동, 되돌리기, 반복 붙여넣기, 줄바꿈 인용, 코드 입력, 설명 검색과 다중 선택, 날짜 달력, 편집기 전환, 저장 실패와 재시도, 초기화와 재열기를 검사했다. 한글 조합 입력은 Chromium 모의 IME로 확인했다. 1440·390px 및 다크 모드 큰 글씨 1440·390·320px에서 가로 넘침과 캔버스 높이도 점검했다. 실기기 터치와 한글 IME, 다른 브라우저, 학교 자료 왕복은 후속 검증 대상이다. 인쇄는 기존 교수학습계획 경로만 검증했다.

### 빌드 측정

Chromium 158.0.8127.0과 scripts/measure-workspace.mjs의 로컬 단일 표본이다. 기준 빌드 뒤에 실행 환경을 재개해 시간값은 참고용이다. 전체 정적 JS 합계는 5,056,327 → 15,707,810 B이고 시험 화면은 1440px에서 29요청, 4,075,088 B를 전송했다. 고정된 기존 화면의 요청 수와 transferSize는 다음과 같다.

|화면|1440px 요청 수|1440px 전송 B|390px 요청 수|390px 전송 B|
|---|---:|---:|---:|---:|
|홈|47 → 47|2,514,331 → 2,516,759|53 → 53|2,519,557 → 2,521,985|
|할 일|44 → 44|2,510,748 → 2,513,176|53 → 53|2,518,578 → 2,521,006|
|시간표|46 → 46|2,525,327 → 2,527,775|55 → 55|2,533,162 → 2,535,610|
|교수학습|57 → 57|2,734,664 → 2,737,299|65 → 65|2,742,027 → 2,744,664|

기존 교수학습 표의 성취기준 열기와 검색에 각각 1440px에서 14 → 13ms, 2 → 4ms, 390px에서 12 → 27ms, 3 → 3ms가 걸렸다. 운영 지연시간의 추정에는 사용하지 않는다. 도입 전 표준 행 ID·열 유형·보호 셀·파생값·평가 연결·인쇄·편집 권한·저장 버전 매핑, 대량 자료의 성능과 번들 예산을 별도로 검토해야 한다.

## 2026-12-28 · 공통 UI 01–05, 업무분장 확정, 홈 위젯(08) 및 경량화(06)

- 기준은 `main` `08c3628`(PR #162)이며 기능 브랜치 `feat/eduplan-improvements-20261228`에서 작업했다.
- **01–04 공통 UI**: `src/lib/toast-store.ts`와 `src/components/ui/work-toast.tsx`를 색상·지속 여부 독립 설정 및 확인 버튼 지원 캡슐형 토스트로 확장하고, 수업 시작 2분 전 알림·PWA 배너·기기 임시 저장(최대 4시간 보관 명시)·교육과정 배너를 통합하며 기존 배너 CSS를 제거했다. 상단 헤더(대메뉴 16px Bold 700, 학교명 18px Bold 700)와 사이드바를 고정하고, 로고 자산(SVG/PNG/PWA/파비콘·매니페스트·캐시 v3)을 흰 배경·브랜드 블루 심볼·연회색 테두리로 전면 교체했다. 공통 사이드바는 브랜드 블루 독립 제목 카드(유기적 라운드 G-1 A안 5%/7% SVG)와 중립 회색 하위 메뉴(`#F3F4F6`/`#DFE2E6`/`#202124`)로 정비했다.
- **업무분장·05 나의 할 일**: `src/lib/duty-confirmation.ts`와 `src/components/features/duty-book.tsx`에 미등록 신규 인원 직접 입력, 2단계 순차 확정 팝업(신규 일괄 등록 → 누락 근무자 상태 확인·휴직 복직 확인), 기존 예약본 충돌 주의 팝업 후 교체(KST 00:00), 기존 자료 가져오기를 반영했다. `src/components/ui/mini-calendar.tsx`를 공통 추출하고 PC 나의 할 일을 3열 고정 레이아웃·완료율(%) 표시·인라인 상세 패널(완료 접이식 영역 제거)로 개편했다.
- **08 홈 화면 위젯화**: `src/lib/home-widgets.ts`, `src/components/features/home-widgets-renderers.tsx`, `src/components/features/home-widget-gallery.tsx`, `src/components/features/home-widget-grid.tsx`에 14종 22규격, 4개 기기 유형(PC 10열/태블릿 가로 8열/태블릿 세로 6열/모바일 4열) 독립 저장, 1:0.8 셀 비율, 프로필 메뉴 편집 진입 + 모바일·태블릿 길게 누르기, 드래그 자동 재배치, 중복 추가·독립 설정, `외 N건 더보기` 넘침 처리를 구현했다. 신규 추가 마이그레이션은 `supabase/migrations/20261228100000_home_widget_layouts.sql`이며 원격 DB 미적용 시 `localStorage` 폴백으로 안전하게 동작한다.
- **06 성능 개선 및 경량화**: `src/components/workspace-app.tsx`, `academic-calendar.tsx`, `timetable.tsx`, `home-widget-grid.tsx`의 무거운 화면·모달을 `next/dynamic`으로 코드 분할하고, 30초/10초 배경 폴링을 완화했으며, `src/lib/operations-data.ts`와 `src/lib/teaching-data.ts`의 중복 `staff_directory` RPC를 요청 단위 `React.cache`로 통합했다.

### 로컬 검증 및 측정 (Chromium 158)

`npm run check`와 `npm run build`를 통과했다. Vitest 175개 파일(874건 통과, 기존 1건 스킵), 레거시 Node 47건, 마이그레이션 무결성 검사(기존 139개 보존 + 신규 2개), ESLint·TypeScript 오류 0건이다.

같은 환경의 Chromium 158(`EDUPLAN_LOCAL_PREVIEW=1`)에서 `scripts/measure-workspace.mjs`로 측정한 결과는 아래와 같다(응답 헤더 포함 `transferSize`, 정적 JS 파일 141개 5,923,544 B, 모든 화면·320~1440px·다크 테마+125% 큰 글씨에서 가로 넘침 없음, JS `pageerror` 0건).

| 화면 | 1440px 요청 수 (전 → 후) | 1440px 전송량 (전 → 후, B) | 390px 요청 수 (전 → 후) | 390px 전송량 (전 → 후, B) |
| --- | ---: | ---: | ---: | ---: |
| 홈 | 47 → 55 | 2,514,320 → 2,506,978 | 53 → 55 | 2,519,541 → 2,506,978 |
| 할 일 | 44 → 41 | 2,510,746 → 2,464,050 | 53 → 50 | 2,518,572 → 2,471,893 |
| 시간표 | 46 → 38 | 2,525,326 → 2,447,840 | 55 → 47 | 2,533,157 → 2,455,685 |
| 수업·평가 | 57 → 50 | 2,734,661 → 2,670,236 | 65 → 58 | 2,742,023 → 2,677,611 |

합성 가상 학교의 단일 방문 측정이므로 실운영 백분위(LCP/INP/CLS)나 실제 인증·원격 DB 지연을 대신하지 않는다. 원격 Supabase 마이그레이션 적용, 실기기 터치 드래그·길게 누르기 및 인쇄 육안 검수, 운영 배포는 사용자 확인 후 별도 진행한다.

## 2026-12-28 · 행 이동과 범위 편집

- 기준은 main 508ff49이다. 주차표·양식, 교육과정 편성, 업무분장, 교직원 명부와 수업배당이 쓰는 src/components/ui/dynamic-table.tsx, dynamic-table.css, sheet-picker.tsx를 확장했다. 행 번호로 범위를 잡고 선택한 행 왼쪽 손잡이, 우클릭 또는 Alt+↑/↓로 옮긴다. 병합이 갈라지는 이동은 막는다. 교육과정표의 편집 순서가 교과군별 인쇄·엑셀 순서와 다르면 출력 순서를 펼쳐 볼 수 있다.
- 키보드와 TableMenu의 별도 붙여넣기 경로를 합쳤다. src/lib/dynamic-table-clipboard.ts에서 크기와 열 형식을 검사하고 sheet-clipboard.ts에서 같은 표의 서식과 원래 선택값을 복원한다. 잘라내기는 붙여넣기가 성공할 때 적용한다. 외부 표는 텍스트로 읽고, 같은 표의 셀 서식 복사는 병합 구조나 열 설정을 바꾸지 않는다. 수식·차트·별도 오피스 엔진을 추가하지 않았다.
- 드롭다운 검색어만 지워도 기존 선택과 메모가 유지된다. 성취기준 코드를 정확히 입력하고 다른 셀로 나가면 연결된다. 일부 문구를 검색한 상태로 다른 셀을 클릭해도 강조한 후보를 임의로 저장하지 않는다. 교육과정 시수는 src/lib/curriculum-sheet.ts에서 학기별 주 수와 표시 반올림을 확인한다.
- 평가요소 표에서 가로 스크롤 영역이 배점 메뉴를 자르던 문제는 ReaderMoreMenu의 기존 src/components/ui/use-toolbar-panel.ts에서 표 안에 있는 메뉴만 화면 위에 띄워 해결했다. 메뉴 초점, 키보드 처리와 닫기 동작은 공유한다. 개편된 과목 검색과 연간·학기 문서 전환, 평가과제 메뉴를 이용해 기존 저장·재열기 검사를 갱신했다.
- 참고한 구현은 [이음오피스](https://github.com/pblsketch/ieumoffice)와 [GenOffice](https://github.com/genspark-ai/genoffice)의 시트 클립보드 처리, [Univer](https://github.com/dream-num/univer)의 행·열 명령과 클립보드다. 외부 코드를 가져오거나 런타임 의존성을 추가하지 않았다.

### 로컬 검증

npm run check와 npm run build를 통과했다. Vitest 867건, 기존 Node 47건, Playwright 70건과 공통 디자인·메뉴 8건이 통과했다. 키보드·드래그, 한글 조합, 터치, 붙여넣기 거부·실행 취소, 병합, 드롭다운 및 연결 과제 저장·복원, 시수, 320~1440px, 큰 글씨, 다크 테마와 출력을 포함한다. 별도 수동 시나리오에서 표 밖으로 채우기를 취소하고 담당자 검색을 지운 뒤 저장·재열기를 확인했다.

Chromium 158로 같은 환경에서 운영용 빌드 전후를 측정했다. scripts/measure-workspace.mjs의 응답 헤더 포함 전송량이며 압축 전 정적 JS는 96개 5,025,317 B에서 96개 5,056,327 B로 변했다. 아래 모든 측정에서 페이지 가로 넘침은 없었다.

| 화면 | 1440px 요청 수 | 전송량 전 → 후 (B) | 390px 요청 수 | 전송량 전 → 후 (B) |
| --- | ---: | ---: | ---: | ---: |
| 홈 | 47 | 2,514,126 → 2,514,320 | 53 | 2,519,345 → 2,519,541 |
| 할 일 | 44 | 2,510,546 → 2,510,746 | 53 | 2,518,376 → 2,518,572 |
| 시간표 | 46 | 2,525,124 → 2,525,326 | 55 | 2,532,958 → 2,533,157 |
| 수업·평가 | 57 | 2,730,316 → 2,734,661 | 65 | 2,737,675 → 2,742,023 |

성취기준 목록 열기와 검색 후 다음 프레임까지의 단일 측정은 1440px에서 각각 12 → 12ms, 1 → 4ms, 390px에서 13 → 17ms, 4 → 10ms였다. 가상 학교의 합성 측정으로 운영 성능 분포를 추정할 수 없다. DB 변경은 없다. 실제 Excel과 Google Sheets 앱의 OS별 클립보드 연동과 로그인한 학교의 저장 권한은 별도 확인 대상이다.

## 2026-12-27 · 공통 표 편집기

- 운영 기준은 `main`의 `f4c749b`이다. 주차표, 양식 설계, 교육과정 편성, 업무분장, 교직원 명부, 수업배당에서 `src/components/ui/dynamic-table.tsx`와 `dynamic-table.css`를 공유한다. 중복된 편집 모드 분기와 과목별 datalist를 제거했다. `TableMenu`와 `TableDataPanel`은 유지한다.
- 한 번 클릭은 선택, F2와 더블클릭은 기존 값 편집이다. 셀에서 바로 입력하면 텍스트를 교체한다. Enter와 Tab은 각각 아래와 오른쪽, Shift 조합은 역방향이다. Alt+↓는 목록이나 달력을 연다. 연속 범위를 복사할 수 있고 Ctrl+클릭으로 추가한 범위는 서식과 지우기를 함께 적용한다. 우측 하단 핸들은 아래·오른쪽 채우기를 지원한다.
- `src/components/ui/sheet-picker.tsx`에서 입력과 선택을 한 곳에서 처리한다. `src/lib/sheet-input.ts`와 `dynamic-table-clipboard.ts`가 단일 입력과 붙여넣기 규칙을 공유한다. 새 드롭다운은 직접 입력을 허용하며 기존 학교 목록의 제한은 유지한다. 학교 성취기준은 코드와 본문으로 검색하며 국가 자료 조회·직접 등록 및 평가 연결은 별도 패널을 유지한다. 같은 항목의 색상과 수동 행 높이는 현재 보기에만 적용한다.
- 가상 학교로 키보드·한글 조합, 다중 선택, 기간 입력, 자동 저장·실패 후 재시도, 시수 병합·해제, 인쇄, 터치와 320~1440px에서 큰 글씨·다크 테마를 확인했다. `tests/e2e/sheet-input.spec.ts`에서 신규 동작을 검증한다. 운영 학교 자료와 인증이 필요한 인수 환경은 사용하지 않았다.

### 로컬 운영용 빌드 측정

같은 장비의 Chromium 158, 새 브라우저 컨텍스트에서 `scripts/measure-workspace.mjs`를 실행했다. 압축 전 JS 전체는 93개 4,880,682 B → 94개 4,935,917 B다. 아래 전송량은 응답 헤더를 포함한 브라우저 transferSize 합계다. 어느 화면에서도 문서 가로 넘침은 없었다.

| 화면 | 너비(px) | 요청 수 | 전송량(B) | load 이벤트(ms) |
| --- | ---: | ---: | ---: | ---: |
| 홈 | 1440 | 46 → 47 | 2,511,113 → 2,512,825 | 926 → 491 |
| 할 일 | 1440 | 43 → 44 | 2,507,491 → 2,509,208 | 252 → 195 |
| 시간표 | 1440 | 45 → 46 | 2,522,119 → 2,523,841 | 242 → 200 |
| 교수학습 | 1440 | 56 → 57 | 2,712,902 → 2,720,552 | 362 → 314 |
| 홈 | 390 | 52 → 53 | 2,516,341 → 2,518,047 | 215 → 227 |
| 할 일 | 390 | 52 → 53 | 2,515,334 → 2,517,036 | 184 → 148 |
| 시간표 | 390 | 54 → 55 | 2,529,957 → 2,531,665 | 213 → 241 |
| 교수학습 | 390 | 64 → 65 | 2,720,279 → 2,727,909 | 235 → 300 |

성취기준 목록을 여는 키 입력에서 다음 프레임까지는 1440px에서 30ms, 390px에서 13ms였다. 본문 일부를 입력한 뒤 다음 프레임까지는 두 너비 모두 2ms였다. 동작 측정은 새 편집기에서만 진행했다. 모두 가상 자료로 한 차례 관찰한 값이며 운영 응답 시간이나 백분위로 해석할 수 없다.

## 1단계 · 기준선

운영 주소의 /api/app-version과 원격 main에서 24b46824781402d9fab2629d423496128c86403c를 확인했다. 기본 브랜치인 과거 복구본은 제외했다. Node 24.22.3, npm 11.19.1, Next.js 16.4.5, React 19.3, Supabase SSR, PostgreSQL, 2 vCPU 환경이다. 시작 시 마이그레이션 130개, 공개 경로의 route.ts 8개, 단위 검증 파일 167개다. 정적 참조 분석에서 운영 파일 466개, 미참조 0개로 나왔다. 이 결과만으로 파일을 삭제하지 않는다.

| 업무 | 현재 원본 및 변경 영향 |
| --- | --- |
| 편집 | teaching/dynamic-lesson-author.tsx → ui/dynamic-table.tsx. 행·열 ID, 셀 확장, 이력과 붙여넣기 경로를 공유한다. 표시 병합은 현재 세로 범위다. |
| 교직원 | school_teachers와 staff_appointments의 관계를 보존한다. 기존 연도별 배정에는 담임 열 하나와 계정 연결이 있다. workspace_members의 관리자와 planning_permissions의 업무별 권한은 분리돼 있다. |
| 교육과정 | curriculum-simple-v5와 curriculum-worksheet의 입학년도별 원본과 확정 이력, 계산 엔진을 보존한다. |
| 시간표 | timetable_documents, timetable_effective_versions와 일과·실시 기록은 수명이 다르다. 편집 중 초기화가 운영본 삭제로 이어져서는 안 된다. |
| 학사·업무 | annual_academic_plans와 공개본, 공동 업무의 연도별 전환 상태가 공존한다. 기존 ID로 기간을 추적해야 한다. |
| 할 일 | school_tasks와 school_task_recipients의 조회에 연도 필터가 있다. 목록은 학교·소유자별로 나뉘고 배포 대상은 시점별 기록이다. |
| 메뉴 | school_menu_items는 학교 단위, user_menu_links와 즐겨찾기는 계정 단위다. 조회 시 기본값을 매번 삽입하면 관리자의 삭제가 취소된다. |

### 검증 방법

- npm ci 후 npm run check와 npm run build를 실행한다. 마이그레이션 검사는 저장소의 기존 파일 무결성을 확인한다. 실제 운영 DB 적용을 보증하지 않는다.
- 로컬 빌드를 EDUPLAN_LOCAL_PREVIEW=1 npm run start -- --hostname 127.0.0.1 로 실행하고 node scripts/measure-workspace.mjs로 측정한다. 매 경로마다 Chromium 컨텍스트를 새로 열고 서비스 워커를 끈다. 전송량에는 문서와 리소스 타이밍 항목을 합산한다. 전체 정적 JS 파일의 디스크 크기와 각 페이지의 실제 전송량은 별도로 비교한다.
- 아래 값은 가상 학교를 연 단일 방문이다. 인증·DB 지연, 실제 모바일 기기와 조작 지연, 실제 방문 75백분위 LCP·INP·CLS는 미측정이다. 실제 사용자 기준 목표는 LCP 2.5초 이하, INP 200ms 이하, CLS 0.1 이하로 구분한다.
- 프록시는 인증된 응답의 private, no-store를 지정한다. service-worker.js는 버전별 오프라인 정적 파일을 저장하고 활성화 때 이전 캐시를 제거한다. 로그아웃 시 알림 정리와 장치별 오프라인 복구는 별도 인수 대상이다.
- 접근 제어 검증은 테스트 계정과 격리 DB로 수행한다. 운영 테이블, RPC, 뷰, 스토리지 전체의 권한 및 실배포 설정은 미검증이다. 법률상 보존·통지, 백업 만료와 자동 삭제는 별도 운영 검토가 필요하다.

### 변경 전 측정

Chromium 156.0.8078.79, 정적 JS 파일 69개, 합계 4,473,880바이트. 8건 모두 문서 너비가 뷰포트를 넘지 않았다. 측정 중 별도 정적 검사가 실행되므로 시간은 비교 참고용이다.

| 화면 | 너비 | 요청 | 전송 바이트 | load ms |
|---|---:|---:|---:|---:|
| home | 1440 | 61 | 2991660 | 5568 |
| tasks | 1440 | 68 | 2996349 | 2547 |
| timetable | 1440 | 68 | 2996540 | 2708 |
| teaching | 1440 | 62 | 2991609 | 3016 |
| home | 390 | 77 | 3005395 | 2820 |
| tasks | 390 | 61 | 2990434 | 2599 |
| timetable | 390 | 77 | 3004357 | 2922 |
| teaching | 390 | 63 | 2993701 | 2202 |

기준선 next build와 타입 검사 통과. ESLint는 시간표 setMessage 의존성 경고 1건. 격리 DB와 함께 planning-domain-guard, school-tasks, personal-workspace 3개 파일의 16건 통과. 전체 회귀 결과는 통합 단계에서 별도 집계한다.

## 단계별 결과

단계별 개별 빌드와 대상 테스트 결과다. 같은 테스트가 여러 단계에서 실행됐으므로 건수를 합산하지 않는다. 각 커밋 직후 feat/eduplan-renewal의 원격 커밋 ID를 대조했다. main 병합과 운영 배포는 수행하지 않았다.

| 단계 | 커밋 | 빌드 | 대상 테스트 | 주요 변경 |
| --- | --- | --- | --- | --- |
| 1 | c083e9e | 성공 | 16건 | 기준선과 측정 스크립트. 전체 기준선 검사에서는 개인 설정 DB 초기화 10초 제한을 초과해 824건 통과, 1건 미실행 |
| 2 | f7de77b | 성공 | 17건 | 주차별 수업 계획의 DynamicTableEditor에 고정 열, 계산 열과 서식·보관 설정을 추가. 보기 전환 스타일 통합 |
| 3 | 5464fb4 | 성공 | 13건 | 교직원 명부 일괄 편집, 업무 자리별 다중 담당자와 기간별 권한, 복수담임, 초대 메일 작성 및 시스템 관리 진입 경로 |
| 4 | 8c0e400 | 성공 | 45건 | 교과군·과목 입력, 3단 머리글, 학기별 운영 주수 편집, 표시 반올림과 계산 정밀도 분리 |
| 5 | 82ff86a | 성공 | 24건 | 7단계, 작성본 자동 저장과 초기화, 수업 배당 공통 표, 단일 N+1 열, 동시 편성 묶음과 배포 차단. 최초 타입 오류 수정 후 재검사 |
| 6 | 45b9b03 | 성공 | 83건 | 전년도 공개본 기반 초안, 공휴일·방학 중복 계산, 기간 행사 이동, 업무계획 읽기 도구와 본문 일괄 등록 |
| 7 | f0e83bf | 성공 | 13건 | 학년도 경계의 할 일 조회, 긴급·일반·완료, 인라인 추가, 수신자 선택 및 사용자별 그룹·깃발 |
| 8 | d0ac4c7 | 성공 | 17건 | 나이스 17개 코드별 기본 메뉴 최초 생성과 기존 학교 적용 SQL. [주소별 확인 결과](REGIONAL_LINKS.md) |
| 9 | 이 문서의 통합 커밋 | 아래 참조 | 아래 참조 | 편집 중 훅 순서, 목록 관리, 개인 설정의 소속 정보, 공개·배포 보호, 응답 헤더, 회귀 검증 및 운영 인수 문서 |

## 삭제 항목

- 업무계획 목록 보기의 schedule-list-view.tsx와 전용 CSS, weekend-visibility.tsx, 목록별 중복 카드 task-list-section.tsx를 제거했다. 목록 선택과 관리, 미니달력, 주간·월간 보기, 인쇄 및 캘린더 연동은 유지한다.
- 시간표의 수동 저장·편성 재개·상단 백업 조작과 배당표의 교육과정 비교·가져오기 경로를 정리했다. 기존 수업 이관·상세 배정과 내부 버전 자료를 보존한다.
- 홈의 개인 교과·부서 입력란을 제거했다. 과거 개인 설정값과 즐겨찾기, 업무 이력, 확정본 및 기존 마이그레이션은 삭제하지 않았다.

## DB·RLS 변경

신규 마이그레이션은 다음 순서로 검토한다. 이 브랜치의 검증에는 로컬 PGlite만 사용했다. 운영 DB 적용이나 기존 학교 실데이터 변경은 없었다.

| 파일 | 데이터와 권한 경계 |
| --- | --- |
| 20261226014350_duty_book.sql | private.duty_revisions와 private.roster_contacts에 RLS를 적용하고 직접 접근을 제한했다. 학교 관리자 전용 RPC와 private.can_plan의 추가 부여·확정본 경로를 구분한다. |
| 20261226015859_personal_task_flags.sql | school_task_flags와 school_task_groups의 RLS가 사용자와 학교를 구분한다. 깃발은 원본 업무가 보이는 사용자만 저장 가능하다. 배포 대상 조회는 기존 명부 함수와 최신 적용 부서를 사용한다. |
| 20261226020424_regional_school_links.sql | schools의 최초 생성 표시, 학교 연결 트리거와 기존 학교 처리 함수. 공통 메뉴 테이블과 기존 RLS를 재사용한다. |
| 20261226063516_publication_guards.sql | 전년도 자동 편성 시 저장 트랜잭션에서 기존 초안·공개본을 다시 확인한다. 미구성 배당이 남은 시간표의 새 배포 행 삽입을 차단한다. |
| 20261226064032_current_personal_assignment.sql | 로그인 계정과 한국 날짜를 기준으로 현재 학교의 재직 명부·담임·적용 업무를 읽는다. 다른 사용자를 지정하는 인수가 없다. |

## 미확정 사항에 적용한 기본값과 남은 범위

| 업무 | 적용한 기본값 | 아직 구현 또는 검증이 필요한 사항 |
| --- | --- | --- |
| 공통 | 기존 학교 ID·기록·편집기·계산 엔진 보존. 학년도에 걸친 할 일은 같은 ID로 조회한다. | 학교 전체의 연도 의존 제거는 부분 완료다. 학사일정·업무계획·명부의 연도별 DB와 API, 전역 선택 경로 일부가 남아 있다. 연도 간 원본 업무가 없으면 다른 연도의 동명 원본과 연결하지 않는다. |
| 명부·업무분장 | 관리자만 명부와 분장을 변경한다. 명부는 일괄 확인 후 즉시 반영하고 분장은 명시적 임시 저장과 확정을 분리했다. 지정일은 한국 시각 0시, 당일 확정은 즉시 적용한다. 버전이 다르거나 기존 예약이 남아 있으면 재확정을 중단한다. 미배정만으로 퇴직·전출시키지 않는다. 기존 추가 권한 경로는 독립 유지한다. | 비교원 직종·상태 확장, 업무분장 안 신규 인물 확인과 상태 검토 팝업, 여러 배정별 담임, 예약 변경·취소, 만료일 및 이양 관리, 모든 관련 메뉴의 복수담임 알림과 권한 회수 검증. 기존 명부의 학년도별 배치 ID 연결 일부가 남아 있다. |
| 계정·운영권 | 기존 인증과 초대 방식을 유지하고 mailto 숨은참조와 내용 복사를 제공한다. 자동 발송·이전·삭제를 켜지 않았다. | 인증 이메일 기반 자동 연결·가입 신청, 동일 학교 복수 공간 관리, 소유권 이전과 복구 코드, 통지·재인증 및 휴면·파기 절차. 72시간 자동 이전과 3년 자동 삭제는 통지·법적 근거·복구 검증이 남아 있다. |
| 교육과정 | 운영 주수 변경 때 마지막 입력 기준을 유지하고 표시용 반올림값을 다시 저장하지 않는다. 기존 특수과목 계산·점검 경로를 유지한다. | 자유 입력 전체 표 전환, 국가 기준 자동 매핑, 원본 복원형 의미 병합, 수업 시수·특수 설정 팝업과 과목 삭제·취소 전 과정, 모든 서식의 왕복 호환성 |
| 시간표 | 작성본 저장은 변경 후 900ms 대기한다. 구성할 활동반과 대상 학급은 사용자가 직접 선택한다. 기존 이관·상세배정 기능을 남기고 배포본과 작성본을 분리했다. | 합반의 특별실 단일 점유, 활동반 구성 해제·배당 재연결, 전체 교사 매트릭스, 세부 연속 블록·공통 일과·운영본 재배포와 모바일 인수 검증 |
| 일정·업무계획 | 자동 편성은 전년도 실제 일수를 목표로 삼는다. 기존 초안을 덮어쓰지 않고 공휴일이 없으면 저장하지 않는다. 학기 균형을 먼저 고려하고 부족한 일수는 검토 대상으로 남긴다. 기간 전체를 28일 범위에서 이동하며 동률이면 앞당긴다. 학급별 재지정이 필요한 행사는 제외한다. 일괄 입력은 신규 등록만 지원한다. | 학교 유형별 법정 수업일수, 방학 경계·종속 행사, 수요일 연휴 확장, 학급 ID 재연결, 연속 날짜 기반 공개와 즉시 반영, 달력 세부 디자인과 인쇄 |
| 할 일 | 마감 이틀 전부터 기한 초과까지 자동 긴급이다. 수동 표시만 해제해도 기한 조건이 남으면 긴급 상태가 유지된다. 연결된 재직 교원을 기준으로 새 배포 대상을 중복 제거한다. 이전 배포의 수신자는 소급 변경하지 않는다. | 비교원 포함 전체 교직원 그룹과 복수 역할의 완전한 연동. 완료 내역은 기존 30일 정책을 유지한다. 과거 연도 조회 범위가 커진 학교의 쿼리 비용을 추가 측정해야 한다. |
| 학교 링크 | 학교 업무 그룹이 없거나 교육청 코드가 불명확하면 자동 생성하지 않는다. 관리자 변경과 중복 항목을 보존한다. | 업무망 로그인과 17개 교육청의 공식 주소 최종 확인, 광주·전남 코드 개편 여부, 운영 중인 학교의 커스텀 메뉴·즐겨찾기 실데이터 검증 |
| 안정화 | 빌드와 회귀 테스트는 합성 데이터 환경에서 수행한다. [보안 지침](../SECURITY.md)과 [ASVS 검증표](ASVS.md)를 구분해 제공한다. | 실제 사용자 75백분위·DB 실행 계획, 보안 전수 검토, 접근성 실기기 검증과 법률 검토는 남아 있다. |

## 통합 회귀 결과

- 최종 next build와 타입 검사 통과. 이전 빌드에서 발견한 주수 편집기의 조건부 React 훅을 수정했다. 전체 ESLint와 이후 변경 파일 린트가 통과했다. 이력 검사는 기준 124개 보존과 그 이후 11개를 확인했다. 이 중 이번 브랜치의 추가 파일은 5개다. 소스 검사 850개 중 도달 불가 파일은 0개다.
- 첫 npm run check는 실행 중 추가한 개인 설정 스키마의 참조 오류로 홈 조회 1건이 실패했다. 해당 파일 4건과 DB·기능 47건을 별도로 재실행했다. 이후 npm test 재실행에서 Vitest 171개 파일 840건 및 Node 시간표 관련 47건이 전부 통과했다. 각 검사 단계는 별도 실행을 포함한다.
- Playwright로 로컬 프로덕션 빌드와 가상 학교를 검증했다. 첫 82건 중 79건이 통과했다. 기존 할 일 카드 제목, 폐지된 도구 모음 선택지, 명부가 비었을 때의 중복 버튼으로 실패한 3건은 수정 후 모두 통과했다.
- 추가 검사에서 교육과정·일정·시간표 보기 전환, 개인 설정과 즐겨찾기 보존, 학교 배포 업무와 개인 목록, 모바일 입력, 빠른 완료와 취소·실패 복구, 일괄 등록과 입력 보존, 응답 헤더를 확인했다. 320px 큰 글씨 화면의 할 일 폼이 20px 넘치던 문제와 홈 요약에서 기한 초과 항목이 밀리던 문제를 수정했다.
- GitHub의 원격 CI 전체 실행, 실제 학교 가입과 메일 전달, 운영 DB 이관과 배포는 수행하지 않았다. 모의 데이터의 결과를 운영 검증으로 간주하지 않는다. 외부 링크 확인은 인터넷 접속 결과만 기록했다.
- 추가 Playwright 19건 중 최초 14건 통과, 5건 실패. 로컬 첫 화면의 Supabase 환경변수 미설정 처리, 달력의 날짜 선택·미니달력 동작, 할 일의 홈 긴급 표시·모바일 폭을 수정하고 실패 5건을 재실행해 통과했다. 연말 주간 이동을 추가 검증할 때 전달과 당월의 같은 일자를 함께 찾던 선택자를 수정했다. 월 경계·월 내부·연도 경계 3건이 모두 통과했다. 위 브라우저 검사는 중복과 재실행을 포함한 선별 검사다.
- 보안 검증표 253개 중 로컬 범위 충족 2개, 미충족 1개, 해당 없음 7개, 미검증 243개다. 미충족은 스크립트와 리소스에 대한 CSP 신뢰 원본 제한이다. 현재 CSP는 프레임을 같은 출처로 제한한다.

## 빌드와 화면 성능 비교

Chromium 156.0.8078.79에서 같은 가상 학교를 열었다. 정적 JS는 69개에서 78개로, 4,473,880바이트에서 4,580,134바이트로 변했다. 증감은 +106,254바이트(+2.37%)다. 파일 수와 전체 크기가 증가했으므로 번들 경량화 목표는 달성하지 못했다.

| 메뉴 | 너비 | 요청 수 전 → 후 | 전송 바이트 전 → 후 | load 이벤트 ms 전 → 후 | 문서 넘침 여부 |
| --- | --- | --- | --- | --- | --- |
| home | 1440 | 61 → 64 | 2,991,660 → 2,998,007 | 5568 → 4213 | 없음 |
| tasks | 1440 | 68 → 64 | 2,996,349 → 2,996,995 | 2547 → 3263 | 없음 |
| timetable | 1440 | 68 → 70 | 2,996,540 → 3,000,800 | 2708 → 2199 | 없음 |
| teaching | 1440 | 62 → 72 | 2,991,609 → 3,002,245 | 3016 → 2393 | 없음 |
| home | 390 | 77 → 79 | 3,005,395 → 3,009,650 | 2820 → 1914 | 없음 |
| tasks | 390 | 61 → 79 | 2,990,434 → 3,008,635 | 2599 → 1882 | 없음 |
| timetable | 390 | 77 → 79 | 3,004,357 → 3,008,618 | 2922 → 1911 | 없음 |
| teaching | 390 | 63 → 80 | 2,993,701 → 3,009,591 | 2202 → 1924 | 없음 |

전후 모두 서비스 워커 없이 새 브라우저 컨텍스트를 사용했다. 최초 방문 한 번씩 측정했으며 CPU 경합과 프리페치 시점이 다르다. 이 값에서 실제 로그인 지연, 상호작용 성능 개선이나 운영 사용자 75백분위를 추론할 수 없다. 다음 비교는 같은 부하에서 메뉴별 반복 표본과 실사용 데이터를 따로 수집해야 한다.

## 변경량과 파일 목록

기준 커밋 24b4682와 통합 변경분 사이의 Git numstat 합계다. 문서 줄 수에는 이 절과 파일 목록을 포함한다.

| 구분 | 파일 수 | 추가 | 삭제 | 순증감 |
| --- | --- | --- | --- | --- |
| 운영 코드 | 55 | 1244 | 1154 | +90 |
| DB 마이그레이션 | 5 | 366 | 0 | +366 |
| 테스트 | 22 | 394 | 133 | +261 |
| 문서 | 5 | 657 | 0 | +657 |
| 측정·CI | 2 | 37 | 0 | +37 |
| 잠금 파일 | 0 | 0 | 0 | +0 |
| 생성물 | 0 | 0 | 0 | +0 |

### Phase 1

- 추가 `docs/RENEWAL.md`
- 추가 `scripts/measure-workspace.mjs`

### Phase 2

- 수정 `src/app/design-components.css`
- 수정 `src/components/ui/dynamic-table.css`
- 수정 `src/components/ui/dynamic-table.tsx`
- 수정 `src/lib/dynamic-table.ts`
- 추가 `tests/unit/calculated-columns.test.ts`

### Phase 3

- 수정 `src/app/operations-actions.ts`
- 추가 `src/components/features/duty-book.tsx`
- 추가 `src/components/features/roster-sheet.tsx`
- 수정 `src/components/features/settings.tsx`
- 수정 `src/components/features/staff-organization.tsx`
- 수정 `src/components/features/staffing.tsx`
- 수정 `src/lib/database.types.ts`
- 추가 `supabase/migrations/20261226014350_duty_book.sql`
- 수정 `tests/e2e/staffing-responsive.spec.ts`
- 수정 `tests/e2e/workspace-integration.spec.ts`
- 추가 `tests/unit/duties.test.ts`

### Phase 4

- 수정 `src/components/features/curriculum-enhanced-controls.tsx`
- 수정 `src/components/features/curriculum-enhanced.css`
- 수정 `src/components/features/curriculum-simple-v5.tsx`
- 수정 `src/components/features/curriculum-worksheet.tsx`
- 수정 `src/lib/curriculum-design.ts`
- 수정 `src/lib/curriculum-engine.ts`
- 수정 `tests/e2e/curriculum-flow.spec.ts`
- 수정 `tests/e2e/curriculum-reliability.spec.ts`
- 수정 `tests/e2e/curriculum-responsive.spec.ts`
- 수정 `tests/unit/curriculum-paired-hours.test.ts`

### Phase 5

- 수정 `legacy/workspace/components/AcademicPlanner.jsx`
- 추가 `legacy/workspace/components/AllocationSheet.jsx`
- 수정 `legacy/workspace/components/TeacherHoursGrid.jsx`
- 수정 `legacy/workspace/components/TimetableAudit.jsx`
- 수정 `legacy/workspace/components/TimetableStudio.jsx`
- 수정 `src/components/features/timetable.css`
- 수정 `src/components/features/timetable.tsx`
- 추가 `src/lib/allocation-sheet.ts`
- 수정 `src/lib/school-operations.ts`
- 수정 `src/lib/timetable-bridge.ts`
- 추가 `tests/unit/allocation-sheet.test.ts`

### Phase 6

- 수정 `src/app/actions.ts`
- 수정 `src/components/common.tsx`
- 수정 `src/components/features/academic-calendar.tsx`
- 추가 `src/components/features/calendar-proposal.tsx`
- 삭제 `src/components/features/schedule-list-view.css`
- 삭제 `src/components/features/schedule-list-view.tsx`
- 수정 `src/components/features/school-plan-readers.tsx`
- 수정 `src/components/features/shared-work-dialog.tsx`
- 삭제 `src/components/features/weekend-visibility.tsx`
- 추가 `src/lib/calendar-rollover.ts`
- 추가 `tests/unit/calendar-rollover.test.ts`

### Phase 7

- 수정 `src/app/school-task-actions.ts`
- 수정 `src/components/features/my-tasks.css`
- 수정 `src/components/features/my-tasks.tsx`
- 추가 `src/components/features/quick-task.tsx`
- 수정 `src/components/features/school-task-form.tsx`
- 삭제 `src/components/features/task-list-section.tsx`
- 수정 `src/components/features/task-modals.tsx`
- 수정 `src/components/features/task-row.tsx`
- 수정 `src/lib/database.types.ts`
- 수정 `src/lib/school-tasks-data.ts`
- 수정 `src/lib/school-tasks.ts`
- 수정 `src/lib/task-client-store.ts`
- 추가 `supabase/migrations/20261226015859_personal_task_flags.sql`
- 수정 `tests/e2e/school-tasks.spec.ts`
- 수정 `tests/unit/school-tasks.test.ts`

### Phase 8

- 추가 `docs/REGIONAL_LINKS.md`
- 수정 `src/lib/database.types.ts`
- 추가 `supabase/migrations/20261226020424_regional_school_links.sql`
- 수정 `tests/unit/school-menu.test.ts`

### Phase 9

- 수정 `.github/workflows/main-checks.yml`
- 수정 `AGENTS.md`
- 추가 `SECURITY.md`
- 추가 `docs/ASVS.md`
- 수정 `docs/RENEWAL.md`
- 수정 `next.config.ts`
- 수정 `src/app/page.tsx`
- 수정 `src/app/recovery-preview/operations-preview.tsx`
- 수정 `src/components/features/curriculum-enhanced-controls.tsx`
- 수정 `src/components/features/my-tasks.css`
- 수정 `src/components/features/my-tasks.tsx`
- 수정 `src/components/features/personal-workspace-card.css`
- 수정 `src/components/features/personal-workspace-card.tsx`
- 수정 `src/components/features/school-plan-readers.tsx`
- 수정 `src/components/features/staff-organization.tsx`
- 수정 `src/lib/database.types.ts`
- 수정 `src/lib/personal-workspace-data.ts`
- 수정 `src/lib/personal-workspace.ts`
- 수정 `src/lib/task-client-store.ts`
- 추가 `supabase/migrations/20261226063516_publication_guards.sql`
- 추가 `supabase/migrations/20261226064032_current_personal_assignment.sql`
- 수정 `tests/e2e/design-system.spec.ts`
- 수정 `tests/e2e/home-dashboard-responsive.spec.ts`
- 추가 `tests/e2e/response-headers.spec.ts`
- 수정 `tests/e2e/schedule-responsive.spec.ts`
- 수정 `tests/e2e/shared-toolbar.spec.ts`
- 수정 `tests/e2e/shared-work.spec.ts`
- 수정 `tests/e2e/task-notification-ui.spec.ts`
- 수정 `tests/unit/duties.test.ts`
- 수정 `tests/unit/school-tasks.test.ts`
- 수정 `tests/unit/school-workspace-publications.test.ts`
- 수정 `vitest.config.mts`
