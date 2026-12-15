# 수업·평가 점검

기준 커밋은 `a260d19`이다. `/recovery-preview/mobile-access/teaching` 및 `/manage` 하위 경로의 가상 학교와 `/recovery-preview/editor-verification`의 편집 실습 자료를 구분한다. 운영 자료는 사용하지 않는다.

## 조사 기록

- `src/components/features/teaching/index.tsx`의 목록과 문서 상단에 같은 모바일 안내가 있었다. 비어 있는 목록은 설명에서, 학교 공유 문서는 `course-editor.tsx`에서 다시 안내했다. PC에서 공동작성 권한이 없는 사용자에게 보이는 설명과 모바일에서 PC 전용 관리 경로를 직접 열었을 때의 안내는 용도가 다르다.
- 목록은 `PageToolbar`, `SearchField`, `ReaderYearPicker`, `ReaderViewSegment`, `ReaderMoreMenu`, `Empty`를 사용한다. 관리 단계는 `ManagementTabs`를 사용하며 하위 화면 일부는 조회용 학년도 선택을 직접 구현한다.
- 수업표는 주차별 편집, 키보드 이동, 열 설정을 지원하는 전용 표다. 일반 목록표로 교체하지 않는다.

## 후속 확인

화면 비교와 회귀 검사가 진행 중이다. 인증된 학교 자료의 읽기, 저장, 배포, 제출은 이 점검에 포함하지 않는다.
