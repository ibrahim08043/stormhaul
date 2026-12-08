import type { ReactNode } from 'react'
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react'
import { Button } from './Button'
import { cn } from '../../lib/cn'

interface EmptyStateProps {
  title: string
  description: string
  action?: ReactNode
  icon?: ReactNode
  className?: string
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex min-h-[240px] flex-col items-center justify-center border border-dashed border-line px-6 py-10 text-center',
        className,
      )}
    >
      <div className="mb-5 flex h-11 w-11 items-center justify-center border border-line bg-ink-850 text-muted">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <h3 className="text-lg text-paper">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

interface ErrorStateProps {
  title?: string
  message: string
  onRetry?: () => void
  className?: string
  compact?: boolean
}

export function ErrorState({
  title = 'Telemetry unavailable',
  message,
  onRetry,
  className,
  compact = false,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-start border border-signal-red/30 bg-signal-red/[0.045] p-5',
        !compact && 'min-h-[200px] justify-center',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-signal-red" />
        <div>
          <h3 className="text-sm font-medium text-paper">{title}</h3>
          <p className="mt-1.5 max-w-xl text-[13px] leading-5 text-muted">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          className="ml-7 mt-4"
          onClick={onRetry}
          icon={<RefreshCw className="h-3 w-3" />}
        >
          Retry
        </Button>
      )}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn('animate-pulse bg-gradient-to-r from-ink-800 via-ink-750 to-ink-800', className)}
    />
  )
}

export function InlineNotice({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: 'neutral' | 'warning' | 'danger' | 'success'
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex items-start gap-3 border px-4 py-3 text-[12px] leading-5',
        tone === 'neutral' && 'border-line bg-ink-850/70 text-muted',
        tone === 'warning' &&
          'border-signal-amber/25 bg-signal-amber/[0.045] text-[#DEC17D]',
        tone === 'danger' &&
          'border-signal-red/30 bg-signal-red/[0.055] text-[#FF9A93]',
        tone === 'success' &&
          'border-signal-green/25 bg-signal-green/[0.045] text-[#92DDB1]',
        className,
      )}
    >
      {children}
    </div>
  )
}
