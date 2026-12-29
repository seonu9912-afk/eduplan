# 학교 기본 링크 접속 기록

2026년 12월 26일 UTC에 외부 개발 환경에서 HTTPS GET으로 최초 페이지를 요청했다. 리디렉션은 HTTPS만 허용하고 12초 후 대기를 중단했다. 응답 200은 페이지 수신을 뜻한다. 교육청의 공식 확인, 업무망 인증 및 로그인 성공 여부는 미검증이다. 업무포털 17개 모두 503을 반환했다. 외부망 또는 중계 서버 제한 가능성이 있다.

운영 적용 전 학교 내부망에서 아래 업무포털과 EVPN을 확인하고, 교육청 개편에 따른 코드와 도메인 변동을 확인해야 한다. 특히 광주와 전남은 F10 및 Q10의 기존 코드 기준이다.

| 나이스 | 업무포털 | EVPN | 교육청 |
| --- | --- | --- | --- |
| B10 | sen.eduptl.kr · 503 | evpn.sen.go.kr · 503 | www.sen.go.kr · 200 |
| C10 | pen.eduptl.kr · 503 | evpn.pen.go.kr · 200 | www.pen.go.kr · 200 |
| D10 | dge.eduptl.kr · 503 | evpn.dge.go.kr · 200 | www.dge.go.kr · 200 |
| E10 | ice.eduptl.kr · 503 | evpn.ice.go.kr · 200 | www.ice.go.kr · 403 |
| F10 | gen.eduptl.kr · 503 | evpn.gen.go.kr · 503 | www.gen.go.kr · 200 |
| G10 | dje.eduptl.kr · 503 | evpn.dje.go.kr · 200 | www.dje.go.kr · 200 |
| H10 | use.eduptl.kr · 503 | evpn.use.go.kr · 503 | www.use.go.kr · 400 |
| I10 | sje.eduptl.kr · 503 | evpn.sje.go.kr · 503 | www.sje.go.kr · 503 |
| J10 | goe.eduptl.kr · 503 | evpn.goe.go.kr · 200 | www.goe.go.kr · 200 |
| K10 | gwe.eduptl.kr · 503 | evpn.gwe.go.kr · 시간 초과 | www.gwe.go.kr · 시간 초과 |
| M10 | cbe.eduptl.kr · 503 | evpn.cbe.go.kr · 503 | www.cbe.go.kr · 200 |
| N10 | cne.eduptl.kr · 503 | evpn.cne.go.kr · 503 | www.cne.go.kr · 200 |
| P10 | jbe.eduptl.kr · 503 | evpn.jbe.go.kr · 503 | www.jbe.go.kr · 503 |
| Q10 | jne.eduptl.kr · 503 | evpn.jne.go.kr · 200 | www.jne.go.kr · 503 |
| R10 | gbe.eduptl.kr · 503 | evpn.gbe.kr · 200 | www.gbe.kr · 200 |
| S10 | gne.eduptl.kr · 503 | evpn.gne.go.kr · 503 | www.gne.go.kr · 200 |
| T10 | jje.eduptl.kr · 503 | evpn.jje.go.kr · 503 | www.jje.go.kr · 503 |

매핑은 regional_school_links 마이그레이션에 있다. 신규 등록과 나이스 최초 연결, 기존 학교 일괄 처리에 같은 함수를 쓴다. 학교 홈페이지는 나이스의 HMPG_ADRES를 정규화한 homepage_url을 사용한다. 미등록 교육청 코드와 학교 업무 그룹이 없는 학교에는 추가하지 않는다. 주소 또는 이름이 같은 항목이 이미 있으면 보존한다. 기존 교무·학사 그룹에서 주소와 이름이 모두 일치한 업무포털만 같은 ID로 옮긴다. 생성 후 학교 정보가 바뀌더라도 관리자가 저장한 메뉴 구성은 유지된다.

## Phase 17 재검증

`npm run check:regional-links`가 코드와 정적 URL 조합을 네트워크 없이 검사한다. 격리한 PostgreSQL에서 전체 17개 코드로 서로 다른 학교를 만들어 학교 업무 메뉴의 주소, 순서와 중복 방지를 검증했다. PC와 모바일은 같은 학교별 원본을 읽으며 외부 링크에 새 탭 안내와 `noopener noreferrer`를 사용한다.

2026년 12월 26일 UTC에 `npm run check:regional-links -- --online`으로 51개 주소를 재요청했다. 인증 정보 없이 첫 HTTPS 응답만 확인했다. 200은 17건이며 503은 30건이다. 인천 교육청 첫 응답은 302였고 기존 측정에서 이동 후 403이었다. 울산 교육청은 400, 강원 EVPN 및 홈페이지는 제한 시간 내 응답을 확인하지 못했다. 외부 응답으로 내부망 주소 변경을 확정하지 않았다.

| 나이스 | 업무포털 | EVPN | 교육청 |
| --- | --- | --- | --- |
| B10 | sen.eduptl.kr · 503 | evpn.sen.go.kr · 503 | www.sen.go.kr · 200 |
| C10 | pen.eduptl.kr · 503 | evpn.pen.go.kr · 200 | www.pen.go.kr · 200 |
| D10 | dge.eduptl.kr · 503 | evpn.dge.go.kr · 200 | www.dge.go.kr · 200 |
| E10 | ice.eduptl.kr · 503 | evpn.ice.go.kr · 200 | www.ice.go.kr · 302 |
| F10 | gen.eduptl.kr · 503 | evpn.gen.go.kr · 503 | www.gen.go.kr · 200 |
| G10 | dje.eduptl.kr · 503 | evpn.dje.go.kr · 200 | www.dje.go.kr · 200 |
| H10 | use.eduptl.kr · 503 | evpn.use.go.kr · 503 | www.use.go.kr · 400 |
| I10 | sje.eduptl.kr · 503 | evpn.sje.go.kr · 503 | www.sje.go.kr · 503 |
| J10 | goe.eduptl.kr · 503 | evpn.goe.go.kr · 200 | www.goe.go.kr · 200 |
| K10 | gwe.eduptl.kr · 503 | evpn.gwe.go.kr · 미확인 | www.gwe.go.kr · 미확인 |
| M10 | cbe.eduptl.kr · 503 | evpn.cbe.go.kr · 503 | www.cbe.go.kr · 200 |
| N10 | cne.eduptl.kr · 503 | evpn.cne.go.kr · 503 | www.cne.go.kr · 200 |
| P10 | jbe.eduptl.kr · 503 | evpn.jbe.go.kr · 503 | www.jbe.go.kr · 503 |
| Q10 | jne.eduptl.kr · 503 | evpn.jne.go.kr · 200 | www.jne.go.kr · 503 |
| R10 | gbe.eduptl.kr · 503 | evpn.gbe.kr · 200 | www.gbe.kr · 200 |
| S10 | gne.eduptl.kr · 503 | evpn.gne.go.kr · 503 | www.gne.go.kr · 200 |
| T10 | jje.eduptl.kr · 503 | evpn.jje.go.kr · 503 | www.jje.go.kr · 503 |
