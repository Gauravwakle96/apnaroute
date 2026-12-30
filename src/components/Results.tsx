import { Accessibility, AlertTriangle, Bookmark, Clock, Copy, Footprints, IndianRupee, Info, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useState } from 'react'

import { CONFIG, routeById, stopName } from '../data'
import { compareJourneys, fmtMin, type Journey, type Lang, type PlanInput, type PlanResult } from '../lib/engine'
import { t } from '../lib/i18n'
import { postJson } from '../lib/api'
import { useStore, uid, type SavedJourney } from '../lib/store'
import { isSpeechOutputSupported, speakText, stopSpeaking } from '../lib/voice'
import { templateExplain, type ExplainData } from '../shared/nlparse'
import { Button } from './Button'
import { JourneyMap } from './JourneyMap'
import { LiveJourneyTracker } from './LiveJourneyTracker'
import { useToast } from './Toast'

const routeLabel = (id: string) => id.toUpperCase()

function whyItems(best: Journey, next: Journey | undefined, lang: Lang, optionsCount: number, isFirst: boolean): string[] {
  const c = compareJourneys(best, next)
  const items: string[] = []
  if (c) {
    if (c.cheaperBy > 0) items.push(t(lang, 'why.cheaper', { n: c.cheaperBy }))
    if (c.fasterBy > 0) items.push(t(lang, 'why.faster', { n: c.fasterBy }))
    if (c.lessWalkBy > 0) items.push(t(lang, 'why.lessWalk', { n: c.lessWalkBy }))
    if (c.fewerTransfersBy > 0) items.push(t(lang, 'why.fewerTransfers', { n: c.fewerTransfersBy }))
  }
  if (best.wheelchair === 'yes') items.push(t(lang, 'why.verified'))
  if (!items.length) items.push(t(lang, optionsCount <= 1 ? 'why.only' : isFirst ? 'why.bestFor' : 'why.fits'))
  return items
}

function buildSteps(j: Journey, lang: Lang, input: PlanInput): string[] {
  const steps: string[] = [t(lang, 'leg.startAt', { time: fmtMin(j.departMin), stop: stopName(input.fromId, lang) })]
  for (const leg of j.legs) {
    if (leg.mode === 'walk') {
      steps.push(t(lang, 'leg.walk', { m: leg.meters, stop: stopName(leg.toId, lang) }))
    } else if (leg.mode === 'auto') {
      steps.push(t(lang, 'leg.auto', { from: stopName(leg.fromId, lang), to: stopName(leg.toId, lang), min: leg.minutes, fare: leg.fare }))
    } else {
      const route = routeById.get(leg.routeId)
      const wait = Math.round((route?.frequencyMin ?? 0) * CONFIG.waitFactor)
      if (wait > 0) steps.push(t(lang, 'leg.wait', { min: wait }))
      steps.push(t(lang, 'leg.bus', { route: routeLabel(leg.routeId), from: stopName(leg.boardId, lang), to: stopName(leg.alightId, lang), min: leg.minutes, fare: leg.fare }))
    }
  }
  steps.push(t(lang, 'leg.arriveAt', { time: fmtMin(j.arriveMin), stop: stopName(input.toId, lang) }))
  return steps
}

