import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import dayjs from 'dayjs'
import { useTranslation } from 'react-i18next'
import type { ResolvedTimeRange, TimeRangePreset, TimeRangeState } from '@shared/models'
import type { HolidayCalendar } from '@shared/holiday-calendar'
import { customDayBounds, MAX_TIME_RANGE_OFFSET } from '@shared/time-range'
import { Button } from '@renderer/components/ui/button'
import { Segmented } from '@renderer/components/ui/segmented'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { HolidayRangePicker } from './HolidayRangePicker'

interface TimeRangeControlProps {
  state: TimeRangeState
  range: ResolvedTimeRange
  calendar: HolidayCalendar
  onChange: (state: TimeRangeState) => void
}

const PRESETS: readonly TimeRangePreset[] = ['day', 'week', 'month', 'quarter', 'year', 'custom']

export function TimeRangeControl({
  state,
  range,
  calendar,
  onChange
}: TimeRangeControlProps): React.JSX.Element {
  const { t } = useTranslation()
  const start = dayjs(range.start)
  const end = dayjs(state.preset === 'custom' ? range.end : new Date(range.end.getTime() - 1))
  const offset = state.preset === 'custom' ? 0 : Math.trunc(state.offset ?? 0)

  const selectDates = (startDate: Date, endDate: Date): void => {
    const bounds = customDayBounds(startDate, endDate)
    onChange({
      preset: 'custom',
      customStart: bounds.start.toISOString(),
      customEnd: bounds.end.toISOString()
    })
  }

  const stepPeriod = (delta: number): void => {
    if (state.preset === 'custom') return
    const nextOffset = Math.max(
      -MAX_TIME_RANGE_OFFSET,
      Math.min(MAX_TIME_RANGE_OFFSET, offset + delta)
    )
    onChange(
      nextOffset === 0 ? { preset: state.preset } : { preset: state.preset, offset: nextOffset }
    )
  }

  const prevLabel = t('filterBar.prevPeriod', { defaultValue: '上一周期' })
  const nextLabel = t('filterBar.nextPeriod', { defaultValue: '下一周期' })
  const backLabel = t('filterBar.backToCurrent', { defaultValue: '回到当前周期' })

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="max-w-full overflow-x-auto">
        <Segmented<TimeRangePreset>
          value={state.preset}
          options={PRESETS.map((preset) => ({
            label: t(`filterBar.preset_${preset}`),
            value: preset
          }))}
          onChange={(preset) => {
            if (preset === 'custom') selectDates(start.toDate(), end.toDate())
            else onChange({ preset })
          }}
        />
      </div>

      <div className="flex max-w-full items-center gap-1">
        {state.preset !== 'custom' && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={prevLabel}
                disabled={offset <= -MAX_TIME_RANGE_OFFSET}
                onClick={() => stepPeriod(-1)}
              >
                <ChevronLeft className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{prevLabel}</TooltipContent>
          </Tooltip>
        )}

        <HolidayRangePicker
          value={[start, end]}
          calendar={calendar}
          onChange={(startDate, endDate) => selectDates(startDate.toDate(), endDate.toDate())}
        />

        {state.preset !== 'custom' && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={nextLabel}
                disabled={offset >= MAX_TIME_RANGE_OFFSET}
                onClick={() => stepPeriod(1)}
              >
                <ChevronRight className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{nextLabel}</TooltipContent>
          </Tooltip>
        )}

        {state.preset !== 'custom' && offset !== 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                aria-label={backLabel}
                onClick={() => onChange({ preset: state.preset })}
              >
                <RotateCcw className="size-3.5" />
                {t('filterBar.currentPeriod', { defaultValue: '当前' })}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{backLabel}</TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
  )
}
