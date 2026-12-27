# 우리집 재고 노트 · AI 작업 지침

Claude Code, Codex처럼 이 폴더에서 명령을 실행할 수 있는 AI가 읽는 지침이다. 사용자는 개발자가 아닐 수 있으니 한국어로 쉽게 설명하고, 사용자가 직접 해야 하는 일만 부탁한다.

## 사용자가 "설치해줘", "세팅해줘"라고 하면

목표: 사용자 **본인의** Firebase 프로젝트를 만들어 앱을 배포하고, 접속할 주소를 알려 준다. 아래를 순서대로 진행한다.

1. **이미 설치했는지 확인한다.** `.fridge-project.json`이 있으면 이미 연결된 프로젝트가 있는 것이다. 지우거나 새로 만들지 말고, 다시 배포할지 물어본다.
2. **Node.js를 확인한다.** `node --version`이 24 이상이면 된다. 없으면 사용자에게 알리고 허락을 받아 설치한다. Windows는 `winget install OpenJS.NodeJS.LTS`, 그 밖에는 https://nodejs.org/ 를 쓴다. 설치한 뒤 `node`를 찾지 못하면 터미널이나 AI 앱을 다시 열게 한다.
3. **의존성을 설치한다.** `npm ci`를 실행한다. PowerShell에서 막히면 `npm.cmd ci`를 쓴다.
4. **사용자에게 미리 알린다.**
   - 본인 Google 계정에 새 Firebase 프로젝트가 생긴다. 결제 계정은 연결하지 않는다.
   - Firebase를 처음 쓰는 계정이면 https://console.firebase.google.com/ 에 로그인해 약관에 먼저 동의해야 한다.
   - 새 창에서 Gemini 기능과 사용 통계 수집을 물을 수 있다. 둘 다 `n`을 골라도 된다. 그다음 브라우저가 열리면 본인 계정으로 허용한다.
5. **사용자가 준비됐다고 하면 배포 창을 연다.** 로그인할 때 키보드 입력이 필요해서 AI의 셸에서 바로 실행하면 멈추거나 실패한다. 반드시 별도 창에서 연다.
   - Windows PowerShell: `Start-Process -FilePath .\GoogleSync.cmd`
   - Mac·Linux: 사용자에게 터미널에서 이 폴더로 이동해 `npm run cloud`를 실행해 달라고 한다.
   - 창을 열 수 없는 환경이면 사용자에게 **GoogleSync.cmd**를 두 번 클릭해 달라고 한다.
6. **결과를 확인한다.** 사용자가 창이 끝났다고 하면 `.fridge-project.json`에 `"auth": true`가 있는지 본다. 주소는 `https://<id>.firebaseapp.com`이며 `<id>`는 그 파일의 `id`다. 주소와 `/__/firebase/init.json`이 열리는지 확인한다.
7. **마무리로 알려 준다.** 접속 주소, PC와 휴대폰에서 같은 Google 계정으로 로그인하는 것, `.fridge-project.json`을 지우지 말 것. 실제 로그인은 사용자가 확인한다.

### 막혔을 때

사용자에게 창에 보이는 오류를 붙여 달라고 하고, 필요하면 `firebase-debug.log`의 끝부분을 본다. 이 로그에는 계정 정보가 있을 수 있으니 외부에 올리지 않는다. `GoogleSync.cmd`는 다시 실행해도 `.fridge-project.json`에 적힌 같은 프로젝트를 이어서 쓴다.

| 증상 | 확인할 것 |
| --- | --- |
| 프로젝트를 만들지 못함 | Firebase 콘솔 약관 동의, 계정의 프로젝트 개수 한도, 회사·학교 계정의 제한 |
| 다른 계정으로 로그인됨 | `npx firebase logout` 뒤에 다시 실행. 이미 만든 프로젝트가 있으면 먼저 사용자에게 확인 |
| 앱에서 Google 로그인이 안 됨 | 브라우저 팝업 허용, Firebase 콘솔 Authentication → 로그인 제공업체의 Google 사용 설정 |

## 지킬 것

- 비밀번호나 인증 코드를 채팅에 적어 달라고 하지 않는다. 로그인은 사용자가 브라우저에서 한다.
- 결제 계정 연결, 요금제 변경, Firebase 프로젝트나 데이터 삭제는 사용자가 분명히 요청할 때만 한다.
- `.fridge-project.json`, `firebase.deploy.json`, `*.log`, `.env*`는 커밋하거나 공유하지 않는다.
- 원본 저장소 `clibyfriend/jaego-note`에는 푸시하거나 풀 리퀘스트, 이슈를 올리지 않는다. 고친 내용은 이 PC에만 둔다. 사용자가 GitHub에 올려 달라고 하면 사용자 본인 계정의 새 비공개 저장소를 쓴다. 원본 저장소의 주인이 자기 저장소에 올리는 것은 예외다.

## 앱을 고칠 때

- React + TypeScript + Vite 앱이다. 원본은 `src/`, 접근 규칙은 `firestore.rules`, 배포는 `deploy.mjs`다. `dist/`는 직접 고치지 않는다.
- 고친 뒤 `npm test`를 실행한다(Chrome 필요). 동기화나 접근 규칙을 바꿨으면 `npm run test:sync`도 실행한다(Java 필요).
- 저장 형식을 바꾸면 타입, 백업 검증, `src/cloud.ts`, `firestore.rules`, 예전 데이터 호환을 함께 확인한다.
- 다시 배포할 때도 5번처럼 `GoogleSync.cmd`를 쓴다. 이미 로그인했고 `.fridge-project.json`이 있으면 `npm run cloud`를 바로 실행해도 된다.
