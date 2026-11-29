# 운영 DB 마이그레이션 이력 — 2026-11-29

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
