// Browser Web Speech API helper for voice journey input and spoken instructions.
// Supports English (en-IN), Hindi (hi-IN), Marathi (mr-IN), and Kannada (kn-IN).
import type { ApiLang } from '../shared/nlparse'

const LOCALE_MAP: Record<ApiLang, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  kn: 'kn-IN',
}

type SpeechRecCtor = new () => {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

function getSpeechRecognition(): SpeechRecCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function isVoiceInputSupported(): boolean {
  return getSpeechRecognition() !== null
}

export function isSpeechOutputSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function listenOnce(
  lang: ApiLang,
  onTranscript: (text: string) => void,
  onError?: (reason: string) => void,
  onEnd?: () => void,
): (() => void) | null {
  const Ctor = getSpeechRecognition()
  if (!Ctor) {
    onError?.('Voice input is not supported in this browser. Please type your journey.')
    return null
  }
  const rec = new Ctor()
  rec.lang = LOCALE_MAP[lang] ?? 'en-IN'
  rec.interimResults = false
  rec.maxAlternatives = 1
  rec.onresult = (ev) => {
    const text = ev.results?.[0]?.[0]?.transcript?.trim()
    if (text) onTranscript(text)
  }
  rec.onerror = (ev) => onError?.(ev.error || 'Speech recognition error')
  rec.onend = () => onEnd?.()
  rec.start()
  return () => {
    try {
      rec.stop()
    } catch {
      // Ignore stop errors if already ended.
    }
  }
}

export function speakText(text: string, lang: ApiLang): boolean {
  if (!isSpeechOutputSupported() || !text.trim()) return false
  try {
    window.speechSynthesis.cancel()
    const utt = new SpeechSynthesisUtterance(text)
    utt.lang = LOCALE_MAP[lang] ?? 'en-IN'
    utt.rate = 0.96
    window.speechSynthesis.speak(utt)
    return true
  } catch {
    return false
  }
}

export function stopSpeaking(): void {
  if (isSpeechOutputSupported()) window.speechSynthesis.cancel()
}
