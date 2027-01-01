# vachur

3개 파츠(몸·얼굴·머리카락)로 만든 리깅 버츄얼 웹앱. PC·모바일 브라우저에서 바로 테스트할 수 있어요.

## 기능
- 얼굴 트래킹(MediaPipe): 고개 돌리기/끄덕이기/기울이기, 눈 깜빡임, 시선, 눈썹, 입 벌리기·웃기
- 머리카락 흔들림(스프링 물리), 숨쉬기, 3D 느낌의 시차 회전
- 마이크 립싱크(카메라 없이도 입이 움직임)
- 카메라 없이: 화면 드래그 = 바라보기, 누르고 있기 = 말하기, 자동 눈 깜빡임
- 배경: 그린/블루/마젠타/흰/검정/투명/직접 선택 → OBS 크로마키용
- 단축키: `H` UI 숨기기, `C` 정면 보정, `G` 그린, `B` 블루, `T` 투명

## 실행
- 웹: GitHub Pages 주소로 접속 (카메라는 https에서만 동작)
- 로컬: `python -m http.server` 후 `http://localhost:8000`
- Windows exe: `apk_exe` 저장소의 `vachur-desktop`

## 파일
- `rig.js` 메시 변형 리그 + WebGL 렌더러
- `tracker.js` 얼굴 트래킹 → 파라미터
- `app.js` UI·입력·마이크
- `assets/` 분리된 파츠와 `rig.json`(눈 윤곽, 입 위치 등 리깅 데이터)

## 파츠 다시 만들기
`source/`의 원본 3장을 바꾸고 `python tools/build_parts.py` 실행 → `assets/` 갱신.
이목구비·머리카락 위치는 `tools/build_parts.py`의 `LAYOUT`(배율, x, y)으로 조절해요.
머리카락 가닥(45개)은 `tools/hair_strands.py`에서 나눠요.

## 캐릭터
- `assets/neko/` 고양이(기본값): `source/neko/` 5장 → `python tools/build_neko.py`
- `assets/` 빨간 후드: `source/` 3장 → `python tools/build_parts.py`
- 설정의 "캐릭터"에서 바꿔요. 주소 뒤에 `?char=classic`을 붙여도 돼요.

## 옆면
`source/turn_left.png`(왼쪽을 보는 머리 그림)가 기준이에요. 파츠를 다시 만든 뒤에는 `python tools/build_turn.py`도 실행해요. 오른쪽은 좌우 반전으로 만들어요.
