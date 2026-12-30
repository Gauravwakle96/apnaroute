import { Hono } from 'hono'

import { ROUTES, STOPS, routeById, stopById } from '../data'
import type { Priority, ProfileId, Tri } from '../data'
import {
  autoFare,
  busFare,
  compareJourneys,
  fmtMin,
  planJourneys,
  stopDistanceMeters,
  straightMeters,
  type Journey,
  type PlanInput,
} from '../lib/engine'
import {
  detectLanguage,
  parseNaturalRequest,
  templateExplain,
  templateExplainKn,
  validateParsed,
  type ApiLang,
  type ExplainData,
} from '../shared/nlparse'

// Worker API for ApnaRoute. Handles server-side route planning, accessibility
// checks, GPS progress & replanning, Gemini function calling with retries and
// fallback, rate limiting, admin data quality auditing, feedback verification,
// audit logs, and privacy-preserving analytics.
type Env = {
  ASSETS: Fetcher
  GEMINI_API_KEY?: string
  GEMINI_MODEL?: string
  ADMIN_API_KEY?: string
}

const app = new Hono<{ Bindings: Env }>()

type AccessStatus = 'verified' | 'not_accessible' | 'unknown' | 'outdated'
type StoredFeedback = {
  reference: string
  stopId: string
  issue: string
  description: string
  status: 'pending' | 'verified' | 'rejected'
  createdAt: string
  verifiedAt?: string
  reviewerNote?: string
}
type AuditEntry = {
  id: string
  action: string
  target: string
  note?: string
  at: string
}

const analytics = {
  routeSearches: 0,
  aiChatRequests: 0,
  functionCalls: 0,
  aiErrors: 0,
  aiRetries: 0,
  fallbackUsed: 0,
  replans: 0,
  rateLimited: 0,
  byProfile: {} as Record<string, number>,
  byLanguage: {} as Record<string, number>,
  popularDestinations: {} as Record<string, number>,
}

const feedbackStore: StoredFeedback[] = []
const auditLog: AuditEntry[] = []
const VALID_PROFILES: ProfileId[] = ['student', 'elderly', 'wheelchair', 'newcomer', 'general']
const VALID_PRIORITIES: Priority[] = ['balanced', 'cheapest', 'fastest', 'less_walking', 'fewest_transfers']

// Simple per-client sliding-window rate limiter (in-memory per worker isolate).
const rateBuckets = new Map<string, number[]>()
function checkRateLimit(clientKey: string, limit: number, windowMs = 60_000): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now()
  const cutoff = now - windowMs
  const list = (rateBuckets.get(clientKey) ?? []).filter((t) => t > cutoff)
  if (list.length >= limit) {
    const oldest = list[0]
    analytics.rateLimited++
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)) }
  }
  list.push(now)
  rateBuckets.set(clientKey, list)
  return { allowed: true, retryAfterSec: 0 }
}

app.use('/api/*', async (c, next) => {
  const path = c.req.path
  if (path === '/api/health') return next()
  const ip = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const isAi = path.startsWith('/api/ai/') || path === '/api/parse' || path === '/api/explain'
  const rl = checkRateLimit(`${ip}:${isAi ? 'ai' : 'api'}`, isAi ? 25 : 90)
  if (!rl.allowed) {
    c.header('Retry-After', String(rl.retryAfterSec))
    return c.json({ error: 'Too many requests. Please slow down and try again shortly.', retryAfterSec: rl.retryAfterSec }, 429)
  }
  await next()
})

const inc = (map: Record<string, number>, key: string) => {
  map[key] = (map[key] ?? 0) + 1
}

function logAudit(action: string, target: string, note?: string) {
  auditLog.unshift({ id: `AUD-${auditLog.length + 1}`, action, target, note, at: new Date().toISOString() })
  if (auditLog.length > 200) auditLog.pop()
}

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

const badJson = () => Response.json({ error: 'Send a JSON object.' }, { status: 400 })
const asApiLang = (v: unknown, fallbackText?: string): ApiLang => {
  if (v === 'en' || v === 'hi' || v === 'mr' || v === 'kn') return v
  return fallbackText ? detectLanguage(fallbackText) : 'en'
}
const asProfile = (v: unknown): ProfileId => (VALID_PROFILES.includes(v as ProfileId) ? (v as ProfileId) : 'general')
const asPriority = (v: unknown): Priority => (VALID_PRIORITIES.includes(v as Priority) ? (v as Priority) : 'balanced')
const asNum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function mapTriToStatus(tri: Tri): AccessStatus {
  if (tri === 'yes') return 'verified'
  if (tri === 'no') return 'not_accessible'
  return 'unknown'
}

