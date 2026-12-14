import type { ReactNode } from 'react'
import { Inbox } from 'lucide-react'
import { cn } from './utils'

export interface EmptyProps {
  icon?: ReactNode
  title?: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}

export function Empty({
  icon,
  title,
  description,
  action,
  className
}: EmptyProps): React.JSX.Element {
  return (
    <div
      data-slot="empty"
      className={cn(
        'flex flex-col items-center justify-center gap-2 py-8 text-center text-muted-foreground',
        className
      )}
    >
      <div className="flex size-10 items-center justify-center rounded-full bg-muted/80 text-muted-foreground">
        {icon ?? <Inbox className="size-5" />}
      </div>
      {title ? <div className="text-sm font-medium text-foreground">{title}</div> : null}
      {description ? (
        <div className="max-w-sm text-xs text-muted-foreground">{description}</div>
      ) : null}
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  )
}
