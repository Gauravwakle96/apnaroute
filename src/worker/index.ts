import { Hono } from 'hono'

import { ROUTES, STOPS } from '../data'
import { validateParsed, parseNaturalRequest, templateExplain, type ExplainData } from '../shared/nlparse'
import type { Lang } from '../lib/engine'

// Worker API for ApnaRoute. It handles the Gemini assistant and feedback
// intake. The route engine itself runs in the browser (src/lib/engine.ts), so
// journey planning keeps working even when this worker or Gemini is down.
type Env = {
  ASSETS: Fetcher
  GEMINI_API_KEY?: string
  GEMINI_MODEL?: string
}

const app = new Hono<{ Bindings: Env }>()

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

const badJson = () => Response.json({ error: 'Send a JSON object.' }, { status: 400 })
const asLang = (v: unknown): Lang => (v === 'hi' || v === 'mr' ? v : 'en')

async function callGemini(env: Env, prompt: string, system: string, json: boolean): Promise<string | null> {
  if (!env.GEMINI_API_KEY) return null
  const model = env.GEMINI_MODEL || 'gemini-2.5-flash'
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 500,
            ...(json ? { responseMimeType: 'application/json' } : {}),
          },
        }),
        signal: AbortSignal.timeout(9000),
      },
    )
    if (!res.ok) return null
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
    return text.trim() || null
  } catch {
    return null
  }
}

app.get('/api/health', (c) => c.json({ ok: true }))

app.get('/api/status', (c) =>
  c.json({
    ok: true,
    gemini: Boolean(c.env.GEMINI_API_KEY),
    model: c.env.GEMINI_MODEL || 'gemini-2.5-flash',
    routes: ROUTES.length,
    stops: STOPS.length,
  }),
)

// Turn a natural-language request into structured fields. Gemini extracts
// only; the browser validates against the known stops and runs the engine.
app.post('/api/parse', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 500) : ''
  if (text.length < 3) return c.json({ error: 'Please write a longer request.' }, { status: 422 })
  const lang = asLang(body.lang)

  const fallback = parseNaturalRequest(text)
  const merged = { ...fallback.parsed }

  const placeList = STOPS.map((s) => `${s.name} (id: ${s.id}; aliases: ${s.aliases.join(', ')})`).join('\n')
  const system =
    'You extract travel plans for ApnaRoute, a bus and auto journey planner in Chhatrapati Sambhajinagar. ' +
    'Reply with one JSON object only. Never invent places, times, budgets or walking limits. ' +
    'Use null for anything the user did not state.'
  const prompt = `User request (language: ${lang}):\n"""${text}"""\n\nKnown places:\n${placeList}\n\n` +
    'Return JSON with keys: from (place name from the list), to (place name from the list), time ("HH:MM" 24-hour), ' +
    'timeMode ("leave" if they say when to leave, "arrive" if they must reach by a time), ' +
    'profile ("student" | "elderly" | "wheelchair" | "newcomer" | "general"), ' +
    'priority ("balanced" | "cheapest" | "fastest" | "less_walking" | "fewest_transfers"), ' +
    'budget (number in rupees or null), max_walk (number in metres or null).'

  let source: 'gemini' | 'fallback' = 'fallback'
  const raw = await callGemini(c.env, prompt, system, true)
  if (raw) {
    try {
      const cleaned = raw.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim()
      const ai = validateParsed(JSON.parse(cleaned))
      if (ai.fromId || ai.toId || ai.time || ai.profile || ai.budget !== undefined || ai.maxWalk !== undefined) source = 'gemini'
      for (const key of ['fromId', 'toId', 'time', 'timeMode', 'profile', 'priority', 'budget', 'maxWalk'] as const) {
        const v = ai[key]
        if (v !== undefined && v !== null) (merged as Record<string, unknown>)[key] = v
      }
    } catch {
      source = 'fallback'
    }
  }

  const missing: ('from' | 'to')[] = []
  if (!merged.fromId) missing.push('from')
  if (!merged.toId) missing.push('to')
  if (merged.fromId && merged.fromId === merged.toId) {
    delete merged.toId
    if (!missing.includes('to')) missing.push('to')
  }
  return c.json({ ok: true, source, parsed: merged, missing, lang })
})

// Explain a computed result. Numbers come from the browser's route engine;
// Gemini only rephrases them, and the template is the fallback.
app.post('/api/explain', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const data = body.data as ExplainData | undefined
  if (!data || typeof data !== 'object' || !data.best || typeof data.best.minutes !== 'number') {
    return c.json({ error: 'Missing journey data to explain.' }, { status: 422 })
  }
  const lang = asLang(body.lang)
  const template = templateExplain(lang, data)
  const langName = lang === 'hi' ? 'Hindi (Devanagari)' : lang === 'mr' ? 'Marathi (Devanagari)' : 'English'
  const prompt =
    `Explain this journey recommendation in ${langName}, in 2 to 4 short sentences, for a commuter. ` +
    'Use ONLY the numbers and facts in this JSON. Do not add new routes, times, prices or claims. ' +
    'If wheelchair access is not confirmed, say so clearly. Mention that data is demo data if demo is true.\n' +
    JSON.stringify({ ...data, profile: data.profile, best: data.best }) +
    `\n\nA deterministic explanation you can rephrase:\n${template}`
  const text = await callGemini(c.env, prompt, 'You are the ApnaRoute mobility assistant. Reply with plain text only.', false)
  if (text && text.length <= 1000) return c.json({ ok: true, source: 'gemini', text, lang })
  return c.json({ ok: true, source: 'template', text: template, lang })
})

// Feedback intake. The browser also keeps a copy in localStorage for the
// admin view; this route validates and returns a reference.
app.post('/api/feedback', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const errors: Record<string, string> = {}
  const stopId = typeof body.stopId === 'string' ? body.stopId : ''
  const issue = typeof body.issue === 'string' ? body.issue : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  if (!STOPS.some((s) => s.id === stopId)) errors.stopId = 'Choose a known stop.'
  if (!['no_service', 'wrong_timetable', 'wrong_stop_info', 'access_problem', 'missing_stop', 'other'].includes(issue)) {
    errors.issue = 'Choose an issue type.'
  }
  if (description.length < 5) errors.description = 'Add a few words about the issue.'
  if (description.length > 600) errors.description = 'Keep the description under 600 characters.'
  if (Object.keys(errors).length) return Response.json({ error: 'Please check the highlighted fields.', fieldErrors: errors }, { status: 422 })
  const reference = `AR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
  return c.json({ ok: true, reference }, 201)
})

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

export default app
