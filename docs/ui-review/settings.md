# 학교 설정 및 교직원 관리 UI 점검

기준은 운영과 일치한 `main`의 `a260d19`다. `src/components/workspace-app.tsx`에서 768px 미만은 PC 전용으로 제한된다. `mobile-access/settings`와 `mobile-access/teachers`는 이 동작까지 포함한 로컬 가상 관리자 경로다. `operations`에 있는 모바일 폼은 별도 실습용으로 구분한다.

- 소스 확인 완료. 학교 정보, 학교 운영, 구성원 및 권한, 시스템 관리의 해시 이동은 `features/settings.tsx`가 담당한다. 실제 명부, 조직, 담임, 교원 수급, 계정·권한은 `features/staffing.tsx`의 `ManagementTabs`에 속한다.

## 후속 결과

- `settings.tsx`, `school-information-settings.tsx`, `school-settings-layout.css`, `school-extras.css`에서 학교명·학교급·나이스 검색 입력의 높이를 맞추고 학교명을 중복 카드에서 페이지 제목 옆으로 옮겼다. 일반 PC 기준 36px, 큰 글자 44px이다. 검색과 저장의 역할을 구분해 기존 폼의 Field, Button을 사용한다.
- `staffing.tsx`와 `staffing-display.css`에서 교원 검색 결과가 없을 때 헤더만 남던 표를 없애고 Empty를 재사용한다. 조직·담임·수급·계정 단계를 확인하고 이전 툴바와 필터 규칙을 정리했다.
- 학교 설정 4개 분류와 바로가기·날씨 설정은 768·1440px에서 캡처 대조했다. 교원 등록, 명부 0명, 19명, 계정 연결 필터 1명, 검색 결과 없음, 다크·큰 글자도 확인했다. 768px 실습 화면에서 필터 하단이 화면 밖에 위치하던 문제는 공통 SearchField에서 다룬다. 실계정 초대·권한 변경과 나이스 응답은 제외했다.
- 검색 결과가 19명에서 한 명으로 줄면 필터 하단이 뷰포트를 벗어나고 상위 `.panel`의 잘림 규칙이 필터를 가렸다. `src/components/ui/search-field.tsx`와 `src/app/design-components.css`에서 데스크톱의 앵커 위치와 남은 공간을 반영하고 명부의 불필요한 패널 클래스를 없앴다. 모바일 하단 시트는 유지한다. 768px 다크 모드·큰 글자의 적용 전후를 900px 및 640px 높이에서 확인했다. 표의 ‘담임’과 ‘실제 배정’ 등은 어절을 유지해 줄바꿈한다.
