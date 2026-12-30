import { ArrowRightLeft, Mic, MicOff, Search, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router'

import { Button } from '../components/Button'
import { CommuterCompare } from '../components/CommuterCompare'
import { Field, Input, Select } from '../components/Field'
import { Mark } from '../components/Logo'
import { Results } from '../components/Results'
import { Segmented } from '../components/Segmented'
import { BRAND, PROFILES, STOPS, profileById, stopName } from '../data'
import type { Priority, ProfileId } from '../data'
import { postJson } from '../lib/api'
import { nowHHMM, planJourneys, type Lang, type PlanInput, type PlanResult, type TimeMode } from '../lib/engine'
import { t } from '../lib/i18n'
import { uid, useStore } from '../lib/store'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { isVoiceInputSupported, listenOnce } from '../lib/voice'
import { parseNaturalRequest, type ParsedRequest } from '../shared/nlparse'

const PROFILE_KEYS: Record<ProfileId, string> = {
  student: 'profile.student',
  elderly: 'profile.elderly',
  wheelchair: 'profile.wheelchair',
  newcomer: 'profile.newcomer',
  general: 'profile.general',
}

function PlaceSelect({ label, value, onChange, lang }: { label: string; value: string; onChange: (v: string) => void; lang: Lang }) {
  return (
    <Field label={label} className="min-w-0">
      {(p) => (
        <Select {...p} value={value} onChange={(e) => onChange(e.target.value)}>
          {STOPS.map((s) => (
            <option key={s.id} value={s.id}>
              {lang === 'en' ? s.name : s.nameHi}
            </option>
          ))}
        </Select>
      )}
    </Field>
  )
}

export function Planner() {
  useDocumentTitle('Plan your journey')
  const { settings, addRecent } = useStore()
  const lang = settings.lang

  const initialProfile = profileById.get(settings.defaultProfile) ?? profileById.get('general')!
  const [fromId, setFromId] = useState('railway_station')
  const [toId, setToId] = useState('mit_college')
  const [timeMode, setTimeMode] = useState<TimeMode>('leave')
  const [time, setTime] = useState(nowHHMM())
  const [profile, setProfile] = useState<ProfileId>(initialProfile.id)
  const [priority, setPriority] = useState<Priority>('balanced')
  const [budget, setBudget] = useState(settings.defaultBudget !== null ? String(settings.defaultBudget) : '')
  const [maxWalk, setMaxWalk] = useState(String(settings.defaultMaxWalk))
  const [error, setError] = useState<string | null>(null)
  const [plan, setPlan] = useState<PlanResult | null>(null)
  const [lastInput, setLastInput] = useState<PlanInput | null>(null)
  const [nlText, setNlText] = useState('')
  const [nlBusy, setNlBusy] = useState(false)
  const [nlNote, setNlNote] = useState<{ source: 'gemini' | 'fallback' | 'ask'; text: string } | null>(null)
  const [listening, setListening] = useState(false)
  const stopListenRef = useRef<(() => void) | null>(null)
  const resultsRef = useRef<HTMLDivElement>(null)
  const location = useLocation()

  // Apply accessibility default preferences once they change on the Accessibility page.
  useEffect(() => {
    setProfile(settings.defaultProfile)
    setMaxWalk(String(settings.defaultMaxWalk))
    setBudget(settings.defaultBudget !== null ? String(settings.defaultBudget) : '')
  }, [settings.defaultProfile, settings.defaultMaxWalk, settings.defaultBudget])

  const pickProfile = (p: ProfileId) => {
    setProfile(p)
    const def = profileById.get(p)
    if (!def) return
    setMaxWalk(String(def.defaultMaxWalk))
    setBudget(def.defaultBudget !== null ? String(def.defaultBudget) : '')
  }

  const runPlan = (input: PlanInput) => {
    const res = planJourneys(input)
    setPlan(res)
    setLastInput(input)
    addRecent({ id: uid(), at: new Date().toISOString(), input })
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  // Replay a saved journey or a recent search sent from the Saved page.
  useEffect(() => {
    const inp = (location.state as { input?: PlanInput } | null)?.input
    if (!inp) return
    setFromId(inp.fromId)
    setToId(inp.toId)
    setTime(inp.time)
    setTimeMode(inp.timeMode)
    setProfile(inp.profile)
    setPriority(inp.priority)
    setBudget(inp.budget !== null ? String(inp.budget) : '')
    setMaxWalk(String(inp.maxWalk))
    runPlan(inp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (fromId === toId) {
      setError(t(lang, 'form.noSame'))
      return
    }
    const walkNum = Number(maxWalk)
    if (!Number.isFinite(walkNum) || walkNum < 0) {
      setError(t(lang, 'form.maxWalk'))
      return
    }
    const budgetNum = budget.trim() === '' ? null : Number(budget)
    if (budgetNum !== null && (!Number.isFinite(budgetNum) || budgetNum <= 0)) {
      setError(t(lang, 'form.budget'))
      return
    }
    setError(null)
    runPlan({ fromId, toId, time: time || nowHHMM(), timeMode, profile, priority, budget: budgetNum, maxWalk: Math.round(walkNum) })
  }

  const applyParsed = (parsed: ParsedRequest): { from: string; to: string } => {
    const nextFrom = parsed.fromId ?? fromId
    const nextTo = parsed.toId ?? toId
    const nextProfile = parsed.profile ?? profile
    const def = profileById.get(nextProfile)
    setFromId(nextFrom)
    setToId(nextTo)
    if (parsed.time) setTime(parsed.time)
    if (parsed.timeMode) setTimeMode(parsed.timeMode)
    if (parsed.profile) setProfile(parsed.profile)
    if (parsed.priority) setPriority(parsed.priority)
    if (parsed.maxWalk !== undefined) setMaxWalk(String(parsed.maxWalk))
    else if (parsed.profile && def) setMaxWalk(String(def.defaultMaxWalk))
    if (parsed.budget !== undefined) setBudget(parsed.budget !== null ? String(parsed.budget) : '')
    return { from: nextFrom, to: nextTo }
  }

  const handleNatural = async (e: FormEvent) => {
    e.preventDefault()
    if (!nlText.trim()) return
    setError(null)
    setNlBusy(true)
    setNlNote(null)
    let source: 'gemini' | 'fallback' = 'fallback'
    let parsed: ParsedRequest = {}
    let missing: ('from' | 'to')[] = []
    const res = await postJson<{ source: 'gemini' | 'fallback'; parsed: ParsedRequest; missing: ('from' | 'to')[] }>('/api/parse', {
      text: nlText,
      lang,
    })
    if (res.ok) {
      source = res.data.source
      parsed = res.data.parsed
      missing = res.data.missing
    } else {
      const local = parseNaturalRequest(nlText)
      parsed = local.parsed
      missing = local.missing
    }
    const { from, to } = applyParsed(parsed)
    setNlBusy(false)
    if (from === to || missing.length) {
      const asks = [
        missing.includes('from') ? t(lang, 'assistant.askFrom') : '',
        missing.includes('to') ? t(lang, 'assistant.askTo') : '',
      ].filter(Boolean)
      setNlNote({ source, text: `${t(lang, source === 'gemini' ? 'assistant.source.gemini' : 'assistant.source.fallback')}. ${asks.join(' ') || t(lang, 'form.noSame')}` })
      return
    }
    const walkNum = parsed.maxWalk ?? Number(maxWalk)
    const budgetNum = parsed.budget !== undefined ? parsed.budget : budget.trim() === '' ? null : Number(budget)
    const input: PlanInput = {
      fromId: from,
      toId: to,
      time: parsed.time ?? (time || nowHHMM()),
      timeMode: parsed.timeMode ?? timeMode,
      profile: parsed.profile ?? profile,
      priority: parsed.priority ?? priority,
      budget: budgetNum,
      maxWalk: Math.round(Number.isFinite(walkNum) ? walkNum : 600),
    }
    setNlNote({ source, text: t(lang, source === 'gemini' ? 'assistant.source.gemini' : 'assistant.source.fallback') })
    runPlan(input)
  }

  const swap = () => {
    setFromId(toId)
    setToId(fromId)
  }

  const examples = [t(lang, 'assistant.ex1'), t(lang, 'assistant.ex2'), t(lang, 'assistant.ex3')]

  return (
    <div className="frame">
      {/* Hero */}
      <section className="px-4 pt-10 pb-8 sm:px-6 sm:pt-14 sm:pb-10">
        <p className="flex items-center gap-2 text-sm text-pine">
          <Mark className="size-[18px]" />
          {t(lang, 'hero.badge')}
        </p>
        <h1 className="display mt-4 max-w-[22ch] animate-rise text-3xl sm:text-5xl">
          <span className="text-ink">{BRAND.name}.</span> <span className="text-mist">{t(lang, 'hero.title')}</span>
        </h1>
        <p className="mt-5 max-w-[62ch] text-base leading-relaxed text-body sm:text-lg">{t(lang, 'hero.lead')}</p>
        <p className="mt-4 text-sm font-medium text-pine">{BRAND.tagline}</p>
      </section>

      {/* Demo data banner */}
      <div className="border-y border-amber-ink/20 bg-amber/20 px-4 py-3 text-sm text-amber-ink sm:px-6" role="note">
        {t(lang, 'common.demoBanner')}
      </div>

      <div className="grid gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-[1.15fr_1fr]">
        {/* Natural-language assistant */}
        <section aria-labelledby="assistant-h" className="flex flex-col rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card sm:p-6">
          <h2 id="assistant-h" className="flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-ink">
            <Sparkles className="size-5 text-pine" aria-hidden />
            {t(lang, 'assistant.title')}
          </h2>
          <form onSubmit={handleNatural} className="mt-3 flex flex-1 flex-col gap-3">
            <label htmlFor="nl-request" className="sr-only">
              {t(lang, 'assistant.title')}
            </label>
            <textarea
              id="nl-request"
              value={nlText}
              onChange={(e) => setNlText(e.target.value)}
              rows={4}
              maxLength={500}
              placeholder={t(lang, 'assistant.placeholder')}
              className="min-h-28 w-full rounded-[var(--radius-md)] border border-line-strong bg-panel px-3.5 py-3 text-base leading-relaxed text-ink placeholder:text-faint focus:border-pine focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" icon={<Sparkles className="size-4" aria-hidden />} loading={nlBusy} disabled={!nlText.trim()}>
                {nlBusy ? t(lang, 'assistant.thinking') : t(lang, 'assistant.button')}
              </Button>
              {isVoiceInputSupported() && (
                <Button
                  type="button"
                  variant={listening ? 'pine' : 'outline'}
                  size="sm"
                  icon={listening ? <MicOff className="size-4" aria-hidden /> : <Mic className="size-4" aria-hidden />}
                  aria-pressed={listening}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                  onClick={() => {
                    if (listening) {
                      stopListenRef.current?.()
                      setListening(false)
                      return
                    }
                    setListening(true)
                    stopListenRef.current = listenOnce(
                      lang,
                      (spoken) => setNlText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken)),
                      (err) => setNlNote({ source: 'ask', text: `Voice input unavailable: ${err}` }),
                      () => setListening(false),
                    )
                  }}
                >
                  {listening ? 'Stop' : 'Speak'}
                </Button>
              )}
              {settings.lang !== 'en' && (
                <span className="text-xs text-faint">{t(lang, 'assistant.source.fallback')}</span>
              )}
            </div>
          </form>
          <div className="mt-3">
            <p className="text-xs font-medium text-faint">{t(lang, 'assistant.examples')}</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setNlText(ex)}
                  className="rounded-full border border-line-strong bg-panel px-3 py-1.5 text-left text-xs text-body transition-colors hov:border-pine hov:bg-well hov:text-ink"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
          {nlNote && (
            <p
              role="status"
              className={`mt-3 rounded-[var(--radius-md)] border p-3 text-sm leading-relaxed ${nlNote.source === 'ask' ? 'border-amber-ink/30 bg-amber/20 text-amber-ink' : 'border-pine/25 bg-well text-body'}`}
            >
              {nlNote.text}
            </p>
          )}
          <p className="mt-4 text-xs leading-relaxed text-faint">
            Gemini only reads your words into the form fields. ApnaRoute’s route engine calculates every route, fare, time and accessibility label. If Gemini is off or slow, the built-in parser and the form still work.
          </p>
        </section>

        {/* Journey form */}
        <section aria-labelledby="form-h" className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card sm:p-6">
          <h2 id="form-h" className="text-lg font-semibold tracking-[-0.02em] text-ink">
            {t(lang, 'form.title')}
          </h2>
          <form onSubmit={submit} className="mt-4 flex flex-col gap-4" noValidate>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
              <PlaceSelect label={t(lang, 'form.from')} value={fromId} onChange={setFromId} lang={lang} />
              <button
                type="button"
                onClick={swap}
                aria-label={t(lang, 'form.swap')}
                className="round mb-0.5 hidden size-11 items-center justify-center rounded-full border border-line-strong text-ink transition-colors hov:bg-well sm:inline-flex"
              >
                <ArrowRightLeft className="size-4" aria-hidden />
              </button>
              <PlaceSelect label={t(lang, 'form.to')} value={toId} onChange={setToId} lang={lang} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t(lang, 'form.timeMode')}>
                {(p) => (
                  <div id={p.id}>
                    <Segmented
                      label={t(lang, 'form.timeMode')}
                      value={timeMode}
                      onChange={setTimeMode}
                      options={[
                        { id: 'leave', label: t(lang, 'form.leave') },
                        { id: 'arrive', label: t(lang, 'form.arrive') },
                      ]}
                    />
                  </div>
                )}
              </Field>
              <Field label={timeMode === 'leave' ? t(lang, 'form.leave') : t(lang, 'form.arrive')} hint={t(lang, 'form.date')}>
                {(p) => <Input {...p} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}
              </Field>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium text-ink">{t(lang, 'form.profile')}</legend>
              <div role="radiogroup" aria-label={t(lang, 'form.profile')} className="grid gap-2 sm:grid-cols-2">
                {PROFILES.map((pr) => {
                  const on = profile === pr.id
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => pickProfile(pr.id)}
                      className={`flex flex-col items-start gap-0.5 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-left transition-colors ${on ? 'border-pine bg-well' : 'border-line-strong bg-panel hov:bg-raise'}`}
                    >
                      <span className="text-sm font-medium text-ink">{t(lang, PROFILE_KEYS[pr.id])}</span>
                      <span className="text-xs leading-snug text-faint">{t(lang, `${PROFILE_KEYS[pr.id]}.hint`)}</span>
                    </button>
                  )
                })}
              </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={t(lang, 'form.budget')} hint={t(lang, 'form.budgetHint')}>
                {(p) => <Input {...p} type="number" inputMode="numeric" min={0} step={5} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="Any" />}
              </Field>
              <Field label={t(lang, 'form.maxWalk')}>
                {(p) => <Input {...p} type="number" inputMode="numeric" min={0} step={50} value={maxWalk} onChange={(e) => setMaxWalk(e.target.value)} />}
              </Field>
              <Field label={t(lang, 'form.priority')}>
                {(p) => (
                  <Select {...p} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                    {(['balanced', 'cheapest', 'fastest', 'less_walking', 'fewest_transfers'] as Priority[]).map((pr) => (
                      <option key={pr} value={pr}>
                        {t(lang, `priority.${pr}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>

            {error && (
              <p role="alert" className="rounded-[var(--radius-md)] border border-danger/40 bg-danger-fill px-3.5 py-2.5 text-sm text-danger">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="lg" icon={<Search className="size-4" aria-hidden />} className="min-w-[190px]">
                {t(lang, 'form.find')}
              </Button>
              <span className="text-xs text-faint">{t(lang, 'form.date')}</span>
            </div>
          </form>
        </section>
      </div>

      {/* Results */}
      <section ref={resultsRef} aria-label={t(lang, 'results.title')} className="scroll-mt-20 px-4 pb-14 sm:px-6">
        {plan && lastInput ? (
          <Results result={plan} input={lastInput} />
        ) : (
          <div className="rounded-[var(--radius-lg)] border border-dashed border-line-strong bg-panel/60 px-6 py-10 text-center">
            <p className="mx-auto max-w-[56ch] text-sm leading-relaxed text-body">
              Fill the form or ask in your own words above. Try a trip from {stopName('railway_station', lang)} to {stopName('mit_college', lang)} as a Student, then a Wheelchair user, and compare the results.
            </p>
          </div>
        )}
      </section>
      <section className="px-4 pb-10 sm:px-6">
        <CommuterCompare fromId={fromId} toId={toId} time={time} lang={lang} />
      </section>
    </div>
  )
}
