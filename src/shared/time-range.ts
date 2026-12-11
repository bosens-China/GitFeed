import type { ResolvedTimeRange, TimeRangePreset, TimeRangeState } from './models'

const VALID_PRESETS = new Set<TimeRangePreset>([
  'day',
  'week',
  'month',
  'quarter',
  'year',
  'custom'
])

export const MAX_TIME_RANGE_OFFSET = 500

/** v3 及更早版本保存的预设，读取时映射到新的周期 + 偏移。 */
const LEGACY_PRESETS: Record<string, TimeRangeState> = {
  thisWeek: { preset: 'week' },
  lastWeek: { preset: 'week', offset: -1 },
  thisMonth: { preset: 'month' },
  lastMonth: { preset: 'month', offset: -1 }
}

export function normalizeTimeRangeState(raw: unknown): TimeRangeState | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const input = raw as Record<string, unknown>
  if (typeof input.preset === 'string' && Object.hasOwn(LEGACY_PRESETS, input.preset)) {
    return { ...LEGACY_PRESETS[input.preset] }
  }
  if (typeof input.preset !== 'string' || !VALID_PRESETS.has(input.preset as TimeRangePreset)) {
    return undefined
  }
  const preset = input.preset as TimeRangePreset

  if (preset === 'custom') {
    if (typeof input.customStart !== 'string' || typeof input.customEnd !== 'string') {
      return undefined
    }
    return {
      preset: 'custom',
      customStart: input.customStart,
      customEnd: input.customEnd
    }
  }

  const rawOffset = input.offset
  if (rawOffset === undefined || rawOffset === 0) {
    return { preset }
  }
  if (
    typeof rawOffset !== 'number' ||
    !Number.isInteger(rawOffset) ||
    rawOffset < -MAX_TIME_RANGE_OFFSET ||
    rawOffset > MAX_TIME_RANGE_OFFSET
  ) {
    return { preset }
  }
  return { preset, offset: rawOffset }
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0)
}

function startOfWeekMonday(date: Date): Date {
  const day = date.getDay()
  const offset = day === 0 ? -6 : 1 - day
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset)
  return startOfLocalDay(monday)
}

function formatDateTime(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatTimeRangeLabel(start: Date, end: Date, timezone: string): string {
  return `${formatDateTime(start)} ～ ${formatDateTime(end)}（${timezone}）`
}

export function localDateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw new Error('无效日期')
  }
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function getTimezoneName(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local'
}

export function resolveTimeRange(state: TimeRangeState, now = new Date()): ResolvedTimeRange {
  const normalized = normalizeTimeRangeState(state) ?? state
  const timezone = getTimezoneName()

  if (normalized.preset === 'custom') {
    if (!normalized.customStart || !normalized.customEnd) {
      throw new Error('自定义时间范围缺少起止日期')
    }
    const start = new Date(normalized.customStart)
    const end = new Date(normalized.customEnd)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new Error('自定义时间范围无效')
    }
    if (!(start.getTime() < end.getTime())) {
      throw new Error('开始时间必须早于结束时间')
    }
    return {
      start,
      end,
      label: formatTimeRangeLabel(start, end, timezone),
      timezone
    }
  }

  const offset = Math.trunc(normalized.offset ?? 0)
  let start: Date
  let end: Date

  if (normalized.preset === 'day') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 0, 0, 0, 0)
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1, 0, 0, 0, 0)
  } else if (normalized.preset === 'week') {
    const thisMonday = startOfWeekMonday(now)
    start = new Date(
      thisMonday.getFullYear(),
      thisMonday.getMonth(),
      thisMonday.getDate() + offset * 7,
      0,
      0,
      0,
      0
    )
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 0, 0, 0, 0)
  } else if (normalized.preset === 'month') {
    start = new Date(now.getFullYear(), now.getMonth() + offset, 1, 0, 0, 0, 0)
    end = new Date(start.getFullYear(), start.getMonth() + 1, 1, 0, 0, 0, 0)
  } else if (normalized.preset === 'quarter') {
    const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3 + offset * 3
    start = new Date(now.getFullYear(), quarterStartMonth, 1, 0, 0, 0, 0)
    end = new Date(start.getFullYear(), start.getMonth() + 3, 1, 0, 0, 0, 0)
  } else {
    start = new Date(now.getFullYear() + offset, 0, 1, 0, 0, 0, 0)
    end = new Date(start.getFullYear() + 1, 0, 1, 0, 0, 0, 0)
  }

  return {
    start,
    end,
    label: formatTimeRangeLabel(start, new Date(end.getTime() - 1), timezone),
    timezone
  }
}

/** 自定义日期选择：开始日 00:00:00，结束日 23:59:59 */
export function customDayBounds(startDate: Date, endDate: Date): { start: Date; end: Date } {
  const start = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate(),
    0,
    0,
    0,
    0
  )
  const end = new Date(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate(),
    23,
    59,
    59,
    999
  )
  return { start, end }
}

export function toGitDateArg(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}
