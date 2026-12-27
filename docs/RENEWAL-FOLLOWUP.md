# EduPlan 후속 개편과 운영 전 검증

[1~9단계 검증 기록](RENEWAL.md) 이후의 작업이다. 비교 기준은 `70107b2`이고 작업 브랜치는 `feat/eduplan-renewal`이다. 각 커밋에서 빌드와 해당 영역의 회귀 검사를 실행했다. 커밋 범위는 아래 표와 같으며 전체 마스터 명세의 인수 완료를 뜻하지 않는다.

## 운영 배포 결과

[PR 157](https://github.com/seonu9912-afk/eduplan/pull/157)의 [GitHub 검증](https://github.com/seonu9912-afk/eduplan/actions/runs/51982294621)과 병합 후 공식 주소의 앱 버전에서 운영 커밋 `0373351`과 배포 ID `dpl_FVnSErJGWSLqDXVsd4UbbYs1xZwd`를 확인했다. 운영 [DB 이력](MIGRATION_HISTORY.md) 139건을 대조했다. 운영 DB 변경 전 별도 보관한 항목은 메뉴 위치와 함수·제약 정의 등으로 제한된다. 운영 전체 백업은 생성하지 않았다.

격리된 로컬 Supabase와 합성 계정으로 학교 업무 배포·수신·완료·취소, 공개 업무 연결, 모바일 학교 선택 등 브라우저 시나리오 3건을 통과했다. 운영 사이트에서는 비로그인 경로와 버전만 확인했다. 아래 독립 SQL 검사의 기존 실패는 별도 추적한다.

## 단계별 결과

| 단계 | 커밋 | 검사 | 구현한 범위 |
| --- | --- | --- | --- |
| 10 | 9dbe208 | 빌드, 단위 25건 | 홈·할 일의 서울 기준 학년도, 학사일정·업무계획 날짜 이동과 3월 경계 공개 일정 조회 |
| 11 | 3205b80 | 빌드, 단위 22건 | 최신 발령을 통한 업무 권한 판단, 파견·계약 종료, 업무분장 초안 자동 저장과 예약 취소, 미배정 목록 확인 |
| 12 | f6a64d8 | 빌드, 단위 22건 | 인증된 본인 이메일로 연결 가능 학교 조회와 선택, 공동 관리자 지정 제한, 명시적 이양과 이력 |
| 13 | 48efaa8 | 빌드, 단위 18건 | 일반 교과군별 시수 병합과 해제, 기존 기준 시수·선택과목 계산 보존 |
| 14 | b8d276b | 빌드, 단위 20건 | 일반 배당 합반·해제, 활동반 구성 해제, 특별실 1회 점유, 4시수의 2+1+1 및 2+2 구별 |
| 15 | 3e392b5 | 빌드, 단위 31건, 브라우저 4건 | 방학 경계와 수요일 공휴일, 주간·월간 날짜 상태, 오늘 표시와 요일 정렬 |
| 16 | 2667866 | 빌드, 단위 31건 | 업무 배포 부서 연동, 여러 담임 및 수업 교사의 변경·취소 알림 |
| 17 | acef812 | 빌드, 단위 20건 | 17개 교육청 가상 학교에서 링크 생성·순서 검사, [외부망 확인 결과](REGIONAL_LINKS.md), 새 탭 안내 통일 |
| 18 | 이 문서의 커밋 | 통합 검사 결과 참조 | 화면별 지연 로딩, 할 일과 알림의 불필요한 교과 조회 제거, 미확인 알림의 연도 경계, 응답 보안 헤더 |

앞 단계의 검사 건수에는 공통 회귀 사례가 반복 포함돼 있다. 변경 파일은 각 커밋에서 `git show --name-status`로 확인할 수 있다.

## 기능별 결정과 남은 일

| 영역 | 적용 기준과 영향 | 남은 일 |
| --- | --- | --- |
| 기간과 조회 | 홈과 할 일은 URL의 과거·미래 연도에 고정되지 않는다. 주간 경계 양쪽 최대 6일의 공개 일정과 등록 업무를 표시한다. 기존 발령·일정·배포 ID와 작성본을 보존한다. | 학사일정과 공동 업무의 저장은 여전히 기존 연도별 API를 쓴다. 2월에서 3월까지 한 기간을 생성·수정하고 달력 피드와 검색에서도 동일 ID로 추적하는 전환이 남았다. |
| 명부와 권한 | 업무분장은 변경 후 1.5초에 초안만 저장한다. 확정은 명시적으로 수행한다. 예약은 서울 날짜 기준이며 중복 예약을 거부한다. 취소 시 직전 운영 권한과 새 초안을 보존한다. 최신 발령의 재직·계정 연결을 검사한 후 업무 권한을 부여한다. 별도 부여한 권한은 독립적이다. | 직종·직무 전체 필드, 한 자리에서 신규 인명 붙여넣기와 동명이인 확인, 휴직·복직과 명부 일괄 확정, 추가 권한 만료, 예약 시점의 인사 변경 일괄 적용이 남았다. 복수담임은 같은 반을 맡는 여러 교사를 지원하며 한 발령의 담임 학급은 하나다. |
| 계정 | 인증 이메일 일치가 학교별로 한 건이며 재직 중이고 계정이 비어 있는 경우에만 후보로 제시한다. 연결 직전에 서버에서 재검증한다. 기존 초대도 유지한다. 총괄 관리자만 공동 관리자를 지정하고 다른 공동 관리자에게 직접 이양할 수 있다. 이전 관리자는 공동 관리자로 남는다. | 학교 검색·가입 승인, 같은 나이스 코드의 복수 공간 개설, 운영권 요청·복구 코드, 재인증과 안전한 통지, 휴면 및 파기 범위 검토가 남았다. 미응답 자동 이전과 미사용 자동 삭제를 실행하는 작업은 등록하지 않았다. |
| 교육과정 | 교과군 및 과목 입력은 수업계획의 DynamicTableEditor를 사용한다. 병합은 CurriculumWorksheet에서 기존 엔진의 일반 편성·자유학기 시수, 조정, 선택 이수 결과를 구분해 파생한다. 해제하면 원래 셀을 다시 편집한다. 운영 주수 변경은 마지막 직접 입력한 단위를 유지한다. | 전 열 통합 편집기와 자유 입력 교과군 기준 매핑, 임의 범위 병합, 과목 삭제와 연관 설정 통합 복원, 특수 설정 최초 입력 팝업이 남았다. 기존 전용 편집 화면과 설정은 보존했다. |
| 시간표 | 수업 구성은 기존 group 및 additionalTeachers를 이용한다. 동일 과목·시수·공간·고정 조건의 일반 배당만 합반으로 묶으며 해제 시 그룹에 보존한 원본을 복구한다. 기존 배치와 충돌하면 해제를 차단한다. 활동반은 별개 공간 사용으로 검사한다. | 일부 시수만 묶는 합반, 기존 배치가 있는 구성의 일괄 재조정, 전체 교사 매트릭스와 터치 이동, 공통 일과 자료의 기간별 쓰기 통합 및 운영 배포 호환성 검증이 남았다. |
| 자동 편성 | 전년도 실제 수업일수, 휴업일 합집합과 명시적인 수업일 예외를 사용한다. 하루 연휴 후보를 먼저 배정하고 이틀 여유가 있으면 수요일 공휴일도 고려한다. 기간 전체가 같은 학기에서 배치 가능한 가장 가까운 날을 앞날 우선으로 최대 28일 탐색한다. 공휴일은 방학보다 우선 표시한다. | 종속 행사의 상대 간격, 양립 가능한 행사별 충돌 기준, 전년도 학급 ID 재연결, 학교급별 법정 기준과 공휴일 확정 상태 검증이 남았다. 수업일수가 맞지 않을 때 방학을 임의 변경하지 않는다. |
| 할 일과 알림 | 기존 배포 대상은 소급 변경하지 않는다. 새 배포에서 고유 교직원 ID와 확정 부서를 사용한다. 수업 변경 일괄 확정·복구 트랜잭션 안에서 담당·공동 교사와 모든 해당 담임의 계정을 중복 제거한다. 각 수신자 관련 날짜·교시·반·변경 유형만 안내한다. | 현재 배포 명부는 연결된 재직 교원 기준이다. 비교원까지 포함하는 전체 교직원 그룹, 학교 전환 후 실제 푸시 수신과 구독 해지, 연도별 명부가 비어 있는 학교의 전체 연동을 추가 검증해야 한다. |
| 기본 링크 | 새 탭 안내를 통일했다. 정적 매핑 검사는 CI에서 오프라인으로 실행한다. 외부 응답 결과와 관계없이 관리자 순서·삭제 이력은 유지한다. | 업무망 인증과 공식 URL 확인, 특히 광주·전남 코드 개편 여부는 외부 개발 환경에서 확정할 수 없다. |

## DB와 권한

기존 마이그레이션을 수정하지 않았다. 다음 네 파일을 새로 추가했다. 격리한 PGlite 인스턴스의 합성 자료로 검증했다. 일부 테스트에서는 Supabase 인증과 확장 기능을 대체했다. 18단계 코드 검사 시점에는 운영 프로젝트에 신규 SQL을 적용하거나 DB를 초기화하지 않았다. 운영 전환 결과는 별도 배포 기록에서 관리한다.

| 파일 | 변경 내용 |
| --- | --- |
| 20261226120551_duty_continuity.sql | 기존 업무분장 RLS를 유지하고 취소 일시·원래 적용일·취소자를 보존한다. 관리자 검사와 버전 확인, 교직원 상태 제약 조건을 보완한다. |
| 20261226120953_verified_school_link.sql | 이메일 조회 인덱스, 본인용 학교 연결 및 총괄 관리자 이양 RPC를 추가한다. 이력은 private.owner_transfers에서 RLS와 직접 접근 회수로 보호한다. |
| 20261226122401_duty_audience.sql | 업무분장 과거 발령과 현재 배포 명부를 같은 학교의 teacher_id로 연결한다. |
| 20261226122424_daily_homeroom_notices.sql | 기존 일괄 변경 알림 함수와 유일성 인덱스를 재사용한다. 인증 사용자는 이 내부 함수를 직접 호출할 수 없다. |

운영 전에는 격리된 Supabase 프로젝트에 순서대로 적용하고 실제 인증 계정의 학교별 RLS, 한 학교에 복수 계정 연결, 권한 회수와 이양, 이메일 인증 변경, 예약 취소 충돌, 푸시 수신을 검증한다. 운영 DB의 이력·백업과 복구 가능성을 확인하고 별도 배포 절차를 따른다. [보안 검증표](ASVS.md)의 미검증 항목과 법률·보존 의무는 남아 있다.

## 성능 측정

로컬 프로덕션 빌드와 Chromium 156을 사용했다. 각 방문은 서비스 워커를 비활성화한 새 브라우저 컨텍스트에서 한 번씩 측정했다. 비교 대상은 9단계와 18단계의 같은 가상 학교 경로다. 첫 화면에서 불필요한 관리 기능과 개발용 미리보기 모듈을 나눠 로드했다. 업무와 알림 메뉴에서 교과·교과군 조회 두 건을 생략했다. 소속 학교와 본인 ID로 미확인 알림을 조회하고 원래 연도의 학사일정·시간표를 연다.

| 화면 | 너비 | 요청 수 | 전송량 B | load 이벤트 ms | 문서 넘침 |
| --- | --- | --- | --- | --- | --- |
| home | 1440 | 64 → 47 | 2,998,007 → 2,512,489 | 4213 → 2389 | 없음 |
| tasks | 1440 | 64 → 44 | 2,996,995 → 2,508,870 | 3263 → 1422 | 없음 |
| timetable | 1440 | 70 → 46 | 3,000,800 → 2,523,502 | 2199 → 1428 | 없음 |
| teaching | 1440 | 72 → 57 | 3,002,245 → 2,713,572 | 2393 → 1800 | 없음 |
| home | 390 | 79 → 53 | 3,009,650 → 2,517,711 | 1914 → 1434 | 없음 |
| tasks | 390 | 79 → 53 | 3,008,635 → 2,516,698 | 1882 → 1557 | 없음 |
| timetable | 390 | 79 → 40 | 3,008,618 → 2,519,675 | 1911 → 2547 | 없음 |
| teaching | 390 | 80 → 65 | 3,009,591 → 2,720,934 | 1924 → 2957 | 없음 |

정적 JS 전체 크기는 78개 4,580,134바이트에서 94개 4,912,170바이트로 7.25% 증가했다. 첫 방문 전송량과 요청 수는 위 표의 여덟 경우 모두 감소했다. 빌드 전체 용량 감축은 달성하지 못했다. 측정 시 CPU 부하와 사전 로드 시점이 달랐다. 이 표만으로 로딩 시간 개선을 판단할 수 없다. 운영 중인 학교의 실제 사용자 75백분위 Core Web Vitals는 미측정이다.

## 통합 검사 결과

- Node 24에서 프로덕션 빌드 및 `npm run check`를 실행했다. 마이그레이션 이력 124건과 추가 파일 15건, 교육청 주소 51개 형식, 소스 493개 참조, 타입 검사, ESLint, Vitest 171개 파일 852건, 기존 시간표 테스트 47건을 통과했다.
- 첫 Chromium 검사 20건 중 17건 통과, 인증용 계정이 필요한 학교 배포 업무 1건 건너뜀, 교육과정 2건 실패였다. 좁은 교과군에서 표가 2px로 줄거나 포인터를 누르는 동안 도구 모음 높이가 바뀌던 문제를 수정했다. 주당 시수 표시 검사는 소수 첫째 자리와 총시수 보존을 따로 검증한다. 두 실패 사례 모두 수정 후 통과했다.
- 최종 수정 후 다시 빌드하고 관련 단위 29건과 린트를 통과했다. PC 과목 등록부터 교육과정표 조회, 390px 터치 입력 및 취소, 주차별 편집기의 방향키와 F2까지 Chromium 3건을 재검증했다. 저장 실패 복구, 학교스포츠클럽 엑셀, 320px 공동 업무 입력, 390px 및 1440px 달력·시간표도 별도로 확인했다. 모든 화면의 다크 모드, 큰 글자, 인쇄와 실제 기기는 미검증이다.
- `src/components/ui/dynamic-table.tsx`의 기존 셀 입력, 표 너비 자동 맞춤, 단축키와 행 편집을 `src/components/features/curriculum-simple-v5.tsx`에서 재사용했다. 공통 편집기는 선택 개수 표시 공간을 미리 확보한다. 업무분장과 배당표에도 영향을 준다. 시수 계산과 병합은 `src/components/features/curriculum-worksheet.tsx`에서 유지한다. `src/components/workspace-app.tsx`는 기존 공통 사이드바와 본문을 유지하고 선택한 기능만 불러온다.

## 삭제 항목

구성원 권한 변경에 따른 암묵적인 운영권 이전, 미확인 알림의 단일 학년도 제한, 할 일과 알림의 중복 교과 조회, 과목 등록에서 쓰던 textarea 전용 스타일과 공통 표를 침범하던 버튼 스타일을 제거했다. 파일 전체 삭제, 기존 이력 SQL 수정, 운영 자료 일괄 삭제는 없다.

## 변경량과 파일 목록

기준 커밋 70107b2와 통합 변경분 사이의 Git numstat 합계다. 현재 단계까지 집계했다. 문서 줄 수에는 이 절과 파일 목록을 포함한다.

| 구분 | 파일 수 | 추가 | 삭제 | 순증감 |
| --- | --- | --- | --- | --- |
| 운영 코드 | 34 | 459 | 112 | +347 |
| DB 마이그레이션 | 4 | 245 | 0 | +245 |
| 테스트 | 13 | 252 | 16 | +236 |
| 문서 | 4 | 207 | 0 | +207 |
| 측정·CI | 1 | 36 | 0 | +36 |
| 잠금 파일 | 0 | 0 | 0 | +0 |
| 생성물 | 0 | 0 | 0 | +0 |

### Phase 10

- 수정 `src/app/app/[workspaceId]/[section]/page.tsx`
- 수정 `src/components/features/school-plan-readers.tsx`
- 수정 `src/lib/data.ts`
- 수정 `src/lib/models.ts`
- 수정 `src/lib/schedule-dates.ts`
- 수정 `src/lib/school-schedule.ts`
- 수정 `tests/unit/school-schedule.test.ts`

### Phase 11

- 수정 `src/app/operations-actions.ts`
- 수정 `src/components/features/duty-book.tsx`
- 수정 `src/components/features/roster-sheet.tsx`
- 수정 `src/components/features/staffing.tsx`
- 수정 `src/lib/database.types.ts`
- 수정 `src/lib/staffing.ts`
- 추가 `supabase/migrations/20261226120551_duty_continuity.sql`
- 수정 `tests/unit/duties.test.ts`

### Phase 12

- 수정 `src/app/actions.ts`
- 수정 `src/components/features/members.tsx`
- 수정 `src/components/features/workspace-forms.tsx`
- 수정 `src/lib/database.types.ts`
- 추가 `supabase/migrations/20261226120953_verified_school_link.sql`
- 수정 `tests/unit/school-tasks.test.ts`

### Phase 13

- 수정 `src/components/features/curriculum-worksheet.tsx`
- 수정 `src/lib/curriculum-engine.ts`
- 수정 `tests/unit/curriculum-v3-engine.test.ts`

### Phase 14

- 수정 `legacy/workspace/components/AllocationSheet.jsx`
- 수정 `legacy/workspace/components/TimetableStudio.jsx`
- 수정 `legacy/workspace/lib/timetable-solver.js`
- 수정 `src/lib/allocation-sheet.ts`
- 수정 `tests/unit/allocation-sheet.test.ts`

### Phase 15

- 수정 `src/app/schedule-design.css`
- 수정 `src/components/features/calendar-reader-layout.css`
- 수정 `src/components/features/school-plan-readers.tsx`
- 수정 `src/lib/calendar-rollover.ts`
- 수정 `src/lib/school-schedule.ts`
- 수정 `tests/e2e/design-system.spec.ts`
- 수정 `tests/unit/calendar-rollover.test.ts`
- 수정 `tests/unit/school-schedule.test.ts`

### Phase 16

- 수정 `src/components/features/school-task-form.tsx`
- 추가 `supabase/migrations/20261226122401_duty_audience.sql`
- 추가 `supabase/migrations/20261226122424_daily_homeroom_notices.sql`
- 수정 `tests/unit/daily-operation-batch-confirmation.test.ts`
- 수정 `tests/unit/school-tasks.test.ts`

### Phase 17

- 수정 `docs/REGIONAL_LINKS.md`
- 수정 `package.json`
- 추가 `scripts/check-regional-links.mjs`
- 수정 `src/components/workspace-app.tsx`
- 수정 `tests/unit/school-menu.test.ts`

### Phase 18

- 수정 `SECURITY.md`
- 추가 `docs/RENEWAL-FOLLOWUP.md`
- 수정 `docs/RENEWAL.md`
- 수정 `next.config.ts`
- 수정 `src/app/recovery-preview/preview.tsx`
- 수정 `src/components/features/curriculum-simple-v5.css`
- 수정 `src/components/features/curriculum-simple-v5.tsx`
- 수정 `src/components/features/notification-center.tsx`
- 수정 `src/components/ui/dynamic-table.tsx`
- 수정 `src/components/workspace-app.tsx`
- 수정 `src/lib/data.ts`
- 수정 `src/lib/operations-data.ts`
- 수정 `tests/e2e/curriculum-flow.spec.ts`
- 수정 `tests/e2e/curriculum-reliability.spec.ts`
- 수정 `tests/e2e/response-headers.spec.ts`
- 수정 `tests/unit/section-loading.test.ts`

## 운영 전환 사전 검사

운영 출처는 `24b4682`, 전환 전 공식 주소의 배포 ID는 `dpl_E4bEcK9R25SqXQspdQsEgTXK8Mwc`였다. Supabase의 적용 이력 130건을 대조했다. 기존 검증표의 124건은 저장된 문장 해시와 일치했고 이후 여섯 건은 SQL 파일의 Git 해시와 일치했다. 실제 적용 시각은 `supabase/migration-history.json`에 기록하고 파일명은 보존했다. 이번 개편의 신규 SQL은 1~9단계 5건과 10~18단계 4건이다.

호스팅된 검증 프로젝트는 무료 프로젝트 한도로 중지 상태를 유지했다. 로컬 Supabase PostgreSQL 17, GoTrue와 PostgREST에서 신규 설치로 139개 SQL 파일을 적용했다. 디스크 용량을 고려해 쓰지 않는 과거 wrappers 확장을 로컬 이미지에서 제외했다. 가상 계정 두 개로 로그인, 학교 생성, 6학급 등록, 업무분장 초안 저장, 다른 학교 읽기·쓰기 차단, 학사일정 저장 및 재로그인을 확인했다. Chromium에서 인증 후 홈, 할 일, 학사일정, 수업·평가, 시간표와 알림을 열고 달력 PDF 생성을 확인했다. 실제 학교의 자료와 인증값을 사용하지 않았다.

`supabase/tests/rls.sql`의 29개 검사와 두 운영권 이양 시나리오가 통과했다. `school_lifecycle_a.sql`, `year_rollover_a.sql`은 총괄 관리자 삭제를 통한 이양을 제거하고 명시적 이양 후 소속 해제까지 검증한다. 기존 학교의 계정·업무분장·실제 권한에는 이 검사 자료를 쓰지 않는다.

트랜잭션을 롤백하는 별도의 SQL 59개 중 39개가 통과했다. 같은 인스턴스의 별도 DB에 기존 130개를 구성해 비교했다. 두 번째 DB에는 인스턴스당 한 곳에서만 실행되는 pg_cron을 설치하지 않았다. 아래 20개는 기존 버전과 개편본의 첫 오류가 같았다. 현행 기준과의 불일치와 기능 결함을 추가로 구분해야 한다. 기존 검사 실패를 성공으로 집계하지 않았다.

- 운영일·운영 교시 및 공개 버전 검사는 `adverse_staff_cover`, `adverse_timetable_calendar`, `integrated_july_handover_guard`, `integrated_sports_postponement`, `integrated_two_school_teacher`, `timetable_lifecycle_a`, `timetable_linked_swap_guard`에서 실패했다.
- 학교 공유 문서의 조회·제출 검사는 `adverse_teaching_publication`, `teaching`, `assessment_school_scenarios`, `assessment_score_policy`, `assessment_submission_rules`, `distinct_response_scores`, `submission_class_metadata`, `submission_cross_curricular_snapshot`, `submission_format_snapshot`, `submission_item_corrections`, `submission_policy_snapshot`, `written_score_modes`에서 실패했다. 같은 학교에 공유한 문서는 현행 권한에서 읽을 수 있다. 개인 문서와 구분해야 한다.
- `subject_deletion`은 사용 이력이 있는 과목의 삭제 차단에서 멈췄다.

첫 PR 검사에서 실패한 홈·달력 사례를 재현했다. 홈 실습 자료를 기존 개인 입력값에서 확정 명부 데이터 형식으로 전환했다. 주간 날짜 크기, 학사일정의 파란색 머리글, 월간 오늘 표시, 방학 상태와 실제 기간 일정의 분리 및 밀집 주간 일정 출력 검사를 갱신했다. 운영 컴포넌트와 기존 SQL을 바꾸지 않았다.

## 교육과정과 업무분장의 편집기 교체

두 메뉴 모두 주차표의 `src/components/features/teaching/dynamic-lesson-author.tsx`가 쓰는 `src/components/ui/dynamic-table.tsx`를 본문에 바로 표시한다. 도구 모음과 화면 크기·배율은 `src/components/ui/dynamic-table.css`에서 관리한다. 공통 편집기에 고정 열, 여러 단계의 머리글, 계산 결과, 업무별 셀 표시, 실행 이력 연결, 행 삭제 확인, 전체 화면을 추가했다.

- 업무분장의 별도 열기 단계와 부서·담임 편성 카드 및 스타일을 제거했다. 학교별 업무분장 저장본을 우선 사용하고 처음 열 때만 명부에서 시작한다. 업무 자리와 권한은 기존 버전 검사 및 관리자 전용 RPC를 거친다. 사용자 추가 열과 서식만 기존 JSON에 함께 저장하며 기본 배정은 ID로 다시 연결한다. 명부상 담임·부장은 표에서 이름별로 기존 교원 정보 창을 열어 수정하며 저장 즉시 반영된다. 조회 권한만 있으면 명부 기준으로 표시하고 관리자 초안을 요청하지 않는다.
- 과목·시수 편성은 `src/components/features/curriculum-sheet.tsx`와 `src/lib/curriculum-sheet.ts`를 통해 기존 계산 모델에 연결한다. 행 추가 후 영역·교과군·과목을 직접 입력하거나 붙여넣고 ‘입력 행 반영’을 누른다. 합계에 포함되기 전의 행은 구분한다. 기존 과목 ID와 계산 열은 덮어쓰기를 차단한다. 학년별·학기별 열은 고정하며 자유학기는 기존 조정 열을 유지한다. 과목 삭제는 해당 입학년도 작성본에만 반영하고 선택과목군 연결을 보호한다. 기존 교육과정표와 공개본은 출력용 표를 계속 사용한다.
- 기존 교육과정 표의 입력 컴포넌트와 과목 관리 안의 작은 입력표를 제거했다. 표 밖의 과목 관리 기능은 기존 과목 선택, 명칭과 순서 편집, 기준 자료와 특수 설정을 위해 선택적으로 열 수 있다. 학교 과목 등록과 입학년도별 저장은 기존의 별도 작업이다. 등록 도중 연결이 끊기면 이미 생성한 학교 과목은 유지되고 입력 행을 다시 반영할 수 있다.
- DB 스키마와 RLS 정책 변경은 없다. 기존 문서에 행 순서·서식·작성 중인 행을 선택 필드로 저장한다. 공개본과 확정 권한에 초안을 적용하지 않는다.
- 첫 검증에서 업무분장·공통 편집기 28건과 브라우저 9건, 교육과정·공통 편집기 단위 138건을 통과했다. 1440px·390px에서 두 메뉴의 표가 본문 안에 들어오는지 확인했다. 상세 브라우저 결과와 전체 검사는 이 변경의 GitHub Actions 기록을 참조한다.