function journeyComplexity(j: Journey): { level: 'simple' | 'moderate' | 'complex'; score: number; factors: string[] } {
  const factors: string[] = []
  let score = 0
  if (j.transfers >= 2) {
    score += 40
    factors.push('Multiple transfers')
  } else if (j.transfers === 1) {
    score += 20
    factors.push('One transfer')
  }
  if (j.walkingMeters > 800) {
    score += 30
    factors.push('Long walking distance')
  } else if (j.walkingMeters > 350) {
    score += 15
    factors.push('Moderate walking')
  }
  if (j.wheelchair === 'unknown') {
    score += 15
    factors.push('Unverified accessibility')
  } else if (j.wheelchair === 'no') {
    score += 25
    factors.push('Inaccessible segment')
  }
  const level = score >= 45 ? 'complex' : score >= 20 ? 'moderate' : 'simple'
  return { level, score: Math.min(100, score), factors }
}

function suitabilityScore(j: Journey, input: PlanInput): { score: number; breakdown: Record<string, number> } {
  const budgetScore =
    input.budget && input.budget > 0
      ? j.totalFare <= input.budget
        ? Math.max(60, 100 - Math.round((j.totalFare / input.budget) * 40))
        : Math.max(0, 60 - Math.round(((j.totalFare - input.budget) / input.budget) * 100))
      : Math.max(40, 100 - j.totalFare)
  const walkScore = Math.max(0, Math.min(100, 100 - Math.round((j.walkingMeters / Math.max(1, input.maxWalk)) * 60)))
  const timeScore = Math.max(20, Math.min(100, 100 - Math.max(0, j.totalMinutes - 15) * 2))
  const accessScore = j.wheelchair === 'yes' ? 100 : j.wheelchair === 'unknown' ? 50 : 0
  const transferScore = Math.max(20, 100 - j.transfers * 30)

  const weights =
    input.profile === 'wheelchair'
      ? { budget: 0.1, walk: 0.2, time: 0.1, access: 0.45, transfer: 0.15 }
      : input.profile === 'elderly'
        ? { budget: 0.1, walk: 0.4, time: 0.1, access: 0.15, transfer: 0.25 }
        : input.profile === 'student'
          ? { budget: 0.45, walk: 0.15, time: 0.2, access: 0.05, transfer: 0.15 }
          : { budget: 0.25, walk: 0.2, time: 0.3, access: 0.1, transfer: 0.15 }

  const score = Math.round(
    budgetScore * weights.budget +
      walkScore * weights.walk +
      timeScore * weights.time +
      accessScore * weights.access +
      transferScore * weights.transfer,
  )
  return {
    score,
    breakdown: { budget: budgetScore, walking: walkScore, time: timeScore, accessibility: accessScore, transfers: transferScore },
  }
}

function tagCategories(options: Journey[]): Map<string, string[]> {
  const tags = new Map<string, string[]>()
  if (options.length === 0) return tags
  const add = (id: string, label: string) => {
    const arr = tags.get(id) ?? []
    if (!arr.includes(label)) arr.push(label)
    tags.set(id, arr)
  }
  add(options[0].id, 'recommended')
  const byFare = [...options].sort((a, b) => a.totalFare - b.totalFare)[0]
  const byTime = [...options].sort((a, b) => a.totalMinutes - b.totalMinutes)[0]
  const byWalk = [...options].sort((a, b) => a.walkingMeters - b.walkingMeters)[0]
  const byTransfer = [...options].sort((a, b) => a.transfers - b.transfers)[0]
  const byAccess = options.find((o) => o.wheelchair === 'yes')
  add(byFare.id, 'cheapest')
  add(byTime.id, 'fastest')
  add(byWalk.id, 'least_walking')
  add(byTransfer.id, 'fewest_transfers')
  if (byAccess) add(byAccess.id, 'most_accessible')
  return tags
}

function summarizeJourney(j: Journey, input: PlanInput, compareWith?: Journey, categories?: string[]) {
  const diff = compareJourneys(j, compareWith)
  const reasons: string[] = []
  if (diff) {
    if (diff.cheaperBy > 0) reasons.push(`₹${diff.cheaperBy} cheaper than next option`)
    if (diff.fasterBy > 0) reasons.push(`${diff.fasterBy} min faster`)
    if (diff.lessWalkBy > 0) reasons.push(`${diff.lessWalkBy} m less walking`)
    if (diff.fewerTransfersBy > 0) reasons.push(`${diff.fewerTransfersBy} fewer transfer(s)`)
  }
  if (j.wheelchair === 'yes') reasons.push('Wheelchair access verified on used stops and buses')
  else if (j.wheelchair === 'unknown') reasons.push('Wheelchair access is not fully verified (unknown)')
  else reasons.push('Not wheelchair accessible on at least one segment')

  const accessStatus = mapTriToStatus(j.wheelchair)
  return {
    ...j,
    departTime: fmtMin(j.departMin),
    arriveTime: fmtMin(j.arriveMin),
    categories: categories ?? [],
    accessibilityStatus: accessStatus,
    dataTrust: {
      schedule: j.dataType === 'real' ? 'verified' : 'demo',
      fare: 'config_estimated',
      accessibility: accessStatus,
      overallNote:
        j.dataType === 'real'
          ? 'Route data verified. Confirm live delays locally.'
          : 'Uses demo transport data. Confirm timings and fares locally before travelling.',
    },
    suitability: suitabilityScore(j, input),
    complexity: journeyComplexity(j),
    reasons,
    whyNotNext: compareWith
      ? {
          journeyId: compareWith.id,
          fareDiff: compareWith.totalFare - j.totalFare,
          minuteDiff: compareWith.totalMinutes - j.totalMinutes,
          walkDiff: compareWith.walkingMeters - j.walkingMeters,
          transferDiff: compareWith.transfers - j.transfers,
        }
      : null,
  }
}

