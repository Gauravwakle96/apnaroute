// Everything the app remembers on this device lives in localStorage under
// `apnaroute.*` keys: settings, saved journeys, recent searches and feedback.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import type { ProfileId } from '../data'
import type { Lang, PlanInput } from './engine'

export const KEYS = {
  settings: 'apnaroute.settings.v1',
  savedJourneys: 'apnaroute.saved-journeys.v1',
  recent: 'apnaroute.recent.v1',
  feedback: 'apnaroute.feedback.v1',
}

export function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage blocked: the session still works in memory */
  }
}

export const uid = () => Math.random().toString(36).slice(2, 10)

export type Settings = {
  lang: Lang
  largeText: boolean
  highContrast: boolean
  defaultProfile: ProfileId
  defaultMaxWalk: number
  defaultBudget: number | null
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'en',
  largeText: false,
  highContrast: false,
  defaultProfile: 'general',
  defaultMaxWalk: 600,
  defaultBudget: null,
}

export type SavedJourney = { id: string; savedAt: string; input: PlanInput; label: string }
export type RecentSearch = { id: string; at: string; input: PlanInput }
export type IssueType = 'no_service' | 'wrong_timetable' | 'wrong_stop_info' | 'access_problem' | 'missing_stop' | 'other'
export type FeedbackReport = {
  id: string
  createdAt: string
  stopId: string
  issue: IssueType
  description: string
  status: 'pending' | 'resolved'
  demo?: boolean
}

type Store = {
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
  resetSettings: () => void
  saved: SavedJourney[]
  addSaved: (j: SavedJourney) => void
  removeSaved: (id: string) => void
  recent: RecentSearch[]
  addRecent: (r: RecentSearch) => void
  clearRecent: () => void
  feedback: FeedbackReport[]
  addFeedback: (f: FeedbackReport) => void
  setFeedbackStatus: (id: string, status: FeedbackReport['status']) => void
  removeFeedback: (id: string) => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(KEYS.settings, {}) }))
  const [saved, setSaved] = useState<SavedJourney[]>(() => read(KEYS.savedJourneys, []))
  const [recent, setRecent] = useState<RecentSearch[]>(() => read(KEYS.recent, []))
  const [feedback, setFeedback] = useState<FeedbackReport[]>(() => {
    const stored = read<FeedbackReport[]>(KEYS.feedback, [])
    return stored.length ? stored : SEED_FEEDBACK
  })

  useEffect(() => write(KEYS.settings, settings), [settings])
  useEffect(() => write(KEYS.savedJourneys, saved), [saved])
  useEffect(() => write(KEYS.recent, recent), [recent])
  useEffect(() => write(KEYS.feedback, feedback), [feedback])

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('large-text', settings.largeText)
    root.classList.toggle('hc', settings.highContrast)
    root.lang = settings.lang === 'en' ? 'en' : settings.lang === 'hi' ? 'hi' : 'mr'
  }, [settings.largeText, settings.highContrast, settings.lang])

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEYS.settings) setSettings({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(KEYS.settings, {}) })
      if (e.key === KEYS.savedJourneys) setSaved(read(KEYS.savedJourneys, []))
      if (e.key === KEYS.recent) setRecent(read(KEYS.recent, []))
      if (e.key === KEYS.feedback) setFeedback(read(KEYS.feedback, []))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const updateSettings = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), [])
  const resetSettings = useCallback(() => setSettings(DEFAULT_SETTINGS), [])
  const addSaved = useCallback((j: SavedJourney) => setSaved((l) => [j, ...l.filter((x) => x.label !== j.label)].slice(0, 12)), [])
  const removeSaved = useCallback((id: string) => setSaved((l) => l.filter((x) => x.id !== id)), [])
  const addRecent = useCallback((r: RecentSearch) => setRecent((l) => [r, ...l].slice(0, 6)), [])
  const clearRecent = useCallback(() => setRecent([]), [])
  const addFeedback = useCallback((f: FeedbackReport) => setFeedback((l) => [f, ...l]), [])
  const setFeedbackStatus = useCallback(
    (id: string, status: FeedbackReport['status']) => setFeedback((l) => l.map((f) => (f.id === id ? { ...f, status } : f))),
    [],
  )
  const removeFeedback = useCallback((id: string) => setFeedback((l) => l.filter((f) => f.id !== id)), [])

  const value = useMemo<Store>(
    () => ({
      settings, updateSettings, resetSettings,
      saved, addSaved, removeSaved,
      recent, addRecent, clearRecent,
      feedback, addFeedback, setFeedbackStatus, removeFeedback,
    }),
    [settings, updateSettings, resetSettings, saved, addSaved, removeSaved, recent, addRecent, clearRecent, feedback, addFeedback, setFeedbackStatus, removeFeedback],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useStore must be used inside StoreProvider')
  return ctx
}

/** A few demo citizen reports so the admin dashboard is not empty on first open. */
const SEED_FEEDBACK: FeedbackReport[] = [
  { id: 'demo-1', createdAt: '2026-12-27T09:10:00.000Z', stopId: 'deolai_chowk', issue: 'no_service', description: 'Bus R2 did not arrive at the scheduled time in the morning. DEMO report.', status: 'pending', demo: true },
  { id: 'demo-2', createdAt: '2026-12-27T17:40:00.000Z', stopId: 'mit_college', issue: 'access_problem', description: 'Footpath near the stop is broken and hard to use with a wheelchair. DEMO report.', status: 'pending', demo: true },
  { id: 'demo-3', createdAt: '2026-12-26T12:05:00.000Z', stopId: 'railway_station', issue: 'wrong_timetable', description: 'Last bus time on the display board is different from the app. DEMO report.', status: 'resolved', demo: true },
  { id: 'demo-4', createdAt: '2026-12-27T18:20:00.000Z', stopId: 'deolai_chowk', issue: 'missing_stop', description: 'No route map or timetable at the stop. DEMO report.', status: 'pending', demo: true },
]
