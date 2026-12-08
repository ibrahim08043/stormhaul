import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Info,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
} from 'lucide-react'
import type { WeatherSnapshot } from '../../types/api'
import {
  formatDecimal,
  formatPercent,
  formatSignedHours,
  formatTime,
} from '../../lib/format'
import { RiskBadge } from '../ui/RiskBadge'
import { cn } from '../../lib/cn'

interface ForecastTimelineProps {
  hour: number
  maxHour?: number
  onChange: (hour: number) => void
  snapshot?: WeatherSnapshot
  snapshotIsCurrent: boolean
  isLoading: boolean
  isError: boolean
  onRetry: () => void
  departureIso: string
}

export function ForecastTimeline({
  hour,
  maxHour = 48,
  onChange,
  snapshot,
  snapshotIsCurrent,
  isLoading,
  isError,
  onRetry,
  departureIso,
}: ForecastTimelineProps) {
  const [playing, setPlaying] = useState(false)
  const current = snapshotIsCurrent ? snapshot : undefined
  const targetTime = new Date(
    new Date(departureIso).getTime() + hour * 60 * 60 * 1000,
  ).toISOString()

  useEffect(() => {
    if (!playing) return
    if (hour >= maxHour) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(() => {
      onChange(Math.min(hour + 1, maxHour))
    }, 1300)
    return () => window.clearTimeout(timer)
  }, [playing, hour, maxHour, onChange])

  return (
    <div className="border-t border-line-soft bg-ink-950/45 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="tech-label mb-0 text-[9px]">Corridor forecast scrubber</span>
          <span className="hidden items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-faint sm:flex">
            <Info className="h-2.5 w-2.5" />
            Preview time slice — not the saved ETA assessment
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted">
            {formatSignedHours(hour)}
          </span>
          <button
            type="button"
            onClick={() => setPlaying((value) => !value)}
            aria-label={playing ? 'Pause forecast time scrubber' : 'Play forecast time scrubber'}
            className="flex h-7 w-7 items-center justify-center border border-line bg-ink-850 text-muted transition-colors hover:border-lime/50 hover:text-lime"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
        </div>
      </div>

      <div className="mt-3.5">
        <input
          type="range"
          min={0}
          max={maxHour}
          step={1}
          value={hour}
          aria-label="Forecast time offset in hours"
          aria-valuetext={`${hour} hours after departure, ${formatTime(targetTime)} local`}
          onChange={(event) => {
            setPlaying(false)
            onChange(Number(event.target.value))
          }}
          style={{
            ['--range-progress' as string]: `${(hour / maxHour) * 100}%`,
          }}
          className="forecast-range"
        />
        <div className="mt-1 flex justify-between font-mono text-[8px] uppercase tracking-[0.06em] text-faint">
          <span>Departure</span>
          <span>+12h</span>
          <span>+24h</span>
          <span>+36h</span>
          <span>+48h</span>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 border-t border-line-soft pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted">
            Valid {formatTime(targetTime)} local
          </span>
          {isLoading ? (
            <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
              <LoaderCircle className="h-3 w-3 animate-spin" /> Sampling corridor
            </span>
          ) : isError ? (
            <button
              type="button"
              onClick={onRetry}
              className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-[#FF8A81] hover:text-paper"
            >
              <RefreshCw className="h-3 w-3" /> Forecast unavailable · retry
            </button>
          ) : current ? (
            <>
              <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
                <span className="h-1.5 w-1.5 rounded-full bg-lime" />
                {current.corridor.grid_points_returned} samples · {formatPercent(current.corridor.checkpoint_coverage_pct, 0)} CP coverage
              </span>
              <RiskBadge level={current.preview.highest_risk} size="xs" />
            </>
          ) : (
            <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
              Awaiting forecast snapshot
            </span>
          )}
        </div>
        {current && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[8px] uppercase tracking-[0.06em] text-faint">
            <span>
              Mean wind{' '}
              <span className="text-muted">
                {formatDecimal(current.preview.average_wind_mph, 0)} mph
              </span>
            </span>
            <span>
              Peak rain{' '}
              <span className="text-muted">
                {formatDecimal(current.preview.max_rain_in_hr, 2)} in/h
              </span>
            </span>
            <span>
              Peak snow{' '}
              <span className="text-muted">
                {formatDecimal(current.preview.max_snow_in_hr, 1)} in/h
              </span>
            </span>
          </div>
        )}
      </div>

      {current && current.reason && (
        <p className="mt-3 flex items-start gap-2 border border-signal-amber/20 bg-signal-amber/[0.035] px-3 py-2 text-[9px] leading-4 text-[#D6BF88]">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {current.reason}
        </p>
      )}
      {current && !current.reason && (
        <p className="mt-2.5 text-[9px] leading-4 text-faint">
          {current.interpretation}
        </p>
      )}
      <div
        className={cn(
          'mt-2 flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.07em] text-faint',
          isError && 'text-[#D6BF88]',
        )}
      >
        <span className="h-1 w-1 bg-lime" />
        Saved assessment uses each checkpoint ETA. The heatmap uses the selected absolute time.
      </div>
    </div>
  )
}
