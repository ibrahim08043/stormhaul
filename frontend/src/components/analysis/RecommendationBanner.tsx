import {
  ArrowRight,
  CheckCircle2,
  CloudOff,
  OctagonAlert,
  ShieldAlert,
} from 'lucide-react'
import type { RouteAnalysis, RouteOption } from '../../types/api'
import { formatDuration, formatMiles, formatPercent } from '../../lib/format'
import { cn } from '../../lib/cn'

export function RecommendationBanner({
  analysis,
  recommendedRoute,
  onSelectRoute,
}: {
  analysis: RouteAnalysis
  recommendedRoute?: RouteOption
  onSelectRoute: (routeId: string) => void
}) {
  const noTravel = analysis.recommendation.no_travel_warning.trim().length > 0
  return (
    <section
      aria-label="Recommendation"
      className={cn(
        'relative overflow-hidden border bg-ink-900',
        noTravel
          ? 'border-signal-red/35 bg-[linear-gradient(110deg,rgba(167,15,24,0.12),rgba(25,27,23,0.9)_55%)]'
          : 'border-lime/25 bg-[linear-gradient(110deg,rgba(216,255,62,0.055),rgba(25,27,23,0.9)_60%)]',
      )}
    >
      <div
        className="absolute inset-y-0 left-0 w-[2px]"
        style={{ backgroundColor: noTravel ? '#FF4D42' : '#D8FF3E' }}
      />
      <div className="grid gap-5 px-5 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="flex items-start gap-4">
          <div
            className={cn(
              'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center border',
              noTravel
                ? 'border-signal-red/35 bg-signal-deep/20 text-[#FF7A70]'
                : 'border-lime/30 bg-lime/[0.06] text-lime',
            )}
          >
            {noTravel ? (
              <OctagonAlert className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'font-mono text-[8px] uppercase tracking-[0.16em]',
                  noTravel ? 'text-[#FF7A70]' : 'text-lime',
                )}
              >
                {noTravel ? 'Dispatch safety hold' : 'Safety-first recommendation'}
              </span>
              {analysis.provider.routing_fallback && (
                <span className="border border-signal-amber/25 bg-signal-amber/[0.045] px-2 py-0.5 font-mono text-[7px] uppercase tracking-[0.08em] text-signal-amber">
                  OSRM fallback provider
                </span>
              )}
            </div>
            <h2 className="mt-2 max-w-4xl font-display text-[1.35rem] leading-tight tracking-[-0.025em] text-paper sm:text-[1.55rem]">
              {noTravel
                ? analysis.summary.all_routes_have_no_travel
                  ? 'Every returned option carries NO TRAVEL exposure.'
                  : 'The least-risk option still contains NO TRAVEL exposure.'
                : `${recommendedRoute?.label ?? analysis.summary.recommended_label ?? 'The top-ranked option'} is the least-risk available option.`}
            </h2>
            {noTravel ? (
              <p className="mt-2 max-w-4xl text-[11px] leading-5 text-[#E7B7B2]">
                {analysis.recommendation.no_travel_warning}
              </p>
            ) : (
              <p className="mt-2 max-w-4xl text-[11px] leading-5 text-muted">
                {analysis.recommendation.explanation}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
              {recommendedRoute && (
                <>
                  <span>{formatMiles(recommendedRoute.distance_miles)}</span>
                  <span>{formatDuration(recommendedRoute.duration_minutes)}</span>
                  <span>
                    {recommendedRoute.risk.severe_miles.toFixed(1)} severe mi ·{' '}
                    {recommendedRoute.risk.high_miles.toFixed(1)} high mi
                  </span>
                  <span>{formatPercent(recommendedRoute.risk.forecast_coverage_pct, 0)} forecast coverage</span>
                </>
              )}
              {analysis.routes.length === 1 && <span>Only one distinct route returned</span>}
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-[9px] leading-4 text-faint">
              <ShieldAlert className="mt-0.5 h-2.5 w-2.5 shrink-0" />
              Ranking identifies the least-risk available ordering. It is not a safety clearance.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 lg:min-w-[210px]">
          {recommendedRoute && (
            <button
              type="button"
              onClick={() => onSelectRoute(recommendedRoute.id)}
              className={cn(
                'flex h-10 items-center justify-between gap-3 border px-3.5 font-mono text-[9px] uppercase tracking-[0.08em] transition-colors',
                noTravel
                  ? 'border-signal-red/25 bg-ink-950/30 text-[#E7B7B2] hover:border-signal-red/50 hover:text-paper'
                  : 'border-lime/25 bg-lime/[0.05] text-lime hover:border-lime/50 hover:bg-lime/[0.09]',
              )}
            >
              Inspect {recommendedRoute.label}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {analysis.recommendation.forecast_warning && (
        <div className="flex items-start gap-2.5 border-t border-signal-amber/20 bg-signal-amber/[0.035] px-5 py-3 text-[10px] leading-4 text-[#D6BF88] sm:px-6">
          <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {analysis.recommendation.forecast_warning}
        </div>
      )}
    </section>
  )
}
