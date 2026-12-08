import { ArrowUpRight, ListFilter } from 'lucide-react'
import type { RouteOption } from '../../types/api'
import { RiskBadge } from '../ui/RiskBadge'
import { ExposureBar } from './ExposureBar'
import { formatDuration, formatMiles, formatPercent, formatTime } from '../../lib/format'
import { cn } from '../../lib/cn'

export function ComparisonTable({
  routes,
  selectedRouteId,
  onSelectRoute,
}: {
  routes: RouteOption[]
  selectedRouteId: string
  onSelectRoute: (routeId: string) => void
}) {
  return (
    <div className="border border-line bg-ink-900 bg-panel-sheen">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3.5 sm:px-5">
        <div>
          <p className="tech-label mb-1 text-[8px]">Ranking ledger</p>
          <h2 className="text-[15px] font-medium tracking-tight text-paper">
            Route comparison
          </h2>
        </div>
        <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
          <ListFilter className="h-3 w-3" />
          Severe miles → high miles → weighted risk → drive time
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line-soft bg-ink-950/35">
              {[
                'Rank / route',
                'Status',
                'Distance',
                'Drive',
                'Arrive',
                'Exposure',
                'Severe',
                'High',
                'Weighted risk',
                'Coverage',
                '',
              ].map((label) => (
                <th
                  key={label}
                  className="px-3 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.11em] text-faint first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {routes.map((route) => {
              const selected = route.id === selectedRouteId
              return (
                <tr
                  key={route.id}
                  onClick={() => onSelectRoute(route.id)}
                  className={cn(
                    'cursor-pointer border-b border-line-soft transition-colors last:border-b-0',
                    selected ? 'bg-lime/[0.045]' : 'hover:bg-ink-850/60',
                  )}
                >
                  <td className="px-3 py-3.5 pl-4 sm:pl-5">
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
                      <button
                        type="button"
                        onClick={() => onSelectRoute(route.id)}
                        className="whitespace-nowrap text-[12px] font-medium text-paper hover:text-lime"
                      >
                        {route.label}
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="flex flex-col items-start gap-1">
                      <RiskBadge level={route.highest_risk} size="xs" />
                      {route.status === 'RECOMMENDED' && (
                        <span className="font-mono text-[7px] uppercase tracking-[0.08em] text-lime">
                          Ranked first
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="tabular whitespace-nowrap px-3 py-3.5 font-mono text-[10px] text-muted">
                    {formatMiles(route.distance_miles)}
                  </td>
                  <td className="tabular whitespace-nowrap px-3 py-3.5 font-mono text-[10px] text-muted">
                    {formatDuration(route.duration_minutes)}
                  </td>
                  <td className="tabular whitespace-nowrap px-3 py-3.5 font-mono text-[10px] text-muted">
                    {formatTime(route.arrival_at)}
                  </td>
                  <td className="min-w-[120px] px-3 py-3.5">
                    <ExposureBar risk={route.risk} height="sm" />
                    <div className="mt-1.5 flex justify-between font-mono text-[7px] uppercase tracking-[0.06em] text-faint">
                      <span>{route.checkpoint_count} CP</span>
                      <span>{formatPercent(route.risk.forecast_coverage_pct, 0)}</span>
                    </div>
                  </td>
                  <td className="tabular whitespace-nowrap px-3 py-3.5 font-mono text-[10px] text-signal-red">
                    {route.risk.severe_miles.toFixed(1)} mi
                  </td>
                  <td className="tabular whitespace-nowrap px-3 py-3.5 font-mono text-[10px] text-signal-orange">
                    {route.risk.high_miles.toFixed(1)} mi
                  </td>
                  <td className="tabular whitespace-nowrap px-3 py-3.5 font-mono text-[10px] text-muted">
                    {route.risk.average_risk_score?.toFixed(2) ?? '—'}
                    <span className="text-[8px] text-faint"> / 5</span>
                  </td>
                  <td className="tabular whitespace-nowrap px-3 py-3.5 font-mono text-[10px] text-muted">
                    {formatPercent(route.risk.forecast_coverage_pct, 0)}
                  </td>
                  <td className="px-3 py-3.5 pr-4 sm:pr-5">
                    <ArrowUpRight
                      className={cn(
                        'h-3.5 w-3.5 transition-colors',
                        selected ? 'text-lime' : 'text-faint',
                      )}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line-soft px-4 py-3 text-[9px] leading-4 text-faint sm:px-5">
        Ranking uses exposed mileage from checkpoint intervals, not raw distance. A recommendation
        identifies the least-risk available option; it is not a guarantee of safe conditions.
      </p>
    </div>
  )
}
