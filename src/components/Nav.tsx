import { Contrast, Menu, Type } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'

import { cx } from '../lib/cx'
import { LANGS, t } from '../lib/i18n'
import { useStore } from '../lib/store'
import { IconButton } from './Button'
import { Logo } from './Logo'
import { Modal } from './Modal'

const LINKS = [
  { to: '/', key: 'nav.plan' },
  { to: '/saved', key: 'nav.saved' },
  { to: '/feedback', key: 'nav.feedback' },
  { to: '/data', key: 'nav.data' },
  { to: '/accessibility', key: 'nav.access' },
  { to: '/admin', key: 'nav.admin' },
] as const

function DisplayControls({ stack }: { stack?: boolean }) {
  const { settings, updateSettings } = useStore()
  const lang = settings.lang
  return (
    <div className={cx('flex items-center gap-2', stack && 'flex-wrap')}>
      <div role="group" aria-label={t(lang, 'common.language')} className="inline-flex rounded-full border border-line-strong bg-panel p-0.5">
        {LANGS.map((l) => {
          const on = settings.lang === l.id
          return (
            <button
              key={l.id}
              type="button"
              aria-pressed={on}
              onClick={() => updateSettings({ lang: l.id })}
              className={cx(
                'round h-8 rounded-full px-2.5 text-sm transition-colors',
                on ? 'on-light bg-pine font-medium text-white' : 'text-body hov:bg-raise hov:text-ink',
              )}
            >
              {l.label}
            </button>
          )
        })}
      </div>
      <button
        type="button"
        aria-pressed={settings.largeText}
        aria-label={t(lang, 'common.largeText')}
        title={t(lang, 'common.largeText')}
        onClick={() => updateSettings({ largeText: !settings.largeText })}
        className={cx(
          'inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors',
          settings.largeText ? 'on-light border-pine bg-pine text-white' : 'border-line-strong bg-panel text-ink hov:bg-raise',
        )}
      >
        <Type className="size-4" aria-hidden />
        Aa
      </button>
      <button
        type="button"
        aria-pressed={settings.highContrast}
        aria-label={t(lang, 'common.highContrast')}
        title={t(lang, 'common.highContrast')}
        onClick={() => updateSettings({ highContrast: !settings.highContrast })}
        className={cx(
          'round inline-flex size-10 items-center justify-center rounded-full border transition-colors',
          settings.highContrast ? 'on-light border-pine bg-pine text-white' : 'border-line-strong bg-panel text-ink hov:bg-raise',
        )}
      >
        <Contrast className="size-4" aria-hidden />
      </button>
    </div>
  )
}

export function Nav() {
  const [menu, setMenu] = useState(false)
  const { pathname } = useLocation()
  const { settings } = useStore()
  const lang = settings.lang
  useEffect(() => setMenu(false), [pathname])

  const link = ({ isActive }: { isActive: boolean }) =>
    cx(
      'relative inline-flex h-10 items-center rounded-[var(--radius-xs)] px-1 text-sm tracking-[-0.01em] transition-colors hov:text-aurora',
      isActive ? 'font-medium text-ink after:absolute after:inset-x-1 after:bottom-1 after:h-0.5 after:rounded-full after:bg-aurora' : 'text-ink/85',
    )

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-panel/95 shadow-[0_1px_3px_rgb(32_43_37/0.05)] backdrop-blur-md">
      <div className="frame flex h-16 items-center gap-4 px-4 sm:px-6">
        <Logo />
        <nav aria-label="Main" className="ml-auto hidden items-center gap-5 xl:flex">
          {LINKS.map((n) => (
            <NavLink key={n.to} to={n.to} end className={link}>
              {t(lang, n.key)}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto hidden lg:block xl:ml-4">
          <DisplayControls />
        </div>
        <IconButton tone="bare" aria-label="Open menu" aria-haspopup="dialog" className="ml-auto lg:hidden" onClick={() => setMenu(true)}>
          <Menu className="size-5" aria-hidden />
        </IconButton>
      </div>
      <Modal open={menu} onClose={() => setMenu(false)} title={t(lang, 'nav.plan')} side>
        <div className="flex flex-col gap-6">
          <DisplayControls stack />
          <nav aria-label="Mobile">
            <ul className="flex flex-col">
              {LINKS.map((n) => (
                <li key={n.to} className="border-b border-line">
                  <NavLink
                    to={n.to}
                    end
                    className={({ isActive }) =>
                      cx('flex min-h-14 items-center justify-between text-lg tracking-[-0.02em]', isActive ? 'font-medium text-aurora' : 'text-ink')
                    }
                  >
                    {t(lang, n.key)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <Link to="/data" className="text-sm text-faint hov:text-ink">
            {t(lang, 'footer.demoNote')}
          </Link>
        </div>
      </Modal>
    </header>
  )
}
