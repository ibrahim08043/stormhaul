import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  Check,
  CheckSquare2,
  CloudSun,
  Copy,
  MapPin,
  Plus,
  Route as RouteIcon,
  TriangleAlert,
} from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Button, buttonClasses } from '../components/ui/Button'
import { ErrorState, InlineNotice, Skeleton } from '../components/ui/StateDisplay'
import { RecommendationBanner } from '../components/analysis/RecommendationBanner'
import { RouteMap } from '../components/map/RouteMap'
import { ForecastTimeline } from '../components/analysis/ForecastTimeline'
import { RouteOptionsPanel } from '../components/analysis/RouteOptionsPanel'
import { WeatherProfilePanel } from '../components/analysis/WeatherProfilePanel'
import { AnalysisBasisPanel } from '../components/analysis/AnalysisBasisPanel'
import { ComparisonTable } from '../components/analysis/ComparisonTable'
import { CheckpointTable } from '../components/analysis/CheckpointTable'
import { CheckpointInspector } from '../components/analysis/CheckpointInspector'
import { ApiError, errorMessage, getAnalysis, getWeatherSnapshot } from '../lib/api'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { useUiStore } from '../store/uiStore'
import {
  formatDateTime,
  formatMiles,
  formatWeight,
  shortId,
} from '../lib/format'
import { cn } from '../lib/cn'

function shortPlace(name: string): string {
  return name.split(',').slice(0, 2).join(',')
}

function MapLayerToggle({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean
  onClick: () => void
  icon: typeof RouteIcon
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex h-7 items-center gap-1.5 border px-2 font-mono text-[8px] uppercase tracking-[0.08em] transition-colors',
        active
          ? 'border-lime/35 bg-lime/[0.07] text-lime'
          : 'border-line bg-ink-900 text-faint hover:border-line-strong hover:text-muted',
      )}
    >
      <Icon className="h-2.5 w-2.5" />
      {label}
    </button>
  )
}

function AnalysisLoading() {
  return (
    <div>
      <PageHeader
        index="02"
        eyebrow="Corridor analysis"
        title="Reading corridor record."
        description="Retrieving persisted routes, checkpoint forecasts, and the saved safety ranking."
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_370px]">
        <div className="space-y-5">
          <Skeleton className="h-[760px]" />
          <div className="grid gap-5 xl:grid-cols-2">
            <Skeleton className="h-[360px]" />
            <Skeleton className="h-[360px]" />
          </div>
        </div>
        <Skeleton className="h-[720px]" />
      </div>
    </div>
  )
}

