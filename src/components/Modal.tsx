import { X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { cx } from '../lib/cx'
import { useFocusTrap } from '../lib/useFocusTrap'
import { IconButton } from './Button'

type Props = { title: string; onClose: () => void; children: ReactNode; side?: boolean; description?: string; wide?: boolean }

function Panel({ title, onClose, children, side, description, wide }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  useFocusTrap(ref, true, onClose)
  return (
    <div className={cx('fixed inset-0 z-[80] flex justify-center', side ? 'items-stretch' : 'items-end sm:items-center')}>
      <motion.div className="absolute inset-0 bg-scrim/70 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-hidden onMouseDown={onClose} />
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        aria-describedby={description ? `${id}-d` : undefined}
        tabIndex={-1}
        initial={side ? { x: '100%' } : { opacity: 0, y: 24, scale: 0.98 }}
        animate={side ? { x: 0 } : { opacity: 1, y: 0, scale: 1 }}
        exit={side ? { x: '100%' } : { opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className={cx(
          'relative flex w-full flex-col overflow-y-auto border-line bg-panel shadow-lift focus:outline-none',
          side ? 'ml-auto h-svh max-w-md border-l' : cx('max-h-[92svh] rounded-t-[var(--radius-lg)] border sm:rounded-[var(--radius-lg)]', wide ? 'max-w-2xl' : 'max-w-lg'),
        )}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-panel px-6 py-4">
          <h2 id={id} className="text-[18px] font-medium tracking-[-0.02em] text-ink">
            {title}
          </h2>
          <IconButton tone="bare" aria-label="Close" onClick={onClose}>
            <X className="size-5" aria-hidden />
          </IconButton>
        </div>
        {description && (
          <p id={`${id}-d`} className="px-6 pt-4 text-[14px] text-body">
            {description}
          </p>
        )}
        <div className="px-6 pt-4 pb-6">{children}</div>
      </motion.div>
    </div>
  )
}

/** Accessible dialog: traps focus, closes on Esc or backdrop, restores focus. `side` makes it a drawer. */
export function Modal({ open, ...props }: Props & { open: boolean }) {
  return createPortal(<AnimatePresence>{open && <Panel {...props} />}</AnimatePresence>, document.body)
}
