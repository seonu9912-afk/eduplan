# ASVS 5.0.0 검증표

[OWASP ASVS 5.0.0 원문 CSV](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv)의 Level 1과 Level 2 요구사항 ID를 기준으로 작성했다. OWASP의 장·절 이름과 식별자는 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)으로 공개된다. 한국어 판정과 검증 범위는 이 브랜치에서 추가했다.

평가 범위는 로컬 프로덕션 빌드와 격리된 DB다. 요구사항의 일부만 확인했으면 미검증으로 두었다. 애플리케이션의 공통 응답 헤더 판정은 Next.js 구성과 로컬 응답 표본에 한정된다. 프록시·CDN을 포함한 배포 환경의 별도 확인이 필요하다. 실제 테스트와 적용 전 확인 사항은 [보안 문서](../SECURITY.md)에 정리했다.

총 253 개 · 충족 2개 · 미충족 1개 · 해당 없음 7개 · 미검증 243개

## V1 · Encoding and Sanitization

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V1.1.1 | 2 | Encoding and Sanitization Architecture | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.1.2 | 2 | Encoding and Sanitization Architecture | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.2.1 | 1 | Injection Prevention | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.2.2 | 1 | Injection Prevention | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.2.3 | 1 | Injection Prevention | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.2.4 | 1 | Injection Prevention | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.2.5 | 1 | Injection Prevention | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.2.6 | 2 | Injection Prevention | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.2.7 | 2 | Injection Prevention | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.2.8 | 2 | Injection Prevention | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.2.9 | 2 | Injection Prevention | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.1 | 1 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.2 | 1 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.3 | 2 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.4 | 2 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.5 | 2 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.6 | 2 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.7 | 2 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.8 | 2 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.9 | 2 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.10 | 2 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.3.11 | 2 | Sanitization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.4.1 | 2 | Memory, String, and Unmanaged Code | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.4.2 | 2 | Memory, String, and Unmanaged Code | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.4.3 | 2 | Memory, String, and Unmanaged Code | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.5.1 | 1 | Safe Deserialization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |
| V1.5.2 | 2 | Safe Deserialization | 미검증 | 가져오기·내보내기와 각 출력 환경의 전체 변환 경로 미확인 |

## V2 · Validation and Business Logic

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V2.1.1 | 1 | Validation and Business Logic Documentation | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.1.2 | 2 | Validation and Business Logic Documentation | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.1.3 | 2 | Validation and Business Logic Documentation | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.2.1 | 1 | Input Validation | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.2.2 | 1 | Input Validation | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.2.3 | 2 | Input Validation | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.3.1 | 1 | Business Logic Security | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.3.2 | 2 | Business Logic Security | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.3.3 | 2 | Business Logic Security | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.3.4 | 2 | Business Logic Security | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |
| V2.4.1 | 2 | Anti-automation | 미검증 | 모든 입력값과 동시 처리 경로에 대한 검증 근거 부족 |

## V3 · Web Frontend Security

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V3.2.1 | 1 | Unintended Content Interpretation | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.2.2 | 1 | Unintended Content Interpretation | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.3.1 | 1 | Cookie Setup | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.3.2 | 2 | Cookie Setup | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.3.3 | 2 | Cookie Setup | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.3.4 | 2 | Cookie Setup | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.4.1 | 1 | Browser Security Mechanism Headers | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.4.2 | 1 | Browser Security Mechanism Headers | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.4.3 | 2 | Browser Security Mechanism Headers | 미충족 | 프레임 제한만 설정했다. 스크립트 등 신뢰 원본을 제한하는 정책은 미적용 |
| V3.4.4 | 2 | Browser Security Mechanism Headers | 충족 | next.config.ts 공통 응답에 nosniff 설정. 로컬 응답 검사 |
| V3.4.5 | 2 | Browser Security Mechanism Headers | 충족 | next.config.ts 공통 응답에 no-referrer 설정. 로컬 응답 검사 |
| V3.4.6 | 2 | Browser Security Mechanism Headers | 미검증 | 같은 출처로 프레임 제한. 허용해야 하는 경로와 필요성은 미확인 |
| V3.5.1 | 1 | Browser Origin Separation | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.5.2 | 1 | Browser Origin Separation | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.5.3 | 1 | Browser Origin Separation | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.5.4 | 2 | Browser Origin Separation | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.5.5 | 2 | Browser Origin Separation | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.7.1 | 2 | Other Browser Security Considerations | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |
| V3.7.2 | 2 | Other Browser Security Considerations | 미검증 | 운영 프록시·브라우저·쿠키 설정과 모든 경로의 조합 미확인 |

