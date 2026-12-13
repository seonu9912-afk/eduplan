# EduPlan · 에듀플랜

**선생님을 위한 디지털 교무실 — 교육과정부터 수업까지, 하나의 계획으로.**

운영 서비스: https://eduplan-silk.vercel.app  
개발·운영 기준: `main` (기능별 브랜치에서 검증 후 병합). Next.js, TypeScript, Supabase, Vercel, PWA.

## 학교 업무 흐름

- 학교 개설·참여 → 교원·부서·담임·학급·과목 설정. 학년도 데이터는 학교 내부에서 관리하며 별도 개인 작업공간을 개설하지 않는다.
- 교육과정 편성 및 공개 → 학사일정·수업일수·시수 편성 → 교원 및 시간표 배정 → 교수학습·평가계획 작성·검토·제출 → 실제 수업 운영 및 인정 시수 기록.
- 홈, 월중·주간계획, 나의 할 일, 알림, 급식·날씨·학교 링크는 공통 업무 공간이다. 일반교사는 조회와 자신의 업무를 중심으로 사용하고 담당자는 지정된 편집 기능을 사용한다.
- 확정본, 적용일, 버전 충돌 검사 및 이력을 보존한다. 과거 확정 기록을 변경된 초안으로 덮어쓰지 않는다.
- 초·중·고 편성을 지원하되 모든 학교 유형의 실제 인수 검증과 법정 기준 판정이 완료되었다는 의미는 아니다. 학생별 성적·상담·의료 정보 수집은 범위 밖이다.

## 개발

Node.js 24.x (`.nvmrc`, `package.json` engines), npm. 신규 clone은 `git clone --branch main https://github.com/seonu9912-afk/eduplan.git`으로 시작한다. 기존 작업은 `git status --short`와 `git fetch origin`으로 미저장 변경 및 최신 기준을 확인하고 main 기반 브랜치에서 진행한다. 환경변수는 `.env.example`을 참조하여 격리된 개발 DB의 공개 URL·publishable key를 사용한다. 비밀 키·운영 자료·실제 계정은 저장소에 넣지 않는다.

```bash
npm ci
npm run check
npm run build
npm run dev
```

`npm run check`는 마이그레이션 무결성, 타입, ESLint, 자동 테스트를 수행한다. Playwright 및 SQL 검증은 별도 격리 환경을 사용한다. `vercel.json`은 main 외 Git 자동 배포를 비활성화하므로 작업 브랜치의 Preview가 자동 생성된다고 가정하지 않는다.

### 코드와 공통 UI 사용 현황

`npm run audit:source -- --summary`로 운영·실습·검증 코드의 참조 관계를 확인한다. `--ui`를 추가하면 운영 경로에서 참조하는 TSX의 태그별 사용 파일 수와 작성 위치 수를 출력한다. `npm run audit:source -- --ui`는 파일별 횟수도 보여 준다. 태그명 기준 정적 집계이므로 별칭과 공통 컴포넌트 내부의 기본 요소는 소스에서 구분한다.

### 브라우저 검증

- `npm run test:e2e -- --list`로 가상 계정 자료 없이 검증 목록을 확인한다.
- 격리된 로컬 서버에서 `EDUPLAN_LOCAL_PREVIEW=1 npm run dev`를 시작하고 다른 터미널에서 `npm run test:e2e -- tests/e2e/mobile-workspace-access.spec.ts` 등을 실행한다. Chromium 경로는 `PLAYWRIGHT_CHROMIUM_EXECUTABLE`로 지정할 수 있다.
- 인증 검증에는 격리된 Supabase와 비추적 가상 계정 파일 `.test-secrets.json`이 필요하다. 학교 참여·공개와 할 일 검증은 각각 `EDUPLAN_SCHOOL_REFORM_FIXTURES`, `EDUPLAN_TASK_FIXTURES`로 전용 파일 경로를 지정한다. 필요한 자료를 설정하지 않으면 해당 검증은 건너뛴다. 파일 형식 오류나 지정한 경로 오류는 실패로 처리한다. 인증이 필수인 CI에서는 `EDUPLAN_REQUIRE_AUTH_E2E=1 npm run test:e2e`로 실행해 자료 누락도 실패로 처리한다.

## 문서

- [현재 개발 상태](STATUS.md)
- [학교 업무 흐름·데이터 보호·공통 UI 정비와 검증 기록](docs/EDUPLAN_REVIEW_20261213.md)
- [공통 UI 개발 규격 및 PR 검토 기준](docs/UI_DESIGN_SYSTEM.md)
- [개발 기준 및 저장소 정비 기록](docs/DEVELOPMENT_BASELINE_20261211.md)
- [개발·배포·복구 절차](DEPLOYMENT.md)
- [마이그레이션 이력 및 검사](docs/MIGRATION_HISTORY.md)
- [공통 계획 원본 설계(역사적 기록)](docs/UNIFIED_PLANNING_20261125.md)
- [나의 할 일](docs/SCHOOL_TASKS.md)
- [수업·평가](docs/TEACHING_MODULE.md)
- [성취수준 데이터 범위](docs/NATIONAL_ACHIEVEMENT_LEVELS.md)
- [이전 복구 및 구현 이력](docs/RECOVERY.md)

날짜가 붙은 설계·테스트 문서는 당시 기록이다. 현재 소스, 운영 배포 및 실제 DB 조회가 현재 동작의 기준이다. 운영 DB에 기존 SQL을 재실행하지 않는다.
