# EduPlan 개발 및 배포

## 브랜치와 운영 주소

- `recovery/eduplan-integration`에서 복구 기준과 기능 통합의 변경 이력을 확인합니다.
- 신규 기능 및 안정화 브랜치는 최신 `main`에서 생성합니다. 과거 `develop`과 `recovery/eduplan-integration`은 복구·이력 참고용이며 최신 운영 기준이 아닙니다.
- `main`은 운영 배포용입니다. Git 연결과 인증된 인수 검증을 마치고 운영 반영 승인을 받은 뒤 배포합니다.
- 기존 Workspace Preview와 Prototype 프로젝트의 배포 이력은 비교·복구에 사용할 수 있습니다.
- 공식 운영 주소는 [eduplan-silk.vercel.app](https://eduplan-silk.vercel.app)입니다.

## 복구 Git 이력 가져오기

압축 파일 안의 `eduplan-recovery.bundle`에서 브랜치 이력을 복원할 수 있습니다. 저장소에 쓰기 권한이 있는 Git 인증을 사용합니다.

```bash
git clone --branch recovery/eduplan-integration eduplan-recovery.bundle eduplan
cd eduplan
git remote set-url origin https://github.com/seonu9912-afk/eduplan.git
git push --set-upstream origin recovery/eduplan-integration
```

## 개발과 검증

Node.js 24에서 의존성을 설치합니다. `.env.example`의 공개 URL 및 publishable key는 **격리된 개발 DB**에서 가져오고 `.env.local`에 보관합니다. 학교 공휴일·나이스 연동 값은 서버에 설정합니다.

```bash
npm ci
npm run check
npm run build
npm --prefix legacy/workspace ci
npm --prefix legacy/workspace test
```

현재 `vercel.json`은 main 외 Git 자동 배포를 비활성화합니다. 별도로 승인하여 생성한 Vercel Preview는 별도 Supabase `eduplan-acceptance`를 사용합니다. 운영 변수를 로컬 검증에 사용하지 마세요. Vercel은 `npm run check && npm run build`를 실행하며, 운영 대상으로 판정된 빌드는 `main` 출처를 요구합니다. 잠금 파일과 마이그레이션을 반영한 후 가상 계정으로 로그인, 작업공간 접근, 달력 등록·저장, 다시 접속, 수업 계획 작성, RLS, 문서 출력을 확인합니다. 별도 백엔드 없이 화면을 보려면 Preview 배포의 `/recovery-preview`에서 가상 학교의 연간 학사일정과 수업·평가를 확인합니다. 이 경로는 운영 빌드에서 404를 반환합니다.

## 운영 배포 중복 방지

- 기능 PR의 `Main verification`에서 정적·단위 검사, 빌드, 브라우저 회귀 검증이 모두 성공한 최신 head SHA를 확인한다. 실패·대기 중인 PR은 운영에 병합하지 않는다.
- 승인된 PR을 `main`에 병합하면 Git 연동 Vercel 자동 운영 배포를 기본 경로로 사용한다. 같은 SHA에 대해 별도로 수동 Production 배포, CLI `--prod`, 재배포를 동시에 실행하지 않는다.
- 자동 배포가 실제로 실패하거나 생성되지 않은 경우에만 Vercel 배포 기록과 공식 도메인의 `/api/app-version`을 먼저 대조하고, 승인된 `main` SHA에 한해 수동 복구 배포를 검토한다.
- GitHub 기본 브랜치는 `main`으로 설정하는 것이 목표다. 변경 전까지는 clone, 브랜치 생성, 커밋 조회, PR base를 명시적으로 `main`으로 지정한다. 복구 브랜치와 기존 이력은 유지한다.
- Vercel의 non-main 운영 배포 차단과 Preview DB 격리 보호는 유지한다. 로그의 `cache-dir` 경고는 환경 설정 출처 확인 후 처리하며, 원인을 확인하지 않고 npm 빌드 검증을 제거하지 않는다.

## 운영 전환과 복원

1. 최신 `main`에서 분기한 작업 브랜치의 Git SHA와 테스트 결과를 대조합니다. 별도 Preview가 있는 경우 해당 배포 SHA도 확인합니다. 운영 도메인과 현재 Production 변수의 적용 범위를 확인합니다.
2. 배포 직전 공식 도메인의 실제 deployment ID와 소스 SHA, Supabase 백업 지점을 기록합니다.
3. 기존 데이터 호환성과 운영 전환 영향을 검토합니다. [마이그레이션 이력](docs/MIGRATION_HISTORY.md)을 읽고 원격 목록을 비교합니다. 승인된 신규 SQL만 적용하고 `main`으로 병합합니다. 이력 불일치가 있으면 db push/repair/reset을 하지 않습니다.
4. 운영 반영 뒤 공식 주소의 배포 ID와 로그인·읽기·권한·출력을 검증합니다. 문제가 생기면 기존 Vercel 배포를 운영 주소에 다시 연결합니다.
5. DB 복구 시 Vercel 롤백과 DB 복원을 별개의 작업으로 처리합니다. 운영의 신규·기존 기록을 확인하고 데이터가 유실될 수 있는 복구는 승인 후 진행합니다.

[기존 Vercel·인증 구성 기록](docs/DEPLOYMENT.md)

## 학교 중심 구조 전환

- 학교 소속은 기존 회원 테이블에 남고, 학년도 행은 해당 학교에서 선택한 첫 요청에 생성됩니다. 신규 계정의 기본 경로는 학교 참여·개설입니다. 기존 개인 자료는 소유자의 프로필 또는 가입 화면에서 JSON으로 내려받을 수 있습니다.
- 기존 업무별 지정 권한은 그대로 적용됩니다. 이전의 포괄 편집 역할은 업무로 자동 변환하지 않습니다. 학교 관리자는 **구성원 → 업무별 편집 권한**에서 본인을 포함한 담당자를 지정합니다.
- 학사일정은 관리 화면에서 초안을 저장하고 적용일을 지정해 공개합니다. 공동 업무 계획으로 전환한 학년도는 월중·주간계획 화면에서 일정을 저장하면 즉시 공유합니다. 기존 학사일정 확정본은 공개 이력에 포함합니다. 기존 초안은 관리 화면에서 열 수 있습니다.
- 교육과정과 학교 공유 수업·평가계획의 적용일과 변경 내용은 공개 시점에 버전과 함께 기록합니다. 적용일 전까지는 이전 공식본이 표시됩니다. 학교 구성원에게 공동작성 권한을 지정하면 해당 수업의 계획을 함께 편집할 수 있습니다.
- 전환 마이그레이션은 영향받는 원본의 사본을 `private.school_reform_backup`에 기록합니다. 인증 비밀과 초대 토큰은 제외합니다. 이 테이블은 DB 소유자만 열 수 있습니다. 전환 전후 학교·학년도·개인 공간과 계획 원본의 건수를 비교하고 검증 환경에서 학교 간 접근 및 공개·초안 분리를 확인합니다.
- 배포 전환 실패 시 통합 마이그레이션은 트랜잭션에서 롤백됩니다. 적용 이후 복구가 필요하면 당시의 앱 커밋과 DB 정책을 함께 복구합니다. 전환 이후의 저장 자료와 공개 이력을 별도 확인한 뒤 백업과 대조합니다.

## 공동 업무 계획 전환과 복구

1. 운영 전 학교·학년도별 적용 공개본의 업무 ID와 전체 JSON, 부서·운영 설정, 미래 적용본과 초안 차이를 대조합니다. 기존 공개본과 연간 문서 및 이력은 계속 보관합니다.
2. `shared_work_plans`를 먼저 적용한 후 호환 앱을 배포합니다. 전환 표식이 없는 학년도는 구 경로로 작동합니다. 공식 주소의 `/api/app-version`에서 배포 SHA를 확인합니다.
3. DB 소유자는 `private.activate_work_year(학교 UUID, 학년도 UUID)`로 한 학년도를 먼저 전환할 수 있습니다. 적용 중인 업무와 초안이 다르거나 미래 공개본이 있는 학년도는 보류 사유를 반환하며 기존 경로를 유지합니다. `activate_shared_work_years`는 나머지 안전한 범위와 이후 개설하는 학년도에 전환을 적용합니다. `shared_work_write_pause`로 범위별 복구 제어를 설치합니다.
4. 전환 직후 관리자·교직원 계정으로 확인하고, 이관된 ID·내용과 이전 공개본의 일치를 확인합니다. 첫 신규 저장 이후에는 공동 원본을 읽는 앱을 계속 사용합니다. 문제가 있는 학년도의 신규 쓰기는 다음과 같이 DB 소유자 권한으로 중지할 수 있습니다. 진행 중인 저장이 끝난 뒤부터 중지가 적용되며, 읽기·기존 일정·삭제 표식·변경 기록을 보존합니다.

```sql
begin;
select pg_advisory_xact_lock(hashtextextended(:'year_id',7));
update private.work_years set writes_paused=true
where workspace_id=:'workspace_id' and academic_year_id=:'year_id';
commit;
```

호환 앱을 복원하고 신규·기존 자료를 대조한 뒤 같은 잠금으로 `writes_paused=false`를 적용합니다. 전환 전 앱으로 완전히 복귀하려면 신규 변경을 별도 대사하고 한쪽 저장 경로만 열어야 합니다.
