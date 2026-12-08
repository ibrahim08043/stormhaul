import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowUpRight,
  CheckCircle2,
  CloudSun,
  Database,
  Map,
  Waypoints,
} from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { buttonClasses } from '../components/ui/Button'
import { Panel, SectionLabel } from '../components/ui/Panel'
import { PlannerForm } from '../features/planner/PlannerForm'
import { RISK_META, RISK_THRESHOLDS } from '../lib/risk'
import { useHealth } from '../hooks/useHealth'

const rankingRules = [
  {
    index: '01',
    title: 'Fewest SEVERE miles',
    description: 'Every route is first ordered by exposure to severe conditions.',
  },
  {
    index: '02',
    title: 'Fewest HIGH miles',
    description: 'The safety ordering continues before comfort or speed is considered.',
  },
  {
    index: '03',
    title: 'Lowest weighted risk',
    description: 'Mileage-weighted average risk captures the full corridor profile.',
  },
  {
    index: '04',
    title: 'Shortest drive time',
    description: 'Only a final tie-breaker. Speed never outranks a safety metric.',
  },
]

const providerRows = [
  { key: 'routing' as const, label: 'Routing', icon: Waypoints },
  { key: 'weather' as const, label: 'Forecast', icon: CloudSun },
  { key: 'geocoding' as const, label: 'Geocoding', icon: Map },
  { key: 'database' as const, label: 'Analysis store', icon: Database },
]

export function PlannerPage() {
  const reduceMotion = useReducedMotion()
  const { data: health } = useHealth()

  return (
    <div>
      <PageHeader
        index="02"
        eyebrow="New dispatch analysis"
        title={
          <>
            Set the corridor.
            <br />
            <span className="text-muted">Interrogate the weather.</span>
          </>
        }
        description="Route alternatives are scored at every checkpoint ETA using live forecasts and your exact load envelope. No synthetic route, weather, or recommendation is produced."
        actions={
          <Link to="/history" className={buttonClasses({ variant: 'outline', size: 'md' })}>
            Analysis log
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative border border-line bg-ink-900 bg-panel-sheen"
        >
          <span className="absolute right-0 top-0 h-14 w-14 border-b border-l border-line-soft bg-technical-grid bg-grid-24 opacity-60" />
          <PlannerForm />
        </motion.div>

        <motion.aside
          initial={reduceMotion ? false : { opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4 xl:sticky xl:top-[68px]"
        >
          <Panel>
            <div className="border-b border-line-soft p-4">
              <SectionLabel>Ranking protocol</SectionLabel>
              <p className="mt-3 text-[11px] leading-5 text-muted">
                Lexicographic and safety-first. A faster route can never jump ahead of a safer one.
              </p>
            </div>
            <div>
              {rankingRules.map((rule) => (
                <div
                  key={rule.index}
                  className="grid grid-cols-[28px_1fr] gap-2.5 border-b border-line-soft px-4 py-3.5 last:border-b-0"
                >
                  <span className="pt-0.5 font-mono text-[9px] text-lime">{rule.index}</span>
                  <div>
                    <p className="text-[11px] font-medium text-paper">{rule.title}</p>
                    <p className="mt-1 text-[10px] leading-4 text-faint">{rule.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel>
            <div className="border-b border-line-soft p-4">
              <SectionLabel>Classification bands</SectionLabel>
            </div>
            <div className="p-4">
              <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2">
                {RISK_THRESHOLDS.map((band) => (
                  <div key={band.level} className="contents">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: RISK_META[band.level].color }}
                      />
                      <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted">
                        {band.level === 'NO_TRAVEL' ? 'No travel' : band.level}
                      </span>
                    </div>
                    <span className="tabular text-right font-mono text-[9px] text-faint">
                      {band.wind}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-4 border-t border-line-soft pt-3 text-[10px] leading-4 text-faint">
                Full wind, rain, and snow matrix in{' '}
                <Link to="/system#thresholds" className="text-muted underline decoration-line underline-offset-2 hover:text-lime">
                  System reference
                </Link>
                . Highest factor governs the checkpoint.
              </p>
            </div>
          </Panel>

          <Panel>
            <div className="flex items-center justify-between border-b border-line-soft p-4">
              <SectionLabel>Live providers</SectionLabel>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  health?.status === 'ready'
                    ? 'bg-signal-green'
                    : health?.status === 'degraded'
                      ? 'bg-signal-amber'
                      : 'bg-faint'
                }`}
              />
            </div>
            <div className="divide-y divide-line-soft">
              {providerRows.map((row) => {
                const Icon = row.icon
                const check = health?.checks[row.key]
                return (
                  <div key={row.key} className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Icon className="h-3.5 w-3.5 text-faint" />
                      <span className="text-[11px] text-muted">{row.label}</span>
                    </div>
                    <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.1em] text-faint">
                      {check?.status === 'up' || row.key === 'weather' ? (
                        <CheckCircle2 className="h-2.5 w-2.5 text-signal-green" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-faint" />
                      )}
                      {check?.status ?? 'checking'}
                    </span>
                  </div>
                )
              })}
            </div>
          </Panel>

          <div className="border border-line-soft bg-ink-950/55 p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
              Data integrity
            </p>
            <p className="mt-2 text-[10px] leading-5 text-muted">
              Provider failures are surfaced. A missing forecast is classified{' '}
              <span className="text-paper">UNKNOWN</span>, never LOW. If no checkpoint can be
              matched to a forecast, the analysis is rejected.
            </p>
          </div>
        </motion.aside>
      </div>
    </div>
  )
}
