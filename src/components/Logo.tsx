import { Link } from 'react-router'

import { BRAND } from '../data'
import { cx } from '../lib/cx'

/** The ApnaRoute mark: a location pin threaded by a curved route. Decorative unless a label is passed. */
export function Mark({ className, label }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cx('shrink-0', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 21.4c4-4.4 6.6-7.8 6.6-11.2a6.6 6.6 0 1 0-13.2 0c0 3.4 2.6 6.8 6.6 11.2Z" />
      <path d="M9.4 12.7c1.9.3 2.6-1.1 2.2-2.3-.4-1.3.5-2.4 2.1-2.3" />
      <circle cx="9.4" cy="12.7" r="1" fill="currentColor" stroke="none" />
      <circle cx="13.7" cy="8.1" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cx('inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-xs)]', className)} aria-label={`${BRAND.name} home`}>
      <Mark className="size-[24px] text-pine" />
      <span className="text-[21px] font-semibold tracking-[-0.04em]">
        <span className="text-ink">Apna</span>
        <span className="text-pine">Route</span>
      </span>
    </Link>
  )
}