function parsePlanInput(body: Record<string, unknown>): PlanInput | null {
  const fromId = typeof body.fromId === 'string' ? body.fromId : ''
  const toId = typeof body.toId === 'string' ? body.toId : ''
  if (!stopById.has(fromId) || !stopById.has(toId) || fromId === toId) return null
  const time = typeof body.time === 'string' && /^\d{1,2}:\d{2}$/.test(body.time) ? body.time : '09:00'
  const timeMode = body.timeMode === 'arrive' ? 'arrive' : 'leave'
  const budget = asNum(body.budget)
  const rawWalk = asNum(body.maxWalk)
  const maxWalk = rawWalk && rawWalk > 0 ? Math.min(5000, rawWalk) : 1200
  return {
    fromId,
    toId,
    time,
    timeMode,
    profile: asProfile(body.profile),
    priority: asPriority(body.priority),
    budget: budget && budget > 0 ? budget : null,
    maxWalk,
  }
}

function checkJourneyAccessibility(stopIds: string[], routeIds: string[]) {
  const stops = stopIds.map((id) => {
    const s = stopById.get(id)
    return {
      id,
      name: s?.name ?? id,
      status: mapTriToStatus(s?.wheelchair ?? 'unknown'),
    }
  })
  const routes = routeIds.map((id) => {
    const r = routeById.get(id)
    return {
      id,
      name: r?.name ?? id,
      status: mapTriToStatus(r?.busWheelchair ?? 'unknown'),
    }
  })
  const allStatuses = [...stops.map((s) => s.status), ...routes.map((r) => r.status)]
  const overall: AccessStatus = allStatuses.includes('not_accessible')
    ? 'not_accessible'
    : allStatuses.length === 0 || allStatuses.includes('unknown')
      ? 'unknown'
      : allStatuses.includes('outdated')
        ? 'outdated'
        : 'verified'

  return {
    overall,
    isWheelchairSafe: overall === 'verified',
    note:
      overall === 'verified'
        ? 'All checked stops and buses are marked accessible.'
        : overall === 'not_accessible'
          ? 'At least one stop or bus is confirmed not wheelchair accessible.'
          : 'Accessibility is unknown for at least one stop or bus. Do not assume it is accessible.',
    stops,
    routes,
  }
}

