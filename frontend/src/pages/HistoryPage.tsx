import { Link } from 'react-router-dom'
import { useInfiniteQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Database,
  RefreshCw,
  Route,
} from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Button, buttonClasses } from '../components/ui/Button'
import { EmptyState, ErrorState, Skeleton } from '../components/ui/StateDisplay'
import { RiskBadge } from '../components/ui/RiskBadge'
import { getAnalyses, errorMessage } from '../lib/api'
import {
  formatDateTime,
  formatDecimal,
  formatInteger,
  formatPercent,
  formatWeight,
} from '../lib/format'
import type { RecentRouteAnalysis } from '../types/api'

function AnalysisRow({ analysis }: { analysis: RecentRouteAnalysis }) {
  return (
    <tr className="group border-b border-line-soft transition-colors last:border-b-0 hover:bg-ink-850/55">
      <td className="px-4 py-4 align-top">
        <Link to={`/analysis/${analysis.id}`} className="block min-w-[240px]">
          <span className="block truncate text-[13px] font-medium text-paper group-hover:text-lime">
            {analysis.origin.name.split(',')[0]}
            <span className="mx-1.5 text-faint">→</span>
            {analysis.destination.name.split(',')[0]}
          </span>
          <span className="mt-1.5 block font-mono text-[8px] uppercase tracking-[0.12em] text-faint">
            {analysis.id.slice(0, 8)} · {analysis.routing_provider_label}
          </span>
        </Link>
      </td>
      <td className="hidden px-4 py-4 align-top md:table-cell">
        <p className="tabular whitespace-nowrap text-[11px] text-muted">
          {formatDateTime(analysis.departure_datetime, { year: undefined })}
        </p>
        <p className="mt-1 whitespace-nowrap font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
          Departed trip
        </p>
      </td>
      <td className="hidden px-4 py-4 align-top lg:table-cell">
        <p className="text-[11px] text-muted">{analysis.recommended_label ?? '—'}</p>
        <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
          {analysis.route_count} {analysis.route_count === 1 ? 'option' : 'options'}
        </p>
      </td>
      <td className="hidden px-4 py-4 align-top xl:table-cell">
        <p className="tabular font-mono text-[11px] text-muted">{formatWeight(analysis.load_weight_lbs)}</p>
        <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
          {analysis.checkpoint_interval_miles} mi samples
        </p>
      </td>
      <td className="px-4 py-4 align-top">
        <RiskBadge level={analysis.highest_risk} size="xs" />
        {analysis.no_travel_route_count > 0 && (
          <p className="mt-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-[#FF7A70]">
            {analysis.no_travel_route_count} no-travel option
          </p>
        )}
      </td>
      <td className="hidden px-4 py-4 align-top sm:table-cell">
        <p className="tabular font-mono text-[10px] text-muted">
          {formatPercent(analysis.forecast_coverage_pct, 0)}
        </p>
        <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
          {formatDecimal(analysis.average_risk_score)} avg
        </p>
      </td>
      <td className="px-4 py-4 align-middle">
        <Link
          to={`/analysis/${analysis.id}`}
          aria-label={`Open analysis ${analysis.origin.name.split(',')[0]} to ${analysis.destination.name.split(',')[0]}`}
          className="flex h-8 w-8 items-center justify-center border border-line text-faint transition-colors hover:border-lime/50 hover:text-lime"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </td>
    </tr>
  )
}

function HistorySkeleton() {
  return (
    <div className="space-y-2">
      {[0, 1, 2, 3, 4].map((item) => (
        <Skeleton key={item} className="h-[78px]" />
      ))}
    </div>
  )
}

export function HistoryPage() {
  const query = useInfiniteQuery({
    queryKey: ['analyses'],
    queryFn: ({ pageParam }) => getAnalyses({ limit: 12, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((count, page) => count + page.results.length, 0)
      return loaded < lastPage.count ? loaded : undefined
    },
  })

  const analyses = query.data?.pages.flatMap((page) => page.results) ?? []
  const total = query.data?.pages[0]?.count ?? 0

  return (
    <div>
      <PageHeader
        index="03"
        eyebrow="Analysis log"
        title={
          <>
            Every corridor decision,
            <br />
            <span className="text-muted">kept on the record.</span>
          </>
        }
        description="Persisted analyses retain their routes, checkpoint forecasts, load rules, and the exact ranking that produced the recommendation."
        actions={
          <>
            <Button
              variant="outline"
              size="md"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              icon={<RefreshCw className={query.isFetching ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />}
            >
              Refresh
            </Button>
            <Link to="/plan" className={buttonClasses({ size: 'md' })}>
              <Route className="h-3.5 w-3.5" /> New analysis
            </Link>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="border border-line-soft bg-ink-900 px-4 py-3">
          <p className="tech-label text-[8px]">Records</p>
          <p className="tabular mt-2 font-display text-2xl text-paper">{formatInteger(total)}</p>
        </div>
        <div className="border border-line-soft bg-ink-900 px-4 py-3">
          <p className="tech-label text-[8px]">Archive scope</p>
          <p className="mt-2 text-[12px] text-muted">All persisted analyses</p>
        </div>
        <div className="border border-line-soft bg-ink-900 px-4 py-3">
          <p className="tech-label text-[8px]">Data basis</p>
          <p className="mt-2 flex items-center gap-2 text-[12px] text-muted">
            <Database className="h-3.5 w-3.5 text-lime" /> Real provider observations
          </p>
        </div>
      </div>

      <div className="border border-line bg-ink-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3.5">
          <div className="flex items-center gap-3">
            <CalendarClock className="h-3.5 w-3.5 text-faint" />
            <span className="tech-label mb-0 text-[9px]">Chronological · newest first</span>
          </div>
          <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-faint">
            Page {query.data?.pages.length ?? 0} · {analyses.length} loaded
          </span>
        </div>

        {query.isLoading ? (
          <div className="p-4">
            <HistorySkeleton />
          </div>
        ) : query.isError ? (
          <ErrorState
            message={errorMessage(query.error)}
            onRetry={() => void query.refetch()}
            className="m-4"
          />
        ) : analyses.length === 0 ? (
          <EmptyState
            className="m-4 border-0"
            title="The log is empty"
            description="No analyses have been persisted yet. Run your first corridor evaluation to start the operational record."
            action={
              <Link to="/plan" className={buttonClasses({ size: 'md' })}>
                Plan a route <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line-soft bg-ink-950/45">
                  <th className="px-4 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.13em] text-faint">
                    Corridor
                  </th>
                  <th className="hidden px-4 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.13em] text-faint md:table-cell">
                    Departure
                  </th>
                  <th className="hidden px-4 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.13em] text-faint lg:table-cell">
                    Recommended
                  </th>
                  <th className="hidden px-4 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.13em] text-faint xl:table-cell">
                    Load envelope
                  </th>
                  <th className="px-4 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.13em] text-faint">
                    Risk
                  </th>
                  <th className="hidden px-4 py-2.5 font-mono text-[8px] font-medium uppercase tracking-[0.13em] text-faint sm:table-cell">
                    Coverage
                  </th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {analyses.map((analysis) => (
                  <AnalysisRow key={analysis.id} analysis={analysis} />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {query.hasNextPage && (
          <div className="flex justify-center border-t border-line-soft px-4 py-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.fetchNextPage()}
              loading={query.isFetchingNextPage}
            >
              Load next records
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
