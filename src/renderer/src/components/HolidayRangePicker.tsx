import { useState } from 'react'
import dayjs, { type Dayjs } from 'dayjs'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react'
import { DayPicker, type DateRange, type DayButtonProps } from 'react-day-picker'
import { useTranslation } from 'react-i18next'
import { classifyHolidayDate, type HolidayCalendar } from '@shared/holiday-calendar'
import { Button } from '@renderer/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import { cn } from '@renderer/components/ui/utils'

interface HolidayRangePickerProps {
  value: [Dayjs, Dayjs] | null
  calendar: HolidayCalendar
  onChange: (start: Dayjs, end: Dayjs) => void
}

export interface HolidayRangeCalendarProps {
  selected?: DateRange
  defaultMonth?: Date
  calendar: HolidayCalendar
  onSelect: (range: DateRange | undefined, triggerDate: Date) => void
}

function HolidayDayButton({
  day,
  modifiers,
  calendar,
  className,
  children,
  ...props
}: DayButtonProps & { calendar: HolidayCalendar }): React.JSX.Element {
  const dateStr = dayjs(day.date).format('YYYY-MM-DD')
  const kind = classifyHolidayDate(dateStr, calendar)
  const holidayEntry = calendar.days.get(dateStr)
  const isMakeup = holidayEntry?.isOffDay === false
  const showDot = !modifiers.outside && (kind === 'restDay' || isMakeup)

  const isEndpoint = Boolean(modifiers.range_start || modifiers.range_end)
  const isMiddle = Boolean(modifiers.range_middle)

  return (
    <button
      {...props}
      type="button"
      data-date={dateStr}
      title={holidayEntry?.name}
      className={cn(
        'relative flex size-8 cursor-pointer items-center justify-center rounded-md text-xs font-normal transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring/40',
        modifiers.outside && 'text-muted-foreground/40',
        modifiers.today && !isEndpoint && 'font-semibold text-primary',
        isMiddle && 'rounded-none bg-primary/12 text-foreground hover:bg-primary/20',
        isEndpoint && 'bg-primary text-primary-foreground hover:bg-primary/90',
        className
      )}
    >
      <span>{children}</span>
      {showDot ? (
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full',
            isMakeup ? 'bg-sky-500' : 'bg-amber-500'
          )}
        />
      ) : null}
    </button>
  )
}

export function HolidayRangeCalendar({
  selected,
  defaultMonth,
  calendar,
  onSelect
}: HolidayRangeCalendarProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-2.5">
      <DayPicker
        mode="range"
        numberOfMonths={2}
        weekStartsOn={1}
        selected={selected}
        defaultMonth={defaultMonth}
        onSelect={(range, triggerDate) => {
          if (triggerDate) onSelect(range, triggerDate)
        }}
        classNames={{
          root: 'select-none',
          months: 'relative flex flex-col gap-4 sm:flex-row',
          month: 'flex flex-col gap-2',
          month_caption: 'relative flex h-7 items-center justify-center',
          caption_label: 'text-xs font-semibold text-foreground',
          nav: 'pointer-events-none absolute inset-x-0 top-0 z-10 flex h-7 items-center justify-between',
          button_previous:
            'pointer-events-auto inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
          button_next:
            'pointer-events-auto inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
          month_grid: 'border-collapse',
          weekdays: 'flex',
          weekday: 'w-8 text-center text-[11px] font-medium text-muted-foreground',
          weeks: 'mt-1 flex flex-col gap-0.5',
          week: 'flex',
          day: 'p-0'
        }}
        components={{
          Chevron: ({ orientation }) =>
            orientation === 'left' ? (
              <ChevronLeft className="size-3.5" />
            ) : (
              <ChevronRight className="size-3.5" />
            ),
          DayButton: (dayButtonProps) => (
            <HolidayDayButton {...dayButtonProps} calendar={calendar} />
          )
        }}
      />
      <div className="flex items-center gap-3 border-t border-border pt-2 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-amber-500" />
          {t('holidays.restDay')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-sky-500" />
          {t('holidays.makeupWorkday')}
        </span>
      </div>
    </div>
  )
}

export function HolidayRangePicker({
  value,
  calendar,
  onChange
}: HolidayRangePickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [draftRange, setDraftRange] = useState<DateRange | undefined>(undefined)
  const [awaitingEnd, setAwaitingEnd] = useState(false)

  const committedRange: DateRange | undefined = value
    ? { from: value[0].toDate(), to: value[1].toDate() }
    : undefined

  const displayedRange = open && draftRange ? draftRange : committedRange
  const labelText = value
    ? `${value[0].format('YYYY-MM-DD')} ~ ${value[1].format('YYYY-MM-DD')}`
    : '—'

  const handleOpenChange = (nextOpen: boolean): void => {
    setOpen(nextOpen)
    if (nextOpen) {
      setDraftRange(committedRange)
      setAwaitingEnd(false)
    } else {
      setDraftRange(undefined)
      setAwaitingEnd(false)
    }
  }

  const handleSelect = (_nextRange: DateRange | undefined, triggerDate: Date): void => {
    if (!awaitingEnd || !draftRange?.from) {
      setDraftRange({ from: triggerDate, to: undefined })
      setAwaitingEnd(true)
      return
    }

    const from = draftRange.from
    const [startDate, endDate] =
      triggerDate.getTime() < from.getTime() ? [triggerDate, from] : [from, triggerDate]
    setDraftRange({ from: startDate, to: endDate })
    setAwaitingEnd(false)
    setOpen(false)
    onChange(dayjs(startDate), dayjs(endDate))
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 w-[236px] max-w-full justify-start gap-2 px-2.5 font-mono text-xs font-normal tabular-nums"
        >
          <CalendarIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{labelText}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3">
        <HolidayRangeCalendar
          selected={displayedRange}
          defaultMonth={value?.[0].toDate()}
          calendar={calendar}
          onSelect={handleSelect}
        />
      </PopoverContent>
    </Popover>
  )
}
