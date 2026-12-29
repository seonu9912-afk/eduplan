# 기준선 조사

2026-12-03 조회. origin/main 및 기존 운영 별칭 eduplan-silk.vercel.app의 Vercel READY 배포 dpl_HLqwiH9prXLNYcfaV8sww51Aoh5v는 7543d0136bd0324b1794ca82a4298182afa85bae다. Git 기본 HEAD는 recovery/eduplan-integration(7104b7b)이다. feat/timetable-v2는 운영 main에서 분기했다.

일과 2~10차 브랜치 및 교육과정 학기별 공개·스포츠·자유학기·교수학습 연계 브랜치는 main의 조상이다. feat/daily-operations-focused-workspace(ae9db32)는 main 이후 10커밋, 변경 파일 6개다. 부재·후보 강조, 날짜 셀에서 직접 변경·이력 열기, 초안 기반 후보 재계산, 부분 부재·복원 보완이 포함된다. 작업표 하단 JSX 닫기와 전체 교원 기본값, 기존 테스트 기대 동작을 통합 때 대조한다. 조회 시 열린 GitHub PR 검색 결과는 0건이었다. 최근 대화 목록에는 시간표 관리 개선, 배포 상태 확인, 교수학습 관련 작업이 있다. 다른 작업자의 로컬 미커밋 편집은 원격 브랜치 목록으로 확인할 수 없다.

|기능|기준선 경로·동작|한계와 확인할 사항|
|---|---|---|
|공통 자료|timetable-bridge가 학교·학년도 교원, 교과, 학급, 학사일정과 레거시 편집기를 연결|활동반 classIds만으로 학생 배타성 판단 불가|
|배당|TimetableStudio, teacher-hours-grid에 교원·학급 합계, 범위 붙여넣기, 상세 블록·고정|teacherId 한 명 기준, 합반/분반을 동일 집계|
|자동 편성|timetable-solver의 제약 탐색, timetable-mip와 /api/timetable-solve의 HiGHS|양쪽 결과에서 배당·관계 보존, 공유 공간, 재편성 검증 필요|
|수동·진단|슬롯 직접 편집, 미리보기 적용·이전 배치 복원, teacher-workload|교원 중심 진단, 개별 고정·부분 범위 이력 필요|
|확정본|operations-actions가 학교 권한과 timetableIssues 검사 후 적용 버전 생성|과거 확정 문서·actual ledger 별도 보존|
|날짜별 수업|school-operations가 calendar, 기간, 교시, 특별 시정표, 행사·기존 override를 해석|한 교원, 전체 학급 배타적, 특별실 1개 기준|
|전체 작업표|daily-operations-grid/workspace, lesson-operations의 개별 변경 및 이력|직접 저장과 임시 초안 경로가 분리|
|부재·대안|cases/candidates/batch가 학년 행사, 다중 교원, 교시·날짜 범위, 대안별 제한 탐색|등록된 모든 업무가 확정 시점에 공유되는지 검증 필요|
|초안·확정|drafts/publication, SQL daily_operation_drafts/batch_confirmation의 버전 검사, 전체 확정·철회|초안 스키마의 step은 swap/cover, 연결 교환은 두 칸|
|예정·실시|날짜 해석기·행사, 실제 lesson_records/lesson_record_history 별도|학기·분반·교원별 계량 회귀 필요|
|조회·출력|timetable-view 및 일과 작업표 인쇄, 편성 미리보기 CSV|통합된 특별실·활동반·다주간 조회 검증 필요|

운영 Supabase 프로젝트 eduplan과 별도 eduplan-acceptance가 있다. 읽기 전용 메타데이터에서 public.timetable_documents, timetable_publications, timetable_effective_versions, timetable_operation_days, timetable_entries, lesson_records, lesson_record_history의 RLS 활성화를 확인했다. 운영 이력 116건의 이름이 로컬 SQL에 모두 존재한다. 이름과 버전의 조합 14건은 원격 버전이 달라 배포 전 SQL 본문 대조가 필요하다. 저장소 무결성 검사는 101개 과거 이력과 15개 추가 SQL을 보고한다. 상세 절차는 MIGRATION_HISTORY.md 및 TIMETABLE_V2_MIGRATION_PLAN.md 참조.
