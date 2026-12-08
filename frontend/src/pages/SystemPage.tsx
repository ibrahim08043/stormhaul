import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Database,
  GitCompareArrows,
  KeyRound,
  Layers3,
  MapPin,
  Radio,
  RefreshCw,
  ServerCog,
  ShieldAlert,
  Waypoints,
  XCircle,
} from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { Panel, PanelHeader, SectionLabel } from '../components/ui/Panel'
import { RiskBadge } from '../components/ui/RiskBadge'
import { ErrorState } from '../components/ui/StateDisplay'
import { useHealth } from '../hooks/useHealth'
import { formatDateTime } from '../lib/format'
import { RISK_META, RISK_THRESHOLDS } from '../lib/risk'
import { cn } from '../lib/cn'

function statusTone(status: string | undefined): {
  color: string
  text: string
  label: string
} {
  if (status === 'up' || status === 'ready') {
    return { color: 'bg-signal-green', text: 'text-signal-green', label: 'Operational' }
  }
  if (status === 'degraded') {
    return { color: 'bg-signal-amber', text: 'text-signal-amber', label: 'Degraded' }
  }
  if (status === 'down' || status === 'not_ready' || status === 'unconfigured') {
    return { color: 'bg-signal-red', text: 'text-signal-red', label: 'Not ready' }
  }
  return { color: 'bg-faint', text: 'text-muted', label: 'Unknown' }
}

function CheckCard({
  icon: Icon,
  title,
  status,
  children,
}: {
  icon: typeof Activity
  title: string
  status?: string
  children: React.ReactNode
}) {
  const tone = statusTone(status)
  return (
    <div className="border border-line-soft bg-ink-900 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-8 w-8 items-center justify-center border border-line bg-ink-850 text-muted">
          <Icon className="h-3.5 w-3.5" />
        </div>
        <span className={cn('flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.1em]', tone.text)}>
          <span className={cn('h-1.5 w-1.5 rounded-full', tone.color)} />
          {tone.label}
        </span>
      </div>
      <p className="mt-4 text-[12px] font-medium text-paper">{title}</p>
      <div className="mt-2 space-y-1 text-[10px] leading-4 text-faint">{children}</div>
    </div>
  )
}

