import { useTranslation } from 'react-i18next'
import type { HolidayCalendar } from '@shared/holiday-calendar'
import { Badge } from '@renderer/components/ui/badge'

interface HolidayDateTagProps {
  date: string
  calendar: HolidayCalendar
}

export function HolidayDateTag({ date, calendar }: HolidayDateTagProps): React.JSX.Element | null {
  const { t } = useTranslation()
  const day = calendar.days.get(date)
  if (!day) return null
  return (
    <Badge variant={day.isOffDay ? 'warning' : 'info'} className="text-[11px]">
      {day.name} · {t(day.isOffDay ? 'holidays.offDay' : 'holidays.makeupWorkday')}
    </Badge>
  )
}
