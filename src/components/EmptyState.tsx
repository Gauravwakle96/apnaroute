import type { ReactNode } from 'react'

import { Mark } from './Logo'

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[var(--radius-md)] border border-dashed border-line-strong px-6 py-14 text-center">
      <span className="round inline-flex size-12 items-center justify-center rounded-full bg-raise text-mist">
        <Mark className="size-5" />
      </span>
      <h3 className="text-[18px] font-medium tracking-[-0.02em]">{title}</h3>
      <p className="max-w-sm text-[14px] text-faint">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
