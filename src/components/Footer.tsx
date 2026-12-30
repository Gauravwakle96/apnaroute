import { Link } from 'react-router'

import { BRAND, DATA_STATUS } from '../data'
import { t } from '../lib/i18n'
import { useStore } from '../lib/store'
import { Logo } from './Logo'

export function Footer() {
  const { settings } = useStore()
  const lang = settings.lang
  return (
    <footer className="border-t border-line bg-well">
      <div className="frame grid gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr]">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="text-[15px] font-medium text-ink">{BRAND.tagline}</p>
          <p className="max-w-[52ch] text-[14px] leading-relaxed text-body">{t(lang, 'footer.about')}</p>
          <p className="text-[13px] text-faint">{t(lang, 'footer.privacy')}</p>
        </div>
        <div>
          <h2 className="text-[13px] font-medium text-faint">{t(lang, 'footer.links')}</h2>
          <ul className="mt-3 flex flex-col">
            {[
              { to: '/', key: 'nav.plan' },
              { to: '/saved', key: 'nav.saved' },
              { to: '/feedback', key: 'nav.feedback' },
              { to: '/data', key: 'nav.data' },
              { to: '/accessibility', key: 'nav.access' },
              { to: '/admin', key: 'nav.admin' },
            ].map((l) => (
              <li key={l.to}>
                <Link to={l.to} className="inline-flex min-h-10 items-center text-[15px] text-ink hov:text-aurora">
                  {t(lang, l.key)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-[13px] font-medium text-faint">Data labels</h2>
          <ul className="mt-3 flex flex-col gap-2 text-[13px] text-body">
            {DATA_STATUS.map((d) => (
              <li key={d.id}>
                <span className="font-medium text-ink">{d.label}:</span> {d.meaning}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="frame flex flex-wrap justify-between gap-3 border-t border-line/80 px-4 py-5 text-[13px] text-faint sm:px-6">
        <p>
          © {new Date().getFullYear()} {BRAND.name}. {t(lang, 'footer.demoNote')}
        </p>
        <p>{BRAND.city}, Maharashtra</p>
      </div>
    </footer>
  )
}
