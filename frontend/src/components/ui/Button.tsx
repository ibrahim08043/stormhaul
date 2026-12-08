import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '../../lib/cn'

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon'

interface ButtonVariantOptions {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-lime text-ink-950 hover:bg-lime-soft active:bg-lime-dim shadow-glow hover:shadow-glow-strong',
  secondary:
    'border border-line bg-ink-800 text-paper hover:border-line-strong hover:bg-ink-750',
  outline:
    'border border-line-strong bg-transparent text-paper hover:border-lime/60 hover:text-lime',
  ghost: 'text-muted hover:bg-ink-800 hover:text-paper',
  danger:
    'border border-signal-red/40 bg-signal-red/10 text-[#FF8B82] hover:bg-signal-red/15 hover:text-paper',
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[11px] gap-1.5',
  md: 'h-10 px-4 text-xs gap-2',
  lg: 'h-12 px-5 text-[13px] gap-2.5',
  icon: 'h-9 w-9 p-0',
}

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  className,
}: ButtonVariantOptions = {}): string {
  return cn(
    'inline-flex select-none items-center justify-center whitespace-nowrap rounded-sm font-mono font-medium uppercase tracking-[0.1em] transition-all duration-200 disabled:pointer-events-none disabled:opacity-45',
    variantClasses[variant],
    sizeClasses[size],
    className,
  )
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: ReactNode
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={buttonClasses({ variant, size, className })}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : icon}
      {children}
    </button>
  )
}
