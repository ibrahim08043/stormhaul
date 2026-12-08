import { Link } from 'react-router-dom'
import { ArrowLeft, Compass } from 'lucide-react'
import { buttonClasses } from '../components/ui/Button'

export function NotFoundPage() {
  return (
    <div className="flex min-h-[calc(100vh-180px)] items-center justify-center">
      <div className="relative w-full max-w-2xl overflow-hidden border border-line bg-ink-900 p-8 sm:p-12">
        <span className="absolute -right-10 -top-10 h-40 w-40 rounded-full border border-line-soft" />
        <span className="absolute -right-4 -top-4 h-24 w-24 rounded-full border border-line-soft" />
        <Compass className="h-6 w-6 text-lime" />
        <p className="mt-8 font-mono text-[9px] uppercase tracking-[0.18em] text-faint">
          Error / route segment not found
        </p>
        <h1 className="mt-3 font-display text-5xl tracking-[-0.05em] text-paper">404</h1>
        <p className="mt-4 max-w-md text-sm leading-6 text-muted">
          This coordinate does not map to a STORMHAUL console view. Return to the operational
          dashboard or plot a new corridor.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link to="/" className={buttonClasses({ size: 'md', variant: 'outline' })}>
            <ArrowLeft className="h-3.5 w-3.5" /> Dashboard
          </Link>
          <Link to="/plan" className={buttonClasses({ size: 'md' })}>
            New analysis
          </Link>
        </div>
      </div>
    </div>
  )
}
