# OVS 28기 입문교육 안내·회신 페이지

다른 컴퓨터·새 대화에서 이어서 작업할 때 이 파일부터 읽는다. 공개 저장소이므로 PIN·명단·개인 계정 정보는 여기에 쓰지 않는다.

## 주소
| 화면 | 주소 |
|---|---|
| 대상자 (이름 + 휴대폰 뒤 4자리 로그인) | https://tnwls4650-sketch.github.io/ovs28-reply/ |
| 관리자 (PIN은 사용자에게 물을 것) | https://tnwls4650-sketch.github.io/ovs28-reply/?admin |

## 구조
- `index.html` — 화면 전부(대상자 안내·회신·문의 / 관리자). 넓은 화면은 왼쪽 메뉴, 900px 미만은 아래 탭(앱처럼). 홈 화면 추가(manifest + sw.js, 캐시 없음).
- `js/core.js` — 거리 계산·명단 읽기·동 추출·CSV 칸 (node 테스트 공용).
- `data/config.js` — 저장소 주소 `apiUrl`(비우면 연습 모드: 이름 연습/0000, 관리자 0000).
- `data/schedule.js` — 교육 일정. 일정안 아티팩트(7vuh1QvNoEDKnmGyfKXNsN)가 바뀌면 이 파일을 고친다.
- `data/offices.js` — 배치 후보(1팀 = 경인·동부영업부 6곳, 2팀 7거점) + 좌표.
- `apps-script/Code.gs` — 저장소 코드 사본. 실제 실행본은 tnwls4650 계정 Apps Script "OVS28기 회신 저장소"(시트·드라이브 폴더 "OVS28기 자기소개 파일"도 같은 계정).
  - 고치면: 편집기에 붙여넣기 → 배포 → 배포 관리 → 연필 → 새 버전 → 배포 (URL 유지).
  - PIN·시트·폴더 ID는 스크립트 속성에만.
- 테스트: `node --test test/*.test.js` (Apps Script는 test/gs-stub.js로 흉내).

## 확정 사항
- 로그인: 아이디 = 이름, 비번 = 휴대폰 뒤 4자리. 본인 회신만 보임. 5회 틀리면 10분, 전체 30회/시간이면 전체 잠금. 관리자 PIN 8자리, 5회 틀리면 30분 잠금.
- 회신: 참석 여부(불참이면 사유만 필수) / 거주지(카카오 우편번호 → 동까지만 저장) / 자기소개 파일(10MB 이하, 9.9MB 실측 약 27초).
- 관리자: 가까운 영업소는 동 좌표(OpenStreetMap, 동 이름만 보냄) 기준 직선거리. 배치는 직접 고름.
- 디자인: 온보딩 노트와 같은 결(네이비는 머리 띠만, 금색 포인트, 글씨: 제목 에디토리얼 세리프(Fraunces·Noto Serif KR), 숫자·라벨·본문 바우하우스 기하 산세리프(Jost) + IBM Plex Sans KR).

## 작업 방식
- 사용자에게 PowerShell·git을 시키지 않는다. commit·push는 Claude가.
