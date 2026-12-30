import type { ReactNode } from 'react'

import { cx } from '../lib/cx'
import { Mark } from './Logo'

/** Eyebrow with the star mark and a two-tone headline: bright lead, softer rest. */
export function PageHeader({ eyebrow, lead, rest, children, className, as: H = 'h1' }: { eyebrow: string; lead: string; rest?: string; children?: ReactNode; className?: string; as?: 'h1' | 'h2' }) {
  return (
    <header className={cx('px-5 pt-14 pb-12 sm:px-10 sm:pt-[90px] sm:pb-[84px]', className)}>
      <p className="flex items-center gap-2 text-[14px] text-ink sm:text-[16px]">
        <Mark className="size-[17px] text-mist" />
        {eyebrow}
      </p>
      <H className="display mt-5 max-w-[17ch] animate-rise text-[clamp(2.4rem,1.2rem+3.6vw,4.25rem)] sm:max-w-[24ch]">
        <span className="text-ink">{lead}</span>
        {rest && <span className="text-mist"> {rest}</span>}
      </H>
      {children}
    </header>
  )
}

export function SectionTitle({ title, aside, id }: { title: string; aside?: ReactNode; id?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h2 id={id} className="display text-[clamp(1.6rem,1.2rem+1.2vw,2.3rem)]">
        {title}
      </h2>
      {aside}
    </div>
  )
}
