import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BrandMark } from './BrandMark'
import { useHealth } from '../../hooks/useHealth'
import { cn } from '../../lib/cn'

function utcClock(date: Date): string {
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}:${String(date.getUTCSeconds()).padStart(2, '0')}Z`
}

export function TopStrip() {
  const [now, setNow] = useState(() => new Date())
  const { data, isError } = useHealth()

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const status = isError ? 'offline' : data?.status ?? 'checking'
  const statusLabel =
    status === 'ready'
      ? 'All systems nominal'
      : status === 'degraded'
        ? 'Development fallback'
        : status === 'offline'
          ? 'API unreachable'
          : 'Checking systems'

  return (
    <header className="sticky top-0 z-30 flex h-11 items-center justify-between border-b border-line-soft bg-ink-950/88 px-4 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Link to="/" className="flex items-center gap-2 md:hidden" aria-label="STORMHAUL home">
          <BrandMark className="h-5 w-5" />
          <span className="font-display text-xs font-semibold tracking-[0.14em] text-paper">
            STORMHAUL
          </span>
        </Link>
        <div className="hidden items-center gap-3 md:flex">
          <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-faint">
            Dispatch intelligence
          </span>
          <span className="h-3 w-px bg-line" />
          <span className="font-mono text-[9px] uppercase tracking-[0.13em] text-muted">
            Weather-aware corridor operations
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-5">
        <div className="hidden items-center gap-2 sm:flex">
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              status === 'ready' && 'bg-signal-green',
              status === 'degraded' && 'bg-signal-amber',
              (status === 'offline' || status === 'not_ready') && 'bg-signal-red',
              status === 'checking' && 'bg-faint',
            )}
          />
          <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted">
            {statusLabel}
          </span>
        </div>
        <span className="h-3 w-px bg-line" />
        <span className="tabular font-mono text-[10px] text-muted">{utcClock(now)}</span>
        <span className="hidden font-mono text-[8px] uppercase tracking-[0.16em] text-faint sm:inline">
          UTC
        </span>
      </div>
    </header>
  )
}
