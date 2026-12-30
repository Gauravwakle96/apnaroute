import { useEffect, useState } from 'react'

import { PageHeader } from '../components/PageHeader'
import { BRAND, CONFIG, DATA_STATUS, PROFILES, ROUTES, STOPS, stopName } from '../data'
import type { Tri } from '../data'
import { t } from '../lib/i18n'
import { useStore } from '../lib/store'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const accessText = (v: Tri) => (v === 'yes' ? 'Accessible (demo)' : v === 'no' ? 'Not accessible (demo)' : 'Unknown')
const accessClass = (v: Tri) =>
  v === 'yes' ? 'bg-well text-pine border-pine/30' : v === 'no' ? 'bg-danger-fill text-danger border-danger/35' : 'bg-raise text-body border-line-strong'

export function DataPage() {
  useDocumentTitle('Data & method')
  const { settings } = useStore()
  const lang = settings.lang
  const [gemini, setGemini] = useState<{ gemini: boolean; model: string } | null>(null)

  useEffect(() => {
    let live = true
    fetch('/api/status')
      .then((r) => (r.ok ? (r.json() as Promise<{ gemini: boolean; model: string }>) : Promise.reject(r.status)))
      .then((j) => live && setGemini(j))
      .catch(() => live && setGemini(null))
    return () => {
      live = false
    }
  }, [])

  return (
    <div className="frame">
      <PageHeader eyebrow="Data & method" lead="How ApnaRoute decides," rest="and how far to trust each label" />

      <div className="border-t border-line px-4 py-8 sm:px-6">
        <p className="max-w-[80ch] text-base leading-relaxed text-body">{BRAND.description}</p>

        <section aria-labelledby="labels-h" className="mt-10">
          <h2 id="labels-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Data labels you see on every journey
          </h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {DATA_STATUS.map((d) => (
              <div key={d.id} className="rounded-[var(--radius-md)] border border-line bg-panel p-4">
                <dt className="text-sm font-semibold text-ink">{d.label}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-body">{d.meaning}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-faint">
            Unknown accessibility is never shown as accessible. If the data does not say yes, ApnaRoute says so and asks you to confirm before travel.
          </p>
        </section>

        <section aria-labelledby="engine-h" className="mt-10">
          <h2 id="engine-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            How the route engine works (no AI)
          </h2>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-body">
            <li>It finds every stop within your walking limit of the start and the destination.</li>
            <li>It builds journey options: direct bus, bus with one transfer, bus plus auto for the first or last stretch, and auto only.</li>
            <li>It removes options that go over your budget, go over your walking limit, or have no bus service at your travel time.</li>
            <li>It ranks the rest for your traveller profile, or for the priority you pick.</li>
            <li>If nothing fits, it shows which limit failed and the closest option instead.</li>
            <li>Gemini only understands your words and explains results. It never calculates a route, fare or time.</li>
          </ol>
        </section>

        <section aria-labelledby="profiles-h" className="mt-10">
          <h2 id="profiles-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Traveller profiles
          </h2>
          <div className="mt-4 overflow-x-auto rounded-[var(--radius-md)] border border-line bg-panel">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-well text-xs text-faint">
                <tr>
                  <th className="px-4 py-3 font-medium">Profile</th>
                  <th className="px-4 py-3 font-medium">Default max walk</th>
                  <th className="px-4 py-3 font-medium">Default budget</th>
                  <th className="px-4 py-3 font-medium">Ranking order</th>
                </tr>
              </thead>
              <tbody>
                {PROFILES.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-4 py-3 font-medium text-ink">{t(lang, `profile.${p.id}`)}</td>
                    <td className="px-4 py-3 text-body">{p.defaultMaxWalk} m</td>
                    <td className="px-4 py-3 text-body">{p.defaultBudget !== null ? `₹${p.defaultBudget}` : 'No limit'}</td>
                    <td className="px-4 py-3 text-body">{p.ranking}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="assume-h" className="mt-10">
          <h2 id="assume-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Estimates and assumptions
          </h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-body">
            {CONFIG.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="ai-h" className="mt-10 rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card sm:p-6">
          <h2 id="ai-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Gemini integration
          </h2>
          <p className="mt-2 max-w-[80ch] text-sm leading-relaxed text-body">
            The assistant endpoint sends your request to Google Gemini only to extract structured fields (start, destination, time, profile, budget, walking limit). The browser checks those fields against the known stops and runs the route engine. The explanation endpoint sends the engine’s numbers to Gemini to rephrase, using only those numbers. Both calls have a 9-second timeout and a deterministic fallback.
          </p>
          <p className="mt-2 text-sm text-body">
            Status:{' '}
            <strong className="font-medium text-ink">
              {gemini === null ? 'checking…' : gemini.gemini ? `Gemini key configured (model ${gemini.model})` : 'Gemini key not set — built-in parser and template explanations are active'}
            </strong>
          </p>
          <p className="mt-2 text-xs text-faint">Set GEMINI_API_KEY and GEMINI_MODEL in .dev.vars (local) or Worker secrets (deploy).</p>
        </section>

        <section aria-labelledby="routes-h" className="mt-10">
          <h2 id="routes-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Routes ({ROUTES.length}, all demo data)
          </h2>
          <div className="mt-4 overflow-x-auto rounded-[var(--radius-md)] border border-line bg-panel">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-well text-xs text-faint">
                <tr>
                  <th className="px-4 py-3 font-medium">Route</th>
                  <th className="px-4 py-3 font-medium">Stops</th>
                  <th className="px-4 py-3 font-medium">Every</th>
                  <th className="px-4 py-3 font-medium">First – last</th>
                  <th className="px-4 py-3 font-medium">Bus access</th>
                  <th className="px-4 py-3 font-medium">Data</th>
                </tr>
              </thead>
              <tbody>
                {ROUTES.map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="px-4 py-3 font-medium text-ink">{lang === 'en' ? r.name : r.nameHi}</td>
                    <td className="px-4 py-3 text-body">{r.stops.length}</td>
                    <td className="px-4 py-3 text-body">{r.frequencyMin} min</td>
                    <td className="px-4 py-3 text-body">{r.firstBus} – {r.lastBus}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs ${accessClass(r.busWheelchair)}`}>{accessText(r.busWheelchair)}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-faint">
                      {r.dataType} · {r.checkedOn}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="stops-h" className="mt-10">
          <h2 id="stops-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Stops ({STOPS.length}, all demo data)
          </h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {STOPS.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-3 rounded-[var(--radius-md)] border border-line bg-panel px-3.5 py-3 text-sm">
                <span>
                  <span className="block font-medium text-ink">{stopName(s.id, lang)}</span>
                  <span className="block text-xs text-faint">{s.area} · {s.checkedOn}</span>
                </span>
                <span className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${accessClass(s.wheelchair)}`}>{accessText(s.wheelchair)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="limit-h" className="mt-10 pb-4">
          <h2 id="limit-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Limitations
          </h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-body">
            <li>All route, fare, timing and accessibility records are demo samples. They are not current official information.</li>
            <li>There is no live GPS, crowd data or ticket booking. Availability means scheduled service between first and last bus.</li>
            <li>Walking distance and auto trips are estimates from straight-line distance.</li>
            <li>Maps are schematic diagrams of stops and legs, not street maps.</li>
            <li>Citizen reports stay on this device in the prototype.</li>
          </ul>
        </section>
      </div>
    </div>
  )
}
