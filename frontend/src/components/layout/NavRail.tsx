import { NavLink } from 'react-router-dom'
import {
  Activity,
  Archive,
  LayoutDashboard,
  Route,
  type LucideIcon,
} from 'lucide-react'
import { BrandMark } from './BrandMark'
import { cn } from '../../lib/cn'
import { useHealth } from '../../hooks/useHealth'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

const navItems: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/plan', label: 'New analysis', icon: Route },
  { to: '/history', label: 'Analysis log', icon: Archive },
  { to: '/system', label: 'System', icon: Activity },
]

function HealthPulse({ compact = false }: { compact?: boolean }) {
  const { data, isError } = useHealth()
  const status = isError ? 'offline' : data?.status ?? 'checking'
  const color =
    status === 'ready'
      ? 'bg-signal-green'
      : status === 'degraded'
        ? 'bg-signal-amber'
        : status === 'offline'
          ? 'bg-signal-red'
          : 'bg-faint'
  return (
    <div
      className={cn('flex items-center gap-2', compact && 'justify-center')}
      title={isError ? 'API unreachable' : `API status: ${status}`}
    >
      <span className={cn('h-1.5 w-1.5 animate-pulse-dot rounded-full', color)} />
      {!compact && (
        <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
          {status}
        </span>
      )}
    </div>
  )
}

export function NavRail() {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[78px] flex-col border-r border-line-soft bg-ink-950/95 md:flex">
      <NavLink
        to="/"
        aria-label="STORMHAUL dashboard"
        className="flex h-[72px] items-center justify-center border-b border-line-soft transition-opacity hover:opacity-80"
      >
        <BrandMark />
      </NavLink>

      <div className="flex flex-1 flex-col items-center py-5">
        <span className="tech-label mb-4 text-[8px] text-faint">OPS</span>
        <nav className="flex w-full flex-col items-center gap-1.5" aria-label="Primary">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'group relative flex h-12 w-12 items-center justify-center rounded-sm text-muted transition-colors duration-200 hover:bg-ink-800 hover:text-paper',
                    isActive && 'bg-ink-800 text-lime',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute -left-[15px] h-6 w-[2px] bg-lime" aria-hidden />
                    )}
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
                    <span className="pointer-events-none absolute left-[58px] z-50 whitespace-nowrap border border-line bg-ink-900 px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-paper opacity-0 shadow-panel transition-opacity group-hover:opacity-100">
                      {item.label}
                    </span>
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>
      </div>

      <div className="flex flex-col items-center gap-4 border-t border-line-soft py-5">
        <span className="font-mono text-[8px] uppercase tracking-[0.2em] text-faint [writing-mode:vertical-rl]">
          WX ROUTING
        </span>
        <HealthPulse compact />
      </div>
    </aside>
  )
}

export function MobileNav() {
  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-ink-950/95 backdrop-blur-md md:hidden"
    >
      {navItems.map((item) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex h-16 flex-col items-center justify-center gap-1.5 text-[9px] font-mono uppercase tracking-[0.08em] transition-colors',
                isActive ? 'text-lime' : 'text-muted',
              )
            }
          >
            <Icon className="h-[17px] w-[17px]" strokeWidth={1.7} />
            <span>{item.label.split(' ')[0]}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}
