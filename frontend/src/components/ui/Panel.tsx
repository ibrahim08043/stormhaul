import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'

export function Panel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <section className={cn('panel', className)} {...props} />
}

export function PanelHeader({
  eyebrow,
  title,
  meta,
  action,
  className,
}: {
  eyebrow?: string
  title: ReactNode
  meta?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex min-h-[58px] flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3 sm:px-5',
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow && <p className="tech-label mb-1 text-[9px]">{eyebrow}</p>}
        <h2 className="truncate text-base font-medium tracking-tight text-paper">{title}</h2>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {meta}
        {action}
      </div>
    </div>
  )
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <span className="h-1 w-1 bg-lime" aria-hidden />
      <span className="tech-label">{children}</span>
      <span className="hairline flex-1" aria-hidden />
    </div>
  )
}
