import { RotateCcw } from 'lucide-react'

import { Button } from '../components/Button'
import { Field, Input, Select } from '../components/Field'
import { PageHeader } from '../components/PageHeader'
import { PROFILES, profileById } from '../data'
import type { ProfileId } from '../data'
import { LANGS, t } from '../lib/i18n'
import { DEFAULT_SETTINGS, useStore } from '../lib/store'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const PROFILE_KEYS: Record<ProfileId, string> = {
  student: 'profile.student',
  elderly: 'profile.elderly',
  wheelchair: 'profile.wheelchair',
  newcomer: 'profile.newcomer',
  general: 'profile.general',
}

export function Accessibility() {
  useDocumentTitle('Accessibility & preferences')
  const { settings, updateSettings, resetSettings } = useStore()
  const lang = settings.lang

  const setProfileDefault = (p: ProfileId) => {
    const def = profileById.get(p)
    if (!def) return
    updateSettings({ defaultProfile: p, defaultMaxWalk: def.defaultMaxWalk, defaultBudget: def.defaultBudget })
  }

  return (
    <div className="frame">
      <PageHeader eyebrow="Accessibility" lead="Set your travel preferences," rest="and they change both the ranking and the display" />

      <div className="grid gap-8 border-t border-line px-4 py-8 sm:px-6 lg:grid-cols-[1.2fr_1fr]">
        <section aria-labelledby="pref-h" className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card sm:p-6">
          <h2 id="pref-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Travelling preferences
          </h2>
          <p className="mt-1 text-sm text-body">These values pre-fill the planner and decide how journeys are ranked.</p>
          <div className="mt-5 flex flex-col gap-4">
            <Field label={t(lang, 'form.profile')} hint="Used as the default ranking on the planner.">
              {(p) => (
                <Select {...p} value={settings.defaultProfile} onChange={(e) => setProfileDefault(e.target.value as ProfileId)}>
                  {PROFILES.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {t(lang, PROFILE_KEYS[pr.id])} — {t(lang, `${PROFILE_KEYS[pr.id]}.hint`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t(lang, 'form.maxWalk')}>
                {(p) => (
                  <Input
                    {...p}
                    type="number"
                    min={0}
                    max={3000}
                    step={50}
                    value={settings.defaultMaxWalk}
                    onChange={(e) => updateSettings({ defaultMaxWalk: Math.max(0, Math.min(3000, Math.round(Number(e.target.value) || 0))) })}
                  />
                )}
              </Field>
              <Field label={t(lang, 'form.budget')} hint={t(lang, 'form.budgetHint')}>
                {(p) => (
                  <Input
                    {...p}
                    type="number"
                    min={0}
                    max={2000}
                    step={5}
                    value={settings.defaultBudget ?? ''}
                    placeholder="Any"
                    onChange={(e) => updateSettings({ defaultBudget: e.target.value.trim() === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                  />
                )}
              </Field>
            </div>
            <div className="rounded-[var(--radius-md)] border border-line bg-raise p-4">
              <p className="text-sm font-medium text-ink">Temporary mobility &amp; situational needs</p>
              <p className="mt-1 text-xs text-faint">
                No medical information is collected. Choose a quick preset to adjust walking and transfer limits for this journey only.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => updateSettings({ defaultProfile: 'elderly', defaultMaxWalk: 200 })}
                >
                  Reduced walking (200 m)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => updateSettings({ defaultProfile: 'elderly', defaultMaxWalk: 250 })}
                >
                  Heavy luggage (250 m)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => updateSettings({ defaultProfile: 'newcomer', defaultMaxWalk: 300 })}
                >
                  Travelling with child (300 m)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => updateSettings({ defaultProfile: 'wheelchair', defaultMaxWalk: 150 })}
                >
                  Avoid stairs / step-free (150 m)
                </Button>
              </div>
            </div>
            <p className="rounded-[var(--radius-md)] bg-well p-3.5 text-sm leading-relaxed text-body">
              For the <strong className="font-medium text-ink">Wheelchair user</strong> profile, a stop, bus or auto is never called accessible unless the data says yes. Unconfirmed access is shown as “not confirmed” with a warning. All journey alerts also appear visually on screen (no sound required) for hearing-impaired commuters.
            </p>
          </div>
        </section>

        <section aria-labelledby="view-h" className="rounded-[var(--radius-lg)] border border-line bg-panel p-5 shadow-card sm:p-6">
          <h2 id="view-h" className="text-xl font-semibold tracking-[-0.02em] text-ink">
            Display options
          </h2>
          <p className="mt-1 text-sm text-body">These also appear in the top bar on every page.</p>
          <div className="mt-5 flex flex-col gap-5">
            <div>
              <p className="text-sm font-medium text-ink">{t(lang, 'common.language')}</p>
              <div role="group" aria-label={t(lang, 'common.language')} className="mt-2 inline-flex rounded-full border border-line-strong bg-panel p-1">
                {LANGS.map((l) => {
                  const on = settings.lang === l.id
                  return (
                    <button
                      key={l.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => updateSettings({ lang: l.id })}
                      className={`round h-9 rounded-full px-4 text-sm transition-colors ${on ? 'on-light bg-pine font-medium text-white' : 'text-body hov:bg-raise hov:text-ink'}`}
                    >
                      {l.label}
                    </button>
                  )
                })}
              </div>
            </div>
            <label className="flex min-h-11 items-center justify-between gap-4 rounded-[var(--radius-md)] border border-line px-4 py-3">
              <span>
                <span className="block text-sm font-medium text-ink">{t(lang, 'common.largeText')}</span>
                <span className="block text-xs text-faint">Scales all text across the app.</span>
              </span>
              <input
                type="checkbox"
                checked={settings.largeText}
                onChange={(e) => updateSettings({ largeText: e.target.checked })}
                className="size-5 accent-[#245B45]"
              />
            </label>
            <label className="flex min-h-11 items-center justify-between gap-4 rounded-[var(--radius-md)] border border-line px-4 py-3">
              <span>
                <span className="block text-sm font-medium text-ink">{t(lang, 'common.highContrast')}</span>
                <span className="block text-xs text-faint">Darker text and stronger borders.</span>
              </span>
              <input
                type="checkbox"
                checked={settings.highContrast}
                onChange={(e) => updateSettings({ highContrast: e.target.checked })}
                className="size-5 accent-[#245B45]"
              />
            </label>
            <div>
              <Button
                variant="outline"
                icon={<RotateCcw className="size-4" aria-hidden />}
                onClick={() => {
                  resetSettings()
                }}
              >
                Reset to defaults
              </Button>
              {JSON.stringify(settings) !== JSON.stringify(DEFAULT_SETTINGS) && <span className="ml-2 text-xs text-faint">Saved on this device</span>}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
