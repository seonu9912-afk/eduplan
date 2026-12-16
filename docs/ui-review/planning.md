# 교육과정·학사일정 UI 검토

기준은 main `a260d19`이다. `src/components/workspace-app.tsx`의 조회·편성 경로, `src/components/features/`의 실제 컴포넌트와 CSS를 대조했다.

- 일반 업무의 `OfficialCurriculum`, `OfficialSchedule`은 PageToolbar, ReaderPeriodNavigator, ReaderViewSegment를 함께 쓴다. `curriculum-display.css`에는 슬롯 도입 이전의 도구 모음 선택자가 남아 있었다.
- 담당 업무의 `CurriculumSimpleV5`, `AcademicCalendar`는 ManagementTabs, PageToolbar, ReaderYearPicker를 쓴다. 편성표의 고정 열과 페이지 추적 헤더, 교육활동의 행 단위 편집기는 일반 목록표와 구분한다.


## 1차 반영

- `official-curriculum.tsx`의 공개 버전 선택을 PageToolbar의 navigation 슬롯에 배치하고 ReaderViewSegment를 감싸던 중복 그룹을 제거했다. 학년도·입학년도, 인쇄·버전 동작은 유지했다. `curriculum-display.css`에서 이전 툴바의 미사용 선택자를 제거했다. 편성표가 없으면 학년별 미공개 반복 문장을 공통 Empty 한 곳에서 설명한다. `school-plan-readers.tsx`의 공개 전 학사일정 및 업무계획도 Empty를 사용한다.
- 기준 캡처에는 교육과정과 학사일정 조회, 교육과정 편성 2단계와 학사일정 편성 5단계, 공개본·입학년도별 보기, 월간·주간·연간, 모의 과목 선택과 자유학기 설정 팝업이 포함된다. 로컬 관리자 화면에서 저장 이력 읽기에 백엔드가 필요한 경우 오류가 보이므로 편집은 실습 경로와 별도로 검증한다.
- 수정 후 320·390·768·1440px의 공개본, 입학년도별 보기, 월간·주간·연간을 다시 캡처했다. PC 편성 단계와 과목 선택·자유학기 설정·시수 표는 768·1440px에서 재캡처했다. 좁은 달력에서는 일정 제목의 말줄임과 상세 열기, 다열 시수 표에서는 내부 가로 스크롤을 유지한다.
