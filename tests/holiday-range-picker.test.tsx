import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import dayjs from 'dayjs'
import { expect, it, vi } from 'vitest'
import {
  HolidayRangeCalendar,
  HolidayRangePicker
} from '../src/renderer/src/components/HolidayRangePicker'
import { createHolidayCalendar } from '../src/shared/holiday-calendar'
import bundled2026 from '../src/main/holidays/2026.json'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

it('marks known rest days and make-up workdays with distinct dots, leaving unknown dates unmarked', () => {
  const calendar = createHolidayCalendar([bundled2026])

  const octHtml = renderToStaticMarkup(
    createElement(HolidayRangeCalendar, {
      defaultMonth: new Date(2026, 9, 1),
      calendar,
      onSelect: vi.fn()
    })
  )

  expect(octHtml).toMatch(/data-date="2026-10-01"[^>]*title="国庆节"[^>]*>.*?bg-amber-500/)
  expect(octHtml).toMatch(/data-date="2026-10-10"[^>]*title="国庆节"[^>]*>.*?bg-sky-500/)
  expect(octHtml).toMatch(/data-date="2026-10-11"[^>]*>.*?bg-amber-500/)
  expect(octHtml).toContain('holidays.restDay')
  expect(octHtml).toContain('holidays.makeupWorkday')

  const unknownYearHtml = renderToStaticMarkup(
    createElement(HolidayRangeCalendar, {
      defaultMonth: new Date(2027, 0, 1),
      calendar,
      onSelect: vi.fn()
    })
  )
  expect(unknownYearHtml).toMatch(/data-date="2027-01-02"[^>]*><span>2<\/span><\/button>/)

  const pickerHtml = renderToStaticMarkup(
    createElement(HolidayRangePicker, {
      value: [dayjs('2026-10-01'), dayjs('2026-10-07')],
      calendar,
      onChange: vi.fn()
    })
  )
  expect(pickerHtml).toContain('2026-10-01 ~ 2026-10-07')
})
