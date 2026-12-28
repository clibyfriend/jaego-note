import { defaultTags, isHousehold, measured, nameKey, noAmount, sameName, type Item, type Space } from './inventory'
import type { Amount } from './stock'
import {
  fixCounts,
  knownTag,
  parseVoice,
  places,
  spaces as squeeze,
  takeDate,
  takeQuantities,
  type Quantity,
  type VoiceHints,
} from './voice'

/** 여러 물품을 말한 문장에서 읽은 한 줄. 읽지 못한 말도 `unknown`으로 남겨 화면에서 확인한다. */
export type Heard =
  | {
      type: 'item'
      text: string
      name: string
      space: Space
      dates: Pick<Item, 'expiry' | 'purchaseDate'>
      tags?: string[]
      /** 말한 양. 말하지 않았으면 없다. */
      amount?: Amount
      /** 잘못 읽었을 수 있어 사용자에게 확인받을 내용 */
      unsure?: string
    }
  | { type: 'unknown'; text: string; message: string }

const containers = ['통', '병', '팩', '봉', '개', '장', '모', '롤']
const pause = '|'
const jongseong = (char: string) => /[가-힣]/.test(char) && (char.charCodeAt(0) - 0xac00) % 28 > 0
/** "이랑" 앞의 "이"가 이름의 일부인 받침 있는 말. 예) 냉이랑, 양송이랑 */
const endsWithI = /(?:냉|송|팽|목|호떡|곤|깐풍)$/
const wordsWithRang = /^(?:사랑|노랑|파랑|신랑|고랑)$/
const wordsWithGwa = /(?:한|약|견|전|정|안|총)$/

/** 연결하는 말을 물품 사이의 경계로 바꾼다. "사과", "오이랑"처럼 이름에 들어간 글자는 받침으로 구분한다. */
function splitConnectives(text: string) {
  const words = text.split(' ')
  return words
    .map((word, i) => {
      if (/^(?:그리고|그담에|그다음|그다음에|또|및|그리구|아니\s?그리고)$/.test(word)) return pause
      if (i === words.length - 1) return word
      const attached = word.match(/^(.+?)(이랑|랑|하고|하구|와|과)$/)
      if (!attached || wordsWithRang.test(word)) return word
      const [, stem, link] = attached
      const last = stem.at(-1)!
      if (link === '이랑')
        return (jongseong(last) && !endsWithI.test(stem) ? stem : stem + '이') + ' ' + pause
      if (link === '와') return jongseong(last) ? word : stem + ' ' + pause
      if (link === '과') return jongseong(last) && !wordsWithGwa.test(stem) ? stem + ' ' + pause : word
      return stem + ' ' + pause
    })
    .join(' ')
}

const dateWord =
  '(?:소비\\s?기한|유통\\s?기한|기한|구매일|구입일|날짜)(?:은|는|이|을|를)?|' +
  '(?:\\d{2,4}년|작년|올해|내년|이번\\s?달|다음\\s?달)(?=\\s)|' +
  '\\d{4}[-./]\\d{1,2}[-./]\\d{1,2}|\\d{1,2}/\\d{1,2}일?|' +
  '\\d{1,2}월\\s*\\d{1,2}일|\\d{1,3}\\s*(?:일|주일|주|개월|달|년)\\s*(?:뒤|후|전)|\\d{1,2}일|' +
  '(?:[일이삼사오육칠팔구십]+|유|시)월\\s*[일이삼사오육칠팔구십]+일|' +
  '(?:하루|이틀|사흘|일주일|한\\s?달)\\s*(?:뒤|후|전)|그저께|그제|엊그제|어제|오늘|내일|모레|글피'
const ending = '(?:까지|에|로|으로|이고|이야|이에요|예요)?(?=\\s|$)'
const leadingDate = new RegExp(`^(?:${dateWord})${ending}`)
const leadingVerb =
  /^(?:추가|등록|샀|사\s?(?:왔|놨|뒀|야|줘)|사다|구매|구입|넣|담|있|필요|해\s?(?:줘|주세요)|했|줘|주세요|돼|돼요|한다|해야)\S*/
