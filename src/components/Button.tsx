import { LoaderCircle } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router'

import { cx } from '../lib/cx'
import { Mark } from './Logo'

export type ButtonVariant = 'pine' | 'outline' | 'paper' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const base =
  'relative inline-flex select-none items-center gap-2 whitespace-nowrap rounded-full font-medium tracking-[-0.01em] transition-[background-color,color,border-color,transform,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-out-soft)] pressed:translate-y-px disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45'

const variants: Record<ButtonVariant, string> = {
  pine: 'bg-pine text-white shadow-[0_1px_2px_rgb(36_91_69/0.25)] hov:bg-pine-2 pressed:bg-pine-3',
  outline: 'border border-line-strong text-ink hov:border-mist/60 hov:bg-raise pressed:bg-well',
  paper: 'bg-paper text-white on-light hov:bg-paper-2 pressed:bg-pine-3',
  ghost: 'text-ink hov:bg-raise pressed:bg-well',
  danger: 'border border-danger/50 text-danger hov:bg-danger-fill pressed:bg-danger-fill/70',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'h-10 px-4 text-[13px]',
  md: 'h-11 px-5 text-[14px]',
  lg: 'h-13 px-7 text-[15px]',
}

export function buttonClass(variant: ButtonVariant = 'pine', size: ButtonSize = 'md', className?: string, wide?: boolean) {
  return cx(base, variants[variant], sizes[size], wide ? 'justify-between' : 'justify-center', className)
}

type Common = { variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode; iconRight?: ReactNode; /** The catalogue style: label left, star mark right. */ mark?: boolean }

const MarkIcon = () => <Mark className="size-[11px] opacity-90" />

export function Button({ variant = 'pine', size = 'md', loading = false, icon, iconRight, mark, className, children, disabled, type = 'button', ...rest }: Common & ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button type={type} className={buttonClass(variant, size, className, mark)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      <span>{children}</span>
      {!loading && (mark ? <MarkIcon /> : iconRight)}
    </button>
  )
}

export function ButtonLink({ variant = 'pine', size = 'md', icon, iconRight, mark, className, children, ...rest }: Common & LinkProps) {
  return (
    <Link className={buttonClass(variant, size, className, mark)} {...rest}>
      {icon}
      <span>{children}</span>
      {mark ? <MarkIcon /> : iconRight}
    </Link>
  )
}

const iconTones = {
  outline: 'border border-line-strong text-ink hov:bg-raise pressed:bg-well',
  pine: 'bg-pine text-white hov:bg-pine-2 pressed:bg-pine-3',
  bare: 'text-ink hov:bg-raise pressed:bg-well',
  glass: 'bg-night/90 text-ink shadow-[0_2px_10px_rgb(16_25_21/0.18)] backdrop-blur hov:bg-night',
}

/** Round icon-only button. Always pass an aria-label. */
export function IconButton({ className, tone = 'outline', pressed, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof iconTones; pressed?: boolean; 'aria-label': string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cx(
        'round inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-[var(--duration-fast)] pressed:scale-95 disabled:pointer-events-none disabled:opacity-40',
        iconTones[tone],
        className,
      )}
      {...rest}
    />
  )
}
