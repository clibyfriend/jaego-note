const compactKey = 'fridge-note.compact'

/** 이 기기에서 한 줄로 보기를 골랐는지. 목록 자료와 섞지 않는다. */
export function savedCompact() {
  try {
    return localStorage.getItem(compactKey) === 'yes'
  } catch {
    // 저장소를 막아 둔 브라우저에서는 큰 카드로 연다.
    return false
  }
}
export function saveCompact(compact: boolean) {
  try {
    if (compact) localStorage.setItem(compactKey, 'yes')
    else localStorage.removeItem(compactKey)
  } catch {
    // 저장하지 못해도 지금 화면에서는 고른 대로 보인다.
  }
}
