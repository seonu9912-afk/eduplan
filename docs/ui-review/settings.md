# 학교 설정 및 교직원 관리 UI 점검

기준은 운영과 일치한 `main`의 `a260d19`다. `src/components/workspace-app.tsx`에서 768px 미만은 PC 전용으로 제한된다. `mobile-access/settings`와 `mobile-access/teachers`는 이 동작까지 포함한 로컬 가상 관리자 경로다. `operations`에 있는 모바일 폼은 별도 실습용으로 구분한다.

- 소스 확인 완료. 학교 정보, 학교 운영, 구성원 및 권한, 시스템 관리의 해시 이동은 `features/settings.tsx`가 담당한다. 실제 명부, 조직, 담임, 교원 수급, 계정·권한은 `features/staffing.tsx`의 `ManagementTabs`에 속한다.
- 화면 확인 예정. `school-settings-layout.css`의 여러 중복 분기, `school-extras.css`의 연결·날씨 검색창, `staffing-display.css`의 목록 및 검색 설정을 실제 화면과 대조한다.
