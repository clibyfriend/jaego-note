import { useEffect, useState } from 'react'
import { Bell, BellOff, Download } from 'lucide-react'
import {
  alertsBlocked,
  alertsOn,
  alertsSupported,
  registerBackground,
  turnOffAlerts,
  turnOnAlerts,
} from './alerts'
import { canInstall, install, phoneBrowser } from './install'

export function AlertSetting() {
  const [on, setOn] = useState(alertsOn)
  const [background, setBackground] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (on) registerBackground().then(setBackground, () => setBackground(false))
  }, [on])
  if (!alertsSupported()) return null
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch {
      setError('알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.')
    }
    setBusy(false)
  }
  const toggle = () =>
    run(async () => {
      if (on) {
        await turnOffAlerts()
        setOn(false)
      } else if (await turnOnAlerts()) setOn(true)
      else
        setError(
          alertsBlocked()
            ? '알림이 차단돼 있어요. 브라우저의 사이트 설정에서 알림을 허용해 주세요.'
            : '알림을 허용해야 켤 수 있어요.',
        )
    })
  const Icon = on ? Bell : BellOff
  return (
    <fieldset className="alert-setting">
      <legend>소비기한 알림</legend>
      <button type="button" className="secondary" aria-pressed={on} disabled={busy} onClick={toggle}>
        <Icon size={17} />
        {on ? '알림 켜짐' : '알림 켜기'}
      </button>
      <p className="hint">
        {!on
          ? '기한 임박 기준에 든 물품이 있으면 하루 한 번 이 기기로 알려 드려요.'
          : background === false
            ? '지금은 앱을 열어 둔 동안에만 알려 드려요. 휴대폰 Chrome에서 홈 화면에 추가하면 닫아 둔 동안에도 알려 드려요.'
            : '앱을 닫아 두어도 하루 한 번쯤 알려 드려요. 확인하는 시각은 Chrome이 정해요.'}
      </p>
      {on && background === false && canInstall() && !phoneBrowser() && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if (await install()) setBackground(await registerBackground())
            })
          }
        >
          <Download size={17} />앱 설치
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  )
}
