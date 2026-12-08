import { LoaderCircle } from 'lucide-react'
import { cn } from '../../lib/cn'

export function Spinner({ className }: { className?: string }) {
  return (
    <LoaderCircle
      aria-hidden
      className={cn('h-4 w-4 animate-spin text-lime', className)}
    />
  )
}

export function LoadingPanel({ label = 'Loading telemetry' }: { label?: string }) {
  return (
    <div className="flex min-h-[200px] flex-col items-center justify-center gap-4">
      <div className="relative flex h-10 w-10 items-center justify-center border border-line bg-ink-800">
        <Spinner />
        <span className="absolute -inset-px animate-ping border border-lime/10" />
      </div>
      <p className="tech-label animate-pulse">{label}</p>
    </div>
  )
}
