import type { ReactNode } from 'react'
import {
  Calendar,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  FileCode,
  FolderGit2,
  Info,
  MinusSquare,
  PlusSquare
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { HolidayActivityStats } from '@shared/holiday-calendar'
import { Alert, AlertTitle } from '@renderer/components/ui/alert'
import { cn } from '@renderer/components/ui/utils'

interface StatsHeaderProps {
  stats: {
    commitCount: number
    activeRepoCount?: number
    activeDayCount: number
    additions: number
    deletions: number
    changedFiles: number
  }
  showRepoCount?: boolean
  holidayStats?: HolidayActivityStats
}

interface StatMetricItem {
  key: string
  label: string
  icon: ReactNode
  value: ReactNode
  valueClassName?: string
  extra?: ReactNode
}

export function StatsHeader({
  stats,
  showRepoCount = true,
  holidayStats
}: StatsHeaderProps): React.JSX.Element {
  const { t } = useTranslation()

  const activeDayExtra = holidayStats ? (
    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
      <span className="inline-flex items-center gap-1">
        <CalendarCheck size={12} className="shrink-0 text-primary" />
        <span>{t('stats.activeWorkdays', { defaultValue: '工作日' })}</span>
        <span className="font-medium text-foreground">
          {holidayStats.unknownDayCount > 0 ? '—' : holidayStats.workdayCount}
        </span>
      </span>
      <span className="inline-flex items-center gap-1">
        <CalendarOff size={12} className="shrink-0 text-muted-foreground" />
        <span>{t('stats.activeRestDays', { defaultValue: '休息日' })}</span>
        <span className="font-medium text-foreground">
          {holidayStats.unknownDayCount > 0 ? '—' : holidayStats.restDayCount}
        </span>
      </span>
    </div>
  ) : null

  const metrics: StatMetricItem[] = [
    {
      key: 'commits',
      label: t('stats.commits', { defaultValue: '提交次数' }),
      icon: <CheckCircle2 size={14} className="shrink-0 text-primary" />,
      value: stats.commitCount
    },
    ...(showRepoCount
      ? [
          {
            key: 'repos',
            label: t('stats.activeRepos', { defaultValue: '活跃项目' }),
            icon: <FolderGit2 size={14} className="shrink-0 text-primary" />,
            value: stats.activeRepoCount ?? 0
          }
        ]
      : []),
    {
      key: 'days',
      label: t('stats.activeDays', { defaultValue: '活跃天数' }),
      icon: <Calendar size={14} className="shrink-0 text-primary" />,
      value: stats.activeDayCount,
      extra: activeDayExtra
    },
    {
      key: 'files',
      label: t('stats.filesChanged', { defaultValue: '涉及文件' }),
      icon: <FileCode size={14} className="shrink-0 text-sky-500" />,
      value: stats.changedFiles
    },
    {
      key: 'additions',
      label: t('stats.additions', { defaultValue: '代码新增' }),
      icon: <PlusSquare size={14} className="shrink-0 text-emerald-500" />,
      value: `+${stats.additions}`,
      valueClassName: 'text-emerald-600 dark:text-emerald-400'
    },
    {
      key: 'deletions',
      label: t('stats.deletions', { defaultValue: '代码删除' }),
      icon: <MinusSquare size={14} className="shrink-0 text-rose-500" />,
      value: `-${stats.deletions}`,
      valueClassName: 'text-rose-600 dark:text-rose-400'
    }
  ]

  return (
    <div>
      <div
        className={cn(
          'grid grid-cols-2 gap-2.5 sm:grid-cols-3',
          showRepoCount ? 'lg:grid-cols-6' : 'lg:grid-cols-5'
        )}
      >
        {metrics.map((metric) => (
          <div
            key={metric.key}
            className="flex flex-col justify-between rounded-lg border border-border bg-card px-3.5 py-2.5 shadow-2xs"
          >
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {metric.icon}
              <span className="truncate">{metric.label}</span>
            </div>
            <div
              className={cn(
                'mt-1 text-xl font-semibold tracking-tight text-foreground tabular-nums',
                metric.valueClassName
              )}
            >
              {metric.value}
            </div>
            {metric.extra}
          </div>
        ))}
      </div>

      {holidayStats && holidayStats.unknownDayCount > 0 ? (
        <Alert variant="info" className="mt-2.5">
          <Info />
          <AlertTitle>
            {t('stats.holidayDataIncomplete', { count: holidayStats.unknownDayCount })}
          </AlertTitle>
        </Alert>
      ) : null}
    </div>
  )
}
