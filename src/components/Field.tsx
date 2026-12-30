import { AlertCircle, Check, CheckCircle2, ChevronDown, Minus, Plus } from 'lucide-react'
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

import { cx } from '../lib/cx'

const control =
  'w-full rounded-[var(--radius-sm)] border bg-panel px-3.5 text-[15px] text-ink placeholder:text-faint transition-[border-color,box-shadow] duration-[var(--duration-fast)] hov:border-mist/50 focus:border-aurora focus:outline-none focus-visible:outline-none focus:shadow-[0_0_0_3px_rgb(36_91_69/0.16)] disabled:cursor-not-allowed disabled:opacity-50'

const tone = (error?: string) => (error ? 'border-danger/70' : 'border-line-strong')

/** Label, control, hint and error, wired with ids. The child receives the id via render prop. */
export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; className?: string; children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId()
  const describedBy = [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ') || undefined
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-ink">
        {label}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {hint && !error && (
        <p id={`${id}-h`} className="text-[12.5px] text-faint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-e`} className="flex items-center gap-1.5 text-[12.5px] text-danger">
          <AlertCircle className="size-3.5" aria-hidden />
          {error}
        </p>
      )}
    </div>
  )
}

export function Input({ error, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { error?: string }) {
  return <input className={cx(control, 'h-11', tone(error), className)} {...rest} />
}

export function Textarea({ error, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: string }) {
  return <textarea className={cx(control, 'min-h-28 py-3 leading-relaxed', tone(error), className)} {...rest} />
}

export function Select({ error, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { error?: string }) {
  return (
    <div className="relative">
      <select className={cx(control, 'h-11 appearance-none pr-10', tone(error), className)} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-faint" aria-hidden />
    </div>
  )
}

export function Checkbox({ label, error, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; error?: string }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="group flex min-h-10 cursor-pointer items-start gap-3 text-[14px] text-body">
        <span className="relative mt-0.5 inline-flex">
          <input id={id} type="checkbox" className="peer size-5 cursor-pointer appearance-none rounded-[6px] border border-line-strong bg-panel transition-colors checked:border-aurora checked:bg-aurora" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-e` : undefined} {...rest} />
          <Check className="pointer-events-none absolute inset-0.5 size-4 text-night opacity-0 peer-checked:opacity-100" strokeWidth={3} aria-hidden />
        </span>
        <span>{label}</span>
      </label>
      {error && (
        <p id={`${id}-e`} className="mt-1 flex items-center gap-1.5 pl-8 text-[12.5px] text-danger">
          <AlertCircle className="size-3.5" aria-hidden />
          {error}
        </p>
      )}
    </div>
  )
}

/** Plus/minus number control. */
export function Stepper({ value, onChange, min = 1, max = 8, label, id }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string; id?: string }) {
  const btn = 'round inline-flex size-10 items-center justify-center rounded-full border border-line-strong text-ink hov:bg-raise disabled:opacity-35 disabled:pointer-events-none'
  return (
    <div className="flex items-center gap-3" role="group" aria-label={label}>
      <button type="button" className={btn} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer ${label.toLowerCase()}`}>
        <Minus className="size-4" aria-hidden />
      </button>
      <output id={id} className="w-8 text-center text-[17px] font-medium text-ink" aria-live="polite">
        {value}
      </output>
      <button type="button" className={btn} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`}>
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  )
}

export function FormMessage({ tone: t, children }: { tone: 'success' | 'error'; children: ReactNode }) {
  return (
    <div role={t === 'error' ? 'alert' : 'status'} className={cx('flex items-start gap-2.5 rounded-[var(--radius-sm)] border px-4 py-3 text-[14px]', t === 'error' ? 'border-danger/40 bg-danger-fill text-danger' : 'border-aurora/40 bg-aurora/10 text-success')}>
      {t === 'error' ? <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />}
      <div>{children}</div>
    </div>
  )
}
