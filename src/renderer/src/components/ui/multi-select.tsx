import { useMemo, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { matchesComboboxOption, type ComboboxOption } from './combobox'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { cn } from './utils'

export interface MultiSelectProps {
  value: string[]
  onChange: (value: string[]) => void
  options: ReadonlyArray<ComboboxOption>
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  closeOnSelect?: boolean
  maxTagCount?: number
  size?: 'sm' | 'default'
  disabled?: boolean
  className?: string
  'aria-label'?: string
}

export function MultiSelect({
  value,
  onChange,
  options,
  placeholder,
  searchPlaceholder,
  emptyText = 'No matching options',
  closeOnSelect = false,
  maxTagCount = 2,
  size = 'sm',
  disabled = false,
  className,
  'aria-label': ariaLabel
}: MultiSelectProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const optionMap = useMemo(() => new Map(options.map((opt) => [opt.value, opt])), [options])
  const filteredOptions = useMemo(
    () => options.filter((opt) => matchesComboboxOption(opt, query)),
    [options, query]
  )

  const toggleItem = (itemValue: string): void => {
    const exists = value.includes(itemValue)
    const next = exists ? value.filter((v) => v !== itemValue) : [...value, itemValue]
    onChange(next)
    if (closeOnSelect) {
      setOpen(false)
      setQuery('')
    }
  }

  const visibleValues = value.slice(0, maxTagCount)
  const hiddenCount = Math.max(0, value.length - visibleValues.length)

  return (
    <Popover
      open={open && !disabled}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <div
          role="combobox"
          tabIndex={disabled ? -1 : 0}
          aria-expanded={open}
          aria-label={ariaLabel}
          data-slot="multi-select"
          onKeyDown={(e) => {
            if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault()
              setOpen((prev) => !prev)
            }
          }}
          className={cn(
            'flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-md border border-input bg-card px-2 text-foreground shadow-2xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35',
            size === 'sm' ? 'min-h-8 py-1 text-xs' : 'min-h-9 py-1.5 text-sm',
            disabled && 'pointer-events-none opacity-50',
            className
          )}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {value.length === 0 ? (
              <span className="truncate px-0.5 text-muted-foreground">{placeholder}</span>
            ) : (
              <>
                {visibleValues.map((val) => {
                  const opt = optionMap.get(val)
                  return (
                    <span
                      key={val}
                      className="inline-flex max-w-[140px] items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-secondary-foreground"
                    >
                      <span className="truncate">{opt?.label ?? val}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${val}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleItem(val)
                        }}
                        className="cursor-pointer rounded text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-2.5" />
                      </button>
                    </span>
                  )
                })}
                {hiddenCount > 0 ? (
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                    +{hiddenCount}
                  </span>
                ) : null}
              </>
            )}
          </div>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </div>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] min-w-[220px] p-1"
      >
        <div className="mb-1 flex items-center gap-1.5 border-b border-border px-2 pb-1.5 pt-1">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder ?? placeholder}
            className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div className="max-h-60 overflow-y-auto">
          {filteredOptions.length === 0 ? (
            <div className="px-2.5 py-3 text-center text-xs text-muted-foreground">{emptyText}</div>
          ) : (
            filteredOptions.map((option) => {
              const checked = value.includes(option.value)
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={option.disabled}
                  onClick={() => toggleItem(option.value)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50',
                    checked && 'bg-accent/70 font-medium'
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{option.label ?? option.value}</span>
                  {checked ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
                </button>
              )
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
