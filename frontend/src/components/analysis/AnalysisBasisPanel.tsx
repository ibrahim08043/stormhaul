import {
  CloudSun,
  Database,
  Gauge,
  MapPinned,
  ShieldAlert,
  Timer,
  Weight,
} from 'lucide-react'
import type { RouteAnalysis, RouteOption } from '../../types/api'
import { formatDateTime, formatMiles, formatPercent, formatTime, formatWeight } from '../../lib/format'
import { ExposureBar, ExposureLegend } from './ExposureBar'
import { cn } from '../../lib/cn'

function MetaRow({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: typeof Gauge
  label: string
  value: string
  detail?: string
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3">
      <span className="flex items-center gap-2 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
        <Icon className="h-3 w-3" /> {label}
      </span>
      <span className="text-right">
        <span className="tabular block font-mono text-[10px] text-paper">{value}</span>
        {detail && <span className="mt-0.5 block text-[8px] text-faint">{detail}</span>}
      </span>
    </div>
  )
}

export function AnalysisBasisPanel({
  analysis,
  route,
}: {
  analysis: RouteAnalysis
  route: RouteOption
}) {
  const unknownCount = route.checkpoints.filter(
    (checkpoint) => checkpoint.load_adjusted_risk === 'UNKNOWN',
  ).length
  return (
    <div className="flex h-full flex-col border border-line bg-ink-900 bg-panel-sheen">
      <div className="flex items-center justify-between border-b border-line-soft px-4 py-3.5 sm:px-5">
        <div>
          <p className="tech-label mb-1 text-[8px]">Assessment basis</p>
          <h2 className="text-[15px] font-medium tracking-tight text-paper">
            Saved decision record
          </h2>
        </div>
        <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
          <Database className="h-3 w-3" /> Persisted
        </span>
      </div>

      <div className="divide-y divide-line-soft">
        <MetaRow
          icon={Timer}
          label="Departure"
          value={formatDateTime(analysis.departure_datetime, { year: undefined })}
          detail={`${formatTime(analysis.departure_datetime)} local`}
        />
        <MetaRow
          icon={Gauge}
          label="Route"
          value={`${formatMiles(route.distance_miles)} · ${formatTime(route.arrival_at)} arrival`}
          detail={`${route.checkpoint_count} ETA checkpoints`}
        />
        <MetaRow
          icon={Weight}
          label="Load envelope"
          value={formatWeight(analysis.load_weight_lbs)}
          detail={analysis.load_weight_lbs > 40_000 ? 'Heavy load uplift active' : 'No heavy-load uplift'}
        />
        <MetaRow
          icon={MapPinned}
          label="Sampling"
          value={`Every ${analysis.checkpoint_interval_miles} mi`}
          detail={`${formatPercent(route.risk.forecast_coverage_pct, 0)} forecast coverage`}
        />
        <MetaRow
          icon={CloudSun}
          label="Weather"
          value={analysis.provider.weather}
          detail="Forecast matched to each checkpoint ETA"
        />
        <MetaRow
          icon={ShieldAlert}
          label="Routing"
          value={analysis.provider.routing_label}
          detail={
            analysis.provider.routing_fallback
              ? 'Public fallback — not production dispatch grade'
              : 'Primary routing provider'
          }
        />
      </div>

      <div className="mt-auto border-t border-line-soft px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between">
          <span className="tech-label text-[8px]">Selected route exposure</span>
          <span
            className={cn(
              'font-mono text-[8px] uppercase tracking-[0.08em]',
              unknownCount > 0 ? 'text-signal-amber' : 'text-faint',
            )}
          >
            {unknownCount > 0 ? `${unknownCount} UNKNOWN CP` : 'All CP scored'}
          </span>
        </div>
        <div className="mt-2.5">
          <ExposureBar risk={route.risk} height="lg" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="border border-line bg-ink-950/35 p-2.5">
            <p className="font-mono text-[7px] uppercase tracking-[0.08em] text-faint">No travel</p>
            <p className="tabular mt-1 font-mono text-[11px] text-[#FF7A70]">
              {route.risk.no_travel_miles.toFixed(1)} mi
            </p>
          </div>
          <div className="border border-line bg-ink-950/35 p-2.5">
            <p className="font-mono text-[7px] uppercase tracking-[0.08em] text-faint">Severe</p>
            <p className="tabular mt-1 font-mono text-[11px] text-signal-red">
              {route.risk.severe_miles.toFixed(1)} mi
            </p>
          </div>
          <div className="border border-line bg-ink-950/35 p-2.5">
            <p className="font-mono text-[7px] uppercase tracking-[0.08em] text-faint">High</p>
            <p className="tabular mt-1 font-mono text-[11px] text-signal-orange">
              {route.risk.high_miles.toFixed(1)} mi
            </p>
          </div>
        </div>
        <ExposureLegend className="mt-3" />
        <p className="mt-3 border-t border-line-soft pt-3 text-[9px] leading-4 text-faint">
          Risk mileage is apportioned from checkpoint intervals. Forecast-missing miles remain
          UNKNOWN and are excluded from the weighted average.
        </p>
      </div>
    </div>
  )
}
