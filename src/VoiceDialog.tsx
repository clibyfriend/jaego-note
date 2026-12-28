import { useEffect, useRef, useState } from 'react'
import { Check, CheckCheck, ListPlus, Mic, Square } from 'lucide-react'
import { chime, prepareChime } from './chime'
import { DraftList, ready, rowsFrom, type ItemRow, type Row } from './DraftList'
import { DuplicateChoice } from './Duplicate'
import {
  amountText,
  dateLabel,
  format,
  spaceLabel,
  spaces,
  tagsFor,
  type Inventory,
  type Item,
  type Space,
} from './inventory'
import { sameItems, type Draft } from './stock'
import { parseVoice, resolveVoice, type Addition, type VoiceChange, type VoiceHints } from './voice'
import { changesStock, parseList } from './voiceList'

type SpeechResults = ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>
type Recognition = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onresult: ((event: { results: SpeechResults }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}
const speech = () =>
  (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition
/** 단독 파일과 지원하지 않는 브라우저에서는 음성 버튼을 보여 주지 않는다. */
export const voiceAvailable = () => location.protocol !== 'file:' && window.isSecureContext && !!speech()

const errors: Record<string, string> = {
  'not-allowed': '마이크 권한이 꺼져 있어요. 브라우저의 사이트 설정에서 마이크를 허용해 주세요.',
  'service-not-allowed': '이 브라우저에서 음성인식을 사용할 수 없어요. 아래에 글자로 입력할 수 있어요.',
  'audio-capture': '마이크를 찾지 못했어요. 연결을 확인해 주세요.',
  'no-speech': '말소리를 듣지 못했어요. 다시 말해 주세요.',
  network: '음성인식에 연결하지 못했어요. 인터넷을 확인해 주세요.',
}
const addExamples = [
  '양파 세 개, 팬트리',
  '두유 두 병 샀어',
  '휴지 세 개, 생활용품',
  '만두 두 봉지 냉동실에',
  '한우 300g 소비기한 1월 5일',
  '들기름 한 병, 태그 소스',
]
const editExamples = [
  '우유 200ml 남았어',
  '달걀 두 개 썼어',
  '두부 다 먹었어',
  '양파 세 개 추가, 팬트리',
  '우유 소비기한 1월 5일',
  '들기름 태그 소스로 변경',
]

const listExamples = [
  '우유 두 통, 달걀 열 개, 두부 한 모',
  '냉동실에 만두 한 봉지, 실온에 라면 열 봉지',
  '우유 한 통 소비기한 1월 5일, 양파 세 개',
]

const maxAlternatives = 4
/** 알아들은 문장. 다 들은 뒤에는 브라우저가 함께 준 다른 후보도 가능성이 높은 순서로 돌려준다. */
function transcriptsOf(results: SpeechResults): string[] {
  const all = Array.from(results)
  // 안드로이드에서는 완성된 문장이 반복해서 쌓일 수 있어 마지막 완성본만 쓴다.
  const final = all.filter((r) => r.isFinal).at(-1)
  if (!final) {
    const interim = all.map((r) => r[0].transcript).join('')
    return [interim.trim()]
  }
  return Array.from(new Set(Array.from(final, (r) => r.transcript.trim()).filter(Boolean)))
}

/** `auto`가 false면 열자마자 듣지 않는다. 음성인식을 쓸 수 없는 곳에서는 글자로만 입력한다. */
function useSpeech(receive: (transcripts: string[]) => void, auto: boolean) {
  const current = useRef<Recognition>(null)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  function release() {
    const recognition = current.current
    if (!recognition) return
    recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null
    recognition.abort()
    current.current = null
  }
  function start() {
    const Speech = speech()
    if (!Speech) return
    release()
    receive([])
    setError('')
    prepareChime()
    let heard = false // 마이크 권한이 없으면 듣기가 시작되지 않으므로 끝 소리도 내지 않는다.
    const recognition = new Speech()
    recognition.lang = 'ko-KR'
    recognition.interimResults = true
    recognition.maxAlternatives = maxAlternatives
    recognition.onresult = (e) => receive(transcriptsOf(e.results))
    recognition.onerror = (e) => {
      if (e.error !== 'aborted') setError(errors[e.error] ?? '음성을 알아듣지 못했어요. 다시 말해 주세요.')
    }
    recognition.onstart = () => {
      heard = true
      chime('start')
    }
    recognition.onend = () => {
      if (heard) chime('end')
      setListening(false)
    }
    current.current = recognition
    try {
      recognition.start()
      setListening(true)
    } catch {
      setListening(false)
      setError('음성인식을 시작하지 못했어요. 다시 시도해 주세요.')
    }
  }
  useEffect(() => {
    if (auto) start()
    return release
  }, [])
  return { listening, error, start, stop: () => current.current?.stop() }
}

const quantity = (item: Pick<Item, 'amount' | 'unit' | 'packSize' | 'uncounted'>) => amountText(item, ' ')
const dateOf = (item: Item) =>
  item.expiry ? '소비기한 ' + format(item.expiry) : dateLabel(item) || '날짜 없음'
const tagText = (item: Pick<Item, 'name' | 'tags'>) =>
  tagsFor(item)
    .map((tag) => '#' + tag)
    .join(' ')

function Change({ change, before }: { change: Exclude<VoiceChange, { type: 'problem' }>; before: Item }) {
  if (change.type === 'finish')
    return (
      <p>
        남은 양 {quantity(before)} → <strong>{change.event}</strong> · 목록에서 빼기
      </p>
    )
  const { item } = change
  if (tagText(item) !== tagText(before))
    return (
      <p>
        {tagText(before) || '태그 없음'} → <strong>{tagText(item) || '태그 없음'}</strong>
      </p>
    )
  return dateOf(item) !== dateOf(before) || quantity(item) === quantity(before) ? (
    <p>
      {dateOf(before)} → <strong>{dateOf(item)}</strong>
    </p>
  ) : (
    <p>
      남은 양 {quantity(before)} → <strong>{quantity(item)}</strong>
    </p>
  )
}

type OneResult =
  | Exclude<VoiceChange, { type: 'problem' }>
  | { type: 'add'; command: Addition; choice: Pick<Draft, 'target' | 'newDates'> }
export type VoiceResult =
  | OneResult
  | { type: 'stock'; rows: ItemRow[] }

const newItem = 'new'
/** 미리보기에서 보관 장소를 바꾸면 자동 태그도 그 장소에 맞춘다. 말로 정한 태그는 그대로 둔다. */
function withSpace(addition: Addition, space = addition.item.space): Addition {
  const { name } = addition.item
  return { ...addition, item: { ...addition.item, space, tags: tagsFor({ name, space, tags: addition.tags }) } }
}

export function VoiceDialog({
  data,
  hints,
  today,
  addOnly,
  typed = false,
  options,
  apply,
  close,
}: {
  addOnly: boolean
  /** 듣지 않고 글자로 입력하기 */
  typed?: boolean
  data: Inventory
  /** 고를 수 있는 태그 */
  options: string[]
  hints: VoiceHints
  today: string
  apply: (result: VoiceResult) => void
  close: () => void
}) {
  const { items } = data
  const canListen = !typed && voiceAvailable()
  const examples = typed ? listExamples : addOnly ? addExamples : editExamples
  const [rows, setRows] = useState<Row[]>([])
  const [choice, setChoice] = useState<Pick<Draft, 'target' | 'newDates'>>({})
  const batch = useRef(0)
  /** 다시 듣는 중이면 새로 들은 내용으로 바꿀 이전 묶음 */
  const redo = useRef<number>(undefined)
  const [text, setText] = useState('')
  const [heard, setHeard] = useState<string[]>([])
  const [picked, setChosen] = useState('')
  const [space, setSpace] = useState<Space>()
  const parse = (value: string) => parseVoice(value, items, today, addOnly, hints)
  function changeText(next: string) {
    setText(next)
    setChosen('')
    setSpace(undefined)
    setChoice({})
  }
  const listOf = (value: string) => parseList(value, items, today, hints)
  /** 목록으로 확인할 말인지. 재고를 쓰거나 고치는 말은 한 물품씩 처리한다. */
  function isList(value: string) {
    if (!value.trim()) return false
    if (rows.length) return true
    if (!addOnly && changesStock(value)) return false
    const list = listOf(value)
    // 태그만 바꾸는 말은 수량이 없다.
    const tagsOnly = !addOnly && /[태테]그/.test(value) && list.some((entry) => entry.type === 'item' && !entry.amount)
    return list.length > 1 && !tagsOnly
  }
  const readable = (value: string) =>
    isList(value) ? listOf(value).every((entry) => entry.type === 'item') : parse(value).type !== 'problem'
  const { listening, error, start, stop } = useSpeech((transcripts) => {
    setHeard(transcripts)
    // 첫 후보를 처리할 수 없을 때만 다음 후보를 쓴다. 나머지는 화면에서 고를 수 있다.
    changeText(transcripts.find(readable) ?? transcripts[0] ?? '')
  }, canListen)
  /** 지금 문장을 읽어 목록 끝에 넣는다. 저장은 하지 않는다. */
  function toRows(value: string) {
    const kept = redo.current === undefined ? rows : rows.filter((row) => row.batch !== redo.current)
    redo.current = undefined
    setRows([...kept, ...rowsFrom(listOf(value), data, ++batch.current)])
    setHeard([])
    changeText('')
  }
  const wasListening = useRef(false)
  useEffect(() => {
    if (wasListening.current && !listening && isList(text)) toRows(text)
    wasListening.current = listening
  }, [listening])
  const others = listening ? [] : heard.filter((t) => t !== text)
  const listMode = rows.length > 0
  const asList = !listening && !listMode && isList(text)
  const command = !listening && !listMode && !asList && text.trim() ? parse(text) : undefined
  const edit = command?.type === 'edit' ? command : undefined
  const candidates = edit?.candidates ?? []
  const initial = edit?.preferAddition
    ? newItem
    : edit?.sure && candidates.length === 1
      ? candidates[0].id
      : ''
  const chosen = picked || initial
  const heardAddition = command?.type === 'add' ? command : chosen === newItem ? edit?.addition : undefined
  const addition = heardAddition && withSpace(heardAddition, space)
  const choosing = !!edit && (candidates.length > 1 || !edit.sure || !!edit.addition)
  const target = candidates.find((i) => i.id === chosen)
  const change = command?.type === 'edit' && target ? resolveVoice(command.action, target) : undefined
  const problem =
    command?.type === 'problem' ? command.message : change?.type === 'problem' ? change.message : ''
  const result: OneResult | undefined = addition
    ? { type: 'add', command: addition, choice }
    : change && change.type !== 'problem'
      ? change
      : undefined
  const resultTags = result ? tagsFor(result.type === 'add' ? result.command.item : result.item) : []
  const newTags = resultTags.filter((tag) => hints.tags && !hints.tags.includes(tag))
  const drafted = addition && ({ ...addition.item, ...addition.dates, id: '' } as Item)
  const twins = drafted ? sameItems(items, drafted.name) : []
  const again = (
    <button type="button" className="secondary" onClick={start}>
      <Mic size={17} />
      다시 말하기
    </button>
  )
  const live = (
    <div className="voice-live" role="status">
      <Mic size={30} />
      <b>듣고 있어요</b>
      <p>{text || '예) ' + examples[0]}</p>
    </div>
  )
  const privacy = canListen && (
    <p className="hint">
      음성은 브라우저의 음성인식 서비스(Chrome은 Google)로 보내 글자로 바꿔요. 이 앱은 음성을 저장하지 않아요.
    </p>
  )

  if (listMode) {
    const { picked, blocked } = ready(rows)
    return (
      <div className="voice batch">
        <h3>인식한 물품 {rows.filter((row) => row.type === 'item').length}개</h3>
        <DraftList
          rows={rows}
          setRows={setRows}
          data={data}
          options={options}
          hints={hints}
          today={today}
        >
          {listening ? (
            <>
              {live}
              <div className="actions">
                <button type="button" className="primary" onClick={stop}>
                  <Square size={16} />
                  말하기 끝
                </button>
              </div>
            </>
          ) : (
            <>
              {error && <p role="alert">{error}</p>}
              <form
                className="more-input"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (text.trim()) toRows(text)
                }}
              >
                <input
                  aria-label="이어서 적기"
                  placeholder="글자로 이어서 적기"
                  maxLength={200}
                  value={text}
                  onChange={(e) => changeText(e.target.value)}
                />
                <button className="secondary" disabled={!text.trim()}>
                  넣기
                </button>
              </form>
              {canListen && (
                <div className="actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      redo.current = rows.at(-1)?.batch
                      start()
                    }}
                  >
                    <Mic size={17} />
                    다시 듣기
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      redo.current = undefined
                      start()
                    }}
                  >
                    <Mic size={17} />
                    계속 말하기
                  </button>
                </div>
              )}
              {privacy}
              {blocked && (
                <p className="blocked" role="status">
                  {blocked}
                </p>
              )}
              <div className="actions stick">
                <button type="button" className="secondary" onClick={close}>
                  취소
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={!picked.length || !!blocked}
                  onClick={() => apply({ type: 'stock', rows: picked })}
                >
                  <CheckCheck size={18} />
                  {picked.length}개 일괄 등록
                </button>
              </div>
            </>
          )}
        </DraftList>
      </div>
    )
  }
  return (
    <form className="voice" onSubmit={(e) => e.preventDefault()}>
      {listening ? (
        live
      ) : (
        <label>
          {typed || !canListen ? '추가할 물품' : '알아들은 내용'}
          <input
            value={text}
            maxLength={200}
            autoFocus={typed}
            placeholder={'예) ' + examples[0]}
            onChange={(e) => changeText(e.target.value)}
          />
        </label>
      )}
      {others.length > 0 && (
        <div className="voice-others" role="group" aria-label="비슷하게 들린 말">
          <span>혹시 이렇게 말했나요?</span>
          {others.map((other) => (
            <button key={other} type="button" onClick={() => changeText(other)}>
              {other}
            </button>
          ))}
        </div>
      )}
      {error && !listening && <p role="alert">{error}</p>}
      {problem && <p role="alert">{problem}</p>}
      {choosing && (
        <fieldset>
          <legend>{edit.addition ? '새 물품인가요, 있는 물품인가요?' : '어떤 물품인가요?'}</legend>
          <div className="voice-choices">
            {edit.addition && (
              <button
                type="button"
                aria-pressed={chosen === newItem}
                onClick={() => setChosen(newItem)}
              >
                <b>‘{edit.addition.item.name}’ 새로 추가</b>
                {quantity(edit.addition.item)}
              </button>
            )}
            {candidates.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === chosen}
                onClick={() => setChosen(item.id)}
              >
                <b>{item.name + (edit.addition ? ' 남은 양 바꾸기' : '')}</b>
                {[spaceLabel(item.space), quantity(item), dateLabel(item)].filter(Boolean).join(' · ')}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {asList && (
        <p className="hint">
          물품 {listOf(text).length}개를 추가하기 전에 하나씩 확인할 수 있어요.
        </p>
      )}
      {result && (
        <section className="voice-result" aria-label="바뀔 내용">
          {result.type === 'add' ? (
            <>
              <b>{result.command.item.name} 새로 추가</b>
              <p>
                {[
                  spaceLabel(result.command.item.space),
                  quantity(result.command.item),
                  dateOf(result.command.dates as Item),
                  tagText(result.command.item),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <div className="voice-places" role="group" aria-label="보관 장소">
                {spaces.map((place) => (
                  <button
                    key={place}
                    type="button"
                    aria-pressed={place === result.command.item.space}
                    onClick={() => setSpace(place)}
                  >
                    {spaceLabel(place)}
                  </button>
                ))}
              </div>
              {drafted && twins.length > 0 && (
                <>
                  <p>같은 이름의 물품이 있어요.</p>
                  <DuplicateChoice item={drafted} matches={twins} value={choice} change={setChoice} />
                </>
              )}
            </>
          ) : (
            <>
              <b>{result.item.name}</b>
              <Change change={result} before={target!} />
            </>
          )}
          {newTags.length > 0 && <p>처음 쓰는 태그예요: {newTags.map((tag) => '#' + tag).join(' ')}</p>}
        </section>
      )}
      {!listening && !result && !choosing && !asList && (
        <ul className="voice-examples">
          {examples.map((example) => (
            <li key={example}>“{example}”</li>
          ))}
        </ul>
      )}
      {addition && (
        <button
          type="button"
          className="secondary keep-going"
          onClick={() => {
            toRows(text)
            if (canListen) start()
          }}
        >
          {canListen ? <Mic size={17} /> : <ListPlus size={17} />}
          {canListen ? '계속 말하기' : '이어서 더 적기'}
        </button>
      )}
      {privacy}
      <div className="actions">
        {listening ? (
          <>
            <button type="button" className="secondary" onClick={close}>
              취소
            </button>
            <button type="button" className="primary" onClick={stop}>
              <Square size={16} />
              말하기 끝
            </button>
          </>
        ) : (
          <>
            {canListen ? (
              again
            ) : (
              <button type="button" className="secondary" onClick={close}>
                취소
              </button>
            )}
            {asList ? (
              <button type="button" className="primary" onClick={() => toRows(text)}>
                <ListPlus size={17} />
                목록 확인하기
              </button>
            ) : (
              <button
                type="button"
                className="primary"
                disabled={!result}
                onClick={() => result && apply(result)}
              >
                <Check size={17} />
                적용
              </button>
            )}
          </>
        )}
      </div>
    </form>
  )
}