## V4 · API and Web Service

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V4.1.1 | 1 | Generic Web Service Security | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |
| V4.1.2 | 2 | Generic Web Service Security | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |
| V4.1.3 | 2 | Generic Web Service Security | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |
| V4.2.1 | 2 | HTTP Message Structure Validation | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |
| V4.3.1 | 2 | GraphQL | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |
| V4.3.2 | 2 | GraphQL | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |
| V4.4.1 | 1 | WebSocket | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |
| V4.4.2 | 2 | WebSocket | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |
| V4.4.3 | 2 | WebSocket | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |
| V4.4.4 | 2 | WebSocket | 미검증 | 외부 API와 서버 액션 전체의 계약 및 설정 미확인 |

## V5 · File Handling

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V5.1.1 | 2 | File Handling Documentation | 미검증 | 모든 업로드 형식, 크기 제한과 저장소 설정 미확인 |
| V5.2.1 | 1 | File Upload and Content | 미검증 | 모든 업로드 형식, 크기 제한과 저장소 설정 미확인 |
| V5.2.2 | 1 | File Upload and Content | 미검증 | 모든 업로드 형식, 크기 제한과 저장소 설정 미확인 |
| V5.2.3 | 2 | File Upload and Content | 미검증 | 모든 업로드 형식, 크기 제한과 저장소 설정 미확인 |
| V5.3.1 | 1 | File Storage | 미검증 | 모든 업로드 형식, 크기 제한과 저장소 설정 미확인 |
| V5.3.2 | 1 | File Storage | 미검증 | 모든 업로드 형식, 크기 제한과 저장소 설정 미확인 |
| V5.4.1 | 2 | File Download | 미검증 | 모든 업로드 형식, 크기 제한과 저장소 설정 미확인 |
| V5.4.2 | 2 | File Download | 미검증 | 모든 업로드 형식, 크기 제한과 저장소 설정 미확인 |
| V5.4.3 | 2 | File Download | 미검증 | 모든 업로드 형식, 크기 제한과 저장소 설정 미확인 |

## V6 · Authentication

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V6.1.1 | 1 | Authentication Documentation | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.1.2 | 2 | Authentication Documentation | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.1.3 | 2 | Authentication Documentation | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.1 | 1 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.2 | 1 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.3 | 1 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.4 | 1 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.5 | 1 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.6 | 1 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.7 | 1 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.8 | 1 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.9 | 2 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.10 | 2 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.11 | 2 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.2.12 | 2 | Password Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.3.1 | 1 | General Authentication Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.3.2 | 1 | General Authentication Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.3.3 | 2 | General Authentication Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.3.4 | 2 | General Authentication Security | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.4.1 | 1 | Authentication Factor Lifecycle and Recovery | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.4.2 | 1 | Authentication Factor Lifecycle and Recovery | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.4.3 | 2 | Authentication Factor Lifecycle and Recovery | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.4.4 | 2 | Authentication Factor Lifecycle and Recovery | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.5.1 | 2 | General Multi-factor authentication requirements | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.5.2 | 2 | General Multi-factor authentication requirements | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.5.3 | 2 | General Multi-factor authentication requirements | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.5.4 | 2 | General Multi-factor authentication requirements | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.5.5 | 2 | General Multi-factor authentication requirements | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.6.1 | 2 | Out-of-Band authentication mechanisms | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.6.2 | 2 | Out-of-Band authentication mechanisms | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.6.3 | 2 | Out-of-Band authentication mechanisms | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.8.1 | 2 | Authentication with an Identity Provider | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.8.2 | 2 | Authentication with an Identity Provider | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.8.3 | 2 | Authentication with an Identity Provider | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |
| V6.8.4 | 2 | Authentication with an Identity Provider | 미검증 | Supabase 운영 인증 설정과 복구 수단 미확인 |

