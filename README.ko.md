# addmememark

명령어 하나로 Expo·Flutter 앱이나 웹사이트에 광고를 붙입니다.

```
npx addmememark init
```

- **앱 (Expo, Flutter):** AdMob 배너, 전면, 보상형 광고
- **웹 (React, Next.js, Vite, HTML):** AdSense 디스플레이 광고

ID가 없어도 앱에는 테스트 광고, 웹에는 예시 광고가 내 컴퓨터에서 바로 보입니다. ID가 생기면 다시 실행하세요.

```
npx addmememark init --android-app-id ca-app-pub-X~Y --android-banner ca-app-pub-X/Z
npx addmememark init --client ca-pub-X --slot 1234567890
```

## AI에게 맡기기

**Claude Code:** 플러그인을 한 번 설치하면 "광고 붙여줘"라고만 말하면 됩니다.

```
/plugin marketplace add wjd95482/addmememark
/plugin install addmememark@addmememark
```

**Cursor, Codex, Gemini CLI 등:** "npx addmememark 를 사용해서 내 앱에 광고 붙여줘"라고 말하세요. AI용 안내는 [AGENTS.md](AGENTS.md)에 있습니다.

## 알아서 처리하는 것

- 광고를 불러오기 전 개인정보 동의 (Google UMP)
- 개발 중에는 테스트 광고만 표시해 본인 광고 클릭 사고 방지
- AdMob 정책에 맞춘 전면 광고 빈도, 광고가 실패해도 멈추지 않는 앱
- 출시용 빌드 보존 규칙: 없으면 코드 압축 때문에 앱이 켜지자마자 꺼짐
- `ads.txt`, `app-ads.txt` 생성
- `npx addmememark status`: 어디까지 됐는지와 지금 할 일 하나를 알려 줌
- `npx addmememark doctor --site https://내사이트`: 공개한 사이트의 `ads.txt`까지 점검 (이때만 내 사이트에 접속)
- `npx addmememark estimate --goal 100 --impressions 5 --ecpm-low 1 --ecpm-high 3`: 월 목표 금액에 필요한 하루 사용자 수 계산
- `npx addmememark launch-check`: 광고가 없어도 되는 출시 전 점검. 노출된 비밀 키, 누구나 쓸 수 있는 데이터베이스, 내 컴퓨터에서만 되는 주소, 예시 패키지 이름, 디버그 서명, 빠진 개인정보처리방침 등을 찾음
- `npx addmememark remember`: `AGENTS.md`와 `CLAUDE.md`에 메모를 남겨, 다음부터는 어떤 AI에게든 "광고 붙여줘"라고만 해도 알아듣기 쉽게 함. 직접 실행할 때만 적고 `--undo`로 지움
- `npx addmememark doctor`: 잘못된 ID, 앱 충돌 원인, 흔한 정책 위반, 코드에 남은 비밀 키 점검
- `npx addmememark estimate`: 직접 입력한 수치로 월 예상 수익 범위 계산

코드는 내 프로젝트 안에 생성되며 자유롭게 고칠 수 있습니다. 광고 수익은 전액 본인의 구글 계정으로 들어갑니다. addmememark은 수수료를 받지 않고 어떤 데이터도 전송하지 않습니다.

## 필요 조건

Node 20 이상. Expo 앱은 React Native 0.86 이상과 개발 빌드가 필요합니다(Expo Go에서는 AdMob이 동작하지 않습니다). Flutter는 3.38.1 이상이 필요합니다. 일반 React Native, PC 프로그램은 지원하지 않습니다.

`doctor`는 흔한 실수를 찾아 줄 뿐, 구글의 승인을 보장하지 않습니다.

addmememark은 Google과 관련이 없습니다. AdMob과 AdSense는 Google LLC의 상표입니다.
