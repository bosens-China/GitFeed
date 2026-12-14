import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CalendarDays, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { HolidayYearStatus } from '@shared/holidays'
import { Alert, AlertTitle } from '@renderer/components/ui/alert'
import { Badge, type BadgeProps } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card'
import { Spinner } from '@renderer/components/ui/spinner'
import { Switch } from '@renderer/components/ui/switch'
import { cn } from '@renderer/components/ui/utils'
import { holidayCalendarKey, holidayStatusKey } from '@renderer/hooks/useHolidayCalendar'

export function HolidayPreferencesCard(): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [updating, setUpdating] = useState(false)
  const [saving, setSaving] = useState(false)
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: holidayStatusKey,
    queryFn: () => window.api.getHolidayStatus(),
    refetchInterval: (query) => (query.state.data?.checking ? 1000 : false)
  })

  useEffect(() => {
    if (typeof window.api?.onHolidayUpdated !== 'function') return
    return window.api.onHolidayUpdated(() => {
      void refetch()
      void queryClient.invalidateQueries({ queryKey: holidayCalendarKey })
    })
  }, [queryClient, refetch])

  const changeAutoUpdate = async (enabled: boolean): Promise<void> => {
    setSaving(true)
    try {
      await window.api.setHolidayAutoUpdate(enabled)
      await refetch()
    } catch {
      toast.error(t('settings.holidaySaveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const checkNow = async (): Promise<void> => {
    setUpdating(true)
    try {
      const result = await window.api.checkHolidayUpdates()
      if (result.years.some((year) => year.checkResult === 'unpublished')) {
        toast.info(t('settings.holidayNotPublished'))
      } else {
        toast.success(t('settings.holidayChecked'))
      }
    } catch {
      toast.error(t('settings.holidayCheckFailed'))
    } finally {
      setUpdating(false)
      void refetch()
      void queryClient.invalidateQueries({ queryKey: holidayCalendarKey })
    }
  }

  const yearLabel = (year: HolidayYearStatus): string => {
    if (year.source === 'bundled') return t('settings.holidayBundled')
    if (year.source === 'cached' && year.checkResult === 'error') {
      return t('settings.holidayCachedWithError', { defaultValue: '已缓存（上次检查失败）' })
    }
    if (year.checkResult === 'error') return t('settings.holidayError')
    if (year.source === 'cached') return t('settings.holidayCached')
    if (year.checkResult === 'unpublished') return t('settings.holidayNotPublished')
    return t('settings.holidayWaiting')
  }

  const yearBadgeVariant = (year: HolidayYearStatus): BadgeProps['variant'] => {
    if (year.source === 'bundled') return 'success'
    if (year.source === 'cached') return year.checkResult === 'error' ? 'warning' : 'success'
    if (year.checkResult === 'error') return 'destructive'
    return 'warning'
  }

  const isChecking = updating || Boolean(data?.checking)

  return (
    <Card>
      <CardHeader className="border-b border-border">
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="size-4 shrink-0 text-primary" />
          <span>{t('settings.holidayTitle')}</span>
        </CardTitle>
      </CardHeader>

      <CardContent className="pt-4">
        {isLoading ? (
          <div className="flex items-center py-2">
            <Spinner size="sm" />
          </div>
        ) : error ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>{t('settings.holidayCacheError')}</AlertTitle>
          </Alert>
        ) : data ? (
          <div className="flex flex-col">
            <div className="flex flex-col gap-2.5 border-b border-border pb-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-foreground">
                  {t('settings.holidayAutoUpdate')}
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {t('settings.holidayAutoUpdateDesc')}
                </div>
              </div>
              <Switch
                checked={data.autoUpdate}
                disabled={saving}
                onCheckedChange={(enabled) => void changeAutoUpdate(enabled)}
                aria-label={t('settings.holidayAutoUpdate')}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {data.years.map((year) => (
                  <Badge key={year.year} variant={yearBadgeVariant(year)} className="font-normal">
                    <span className="font-mono font-medium">{year.year}</span>
                    <span>·</span>
                    <span>{yearLabel(year)}</span>
                    {year.checkedAt && (
                      <span className="opacity-80">
                        · {new Date(year.checkedAt).toLocaleString(i18n.language)}
                      </span>
                    )}
                  </Badge>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={isChecking}
                onClick={() => void checkNow()}
              >
                <RefreshCw className={cn('size-3.5', isChecking && 'animate-spin')} />
                <span>{t('settings.holidayCheckNow')}</span>
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
