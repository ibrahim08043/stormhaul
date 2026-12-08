import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertOctagon } from 'lucide-react'
import { buttonClasses } from './ui/Button'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('STORMHAUL UI error', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-ink-950 p-6">
          <div className="w-full max-w-lg border border-signal-red/30 bg-ink-900 p-8">
            <AlertOctagon className="h-6 w-6 text-signal-red" />
            <h1 className="mt-6 font-display text-3xl tracking-tight text-paper">
              Console fault.
            </h1>
            <p className="mt-3 text-sm leading-6 text-muted">
              The interface encountered an unexpected rendering error. Reload the console to
              recover. No analysis data was modified.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={buttonClasses({ size: 'md', className: 'mt-6' })}
            >
              Reload console
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
