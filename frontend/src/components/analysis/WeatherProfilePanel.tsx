import { useState } from 'react'
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import { CloudRain, Snowflake, Wind } from 'lucide-react'
import type { RouteOption, WeatherCheckpoint } from '../../types/api'
import { formatDecimal, formatMiles, formatPercent } from '../../lib/format'
import { isHazardous, RISK_META } from '../../lib/risk'
import { ExposureLegend } from './ExposureBar'
import { cn } from '../../lib/cn'

type Metric = 'wind' | 'rain' | 'snow'

interface WeatherPoint {
  sequence: number
  distance: number
  label: string
  wind: number | null
  rain: number | null
  snow: number | null
  risk: WeatherCheckpoint['load_adjusted_risk']
}

const metrics: Record<
  Metric,
  {
    label: string
    unit: string
    color: string
    key: 'wind' | 'rain' | 'snow'
    thresholds: { value: number; color: string }[]
    domain: [number, number]
  }
> = {
  wind: {
    label: 'Wind',
    unit: 'mph',
    color: '#D8FF3E',
    key: 'wind',
    thresholds: [
      { value: 25, color: RISK_META.MODERATE.color },
      { value: 35, color: RISK_META.HIGH.color },
      { value: 45, color: RISK_META.SEVERE.color },
      { value: 55, color: RISK_META.NO_TRAVEL.color },
    ],
    domain: [0, 60],
  },
  rain: {
    label: 'Rain',
    unit: 'in/h',
    color: '#73B9FF',
    key: 'rain',
    thresholds: [
      { value: 0.1, color: RISK_META.MODERATE.color },
      { value: 0.25, color: RISK_META.HIGH.color },
      { value: 0.5, color: RISK_META.SEVERE.color },
      { value: 1, color: RISK_META.NO_TRAVEL.color },
    ],
    domain: [0, 1.1],
  },
  snow: {
    label: 'Snow',
    unit: 'in/h',
    color: '#F2F0E8',
    key: 'snow',
    thresholds: [
      { value: 0.5, color: RISK_META.MODERATE.color },
      { value: 1, color: RISK_META.HIGH.color },
      { value: 2, color: RISK_META.SEVERE.color },
      { value: 3, color: RISK_META.NO_TRAVEL.color },
    ],
    domain: [0, 3.3],
  },
}

function WeatherTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null
  const point = payload[0]?.payload as WeatherPoint | undefined
  if (!point) return null
  const meta = RISK_META[point.risk]
  return (
    <div className="border border-line bg-ink-950/95 px-3 py-2 shadow-panel">
      <p className="font-mono text-[9px] uppercase tracking-[0.08em] text-paper">
        CP {point.sequence} · {formatMiles(point.distance)}
      </p>
      <div className="mt-2 space-y-1 font-mono text-[9px] text-muted">
        <p>Wind · {formatDecimal(point.wind, 1)} mph</p>
        <p>Rain · {formatDecimal(point.rain, 2)} in/h</p>
        <p>Snow · {formatDecimal(point.snow, 1)} in/h</p>
      </div>
      <p
        className="mt-2 border-t border-line-soft pt-1.5 font-mono text-[8px] uppercase tracking-[0.08em]"
        style={{ color: meta.color }}
      >
        {point.risk === 'NO_TRAVEL' ? 'No travel' : point.risk} · load adjusted
      </p>
    </div>
  )
}

const metricIcons = {
  wind: Wind,
  rain: CloudRain,
  snow: Snowflake,
}