function executeBackendTool(name: string, args: Record<string, unknown>): Record<string, unknown> {
  analytics.functionCalls++
  if (name === 'search_routes') {
    const input = parsePlanInput(args)
    if (!input) return { ok: false, error: 'Invalid origin or destination stop id.' }
    const result = planJourneys(input)
    const tags = tagCategories(result.options)
    return {
      ok: true,
      candidateCount: result.candidateCount,
      failures: result.failures,
      options: result.options.map((o, i) => summarizeJourney(o, input, result.options[i + 1], tags.get(o.id))),
      closest: result.closest ? summarizeJourney(result.closest, input) : null,
    }
  }
  if (name === 'compare_routes') {
    const fromId = typeof args.fromId === 'string' ? args.fromId : ''
    const toId = typeof args.toId === 'string' ? args.toId : ''
    const time = typeof args.time === 'string' && /^\d{1,2}:\d{2}$/.test(args.time) ? args.time : '09:00'
    if (!stopById.has(fromId) || !stopById.has(toId) || fromId === toId) {
      return { ok: false, error: 'Invalid origin or destination stop id.' }
    }
    const profiles: ProfileId[] = ['student', 'elderly', 'wheelchair', 'general']
    const comparisons = profiles.map((profile) => {
      const inp: PlanInput = { fromId, toId, time, timeMode: 'leave', profile, priority: 'balanced', budget: null, maxWalk: 1200 }
      const res = planJourneys(inp)
      const tags = tagCategories(res.options)
      return {
        profile,
        best: res.options[0] ? summarizeJourney(res.options[0], inp, res.options[1], tags.get(res.options[0].id)) : null,
      }
    })
    return { ok: true, fromId, toId, comparisons }
  }
  if (name === 'calculate_fare') {
    const mode = args.mode === 'auto' ? 'auto' : 'bus'
    if (mode === 'auto') {
      const fromId = typeof args.fromId === 'string' ? args.fromId : ''
      const toId = typeof args.toId === 'string' ? args.toId : ''
      const meters = asNum(args.meters) ?? (fromId && toId ? stopDistanceMeters(fromId, toId) : 0)
      return { ok: true, mode: 'auto', meters, estimatedFareInr: autoFare(meters), source: 'config' }
    }
    const stopsCount = Math.max(1, Math.round(asNum(args.stopsCount) ?? 1))
    return { ok: true, mode: 'bus', stopsCount, estimatedFareInr: busFare(stopsCount), source: 'config' }
  }
  if (name === 'get_schedules') {
    const routeId = typeof args.routeId === 'string' ? args.routeId : ''
    const routes = routeId ? ROUTES.filter((r) => r.id === routeId) : ROUTES
    return {
      ok: true,
      schedules: routes.map((r) => ({
        id: r.id,
        name: r.name,
        firstBus: r.firstBus,
        lastBus: r.lastBus,
        frequencyMin: r.frequencyMin,
        stopsCount: r.stops.length,
        dataType: r.dataType,
      })),
    }
  }
  if (name === 'check_accessibility') {
    const stopIds = Array.isArray(args.stopIds) ? args.stopIds.filter((x): x is string => typeof x === 'string') : []
    const routeIds = Array.isArray(args.routeIds) ? args.routeIds.filter((x): x is string => typeof x === 'string') : []
    return { ok: true, ...checkJourneyAccessibility(stopIds, routeIds) }
  }
  if (name === 'find_alternatives' || name === 'replan_journey') {
    const input = parsePlanInput(args)
    if (!input) return { ok: false, error: 'Invalid replan origin or destination stop id.' }
    const result = planJourneys(input)
    const tags = tagCategories(result.options)
    analytics.replans++
    return {
      ok: true,
      replanned: true,
      requiresUserConfirmation: true,
      options: result.options.map((o, i) => summarizeJourney(o, input, result.options[i + 1], tags.get(o.id))),
      closest: result.closest ? summarizeJourney(result.closest, input) : null,
    }
  }
  if (name === 'get_journey_progress') {
    const lat = asNum(args.lat)
    const lng = asNum(args.lng)
    const stopIds = Array.isArray(args.stopIds) ? args.stopIds.filter((x): x is string => typeof x === 'string') : []
    if (lat === null || lng === null || stopIds.length === 0) {
      return { ok: false, error: 'Provide lat, lng, and stopIds.' }
    }
    let nearestStopId = stopIds[0]
    let nearestMeters = Number.POSITIVE_INFINITY
    for (const id of stopIds) {
      const s = stopById.get(id)
      if (!s) continue
      const d = straightMeters(lat, lng, s.lat, s.lng)
      if (d < nearestMeters) {
        nearestMeters = d
        nearestStopId = id
      }
    }
    const dest = stopById.get(stopIds[stopIds.length - 1])
    const remainingMeters = dest ? Math.round(straightMeters(lat, lng, dest.lat, dest.lng)) : null
    const idx = stopIds.indexOf(nearestStopId)
    return {
      ok: true,
      trackingSource: 'user_gps',
      vehicleGpsConnected: false,
      nearestStopId,
      nearestStopDistanceMeters: Math.round(nearestMeters),
      nextStopId: idx < stopIds.length - 1 ? stopIds[idx + 1] : null,
      remainingMeters,
      progressPercent: stopIds.length > 1 ? Math.round((idx / (stopIds.length - 1)) * 100) : 100,
      deviated: nearestMeters > 700,
    }
  }
  if (name === 'explain_journey') {
    const input = parsePlanInput(args)
    if (!input) return { ok: false, error: 'Provide valid fromId and toId to explain.' }
    const result = planJourneys(input)
    const best = result.options[0] ?? result.closest
    if (!best) return { ok: false, error: 'No journey found for these inputs.' }
    const lang = asApiLang(args.lang)
    const next = result.options[1]
    const data: ExplainData = {
      profile: input.profile,
      fromName: stopById.get(input.fromId)?.name ?? input.fromId,
      toName: stopById.get(input.toId)?.name ?? input.toId,
      best: {
        minutes: best.totalMinutes,
        fare: best.totalFare,
        walking: best.walkingMeters,
        transfers: best.transfers,
        depart: fmtMin(best.departMin),
        arrive: fmtMin(best.arriveMin),
        wheelchair: best.wheelchair,
        demo: best.dataType !== 'real',
      },
      next: next
        ? { minutes: next.totalMinutes, fare: next.totalFare, walking: next.walkingMeters, transfers: next.transfers }
        : undefined,
      budget: input.budget,
      maxWalk: input.maxWalk,
      closest: !result.options.length && result.closest
        ? { minutes: best.totalMinutes, fare: best.totalFare, walking: best.walkingMeters }
        : undefined,
    }
    return { ok: true, lang, explanation: lang === 'kn' ? templateExplainKn(data) : templateExplain(lang, data) }
  }
  return { ok: false, error: `Unknown function: ${name}` }
}

