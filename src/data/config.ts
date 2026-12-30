// Engine settings and assumptions. Every value here is a demo assumption,
// shown on the Data page so users and judges can see how estimates are built.
import type { Tri } from './stops'

export type ProfileId = 'student' | 'elderly' | 'wheelchair' | 'newcomer' | 'general'
export type Priority = 'balanced' | 'cheapest' | 'fastest' | 'less_walking' | 'fewest_transfers'

export type Profile = {
  id: ProfileId
  defaultMaxWalk: number
  defaultBudget: number | null
  /** Ranking order used when priority is 'balanced'. */
  ranking: string
}

export const PROFILES: Profile[] = [
  { id: 'student', defaultMaxWalk: 1000, defaultBudget: 20, ranking: 'fare, then time, then walking' },
  { id: 'elderly', defaultMaxWalk: 300, defaultBudget: null, ranking: 'walking, then transfers, then time' },
  { id: 'wheelchair', defaultMaxWalk: 100, defaultBudget: null, ranking: 'verified access, then transfers, then walking' },
  { id: 'newcomer', defaultMaxWalk: 500, defaultBudget: null, ranking: 'fewest legs, then landmarks, then time' },
  { id: 'general', defaultMaxWalk: 600, defaultBudget: null, ranking: 'time, then transfers, then walking' },
]

export const profileById = new Map(PROFILES.map((p) => [p.id, p]))

export const CONFIG = {
  /** Straight-line distance is multiplied by this to estimate walking distance. */
  walkFactor: 1.3,
  /** Walking speed in metres per minute (about 4.5 km/h). */
  walkSpeed: 75,
  /** Average wait is half the bus frequency on the route. */
  waitFactor: 0.5,
  /** Bus fare: base fare covers the first included stops. */
  busFareBase: 10,
  busFareIncludedStops: 4,
  busFarePerExtraStop: 2,
  busFareCap: 25,
  /** Auto fare: base fare covers the first 1.5 km, then a per-km charge. */
  autoFareBase: 25,
  autoFareIncludedMeters: 1500,
  autoFarePerKm: 12,
  /** Auto travel speed in metres per minute (about 15 km/h). */
  autoSpeed: 250,
  /** Auto board/alight stops are never claimed accessible: status stays unknown. */
  autoWheelchair: 'unknown' as Tri,
  /** Longest auto first/last stretch the planner will suggest. */
  autoMaxMeters: 6000,
  /** Stops this close to the start or end are not worth an auto leg. */
  autoMinMeters: 350,
  /** A demo service day; real times would use the current date. */
  serviceDay: 'Weekday',
  assumptions: [
    'Walking distance = straight-line distance × 1.3, and walking time at 75 m per minute.',
    'Waiting time before each bus = half the route frequency.',
    'Bus fare = ₹10 for up to 4 stops, + ₹2 per extra stop, capped at ₹25.',
    'Auto fare = ₹25 for the first 1.5 km, + ₹12 per km after that.',
    'Autos are assumed available all day; buses run only between first and last bus.',
    'Autos and walk legs never count as wheelchair accessible unless verified.',
  ],
}
