import { Clock, MapPin, RotateCcw, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'

import { Button, ButtonLink } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { PageHeader } from '../components/PageHeader'
import { stopName } from '../data'
import type { PlanInput } from '../lib/engine'
import { t } from '../lib/i18n'
import { useStore } from '../lib/store'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const timeLabel = (input: PlanInput) => `${input.timeMode === 'arrive' ? 'arrive by' : 'leave at'} ${input.time}`

export function Saved() {
  useDocumentTitle('Saved journeys')
  const { settings, saved, removeSaved, recent, clearRecent } = useStore()
  const navigate = useNavigate()
  const lang = settings.lang

  const replay = (input: PlanInput) => navigate('/', { state: { input } })
  const when = (iso: string) => {
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString()
  }

  return (
    <div className="frame">
      <PageHeader eyebrow={t(lang, 'nav.saved')} lead="Journeys you saved," rest="plus your recent searches on this device" />

      <section aria-labelledby="saved-h" className="border-t border-line px-4 py-8 sm:px-6">
        <h2 id="saved-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
          {t(lang, 'nav.saved')}
        </h2>
        <div className="mt-5">
          {saved.length ? (
            <ul className="grid gap-3 md:grid-cols-2">
              {saved.map((s) => (
                <li key={s.id} className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center rounded-full bg-amber px-2.5 py-1 font-semibold text-ink">{t(lang, `profile.${s.input.profile}`)}</span>
                    <span className="inline-flex items-center rounded-full border border-line-strong px-2.5 py-1 text-body">{timeLabel(s.input)}</span>
                  </div>
                  <p className="flex items-start gap-2 text-base font-medium text-ink">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-pine" aria-hidden />
                    {stopName(s.input.fromId, lang)} → {stopName(s.input.toId, lang)}
                  </p>
                  <p className="text-sm text-body">
                    {t(lang, 'form.maxWalk')}: {s.input.maxWalk} m
                    {s.input.budget !== null ? ` · ${t(lang, 'form.budget')}: ₹${s.input.budget}` : ''}
                  </p>
                  <p className="text-xs text-faint">Saved {when(s.savedAt)}</p>
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Button size="sm" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => replay(s.input)}>
                      Plan again
                    </Button>
                    <Button size="sm" variant="outline" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => removeSaved(s.id)}>
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No saved journeys yet"
              body="Find a journey in the planner, then press Save journey to keep it here on this device."
              action={
                <ButtonLink to="/" mark className="min-w-[170px]">
                  {t(lang, 'nav.plan')}
                </ButtonLink>
              }
            />
          )}
        </div>
      </section>

      <section aria-labelledby="recent-h" className="border-t border-line px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="recent-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Recent searches
          </h2>
          {recent.length > 0 && (
            <Button variant="ghost" size="sm" onClick={clearRecent}>
              Clear recent
            </Button>
          )}
        </div>
        <div className="mt-5">
          {recent.length ? (
            <ul className="flex flex-col gap-2">
              {recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-line bg-panel px-4 py-3">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-body">
                    <MapPin className="size-4 shrink-0 text-pine" aria-hidden />
                    <span className="font-medium text-ink">
                      {stopName(r.input.fromId, lang)} → {stopName(r.input.toId, lang)}
                    </span>
                    <span className="text-faint">{t(lang, `profile.${r.input.profile}`)}</span>
                    <span className="inline-flex items-center gap-1 text-faint">
                      <Clock className="size-3.5" aria-hidden />
                      {timeLabel(r.input)} · {r.input.maxWalk} m
                    </span>
                  </span>
                  <Button size="sm" variant="outline" onClick={() => replay(r.input)}>
                    Plan again
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-faint">Your last searches appear here. They never leave this browser.</p>
          )}
        </div>
      </section>
    </div>
  )
}
