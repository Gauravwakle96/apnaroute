import { Send } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { Button } from '../components/Button'
import { Field, Select, Textarea } from '../components/Field'
import { PageHeader } from '../components/PageHeader'
import { useToast } from '../components/Toast'
import { STOPS, stopName } from '../data'
import { postJson } from '../lib/api'
import { t } from '../lib/i18n'
import { uid, useStore, type FeedbackReport, type IssueType } from '../lib/store'
import { useDocumentTitle } from '../lib/useDocumentTitle'

export const ISSUES: { id: IssueType; label: string }[] = [
  { id: 'no_service', label: 'Bus did not arrive as scheduled' },
  { id: 'wrong_timetable', label: 'Timetable or timing looks wrong' },
  { id: 'wrong_stop_info', label: 'Stop name or route information is wrong' },
  { id: 'access_problem', label: 'Accessibility problem at a stop or on a bus' },
  { id: 'missing_stop', label: 'Stop or route is missing from the app' },
  { id: 'other', label: 'Other issue' },
]

export function Feedback() {
  useDocumentTitle('Report an issue')
  const { settings, feedback, addFeedback } = useStore()
  const lang = settings.lang
  const toast = useToast()
  const [stopId, setStopId] = useState('')
  const [issue, setIssue] = useState<IssueType>('no_service')
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!stopId) err.stopId = 'Choose a stop.'
    if (description.trim().length < 5) err.description = 'Add a few words about the issue.'
    if (description.trim().length > 600) err.description = 'Keep the description under 600 characters.'
    setErrors(err)
    if (Object.keys(err).length) return

    setBusy(true)
    const res = await postJson<{ reference: string }>('/api/feedback', { stopId, issue, description: description.trim() })
    setBusy(false)
    const id = res.ok ? res.data.reference : `LOCAL-${uid().toUpperCase()}`
    const report: FeedbackReport = {
      id: res.ok ? `ref-${id}` : id,
      createdAt: new Date().toISOString(),
      stopId,
      issue,
      description: description.trim(),
      status: 'pending',
      demo: false,
    }
    addFeedback(report)
    toast(res.ok ? `Report saved on this device (${id})` : 'Saved on this device (server not reached)')
    setStopId('')
    setDescription('')
    setIssue('no_service')
  }

  const mine = feedback.slice(0, 8)

  return (
    <div className="frame">
      <PageHeader eyebrow={t(lang, 'nav.feedback')} lead="Tell us what is wrong," rest="so the next commuter sees better information" />

      <div className="grid gap-8 border-t border-line px-4 py-8 sm:px-6 lg:grid-cols-[1fr_1fr]">
        <section aria-labelledby="fb-h">
          <h2 id="fb-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            New report
          </h2>
          <p className="mt-2 max-w-[56ch] text-sm leading-relaxed text-body">
            Reports are saved in this browser for the demo and appear in the admin dashboard. They are <strong className="font-medium text-ink">not</strong> sent to the municipal transport authority automatically.
          </p>
          <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-4">
            <Field label="Bus stop" error={errors.stopId}>
              {(p) => (
                <Select {...p} value={stopId} onChange={(e) => setStopId(e.target.value)}>
                  <option value="">Choose a stop</option>
                  {STOPS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {lang === 'en' ? s.name : s.nameHi} · {s.area}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Issue type">
              {(p) => (
                <Select {...p} value={issue} onChange={(e) => setIssue(e.target.value as IssueType)}>
                  {ISSUES.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="What happened?" error={errors.description} hint="Do not add personal details. 5 to 600 characters.">
              {(p) => <Textarea {...p} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={600} placeholder="Example: The afternoon bus on route R2 did not arrive within 20 minutes of the published time." />}
            </Field>
            <Button type="submit" icon={<Send className="size-4" aria-hidden />} loading={busy} className="self-start min-w-[170px]">
              Send report
            </Button>
          </form>
        </section>

        <section aria-labelledby="mine-h" className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card sm:p-6">
          <h2 id="mine-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Reports on this device
          </h2>
          <p className="mt-1 text-sm text-faint">Newest first. {feedback.length} in total.</p>
          <ul className="mt-4 flex flex-col gap-3">
            {mine.map((f) => (
              <li key={f.id} className="rounded-[var(--radius-md)] border border-line bg-raise p-3.5 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`inline-flex rounded-full px-2.5 py-1 font-medium ${f.status === 'resolved' ? 'bg-well text-pine' : 'bg-amber/30 text-amber-ink'}`}>
                    {f.status === 'resolved' ? 'Resolved' : 'Pending'}
                  </span>
                  <span className="text-faint">{stopName(f.stopId, lang)}</span>
                  <span className="text-faint">· {ISSUES.find((i) => i.id === f.issue)?.label}</span>
                  {f.demo && <span className="rounded-full border border-amber-ink/25 bg-amber/20 px-2 py-0.5 text-amber-ink">Demo</span>}
                </div>
                <p className="mt-1.5 text-body">{f.description}</p>
                <p className="mt-1 text-xs text-faint">{new Date(f.createdAt).toLocaleString()}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
