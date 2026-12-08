import { riskMeta } from '../../lib/risk'
import type { RiskLevel } from '../../types/api'
import { cn } from '../../lib/cn'

interface RiskBadgeProps {
  level: RiskLevel
  size?: 'xs' | 'sm' | 'md'
  withDot?: boolean
  className?: string
}

export function RiskBadge({
  level,
  size = 'sm',
  withDot = true,
  className,
}: RiskBadgeProps) {
  const meta = riskMeta(level)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm border font-mono font-medium uppercase leading-none tracking-[0.1em]',
        meta.bgClass,
        meta.borderClass,
        meta.textClass,
        size === 'xs' && 'px-1.5 py-1 text-[9px]',
        size === 'sm' && 'px-2 py-1.5 text-[10px]',
        size === 'md' && 'px-2.5 py-2 text-[11px]',
        className,
      )}
      title={meta.label}
    >
      {withDot && (
        <span
          aria-hidden
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: meta.color }}
        />
      )}
      {level === 'NO_TRAVEL' ? 'NO TRAVEL' : level}
    </span>
  )
}
