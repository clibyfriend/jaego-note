import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const firebase = 'node_modules/firebase-tools/lib/bin/firebase.js'
const configFile = 'firebase.deploy.json'
const projectFile = '.fridge-project.json'

function run(program, ...args) {
  const result = spawnSync(process.execPath, [program, ...args], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status || 1)
}
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const write = (path, content) => writeFileSync(path, JSON.stringify(content, null, 2) + '\n')

if (!existsSync(firebase)) throw new Error('먼저 npm ci로 의존성을 설치해 주세요.')
// Do not use a default project from another checkout or change any existing app.
run(firebase, 'login', '--interactive')
let state
if (existsSync(projectFile)) {
  state = read(projectFile)
  if (!/^fridge-note-[a-f0-9]{12}$/.test(state.id)) throw new Error('연결된 프로젝트 ID를 확인해 주세요.')
} else {
  const id = 'fridge-note-' + randomBytes(6).toString('hex')
  run(firebase, 'projects:create', id, '--display-name', 'Fridge Note', '--non-interactive')
  state = { id }
  write(projectFile, state)
}
const { id } = state
const flags = ['--project', id, '--non-interactive']
if (!state.site) {
  const sites = spawnSync(process.execPath, [firebase,'hosting:sites:list','--json',...flags], {
    encoding:'utf8', stdio:['ignore','pipe','inherit']
  })
  if (sites.status !== 0) throw new Error('Firebase Hosting 사이트를 확인하지 못했습니다.')
  if (!JSON.parse(sites.stdout).result.sites?.some(site=>site.name.endsWith('/sites/'+id))) {
    run(firebase, 'hosting:sites:create', id, ...flags)
  }
  state.site = true
  write(projectFile, state)
}
const origin = 'https://' + id + '.firebaseapp.com'
const config = read('firebase.json')
// 짧은 주소(short)는 같은 프로젝트의 두 번째 Hosting 사이트다. 기존 주소에도 같은 파일을 배포한다.
const shareOrigin = state.short ? 'https://' + state.short + '.web.app' : origin
if (state.short) config.hosting = [id, state.short].map((site) => ({ site, ...config.hosting }))
config.auth = {
  providers: {
    googleSignIn: {
      oAuthBrandDisplayName: '우리집 재고 노트',
      supportEmail: 'support@' + id + '.firebaseapp.com',
      authorizedRedirectUris: [origin + '/__/auth/handler'],
    },
  },
}
write(configFile, config)
process.env.VITE_FIREBASE_PROJECT_ID = id
process.env.VITE_SHARE_ORIGIN = shareOrigin
delete process.env.VITE_FIREBASE_API_KEY
run('node_modules/typescript/bin/tsc', '--noEmit')
run('node_modules/vite/bin/vite.js', 'build')
run('standalone.mjs')
const targets = state.auth ? 'firestore:rules,hosting' : 'auth,firestore:rules,hosting'
run(firebase, 'deploy', '--only', targets, '--config', configFile, ...flags)
state.auth = true
write(projectFile, state)
const res = await fetch(origin + '/__/firebase/init.json')
if (!res.ok || (await res.json()).projectId !== id) throw new Error('웹 앱 설정을 확인해 주세요.')
console.log('PC와 안드로이드에서 이 주소로 접속해 같은 Google 계정으로 로그인하세요.\n' + shareOrigin)
