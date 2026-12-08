import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CloudLightning,
  Gauge,
  Route,
  ShieldCheck,
  ShieldX,
  Waypoints,
} from 'lucide-react'
import { getDashboard, errorMessage } from '../lib/api'
import { useHealth } from '../hooks/useHealth'
import { PageHeader } from '../components/layout/PageHeader'
import { buttonClasses } from '../components/ui/Button'
import { Panel, PanelHeader, SectionLabel } from '../components/ui/Panel'
import { RiskBadge } from '../components/ui/RiskBadge'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/StateDisplay'
import {
  formatCompact,
  formatDateTime,
  formatDecimal,
  formatInteger,
  formatMiles,
  formatPercent,
  formatTime,
  formatWeight,
} from '../lib/format'
import { RISK_META, RISK_LEVELS } from '../lib/risk'
import type {
  DashboardAlert,
  DashboardResponse,
  RecentRouteAnalysis,
  RiskLevel,
} from '../types/api'
import { cn } from '../lib/cn'

const riskSegments: { level: RiskLevel; key: keyof DashboardResponse['risk_mileage'] }[] = [
  { level: 'LOW', key: 'low' },
  { level: 'MODERATE', key: 'moderate' },
  { level: 'HIGH', key: 'high' },
  { level: 'SEVERE', key: 'severe' },
  { level: 'NO_TRAVEL', key: 'no_travel' },
  { level: 'UNKNOWN', key: 'unknown' },
]

function statEntries(data: DashboardResponse) {
  return [
    {
      label: 'Active weather alerts',
      value: formatInteger(data.stats.active_weather_alerts),
      detail:
        data.stats.active_weather_alerts > 0
          ? 'Severe / no-travel checkpoints'
          : 'No severe alerts in current window',
      icon: AlertTriangle,
      tone: data.stats.active_weather_alerts > 0 ? ('danger' as const) : ('neutral' as const),
    },
    {
      label: 'Analyses persisted',
      value: formatInteger(data.stats.total_analyses),
      detail: 'Real route evaluations',
      icon: Waypoints,
      tone: 'neutral' as const,
    },
    {
      label: 'Routes scored',
      value: formatInteger(data.stats.total_routes_scored),
      detail: `${formatInteger(data.stats.severe_weather_routes)} with severe exposure`,
      icon: Route,
      tone: 'neutral' as const,
    },
    {
      label: 'Weighted mean risk',
      value:
        data.stats.average_route_risk === null
          ? '—'
          : `${formatDecimal(data.stats.average_route_risk)} / 5`,
      detail: 'Mileage-weighted, all analyses',
      icon: Gauge,
      tone: 'neutral' as const,
    },
  ]
}

function StatCard({
  label,
  value,
  detail,
  icon,
  tone = 'neutral',
}: {
  label: string
  value: string
  detail: string
  icon: typeof Activity
  tone?: 'neutral' | 'danger'
}) {
  const Icon = icon
  return (
    <div
      className={cn(
        'group relative overflow-hidden border border-line-soft bg-ink-900 p-4 transition-colors hover:border-line sm:p-5',
        tone === 'danger' && 'border-signal-red/25 bg-signal-red/[0.035]',
      )}
    >
      <span className="absolute right-0 top-0 h-6 w-6 border-b border-l border-line-soft opacity-60" />
      <div className="flex items-center justify-between gap-3">
        <span className="tech-label text-[9px]">{label}</span>
        <Icon
          className={cn('h-3.5 w-3.5', tone === 'danger' ? 'text-signal-red' : 'text-faint')}
          strokeWidth={1.5}
        />
      </div>
      <p
        className={cn(
          'tabular mt-4 font-display text-[2rem] leading-none tracking-[-0.04em] text-paper',
          tone === 'danger' && 'text-[#FF7A70]',
        )}
      >
        {value}
      </p>
      <p className="mt-3 truncate text-[10px] text-faint">{detail}</p>
    </div>
  )
}