const leadingPlace =
  /^(?:냉장고|냉장실|냉장|냉동고|냉동실|냉동|실온|상온|팬트리|펜트리|생활\s?용품)(?:에다가?|에는|에|엔|로|으로)?(?=\s|$)/
const tagLead = /^(?:해시\s?)?[태테]그(?:는|은|로|를|을)?\s+/

/** 수량 뒤에 이어지는 날짜, 태그, 동작의 길이. 그 뒤부터 다음 물품이다. */
function attributesLength(text: string, tags: string[], withPlace: boolean) {
  let at = 0
  for (;;) {
    at += text.slice(at).match(/^\s*/)![0].length
    const rest = text.slice(at)
    const tag = rest.match(tagLead)
    if (tag) {
      const words = rest.slice(tag[0].length).split(' ')
      const linked = words.findIndex((word) => !/[^사노파]랑$/.test(word))
      const known = [3, 2, 1].find((n) => n <= words.length && knownTag(words.slice(0, n).join(' '), tags))
      // 처음 쓰는 태그는 "명절 선물"처럼 여러 낱말일 수 있다. 뒤에 수량이 없으면 끝까지 태그로 본다.
      const fresh = !known && !takeQuantities(rest).found.length ? words.length : 1
      at += tag[0].length + words.slice(0, Math.max(linked + 1, known ?? fresh)).join(' ').length
      continue
    }
    const match = rest.match(leadingDate) ?? rest.match(leadingVerb) ?? (withPlace && rest.match(leadingPlace))
    if (!match || !match[0]) return at
    at += match[0].length
  }
}

/** 이어 말한 물품을 수량을 기준으로 나눈다. 예) 사과 세 개 바나나 다섯 개 */
function splitByQuantity(segment: string, tags: string[]): string[] {
  const { found } = takeQuantities(segment)
  const first = found[0]
  if (!first || !segment.slice(0, first.start).replace(leadingPlace, '').trim()) return [segment]
  const second = found[1]
  // "2리터 두 병"처럼 붙어 있는 두 수량은 한 물품의 용량과 개수다.
  const paired = second && !segment.slice(first.end, second.start).trim() && isPack(first, second)
  const from = paired ? second.end : first.end
  const rest = segment.slice(from)
  const length = attributesLength(rest, tags, !leadingPlace.test(segment))
  if (!hasName(rest.slice(length).trim(), tags)) return [segment]
  return [segment.slice(0, from + length).trim(), ...splitByQuantity(rest.slice(length).trim(), tags)]
}
const isPack = (a: Quantity, b: Quantity) =>
  !!a.unit && !!b.unit && measured(a.unit) && containers.includes(b.unit) && b.amount >= 1

