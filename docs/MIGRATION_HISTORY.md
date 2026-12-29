# 운영 DB 마이그레이션 이력

## 2026-12-27 통합 개편 배포 확인

운영 버전 `03733519bfd289ea63e05d6aa4ad64ad0325667b`에서 기존 130건과 아래 신규 9건을 확인했다. 운영 프로젝트의 이력에 기록된 버전, 이름, SQL 해시를 조회해 `npm run check:migrations -- --remote`로 139건을 대조했다. 미반영 파일은 없다. 로컬 파일의 시각과 운영 적용 시각이 다르므로 [기준표](../supabase/migration-history.json)의 매핑을 이용한다.

| 운영 적용 버전 | 저장소 파일 |
| --- | --- |
| 20261226173424 | [`20261226014350_duty_book.sql`](../supabase/migrations/20261226014350_duty_book.sql) |
| 20261226173426 | [`20261226015859_personal_task_flags.sql`](../supabase/migrations/20261226015859_personal_task_flags.sql) |
| 20261226173429 | [`20261226020424_regional_school_links.sql`](../supabase/migrations/20261226020424_regional_school_links.sql) |
| 20261226173431 | [`20261226063516_publication_guards.sql`](../supabase/migrations/20261226063516_publication_guards.sql) |
| 20261226173434 | [`20261226064032_current_personal_assignment.sql`](../supabase/migrations/20261226064032_current_personal_assignment.sql) |
| 20261226173436 | [`20261226120551_duty_continuity.sql`](../supabase/migrations/20261226120551_duty_continuity.sql) |
| 20261226173439 | [`20261226120953_verified_school_link.sql`](../supabase/migrations/20261226120953_verified_school_link.sql) |
| 20261226173441 | [`20261226122401_duty_audience.sql`](../supabase/migrations/20261226122401_duty_audience.sql) |
| 20261226173444 | [`20261226122424_daily_homeroom_notices.sql`](../supabase/migrations/20261226122424_daily_homeroom_notices.sql) |

전환 직전인 2026-12-26 17:34:13 UTC에 DB 관리자만 조회할 수 있는 `private.school_reform_backup`의 `renewal_20261226_24b4682` 항목에 기존 메뉴 위치 31건, 변경 대상 함수 5개, 교직원 상태 제약과 자료 건수를 보관했다. 전체 DB 백업 시점은 확인하지 못했다. 복원 시에는 전환 이후 생성된 자료를 먼저 대조한다. 애플리케이션 롤백은 DB 상태를 되돌리지 않는다.

기존 학교 2곳에 메뉴 4개를 추가했다. 기존 메뉴 ID 31개가 모두 유지됐다. 적용 전후 교직원 발령 14건, 일정 135건, 시간표 공개본 2건의 건수가 일치했다. 새 테이블 5개의 RLS 활성화, 익명 계정의 학교 연결 함수 실행 제한, 일반 계정의 명부 이메일·운영권 이양 내역 직접 열람 제한과 일과 알림 내부 함수 실행 제한을 확인했다. 기존 이력의 SQL 수정, 일괄 재적용, reset 또는 repair를 수행하지 않았다.

## 2026-11-29 초기 이력 확인

기준: 운영 EduPlan의 83개 적용 기록과 main c33fa6ac9337c855f6cab70794af1469751b3395의 83개 SQL 파일.
운영의 `supabase_migrations.schema_migrations`에서 이름·버전·저장 SQL을 읽기 전용 조회하여 Git blob SHA-1과 대조했다. 원본 SQL과 끝 줄바꿈 차이를 포함한 비교에서 81개 일치, 1개 형식 차이, 1개 역사적 권한 검사 차이를 확인했다. 상세 매핑은 [migration-history.json](../supabase/migration-history.json)에 기록한다.

- 54개 파일을 실제 운영 버전 및 이름으로 정렬했다. 파일 내용은 모두 보존했다. 초기 인덱스 SQL은 문장 구분 공백만 다르다.
- 초기 시간표 SQL의 NULL 권한 검사 차이는 저장소의 안전한 검사식을 유지했다. 현재 운영의 `private.save_timetable_document`와 `private.save_timetable_document_v1`는 후속 `can_plan` 권한 검사를 사용하며, v1 직접 실행은 authenticated/anon에 허용되지 않는다. 이력 일치는 이 한 건의 SQL 바이트 동일성을 의미하지 않는다.
- 운영 DB 및 검증 DB에 DDL/DML, repair, reset, 재실행을 하지 않았다. acceptance의 과거 버전 번호는 운영과 별개이므로 이 문서의 운영 번호를 강제 적용하지 않는다.
- `npm run check:migrations`는 누락, 중복 번호, 과거 SQL 변경, 과거 날짜 삽입을 검출한다. 정규 `npm run check`에 포함된다. 새 파일은 마지막 확정 버전보다 이후여야 한다.
- 운영 마이그레이션 목록을 JSON 배열 또는 `{"migrations":[...]}` 형태로 내보낸 뒤 `npm run check:migrations -- --remote <local-file.json>`으로 버전·이름을 대조한다. 선택적으로 각 레코드의 hashes 배열을 제공하면 기록된 SQL 해시도 비교한다. 이 명령은 파일만 읽으며 DB에 접속하거나 변경하지 않는다. 새 미검증 파일이 있으면 원격 검사는 실패한다.
- 새 마이그레이션은 격리 DB에서 먼저 검증하고 적용 대상·백업·순서·호환성을 검토한 후 승인된 배포 절차를 따른다. 적용 후 실제 운영 기록을 읽어 기준표를 갱신한다. 원격 목록의 이름/시각이 다르면 실행하지 말고 수동 검토한다.
- 운영 DB 전체 재구성 및 실제 브라우저 인수 검증은 별도 작업이다. 자동 테스트의 통과를 실제 데이터 복구 성공으로 해석하지 않는다.

과거 문서에 나타난 파일명은 해당 시점의 기록이다.
