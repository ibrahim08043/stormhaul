import { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CloudRain,
  Droplets,
  ShieldAlert,
  Snowflake,
  Wind,
  X,
} from 'lucide-react'
import type { RouteOption, WeatherCheckpoint } from '../../types/api'
import { RiskBadge } from '../ui/RiskBadge'
import { formatDateTime, formatMiles, formatTime, formatUtcTime } from '../../lib/format'
import { RISK_META, riskDescription } from '../../lib/risk'
import { cn } from '../../lib/cn'

interface CheckpointInspectorProps {
  checkpoint: WeatherCheckpoint | null
  route: RouteOption
  onClose: () => void
  onPrevious: () => void
  onNext: () => void
  hasPrevious: boolean
  hasNext: boolean
}

function DataCell({
  icon: Icon,
  label,
  value,
  unit,
}: {
  icon: typeof Wind
  label: string
  value: number | null
  unit: string
}) {
  return (
    <div className="border border-line bg-ink-950/45 p-3">
      <div className="flex items-center gap-1.5 font-mono text-[7px] uppercase tracking-[0.1em] text-faint">
        <Icon className="h-2.5 w-2.5" /> {label}
      </div>
      <p className="tabular mt-2 font-mono text-[15px] text-paper">
        {value === null ? '—' : value.toFixed(unit === 'mph' ? 0 : 2)}
        <span className="ml-1 text-[8px] text-faint">{unit}</span>
      </p>
    </div>
  )
}

function RiskFactor({
  label,
  level,
}: {
  label: string
  level: WeatherCheckpoint['risk_factors']['wind']
}) {
  const meta = RISK_META[level]
  return (
    <div className="flex items-center justify-between border border-line bg-ink-950/30 px-3 py-2.5">
      <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-faint">{label}</span>
      <span
        className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em]"
        style={{ color: meta.color }}
      >
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
        {level === 'NO_TRAVEL' ? 'No travel' : level}
      </span>
    </div>
  )
}