function ExposurePanel({ data }: { data: DashboardResponse }) {
  const total = riskSegments.reduce(
    (sum, segment) => sum + Number(data.risk_mileage[segment.key] ?? 0),
    0,
  )
  const segments = riskSegments.filter(
    (segment) => Number(data.risk_mileage[segment.key] ?? 0) > 0,
  )

  return (
    <Panel className="h-full">
      <PanelHeader
        eyebrow="Exposure profile"
        title="Risk mileage distribution"
        meta={
          <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
            {data.risk_mileage.scope}
          </span>
        }
      />
      <div className="p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="tech-label text-[9px]">Scored corridor miles</p>
            <p className="tabular mt-2 font-display text-[2.6rem] leading-none tracking-[-0.045em] text-paper">
              {total > 0 ? formatMiles(total) : '0 mi'}
            </p>
          </div>
          <div className="flex items-center gap-2 border border-line px-3 py-2">
            <ShieldCheck className="h-3.5 w-3.5 text-signal-green" />
            <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted">
              {formatDecimal(data.stats.average_route_risk)} avg risk
            </span>
          </div>
        </div>

        <div className="mt-6 flex h-3 w-full overflow-hidden bg-ink-800" aria-hidden>
          {segments.length > 0 ? (
            segments.map((segment) => {
              const value = Number(data.risk_mileage[segment.key] ?? 0)
              const meta = RISK_META[segment.level]
              return (
                <div
                  key={segment.level}
                  className="h-full transition-all duration-500"
                  style={{
                    width: `${(value / total) * 100}%`,
                    backgroundColor: meta.color,
                    backgroundImage:
                      segment.level === 'UNKNOWN'
                        ? 'repeating-linear-gradient(135deg, transparent 0 4px, rgba(16,17,15,.35) 4px 7px)'
                        : undefined,
                  }}
                  title={`${segment.level}: ${formatMiles(value)}`}
                />
              )
            })
          ) : (
            <div className="h-full w-full bg-ink-750" />
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
          {riskSegments.map((segment) => {
            const meta = RISK_META[segment.level]
            const value = Number(data.risk_mileage[segment.key] ?? 0)
            return (
              <div key={segment.level} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span
                    className="h-1 w-3"
                    style={{ backgroundColor: meta.color }}
                    aria-hidden
                  />
                  <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted">
                    {segment.level === 'NO_TRAVEL' ? 'No travel' : segment.level}
                  </span>
                </span>
                <span className="tabular font-mono text-[10px] text-paper">
                  {formatCompact(value)}
                </span>
              </div>
            )
          })}
        </div>

        {total === 0 && (
          <div className="mt-5 border-t border-line-soft pt-4 text-[10px] leading-5 text-faint">
            Exposure mileage appears after the first completed route analysis.
          </div>
        )}
      </div>
    </Panel>
  )
}

function AlertRow({ alert }: { alert: DashboardAlert }) {
  return (
    <Link
      to={`/analysis/${alert.analysis_id}?route=${alert.route_id}&checkpoint=${alert.checkpoint_id}`}
      className="group grid grid-cols-[auto_1fr_auto] items-start gap-3 border-b border-line-soft px-4 py-3.5 transition-colors last:border-b-0 hover:bg-ink-850/60 sm:px-5"
    >
      <RiskBadge level={alert.risk} size="xs" />
      <div className="min-w-0">
        <p className="truncate text-[12px] font-medium text-paper">
          {alert.origin_name.split(',')[0]}{' '}
          <span className="mx-1 text-faint">→</span>{' '}
          {alert.destination_name.split(',')[0]}
        </p>
        <p className="mt-1 truncate font-mono text-[9px] uppercase tracking-[0.06em] text-faint">
          {alert.route_label} · CP {alert.sequence} · {formatMiles(alert.distance_miles)}
        </p>
        <p className="mt-1 text-[10px] text-muted">
          {formatTime(alert.eta)} local · wind {alert.wind_mph?.toFixed(0) ?? '—'} mph · rain{' '}
          {alert.rain_in_hr?.toFixed(2) ?? '—'} in/h · snow{' '}
          {alert.snow_in_hr?.toFixed(1) ?? '—'} in/h
        </p>
      </div>
      <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 text-faint transition-colors group-hover:text-lime" />
    </Link>
  )
}

function AlertPanel({ data }: { data: DashboardResponse }) {
  return (
    <Panel className="h-full">
      <PanelHeader
        eyebrow="Safety signals"
        title="Active checkpoint alerts"
        meta={
          <span className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                data.stats.active_weather_alerts > 0 ? 'bg-signal-red animate-pulse-dot' : 'bg-signal-green',
              )}
            />
            {formatInteger(data.stats.active_weather_alerts)} flagged
          </span>
        }
      />
      {data.alerts.length > 0 ? (
        <div className="max-h-[370px] overflow-y-auto">
          {data.alerts.map((alert) => (
            <AlertRow key={alert.checkpoint_id} alert={alert} />
          ))}
        </div>
      ) : (
        <div className="flex min-h-[240px] flex-col justify-center px-6 py-8">
          <ShieldCheck className="h-5 w-5 text-signal-green" />
          <p className="mt-4 text-sm text-paper">No severe signals in the current window.</p>
          <p className="mt-2 max-w-md text-[11px] leading-5 text-muted">
            No severe or no-travel checkpoints were flagged in the latest 20 analyses. This is
            not a safety clearance; forecasts and conditions change.
          </p>
          <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
            {data.alerts_scope}
          </p>
        </div>
      )}
    </Panel>
  )
}

