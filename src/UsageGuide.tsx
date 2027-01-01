import { useState } from 'react'
import { Cloud, Mic, Minus, Plus, Sparkles, Users } from 'lucide-react'
import { Food } from './Food'
import { voiceAvailable } from './VoiceDialog'

const seenKey = 'fridge-note.guide'
export function guideSeen() {
  try {
    return localStorage.getItem(seenKey) === 'seen'
  } catch {
    // 닫아도 기억할 수 없는 브라우저에서는 열 때마다 띄우지 않는다. 빈 목록과 설정에서 볼 수 있다.
    return true
  }
}
export function rememberGuide() {
  try {
    localStorage.setItem(seenKey, 'seen')
  } catch {
    // 저장이 막힌 브라우저에서는 처음부터 저절로 열지 않는다.
  }
}

const steps = [
  {
    title: '물품을 등록해요',
    picture: () => (
      <>
        <span className="guide-pill">
          <Plus size={17} />
          물품 추가
        </span>
        {voiceAvailable() && (
          <span className="guide-pill dark">
            <Mic size={17} />
            음성으로 추가
          </span>
        )}
      </>
    ),
    text: () => [
      '‘물품 추가’를 눌러 이름, 보관 장소, 소비기한, 남은 양을 적어요.',
      voiceAvailable()
        ? '여러 물품을 한꺼번에 적거나 말로 등록할 수도 있어요.'
        : '여러 물품을 한꺼번에 적을 수도 있어요.',
    ],
  },
  {
    title: '쓴 만큼 −를 눌러요',
    picture: () => (
      <span className="guide-row">
        <span className="food">
          <Food name="우유" space="냉장" />
        </span>
        <b>우유</b>
        <i>
          <Minus size={16} />
        </i>
        <strong>2개</strong>
        <i>
          <Plus size={16} />
        </i>
      </span>
    ),
    text: () => [
      '−와 +로 남은 양을 바꾸고, 이름을 누르면 내용을 고칠 수 있어요.',
      '다 쓰면 소비 완료를 눌러요. 쓴 양은 ‘소비 기록’에 모여요. 잘못 눌러도 맨 위 되돌리기 화살표로 되돌릴 수 있어요.',
    ],
  },
  {
    title: '소비기한을 확인해요',
    picture: () => (
      <>
        <span className="badge red">1일 지남</span>
        <span className="badge amber">오늘까지</span>
        <span className="badge green">D-7</span>
      </>
    ),
    text: () => [
      '위쪽의 ‘기한 임박’을 누르면 먼저 쓸 물품만 보여요. 설정에서 알림도 켤 수 있어요.',
      '휴대폰에서 ‘한 줄로’를 누르면 소비기한과 즐겨찾기가 있는 큰 카드로 바뀌어요.',
    ],
  },
  {
    title: '함께 쓰고 메뉴도 추천받아요',
    picture: () => (
      <>
        <Cloud size={34} />
        <Users size={34} />
        <Sparkles size={34} />
      </>
    ),
    text: (online: boolean) => [
      online
        ? '위쪽의 구름 버튼에서 Google로 로그인하면 휴대폰과 PC에서 같은 목록을 보고 가족도 초대할 수 있어요.'
        : '웹 주소로 열어 Google로 로그인하면 휴대폰과 PC에서 같은 목록을 보고 가족도 초대할 수 있어요.',
      '‘AI 메뉴 추천’에서 가진 재료로 만들 메뉴를 물어보세요.',
    ],
  },
]

/** 처음 열었을 때와 설정, 빈 목록에서 여는 사용법. */
export function UsageGuide({ online, close, add }: { online: boolean; close: () => void; add?: () => void }) {
  const [index, setIndex] = useState(0)
  const { title, picture, text } = steps[index]
  const last = index === steps.length - 1
  return (
    <div className="usage-guide">
      <div aria-live="polite">
        <div className="guide-picture" aria-hidden>
          {picture()}
        </div>
        <p className="guide-count">
          {index + 1} / {steps.length}
        </p>
        <h3>{title}</h3>
        {text(online).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <div className="actions">
        <button className="secondary" onClick={index ? () => setIndex(index - 1) : close}>
          {index ? '이전' : '건너뛰기'}
        </button>
        {!last ? (
          <button className="primary" onClick={() => setIndex(index + 1)}>
            다음
          </button>
        ) : (
          <button className="primary" onClick={add ?? close}>
            {add ? '첫 물품 등록하기' : '시작하기'}
          </button>
        )}
      </div>
    </div>
  )
}
