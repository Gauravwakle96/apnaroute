// ApnaRoute route engine. Pure functions, no AI and no network: it builds
// journey options from stops, routes and config, then ranks them for the
// traveller's profile and limits. The same code runs in the browser and can be
// unit-checked from the terminal.
import { CONFIG, ROUTES, STOPS, routeById, stopById } from '../data'
import type { BusRoute, Priority, ProfileId, Tri } from '../data'

export type Lang = 'en' | 'hi' | 'mr'
export type TimeMode = 'leave' | 'arrive'

export type Leg =
  | { mode: 'walk'; fromId: string; toId: string; minutes: number; meters: number }
  | { mode: 'auto'; fromId: string; toId: string; minutes: number; meters: number; fare: number }
  | { mode: 'bus'; routeId: string; boardId: string; alightId: string; minutes: number; fare: number; stopsCount: number }

export type Journey = {
  id: string
  legs: Leg[]
  totalMinutes: number
  totalFare: number
  walkingMeters: number
  transfers: number
  legsCount: number
  waitMinutes: number
  departMin: number
  arriveMin: number
  /** Worst wheelchair status across the buses and stops the traveller uses. */
  wheelchair: Tri
  dataType: 'demo' | 'real' | 'mixed'
  /** Route ids in travel order. */
  routeIds: string[]
  /** Stops where the traveller boards, changes or leaves a bus. */
  stopIds: string[]
  serviceOk: boolean
}

export type PlanInput = {
  fromId: string
  toId: string
  /** HH:MM in 24-hour time. */
  time: string
  timeMode: TimeMode
  profile: ProfileId
  priority: Priority
  budget: number | null
  maxWalk: number
}

export type PlanResult = {
  options: Journey[]
  closest?: Journey
  failures: { budget: number; walking: number; service: number; total: number }
  candidateCount: number
}

export const toMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0
  return Math.max(0, Math.min(24 * 60 - 1, h * 60 + m))
}

