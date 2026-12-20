# 평가계획 조회와 작성 화면

## 기준과 재개 지점

- 시작 기준은 main `27d8c6a`와 같은 운영 버전이다. 이 변경은 `codex/assessment-reader`에서 독립적으로 작업하며 #139와 겹치지 않게 검토한다.
- `EDUPLAN_LOCAL_PREVIEW=1` 환경의 `/recovery-preview/mobile-access/teaching/assessment-sample`에서 전체 학기 → 국어 → 평가계획을 연다. 가상 1학기 문서의 세 평가, 긴 평가명, 채점기준과 연계 수업만 사용했다. 같은 경로 끝에 `assessment-empty`, `assessment-text`, `assessment-archived`로 바꾸면 각각 빈 문서, 비율 없는 평가, 보관 문서를 볼 수 있다. 보관 문서는 검색 필터에서 보관된 수업을 선택한다.
- 초기 비교용으로 320·375·390·430·768·1024·1280·1366·1440·1920·2560px에서 기존 목록과 교수학습계획 진입 화면을 캡처했다. 390px 기본 글자에서 첫 평가 시작 위치가 상단에서 735px이었다. 320·430·1024px은 어두운 테마와 큰 글자 조합이다. 실사용자 문서와 휴대폰 실기기 검증은 포함하지 않았다.

## 구조와 적용 범위

- `src/components/features/teaching/course-editor.tsx`의 교수학습계획과 평가계획은 같은 문서 헤더와 탭, 저장 도구를 쓴다. 상단에 중복되는 모바일 조회 안내는 줄이고 하단의 안내 하나를 유지한다. 보관 표시는 유지한다. 임시 저장 중이나 헤더 편집 중에는 평가 작성 상태가 문서 조회로 전환되지 않게 구분한다.
- `assessment-editor.tsx`와 `assessment-reading-list.tsx`에서 평가명, 시기, 유형, 배점, 반영비율 표시를 공유한다. `src/components/ui`의 PageToolbar, WorkspaceSidebar, StatusText, Disclosure, ListTable과 공통 Empty를 사용한다. 기존 개별 합계 막대와 중복 추가 버튼, 중복 스타일을 정리했다.
- `assessment-reader-detail.tsx`는 모바일과 PC 조회에서 평가 항목을 열면 입력된 내용과 채점기준, 수업 연계를 문서 순서대로 보여 준다. 학교 기준 및 운영 방침은 기존 EvaluationFields와 SchoolAssessmentRulesReference를 재사용한다. 작성 시에는 기존 월·날짜 입력, 배점, 표, 수업 연결과 실행 취소를 유지한다. 업무별 CSS는 항목의 정보 배치, 상세 및 입력 열 너비에 한정한다.

## 검증 진행

- 초기 수정 후 390px에서 첫 평가 시작 위치 323px, 비활성 입력창 0개를 확인했다. 1440px 입력 영역 하단에서 설명과 평가 요소가 어긋나는 현상을 발견해 설명은 한 행 전체에 두고 평가 요소와 평가 방법을 나란히 정렬했다.
- 개발 서버에서 21개 테스트가 통과했다. 320px에서 다음 평가 제목 위치, 390·430px에서 키보드 펼치기와 닫기, 비율 없는 평가와 미등록 상태, 보관 문서, 항목 편집 유지와 삭제 취소, 교수학습 21주 표 입력 및 PDF·HWPX 내보내기를 포함한다.
- 추가 캡처에서 768px의 구성표 ‘열기’ 줄바꿈과 배점 설명 정렬을 보정했다. 유형별 합계는 공통 SummaryMetrics로 통합했다. 구성표에서 항목을 열면 해당 항목에 포커스를 옮기는 동작과 테스트를 추가했다.

## 최종 캡처 비교

[모바일 목록 전후](images/assessment-list.webp) · [모바일 상세 전후](images/assessment-detail.webp) · [비율 사용 여부에 따른 채점기준](images/assessment-criteria.webp) · [PC 작성 전후](images/assessment-editor.webp)

