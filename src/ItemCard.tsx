import {
  Ban,
  CircleCheck,
  Copy,
  EllipsisVertical,
  Minus,
  Pencil,
  Plus,
  Star,
  Trash2,
  TrendingDown,
} from 'lucide-react'
import { spaceIcons } from './dialogs'
import { Food } from './Food'
import {
  amountText,
  dateLabel,
  friendlyAmount,
  halves,
  increment,
  maxAmount,
  number,
  packOf,
  spaceLabel,
  tagsFor,
  type Item,
} from './inventory'
import type { Shortage } from './minimum'

export type CardAction = '물품 수정' | '같은 물품 하나 더' | '소비 완료' | '폐기' | '물품 삭제'
const menuItems = [
  ['물품 수정', Pencil],
  ['같은 물품 하나 더', Copy],
  ['소비 완료', CircleCheck],
  ['폐기', Ban],
  ['물품 삭제', Trash2],
] as const

export function ItemCard({
  item,
  days,
  warning,
  canEdit,
  menuOpen,
  low,
  openMenu,
  act,
  adjust,
  favorite,
  pickTag,
}: {
  item: Item
  days: number | null
  warning: number
  canEdit: boolean
  menuOpen: boolean
  /** 같은 이름의 재고가 최소 유지 수량 이하일 때만 있다. */
  low?: Shortage
  openMenu: (open: boolean) => void
  act: (action: CardAction) => void
  /** `restock`이면 새로 산 것으로 집계한다. */
  adjust: (change: number, restock?: boolean) => void
  favorite: () => void
  pickTag: (tag: string) => void
}) {
  const { name, space, amount, unit, uncounted } = item
  const pack = packOf(item)
  const friendly = friendlyAmount(item)
  const Location = spaceIcons[space]
  return (
    <article aria-label={name}>
      <div className="top">
        <button
          className="info"
          aria-label={canEdit ? name + ' 수정' : undefined}
          disabled={!canEdit}
          onClick={() => act('물품 수정')}
        >
          <span className="food">
            <Food name={name} space={space} />
          </span>
          <span className="desc">
            <b title={name}>{name}</b>
            <span className="meta">
              <Location size={15} />
              {spaceLabel(space)}
              {dateLabel(item) && <i />}
              {dateLabel(item)}
            </span>
          </span>
        </button>
        <div className="side">
          <div className="side-top">
            {days !== null && (
              <span className={'badge ' + (days < 0 ? 'red' : days <= warning ? 'amber' : 'green')}>
                {days < 0 ? -days + '일 지남' : days === 0 ? '오늘까지' : 'D-' + days}
              </span>
            )}
            {canEdit && (
              <div className="menu-area">
                <button
                  className="icon dots"
                  aria-label={name + ' 더보기'}
                  aria-expanded={menuOpen}
                  onClick={() => openMenu(!menuOpen)}
                >
                  <EllipsisVertical size={20} />
                </button>
                {menuOpen && (
                  <div className="menu">
                    {menuItems.map(([action, Icon]) => (
                      <button
                        key={action}
                        onClick={() => {
                          openMenu(false)
                          act(action)
                        }}
                      >
                        <Icon size={16} />
                        {action}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          {(canEdit || item.favorite) && (
            <button
              className="icon star"
              aria-label={name + ' 즐겨찾기'}
              aria-pressed={!!item.favorite}
              disabled={!canEdit}
              onClick={favorite}
            >
              <Star size={20} />
            </button>
          )}
        </div>
      </div>
      {tagsFor(item).length > 0 && (
        <div className="food-tags">
          {tagsFor(item).map((tag) => (
            <button key={tag} aria-label={tag + ' 태그로 필터'} onClick={() => pickTag(tag)}>
              #{tag}
            </button>
          ))}
        </div>
      )}
      {low && (
        <p className="low-stock">
          <TrendingDown size={16} />
          <b>재고 부족</b>
          <span>최소 {amountText(low.minimum)}</span>
        </p>
      )}
      <div className="amount">
        <button
          onClick={() => act('물품 수정')}
          className="quantity"
          disabled={!canEdit}
          aria-label={canEdit ? name + ' 남은 양 수정' : undefined}
        >
          <span>남은 양</span> <strong>{uncounted ? amountText(item) : (friendly ?? number(amount))}</strong>{' '}
          {!uncounted && !friendly && unit}
          {pack && amount >= pack && (
            <small>
              총 {number(amount)}
              {unit}
            </small>
          )}
        </button>
        {canEdit && !uncounted && (
          <div className="steps">
            {[-1, 1].map((n) => {
              const Icon = n === 1 ? Plus : Minus
              const action = n === 1 ? '늘리기' : '줄이기'
              return (
                <button
                  key={n}
                  disabled={n === 1 && amount >= maxAmount(unit)}
                  aria-label={name + ' ' + action}
                  title={number(increment(item)) + unit + ' ' + action}
                  onClick={() => adjust(n * increment(item))}
                >
                  <Icon size={17} />
                </button>
              )
            })}
            {pack && (
              <button
                className="wide"
                disabled={amount + pack > maxAmount(unit)}
                aria-label={name + ' 한 통 더하기'}
                title={number(pack) + unit + ' 더하기'}
                onClick={() => adjust(pack, true)}
              >
                +1통
              </button>
            )}
            {halves(unit) && (
              <button
                aria-label={name + ' 반 ' + unit + ' 줄이기'}
                title={'반 ' + unit + ' 줄이기'}
                onClick={() => adjust(-0.5)}
              >
                −½
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  )
}
