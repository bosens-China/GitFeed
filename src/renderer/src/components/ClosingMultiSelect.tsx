import { useMemo } from 'react'
import { MultiSelect } from '@renderer/components/ui/multi-select'

export interface ClosingMultiSelectOption {
  label: string
  value: string
  group?: string
}

export interface ClosingMultiSelectProps {
  value?: string[]
  onChange?: (value: string[]) => void
  options: ClosingMultiSelectOption[]
  placeholder?: string
  className?: string
  disabled?: boolean
  maxTagCount?: number
  emptyText?: string
  'aria-label'?: string
}

export function ClosingMultiSelect({
  value = [],
  onChange,
  options,
  placeholder,
  className,
  disabled,
  maxTagCount = 2,
  emptyText,
  'aria-label': ariaLabel
}: ClosingMultiSelectProps): React.JSX.Element {
  const mappedOptions = useMemo(
    () =>
      options.map((opt) => ({
        value: opt.value,
        label: opt.group ? `${opt.label} (${opt.group})` : opt.label,
        searchText: opt.group ? `${opt.label} ${opt.group}` : opt.label
      })),
    [options]
  )

  return (
    <MultiSelect
      value={value}
      onChange={(next) => onChange?.(next)}
      options={mappedOptions}
      placeholder={placeholder}
      className={className}
      disabled={disabled}
      maxTagCount={maxTagCount}
      emptyText={emptyText}
      closeOnSelect
      size="sm"
      aria-label={ariaLabel}
    />
  )
}