같은 가상 문서로 기존 개발 화면과 변경 후 로컬 프로덕션 빌드를 비교했다. 모바일은 첫 평가를 열기 전의 목록, PC는 첫 평가가 선택된 기본 정보 화면이다. 시작 위치는 브라우저 상단에서 첫 번째 평가 항목 상단까지의 CSS 픽셀을 반올림한 값이다. 수업 연계 점검 2건을 접어 둔 효과가 포함되므로 다른 문서의 차이는 달라질 수 있다.

| 화면 너비 | 기존 시작 위치 | 개선 후 시작 위치 | 관찰 결과 |
| --- | ---: | ---: | --- |
| 320 | 826 | 425 | 큰 글자에서 긴 평가명은 여러 줄로 표시되고 비율은 오른쪽에 유지된다. |
| 375 | 735 | 349 | 세 항목이 하단 내비게이션 위에 들어온다. |
| 390 | 735 | 323 | 세 항목과 공통 유의사항이 함께 보인다. |
| 430 | 742 | 304 | 어두운 테마에서 상세를 펼치고 닫을 수 있다. |
| 768 | 770 | 524 | 두 열의 입력칸과 학기 구성표의 열기 버튼을 확인했다. |
| 1024 | 814 | 553 | 큰 글자에서 목록과 입력 영역을 나란히 유지한다. |
| 1280·1366·1440·1920·2560 | 688 | 417 | 시기·횟수·비율·배점은 한 줄로, 평가 요소와 방법은 한 쌍으로 배치된다. |

모든 너비의 기본 화면에서 페이지 가로 넘침이 없었다. 목록과 펼친 상세의 배치, 긴 한글 줄바꿈, 선택 표시, 채점기준의 판단 근거와 점수 열, 하단 안내 위치도 캡처에서 대조했다. 조회 시 공통 기준을 한 번 펼치면 교과 평가 목적을 볼 수 있고, 평가명 선택 시 같은 자리에서 상세를 읽는다. 다른 평가를 열어 이전 항목이 접혀도 새 제목을 화면 안에 유지한다.

## 검사 결과 및 남은 확인

- Node 24, Chromium 156. `npm run check` 통과. 마이그레이션 이력, 소스 도달성, 타입 검사, ESLint, Vitest 776건, 기존 Node 테스트 47건이 통과했다. DB 변경은 없다.
- `npm run build` 후 `EDUPLAN_LOCAL_PREVIEW=1`로 로컬 서버를 실행해 Playwright 32건 통과. 개발 서버와 중복되는 테스트를 합산하지 않았다. 키보드 이동, 21주 수업 표와 인쇄 자료, 월 범위 초안 복원, 비율 부족·초과, 항목 변경과 초기화 취소, 구성표에서 해당 입력 영역으로 포커스 이동, 모바일 안내의 인쇄 제외를 포함한다.
- 재실행 명령은 저장소 루트의 Bash에서 아래와 같다. 관련 테스트나 코드가 바뀔 때 해당 파일을 골라 실행한다.

```bash
BASE_URL=http://127.0.0.1:3031 node_modules/.bin/playwright test tests/e2e/{teaching-assessment-period,teaching-grouped-headers,teaching-responsive,teaching-editor-verification,teaching-document-metadata,teaching-print-header,teaching-editor-arrow-navigation,teaching-editor-tools,teaching-week-options,teaching-recovery,teaching-editor-presentation}.spec.ts
```

- 로컬 가상 학교에는 로그인 세션이 없어 문서 기본 정보, 학교 공통 기준·방침과 교수학습계획 배포본의 서버 조회에 실패할 수 있다. 이 경우의 오류 표시와 로컬 가상 자료를 확인했다. 교수학습 표 자체는 별도의 `/recovery-preview/editor-verification`에서 검사했다. 실계정 저장·제출, 이미 배포된 실제 문서, 공동작성 권한 조합, 실제 iPhone Safari는 미검증이다.
- 다음 단계는 인증된 별도 검증 환경에서 학교 규정과 배포본을 연결하고 실제 기기에서 확인하는 일이다. 운영 배포와 병합은 보류한다.