export const fmtMin = (min: number): string => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export const nowHHMM = (): string => {
  const d = new Date()
  const h = Math.max(5, Math.min(22, d.getHours()))
  return `${String(h).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function straightMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000
  const rad = Math.PI / 180
  const dLat = (bLat - aLat) * rad
  const dLng = (bLng - aLng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function stopDistanceMeters(aId: string, bId: string): number {
  if (aId === bId) return 0
  const a = stopById.get(aId)
  const b = stopById.get(bId)
  if (!a || !b) return 0
  return Math.round(straightMeters(a.lat, a.lng, b.lat, b.lng) * CONFIG.walkFactor)
}

export const walkMinutes = (meters: number): number => Math.ceil(meters / CONFIG.walkSpeed)

export function busFare(stopsCount: number): number {
  const extra = Math.max(0, stopsCount - CONFIG.busFareIncludedStops)
  return Math.min(CONFIG.busFareCap, CONFIG.busFareBase + extra * CONFIG.busFarePerExtraStop)
}

export function autoFare(meters: number): number {
  const extra = Math.max(0, meters - CONFIG.autoFareIncludedMeters)
  return CONFIG.autoFareBase + Math.ceil(extra / 1000) * CONFIG.autoFarePerKm
}

export const autoMinutes = (meters: number): number => Math.max(3, Math.ceil(meters / CONFIG.autoSpeed))

type BusSpec = { routeId: string; boardIdx: number; alightIdx: number }
type LegSpec = { kind: 'walk'; fromId: string; toId: string } | { kind: 'auto'; fromId: string; toId: string } | ({ kind: 'bus' } & BusSpec)

const routeIndex = (route: BusRoute): Map<string, number> => new Map(route.stops.map((s, i) => [s.stopId, i]))

const indexes = new Map(ROUTES.map((r) => [r.id, routeIndex(r)]))

function legMetrics(spec: LegSpec): { minutes: number; meters: number; fare: number; stopsCount: number; bus?: { rideMin: number; stopsCount: number } } {
  if (spec.kind === 'walk') {
    const meters = stopDistanceMeters(spec.fromId, spec.toId)
    return { minutes: walkMinutes(meters), meters, fare: 0, stopsCount: 0 }
  }
  if (spec.kind === 'auto') {
    const meters = stopDistanceMeters(spec.fromId, spec.toId)
    return { minutes: autoMinutes(meters), meters, fare: autoFare(meters), stopsCount: 0 }
  }
  const route = routeById.get(spec.routeId)!
  const a = route.stops[spec.boardIdx]
  const b = route.stops[spec.alightIdx]
  const stopsCount = spec.alightIdx - spec.boardIdx
  return { minutes: b.minutes - a.minutes, meters: 0, fare: busFare(stopsCount), stopsCount, bus: { rideMin: b.minutes - a.minutes, stopsCount } }
}

function accessStatus(busLegs: { route: BusRoute; boardId: string; alightId: string }[], hasAuto: boolean): Tri {
  const states: Tri[] = []
  for (const b of busLegs) {
    states.push(b.route.busWheelchair)
    states.push(stopById.get(b.boardId)?.wheelchair ?? 'unknown')
    states.push(stopById.get(b.alightId)?.wheelchair ?? 'unknown')
  }
  if (states.includes('no')) return 'no'
  if (states.includes('unknown') || hasAuto || states.length === 0) return 'unknown'
  return 'yes'
}

function buildJourney(specs: LegSpec[], input: PlanInput, targetMin: number): { journey?: Journey; serviceFail: boolean } {
  const legs: Leg[] = []
  const waitMinutes = Math.round(
    specs.reduce<number>((sum, sp) => (sp.kind === 'bus' ? sum + routeById.get(sp.routeId)!.frequencyMin * CONFIG.waitFactor : sum), 0),
  )
  let duration = 0
  for (const sp of specs) duration += legMetrics(sp).minutes
  duration += waitMinutes

  const departMin = input.timeMode === 'arrive' ? targetMin - duration : targetMin
  let clock = departMin
  let serviceOk = departMin >= 0
  const busLegs: { route: BusRoute; boardId: string; alightId: string }[] = []
  const routeIds: string[] = []
  const stopIds: string[] = []
  let walkingMeters = 0
  let totalFare = 0

  for (const sp of specs) {
    const m = legMetrics(sp)
    if (sp.kind === 'walk') {
      if (m.meters > 0) legs.push({ mode: 'walk', fromId: sp.fromId, toId: sp.toId, minutes: m.minutes, meters: m.meters })
      clock += m.minutes
      walkingMeters += m.meters
    } else if (sp.kind === 'auto') {
      legs.push({ mode: 'auto', fromId: sp.fromId, toId: sp.toId, minutes: m.minutes, meters: m.meters, fare: m.fare })
      clock += m.minutes
      totalFare += m.fare
    } else {
      const route = routeById.get(sp.routeId)!
      const wait = Math.round(route.frequencyMin * CONFIG.waitFactor)
      clock += wait
      const board = clock
      const boardAtMin = toMin(route.firstBus)
      const lastAtMin = toMin(route.lastBus)
      if (board < boardAtMin || board > lastAtMin) serviceOk = false
      const boardId = route.stops[sp.boardIdx].stopId
      const alightId = route.stops[sp.alightIdx].stopId
      legs.push({ mode: 'bus', routeId: route.id, boardId, alightId, minutes: m.minutes, fare: m.fare, stopsCount: m.stopsCount })
      clock += m.minutes
      totalFare += m.fare
      busLegs.push({ route, boardId, alightId })
      routeIds.push(route.id)
      for (const id of [boardId, alightId]) if (!stopIds.includes(id)) stopIds.push(id)
    }
  }

  const hasAuto = specs.some((sp) => sp.kind === 'auto')
  const wheelchair = accessStatus(busLegs, hasAuto)
  const dataTypes = new Set(busLegs.map((b) => b.route.dataType))
  const dataType: Journey['dataType'] = dataTypes.size === 0 ? 'real' : dataTypes.size > 1 ? 'mixed' : [...dataTypes][0]

  const journey: Journey = {
    id: specs.map((sp) => (sp.kind === 'bus' ? `bus:${sp.routeId}:${sp.boardIdx}-${sp.alightIdx}` : `${sp.kind}:${sp.fromId}>${sp.toId}`)).join('|'),
    legs,
    totalMinutes: duration,
    totalFare,
    walkingMeters,
    transfers: Math.max(0, routeIds.length - 1),
    legsCount: legs.length,
    waitMinutes,
    departMin,
    arriveMin: departMin + duration,
    wheelchair,
    dataType,
    routeIds,
    stopIds,
    serviceOk,
  }
  return { journey, serviceFail: !serviceOk }
}

export function planJourneys(input: PlanInput): PlanResult {
  const from = stopById.get(input.fromId)
  const to = stopById.get(input.toId)
  const empty: PlanResult = { options: [], failures: { budget: 0, walking: 0, service: 0, total: 0 }, candidateCount: 0 }
  if (!from || !to || from.id === to.id) return empty

  const targetMin = toMin(input.time)
  const nearFrom = STOPS.map((s) => ({ id: s.id, m: stopDistanceMeters(from.id, s.id) })).filter((x) => x.m <= input.maxWalk)
  const nearTo = STOPS.map((s) => ({ id: s.id, m: stopDistanceMeters(to.id, s.id) })).filter((x) => x.m <= input.maxWalk)
  const fromSet = new Set(nearFrom.map((x) => x.id))
  const toSet = new Set(nearTo.map((x) => x.id))

  const specsList: LegSpec[][] = []
  const walk = (a: string, b: string): LegSpec => ({ kind: 'walk', fromId: a, toId: b })
  const auto = (a: string, b: string): LegSpec => ({ kind: 'auto', fromId: a, toId: b })
  const bus = (routeId: string, boardIdx: number, alightIdx: number): LegSpec => ({ kind: 'bus', routeId, boardIdx, alightIdx })

  // Direct bus, walk to the stop and walk from the stop.
  for (const route of ROUTES) {
    const idx = indexes.get(route.id)!
    for (const stop of route.stops) {
      if (!fromSet.has(stop.stopId)) continue
      const bi = idx.get(stop.stopId)!
      for (const alight of route.stops) {
        if (!toSet.has(alight.stopId)) continue
        const ai = idx.get(alight.stopId)!
        if (ai <= bi) continue
        specsList.push([walk(from.id, stop.stopId), bus(route.id, bi, ai), walk(alight.stopId, to.id)])
      }
    }
  }

  // One-transfer bus: ride r1 from a board stop to a shared stop, then r2.
  for (const r1 of ROUTES) {
    const idx1 = indexes.get(r1.id)!
    for (const r2 of ROUTES) {
      if (r1.id === r2.id) continue
      const idx2 = indexes.get(r2.id)!
      for (const a of r1.stops) {
        if (!fromSet.has(a.stopId)) continue
        const bi = idx1.get(a.stopId)!
        for (const t of r1.stops) {
          const ti = idx1.get(t.stopId)!
          if (ti <= bi || !idx2.has(t.stopId)) continue
          const t2 = idx2.get(t.stopId)!
          for (const b of r2.stops) {
            if (!toSet.has(b.stopId)) continue
            const ai = idx2.get(b.stopId)!
            if (ai <= t2) continue
            specsList.push([walk(from.id, a.stopId), bus(r1.id, bi, ti), bus(r2.id, t2, ai), walk(b.stopId, to.id)])
          }
        }
      }
    }
  }

  // Bus plus auto for the first stretch: auto to a stop that a route serves.
  for (const route of ROUTES) {
    const idx = indexes.get(route.id)!
    for (const board of route.stops) {
      const d = stopDistanceMeters(from.id, board.stopId)
      if (d < CONFIG.autoMinMeters || d > CONFIG.autoMaxMeters) continue
      const bi = idx.get(board.stopId)!
      for (const alight of route.stops) {
        if (!toSet.has(alight.stopId)) continue
        const ai = idx.get(alight.stopId)!
        if (ai <= bi) continue
        specsList.push([auto(from.id, board.stopId), bus(route.id, bi, ai), walk(alight.stopId, to.id)])
      }
    }
  }

  // Bus plus auto for the last stretch: auto from the alighting stop to the destination.
  for (const route of ROUTES) {
    const idx = indexes.get(route.id)!
    for (const board of route.stops) {
      if (!fromSet.has(board.stopId)) continue
      const bi = idx.get(board.stopId)!
      for (const alight of route.stops) {
        const ai = idx.get(alight.stopId)!
        if (ai <= bi) continue
        const d = stopDistanceMeters(alight.stopId, to.id)
        if (d < CONFIG.autoMinMeters || d > CONFIG.autoMaxMeters) continue
        specsList.push([walk(from.id, board.stopId), bus(route.id, bi, ai), auto(alight.stopId, to.id)])
      }
    }
  }

  // Auto only.
  specsList.push([auto(from.id, to.id)])

  const seen = new Set<string>()
  const built: Journey[] = []
  let serviceFailures = 0
  for (const specs of specsList) {
    const key = specs.map((sp) => (sp.kind === 'bus' ? `bus:${sp.routeId}:${sp.boardIdx}-${sp.alightIdx}` : `${sp.kind}:${sp.fromId}>${sp.toId}`)).join('|')
    if (seen.has(key)) continue
    seen.add(key)
    const { journey } = buildJourney(specs, input, targetMin)
    if (!journey) continue
    if (!journey.serviceOk) {
      serviceFailures++
      continue
    }
    built.push(journey)
  }

  const budget = input.budget && input.budget > 0 ? input.budget : null
  const failures = { budget: 0, walking: 0, service: serviceFailures, total: built.length + serviceFailures }
  const passing: Journey[] = []
  const violations = new Map<Journey, number>()
  for (const j of built) {
    const overBudget = budget !== null && j.totalFare > budget
    const overWalk = j.walkingMeters > input.maxWalk
    if (overBudget) failures.budget++
    if (overWalk) failures.walking++
    if (!overBudget && !overWalk) passing.push(j)
    else {
      const vb = budget !== null && overBudget ? (j.totalFare - budget) / Math.max(1, budget) : 0
      const vw = overWalk ? (j.walkingMeters - input.maxWalk) / Math.max(1, input.maxWalk) : 0
      violations.set(j, vb + vw)
    }
  }

  const ranked = sortJourneys(passing, input.profile, input.priority)
  const options = pickDistinct(ranked, 3)
  if (options.length) return { options, failures, candidateCount: built.length }

  const closest = [...violations.entries()].sort((a, b) => a[1] - b[1])[0]?.[0]
  return { options: [], closest, failures, candidateCount: built.length }
}

export function sortJourneys(list: Journey[], profile: ProfileId, priority: Priority): Journey[] {
  const accessPenalty = (j: Journey) => (j.wheelchair === 'no' ? 3 : j.wheelchair === 'unknown' ? 1 : 0)
  const missingLandmark = (j: Journey) =>
    j.stopIds.filter((id) => {
      const st = stopById.get(id)
      return !st || !st.landmark
    }).length

  const chains: Record<string, (j: Journey) => number[]> = {
    cheapest: (j) => [j.totalFare, j.totalMinutes, j.walkingMeters, j.transfers],
    fastest: (j) => [j.totalMinutes, j.totalFare, j.walkingMeters, j.transfers],
    less_walking: (j) => [j.walkingMeters, j.transfers, j.totalMinutes, j.totalFare],
    fewest_transfers: (j) => [j.transfers, j.walkingMeters, j.totalMinutes, j.totalFare],
    balanced_student: (j) => [j.totalFare, j.totalMinutes, j.walkingMeters, j.transfers],
    balanced_elderly: (j) => [j.walkingMeters, j.transfers, j.totalMinutes, j.totalFare],
    balanced_wheelchair: (j) => [accessPenalty(j), j.transfers, j.walkingMeters, j.totalMinutes, j.totalFare],
    balanced_newcomer: (j) => [j.legsCount, missingLandmark(j), j.totalMinutes, j.totalFare],
    balanced_general: (j) => [j.totalMinutes, j.transfers, j.walkingMeters, j.totalFare],
  }
  const chain = priority === 'balanced' ? chains[`balanced_${profile}`] : chains[priority]
  return [...list].sort((a, b) => {
    const ka = chain(a)
    const kb = chain(b)
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i]
    return a.id.localeCompare(b.id)
  })
}

function pickDistinct(ranked: Journey[], count: number): Journey[] {
  const picked: Journey[] = []
  const seen = new Set<string>()
  for (const j of ranked) {
    if (seen.has(j.id)) continue
    seen.add(j.id)
    picked.push(j)
    if (picked.length >= count) break
  }
  return picked
}

/** Compare the best option with the next one for the "Why this route?" line. */
export function compareJourneys(best: Journey, next: Journey | undefined) {
  if (!next) return null
  return {
    cheaperBy: next.totalFare - best.totalFare,
    fasterBy: next.totalMinutes - best.totalMinutes,
    lessWalkBy: next.walkingMeters - best.walkingMeters,
    fewerTransfersBy: next.transfers - best.transfers,
  }
}