## V7 · Session Management

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V7.1.1 | 2 | Session Management Documentation | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.1.2 | 2 | Session Management Documentation | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.1.3 | 2 | Session Management Documentation | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.2.1 | 1 | Fundamental Session Management Security | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.2.2 | 1 | Fundamental Session Management Security | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.2.3 | 1 | Fundamental Session Management Security | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.2.4 | 1 | Fundamental Session Management Security | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.3.1 | 2 | Session Timeout | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.3.2 | 2 | Session Timeout | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.4.1 | 1 | Session Termination | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.4.2 | 1 | Session Termination | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.4.3 | 2 | Session Termination | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.4.4 | 2 | Session Termination | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.4.5 | 2 | Session Termination | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.5.1 | 2 | Defenses Against Session Abuse | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.5.2 | 2 | Defenses Against Session Abuse | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.6.1 | 2 | Federated Re-authentication | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |
| V7.6.2 | 2 | Federated Re-authentication | 미검증 | 실제 세션 회수, 만료 및 여러 기기의 동작 미확인 |

## V8 · Authorization

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V8.1.1 | 1 | Authorization Documentation | 미검증 | 변경 경로의 합성 데이터 회귀 검사 외 전체 API·뷰·RPC·스토리지 검증 필요 |
| V8.1.2 | 2 | Authorization Documentation | 미검증 | 변경 경로의 합성 데이터 회귀 검사 외 전체 API·뷰·RPC·스토리지 검증 필요 |
| V8.2.1 | 1 | General Authorization Design | 미검증 | 명부·업무분장 관리자의 함수 접근만 부분 검사. 모든 기능의 인가 행렬은 미확인 |
| V8.2.2 | 1 | General Authorization Design | 미검증 | 할 일·메뉴·업무분장에 대한 학교 및 사용자 격리 검사. 전체 객체 범위 미검증 |
| V8.2.3 | 2 | General Authorization Design | 미검증 | 명부 이메일 별도 보관과 수신자 원문 수정 제한 검사. 전체 필드별 접근 미확인 |
| V8.3.1 | 1 | Operation Level Authorization | 미검증 | 변경한 RPC와 RLS가 소속 또는 담당자를 검사함. 전체 서버 경로 검토 필요 |
| V8.4.1 | 2 | Other Authorization Considerations | 미검증 | 합성 학교 간 권한 검사 이외에 운영 데이터베이스, 파일 저장소 등 검증 필요 |

## V9 · Self-contained Tokens

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V9.1.1 | 1 | Token source and integrity | 미검증 | 토큰 발급자 설정 및 각 소비자의 검증 범위 미확인 |
| V9.1.2 | 1 | Token source and integrity | 미검증 | 토큰 발급자 설정 및 각 소비자의 검증 범위 미확인 |
| V9.1.3 | 1 | Token source and integrity | 미검증 | 토큰 발급자 설정 및 각 소비자의 검증 범위 미확인 |
| V9.2.1 | 1 | Token content | 미검증 | 토큰 발급자 설정 및 각 소비자의 검증 범위 미확인 |
| V9.2.2 | 2 | Token content | 미검증 | 토큰 발급자 설정 및 각 소비자의 검증 범위 미확인 |
| V9.2.3 | 2 | Token content | 미검증 | 토큰 발급자 설정 및 각 소비자의 검증 범위 미확인 |
| V9.2.4 | 2 | Token content | 미검증 | 토큰 발급자 설정 및 각 소비자의 검증 범위 미확인 |

