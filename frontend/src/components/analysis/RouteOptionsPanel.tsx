import { ArrowRight, Check, Clock3, GitCompareArrows, Route as RouteIcon } from 'lucide-react'
import type { RiskLevel, RouteAnalysis, RouteOption } from '../../types/api'
import { formatDuration, formatMiles, formatPercent, formatTime } from '../../lib/format'
import { RISK_META, riskDescription } from '../../lib/risk'
import { RiskBadge } from '../ui/RiskBadge'
import { ExposureBar } from './ExposureBar'
import { cn } from '../../lib/cn'

function statusLabel(route: RouteOption): string {
  if (route.status === 'RECOMMENDED') return 'Recommended'
  if (route.status === 'ALTERNATIVE') return 'Alternative'
  return 'Not recommended'
}

function RouteCard({
  route,
  selected,
  onSelect,
}: {
  route: RouteOption
  selected: boolean
  onSelect: () => void
}) {
  const isNoTravel = route.risk.no_travel_miles > 0.01
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'group relative w-full border-b border-line-soft px-4 py-4 text-left transition-colors last:border-b-0',
        selected ? 'bg-lime/[0.045]' : 'hover:bg-ink-850/60',
      )}
    >
      {selected && <span className="absolute inset-y-0 left-0 w-[2px] bg-lime" />}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              'flex h-6 w-6 items-center justify-center border font-mono text-[9px]',
              selected
                ? 'border-lime/50 bg-lime text-ink-950'
                : 'border-line bg-ink-850 text-muted',
            )}
          >
            {route.rank ?? route.sequence}
          </span>
          <div>
            <span className="block text-[13px] font-medium text-paper">{route.label}</span>
            <span
              className={cn(
                'mt-0.5 block font-mono text-[8px] uppercase tracking-[0.1em]',
                route.status === 'RECOMMENDED' ? 'text-lime' : 'text-faint',
              )}
            >
              {statusLabel(route)}
            </span>
          </div>
        </div>
        <RiskBadge level={route.highest_risk} size="xs" />
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-2 border-y border-line-soft py-2.5">
        <div>
          <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
            <RouteIcon className="h-2.5 w-2.5" /> Distance
          </span>
          <span className="tabular mt-1 block font-mono text-[11px] text-paper">
            {formatMiles(route.distance_miles)}
          </span>
        </div>
        <div>
          <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
            <Clock3 className="h-2.5 w-2.5" /> Drive
          </span>
          <span className="tabular mt-1 block font-mono text-[11px] text-paper">
            {formatDuration(route.duration_minutes)}
          </span>
        </div>
        <div>
          <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-faint">Arrive</span>
          <span className="tabular mt-1 block font-mono text-[11px] text-paper">
            {formatTime(route.arrival_at)}
          </span>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-mono text-[7px] uppercase tracking-[0.1em] text-faint">
            Risk mileage
          </span>
          <span className="tabular font-mono text-[8px] text-muted">
            {formatPercent(route.risk.forecast_coverage_pct, 0)} coverage
          </span>
        </div>
        <ExposureBar risk={route.risk} height="sm" />
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <span className="font-mono text-[8px] uppercase tracking-[0.05em] text-faint">
            Severe{' '}
            <span
              className={cn(
                'ml-0.5',
                route.risk.severe_miles > 0.01 ? 'text-signal-red' : 'text-muted',
              )}
            >
              {route.risk.severe_miles.toFixed(1)} mi
            </span>
          </span>
          <span className="font-mono text-[8px] uppercase tracking-[0.05em] text-faint">
            High{' '}
            <span
              className={cn(
                'ml-0.5',
                route.risk.high_miles > 0.01 ? 'text-signal-orange' : 'text-muted',
              )}
            >
              {route.risk.high_miles.toFixed(1)} mi
            </span>
          </span>
        </div>
        {isNoTravel && (
          <span className="border border-signal-red/40 bg-signal-deep/25 px-1.5 py-0.5 font-mono text-[7px] uppercase tracking-[0.1em] text-[#FF8A81]">
            No travel
          </span>
        )}
        {selected && <Check className="h-3 w-3 shrink-0 text-lime" />}
      </div>
    </button>
  )
}

function SelectedRouteDetail({ route }: { route: RouteOption }) {
  const totalDanger = route.risk.high_miles + route.risk.severe_miles + route.risk.no_travel_miles
  return (
    <div className="border-t border-line-soft bg-ink-950/40 p-4">
      <div className="flex items-center justify-between">
        <span className="tech-label text-[8px]">Selected option</span>
        <span
          className="font-mono text-[8px] uppercase tracking-[0.08em]"
          style={{ color: RISK_META[route.highest_risk].color }}
        >
          {RISK_META[route.highest_risk].label}
        </span>
      </div>
      <p className="mt-2.5 text-[11px] leading-5 text-muted">
        {riskDescription(route.highest_risk)}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden border border-line bg-line">
        <div className="bg-ink-900 p-2.5">
          <span className="font-mono text-[7px] uppercase tracking-[0.1em] text-faint">
            Hazard miles
          </span>
          <span className="tabular mt-1 block font-mono text-[12px] text-paper">
            {totalDanger.toFixed(1)} mi
          </span>
        </div>
        <div className="bg-ink-900 p-2.5">
          <span className="font-mono text-[7px] uppercase tracking-[0.1em] text-faint">
            Weighted risk
          </span>
          <span className="tabular mt-1 block font-mono text-[12px] text-paper">
            {route.risk.average_risk_score?.toFixed(2) ?? '—'} / 5
          </span>
        </div>
      </div>
      <p className="mt-3 border-t border-line-soft pt-3 text-[9px] leading-4 text-faint">
        Rank {route.rank ?? route.sequence} of {route.status === 'RECOMMENDED' ? 'all options' : 'all options'} under
        severe miles → high miles → weighted risk → drive time.
      </p>
    </div>
  )
}

export function RouteOptionsPanel({
  analysis,
  selectedRoute,
  onSelectRoute,
}: {
  analysis: RouteAnalysis
  selectedRoute: RouteOption
  onSelectRoute: (routeId: string) => void
}) {
  return (
    <div className="flex h-full flex-col border border-line bg-ink-900 bg-panel-sheen">
      <div className="flex items-center justify-between border-b border-line-soft px-4 py-3.5">
        <div>
          <p className="tech-label mb-1 text-[8px]">Alternatives</p>
          <h2 className="text-[15px] font-medium tracking-tight text-paper">Route options</h2>
        </div>
        <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
          <GitCompareArrows className="h-3 w-3" /> {analysis.routes.length} real
        </span>
      </div>
      <div className="flex-1">
        {analysis.routes.map((route) => (
          <RouteCard
            key={route.id}
            route={route}
            selected={route.id === selectedRoute.id}
            onSelect={() => onSelectRoute(route.id)}
          />
        ))}
      </div>
      <SelectedRouteDetail route={selectedRoute} />
      {analysis.routes.length === 1 && (
        <div className="flex items-start gap-2 border-t border-line-soft px-4 py-3 text-[9px] leading-4 text-faint">
          <ArrowRight className="mt-0.5 h-3 w-3 shrink-0" />
          Only one distinct route was returned. No alternatives were fabricated.
        </div>
      )}
    </div>
  )
}

export function riskLabelText(level: RiskLevel): string {
  return level === 'NO_TRAVEL' ? 'No travel' : RISK_META[level].label
}
