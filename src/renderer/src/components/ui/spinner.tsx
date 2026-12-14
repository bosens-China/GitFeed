import type { ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from './utils'

export interface SpinnerProps {
  size?: 'sm' | 'default' | 'lg'
  label?: ReactNode
  className?: string
}

const SIZE_CLASS: Record<NonNullable<SpinnerProps['size']>, string> = {
  sm: 'size-3.5',
  default: 'size-5',
  lg: 'size-6'
}

export function Spinner({ size = 'default', label, className }: SpinnerProps): React.JSX.Element {
  return (
    <div
      data-slot="spinner"
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center justify-center gap-2 text-muted-foreground',
        className
      )}
    >
      <Loader2 className={cn('animate-spin text-primary', SIZE_CLASS[size])} />
      {label ? <span className="text-xs">{label}</span> : null}
    </div>
  )
}