## V10 · OAuth and OIDC

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V10.1.1 | 2 | Generic OAuth and OIDC Security | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.1.2 | 2 | Generic OAuth and OIDC Security | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.2.1 | 2 | OAuth Client | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.2.2 | 2 | OAuth Client | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.3.1 | 2 | OAuth Resource Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.3.2 | 2 | OAuth Resource Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.3.3 | 2 | OAuth Resource Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.3.4 | 2 | OAuth Resource Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.1 | 1 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.2 | 1 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.3 | 1 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.4 | 1 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.5 | 1 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.6 | 2 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.7 | 2 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.8 | 2 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.9 | 2 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.10 | 2 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.4.11 | 2 | OAuth Authorization Server | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.5.1 | 2 | OIDC Client | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.5.2 | 2 | OIDC Client | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.5.3 | 2 | OIDC Client | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.5.4 | 2 | OIDC Client | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.5.5 | 2 | OIDC Client | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.6.1 | 2 | OpenID Provider | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.6.2 | 2 | OpenID Provider | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.7.1 | 2 | Consent Management | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.7.2 | 2 | Consent Management | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |
| V10.7.3 | 2 | Consent Management | 미검증 | 프로젝트별 연동 공급자와 실제 사용 흐름 미확인 |

## V11 · Cryptography

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V11.1.1 | 2 | Cryptographic Inventory and Documentation | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.1.2 | 2 | Cryptographic Inventory and Documentation | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.2.1 | 2 | Secure Cryptography Implementation | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.2.2 | 2 | Secure Cryptography Implementation | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.2.3 | 2 | Secure Cryptography Implementation | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.3.1 | 1 | Encryption Algorithms | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.3.2 | 1 | Encryption Algorithms | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.3.3 | 2 | Encryption Algorithms | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.4.1 | 1 | Hashing and Hash-based Functions | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.4.2 | 2 | Hashing and Hash-based Functions | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.4.3 | 2 | Hashing and Hash-based Functions | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.4.4 | 2 | Hashing and Hash-based Functions | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.5.1 | 2 | Random Values | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |
| V11.6.1 | 2 | Public Key Cryptography | 미검증 | 관리형 서비스의 암호화 및 키 관리 설정 미확인 |

## V12 · Secure Communication

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V12.1.1 | 1 | General TLS Security Guidance | 미검증 | 운영 네트워크 및 서비스 간 전송 설정 미확인 |
| V12.1.2 | 2 | General TLS Security Guidance | 미검증 | 운영 네트워크 및 서비스 간 전송 설정 미확인 |
| V12.1.3 | 2 | General TLS Security Guidance | 미검증 | 운영 네트워크 및 서비스 간 전송 설정 미확인 |
| V12.2.1 | 1 | HTTPS Communication with External Facing Services | 미검증 | 운영 네트워크 및 서비스 간 전송 설정 미확인 |
| V12.2.2 | 1 | HTTPS Communication with External Facing Services | 미검증 | 운영 네트워크 및 서비스 간 전송 설정 미확인 |
| V12.3.1 | 2 | General Service to Service Communication Security | 미검증 | 운영 네트워크 및 서비스 간 전송 설정 미확인 |
| V12.3.2 | 2 | General Service to Service Communication Security | 미검증 | 운영 네트워크 및 서비스 간 전송 설정 미확인 |
| V12.3.3 | 2 | General Service to Service Communication Security | 미검증 | 운영 네트워크 및 서비스 간 전송 설정 미확인 |
| V12.3.4 | 2 | General Service to Service Communication Security | 미검증 | 운영 네트워크 및 서비스 간 전송 설정 미확인 |

## V13 · Configuration

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V13.1.1 | 2 | Configuration Documentation | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.2.1 | 2 | Backend Communication Configuration | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.2.2 | 2 | Backend Communication Configuration | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.2.3 | 2 | Backend Communication Configuration | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.2.4 | 2 | Backend Communication Configuration | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.2.5 | 2 | Backend Communication Configuration | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.3.1 | 2 | Secret Management | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.3.2 | 2 | Secret Management | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.4.1 | 1 | Unintended Information Leakage | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.4.2 | 2 | Unintended Information Leakage | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.4.3 | 2 | Unintended Information Leakage | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.4.4 | 2 | Unintended Information Leakage | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |
| V13.4.5 | 2 | Unintended Information Leakage | 미검증 | 원격 환경 분리와 배포 권한·비밀정보 관리 설정 미확인 |

