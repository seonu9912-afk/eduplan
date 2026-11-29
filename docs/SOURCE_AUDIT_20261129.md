# 소스 참조 조사 및 정리 — 2026-11-29

기준 main: ef19cbdd093d620b378e7b29f0659859d59cb4ab
조사 커밋: 9a3d9e4948518652758d7d88a6ad10a5d3400fa3

`npm run audit:source`는 TypeScript AST와 모듈 해석을 통해 import/export/타입 import/정적 dynamic import/require 및 CSS @import를 분석한다. Next.js 규약 진입점과 service worker, 별도 복구 미리보기, 테스트·스크립트·Edge Function·legacy를 각각 추적한다. 경로 기반 정적 분석이며 런타임 실행·사용률, 개별 미사용 export, CSS selector 및 데이터베이스 RPC 호출 전수 검증이 아니다.

첫 실행: 총 500개 소스/스타일 파일, src 300개(운영 265, preview 9, tooling 4, 미연결 22). 정적 상대경로/alias 미해결 0, 비문자열 dynamic import/require 0. 미연결 그룹에 외부 정적 참조가 없는 것을 확인했다.

## 제거 대상 (22개, 161,845 bytes)

- `src/components/ui/textarea.tsx` (846 bytes)
- `src/components/ui/tabs.tsx` (3585 bytes)
- `src/components/ui/table.tsx` (2417 bytes)
- `src/components/ui/skeleton.tsx` (278 bytes)
- `src/components/ui/select.tsx` (6743 bytes)
- `src/components/ui/label.tsx` (612 bytes)
- `src/components/ui/input.tsx` (972 bytes)
- `src/components/ui/card.tsx` (2644 bytes)
- `src/components/ui/badge.tsx` (1873 bytes)
- `src/components/features/timetable-touch.tsx` (20844 bytes)
- `src/components/features/curriculum-workbench3.tsx` (6957 bytes)
- `src/components/features/curriculum-timetable-bridge-v4.tsx` (5207 bytes)
- `src/components/features/curriculum-operating-v4.tsx` (31310 bytes)
- `src/components/features/curriculum-operating-v4.css` (16517 bytes)
- `src/components/features/curriculum-excel-import.tsx` (8482 bytes)
- `src/components/features/curriculum-excel-import.css` (4499 bytes)
- `src/components/features/curriculum-draft.tsx` (5280 bytes)
- `src/components/features/annual-curriculum-2026.tsx` (17393 bytes)
- `src/components/features/annual-curriculum-2026.css` (10642 bytes)
- `src/app/curriculum-operating-actions.ts` (7655 bytes)
- `src/app/curriculum-excel-actions.ts` (2343 bytes)
- `src/app/curriculum-annual-2026-actions.ts` (4746 bytes)

현재 교육과정 진입점은 CurriculumSimpleV5이고 내부에서 CurriculumEnhanced 및 CurriculumWorkbench의 기능을 실제 사용한다. 따라서 이름이 구버전처럼 보여도 해당 파일과 공유 CSS는 보존했다. 모바일 시간표는 LessonOperations 등 현재 진입점이 사용하는 계산 코드를 보존한다. 구버전 화면의 연결되지 않은 Server Actions만 제거하며 DB 함수, 마이그레이션, 테이블, 데이터, 현재 사용 중인 내보내기·계산 및 테스트 코드는 변경하지 않는다.

## 보존

- 복구 preview 전용 및 테스트 참조 9개와 테스트 전용 계산/Excel 관련 4개.
- legacy/workspace 시간표 solver 및 테스트 등 실제 사용되는 의존성; 전체 legacy 삭제 금지.
- 공유 스타일, DB 이력, public 이미지·기타 자산, 이전 문서 및 Git 이력.
- E2E 시나리오의 이전 화면 기대값은 실제 브라우저 검증 때 확인하며 테스트를 삭제해 통과시키지 않는다.

## 검증 절차

`npm run audit:source`, `npm run check`, `npm run build`를 실행한다. 운영/미리보기/테스트의 정적 연결을 유지하고 미연결 목록이 사라지는지 확인한다. 자동 테스트의 통과와 별개로 최신 로그인 후 E2E 및 실제 화면 검증은 별도 진행한다.
