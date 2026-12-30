import { Check, RefreshCw, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { PageHeader } from '../components/PageHeader'
import { ROUTES, STOPS, stopName } from '../data'
import { useStore } from '../lib/store'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { ISSUES } from './Feedback'

type DataQuality = {
  checkedAt: string
  summary: {
    stops: number
    routes: number
    duplicateStops: number
    missingCoordinates: number
    unknownWheelchairStops: number
    unknownWheelchairRoutes: number
    invalidRouteStops: number
    nonMonotonicRoutes: number
  }
}
type AnalyticsSummary = {
  routeSearches: number
  aiChatRequests: number
  functionCalls: number
  aiErrors: number
  aiRetries: number
  fallbackUsed: number
  replans: number
  rateLimited: number
  privacyNote: string
}
type AuditEntry = { id: string; action: string; target: string; note?: string; at: string }

function Bar({ label, value, max, tone = 'pine' }: { label: string; value: number; max: number; tone?: 'pine' | 'amber' }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-body">{label}</span>
        <span className="font-medium text-ink">{value}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-well" aria-hidden>
        <div className={`h-full rounded-full ${tone === 'amber' ? 'bg-amber' : 'bg-pine'}`} style={{ width: `${pct}%` }} />
      </div>
    </li>
  )
}

