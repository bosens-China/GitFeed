import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from './popover'
import { cn } from './utils'

export interface ComboboxOption {
  value: string
  label?: ReactNode
  searchText?: string
  disabled?: boolean
}

// eslint-disable-next-line react-refresh/only-export-components
export function matchesComboboxOption(option: ComboboxOption, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const haystack = [
    option.value,
    option.searchText ?? '',
    typeof option.label === 'string' ? option.label : ''
  ]
    .join(' ')
    .toLowerCase()
  return haystack.includes(q)
}

export interface ComboboxProps {
  value: string
  onChange: (value: string) => void
  options: ReadonlyArray<ComboboxOption>
  placeholder?: string
  emptyText?: string
  freeSolo?: boolean
  size?: 'sm' | 'default'
  disabled?: boolean
  allowClear?: boolean
  className?: string
  'aria-label'?: string
  'data-testid'?: string
}

function ComboboxOptionList({
  options,
  value,
  emptyText,
  onSelect,
  preventFocusSteal
}: {
  options: ReadonlyArray<ComboboxOption>
  value: string
  emptyText: string
  onSelect: (value: string) => void
  preventFocusSteal?: boolean
}): React.JSX.Element {
  return (
    <div className="max-h-60 overflow-y-auto">
      {options.length === 0 ? (
        <div className="px-2.5 py-3 text-center text-xs text-muted-foreground">{emptyText}</div>
      ) : (
        options.map((option) => {
          const isSelected = option.value === value
          return (
            <button
              key={option.value}
              type="button"
              disabled={option.disabled}
              onMouseDown={preventFocusSteal ? (e) => e.preventDefault() : undefined}
              onClick={() => onSelect(option.value)}
              className={cn(
                'flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50',
                isSelected && 'bg-accent/70 font-medium'
              )}
            >
              <span className="min-w-0 flex-1 truncate">{option.label ?? option.value}</span>
              {isSelected ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
            </button>
          )
        })
      )}
    </div>
  )
}

export function Combobox({
  value,
  onChange,
  options,
  placeholder,
  emptyText = 'No matching options',
  freeSolo = false,
  size = 'default',
  disabled = false,
  allowClear = false,
  className,
  'aria-label': ariaLabel,
  'data-testid': dataTestId
}: ComboboxProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [freeSoloFilter, setFreeSoloFilter] = useState('')
  const anchorRef = useRef<HTMLDivElement | null>(null)

  const activeQuery = freeSolo ? freeSoloFilter : query
  const filteredOptions = useMemo(
    () => options.filter((opt) => matchesComboboxOption(opt, activeQuery)),
    [activeQuery, options]
  )
  const selectedOption = useMemo(() => options.find((opt) => opt.value === value), [options, value])
  const heightClass = size === 'sm' ? 'h-8 text-xs' : 'h-9 text-sm'

  if (freeSolo) {
    return (
      <Popover
        open={open && !disabled}
        onOpenChange={(next) => {
          setOpen(next)
          setFreeSoloFilter('')
        }}
      >
        <PopoverAnchor asChild>
          <div
            ref={anchorRef}
            data-slot="combobox"
            data-testid={dataTestId}
            data-value={value}
            className={cn(
              'relative flex w-full items-center rounded-md border border-input bg-card shadow-2xs transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/35',
              heightClass,
              disabled && 'cursor-not-allowed opacity-50',
              className
            )}
          >
            <input
              type="text"
              value={value}
              disabled={disabled}
              placeholder={placeholder}
              aria-label={ariaLabel}
              onFocus={() => {
                setFreeSoloFilter('')
                setOpen(true)
              }}
              onBlur={() => setFreeSoloFilter('')}
              onChange={(e) => {
                onChange(e.target.value)
                setFreeSoloFilter(e.target.value)
                if (!open) setOpen(true)
              }}
              className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-foreground outline-none placeholder:text-muted-foreground"
            />
            {allowClear && value && !disabled ? (
              <button
                type="button"
                aria-label="Clear"
                onClick={() => {
                  onChange('')
                  setFreeSoloFilter('')
                }}
                className="mr-1 inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            ) : null}
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              aria-label="Toggle options"
              onClick={() => {
                setFreeSoloFilter('')
                setOpen((prev) => !prev)
              }}
              className="mr-1.5 inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              <ChevronDown className="size-3.5" />
            </button>
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => {
            if (
              anchorRef.current &&
              e.target instanceof Node &&
              anchorRef.current.contains(e.target)
            ) {
              e.preventDefault()
            }
          }}
          className="w-[var(--radix-popover-trigger-width)] min-w-[220px] p-1"
        >
          <ComboboxOptionList
            options={filteredOptions}
            value={value}
            emptyText={emptyText}
            preventFocusSteal
            onSelect={(next) => {
              onChange(next)
              setFreeSoloFilter('')
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
    )
  }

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
          data-slot="combobox"
          data-testid={dataTestId}
          data-value={value}
          className={cn(
            'relative flex w-full items-center rounded-md border border-input bg-card text-foreground shadow-2xs transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/35',
            heightClass,
            disabled && 'cursor-not-allowed opacity-50',
            className
          )}
        >
          <button
            type="button"
            disabled={disabled}
            aria-label={ariaLabel}
            className="flex h-full min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 bg-transparent px-2.5 text-left outline-none disabled:cursor-not-allowed"
          >
            <span className={cn('min-w-0 flex-1 truncate', !value && 'text-muted-foreground')}>
              {selectedOption?.label ?? (value || placeholder)}
            </span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
          {allowClear && value && !disabled ? (
            <button
              type="button"
              aria-label="Clear"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onChange('')
                setQuery('')
                setOpen(false)
              }}
              className="mr-1.5 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          ) : null}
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
            placeholder={placeholder}
            className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ComboboxOptionList
          options={filteredOptions}
          value={value}
          emptyText={emptyText}
          onSelect={(next) => {
            onChange(next)
            setOpen(false)
            setQuery('')
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