const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'search_routes',
        description: 'Search public transport routes between two known stops in Chhatrapati Sambhajinagar.',
        parameters: {
          type: 'OBJECT',
          properties: {
            fromId: { type: 'STRING' },
            toId: { type: 'STRING' },
            time: { type: 'STRING', description: 'HH:MM 24-hour format' },
            timeMode: { type: 'STRING', enum: ['leave', 'arrive'] },
            profile: { type: 'STRING', enum: VALID_PROFILES },
            priority: { type: 'STRING', enum: VALID_PRIORITIES },
            budget: { type: 'NUMBER' },
            maxWalk: { type: 'NUMBER' },
          },
          required: ['fromId', 'toId'],
        },
      },
      {
        name: 'compare_routes',
        description: 'Compare best journey options across student, elderly, wheelchair, and general profiles.',
        parameters: {
          type: 'OBJECT',
          properties: {
            fromId: { type: 'STRING' },
            toId: { type: 'STRING' },
            time: { type: 'STRING' },
          },
          required: ['fromId', 'toId'],
        },
      },
      {
        name: 'calculate_fare',
        description: 'Calculate estimated fare for bus (by stop count) or auto (by meters or stop ids).',
        parameters: {
          type: 'OBJECT',
          properties: {
            mode: { type: 'STRING', enum: ['bus', 'auto'] },
            stopsCount: { type: 'NUMBER' },
            meters: { type: 'NUMBER' },
            fromId: { type: 'STRING' },
            toId: { type: 'STRING' },
          },
          required: ['mode'],
        },
      },
      {
        name: 'get_schedules',
        description: 'Retrieve bus route schedules, first/last bus, and frequency.',
        parameters: {
          type: 'OBJECT',
          properties: { routeId: { type: 'STRING' } },
        },
      },
      {
        name: 'check_accessibility',
        description: 'Verify wheelchair accessibility status of specific stops and routes.',
        parameters: {
          type: 'OBJECT',
          properties: {
            stopIds: { type: 'ARRAY', items: { type: 'STRING' } },
            routeIds: { type: 'ARRAY', items: { type: 'STRING' } },
          },
        },
      },
      {
        name: 'replan_journey',
        description: 'Find alternative routes when user deviates, changes destination, or updates constraints.',
        parameters: {
          type: 'OBJECT',
          properties: {
            fromId: { type: 'STRING' },
            toId: { type: 'STRING' },
            time: { type: 'STRING' },
            profile: { type: 'STRING', enum: VALID_PROFILES },
            budget: { type: 'NUMBER' },
            maxWalk: { type: 'NUMBER' },
          },
          required: ['fromId', 'toId'],
        },
      },
      {
        name: 'get_journey_progress',
        description: 'Compute user GPS progress, nearest stop, next stop, remaining distance, and route deviation.',
        parameters: {
          type: 'OBJECT',
          properties: {
            lat: { type: 'NUMBER' },
            lng: { type: 'NUMBER' },
            stopIds: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['lat', 'lng', 'stopIds'],
        },
      },
      {
        name: 'explain_journey',
        description: 'Generate a deterministic grounded explanation of the recommended journey in EN, HI, MR, or KN.',
        parameters: {
          type: 'OBJECT',
          properties: {
            fromId: { type: 'STRING' },
            toId: { type: 'STRING' },
            profile: { type: 'STRING', enum: VALID_PROFILES },
            lang: { type: 'STRING', enum: ['en', 'hi', 'mr', 'kn'] },
          },
          required: ['fromId', 'toId'],
        },
      },
    ],
  },
]

async function fetchGeminiWithRetry(url: string, body: unknown, maxAttempts = 2): Promise<Response | null> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(9500),
      })
      if (res.ok) return res
      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
        analytics.aiRetries++
        await new Promise((r) => setTimeout(r, 350 * attempt))
        continue
      }
      analytics.aiErrors++
      return null
    } catch {
      if (attempt < maxAttempts) {
        analytics.aiRetries++
        await new Promise((r) => setTimeout(r, 350 * attempt))
        continue
      }
      analytics.aiErrors++
      return null
    }
  }
  return null
}