## V14 · Data Protection

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V14.1.1 | 2 | Data Protection Documentation | 미검증 | 운영 저장소·캐시·백업과 전체 보유 기간 미확인 |
| V14.1.2 | 2 | Data Protection Documentation | 미검증 | 운영 저장소·캐시·백업과 전체 보유 기간 미확인 |
| V14.2.1 | 1 | General Data Protection | 미검증 | 운영 저장소·캐시·백업과 전체 보유 기간 미확인 |
| V14.2.2 | 2 | General Data Protection | 미검증 | 운영 저장소·캐시·백업과 전체 보유 기간 미확인 |
| V14.2.3 | 2 | General Data Protection | 미검증 | 운영 저장소·캐시·백업과 전체 보유 기간 미확인 |
| V14.2.4 | 2 | General Data Protection | 미검증 | 운영 저장소·캐시·백업과 전체 보유 기간 미확인 |
| V14.3.1 | 1 | Client-side Data Protection | 미검증 | 운영 저장소·캐시·백업과 전체 보유 기간 미확인 |
| V14.3.2 | 2 | Client-side Data Protection | 미검증 | 운영 저장소·캐시·백업과 전체 보유 기간 미확인 |
| V14.3.3 | 2 | Client-side Data Protection | 미검증 | 운영 저장소·캐시·백업과 전체 보유 기간 미확인 |

## V15 · Secure Coding and Architecture

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V15.1.1 | 1 | Secure Coding and Architecture Documentation | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.1.2 | 2 | Secure Coding and Architecture Documentation | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.1.3 | 2 | Secure Coding and Architecture Documentation | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.2.1 | 1 | Security Architecture and Dependencies | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.2.2 | 2 | Security Architecture and Dependencies | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.2.3 | 2 | Security Architecture and Dependencies | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.3.1 | 1 | Defensive Coding | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.3.2 | 2 | Defensive Coding | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.3.3 | 2 | Defensive Coding | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.3.4 | 2 | Defensive Coding | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.3.5 | 2 | Defensive Coding | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.3.6 | 2 | Defensive Coding | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |
| V15.3.7 | 2 | Defensive Coding | 미검증 | 전체 구성요소 목록, 업데이트 정책 및 신뢰 경계 추가 확인 필요 |

## V16 · Security Logging and Error Handling

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V16.1.1 | 2 | Security Logging Documentation | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.2.1 | 2 | General Logging | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.2.2 | 2 | General Logging | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.2.3 | 2 | General Logging | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.2.4 | 2 | General Logging | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.2.5 | 2 | General Logging | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.3.1 | 2 | Security Events | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.3.2 | 2 | Security Events | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.3.3 | 2 | Security Events | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.3.4 | 2 | Security Events | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.4.1 | 2 | Log Protection | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.4.2 | 2 | Log Protection | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.4.3 | 2 | Log Protection | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.5.1 | 2 | Error Handling | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.5.2 | 2 | Error Handling | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |
| V16.5.3 | 2 | Error Handling | 미검증 | 운영 로그·마스킹·접근 및 사고 대응 절차 미확인 |

## V17 · WebRTC

| ID | 수준 | 절 | 판정 | 근거 또는 남은 확인 |
| --- | --- | --- | --- | --- |
| V17.1.1 | 2 | TURN Server | 해당 없음 | 앱 소스와 기존 편집기에 WebRTC 연결 기능이 없음 |
| V17.2.1 | 2 | Media | 해당 없음 | 앱 소스와 기존 편집기에 WebRTC 연결 기능이 없음 |
| V17.2.2 | 2 | Media | 해당 없음 | 앱 소스와 기존 편집기에 WebRTC 연결 기능이 없음 |
| V17.2.3 | 2 | Media | 해당 없음 | 앱 소스와 기존 편집기에 WebRTC 연결 기능이 없음 |
| V17.2.4 | 2 | Media | 해당 없음 | 앱 소스와 기존 편집기에 WebRTC 연결 기능이 없음 |
| V17.3.1 | 2 | Signaling | 해당 없음 | 앱 소스와 기존 편집기에 WebRTC 연결 기능이 없음 |
| V17.3.2 | 2 | Signaling | 해당 없음 | 앱 소스와 기존 편집기에 WebRTC 연결 기능이 없음 |