const hasName = (text: string, tags: string[]) => {
  const length = attributesLength(text, tags, true)
  return !!takeQuantities(text.slice(length)).rest.trim()
}
/** "달걀 한 판"처럼 모르는 단위로 끝나는 이름 */
const countWord = /\S\s(?!두부|세제|한우|한과|네임)(?:\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s?\S{1,2}$/

function readSegment(text: string, items: Item[], today: string, hints: VoiceHints, carried?: Space): Heard {
  const { found } = takeQuantities(text)
  const pack = found.length === 2 && isPack(found[0], found[1]) ? found : undefined
  if (pack && text.slice(pack[0].end, pack[1].start).trim())
    return { type: 'unknown', text, message: '수량이 두 번 들렸어요. 한 물품씩 고쳐 주세요.' }
  const total = pack && +(pack[0].amount * pack[1].amount).toFixed(3) + pack[0].unit!
  const sentence = pack ? squeeze(text.slice(0, pack[0].start) + ' ' + total + ' ' + text.slice(pack[1].end)) : text
  const command = parseVoice(sentence, items, today, true, hints)
  if (command.type !== 'add')
    return {
      type: 'unknown',
      text,
      message: command.type === 'problem' ? command.message : '무엇을 추가할지 알아듣지 못했어요.',
    }
  const { name, amount, unit, uncounted } = command.item
  const spoken = found[0]
  const said = places.some(([, pattern]) => pattern.test(text))
  const space = !said && carried && !isHousehold(name) ? carried : command.item.space
  let { dates } = command
  let unsure: string | undefined
  const heard = takeDate(text, today, false).date
  if (heard && !dates.expiry && !dates.purchaseDate) {
    dates = { expiry: heard }
    unsure = '말한 날짜를 소비기한으로 읽었어요. 맞는지 확인해 주세요.'
  }
  if (countWord.test(name)) unsure = '수량이 이름에 들어간 것 같아요. 이름과 수량을 확인해 주세요.'
  else if ((!spoken && name.split(' ').length > 2) || soundsLikeTwo(name, [...items, ...(hints.past ?? [])]))
    unsure = '여러 물품을 하나로 읽었을 수 있어요. 이름을 확인해 주세요.'
  return {
    type: 'item',
    ...{ text, name, space, dates },
    ...(command.tags ? { tags: command.tags } : {}),
    ...(uncounted ? { amount: noAmount } : {}),
    ...(spoken ? { amount: { amount, unit: pack ? pack[0].unit! : unit } } : {}),
    ...(spoken && !pack && !spoken.unit ? { amount: { amount, unit: defaultUnit(name, hints) } } : {}),
    ...(pack ? { amount: { amount, unit: pack[0].unit!, packSize: pack[0].amount } } : {}),
    ...(unsure ? { unsure } : {}),
  }
}
/** "달걀 열"처럼 단위를 말하지 않으면 전에 쓰던 세는 단위를 쓴다. */
function defaultUnit(name: string, { past = [] }: VoiceHints) {
  const unit = past.find((item) => sameName(item.name, name))?.unit
  return unit && !measured(unit) && unit !== '%' ? unit : '개'
}
/** 띄어 쓴 두 낱말이 모두 등록해 본 물품 이름이면 두 물품일 수 있다. */
function soundsLikeTwo(name: string, known: Item[]) {
  const words = name.split(' ')
  const has = (word: string) => known.some((item) => nameKey(item.name) === nameKey(word))
  return words.length > 1 && !has(name) && words.every(has)
}

/** 쉼표, 연결하는 말, 수량을 기준으로 나누어 여러 물품을 읽는다. 저장하지 않고 미리보기에 쓴다. */
export function parseList(source: string, items: Item[], today: string, hints: VoiceHints = {}): Heard[] {
  const tags = hints.tags ?? defaultTags
  const plain = source
    .replace(/(?<!\d)[.,、\n;]|[.,、\n;](?!\d)/g, ` ${pause} `)
    .replace(/[!?~]/g, ' ')
  const segments: string[] = []
  for (const part of splitConnectives(fixCounts(squeeze(plain))).split(pause)) {
    const text = squeeze(part)
    if (!text) continue
    const last = segments.at(-1)
    // "우유 두 통, 소비기한 1월 5일"처럼 이름 없이 이어 말한 내용은 앞 물품에 붙인다.
    if (last && !hasName(text, tags)) segments[segments.length - 1] = last + ' ' + text
    else if (last && /[태테]그/.test(last) && knownTag(text, tags))
      segments[segments.length - 1] = last + '랑 ' + text
    else segments.push(text)
  }
  let carried: Space | undefined
  return segments
    .flatMap((segment) => splitByQuantity(segment, tags))
    .map((text) => {
      const lead = text.match(leadingPlace)
      if (lead && /에/.test(lead[0]))
        carried = places.find(([, pattern]) => pattern.test(lead[0].replace(/(?:에는|엔)$/, '에')))?.[0]
      return readSegment(text.replace(/^(\S+)(?:에는|엔)(?=\s)/, '$1에'), items, today, hints, carried)
    })
}

/** 재고를 바꾸는 말이 있으면 여러 물품 추가로 보지 않는다. */
export const changesStock = (text: string) =>
  /남|먹|썼|써|사용|마셨|버렸|버려|폐기|소비\s?완료|상했|떨어졌|없|변경|바꿔|바꾸|수정|고쳐|빼|줄|꺼냈/.test(
    text.replace(/줘|주세요/g, ''),
  )
