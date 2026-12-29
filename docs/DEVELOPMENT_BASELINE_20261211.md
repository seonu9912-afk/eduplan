# 개발 기준 및 저장소 정비 — 2026-12-11

## 변경 범위

기준 main `5341cb9d9560b54b8927caf68a8c8d8749e78929`. 기존 운영 코드, DB, 배포, 브랜치 삭제 없이 개발 안내와 Node 버전 표식만 정비한다. 현재 기록은 GitHub 및 Vercel 메타데이터 조회에 근거하며 로컬 작업 트리나 운영 DB, 최신 빌드 실행 결과는 확인하지 않았다.

## 브랜치

조회 시점 원격 브랜치 174개(페이지 1: 100, 페이지 2: 74), 열린 PR 22개. 아래는 주요 브랜치만 main 대비 비교한 결과이며 전수 병합 판정이 아니다. 브랜치 이름이 오래됐다는 이유만으로 삭제하지 않는다.

| 브랜치 | main보다 앞선 커밋 | main보다 뒤진 커밋 | 처리 |
| --- | ---: | ---: | --- |
| recovery/eduplan-integration | 0 | 771 | 복구 기록 보존, 기본 브랜치에서 제외 권고 |
| develop | 0 | 769 | 과거 기록 보존 |
| release/worksheet-daily-polish-20261205 | 0 | 2 | 정리 후보 |
| fix/creative-activity-group-hierarchy-20261205 | 2 | 1 | PR #103 검토 우선 |
| fix/shared-published-curriculum-reader-20261205 | 7 | 48 | PR #94/#98 대조, 중복 및 충돌 확인 |
| feat/google-tasks-auto-sync-core | 4 | 196 | PR #69 보류·재평가 |
| feat/google-tasks-export | 15 | 196 | PR #68 보류·재평가 |

PR #103의 [CI 성공 기록](https://github.com/seonu9912-afk/eduplan/actions/runs/47510769054)은 확인했으나 현재 main에 병합된 것은 아니다. PR #30은 복구용 역사 기록으로 병합하지 않는다. 스택형 교수학습·일과 PR은 이후 통합과 대조하기 전 닫거나 삭제하지 않는다.

전체 브랜치 정리 시 먼저 열린 PR의 base/head, main의 조상 여부, squash/cherry-pick으로 이미 반영된 변경, 복구 가치, 의존 브랜치를 확인한다. 확실히 통합된 작업만 사용자 승인 범위에서 정리한다.

## 개발 환경

- Node 24.x (`.nvmrc`와 package.json engines), npm 및 커밋된 lockfile 사용.
- 최초 clone은 명시적으로 `git clone --branch main https://github.com/seonu9912-afk/eduplan.git`. 기존 작업 트리는 `git status --short` 및 `git fetch origin` 후 미저장 변경을 보호하고 main 기반 작업 브랜치에서 진행한다.
- `.env.example`을 복사하여 격리 DB의 공개 URL·publishable key를 설정. 운영 비밀·실제 학교 자료를 로컬/테스트에 복제하지 않는다.
- `npm ci`, `npm run check`, `npm run build` 순서. 브라우저 및 DB 인수는 격리 환경에서 별도 수행.
- 기존 CI는 main 대상 PR 및 수동 실행에서 정적·단위 검사, 빌드, 선택된 브라우저 회귀를 수행한다. 전체 E2E 실행이나 main push 검증을 의미하지 않는다.
- `vercel.json`은 main 이외의 Git 자동 배포를 비활성화한다. 검증용 Preview를 자동 생성한다고 가정하지 않는다. 운영 배포는 별도 승인 후 진행한다.
- legacy/workspace에는 현재 사용되는 시간표 엔진과 테스트가 있어 삭제하지 않는다.

## 남은 저장소 관리

GitHub Settings에서 기본 브랜치를 main으로 변경하고, main 보호 및 필수 CI 설정을 확인한다. 저장소가 공개 상태이므로 공개 유지 여부와 이력 내 민감정보 여부를 별도 검토한다. 공개/비공개 전환, 브랜치 삭제, 과거 이력 수정은 이번 변경에 포함하지 않는다. 운영 SQL의 123개 소스와 실제 적용 이력을 별도 읽기 전용 대조할 것.