function AccessBadge({ status, lang }: { status: Journey['wheelchair']; lang: Lang }) {
  const cls =
    status === 'yes'
      ? 'border-pine/35 bg-well text-pine'
      : status === 'no'
        ? 'border-danger/40 bg-danger-fill text-danger'
        : 'border-line-strong bg-raise text-body'
  const label = status === 'yes' ? t(lang, 'results.accessYes') : status === 'no' ? t(lang, 'results.accessNo') : t(lang, 'results.accessUnknown')
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${cls}`}>
      <Accessibility className="size-3.5" aria-hidden />
      {label}
    </span>
  )
}

function JourneyCard({
  j,
  index,
  isBest,
  isClosest,
  isSelected,
  onSelect,
  lang,
  input,
  next,
  optionsCount,
}: {
  j: Journey
  index: number
  isBest: boolean
  isClosest?: boolean
  isSelected: boolean
  onSelect: () => void
  lang: Lang
  input: PlanInput
  next?: Journey
  optionsCount: number
}) {
  const toast = useToast()
  const { addSaved, saved } = useStore()
  const [speaking, setSpeaking] = useState(false)
  const steps = buildSteps(j, lang, input)
  const reasons = whyItems(j, next, lang, optionsCount, index === 0)
  const savedLabel = `${stopName(input.fromId, lang)} → ${stopName(input.toId, lang)} · ${j.id}`
  const isSaved = saved.some((s) => s.label === savedLabel)

  const save = () => {
    if (isSaved) return
    const item: SavedJourney = { id: uid(), savedAt: new Date().toISOString(), input, label: savedLabel }
    addSaved(item)
    toast(t(lang, 'results.saved'))
  }
  const copy = async () => {
    const lines = [
      `ApnaRoute: ${stopName(input.fromId, lang)} → ${stopName(input.toId, lang)}`,
      `${fmtMin(j.departMin)}–${fmtMin(j.arriveMin)} (${j.totalMinutes} min) · ₹${j.totalFare} · ${j.walkingMeters} m walk · ${j.transfers} transfer(s)`,
      ...steps,
      'Demo data. Confirm timings locally.',
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast(t(lang, 'results.copied'))
    } catch {
      toast(t(lang, 'results.copied'))
    }
  }

  return (
    <article className={`flex flex-col gap-4 rounded-[var(--radius-lg)] border bg-panel p-5 shadow-card sm:p-6 ${isSelected ? 'border-pine' : 'border-line'}`}>
      <div className="flex flex-wrap items-center gap-2">
        {isBest && !isClosest && (
          <span className="inline-flex items-center rounded-full bg-amber px-3 py-1 text-xs font-semibold text-ink">{t(lang, 'results.recommended')}</span>
        )}
        <span className="inline-flex items-center rounded-full border border-amber-ink/25 bg-amber/20 px-2.5 py-1 text-xs font-medium text-amber-ink">{t(lang, 'results.demo')}</span>
        <span className="inline-flex items-center rounded-full border border-line-strong px-2.5 py-1 text-xs text-body">{t(lang, 'results.estimated')}</span>
        <AccessBadge status={j.wheelchair} lang={lang} />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold tracking-[-0.02em] text-ink">
            {isClosest ? t(lang, 'results.closest') : index === 0 ? t(lang, 'results.best') : `${t(lang, 'results.option')} ${index + 1}`}
          </h3>
          <p className="mt-1 text-sm text-body">
            {j.routeIds.length ? j.routeIds.map(routeLabel).join(' → ') : 'Auto'} · {j.transfers === 0 && j.routeIds.length === 1 ? t(lang, 'results.direct') : `${j.transfers} ${t(lang, 'results.transfers')}`}
          </p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold tracking-[-0.02em] text-ink">
            {fmtMin(j.departMin)} <span aria-hidden>→</span> {fmtMin(j.arriveMin)}
          </p>
          <p className="text-sm text-body">
            <Clock className="mr-1 inline size-4" aria-hidden />
            {j.totalMinutes} {t(lang, 'results.min')}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 rounded-[var(--radius-md)] bg-well p-4 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-faint">{t(lang, 'results.fare')}</dt>
          <dd className="mt-0.5 flex items-center gap-1 text-base font-semibold text-ink">
            <IndianRupee className="size-4" aria-hidden />
            {j.totalFare}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-faint">{t(lang, 'results.walk')}</dt>
          <dd className="mt-0.5 text-base font-semibold text-ink">{j.walkingMeters} m</dd>
        </div>
        <div>
          <dt className="text-xs text-faint">{t(lang, 'results.transfers')}</dt>
          <dd className="mt-0.5 text-base font-semibold text-ink">{j.transfers}</dd>
        </div>
        <div>
          <dt className="text-xs text-faint">{t(lang, 'results.wait')}</dt>
          <dd className="mt-0.5 text-base font-semibold text-ink">
            {j.waitMinutes} {t(lang, 'results.min')}
          </dd>
        </div>
      </dl>

      <div className="rounded-[var(--radius-md)] border-l-4 border-amber bg-raise p-3.5 text-sm leading-relaxed text-body">
        <p className="font-medium text-ink">{t(lang, 'results.why')}</p>
        <ul className="mt-1 list-disc pl-5">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>

      {(j.wheelchair === 'unknown' || j.wheelchair === 'no') && (
        <p className={`flex items-start gap-2 rounded-[var(--radius-md)] p-3.5 text-sm leading-relaxed ${j.wheelchair === 'no' ? 'bg-danger-fill text-danger' : 'bg-well text-body'}`}>
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t(lang, j.wheelchair === 'no' ? 'results.accessWarnNo' : 'results.accessWarnUnknown')}
        </p>
      )}

      <div>
        <h4 className="text-sm font-medium text-ink">{t(lang, 'results.steps')}</h4>
        <ol className="mt-2 flex flex-col gap-2 text-sm text-body">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span className="round mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-pine text-[11px] font-semibold text-white">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant={isSelected ? 'pine' : 'outline'} size="sm" icon={<Footprints className="size-4" aria-hidden />} onClick={onSelect} aria-pressed={isSelected}>
          Map
        </Button>
        <Button variant="outline" size="sm" icon={<Bookmark className={`size-4 ${isSaved ? 'fill-pine text-pine' : ''}`} aria-hidden />} onClick={save} disabled={isSaved}>
          {isSaved ? t(lang, 'results.saved') : t(lang, 'results.save')}
        </Button>
        <Button variant="ghost" size="sm" icon={<Copy className="size-4" aria-hidden />} onClick={copy}>
          {t(lang, 'results.share')}
        </Button>
        {isSpeechOutputSupported() && (
          <Button
            variant="ghost"
            size="sm"
            icon={speaking ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
            aria-pressed={speaking}
            onClick={() => {
              if (speaking) {
                stopSpeaking()
                setSpeaking(false)
                return
              }
              const ok = speakText(steps.join('. '), lang)
              setSpeaking(ok)
            }}
          >
            {speaking ? 'Stop audio' : 'Listen'}
          </Button>
        )}
      </div>

      {j.legs.some((l) => l.mode === 'auto') && <p className="text-xs text-faint">{t(lang, 'results.autoNote')}</p>}
    </article>
  )
}

function ExplainBox({ data, lang, fallback }: { data: ExplainData; lang: Lang; fallback: string }) {
  const [state, setState] = useState<{ text: string; source: 'gemini' | 'template' }>({ text: fallback, source: 'template' })
  const key = JSON.stringify({ data, lang })

  useEffect(() => {
    let live = true
    setState({ text: fallback, source: 'template' })
    postJson<{ source: 'gemini' | 'template'; text: string }>('/api/explain', { data, lang }).then((res) => {
      if (!live || !res.ok || !res.data.text) return
      setState({ text: res.data.text, source: res.data.source === 'gemini' ? 'gemini' : 'template' })
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <div className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 text-sm leading-relaxed text-body shadow-card">
      <p className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-faint">
        <Info className="size-4 text-pine" aria-hidden />
        {t(lang, state.source === 'gemini' ? 'results.explainBy' : 'results.explainTemplate')}
      </p>
      <p>{state.text}</p>
    </div>
  )
}

export function Results({ result, input }: { result: PlanResult; input: PlanInput }) {
  const { settings } = useStore()
  const lang = settings.lang
  const [selected, setSelected] = useState(0)

  const options = result.options
  const shown = options.length ? options : result.closest ? [result.closest] : []
  const best = shown[0]
  const next = shown[1]
  const isClosest = !options.length && Boolean(result.closest)

  useEffect(() => setSelected(0), [input, result])

  if (!shown.length) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-line bg-panel p-6 shadow-card">
        <h2 className="text-xl font-semibold tracking-[-0.02em] text-ink">{t(lang, 'results.none')}</h2>
        <p className="mt-2 text-sm text-body">
          {t(lang, 'results.failService', { n: result.failures.service })}. {t(lang, 'hero.lead')}
        </p>
      </div>
    )
  }

  const toExplain = (j: Journey) => ({
    minutes: j.totalMinutes,
    fare: j.totalFare,
    walking: j.walkingMeters,
    transfers: j.transfers,
    depart: fmtMin(j.departMin),
    arrive: fmtMin(j.arriveMin),
    wheelchair: j.wheelchair,
    demo: j.dataType !== 'real',
  })
  const explainData: ExplainData = {
    profile: input.profile,
    fromName: stopName(input.fromId, lang),
    toName: stopName(input.toId, lang),
    best: toExplain(best),
    next: next ? toExplain(next) : undefined,
    budget: input.budget,
    maxWalk: input.maxWalk,
    closest: isClosest ? toExplain(best) : undefined,
    failureReasons: isClosest
      ? { budget: input.budget !== null && input.budget > 0 && best.totalFare > input.budget, walking: best.walkingMeters > input.maxWalk }
      : undefined,
  }
  const explainText = templateExplain(lang, explainData)
  const selectedJourney = shown[Math.min(selected, shown.length - 1)]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="display text-2xl sm:text-3xl text-ink">{t(lang, 'results.title')}</h2>
        <p className="text-sm text-faint" aria-live="polite">
          {options.length
            ? t(lang, 'results.showing', { n: options.length, m: result.candidateCount })
            : `${t(lang, 'results.subtitle')} · ${stopName(input.fromId, lang)} → ${stopName(input.toId, lang)}`}
        </p>
      </div>

      {isClosest && (
        <div className="rounded-[var(--radius-lg)] border border-amber-ink/25 bg-amber/15 p-5 text-sm leading-relaxed text-body">
          <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
            <AlertTriangle className="size-5 text-amber-ink" aria-hidden />
            {t(lang, 'results.failTitle')}
          </h3>
          <ul className="mt-2 list-disc pl-5">
            {result.failures.budget > 0 && <li>{t(lang, 'results.failBudget', { n: result.failures.budget })}</li>}
            {result.failures.walking > 0 && <li>{t(lang, 'results.failWalk', { n: result.failures.walking })}</li>}
            {result.failures.service > 0 && <li>{t(lang, 'results.failService', { n: result.failures.service })}</li>}
          </ul>
          <p className="mt-2">{t(lang, 'results.closest')}</p>
        </div>
      )}

      <ExplainBox data={explainData} lang={lang} fallback={explainText} />

      <div className="grid gap-4">
        {shown.map((j, i) => (
          <JourneyCard
            key={j.id}
            j={j}
            index={i}
            isBest={i === 0}
            isClosest={isClosest}
            isSelected={i === selected}
            onSelect={() => setSelected(i)}
            lang={lang}
            input={input}
            next={shown[i + 1]}
            optionsCount={shown.length}
          />
        ))}
      </div>

      <div className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card">
        <h3 className="mb-3 text-sm font-medium text-ink">
          {t(lang, 'results.map')} · {stopName(input.fromId, lang)} → {stopName(input.toId, lang)}
          {selectedJourney ? ` · ${selectedJourney.totalMinutes} ${t(lang, 'results.min')}` : ''}
        </h3>
        {selectedJourney && <JourneyMap journey={selectedJourney} lang={lang} fromId={input.fromId} toId={input.toId} />}
      </div>

      {selectedJourney && <LiveJourneyTracker journey={selectedJourney} input={input} lang={lang} />}
    </div>
  )
}
