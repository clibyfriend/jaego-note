import { useEffect, useState } from 'react'
import { Share, Smartphone, X } from 'lucide-react'
import { canInstall, hideHome, homeHidden, install, phoneBrowser, type Phone } from './install'

function Guide({ phone }: { phone: Phone }) {
  if (phone === 'in-app')
    return (
      <p>
        카카오톡 같은 앱 안에서 연 화면에서는 추가할 수 없어요. 화면의 메뉴에서 ‘다른 브라우저로 열기’를 고른 뒤 다시 눌러
        주세요.
      </p>
    )
  if (phone === 'android')
    return (
      <ol>
        <li>브라우저의 메뉴(⋮ 또는 ≡)를 누르세요.</li>
        <li>‘홈 화면에 추가’를 고르세요. 삼성 인터넷은 ‘현재 페이지 추가’ 안에 있어요.</li>
      </ol>
    )
  return (
    <>
      <ol>
        <li>
          브라우저의 공유 버튼 <Share size={15} aria-hidden />을 누르세요. 안 보이면 ⋯ 메뉴 안에 있어요.
        </li>
        <li>‘홈 화면에 추가’를 고르고 ‘추가’를 누르세요.</li>
      </ol>
      <p>
        홈 화면에서 처음 열면 다시 로그인해야 해요. 로그인하지 않고 쓰던 목록은 옮겨지지 않으니 먼저 로그인하거나 백업해
        주세요.
      </p>
    </>
  )
}

/** 휴대폰 브라우저에서만 보인다. banner는 닫을 수 있고, 설정에서는 늘 보인다. */
export function HomeScreen({ banner = false }: { banner?: boolean }) {
  const [phone, setPhone] = useState(phoneBrowser)
  const [hidden, setHidden] = useState(() => banner && homeHidden())
  const [guide, setGuide] = useState(false)
  useEffect(() => {
    const update = () => setPhone(phoneBrowser())
    window.addEventListener('appinstalled', update)
    return () => window.removeEventListener('appinstalled', update)
  }, [])
  if (!phone || hidden) return null
  async function add() {
    if (!canInstall()) return setGuide(!guide)
    try {
      await install()
      setPhone(phoneBrowser())
    } catch (error) {
      console.warn('설치 창을 열지 못했습니다.', error)
      setGuide(true)
    }
  }
  return (
    <section className={'home-screen' + (banner ? ' banner' : '')} aria-label="홈 화면에 추가">
      <div>
        <button type="button" className="secondary" aria-expanded={guide} onClick={add}>
          <Smartphone size={17} />홈 화면에 추가
        </button>
        {banner && (
          <button
            type="button"
            className="icon"
            aria-label="홈 화면 안내 닫기"
            onClick={() => {
              hideHome()
              setHidden(true)
            }}
          >
            <X size={18} />
          </button>
        )}
      </div>
      {guide && (
        <div className="home-guide" role="status">
          <Guide phone={phone} />
        </div>
      )}
    </section>
  )
}