export function WeatherProfilePanel({ route }: { route: RouteOption }) {
  const [metric, setMetric] = useState<Metric>('wind')
  const config = metrics[metric]
  const points: WeatherPoint[] = route.checkpoints.map((checkpoint) => ({
    sequence: checkpoint.sequence,
    distance: checkpoint.distance_miles,
    label: `CP ${checkpoint.sequence}`,
    wind: checkpoint.wind_mph,
    rain: checkpoint.rain_in_hr,
    snow: checkpoint.snow_in_hr,
    risk: checkpoint.load_adjusted_risk,
  }))
  const forecastPoints = points.filter((point) => point[config.key] !== null)
  const values = forecastPoints
    .map((point) => point[config.key])
    .filter((value): value is number => value !== null)
  const max = values.length > 0 ? Math.max(...values) : null
  const average =
    values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null
  const hazardCount = route.checkpoints.filter((checkpoint) =>
    isHazardous(checkpoint.load_adjusted_risk),
  ).length
  const unknownCount = route.checkpoints.filter(
    (checkpoint) => checkpoint.load_adjusted_risk === 'UNKNOWN',
  ).length
  const Icon = metricIcons[metric]

  return (
    <div className="flex h-full flex-col border border-line bg-ink-900 bg-panel-sheen">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3.5 sm:px-5">
        <div>
          <p className="tech-label mb-1 text-[8px]">Saved ETA assessment</p>
          <h2 className="text-[15px] font-medium tracking-tight text-paper">
            Weather along the corridor
          </h2>
        </div>
        <div className="flex items-center border border-line">
          {(Object.keys(metrics) as Metric[]).map((key) => {
            const MetricIcon = metricIcons[key]
            return (
              <button
                key={key}
                type="button"
                onClick={() => setMetric(key)}
                className={cn(
                  'flex h-7 items-center gap-1.5 border-r border-line px-2.5 font-mono text-[8px] uppercase tracking-[0.08em] transition-colors last:border-r-0',
                  metric === key
                    ? 'bg-ink-750 text-paper'
                    : 'text-faint hover:bg-ink-850 hover:text-muted',
                )}
              >
                <MetricIcon className="h-2.5 w-2.5" />
                {metrics[key].label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-px border-b border-line-soft bg-line-soft">
        <div className="bg-ink-900 px-4 py-3">
          <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-faint">Average</p>
          <p className="tabular mt-1.5 font-mono text-[13px] text-paper">
            {formatDecimal(average, metric === 'wind' ? 0 : 2)}{' '}
            <span className="text-[9px] text-faint">{config.unit}</span>
          </p>
        </div>
        <div className="bg-ink-900 px-4 py-3">
          <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-faint">Peak</p>
          <p className="tabular mt-1.5 font-mono text-[13px] text-paper">
            {formatDecimal(max, metric === 'wind' ? 0 : 2)}{' '}
            <span className="text-[9px] text-faint">{config.unit}</span>
          </p>
        </div>
        <div className="bg-ink-900 px-4 py-3">
          <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-faint">Hazards</p>
          <p className="tabular mt-1.5 font-mono text-[13px] text-paper">
            {hazardCount}{' '}
            <span className="text-[9px] text-faint">
              / {route.checkpoints.length} CPs
            </span>
          </p>
        </div>
      </div>

      <div className="flex-1 px-2 pb-3 pt-4 sm:px-4">
        {forecastPoints.length > 0 ? (
          <div className="h-[214px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={points} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id={`weather-fill-${metric}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={config.color} stopOpacity={0.24} />
                    <stop offset="100%" stopColor={config.color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#2B2F27" strokeDasharray="2 4" vertical={false} />
                <XAxis
                  dataKey="sequence"
                  tickFormatter={(value) => `${value}`}
                  axisLine={{ stroke: '#34382F' }}
                  tickLine={false}
                  tick={{ fill: '#676B61', fontSize: 8, fontFamily: 'IBM Plex Mono' }}
                  interval={Math.max(0, Math.ceil(points.length / 8) - 1)}
                  label={{
                    value: 'CHECKPOINT SEQUENCE',
                    position: 'insideBottom',
                    offset: -2,
                    fill: '#676B61',
                    fontSize: 7,
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <YAxis
                  domain={config.domain}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#676B61', fontSize: 8, fontFamily: 'IBM Plex Mono' }}
                  width={54}
                  label={{
                    value: config.unit.toUpperCase(),
                    angle: -90,
                    position: 'insideLeft',
                    fill: '#676B61',
                    fontSize: 7,
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Tooltip
                  content={(props) => <WeatherTooltip {...props} />}
                  cursor={{ stroke: '#474D3F', strokeWidth: 1 }}
                />
                {config.thresholds.map((threshold) => (
                  <ReferenceLine
                    key={threshold.value}
                    y={threshold.value}
                    stroke={threshold.color}
                    strokeOpacity={0.32}
                    strokeDasharray="2 4"
                  />
                ))}
                {metric === 'wind' ? (
                  <Area
                    type="monotone"
                    dataKey="wind"
                    stroke={config.color}
                    strokeWidth={1.7}
                    fill={`url(#weather-fill-${metric})`}
                    connectNulls={false}
                    dot={false}
                    activeDot={{ r: 3, fill: config.color, stroke: '#10110F', strokeWidth: 2 }}
                  />
                ) : (
                  <Bar
                    dataKey={metric}
                    fill={config.color}
                    fillOpacity={0.68}
                    barSize={Math.max(2, Math.min(6, 220 / Math.max(points.length, 1)))}
                    activeBar={{ fill: config.color, fillOpacity: 1 }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex h-[214px] flex-col items-center justify-center border border-dashed border-line text-center">
            <Icon className="h-5 w-5 text-faint" />
            <p className="mt-3 text-[11px] text-muted">No {config.label.toLowerCase()} forecast data</p>
            <p className="mt-1 max-w-[260px] text-[9px] leading-4 text-faint">
              Missing observations remain UNKNOWN and are never charted as zero.
            </p>
          </div>
        )}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-2.5">
          <span className="font-mono text-[8px] uppercase tracking-[0.06em] text-faint">
            {config.label} thresholds{' '}
            {config.thresholds.map((threshold) => threshold.value).join(' / ')} {config.unit}
          </span>
          <span className="font-mono text-[8px] uppercase tracking-[0.06em] text-faint">
            Coverage {formatPercent(route.risk.forecast_coverage_pct, 0)}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft bg-ink-950/30 px-4 py-3">
        <ExposureLegend />
        <span className="font-mono text-[8px] uppercase tracking-[0.06em] text-faint">
          {unknownCount > 0 ? `${unknownCount} UNKNOWN` : 'All checkpoints matched'}
        </span>
      </div>
    </div>
  )
}
