import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface PageHeaderProps {
  index: string
  eyebrow: string
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
}

export function PageHeader({
  index,
  eyebrow,
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'mb-6 flex flex-col gap-5 border-b border-line-soft pb-6 lg:flex-row lg:items-end lg:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-6 min-w-6 items-center justify-center border border-line bg-ink-850 px-1.5 font-mono text-[9px] text-lime">
            {index}
          </span>
          <span className="tech-label">{eyebrow}</span>
          <span className="hidden h-px w-12 bg-line sm:block" />
        </div>
        <h1 className="max-w-4xl text-balance font-display text-[2rem] font-medium leading-[1.08] tracking-[-0.035em] text-paper sm:text-[2.6rem]">
          {title}
        </h1>
        {description && (
          <p className="mt-3 max-w-2xl text-[13px] leading-6 text-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  )
}