export function Admin() {
  useDocumentTitle('Admin')
  const { settings, feedback, setFeedbackStatus, removeFeedback } = useStore()
  const lang = settings.lang
  const [quality, setQuality] = useState<DataQuality | null>(null)
  const [stats, setStats] = useState<AnalyticsSummary | null>(null)
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [apiLoading, setApiLoading] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)

  const loadBackend = useCallback(async () => {
    setApiLoading(true)
    setApiError(null)
    try {
      const [qRes, aRes, auRes] = await Promise.all([
        fetch('/api/admin/data-quality'),
        fetch('/api/analytics/summary'),
        fetch('/api/admin/audit'),
      ])
      if (qRes.ok) setQuality((await qRes.json()) as DataQuality)
      if (aRes.ok) setStats((await aRes.json()) as AnalyticsSummary)
      if (auRes.ok) {
        const data = (await auRes.json()) as { entries?: AuditEntry[] }
        setAudit(data.entries ?? [])
      }
      if (!qRes.ok && !aRes.ok) setApiError('Backend admin APIs unavailable right now.')
    } catch {
      setApiError('Offline or worker API not reachable.')
    } finally {
      setApiLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadBackend()
  }, [loadBackend])

  const total = feedback.length
  const pending = feedback.filter((f) => f.status === 'pending').length
  const resolved = total - pending

  const byIssue = ISSUES.map((i) => ({ ...i, count: feedback.filter((f) => f.issue === i.id).length })).sort((a, b) => b.count - a.count)
  const byStop = STOPS.map((s) => ({ id: s.id, name: stopName(s.id, lang), count: feedback.filter((f) => f.stopId === s.id).length }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count)
  const maxIssue = Math.max(1, ...byIssue.map((i) => i.count))
  const maxStop = Math.max(1, ...byStop.map((s) => s.count))

  const accessYes = STOPS.filter((s) => s.wheelchair === 'yes').length
  const accessNo = STOPS.filter((s) => s.wheelchair === 'no').length
  const accessUnknown = STOPS.filter((s) => s.wheelchair === 'unknown').length
  const busYes = ROUTES.filter((r) => r.busWheelchair === 'yes').length
  const busNo = ROUTES.filter((r) => r.busWheelchair === 'no').length
  const busUnknown = ROUTES.filter((r) => r.busWheelchair === 'unknown').length
  const demoRoutes = ROUTES.filter((r) => r.dataType === 'demo').length

  return (
    <div className="frame">
      <PageHeader eyebrow="Admin dashboard" lead="What commuters are telling us," rest="grouped by stop and issue" />
      <div className="px-4 pb-4 sm:px-6">
        <p className="rounded-[var(--radius-md)] border border-amber-ink/20 bg-amber/20 p-3.5 text-sm text-amber-ink">
          Demo view: reports are stored in this browser only and include four seeded DEMO reports. Nothing is sent to any authority.
        </p>
      </div>

      <section aria-label="Summary" className="grid grid-cols-2 border-y border-line sm:grid-cols-4">
        {[
          ['Reports', total],
          ['Pending', pending],
          ['Resolved', resolved],
          ['Stops with a report', byStop.length],
        ].map(([k, v], i) => (
          <div key={String(k)} className={`px-4 py-5 sm:px-6 ${i % 2 === 0 ? 'border-r border-line' : ''} sm:border-r sm:last:border-r-0`}>
            <p className="text-sm text-faint">{k}</p>
            <p className="mt-1 text-3xl font-semibold tracking-[-0.02em] text-ink">{v}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-8 px-4 py-8 sm:px-6 lg:grid-cols-3">
        <section aria-labelledby="issue-h" className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card">
          <h2 id="issue-h" className="text-lg font-semibold tracking-[-0.02em] text-ink">
            Reports by issue
          </h2>
          {total ? (
            <ul className="mt-4 flex flex-col gap-3">
              {byIssue.map((i) => (
                <Bar key={i.id} label={i.label} value={i.count} max={maxIssue} />
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-faint">No reports yet.</p>
          )}
        </section>

        <section aria-labelledby="stop-h" className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card">
          <h2 id="stop-h" className="text-lg font-semibold tracking-[-0.02em] text-ink">
            Most reported stops
          </h2>
          {byStop.length ? (
            <ul className="mt-4 flex flex-col gap-3">
              {byStop.slice(0, 8).map((s) => (
                <Bar key={s.id} label={s.name} value={s.count} max={maxStop} tone="amber" />
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-faint">No stop reports yet.</p>
          )}
        </section>

        <section aria-labelledby="cov-h" className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card">
          <h2 id="cov-h" className="text-lg font-semibold tracking-[-0.02em] text-ink">
            Accessibility data coverage
          </h2>
          <p className="mt-1 text-sm text-faint">Demo values. Unknown is never treated as accessible.</p>
          <ul className="mt-4 flex flex-col gap-3 text-sm">
            <li className="flex justify-between gap-3"><span className="text-body">Stops: verified accessible</span><span className="font-medium text-ink">{accessYes} of {STOPS.length}</span></li>
            <li className="flex justify-between gap-3"><span className="text-body">Stops: not accessible</span><span className="font-medium text-ink">{accessNo}</span></li>
            <li className="flex justify-between gap-3"><span className="text-body">Stops: access unknown</span><span className="font-medium text-ink">{accessUnknown}</span></li>
            <li className="flex justify-between gap-3"><span className="text-body">Buses: accessible / not / unknown</span><span className="font-medium text-ink">{busYes} / {busNo} / {busUnknown}</span></li>
            <li className="flex justify-between gap-3"><span className="text-body">Routes using demo data</span><span className="font-medium text-ink">{demoRoutes} of {ROUTES.length}</span></li>
          </ul>
        </section>
      </div>

      <section aria-labelledby="list-h" className="border-t border-line px-4 py-8 sm:px-6">
        <h2 id="list-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
          All reports
        </h2>
        <div className="mt-5">
          {feedback.length ? (
            <ul className="flex flex-col gap-3">
              {feedback.map((f) => (
                <li key={f.id} className="flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-lg)] border border-line bg-panel p-4 shadow-card">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`inline-flex rounded-full px-2.5 py-1 font-medium ${f.status === 'resolved' ? 'bg-well text-pine' : 'bg-amber/30 text-amber-ink'}`}>
                        {f.status === 'resolved' ? 'Resolved' : 'Pending'}
                      </span>
                      <span className="font-medium text-ink">{stopName(f.stopId, lang)}</span>
                      <span className="text-faint">· {ISSUES.find((i) => i.id === f.issue)?.label}</span>
                      {f.demo && <span className="rounded-full border border-amber-ink/25 bg-amber/20 px-2 py-0.5 text-amber-ink">Demo</span>}
                    </div>
                    <p className="mt-1.5 text-sm text-body">{f.description}</p>
                    <p className="mt-1 text-xs text-faint">
                      {new Date(f.createdAt).toLocaleString()} · {f.id}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {f.status === 'pending' ? (
                      <Button size="sm" variant="outline" icon={<Check className="size-4" aria-hidden />} onClick={() => setFeedbackStatus(f.id, 'resolved')}>
                        Mark resolved
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => setFeedbackStatus(f.id, 'pending')}>
                        Reopen
                      </Button>
                    )}
                    <Button size="sm" variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => removeFeedback(f.id)} aria-label={`Delete report ${f.id}`}>
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No reports" body="Citizen reports sent from the Report an issue page appear here." />
          )}
        </div>
      </section>

      <section aria-labelledby="backend-h" className="border-t border-line px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-pine" aria-hidden />
            <h2 id="backend-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
              Live Data Quality, Analytics &amp; Audit Log
            </h2>
          </div>
          <Button size="sm" variant="outline" loading={apiLoading} icon={<RefreshCw className="size-4" aria-hidden />} onClick={loadBackend}>
            Refresh backend metrics
          </Button>
        </div>

        {apiError && <p className="mt-3 text-sm text-faint">{apiError}</p>}

        <div className="mt-5 grid gap-6 lg:grid-cols-3">
          <div className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card">
            <h3 className="text-base font-semibold text-ink">Data quality audit</h3>
            {quality ? (
              <ul className="mt-3 space-y-2 text-sm text-body">
                <li className="flex justify-between"><span>Duplicate stops</span><span className="font-medium text-ink">{quality.summary.duplicateStops}</span></li>
                <li className="flex justify-between"><span>Missing coordinates</span><span className="font-medium text-ink">{quality.summary.missingCoordinates}</span></li>
                <li className="flex justify-between"><span>Unknown stop access</span><span className="font-medium text-ink">{quality.summary.unknownWheelchairStops}</span></li>
                <li className="flex justify-between"><span>Unknown bus access</span><span className="font-medium text-ink">{quality.summary.unknownWheelchairRoutes}</span></li>
                <li className="flex justify-between"><span>Invalid route stops</span><span className="font-medium text-ink">{quality.summary.invalidRouteStops}</span></li>
                <li className="flex justify-between"><span>Non-monotonic routes</span><span className="font-medium text-ink">{quality.summary.nonMonotonicRoutes}</span></li>
              </ul>
            ) : (
              <p className="mt-3 text-sm text-faint">Load backend metrics to inspect live dataset checks.</p>
            )}
          </div>

          <div className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card">
            <h3 className="text-base font-semibold text-ink">API &amp; AI analytics</h3>
            {stats ? (
              <>
                <ul className="mt-3 space-y-2 text-sm text-body">
                  <li className="flex justify-between"><span>Route searches</span><span className="font-medium text-ink">{stats.routeSearches}</span></li>
                  <li className="flex justify-between"><span>AI chat requests</span><span className="font-medium text-ink">{stats.aiChatRequests}</span></li>
                  <li className="flex justify-between"><span>Gemini function calls</span><span className="font-medium text-ink">{stats.functionCalls}</span></li>
                  <li className="flex justify-between"><span>Fallback used</span><span className="font-medium text-ink">{stats.fallbackUsed}</span></li>
                  <li className="flex justify-between"><span>Replans</span><span className="font-medium text-ink">{stats.replans}</span></li>
                  <li className="flex justify-between"><span>Rate-limited (429)</span><span className="font-medium text-ink">{stats.rateLimited}</span></li>
                </ul>
                <p className="mt-3 text-xs text-faint">{stats.privacyNote}</p>
              </>
            ) : (
              <p className="mt-3 text-sm text-faint">No backend analytics loaded yet.</p>
            )}
          </div>

          <div className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card">
            <h3 className="text-base font-semibold text-ink">Recent audit events</h3>
            {audit.length ? (
              <ul className="mt-3 space-y-2 text-xs text-body">
                {audit.slice(0, 6).map((a) => (
                  <li key={a.id} className="rounded-[var(--radius-sm)] bg-well p-2">
                    <span className="font-medium text-ink">{a.action}</span> · {a.target}
                    {a.note ? <p className="mt-0.5 text-faint">{a.note}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-faint">No admin audit events recorded in this worker session yet.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
