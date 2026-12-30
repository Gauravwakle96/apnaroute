import { useRef, type KeyboardEvent } from 'react'

import { cx } from '../lib/cx'

/** A radio group drawn as a pill switch. Arrow keys move between options. */
export function Segmented<T extends string>({ options, value, onChange, label, className }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string; className?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const n = (i + d + options.length) % options.length
    onChange(options[n].id)
    refs.current[n]?.focus()
  }
  return (
    <div role="radiogroup" aria-label={label} className={cx('inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-panel p-1 scrollbar-none', className)}>
      {options.map((o, i) => {
        const on = o.id === value
        return (
          <button
            key={o.id}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx('h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-[13.5px] transition-colors duration-[var(--duration-fast)] sm:h-9', on ? 'on-light bg-paper font-medium text-night' : 'text-body hov:bg-raise hov:text-ink')}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
