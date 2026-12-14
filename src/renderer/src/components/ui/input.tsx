import type { ComponentProps } from 'react'
import { cn } from './utils'

export interface InputProps extends Omit<ComponentProps<'input'>, 'size'> {
  inputSize?: 'default' | 'sm'
}

export function Input({
  className,
  type = 'text',
  inputSize = 'default',
  ...props
}: InputProps): React.JSX.Element {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn(
        'flex w-full min-w-0 rounded-md border border-input bg-card px-2.5 text-sm text-foreground shadow-2xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35 disabled:cursor-not-allowed disabled:opacity-50',
        inputSize === 'sm' ? 'h-8 text-xs' : 'h-9',
        className
      )}
      {...props}
    />
  )
}
