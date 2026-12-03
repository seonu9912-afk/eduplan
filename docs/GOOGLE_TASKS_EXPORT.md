# Google Tasks 개인 할 일 내보내기 (1차)
 
기존 캘린더 연동은 변경하지 않는다. 학교 관리자가 허용한 학사일정·일반 업무계획을 읽기 전용 iCalendar 주소로 구독한다. 개인 시간표, 배포받은 업무, 내부 자료는 기존 구독 범위에 포함하지 않는다.

## Google Tasks 설정
1. Google Cloud 프로젝트에서 Google Tasks API를 활성화하고 OAuth 동의 화면을 구성한다. 테스트 상태라면 승인된 테스트 계정만 사용한다. 외부 사용자 제공 전 Google 검증 및 개인정보 고지를 확인한다.
2. 웹 애플리케이션 OAuth 클라이언트를 만들고 승인된 리디렉션 URI에 https://eduplan-silk.vercel.app/api/integrations/google-tasks/callback 를 정확히 등록한다.
3. 운영 Vercel의 서버 전용 환경변수 GOOGLE_TASKS_CLIENT_ID, GOOGLE_TASKS_CLIENT_SECRET, GOOGLE_TASKS_REDIRECT_URI를 설정한다. 저장소·로그·NEXT_PUBLIC 변수에 비밀값을 넣지 않는다. 검증 환경은 별도 클라이언트를 사용한다.
4. 운영 재배포 후 테스트 계정의 가상 개인 할 일 하나에서 Google Tasks로 내보내기 → 전송 범위 확인 → 동의하고 Google 계정 선택 → 기본 목록 확인 순서로 검증한다.

## 범위와 제약
- 본인 소유의 미완료 개인 할 일만 명시적으로 복사한다. 학교 업무계획 연결 항목·배포 업무·취소/완료 항목 제외.
- 제목, 마감 날짜, 일반적인 출처 안내만 전송한다. 마감 시각은 Google Tasks REST API에서 지원하지 않는다. 자료·설명·수신자·내부 링크는 전송하지 않는다.
- 자동 동기화·중복 제거·삭제 전파·알림 설정은 아직 지원하지 않는다. 재전송하면 중복될 수 있고, 불명확한 발송 결과는 외부 목록 확인 후 수동 판단한다.
- RLS로 소유권을 재검증하며 동의 시점의 버전을 확인한다. OAuth state, PKCE, 10분 유효 서명된 HttpOnly 쿠키, 단발성 온라인 접근을 사용한다. 토큰은 저장하지 않는다.
- 학교 업무 자동 내보내기 및 개인 시간표 구독은 학교 정책, 최소 권한, 철회, 안정적 식별자와 동기화 정책을 별도로 설계한 후 진행한다.

공식 문서:
https://developers.google.com/identity/protocols/oauth2/web-server
https://developers.google.com/workspace/tasks/reference/rest/v1/tasks/insert
https://developers.google.com/workspace/tasks/reference/rest/v1/tasks