export function AnalysisPage() {
  const { analysisId } = useParams<{ analysisId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const [forecastHour, setForecastHour] = useState(0)
  const debouncedHour = useDebouncedValue(forecastHour, 350)
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef<number | undefined>(undefined)
  const layers = useUiStore((state) => state.layers)
  const setLayer = useUiStore((state) => state.setLayer)

  const analysisQuery = useQuery({
    queryKey: ['analysis', analysisId],
    queryFn: ({ signal }) => {
      if (!analysisId) throw new Error('Analysis ID is missing.')
      return getAnalysis(analysisId, signal)
    },
    enabled: Boolean(analysisId),
    staleTime: 5 * 60_000,
    retry: 1,
  })
  const analysis = analysisQuery.data

  const routes = analysis?.routes ?? []
  const recommendedRoute =
    routes.find((route) => route.is_recommended) ??
    routes.find((route) => route.id === analysis?.summary.recommended_route_id) ??
    routes[0]
  const requestedRouteId = searchParams.get('route')
  const selectedRoute =
    routes.find((route) => route.id === requestedRouteId) ?? recommendedRoute
  const selectedCheckpointId = searchParams.get('checkpoint')
  const selectedCheckpoint =
    selectedRoute?.checkpoints.find((checkpoint) => checkpoint.id === selectedCheckpointId) ??
    null
  const checkpointIndex = selectedRoute && selectedCheckpoint
    ? selectedRoute.checkpoints.findIndex((checkpoint) => checkpoint.id === selectedCheckpoint.id)
    : -1

  const weatherQuery = useQuery({
    queryKey: ['weather', analysisId, selectedRoute?.id, debouncedHour],
    queryFn: ({ signal }) => {
      if (!analysisId || !selectedRoute) throw new Error('Route is not loaded.')
      return getWeatherSnapshot({
        analysisId,
        routeId: selectedRoute.id,
        hour: debouncedHour,
        signal,
      })
    },
    enabled: Boolean(analysisId && selectedRoute),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    retry: 1,
    placeholderData: keepPreviousData,
  })

  const snapshotIsCurrent =
    weatherQuery.data?.forecast_hour === forecastHour &&
    weatherQuery.data?.route_id === selectedRoute?.id
  const currentSnapshot = snapshotIsCurrent ? weatherQuery.data : undefined
  const weatherIsLoading =
    weatherQuery.isFetching ||
    (Boolean(selectedRoute) && !snapshotIsCurrent && !weatherQuery.isError)
  const weatherIsError = weatherQuery.isError

  const selectRoute = useCallback(
    (routeId: string) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.set('route', routeId)
          next.delete('checkpoint')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const openCheckpoint = useCallback(
    (checkpointId: string) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.set('checkpoint', checkpointId)
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const closeCheckpoint = useCallback(() => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('checkpoint')
        return next
      },
      { replace: true },
    )
  }, [setSearchParams])

  const goToCheckpoint = useCallback(
    (offset: number) => {
      if (!selectedRoute || checkpointIndex < 0) return
      const target = selectedRoute.checkpoints[checkpointIndex + offset]
      if (target) openCheckpoint(target.id)
    },
    [selectedRoute, checkpointIndex, openCheckpoint],
  )

  useEffect(() => {
    if (!analysis) return
    document.title = `${shortPlace(analysis.origin.name)} → ${shortPlace(analysis.destination.name)} · STORMHAUL`
    return () => {
      document.title = 'STORMHAUL · Weather-Aware Dispatch Intelligence'
    }
  }, [analysis])

  useEffect(() => {
    return () => window.clearTimeout(copyTimer.current)
  }, [])

  async function copyAnalysisLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  if (!analysisId) {
    return (
      <ErrorState
        title="Analysis ID missing"
        message="Open an analysis from the dashboard or analysis log."
      />
    )
  }

  if (analysisQuery.isLoading) {
    return <AnalysisLoading />
  }

  if (analysisQuery.isError) {
    const notFound = analysisQuery.error instanceof ApiError && analysisQuery.error.status === 404
    return (
      <div>
        <PageHeader
          index="02"
          eyebrow="Corridor analysis"
          title={notFound ? 'Analysis not found.' : 'Corridor record unavailable.'}
          description="STORMHAUL could not retrieve this saved analysis from the API."
          actions={
            <Link to="/plan" className={buttonClasses({ size: 'md' })}>
              <Plus className="h-3.5 w-3.5" /> New analysis
            </Link>
          }
        />
        <ErrorState
          title={notFound ? 'No record with this ID' : 'Analysis request failed'}
          message={
            notFound
              ? 'The analysis may have been removed, or the link is incomplete. Start a new corridor analysis instead.'
              : errorMessage(analysisQuery.error)
          }
          onRetry={notFound ? undefined : () => void analysisQuery.refetch()}
          className="min-h-[360px]"
        />
      </div>
    )
  }

  if (!analysis || !selectedRoute || !recommendedRoute) {
    return (
      <div>
        <PageHeader
          index="02"
          eyebrow="Corridor analysis"
          title="No route data."
          description="This analysis did not return a usable route option."
        />
        <ErrorState
          title="Incomplete analysis record"
          message="No route options were found. Re-run the analysis to regenerate the corridor."
          className="min-h-[360px]"
        />
      </div>
    )
  }

  const snapshot = currentSnapshot
  const extraWarnings = analysis.warnings.filter(
    (warning) => warning !== analysis.recommendation.forecast_warning,
  )

  return (
    <div>
      <PageHeader
        index="02"
        eyebrow={`Corridor analysis / ${shortId(analysis.id)}`}
        title={
          <>
            {shortPlace(analysis.origin.name)}
            <span className="mx-3 inline-block text-muted">→</span>
            {shortPlace(analysis.destination.name)}
          </>
        }
        description={
          <>
            Departure {formatDateTime(analysis.departure_datetime, { year: undefined })} ·{' '}
            {formatWeight(analysis.load_weight_lbs)} · {analysis.routes.length} distinct{' '}
            {analysis.routes.length === 1 ? 'route' : 'routes'} · {analysis.provider.weather}
          </>
        }
        actions={
          <>
            <Button
              variant="outline"
              size="md"
              onClick={() => void copyAnalysisLink()}
              icon={copied ? <Check className="h-3.5 w-3.5 text-lime" /> : <Copy className="h-3.5 w-3.5" />}
            >
              {copied ? 'Link copied' : 'Copy link'}
            </Button>
            <Link to="/plan" className={buttonClasses({ size: 'md' })}>
              <Plus className="h-3.5 w-3.5" /> New analysis
            </Link>
          </>
        }
      />

      <div className="mb-5 border border-line-soft bg-ink-900">
        <div className="grid border-b border-line-soft sm:grid-cols-2">
          <div className="flex items-start gap-3 border-b border-line-soft p-4 sm:border-b-0 sm:border-r">
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-paper" />
            <div className="min-w-0">
              <p className="font-mono text-[8px] uppercase tracking-[0.13em] text-faint">Origin</p>
              <p className="mt-1 text-[12px] leading-5 text-paper">{analysis.origin.name}</p>
              <p className="mt-1 font-mono text-[8px] tracking-[0.05em] text-faint">
                {analysis.origin.lat.toFixed(4)}, {analysis.origin.lon.toFixed(4)}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 p-4">
            <span className="mt-1 h-2 w-2 shrink-0 rounded-sm bg-lime" />
            <div className="min-w-0">
              <p className="font-mono text-[8px] uppercase tracking-[0.13em] text-faint">Destination</p>
              <p className="mt-1 text-[12px] leading-5 text-paper">{analysis.destination.name}</p>
              <p className="mt-1 font-mono text-[8px] tracking-[0.05em] text-faint">
                {analysis.destination.lat.toFixed(4)}, {analysis.destination.lon.toFixed(4)}
              </p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 divide-x divide-line-soft sm:grid-cols-4">
          {[
            ['Departure', formatDateTime(analysis.departure_datetime, { year: undefined })],
            ['Load', formatWeight(analysis.load_weight_lbs)],
            ['Checkpoints', `Every ${analysis.checkpoint_interval_miles} mi`],
            ['Routing', analysis.provider.routing_label],
          ].map(([label, value]) => (
            <div key={label} className="px-4 py-2.5">
              <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-faint">{label}</p>
              <p className="mt-1 truncate font-mono text-[9px] uppercase tracking-[0.04em] text-muted">
                {value}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <RecommendationBanner
          analysis={analysis}
          recommendedRoute={recommendedRoute}
          onSelectRoute={selectRoute}
        />

        {analysis.provider.routing_fallback && (
          <InlineNotice tone="warning">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              This analysis used the public OSRM demo server as a routing fallback. It has no
              uptime SLA and is not production dispatch infrastructure. Configure{' '}
              <code className="font-mono text-[10px] text-paper">ORS_API_KEY</code> for
              production-grade routing.
            </span>
          </InlineNotice>
        )}

        {extraWarnings.length > 0 && (
          <details className="group border border-line-soft bg-ink-900">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[10px] text-muted marker:hidden hover:text-paper">
              <span className="flex items-center gap-2.5">
                <AlertTriangle className="h-3.5 w-3.5 text-signal-amber" />
                {extraWarnings.length} operational{' '}
                {extraWarnings.length === 1 ? 'notice' : 'notices'}
              </span>
              <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-faint group-open:hidden">
                Expand
              </span>
              <span className="hidden font-mono text-[8px] uppercase tracking-[0.1em] text-faint group-open:inline">
                Collapse
              </span>
            </summary>
            <ul className="space-y-2 border-t border-line-soft px-4 py-3">
              {extraWarnings.map((warning) => (
                <li key={warning} className="flex items-start gap-2.5 text-[10px] leading-5 text-faint">
                  <span className="mt-2 h-1 w-1 shrink-0 bg-line-strong" />
                  {warning}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_370px]">
        <div className="border border-line bg-ink-900 bg-panel-sheen">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3.5 sm:px-5">
            <div className="flex items-center gap-3">
              <MapPin className="h-3.5 w-3.5 text-lime" />
              <div>
                <p className="tech-label mb-0.5 text-[8px]">Interactive corridor</p>
                <h2 className="text-[15px] font-medium tracking-tight text-paper">
                  {selectedRoute.label}{' '}
                  <span className="text-muted">
                    / {formatMiles(selectedRoute.distance_miles)}
                  </span>
                </h2>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <MapLayerToggle
                active={layers.routes}
                onClick={() => setLayer('routes', !layers.routes)}
                icon={RouteIcon}
                label="Routes"
              />
              <MapLayerToggle
                active={layers.checkpoints}
                onClick={() => setLayer('checkpoints', !layers.checkpoints)}
                icon={CheckSquare2}
                label="Checkpoints"
              />
              <MapLayerToggle
                active={layers.weather}
                onClick={() => setLayer('weather', !layers.weather)}
                icon={CloudSun}
                label="Weather"
              />
            </div>
          </div>

          <div className="relative h-[460px] sm:h-[540px] xl:h-[590px]">
            <RouteMap
              analysis={analysis}
              routes={analysis.routes}
              selectedRoute={selectedRoute}
              selectedCheckpointId={selectedCheckpointId}
              snapshot={snapshot}
              layers={layers}
              onSelectRoute={selectRoute}
              onSelectCheckpoint={openCheckpoint}
            />
            {layers.weather && weatherIsLoading && (
              <div className="pointer-events-none absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-2 border border-line bg-ink-950/90 px-3 py-2 shadow-panel">
                <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-lime" />
                <span className="whitespace-nowrap font-mono text-[8px] uppercase tracking-[0.1em] text-muted">
                  Sampling corridor weather
                </span>
              </div>
            )}
            {layers.weather && weatherIsError && (
              <div
                className="absolute left-1/2 top-3 z-10 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 items-center justify-between gap-3 border border-signal-red/30 bg-ink-950/95 px-3 py-2 shadow-panel"
                title={errorMessage(weatherQuery.error)}
              >
                <span className="flex items-center gap-2 text-[9px] leading-4 text-[#FF9A93]">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  Corridor forecast unavailable. Saved ETA assessment remains intact.
                </span>
                <button
                  type="button"
                  onClick={() => void weatherQuery.refetch()}
                  className="shrink-0 font-mono text-[8px] uppercase tracking-[0.08em] text-lime hover:text-lime-soft"
                >
                  Retry
                </button>
              </div>
            )}
            {layers.weather &&
              !weatherIsLoading &&
              !weatherIsError &&
              snapshot &&
              !snapshot.available && (
                <div className="absolute left-1/2 top-3 z-10 w-[calc(100%-24px)] max-w-lg -translate-x-1/2 border border-signal-amber/30 bg-ink-950/95 px-3 py-2 shadow-panel">
                  <p className="text-[9px] leading-4 text-[#D6BF88]">
                    No corridor forecast at this time slice. {snapshot.reason}
                  </p>
                </div>
              )}
            {layers.weather && !weatherIsLoading && !weatherIsError && snapshot && (
              <div className="pointer-events-none absolute right-3 top-12 z-10 border border-line bg-ink-950/85 px-2.5 py-1.5">
                <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-faint">
                  {snapshot.corridor.grid_points_returned} real grid samples
                </p>
              </div>
            )}
          </div>

          <ForecastTimeline
            hour={forecastHour}
            onChange={setForecastHour}
            snapshot={currentSnapshot}
            snapshotIsCurrent={Boolean(currentSnapshot)}
            isLoading={weatherIsLoading}
            isError={weatherIsError}
            onRetry={() => void weatherQuery.refetch()}
            departureIso={analysis.departure_datetime}
          />
        </div>

        <RouteOptionsPanel
          analysis={analysis}
          selectedRoute={selectedRoute}
          onSelectRoute={selectRoute}
        />
      </div>

      <div className="mt-5 grid items-stretch gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)]">
        <WeatherProfilePanel route={selectedRoute} />
        <AnalysisBasisPanel analysis={analysis} route={selectedRoute} />
      </div>

      <div className="mt-5">
        <ComparisonTable
          routes={analysis.routes}
          selectedRouteId={selectedRoute.id}
          onSelectRoute={selectRoute}
        />
      </div>

      <div className="mt-5">
        <CheckpointTable
          route={selectedRoute}
          selectedCheckpointId={selectedCheckpointId}
          onSelectCheckpoint={openCheckpoint}
        />
      </div>

      <CheckpointInspector
        checkpoint={selectedCheckpoint}
        route={selectedRoute}
        onClose={closeCheckpoint}
        onPrevious={() => goToCheckpoint(-1)}
        onNext={() => goToCheckpoint(1)}
        hasPrevious={checkpointIndex > 0}
        hasNext={
          checkpointIndex >= 0 &&
          checkpointIndex < selectedRoute.checkpoints.length - 1
        }
      />
    </div>
  )
}
