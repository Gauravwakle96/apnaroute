import { Accessibility, Clock, Footprints, GraduationCap, IndianRupee, Scale, Users } from 'lucide-react'
import { useState } from 'react'

import { stopName } from '../data'
import { postJson } from '../lib/api'
import type { Lang } from '../lib/engine'
import { Button } from './Button'

type CompareBest = {
  id: string
  routeIds: string[]
  totalMinutes: number
  totalFare: number
  walkingMeters: number
  transfers: number
  accessibilityStatus: 'verified' | 'not_accessible' | 'unknown' | 'outdated'
  suitability?: { score: number }
  complexity?: { level: 'simple' | 'moderate' | 'complex' }
  reasons?: string[]
}

type CompareResponse = {
  ok: boolean
  fromId: string
  toId: string
  comparisons: { profile: 'student' | 'elderly' | 'wheelchair' | 'general'; best: CompareBest | null }[]
}

const META = {
  student: { label: 'Student', priority: 'Lowest fare first', Icon: GraduationCap },
  elderly: { label: 'Senior citizen', priority: 'Minimum walking & transfers', Icon: Users },
  wheelchair: { label: 'Wheelchair user', priority: 'Verified access first', Icon: Accessibility },
} as const

function accessLabel(status: CompareBest['accessibilityStatus']) {
  if (status === 'verified') return { text: 'VERIFIED ACCESSIBLE', cls: 'bg-well text-pine border-pine/30' }
  if (status === 'not_accessible') return { text: 'NOT ACCESSIBLE', cls: 'bg-danger-fill text-danger border-danger/30' }
  return { text: 'UNKNOWN / NOT VERIFIED', cls: 'bg-amber/20 text-amber-ink border-amber-ink/25' }
}

/**
 * Interactive "Same destination, different commuters, different best journeys"
 * side-by-side comparison card powered by POST /api/routes/compare.
 */
export function CommuterCompare({
  fromId,
  toId,
  time,
  lang,
}: {
  fromId: string
  toId: string
  time: string
  lang: Lang
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<CompareResponse | null>(null)

  const runCompare = async () => {
    if (fromId === toId) {
      setError('Choose two different places above to compare.')
      return
    }
    setBusy(true)
    setError(null)
    const res = await postJson<CompareResponse>('/api/routes/compare', { fromId, toId, time: time || '08:30' })
    setBusy(false)
    if (res.ok && res.data.comparisons?.length) {
      setData(res.data)
    } else {
      setError('Could not reach /api/routes/compare right now. Ensure the local server is running.')
    }
  }

  const shownProfiles = (['student', 'elderly', 'wheelchair'] as const).map((profile) => ({
    profile,
    meta: META[profile],
    best: data?.comparisons.find((c) => c.profile === profile)?.best ?? null,
  }))

  return (
    <section
      aria-labelledby="compare-h"
      className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="compare-h" className="flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-ink">
            <Scale className="size-5 text-pine" aria-hidden />
            Same destination, 3 commuters
          </h2>
          <p className="mt-1 text-sm text-body">
            Compare <strong className="font-medium text-ink">{stopName(fromId, lang)}</strong> →{' '}
            <strong className="font-medium text-ink">{stopName(toId, lang)}</strong> side-by-side for a Student, Senior citizen, and Wheelchair user.
          </p>
        </div>
        <Button type="button" variant="pine" size="sm" loading={busy} onClick={runCompare} icon={<Scale className="size-4" aria-hidden />}>
          {data ? 'Refresh comparison' : 'Compare 3 commuters'}
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-[var(--radius-sm)] bg-danger-fill px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}

      {data && (
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {shownProfiles.map(({ profile, meta, best }) => {
            const Icon = meta.Icon
            const badge = best ? accessLabel(best.accessibilityStatus) : null
            return (
              <article key={profile} className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-line bg-raise p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      <Icon className="size-4 text-pine" aria-hidden />
                      {meta.label}
                    </h3>
                    <p className="text-xs text-faint">{meta.priority}</p>
                  </div>
                  {best?.suitability && (
                    <span className="rounded-full bg-well px-2.5 py-0.5 text-[11px] font-semibold text-pine">
                      Score {best.suitability.score}/100
                    </span>
                  )}
                </div>

                {best ? (
                  <>
                    <p className="text-sm font-medium text-ink">
                      {best.routeIds.length ? best.routeIds.map((r) => r.toUpperCase()).join(' → ') : 'Auto only'}
                      {best.complexity ? (
                        <span className="ml-2 text-xs font-normal text-faint">· {best.complexity.level}</span>
                      ) : null}
                    </p>
                    <dl className="grid grid-cols-2 gap-2 rounded-[var(--radius-sm)] bg-panel p-2.5 text-xs">
                      <div className="flex items-center gap-1 text-body">
                        <IndianRupee className="size-3.5 text-pine" aria-hidden />
                        <span className="font-semibold text-ink">₹{best.totalFare}</span>
                      </div>
                      <div className="flex items-center gap-1 text-body">
                        <Clock className="size-3.5 text-pine" aria-hidden />
                        <span className="font-semibold text-ink">{best.totalMinutes} min</span>
                      </div>
                      <div className="flex items-center gap-1 text-body">
                        <Footprints className="size-3.5 text-pine" aria-hidden />
                        <span className="font-semibold text-ink">{best.walkingMeters} m</span>
                      </div>
                      <div className="text-body">
                        Transfers: <span className="font-semibold text-ink">{best.transfers}</span>
                      </div>
                    </dl>
                    {badge && (
                      <span className={`inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                        {badge.text}
                      </span>
                    )}
                    {best.reasons && best.reasons.length > 0 && (
                      <p className="text-xs leading-relaxed text-body">{best.reasons[0]}</p>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-faint">No route matches this profile at {time || '08:30'}.</p>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
