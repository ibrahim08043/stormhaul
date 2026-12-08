import { useMemo, useState } from 'react'
import { ChevronRight, Filter, MapPin } from 'lucide-react'
import type { RouteOption, WeatherCheckpoint } from '../../types/api'
import { RiskBadge } from '../ui/RiskBadge'
import { formatMiles, formatTime } from '../../lib/format'
import { isHazardous, RISK_META, RISK_ORDER } from '../../lib/risk'
import { cn } from '../../lib/cn'

type FilterMode = 'all' | 'hazards'

function factorDriver(checkpoint: WeatherCheckpoint) {
  const factors = [
    { key: 'wind', label: 'Wind', level: checkpoint.risk_factors.wind },
    { key: 'rain', label: 'Rain', level: checkpoint.risk_factors.rain },
    { key: 'snow', label: 'Snow', level: checkpoint.risk_factors.snow },
  ]
  return factors.reduce((highest, factor) =>
    RISK_ORDER[factor.level] > RISK_ORDER[highest.level] ? factor : highest,
  )
}

function WeatherDatum({
  value,
  unit,
  level,
}: {
  value: number | null
  unit: string
  level: WeatherCheckpoint['risk_factors']['wind']
}) {
  if (value === null) {
    return <span className="font-mono text-[10px] text-faint">—</span>
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="h-1 w-1 rounded-full"
        style={{ backgroundColor: RISK_META[level].color }}
      />
      <span className="tabular font-mono text-[10px] text-muted">
        {value.toFixed(unit === 'mph' ? 0 : 2)}
      </span>
      <span className="font-mono text-[7px] text-faint">{unit}</span>
    </span>
  )
}

