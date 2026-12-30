import { Bot, Mic, MicOff, Send, Volume2, X } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'

import { postJson } from '../lib/api'
import { useStore } from '../lib/store'
import { isSpeechOutputSupported, isVoiceInputSupported, listenOnce, speakText } from '../lib/voice'
import { Button } from './Button'

type ToolCallSummary = { name: string; args?: Record<string, unknown> }
type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  source?: string
  toolCalls?: ToolCallSummary[]
}

/** Floating conversational AI Travel Copilot backed by /api/ai/chat (Gemini function calling). */
export function AiCopilot() {
  const { settings } = useStore()
  const lang = settings.lang
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me about routes, fares, schedules, wheelchair access, or replanning in Chhatrapati Sambhajinagar (EN / HI / MR / KN).',
      source: 'system',
    },
  ])

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const msg = input.trim()
    if (!msg || busy) return
    setInput('')
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: msg }])
    setBusy(true)

    const res = await postJson<{ source?: string; reply?: string; toolCalls?: ToolCallSummary[] }>('/api/ai/chat', {
      message: msg,
      lang,
    })
    setBusy(false)

    if (res.ok && res.data.reply) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.data.reply || 'Done.',
          source: res.data.source,
          toolCalls: res.data.toolCalls,
        },
      ])
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: 'Could not reach the backend AI assistant right now. Try the journey planner form on the Home page.',
          source: 'offline',
        },
      ])
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open ApnaRoute AI Assistant"
        className="fixed right-5 bottom-5 z-40 inline-flex items-center gap-2 rounded-full bg-pine px-4 py-3 text-sm font-medium text-white shadow-lg transition hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-pine/40"
      >
        <Bot className="size-4" aria-hidden />
        <span>AI Copilot</span>
      </button>
    )
  }

  return (
    <aside
      aria-label="ApnaRoute AI Copilot"
      className="fixed right-4 bottom-4 z-50 flex h-[480px] max-h-[82vh] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-line bg-panel shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-line bg-pine px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <Bot className="size-4" aria-hidden />
          <span className="text-sm font-semibold">ApnaRoute AI Copilot</span>
        </div>
        <button
          type="button"
          aria-label="Close AI Copilot"
          onClick={() => setOpen(false)}
          className="rounded-full p-1 hover:bg-white/15"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto bg-well/50 p-3.5 text-sm">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[90%] rounded-[var(--radius-md)] px-3 py-2 ${
              m.role === 'user' ? 'ml-auto bg-pine text-white' : 'border border-line bg-panel text-body'
            }`}
          >
            <p className="leading-relaxed">{m.text}</p>
            {m.toolCalls && m.toolCalls.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {m.toolCalls.map((tc, i) => (
                  <span key={`${tc.name}-${i}`} className="rounded-full bg-well px-2 py-0.5 text-[10px] font-medium text-pine">
                    tool: {tc.name}
                  </span>
                ))}
              </div>
            )}
            {m.role === 'assistant' && m.source && m.source !== 'system' && (
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-faint">
                <span>source: {m.source}</span>
                {isSpeechOutputSupported() && (
                  <button
                    type="button"
                    aria-label="Read reply aloud"
                    onClick={() => speakText(m.text, lang)}
                    className="inline-flex items-center gap-1 hover:text-pine"
                  >
                    <Volume2 className="size-3" aria-hidden />
                    Listen
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        {busy && <p className="text-xs text-faint">Checking backend tools…</p>}
      </div>

      <form onSubmit={send} className="flex items-center gap-2 border-t border-line bg-panel p-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about a route or fare…"
          className="min-w-0 flex-1 rounded-full border border-line-strong bg-panel px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-pine focus:outline-none"
        />
        {isVoiceInputSupported() && (
          <button
            type="button"
            aria-label={listening ? 'Stop voice input' : 'Speak message'}
            aria-pressed={listening}
            onClick={() => {
              if (listening) {
                stopRef.current?.()
                setListening(false)
                return
              }
              setListening(true)
              stopRef.current = listenOnce(
                lang,
                (spoken) => setInput((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken)),
                () => setListening(false),
                () => setListening(false),
              )
            }}
            className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full border ${
              listening ? 'border-pine bg-pine text-white' : 'border-line-strong text-ink hover:bg-well'
            }`}
          >
            {listening ? <MicOff className="size-4" aria-hidden /> : <Mic className="size-4" aria-hidden />}
          </button>
        )}
        <Button type="submit" size="sm" variant="pine" disabled={!input.trim() || busy} aria-label="Send message">
          <Send className="size-4" aria-hidden />
        </Button>
      </form>
    </aside>
  )
}
