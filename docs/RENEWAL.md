# EduPlan 개편 검증 기록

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
