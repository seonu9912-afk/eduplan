# 수업·평가 점검

기준 커밋은 `a260d19`이다. `/recovery-preview/mobile-access/teaching` 및 `/manage` 하위 경로의 가상 학교와 `/recovery-preview/editor-verification`의 편집 실습 자료를 구분한다. 운영 자료는 사용하지 않는다.

## 조사 기록

- `src/components/features/teaching/index.tsx`의 목록과 문서 상단에 같은 모바일 안내가 있었다. 비어 있는 목록은 설명에서, 학교 공유 문서는 `course-editor.tsx`에서 다시 안내했다. PC에서 공동작성 권한이 없는 사용자에게 보이는 설명과 모바일에서 PC 전용 관리 경로를 직접 열었을 때의 안내는 용도가 다르다.
- 목록은 `PageToolbar`, `SearchField`, `ReaderYearPicker`, `ReaderViewSegment`, `ReaderMoreMenu`, `Empty`를 사용한다. 관리 단계는 `ManagementTabs`를 사용하며 하위 화면 일부는 조회용 학년도 선택을 직접 구현한다.
- 수업표는 주차별 편집, 키보드 이동, 열 설정을 지원하는 전용 표다. 일반 목록표로 교체하지 않는다.

## 반영 및 브라우저 확인

- `index.tsx`에서 학년도 선택을 ReaderYearPicker로 통합했다. `course-editor.tsx`의 중복 모바일 안내를 제거하고 목록·빈 결과·문서 뒤의 `.teaching-reader-note` 한 곳에 둔다. PC 비편집자의 공동작성 권한 설명은 그대로 둔다. `document-header.tsx`는 비편집 상태의 교사명을 텍스트로 표시한다.
- `teaching-display.css`에서 폭 390·430px의 교과 카드가 한 장일 때 절반만 차지하는 현상을 해결했다. 평가명과 예정 시기는 조회할 때 긴 값을 읽을 수 있도록 `assessment-composition.tsx`에서 줄바꿈 가능한 텍스트로 표시하고 편집 시 입력은 유지한다.
- 수정 전후의 카드, 교수학습·평가계획, 편집 실습을 11개 폭에서 캡처했다. 목록형, 필터, 검색 결과 없음, 계획 작성, 문서 더보기, 제출·출력, 다크·큰 글자는 대표 폭에서 점검했다. 관리 6개 단계의 첫 화면은 768·1440px로 캡처했다. 실제 서버 조회가 필요한 단계의 내용은 검증 범위에서 제외한다.
- 320px 평가계획과 제출·출력은 스크롤 끝에서 안내가 콘텐츠 뒤에 한 번만 표시됐다. 작성표 로드와 학교 공통 양식 조회는 인증이 없어 실패 상태로 확인했다. 별도 편집 실습의 키보드 검사와 구분한다.
- 인증된 학교 자료의 읽기, 저장, 배포, 제출은 별도 검증 대상이다.
