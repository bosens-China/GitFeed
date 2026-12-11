import { useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createHolidayCalendar, type HolidayCalendar } from '@shared/holiday-calendar'

export const holidayCalendarKey = ['holiday-calendar'] as const
export const holidayStatusKey = ['holiday-status'] as const

export function useHolidayCalendar(): {
  calendar: HolidayCalendar
  isLoading: boolean
  error: Error | null
} {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: holidayCalendarKey,
    queryFn: () => window.api.getHolidayCalendar(),
    retry: false
  })

  useEffect(() => {
    if (typeof window.api?.onHolidayUpdated !== 'function') return
    return window.api.onHolidayUpdated(() => {
      void queryClient.invalidateQueries({ queryKey: holidayCalendarKey })
      void queryClient.invalidateQueries({ queryKey: holidayStatusKey })
    })
  }, [queryClient])

  const calendar = useMemo(() => createHolidayCalendar(query.data ?? []), [query.data])
  return { calendar, isLoading: query.isLoading, error: query.error as Error | null }
}
