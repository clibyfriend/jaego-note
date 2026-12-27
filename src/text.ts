/** 앞말의 받침에 맞는 조사를 붙인다. 숫자와 영문 단위는 읽는 소리를 따른다. */
const unitSounds: Record<string, boolean> = { ml: false, l: false, g: true, kg: true, '%': false }
const digitSounds = [true, true, false, true, false, false, true, true, true, false]
function hasFinal(word: string) {
  const unit = word.toLowerCase().match(/(?:ml|kg|g|l|%)$/)?.[0]
  if (unit) return unitSounds[unit]
  const last = word.replace(/[^가-힣0-9]+$/, '').at(-1) ?? ''
  if (/\d/.test(last)) return digitSounds[Number(last)]
  return last ? (last.charCodeAt(0) - 0xac00) % 28 > 0 : false
}
export const withObject = (word: string) => word + (hasFinal(word) ? '을' : '를')
export const withSubject = (word: string) => word + (hasFinal(word) ? '이' : '가')
export const withTopic = (word: string) => word + (hasFinal(word) ? '은' : '는')