async function callGemini(env: Env, prompt: string, system: string, json: boolean): Promise<string | null> {
  if (!env.GEMINI_API_KEY) return null
  const model = env.GEMINI_MODEL || 'gemini-2.5-flash'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`
  const res = await fetchGeminiWithRetry(url, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 500,
      ...(json ? { responseMimeType: 'application/json' } : {}),
    },
  })
  if (!res) return null
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  return text.trim() || null
}

app.get('/api/health', (c) => c.json({ ok: true }))

app.get('/api/status', (c) =>
  c.json({
    ok: true,
    gemini: Boolean(c.env.GEMINI_API_KEY),
    model: c.env.GEMINI_MODEL || 'gemini-2.5-flash',
    routes: ROUTES.length,
    stops: STOPS.length,
    languages: ['en', 'hi', 'mr', 'kn'],
    features: {
      routeEngine: true,
      functionCalling: true,
      accessibilityEngine: true,
      gpsProgress: true,
      replanning: true,
      rateLimiting: true,
      retriesAndFallback: true,
      dataTrustLayer: true,
      dataQuality: true,
      auditLog: true,
      analytics: true,
    },
  }),
)

app.get('/api/stops', (c) => c.json({ ok: true, count: STOPS.length, stops: STOPS }))
app.get('/api/routes', (c) => c.json({ ok: true, count: ROUTES.length, routes: ROUTES }))
app.get('/api/schedules', (c) => c.json(executeBackendTool('get_schedules', { routeId: c.req.query('routeId') ?? '' })))

// Server-side route planner endpoint with categories, suitability score, complexity & data trust.
app.post('/api/routes/plan', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const input = parsePlanInput(body)
  if (!input) return c.json({ error: 'Provide valid distinct fromId and toId stop ids.' }, { status: 422 })

  analytics.routeSearches++
  inc(analytics.byProfile, input.profile)
  inc(analytics.popularDestinations, input.toId)

  const result = planJourneys(input)
  const tags = tagCategories(result.options)
  return c.json({
    ok: true,
    input,
    candidateCount: result.candidateCount,
    failures: result.failures,
    options: result.options.map((o, i) => summarizeJourney(o, input, result.options[i + 1], tags.get(o.id))),
    closest: result.closest ? summarizeJourney(result.closest, input) : null,
  })
})

app.post('/api/routes/compare', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const res = executeBackendTool('compare_routes', body)
  return c.json(res, res.ok ? 200 : 422)
})

app.post('/api/accessibility/check', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  return c.json(executeBackendTool('check_accessibility', body))
})

// User GPS journey progress and deviation detection (separate from vehicle GPS).
app.post('/api/journey/progress', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const lat = asNum(body.lat)
  const lng = asNum(body.lng)
  const stopIds = Array.isArray(body.stopIds) ? body.stopIds.filter((x): x is string => typeof x === 'string') : []
  if (lat === null || lng === null || stopIds.length === 0) {
    return c.json({ error: 'Provide lat, lng, and stopIds for the active journey.' }, { status: 422 })
  }

  let nearestStopId = stopIds[0]
  let nearestMeters = Number.POSITIVE_INFINITY
  for (const id of stopIds) {
    const s = stopById.get(id)
    if (!s) continue
    const d = straightMeters(lat, lng, s.lat, s.lng)
    if (d < nearestMeters) {
      nearestMeters = d
      nearestStopId = id
    }
  }
  const dest = stopById.get(stopIds[stopIds.length - 1])
  const remainingMeters = dest ? Math.round(straightMeters(lat, lng, dest.lat, dest.lng)) : null
  const idx = stopIds.indexOf(nearestStopId)
  const progressPercent = stopIds.length > 1 ? Math.round((idx / (stopIds.length - 1)) * 100) : 100
  const deviated = nearestMeters > 700
  const approachingDestination = remainingMeters !== null && remainingMeters <= 250

  return c.json({
    ok: true,
    trackingSource: 'user_gps',
    vehicleGpsConnected: false,
    nearestStopId,
    nearestStopDistanceMeters: Math.round(nearestMeters),
    nextStopId: idx < stopIds.length - 1 ? stopIds[idx + 1] : null,
    remainingMeters,
    progressPercent,
    deviated,
    approachingDestination,
    suggestedAction: deviated ? 'replan' : approachingDestination ? 'complete' : 'continue',
  })
})

app.post('/api/journey/replan', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const res = executeBackendTool('replan_journey', body)
  return c.json(res, res.ok ? 200 : 422)
})

// Gemini Function Calling travel assistant endpoint (EN, HI, MR, KN + auto-detect).
app.post('/api/ai/chat', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 800) : ''
  if (message.length < 2) return c.json({ error: 'Please enter a message.' }, { status: 422 })
  const lang = asApiLang(body.lang, message)
  analytics.aiChatRequests++
  inc(analytics.byLanguage, lang)

  const parsedFallback = parseNaturalRequest(message)
  const runFallback = () => {
    analytics.fallbackUsed++
    const p = parsedFallback.parsed
    if (p.fromId && p.toId && p.fromId !== p.toId) {
      const toolOut = executeBackendTool('search_routes', {
        fromId: p.fromId,
        toId: p.toId,
        time: p.time ?? '09:00',
        timeMode: p.timeMode ?? 'leave',
        profile: p.profile ?? 'general',
        priority: p.priority ?? 'balanced',
        budget: p.budget ?? null,
        maxWalk: p.maxWalk ?? 1200,
      })
      return c.json({
        ok: true,
        source: 'fallback',
        lang,
        toolCalls: [{ name: 'search_routes', args: p, result: toolOut }],
        reply: 'Found route options from the backend route engine based on your request.',
      })
    }
    return c.json({
      ok: true,
      source: 'fallback',
      lang,
      toolCalls: [],
      missing: [!p.fromId ? 'from' : null, !p.toId ? 'to' : null].filter(Boolean),
      reply: 'Please share both your starting stop and destination so I can search verified routes.',
    })
  }

  if (!c.env.GEMINI_API_KEY) return runFallback()

  const model = c.env.GEMINI_MODEL || 'gemini-2.5-flash'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(c.env.GEMINI_API_KEY)}`
  const stopList = STOPS.map((s) => `${s.id}: ${s.name}`).join(', ')
  const system =
    'You are ApnaRoute AI for Chhatrapati Sambhajinagar. Never invent fares, schedules, routes, or accessibility facts. ' +
    `Always call backend tools using valid stop ids (${stopList}). Reply concisely in ${lang}.`

  const firstRes = await fetchGeminiWithRetry(url, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: message }] }],
    tools: GEMINI_TOOLS,
    generationConfig: { temperature: 0.1, maxOutputTokens: 600 },
  })
  if (!firstRes) return runFallback()

  try {
    const firstData = (await firstRes.json()) as {
      candidates?: { content?: { parts?: Array<{ text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }> } }[]
    }
    const parts = firstData.candidates?.[0]?.content?.parts ?? []
    const calls = parts.filter((p) => p.functionCall)
    if (calls.length === 0) {
      const text = parts.map((p) => p.text ?? '').join('').trim()
      return c.json({ ok: true, source: 'gemini', lang, toolCalls: [], reply: text || 'Please specify origin and destination.' })
    }

    const toolCalls = calls.map((p) => {
      const fc = p.functionCall!
      const args = fc.args && typeof fc.args === 'object' ? fc.args : {}
      const result = executeBackendTool(fc.name, args)
      return { name: fc.name, args, result }
    })

    const followRes = await fetchGeminiWithRetry(url, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [
        { role: 'user', parts: [{ text: message }] },
        { role: 'model', parts },
        {
          role: 'function',
          parts: toolCalls.map((tc) => ({
            functionResponse: { name: tc.name, response: tc.result },
          })),
        },
      ],
      generationConfig: { temperature: 0.2, maxOutputTokens: 600 },
    })
    if (!followRes) {
      return c.json({ ok: true, source: 'gemini-tools-only', lang, toolCalls, reply: 'Backend tool results retrieved.' })
    }
    const followData = (await followRes.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    const reply = followData.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() || 'Done.'
    return c.json({ ok: true, source: 'gemini', lang, toolCalls, reply })
  } catch {
    analytics.aiErrors++
    return runFallback()
  }
})

