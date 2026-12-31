const compactKey = 'fridge-note.compact'

/** 이 기기에서 한 줄로 볼지. 큰 카드를 고른 적이 없으면 한 줄로 연다. 목록 자료와 섞지 않는다. */
export function savedCompact() {
  try {
    return localStorage.getItem(compactKey) !== 'no'
  } catch {
    // 저장소를 막아 둔 브라우저에서는 기본값인 한 줄로 연다.
    return true
  }
}
export function saveCompact(compact: boolean) {
  try {
    localStorage.setItem(compactKey, compact ? 'yes' : 'no')
  } catch {
    // 저장하지 못해도 지금 화면에서는 고른 대로 보인다.
  }
}
