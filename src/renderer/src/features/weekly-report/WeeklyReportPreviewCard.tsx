import { useMemo } from 'react'
import { CalendarDays, Copy, FileText, FolderGit2, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { AiReportPeriodKind } from '@shared/ai'
import { buildCommitsWeeklyReportMarkdown } from '@shared/markdown'
import type { CommitItem, WeeklyReportLayout } from '@shared/models'
import type { HolidayCalendar } from '@shared/holiday-calendar'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent, CardHeader } from '@renderer/components/ui/card'
import { Segmented } from '@renderer/components/ui/segmented'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { getAiPeriodMeta } from '@renderer/features/ai/chatHelpers'
import { useRightPanel } from '@renderer/features/workspace/RightPanelContext'
import { MarkdownReportPreview } from '../this-week/MarkdownReportPreview'

interface WeeklyReportPreviewCardProps {
  commits: CommitItem[]
  timeRangeLabel: string
  periodKind?: AiReportPeriodKind
  layout: WeeklyReportLayout
  onLayoutChange: (layout: WeeklyReportLayout) => void
  holidayCalendar?: HolidayCalendar
}

export function WeeklyReportPreviewCard({
  commits,
  timeRangeLabel,
  periodKind,
  layout,
  onLayoutChange,
  holidayCalendar
}: WeeklyReportPreviewCardProps): React.JSX.Element {
  const { t } = useTranslation()
  const { aiOpen, openAi } = useRightPanel()
  const periodMeta = getAiPeriodMeta(periodKind, t)

  const reportTitle = t('weeklyReport.fullReportTitle', { defaultValue: '汇总周报' })

  const markdownText = useMemo(
    () =>
      buildCommitsWeeklyReportMarkdown(commits, {
        title: reportTitle,
        timeRangeLabel,
        showRepo: true,
        layout,
        holidayCalendar
      }),
    [commits, holidayCalendar, layout, reportTitle, timeRangeLabel]
  )

  const previewMarkdown = useMemo(
    () =>
      buildCommitsWeeklyReportMarkdown(commits, {
        title: reportTitle,
        timeRangeLabel,
        showRepo: true,
        layout,
        linkCommits: true,
        holidayCalendar
      }),
    [commits, holidayCalendar, layout, reportTitle, timeRangeLabel]
  )

  const handleCopyMarkdown = async (): Promise<void> => {
    if (!markdownText.trim()) {
      toast.info(t('weeklyReport.copyEmptyWarning', { defaultValue: '周报内容为空，无法复制' }))
      return
    }
    try {
      await navigator.clipboard.writeText(markdownText)
      toast.success(t('workbench.copySuccess', { defaultValue: '已复制汇总周报到剪贴板' }))
    } catch {
      toast.error(t('workbench.copyFailed', { defaultValue: '复制失败' }))
    }
  }

  return (
    <Card className="mt-2 overflow-hidden">
      <CardHeader className="flex-wrap gap-3 border-b border-border py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <FileText size={16} className="shrink-0 text-primary" />
          <span className="truncate text-sm font-semibold text-foreground">{reportTitle}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented<WeeklyReportLayout>
            aria-label={t('weeklyReport.layoutLabel', { defaultValue: '周报排版形式' })}
            value={layout}
            onChange={onLayoutChange}
            options={[
              {
                value: 'timeline',
                label: (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays size={14} />
                        <span>{t('weeklyReport.layoutTimeline', { defaultValue: '按时间' })}</span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {t('weeklyReport.layoutTimelineHint', {
                        defaultValue: '按日期分组，每日内按项目整理'
                      })}
                    </TooltipContent>
                  </Tooltip>
                )
              },
              {
                value: 'project',
                label: (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex items-center gap-1.5">
                        <FolderGit2 size={14} />
                        <span>{t('weeklyReport.layoutProject', { defaultValue: '按项目' })}</span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {t('weeklyReport.layoutProjectHint', {
                        defaultValue: '按项目分组，每个项目内按日期整理'
                      })}
                    </TooltipContent>
                  </Tooltip>
                )
              }
            ]}
          />

          <Button
            size="sm"
            variant={aiOpen ? 'secondary' : 'default'}
            onClick={() => openAi({ autoStart: true })}
          >
            <Sparkles size={14} />
            {periodMeta.actionLabel}
          </Button>

          <Button
            size="sm"
            variant="outline"
            disabled={commits.length === 0}
            onClick={() => void handleCopyMarkdown()}
          >
            <Copy size={14} />
            {t('weeklyReport.copyWeeklyReport', { defaultValue: '复制周报 Markdown' })}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-4">
        <div className="min-h-[360px] rounded-md border border-border bg-card">
          <MarkdownReportPreview
            markdown={previewMarkdown}
            commits={commits}
            emptyDescription={t('weeklyReport.emptyMarkdown', { defaultValue: '暂无周报内容' })}
          />
        </div>
      </CardContent>
    </Card>
  )
}