// Turn a natural-language request into structured fields (EN, HI, MR, KN + auto-detect).
app.post('/api/parse', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 500) : ''
  if (text.length < 3) return c.json({ error: 'Please write a longer request.' }, { status: 422 })
  const lang = asApiLang(body.lang, text)
  inc(analytics.byLanguage, lang)

  const fallback = parseNaturalRequest(text)
  const merged = { ...fallback.parsed }

  const placeList = STOPS.map((s) => `${s.name} (id: ${s.id}; aliases: ${s.aliases.join(', ')})`).join('\n')
  const system =
    'You extract travel plans for ApnaRoute, a bus and auto journey planner in Chhatrapati Sambhajinagar. ' +
    'Reply with one JSON object only. Never invent places, times, budgets or walking limits. ' +
    'Use null for anything the user did not state.'
  const prompt =
    `User request (language: ${lang}):\n"""${text}"""\n\nKnown places:\n${placeList}\n\n` +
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
  if (source === 'fallback') analytics.fallbackUsed++

  const missing: ('from' | 'to')[] = []
  if (!merged.fromId) missing.push('from')
  if (!merged.toId) missing.push('to')
  if (merged.fromId && merged.fromId === merged.toId) {
    delete merged.toId
    if (!missing.includes('to')) missing.push('to')
  }
  return c.json({ ok: true, source, parsed: merged, missing, lang })
})

// Explain a computed result in EN, HI, MR, or KN. Numbers come strictly from the route engine.
app.post('/api/explain', async (c) => {
  const body = await readBody(c.req.raw)
  if (!body) return badJson()
  const data = body.data as ExplainData | undefined
  if (!data || typeof data !== 'object' || !data.best || typeof data.best.minutes !== 'number') {
    return c.json({ error: 'Missing journey data to explain.' }, { status: 422 })
  }
  const lang = asApiLang(body.lang)
  const template = lang === 'kn' ? templateExplainKn(data) : templateExplain(lang, data)
  const langName =
    lang === 'hi'
      ? 'Hindi (Devanagari)'
      : lang === 'mr'
        ? 'Marathi (Devanagari)'
        : lang === 'kn'
          ? 'Kannada (Kannada script)'
          : 'English'
  const prompt =
    `Explain this journey recommendation in ${langName}, in 2 to 4 short sentences, for a commuter. ` +
    'Use ONLY the numbers and facts in this JSON. Do not add new routes, times, prices or claims. ' +
    'If wheelchair access is not confirmed, say so clearly. Mention that data is demo data if demo is true.\n' +
    JSON.stringify({ ...data, profile: data.profile, best: data.best }) +
    `\n\nA deterministic explanation you can rephrase:\n${template}`
  const text = await callGemini(c.env, prompt, 'You are the ApnaRoute mobility assistant. Reply with plain text only.', false)
  if (text && text.length <= 1000) return c.json({ ok: true, source: 'gemini', text, lang })
  analytics.fallbackUsed++
  return c.json({ ok: true, source: 'template', text: template, lang })
})