function RecentAnalysisLink({ analysis }: { analysis: RecentRouteAnalysis }) {
  return (
    <Link
      to={`/analysis/${analysis.id}`}
      className="group grid grid-cols-[1fr_auto] gap-4 border-b border-line-soft px-4 py-4 transition-colors last:border-b-0 hover:bg-ink-850/60 sm:px-5 lg:grid-cols-[minmax(0,1.35fr)_150px_130px_140px_32px] lg:items-center"
    >
      <div className="min-w-0">
        <p className="truncate text-[13px] font-medium text-paper">
          {analysis.origin.name.split(',')[0]}{' '}
          <span className="mx-1 text-faint">→</span>{' '}
          {analysis.destination.name.split(',')[0]}
        </p>
        <p className="mt-1 truncate font-mono text-[9px] uppercase tracking-[0.07em] text-faint">
          {formatDateTime(analysis.created_at, { year: undefined })} ·{' '}
          {formatWeight(analysis.load_weight_lbs)} · {analysis.route_count}{' '}
          {analysis.route_count === 1 ? 'route' : 'routes'}
        </p>
      </div>
      <div className="hidden lg:block">
        <p className="tech-label text-[8px]">Recommended</p>
        <p className="mt-1 text-[11px] text-paper">{analysis.recommended_label ?? '—'}</p>
      </div>
      <div className="hidden lg:block">
        <p className="tech-label text-[8px]">Coverage</p>
        <p className="tabular mt-1 font-mono text-[11px] text-muted">
          {formatPercent(analysis.forecast_coverage_pct, 0)}
        </p>
      </div>
      <div className="flex items-center justify-end gap-2 lg:justify-start">
        <RiskBadge level={analysis.highest_risk} size="xs" />
        {analysis.no_travel_route_count > 0 && (
          <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-[#FF7A70]">
            no-go
          </span>
        )}
      </div>
      <ArrowRight className="hidden h-3.5 w-3.5 text-faint transition-colors group-hover:text-lime lg:block" />
    </Link>
  )
}

function RecentPanel({
  data,
  isError,
  onRetry,
}: {
  data?: DashboardResponse
  isError?: boolean
  onRetry?: () => void
}) {
  return (
    <Panel>
      <PanelHeader
        eyebrow="Analysis log"
        title="Recent corridor evaluations"
        meta={
          <Link
            to="/history"
            className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-muted transition-colors hover:text-lime"
          >
            Full log <ArrowRight className="h-3 w-3" />
          </Link>
        }
      />
      {isError ? (
        <ErrorState
          message="The analysis log could not be loaded from the API."
          onRetry={onRetry}
          compact
          className="m-4"
        />
      ) : data && data.recent_analyses.length > 0 ? (
        <div>
          <div className="hidden grid-cols-[minmax(0,1.35fr)_150px_130px_140px_32px] gap-4 border-b border-line-soft bg-ink-950/40 px-5 py-2.5 font-mono text-[8px] uppercase tracking-[0.13em] text-faint lg:grid">
            <span>Corridor / created</span>
            <span>Recommended</span>
            <span>Forecast coverage</span>
            <span>Highest risk</span>
            <span />
          </div>
          {data.recent_analyses.map((analysis) => (
            <RecentAnalysisLink key={analysis.id} analysis={analysis} />
          ))}
        </div>
      ) : (
        <EmptyState
          className="m-4 border-0 bg-ink-950/25"
          title="No analyses on the board"
          description="Start with a corridor, a departure time, and an exact load. STORMHAUL will only persist a result when real routing and weather are available."
          action={
            <Link to="/plan" className={buttonClasses({ size: 'md' })}>
              Run first analysis <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
      )}
    </Panel>
  )
}

function SystemSnapshotPanel() {
  const { data, isError, refetch, isFetching } = useHealth()
  const checks = data?.checks
  const rows = [
    { icon: Waypoints, label: 'Routing', check: checks?.routing, detail: checks?.routing?.mode },
    { icon: CloudLightning, label: 'Weather', check: checks?.weather, detail: checks?.weather?.provider },
    { icon: Activity, label: 'Database', check: checks?.database, detail: checks?.database?.engine },
  ]
  const allUp = data?.status === 'ready'
  return (
    <Panel className="h-full">
      <PanelHeader
        eyebrow="Infrastructure"
        title="System snapshot"
        action={
          <Link
            to="/system"
            className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-muted hover:text-lime"
          >
            Details <ArrowUpRight className="h-3 w-3" />
          </Link>
        }
      />
      <div className="p-5">
        <div className="flex items-center justify-between border border-line bg-ink-950/40 px-4 py-3">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                isError
                  ? 'bg-signal-red'
                  : allUp
                    ? 'bg-signal-green animate-pulse-dot'
                    : 'bg-signal-amber',
              )}
            />
            <span className="tech-label mb-0 text-[9px]">
              {isError ? 'API unreachable' : data?.status ?? 'Checking'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            className="font-mono text-[8px] uppercase tracking-[0.1em] text-faint hover:text-lime"
          >
            {isFetching ? 'Syncing…' : 'Refresh'}
          </button>
        </div>
        <div className="mt-4 divide-y divide-line-soft">
          {rows.map((row) => {
            const Icon = row.icon
            const status = row.check?.status
            return (
              <div key={row.label} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-2.5">
                  <Icon className="h-3.5 w-3.5 text-faint" />
                  <span className="text-[11px] text-muted">{row.label}</span>
                </div>
                <div className="text-right">
                  <span
                    className={cn(
                      'font-mono text-[9px] uppercase tracking-[0.08em]',
                      status === 'up' || row.label === 'Weather'
                        ? 'text-signal-green'
                        : 'text-signal-amber',
                    )}
                  >
                    {status ?? 'unknown'}
                  </span>
                  <span className="ml-2 hidden font-mono text-[8px] text-faint sm:inline">
                    {row.detail}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
        <div className="mt-4 border-t border-line-soft pt-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-3.5 w-3.5 text-faint" />
            <p className="text-[10px] text-muted">
              {data
                ? `Snapshot generated ${formatDateTime(data.timestamp, { year: undefined })}`
                : 'Waiting for the API health snapshot.'}
            </p>
          </div>
          <p className="mt-3 text-[10px] leading-5 text-faint">
            Public OSRM is a development fallback. Configure OpenRouteService for production
            dispatch.
          </p>
        </div>
      </div>
    </Panel>
  )
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-[146px]" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Skeleton className="h-[340px]" />
        <Skeleton className="h-[340px]" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Skeleton className="h-[300px]" />
        <Skeleton className="h-[300px]" />
      </div>
    </div>
  )
}

export function DashboardPage() {
  const reduceMotion = useReducedMotion()
  const dashboard = useQuery({
    queryKey: ['dashboard'],
    queryFn: ({ signal }) => getDashboard(signal),
    refetchInterval: 60_000,
  })

  return (
    <div>
      <PageHeader
        index="01"
        eyebrow="Operations dashboard"
        title={
          <>
            The corridor picture,
            <br />
            <span className="text-muted">before the wheels roll.</span>
          </>
        }
        description="A live command view over persisted route analyses. Severe exposure is ranked first; speed is never allowed to win."
        actions={
          <>
            <Link to="/history" className={buttonClasses({ variant: 'outline', size: 'md' })}>
              Analysis log
            </Link>
            <Link to="/plan" className={buttonClasses({ size: 'md' })}>
              <Route className="h-3.5 w-3.5" /> New analysis
            </Link>
          </>
        }
      />

      {dashboard.isLoading ? (
        <DashboardSkeleton />
      ) : dashboard.isError ? (
        <ErrorState
          title="Dashboard unavailable"
          message={errorMessage(dashboard.error)}
          onRetry={() => void dashboard.refetch()}
          className="min-h-[420px]"
        />
      ) : dashboard.data ? (
        <motion.div
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4 }}
          className="space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border border-line-soft bg-ink-900/60 px-4 py-2.5">
            <div className="flex items-center gap-3">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-signal-green" />
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                Operational picture
              </span>
              <span className="hidden h-3 w-px bg-line sm:block" />
              <span className="hidden font-mono text-[9px] uppercase tracking-[0.1em] text-faint sm:inline">
                Persisted analyses only
              </span>
            </div>
            <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
              Generated {formatDateTime(dashboard.data.generated_at, { year: undefined })} local
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {statEntries(dashboard.data).map((stat) => (
              <StatCard key={stat.label} {...stat} />
            ))}
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <ExposurePanel data={dashboard.data} />
            <AlertPanel data={dashboard.data} />
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
            <RecentPanel data={dashboard.data} onRetry={() => void dashboard.refetch()} />
            <div className="space-y-4">
              <SystemSnapshotPanel />
              <div className="border border-line-soft bg-ink-950 p-5">
                <SectionLabel>Dispatch doctrine</SectionLabel>
                <div className="mt-4 grid grid-cols-2 gap-4">
                  <div>
                    <ShieldX className="h-4 w-4 text-signal-red" />
                    <p className="mt-2.5 text-[11px] font-medium text-paper">No route is “safe”</p>
                    <p className="mt-1 text-[10px] leading-4 text-faint">
                      The engine ranks least-risk available options and surfaces no-travel
                      exposure prominently.
                    </p>
                  </div>
                  <div>
                    <ShieldCheck className="h-4 w-4 text-lime" />
                    <p className="mt-2.5 text-[11px] font-medium text-paper">Real data only</p>
                    <p className="mt-1 text-[10px] leading-4 text-faint">
                      Missing forecasts stay UNKNOWN. Provider failures produce errors, never
                      invented weather.
                    </p>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-1.5 border-t border-line-soft pt-4">
                  {RISK_LEVELS.map((level) => (
                    <RiskBadge key={level} level={level} size="xs" />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      ) : null}
    </div>
  )
}
