import { RISK_LEVELS, RISK_META } from '../../lib/risk'
import type { RouteRisk } from '../../types/api'
import { cn } from '../../lib/cn'

const keys: { key: keyof RouteRisk; level: (typeof RISK_LEVELS)[number] }[] = [
  { key: 'low_miles', level: 'LOW' },
  { key: 'moderate_miles', level: 'MODERATE' },
  { key: 'high_miles', level: 'HIGH' },
  { key: 'severe_miles', level: 'SEVERE' },
  { key: 'no_travel_miles', level: 'NO_TRAVEL' },
  { key: 'unknown_miles', level: 'UNKNOWN' },
]

export function ExposureBar({
  risk,
  className,
  height = 'md',
}: {
  risk: RouteRisk
  className?: string
  height?: 'sm' | 'md' | 'lg'
}) {
  const total = keys.reduce((sum, item) => sum + Number(risk[item.key] ?? 0), 0)
  return (
    <div
      className={cn(
        'flex w-full overflow-hidden bg-ink-800',
        height === 'sm' && 'h-1',
        height === 'md' && 'h-1.5',
        height === 'lg' && 'h-3',
        className,
      )}
      aria-label="Risk mileage distribution"
      role="img"
    >
      {keys.map((item) => {
        const value = Number(risk[item.key] ?? 0)
        if (!Number.isFinite(value) || value <= 0) return null
        return (
          <span
            key={item.level}
            className="block h-full"
            style={{
              width: `${(value / Math.max(total, 0.0001)) * 100}%`,
              backgroundColor: RISK_META[item.level].color,
              backgroundImage:
                item.level === 'UNKNOWN'
                  ? 'repeating-linear-gradient(135deg, transparent 0 3px, rgba(16,17,15,.4) 3px 5px)'
                  : undefined,
            }}
            title={`${RISK_META[item.level].label}: ${value.toFixed(1)} mi`}
          />
        )
      })}
      {total === 0 && <span className="h-full w-full bg-ink-750" />}
    </div>
  )
}

export function ExposureLegend({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      {RISK_LEVELS.map((level) => (
        <span key={level} className="flex items-center gap-1.5">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: RISK_META[level].color }}
          />
          <span className="font-mono text-[8px] uppercase tracking-[0.06em] text-faint">
            {level === 'NO_TRAVEL' ? 'No travel' : level}
          </span>
        </span>
      ))}
    </div>
  )
}