export function SystemPage() {
  const health = useHealth()

  if (health.isLoading) {
    return (
      <div>
        <PageHeader
          index="04"
          eyebrow="System reference"
          title="Provider health and decision rules."
          description="Inspecting the active data providers, operational limits, and the exact thresholds enforced by the risk engine."
        />
        <div className="flex min-h-[360px] items-center justify-center border border-line bg-ink-900">
          <div className="text-center">
            <Radio className="mx-auto h-5 w-5 animate-pulse text-lime" />
            <p className="tech-label mt-4">Reading system telemetry</p>
          </div>
        </div>
      </div>
    )
  }

  if (health.isError || !health.data) {
    return (
      <div>
        <PageHeader
          index="04"
          eyebrow="System reference"
          title="Provider health and decision rules."
          description="Inspecting the active data providers, operational limits, and the exact thresholds enforced by the risk engine."
        />
        <ErrorState
          title="Health endpoint unreachable"
          message="STORMHAUL could not read system status. Confirm the Django API is running, then retry."
          onRetry={() => void health.refetch()}
        />
      </div>
    )
  }

  const { data } = health
  const overall = statusTone(data.status)
  const routing = data.checks.routing
  const routingMode =
    routing.mode === 'openrouteservice'
      ? 'OpenRouteService'
      : routing.mode === 'osrm-public'
        ? 'Public OSRM fallback'
        : 'Unconfigured'

  return (
    <div>
      <PageHeader
        index="04"
        eyebrow="System reference"
        title={
          <>
            Provider health
            <br />
            <span className="text-muted">and decision rules.</span>
          </>
        }
        description="The live state of routing, forecast, geocoding, persistence, and cache services — plus the exact rules the risk engine enforces."
        actions={
          <Button
            variant="outline"
            size="md"
            onClick={() => void health.refetch()}
            loading={health.isFetching}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Refresh status
          </Button>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,1fr)]">
        <div className="min-w-0 space-y-5">
          <div
            className={cn(
              'relative overflow-hidden border bg-ink-900 p-5 sm:p-6',
              data.status === 'ready' && 'border-signal-green/25',
              data.status === 'degraded' && 'border-signal-amber/30',
              data.status === 'not_ready' && 'border-signal-red/30',
            )}
          >
            <div className="absolute right-0 top-0 h-24 w-24 bg-technical-grid bg-grid-24 opacity-40" />
            <div className="relative flex flex-wrap items-start justify-between gap-5">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className={cn('h-2 w-2 rounded-full', overall.color)} />
                  <span className={cn('font-mono text-[9px] uppercase tracking-[0.16em]', overall.text)}>
                    {overall.label}
                  </span>
                  <span className="h-3 w-px bg-line" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                    API v{data.version}
                  </span>
                </div>
                <h2 className="mt-4 font-display text-3xl tracking-[-0.035em] text-paper">
                  {data.status === 'ready'
                    ? 'Systems ready.'
                    : data.status === 'degraded'
                      ? 'Running on fallback.'
                      : 'Action required.'}
                </h2>
                <p className="mt-2 max-w-xl text-[11px] leading-5 text-muted">
                  {data.status === 'degraded'
                    ? 'The API is available, but at least one provider is operating in a development fallback mode. Review routing before production use.'
                    : data.status === 'ready'
                      ? 'All required providers report ready. Forecast data remains subject to provider horizon and accuracy limits.'
                      : 'One or more required services are unavailable. New analyses may fail until configuration is corrected.'}
                </p>
              </div>
              <div className="border border-line bg-ink-950/50 px-4 py-3 text-right">
                <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-faint">Last check</p>
                <p className="tabular mt-1 font-mono text-[10px] text-muted">
                  {formatDateTime(data.timestamp, { year: undefined })}
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <CheckCard icon={Database} title="Persistence" status={data.checks.database.status}>
              <p>Engine · {String(data.checks.database.engine ?? 'unknown')}</p>
              <p>Health query executed against the live database.</p>
            </CheckCard>
            <CheckCard icon={Waypoints} title="Routing" status={data.checks.routing.status}>
              <p>Mode · {routingMode}</p>
              <p>
                ORS key configured ·{' '}
                {routing.openrouteservice_key_configured ? 'yes' : 'no'}
              </p>
              <p>OSRM fallback · {routing.public_fallback_allowed ? 'allowed' : 'disabled'}</p>
            </CheckCard>
            <CheckCard icon={CloudSun} title="Weather" status={data.checks.weather.status}>
              <p>Provider · {data.checks.weather.provider ?? 'Open-Meteo'}</p>
              <p>Forecast horizon · {String(data.checks.weather.forecast_days ?? '—')} days</p>
              <p>API key required · no</p>
            </CheckCard>
            <CheckCard icon={MapPin} title="Geocoding" status={data.checks.geocoding.status}>
              <p>Provider · {data.checks.geocoding.provider ?? 'Nominatim'}</p>
              <p>Public OpenStreetMap search with polite rate limiting.</p>
            </CheckCard>
          </div>

          <Panel>
            <PanelHeader
              eyebrow="Data lineage"
              title="How a decision is assembled"
              meta={<span className="tech-label text-[8px]">No synthetic fallbacks</span>}
            />
            <div className="grid gap-px bg-line-soft sm:grid-cols-5">
              {[
                {
                  icon: Waypoints,
                  step: '01',
                  title: 'Route',
                  detail: 'Real ORS or OSRM alternatives, deduplicated.',
                },
                {
                  icon: GitCompareArrows,
                  step: '02',
                  title: 'Checkpoints',
                  detail: 'Distance-spaced samples with interpolated ETAs.',
                },
                {
                  icon: CloudSun,
                  step: '03',
                  title: 'Forecast',
                  detail: 'Open-Meteo hourly values nearest each ETA.',
                },
                {
                  icon: ShieldAlert,
                  step: '04',
                  title: 'Risk',
                  detail: 'Weather bands plus exact load-driven wind floors.',
                },
                {
                  icon: Layers3,
                  step: '05',
                  title: 'Ranking',
                  detail: 'Lexicographic safety-first recommendation.',
                },
              ].map((step) => {
                const Icon = step.icon
                return (
                  <div key={step.step} className="bg-ink-900 p-4">
                    <div className="flex items-center justify-between">
                      <Icon className="h-4 w-4 text-lime" strokeWidth={1.5} />
                      <span className="font-mono text-[8px] text-faint">{step.step}</span>
                    </div>
                    <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.1em] text-paper">
                      {step.title}
                    </p>
                    <p className="mt-1.5 text-[9px] leading-4 text-faint">{step.detail}</p>
                  </div>
                )
              })}
            </div>
          </Panel>

          <Panel id="thresholds" className="scroll-mt-24">
            <PanelHeader
              eyebrow="Risk engine"
              title="Exact classification thresholds"
              meta={
                <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.1em] text-faint">
                  <KeyRound className="h-3 w-3" /> Highest factor wins
                </span>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line-soft bg-ink-950/45">
                    <th className="px-4 py-3 font-mono text-[8px] font-medium uppercase tracking-[0.12em] text-faint">
                      Band
                    </th>
                    <th className="px-4 py-3 font-mono text-[8px] font-medium uppercase tracking-[0.12em] text-faint">
                      Wind
                    </th>
                    <th className="px-4 py-3 font-mono text-[8px] font-medium uppercase tracking-[0.12em] text-faint">
                      Rain
                    </th>
                    <th className="px-4 py-3 font-mono text-[8px] font-medium uppercase tracking-[0.12em] text-faint">
                      Snow
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {RISK_THRESHOLDS.map((band) => (
                    <tr key={band.level} className="border-b border-line-soft last:border-b-0">
                      <td className="px-4 py-3.5">
                        <span className="flex items-center gap-2.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: RISK_META[band.level].color }}
                          />
                          <RiskBadge level={band.level} size="xs" withDot={false} />
                        </span>
                      </td>
                      <td className="tabular px-4 py-3.5 font-mono text-[10px] text-muted">{band.wind}</td>
                      <td className="tabular px-4 py-3.5 font-mono text-[10px] text-muted">{band.rain}</td>
                      <td className="tabular px-4 py-3.5 font-mono text-[10px] text-muted">{band.snow}</td>
                    </tr>
                  ))}
                  <tr className="bg-ink-950/35">
                    <td className="px-4 py-3.5">
                      <RiskBadge level="UNKNOWN" size="xs" withDot={false} />
                    </td>
                    <td className="px-4 py-3.5 text-[10px] text-faint" colSpan={3}>
                      Any unavailable field. UNKNOWN is never treated as LOW and never awarded a
                      favourable score.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="border-t border-line-soft px-4 py-3 text-[10px] leading-5 text-faint">
              Rain and snow use inclusive upper bounds at 0.25/0.50/1.00 and 1.0/2.0/3.0 in/h;
              wind uses half-open bands at 25/35/45/55 mph. Every finite non-negative value maps
              to exactly one band.
            </div>
          </Panel>

          <Panel>
            <PanelHeader eyebrow="Load rules" title="When weight changes the wind band" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <div className="border border-line bg-ink-950/35 p-4">
                <p className="tech-label text-[9px]">30,001 – 40,000 lb</p>
                <p className="mt-3 text-[12px] text-paper">Wind 45–54 mph → NO TRAVEL</p>
                <p className="mt-2 text-[10px] leading-5 text-faint">
                  Medium-load rule. Wind at 55 mph or above is already NO TRAVEL.
                </p>
              </div>
              <div className="border border-signal-orange/25 bg-signal-orange/[0.035] p-4">
                <p className="tech-label text-[9px] text-signal-orange">Above 40,000 lb</p>
                <p className="mt-3 text-[12px] text-paper">Wind 35–44 mph → SEVERE</p>
                <p className="mt-3 text-[12px] text-paper">Wind 45–54 mph → NO TRAVEL</p>
                <p className="mt-2 text-[10px] leading-5 text-faint">
                  Heavy-load rule. The load adjustment can only raise the final risk band, never
                  lower it.
                </p>
              </div>
            </div>
          </Panel>
        </div>

        <aside className="min-w-0 space-y-4 xl:sticky xl:top-[68px]">
          <Panel>
            <div className="border-b border-line-soft p-4">
              <SectionLabel>Operational notes</SectionLabel>
            </div>
            <div className="space-y-4 p-4">
              {data.notes.map((note) => (
                <div key={note} className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal-amber" />
                  <p className="text-[10px] leading-5 text-muted">{note}</p>
                </div>
              ))}
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal-amber" />
                <p className="text-[10px] leading-5 text-muted">
                  A recommendation is a least-risk ordering among the available routes. It is not
                  a safety clearance or a guarantee of road conditions.
                </p>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader eyebrow="Configuration" title="Runtime envelope" />
            <dl className="divide-y divide-line-soft">
              {[
                ['Cache backend', data.checks.cache.backend ?? 'locmem'],
                ['Database', String(data.checks.database.engine ?? 'unknown')],
                ['Routing mode', routingMode],
                ['Weather horizon', `${String(data.checks.weather.forecast_days ?? '—')} days`],
                ['Max load', '80,000 lb'],
                ['Analysis window', 'Now → 16-day forecast'],
                ['Map scrubber', '0 → 48 h'],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="text-[10px] text-faint">{label}</dt>
                  <dd className="text-right font-mono text-[9px] uppercase tracking-[0.06em] text-muted">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>

          <div className="border border-line-soft bg-ink-950 p-4">
            <div className="flex items-center gap-2">
              {data.status === 'ready' ? (
                <CheckCircle2 className="h-4 w-4 text-signal-green" />
              ) : data.status === 'degraded' ? (
                <ServerCog className="h-4 w-4 text-signal-amber" />
              ) : (
                <XCircle className="h-4 w-4 text-signal-red" />
              )}
              <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-paper">
                Service contract
              </p>
            </div>
            <p className="mt-3 text-[10px] leading-5 text-faint">
              The API never substitutes demo routes or invented weather. Provider errors are
              returned through a uniform JSON envelope and reflected in analysis failures.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