export function CheckpointTable({
  route,
  selectedCheckpointId,
  onSelectCheckpoint,
}: {
  route: RouteOption
  selectedCheckpointId: string | null
  onSelectCheckpoint: (checkpointId: string) => void
}) {
  const [filter, setFilter] = useState<FilterMode>('all')
  const checkpoints = useMemo(() => {
    if (filter === 'hazards') {
      return route.checkpoints.filter((checkpoint) =>
        isHazardous(checkpoint.load_adjusted_risk),
      )
    }
    return route.checkpoints
  }, [route.checkpoints, filter])
  const hazardCount = route.checkpoints.filter((checkpoint) =>
    isHazardous(checkpoint.load_adjusted_risk),
  ).length

  return (
    <div className="border border-line bg-ink-900 bg-panel-sheen">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3.5 sm:px-5">
        <div>
          <p className="tech-label mb-1 text-[8px]">Checkpoint dossier</p>
          <h2 className="text-[15px] font-medium tracking-tight text-paper">
            Saved ETA assessment
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
            <Filter className="h-3 w-3" />
            {filter === 'all' ? `${checkpoints.length} checkpoints` : `${hazardCount} hazardous`}
          </span>
          <div className="flex border border-line">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'hazards', label: 'Hazards' },
              ] as { key: FilterMode; label: string }[]
            ).map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setFilter(option.key)}
                className={cn(
                  'h-7 border-r border-line px-2.5 font-mono text-[8px] uppercase tracking-[0.08em] transition-colors last:border-r-0',
                  filter === option.key
                    ? 'bg-ink-750 text-paper'
                    : 'text-faint hover:text-muted',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 border-b border-line-soft bg-ink-950/30 px-4 py-2 sm:px-5">
        <MapPin className="h-3 w-3 shrink-0 text-lime" />
        <p className="text-[9px] leading-4 text-faint">
          Each row uses the forecast nearest that checkpoint&apos;s own ETA — not the map
          scrubber time. Select a row or map checkpoint to inspect it.
        </p>
      </div>

      {checkpoints.length === 0 ? (
        <div className="flex min-h-[150px] flex-col items-center justify-center px-5 py-8 text-center">
          <p className="text-[12px] text-paper">
            {filter === 'hazards'
              ? 'No hazardous checkpoints on this route.'
              : 'No checkpoints are available for this route.'}
          </p>
          <p className="mt-1.5 max-w-md text-[10px] leading-4 text-faint">
            {filter === 'hazards'
              ? 'That does not constitute a safety clearance; review the full checkpoint dossier and forecast coverage.'
              : 'Re-run the analysis if this persists.'}
          </p>
          {filter === 'hazards' && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="mt-4 font-mono text-[9px] uppercase tracking-[0.08em] text-lime hover:text-lime-soft"
            >
              Show all checkpoints
            </button>
          )}
        </div>
      ) : (
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-line bg-ink-900">
                <th className="px-4 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.11em] text-faint sm:px-5">
                  Checkpoint / mile
                </th>
                <th className="px-3 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.11em] text-faint">
                  ETA local
                </th>
                <th className="px-3 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.11em] text-faint">
                  Wind
                </th>
                <th className="px-3 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.11em] text-faint">
                  Rain
                </th>
                <th className="px-3 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.11em] text-faint">
                  Snow
                </th>
                <th className="px-3 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.11em] text-faint">
                  Weather
                </th>
                <th className="px-3 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.11em] text-faint">
                  Load adjusted
                </th>
                <th className="w-10 px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {checkpoints.map((checkpoint) => {
                const driver = factorDriver(checkpoint)
                const selected = checkpoint.id === selectedCheckpointId
                return (
                  <tr
                    key={checkpoint.id}
                    tabIndex={0}
                    aria-label={`Checkpoint ${checkpoint.sequence}, ${checkpoint.load_adjusted_risk} risk, open dossier`}
                    onClick={() => onSelectCheckpoint(checkpoint.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        onSelectCheckpoint(checkpoint.id)
                      }
                    }}
                    className={cn(
                      'group cursor-pointer border-b border-line-soft outline-none transition-colors last:border-b-0 focus-visible:bg-ink-800',
                      selected ? 'bg-lime/[0.055]' : 'hover:bg-ink-850/65',
                    )}
                  >
                    <td className="px-4 py-2.5 sm:px-5">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            'flex h-6 w-7 items-center justify-center border font-mono text-[9px]',
                            selected
                              ? 'border-lime/40 bg-lime/10 text-lime'
                              : 'border-line bg-ink-850 text-muted',
                          )}
                        >
                          {checkpoint.sequence}
                        </span>
                        <div>
                          <span className="tabular block font-mono text-[10px] text-paper">
                            {formatMiles(checkpoint.distance_miles)}
                          </span>
                          <span className="mt-0.5 block font-mono text-[7px] uppercase tracking-[0.06em] text-faint">
                            +{checkpoint.represented_miles.toFixed(1)} mi segment
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="tabular whitespace-nowrap px-3 py-2.5 font-mono text-[10px] text-muted">
                      {checkpoint.forecast_available ? formatTime(checkpoint.eta) : '—'}
                      <span className="ml-1 text-[7px] text-faint">LCL</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <WeatherDatum
                        value={checkpoint.wind_mph}
                        unit="mph"
                        level={checkpoint.risk_factors.wind}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <WeatherDatum
                        value={checkpoint.rain_in_hr}
                        unit="in/h"
                        level={checkpoint.risk_factors.rain}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <WeatherDatum
                        value={checkpoint.snow_in_hr}
                        unit="in/h"
                        level={checkpoint.risk_factors.snow}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <RiskBadge level={checkpoint.weather_risk} size="xs" />
                        <span className="font-mono text-[7px] uppercase tracking-[0.06em] text-faint">
                          {checkpoint.forecast_available ? `${driver.label} driver` : 'No forecast'}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <RiskBadge level={checkpoint.load_adjusted_risk} size="xs" />
                        {checkpoint.load_adjustment ? (
                          <span className="font-mono text-[7px] uppercase tracking-[0.06em] text-signal-orange">
                            Load floor: {checkpoint.load_adjustment.replace('_', ' ')}
                          </span>
                        ) : (
                          <span className="font-mono text-[7px] uppercase tracking-[0.06em] text-faint">
                            No uplift
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <ChevronRight
                        className={cn(
                          'h-3.5 w-3.5 transition-colors',
                          selected ? 'text-lime' : 'text-faint group-hover:text-muted',
                        )}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
