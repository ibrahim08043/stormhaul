import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { useNavigate, Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarClock,
  Gauge,
  Info,
  LoaderCircle,
  Scale,
  ShieldAlert,
} from 'lucide-react'
import { analyzeRoute, errorMessage } from '../../lib/api'
import { defaultDepartureInput, formatWeight, localInputToIso, toLocalDateTimeInput } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { Place, RouteAnalysis } from '../../types/api'
import { Button, buttonClasses } from '../../components/ui/Button'
import { ErrorState } from '../../components/ui/StateDisplay'
import { LocationField } from './LocationField'
import {
  checkpointIntervals,
  defaultPlannerValues,
  plannerSchema,
  type PlannerFormValues,
} from './schema'

const loadPresets = [
  { label: 'Light', value: 12_000, hint: 'straight truck' },
  { label: 'Medium', value: 30_000, hint: 'regional' },
  { label: 'Heavy', value: 46_000, hint: 'load uplift' },
  { label: 'Max', value: 80_000, hint: 'legal ceiling' },
]

function LoadContext({ load }: { load: number }) {
  if (load > 40_000) {
    return (
      <>
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal-orange" />
        <span>
          Heavy-load uplift active: wind 35–44 mph becomes <strong className="text-paper">SEVERE</strong>;
          wind 45–54 mph becomes <strong className="text-[#FF8B82]">NO TRAVEL</strong>.
        </span>
      </>
    )
  }
  if (load > 30_000) {
    return (
      <>
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal-amber" />
        <span>
          Medium-load uplift active: wind 45–54 mph becomes{' '}
          <strong className="text-[#FF8B82]">NO TRAVEL</strong>. Higher bands remain severe.
        </span>
      </>
    )
  }
  return (
    <>
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
      <span>Standard load envelope. No load-driven wind uplift is applied.</span>
    </>
  )
}

