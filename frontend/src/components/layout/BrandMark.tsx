import { cn } from '../../lib/cn'

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 64 64"
      className={cn('h-8 w-8', className)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="64" height="64" rx="5" fill="#D8FF3E" />
      <path d="M12 45 26 15h9l5 12 5-12h9L40 45h-9l-4-10-4 10Z" fill="#10110F" />
      <path d="m17 52 7-16h7l-3 8 10-8h8L35 52Z" fill="#10110F" />
    </svg>
  )
}