export function CheckpointInspector({
  checkpoint,
  route,
  onClose,
  onPrevious,
  onNext,
  hasPrevious,
  hasNext,
}: CheckpointInspectorProps) {
  const reduceMotion = useReducedMotion()
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!checkpoint) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowLeft' && hasPrevious) onPrevious()
      if (event.key === 'ArrowRight' && hasNext) onNext()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [checkpoint, onClose, onPrevious, onNext, hasPrevious, hasNext])

  return (
    <AnimatePresence>
      {checkpoint && (
        <>
          <motion.div
            key="inspector-backdrop"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-ink-950/65 backdrop-blur-[2px]"
            aria-hidden
          />
          <motion.aside
            key="inspector-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkpoint-inspector-title"
            initial={reduceMotion ? false : { x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-line bg-ink-900 shadow-panel"
          >
            <div className="flex items-center justify-between border-b border-line-soft px-5 py-3.5">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-faint">
                  {route.label} · checkpoint dossier
                </p>
                <h2
                  id="checkpoint-inspector-title"
                  className="mt-1 text-lg font-medium tracking-tight text-paper"
                >
                  CP {String(checkpoint.sequence).padStart(2, '0')}{' '}
                  <span className="text-muted">/ {formatMiles(checkpoint.distance_miles)}</span>
                </h2>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="Close checkpoint inspector"
                className="flex h-8 w-8 items-center justify-center border border-line text-muted transition-colors hover:border-line-strong hover:text-paper"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div
                className="border-b px-5 py-5"
                style={{
                  borderColor: `${RISK_META[checkpoint.load_adjusted_risk].color}45`,
                  background: `linear-gradient(135deg, ${RISK_META[checkpoint.load_adjusted_risk].color}0f, transparent 70%)`,
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <RiskBadge level={checkpoint.load_adjusted_risk} size="md" />
                  <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-faint">
                    Load-adjusted final
                  </span>
                  {checkpoint.load_adjustment && (
                    <span className="border border-signal-orange/30 bg-signal-orange/[0.06] px-2 py-1 font-mono text-[8px] uppercase tracking-[0.08em] text-signal-orange">
                      Load uplift applied
                    </span>
                  )}
                </div>
                <p className="mt-4 text-[12px] leading-5 text-muted">
                  {riskDescription(checkpoint.load_adjusted_risk)}
                </p>
                {!checkpoint.forecast_available && (
                  <div className="mt-3 flex items-start gap-2 border border-signal-amber/25 bg-signal-amber/[0.04] px-3 py-2 text-[10px] leading-4 text-[#D6BF88]">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    No forecast matched this checkpoint ETA. It is classified UNKNOWN and is not a
                    low-risk observation.
                  </div>
                )}
              </div>

              <div className="space-y-5 p-5">
                <div className="grid grid-cols-2 gap-2">
                  <DataCell
                    icon={Wind}
                    label="Wind"
                    value={checkpoint.wind_mph}
                    unit="mph"
                  />
                  <DataCell
                    icon={CloudRain}
                    label="Rain"
                    value={checkpoint.rain_in_hr}
                    unit="in/h"
                  />
                  <DataCell
                    icon={Snowflake}
                    label="Snow"
                    value={checkpoint.snow_in_hr}
                    unit="in/h"
                  />
                  <DataCell
                    icon={Droplets}
                    label="Total precip"
                    value={checkpoint.precipitation_in_hr}
                    unit="in/h"
                  />
                </div>

                <div>
                  <p className="tech-label mb-2 text-[8px]">Factor classification</p>
                  <div className="space-y-1.5">
                    <RiskFactor label="Wind risk" level={checkpoint.risk_factors.wind} />
                    <RiskFactor label="Rain risk" level={checkpoint.risk_factors.rain} />
                    <RiskFactor label="Snow risk" level={checkpoint.risk_factors.snow} />
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-line-soft pt-3">
                    <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
                      Weather-only risk
                    </span>
                    <RiskBadge level={checkpoint.weather_risk} size="xs" />
                  </div>
                </div>

                <div>
                  <p className="tech-label mb-2 text-[8px]">Timing</p>
                  <div className="divide-y divide-line-soft border border-line bg-ink-950/30">
                    <div className="flex items-start justify-between gap-4 px-3.5 py-3">
                      <span className="flex items-center gap-2 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
                        <Clock3 className="h-3 w-3" /> Checkpoint ETA
                      </span>
                      <span className="text-right font-mono text-[9px] leading-4 text-muted">
                        {formatDateTime(checkpoint.eta, { year: undefined })}
                        <span className="block text-[8px] text-faint">
                          {formatTime(checkpoint.eta)} local · {formatUtcTime(checkpoint.eta)} UTC
                        </span>
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-4 px-3.5 py-3">
                      <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
                        Matched forecast
                      </span>
                      <span className="text-right font-mono text-[9px] leading-4 text-muted">
                        {checkpoint.forecast_time
                          ? formatDateTime(checkpoint.forecast_time, { year: undefined })
                          : 'No match'}
                        {checkpoint.forecast_time && (
                          <span className="block text-[8px] text-faint">
                            Nearest hourly forecast
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <p className="tech-label mb-2 text-[8px]">Load rule outcome</p>
                  <div
                    className={cn(
                      'flex items-start gap-2.5 border px-3.5 py-3 text-[10px] leading-5',
                      checkpoint.load_adjustment
                        ? 'border-signal-orange/25 bg-signal-orange/[0.035] text-[#DBB29E]'
                        : 'border-line bg-ink-950/30 text-muted',
                    )}
                  >
                    <ShieldAlert
                      className={cn(
                        'mt-0.5 h-3.5 w-3.5 shrink-0',
                        checkpoint.load_adjustment ? 'text-signal-orange' : 'text-faint',
                      )}
                    />
                    <span>
                      {checkpoint.load_adjustment
                        ? `The load envelope applies a ${checkpoint.load_adjustment.replace('_', ' ')} wind floor. Final risk is the higher of weather-only risk and load adjustment.`
                        : 'No load-driven wind uplift applies at these wind conditions and this load weight.'}
                    </span>
                  </div>
                </div>

                {checkpoint.missing_fields.length > 0 && (
                  <div>
                    <p className="tech-label mb-2 text-[8px]">Missing observations</p>
                    <p className="border border-signal-amber/20 bg-signal-amber/[0.035] px-3 py-2 font-mono text-[9px] text-[#D6BF88]">
                      {checkpoint.missing_fields.join(' · ')}
                    </p>
                  </div>
                )}

                <div className="border border-line-soft bg-ink-950/50 p-3.5">
                  <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-faint">
                    Time basis
                  </p>
                  <p className="mt-1.5 text-[10px] leading-5 text-muted">
                    This checkpoint is scored at its own ETA of {formatTime(checkpoint.eta)} local.
                    The map heatmap and scrubber use one absolute time slice and do not replace
                    this saved assessment.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line-soft px-5 py-3.5">
              <button
                type="button"
                onClick={onPrevious}
                disabled={!hasPrevious}
                className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-muted transition-colors hover:text-paper disabled:opacity-35"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </button>
              <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
                {checkpoint.sequence} / {route.checkpoints.length}
              </span>
              <button
                type="button"
                onClick={onNext}
                disabled={!hasNext}
                className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-muted transition-colors hover:text-paper disabled:opacity-35"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