export function PlannerForm() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const {
    control,
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<PlannerFormValues>({
    resolver: zodResolver(plannerSchema),
    defaultValues: defaultPlannerValues(defaultDepartureInput()),
    mode: 'onTouched',
  })

  const load = watch('load_weight_lbs')
  const interval = watch('checkpoint_interval_miles')
  const analysis = useMutation<RouteAnalysis, Error, PlannerFormValues>({
    mutationFn: async (values) => {
      if (!values.origin || !values.destination) {
        throw new Error('Both route endpoints must be selected.')
      }
      return analyzeRoute({
        origin: values.origin,
        destination: values.destination,
        departure_datetime: localInputToIso(values.departure),
        load_weight_lbs: values.load_weight_lbs,
        checkpoint_interval_miles: values.checkpoint_interval_miles,
      })
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['analysis', data.id], data)
      void queryClient.invalidateQueries({ queryKey: ['analyses'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      navigate(`/analysis/${data.id}`)
    },
  })

  const onSubmit = (values: PlannerFormValues) => {
    analysis.mutate(values)
  }

  const minDate = toLocalDateTimeInput(new Date(Date.now() - 60_000))

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="relative">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-4 sm:px-6">
        <div>
          <p className="tech-label mb-1 text-[9px]">Route order / input</p>
          <h2 className="text-lg font-medium tracking-tight text-paper">Define the movement</h2>
        </div>
        <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-faint">
          <span className="h-1.5 w-1.5 bg-lime" />
          Required fields
        </div>
      </div>

      <div className="space-y-7 p-5 sm:p-6">
        <div className="grid gap-5 md:grid-cols-2">
          <Controller
            control={control}
            name="origin"
            render={({ field }) => (
              <LocationField
                label="Origin"
                tone="origin"
                placeholder="Search city, address, or landmark"
                value={field.value}
                onChange={(place: Place | null) => {
                  field.onChange(place)
                  analysis.reset()
                }}
                error={errors.origin?.message}
                disabled={analysis.isPending}
              />
            )}
          />
          <Controller
            control={control}
            name="destination"
            render={({ field }) => (
              <LocationField
                label="Destination"
                tone="destination"
                placeholder="Search city, address, or landmark"
                value={field.value}
                onChange={(place: Place | null) => {
                  field.onChange(place)
                  analysis.reset()
                }}
                error={errors.destination?.message}
                disabled={analysis.isPending}
              />
            )}
          />
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="departure" className="tech-label mb-2 flex items-center gap-2">
              <CalendarClock className="h-3.5 w-3.5 text-muted" />
              Planned departure · local
            </label>
            <input
              id="departure"
              type="datetime-local"
              min={minDate}
              disabled={analysis.isPending}
              {...register('departure')}
              className={cn(
                'h-[52px] w-full rounded-none border bg-ink-950/55 px-3.5 font-mono text-[12px] text-paper outline-none transition-colors [color-scheme:dark] focus:border-line-strong',
                errors.departure ? 'border-signal-red/60' : 'border-line',
              )}
            />
            {errors.departure ? (
              <p role="alert" className="mt-1.5 text-[11px] text-[#FF8B82]">
                {errors.departure.message}
              </p>
            ) : (
              <p className="mt-1.5 text-[10px] leading-4 text-faint">
                Sent to the API as an absolute UTC timestamp. Forecasts are evaluated at each
                checkpoint ETA.
              </p>
            )}
          </div>

          <div>
            <span className="tech-label mb-2 flex items-center gap-2">
              <Gauge className="h-3.5 w-3.5 text-muted" />
              Checkpoint sampling
            </span>
            <Controller
              control={control}
              name="checkpoint_interval_miles"
              render={({ field }) => (
                <div className="grid h-[52px] grid-cols-3 border border-line">
                  {checkpointIntervals.map((value) => (
                    <button
                      key={value}
                      type="button"
                      disabled={analysis.isPending}
                      onClick={() => field.onChange(value)}
                      className={cn(
                        'border-r border-line font-mono text-[11px] uppercase tracking-[0.1em] transition-colors last:border-r-0',
                        interval === value
                          ? 'bg-lime text-ink-950'
                          : 'bg-ink-950/55 text-muted hover:bg-ink-850 hover:text-paper',
                      )}
                    >
                      {value} mi
                    </button>
                  ))}
                </div>
              )}
            />
            <p className="mt-1.5 text-[10px] leading-4 text-faint">
              A weather observation is sampled at least every {interval} route miles.
            </p>
          </div>
        </div>

        <div className="border border-line bg-ink-950/35 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="tech-label flex items-center gap-2">
                <Scale className="h-3.5 w-3.5 text-muted" />
                Gross load weight
              </span>
              <p className="mt-1 text-[10px] text-faint">Load rules are applied after weather classification.</p>
            </div>
            <div className="flex items-baseline gap-1.5">
              <Controller
                control={control}
                name="load_weight_lbs"
                render={({ field }) => (
                  <input
                    aria-label="Load weight in pounds"
                    type="number"
                    min={1}
                    max={80_000}
                    step={500}
                    disabled={analysis.isPending}
                    value={Number.isNaN(field.value) ? '' : field.value}
                    onChange={(event) =>
                      field.onChange(event.target.value === '' ? Number.NaN : Number(event.target.value))
                    }
                    onBlur={field.onBlur}
                    className="tabular w-28 border-b border-line bg-transparent pb-1 text-right font-mono text-2xl text-lime outline-none focus:border-lime"
                  />
                )}
              />
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">lb</span>
            </div>
          </div>

          <Controller
            control={control}
            name="load_weight_lbs"
            render={({ field }) => (
              <input
                aria-label="Load weight slider"
                type="range"
                min={5000}
                max={80_000}
                step={500}
                disabled={analysis.isPending}
                value={Number.isFinite(field.value) ? field.value : 42_000}
                onChange={(event) => field.onChange(Number(event.target.value))}
                style={{
                  ['--range-progress' as string]: `${(((Number.isFinite(field.value) ? field.value : 42_000) - 5000) / 75_000) * 100}%`,
                }}
                className="forecast-range mt-4"
              />
            )}
          />
          <div className="mt-1 grid grid-cols-4 gap-2">
            {loadPresets.map((preset) => (
              <button
                key={preset.value}
                type="button"
                disabled={analysis.isPending}
                onClick={() => setValue('load_weight_lbs', preset.value, { shouldValidate: true })}
                className={cn(
                  'border px-2 py-2 text-left transition-colors',
                  load === preset.value
                    ? 'border-lime/50 bg-lime/[0.06]'
                    : 'border-line bg-ink-900/60 hover:border-line-strong',
                )}
              >
                <span className="block font-mono text-[9px] uppercase tracking-[0.12em] text-paper">
                  {preset.label}
                </span>
                <span className="mt-0.5 block truncate text-[9px] text-faint">
                  {formatWeight(preset.value)}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-4 flex items-start gap-2 border-t border-line-soft pt-3 text-[10px] leading-5 text-muted">
            <LoadContext load={Number.isFinite(load) ? load : 0} />
          </div>
          {errors.load_weight_lbs && (
            <p role="alert" className="mt-2 text-[11px] text-[#FF8B82]">
              {errors.load_weight_lbs.message}
            </p>
          )}
        </div>

        {analysis.isError && (
          <ErrorState
            title="Analysis could not be completed"
            message={errorMessage(analysis.error)}
            compact
            onRetry={() => analysis.reset()}
          />
        )}

        <div className="flex flex-col gap-4 border-t border-line-soft pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-md text-[10px] leading-5 text-faint">
            Real routes, hourly forecasts, and provider responses are required. Analyses with no
            matched forecast are rejected instead of being scored on fabricated weather.
          </p>
          <div className="flex items-center gap-3">
            <Link to="/" className={buttonClasses({ variant: 'ghost', size: 'md' })}>
              Cancel
            </Link>
            <Button
              type="submit"
              size="lg"
              loading={analysis.isPending}
              icon={
                analysis.isPending ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )
              }
            >
              {analysis.isPending ? 'Analyzing corridor' : 'Analyze route'}
            </Button>
          </div>
        </div>

        {analysis.isPending && (
          <div aria-live="polite" className="relative overflow-hidden border border-lime/25 bg-lime/[0.035] px-4 py-3">
            <div className="absolute inset-x-0 top-0 h-px animate-[scan_2.8s_linear_infinite] bg-gradient-to-r from-transparent via-lime to-transparent" />
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-lime">
              Routing · checkpoint sampling · forecast match · risk ranking
            </p>
            <p className="mt-1 text-[10px] leading-4 text-muted">
              This can take a moment depending on provider latency. Keep this tab open; the
              completed analysis will open automatically.
            </p>
          </div>
        )}
      </div>
    </form>
  )
}