// Crowd-sourced feedback intake with admin verification workflow.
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
  feedbackStore.push({ reference, stopId, issue, description, status: 'pending', createdAt: new Date().toISOString() })
  logAudit('feedback_submitted', reference, `${issue} at ${stopId}`)
  return c.json({ ok: true, reference, status: 'pending' }, 201)
})

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function checkAdminAuth(env: Env, req: Request): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  if (!env.ADMIN_API_KEY || env.ADMIN_API_KEY.trim().length < 8) {
    return { ok: false, status: 503, error: 'Admin write endpoints are disabled until ADMIN_API_KEY is configured.' }
  }
  const auth = req.headers.get('authorization') || ''
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : ''
  const headerKey = (req.headers.get('x-admin-key') || '').trim()
  const supplied = bearer || headerKey
  if (!supplied || !timingSafeEqualStr(supplied, env.ADMIN_API_KEY.trim())) {
    return { ok: false, status: 401, error: 'Unauthorized: valid admin API key required.' }
  }
  return { ok: true }
}

app.get('/api/admin/feedback', (c) => c.json({ ok: true, count: feedbackStore.length, reports: feedbackStore }))

app.post('/api/admin/feedback/:reference/verify', async (c) => {
  const auth = checkAdminAuth(c.env, c.req.raw)
  if (!auth.ok) return c.json({ error: auth.error }, auth.status)
  const ref = c.req.param('reference')
  const report = feedbackStore.find((r) => r.reference === ref)
  if (!report) return c.json({ error: 'Feedback report not found.' }, { status: 404 })
  const body = (await readBody(c.req.raw)) ?? {}
  const decision = body.status === 'rejected' ? 'rejected' : 'verified'
  report.status = decision
  report.verifiedAt = new Date().toISOString()
  if (typeof body.note === 'string') report.reviewerNote = body.note.trim().slice(0, 300)
  logAudit(`feedback_${decision}`, ref, report.reviewerNote)
  return c.json({ ok: true, report })
})

app.get('/api/admin/audit', (c) => c.json({ ok: true, count: auditLog.length, entries: auditLog }))

app.get('/api/admin/data-quality', (c) => {
  const seenNames = new Map<string, string[]>()
  const missingCoordinates: string[] = []
  const unknownWheelchairStops: string[] = []
  for (const s of STOPS) {
    const key = s.name.trim().toLowerCase()
    seenNames.set(key, [...(seenNames.get(key) ?? []), s.id])
    if (!Number.isFinite(s.lat) || !Number.isFinite(s.lng)) missingCoordinates.push(s.id)
    if (s.wheelchair === 'unknown') unknownWheelchairStops.push(s.id)
  }
  const duplicateStops = [...seenNames.entries()].filter(([, ids]) => ids.length > 1).map(([name, ids]) => ({ name, ids }))
  const invalidRouteStops: { routeId: string; stopId: string }[] = []
  const nonMonotonicRoutes: string[] = []
  const unknownWheelchairRoutes: string[] = []
  for (const r of ROUTES) {
    if (r.busWheelchair === 'unknown') unknownWheelchairRoutes.push(r.id)
    let prev = -1
    for (const rs of r.stops) {
      if (!stopById.has(rs.stopId)) invalidRouteStops.push({ routeId: r.id, stopId: rs.stopId })
      if (rs.minutes < prev && !nonMonotonicRoutes.includes(r.id)) nonMonotonicRoutes.push(r.id)
      prev = rs.minutes
    }
  }
  return c.json({
    ok: true,
    checkedAt: new Date().toISOString(),
    summary: {
      stops: STOPS.length,
      routes: ROUTES.length,
      duplicateStops: duplicateStops.length,
      missingCoordinates: missingCoordinates.length,
      unknownWheelchairStops: unknownWheelchairStops.length,
      unknownWheelchairRoutes: unknownWheelchairRoutes.length,
      invalidRouteStops: invalidRouteStops.length,
      nonMonotonicRoutes: nonMonotonicRoutes.length,
    },
    issues: {
      duplicateStops,
      missingCoordinates,
      unknownWheelchairStops,
      unknownWheelchairRoutes,
      invalidRouteStops,
      nonMonotonicRoutes,
    },
  })
})

app.get('/api/analytics/summary', (c) =>
  c.json({
    ok: true,
    privacyNote: 'Aggregated counters only. Raw user GPS history is not stored.',
    ...analytics,
    feedbackReports: feedbackStore.length,
  }),
)

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

export default app
