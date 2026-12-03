# 단계별 진행

## 01차 · 기준선과 로드맵

- 기준 커밋 7543d01. 관련 커밋은 git log --oneline -- docs/TIMETABLE_V2_* 로 조회한다.
- MASTER_PLAN, FEATURE_AUDIT, DATA_MODEL, MIGRATION_PLAN, TEST_PLAN 및 이 문서를 작성했다. 편성·확정·날짜 해석·DB 잠금·초안·기존 브랜치·연결 세션 현황을 확인했다.
- 실행한 기준 검사: npm run check:migrations 통과(101+15), Node의 기존 배당표·교원 부담·날짜 변경·시정표 시험 25/25 통과.
- 다음 단계는 선택 필드를 통한 수업 호환 계층과 두 엔진의 배치 메타데이터 보존이다. 이후 단계는 MASTER_PLAN의 판정 조건과 TEST_PLAN의 시나리오로 확인한다.
- 운영 배포 없음.
