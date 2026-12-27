const tones = { start: 1319, end: 880 }
const volume = 0.25
const seconds = 0.45
let context: AudioContext | undefined

/** 버튼을 누른 직후에 불러야 브라우저가 소리를 허용한다. */
export function prepareChime() {
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
  } catch (error) {
    console.warn('알림음을 준비하지 못했습니다.', error)
  }
}
/** 짧게 "띵" 울린다. 소리를 낼 수 없어도 음성인식은 계속한다. */
export function chime(kind: keyof typeof tones) {
  if (!context) return
  const now = context.currentTime
  const gain = context.createGain()
  gain.gain.setValueAtTime(volume, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + seconds)
  gain.connect(context.destination)
  const tone = context.createOscillator()
  tone.frequency.value = tones[kind]
  tone.connect(gain)
  tone.start(now)
  tone.stop(now + seconds)
}
