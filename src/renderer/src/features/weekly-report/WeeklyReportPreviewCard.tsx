import { useMemo } from 'react'
import { App, Button, Card, Segmented, Space, Tooltip } from 'antd'
import { CalendarDays, Copy, FileText, FolderGit2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { buildCommitsWeeklyReportMarkdown } from '@shared/markdown'
import type { CommitItem, WeeklyReportLayout } from '@shared/models'
import type { HolidayCalendar } from '@shared/holiday-calendar'
import { MarkdownReportPreview } from '../this-week/MarkdownReportPreview'

interface WeeklyReportPreviewCardProps {
  commits: CommitItem[]
  timeRangeLabel: string
  layout: WeeklyReportLayout
  onLayoutChange: (layout: WeeklyReportLayout) => void
  holidayCalendar?: HolidayCalendar
}

export function WeeklyReportPreviewCard({
  commits,
  timeRangeLabel,
  layout,
  onLayoutChange,
  holidayCalendar
}: WeeklyReportPreviewCardProps): React.JSX.Element {
  const { t } = useTranslation()
  const { message } = App.useApp()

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
      message.info(t('weeklyReport.copyEmptyWarning', { defaultValue: '周报内容为空，无法复制' }))
      return
    }
    try {
      await navigator.clipboard.writeText(markdownText)
      message.success(t('workbench.copySuccess', { defaultValue: '已复制汇总周报到剪贴板' }))
    } catch {
      message.error(t('workbench.copyFailed', { defaultValue: '复制失败' }))
    }
  }

  return (
    <Card
      variant="outlined"
      className="shadow-xs bg-[var(--ant-color-bg-container)] mt-2"
      title={
        <div className="flex flex-wrap items-center justify-between gap-3 py-1">
          <Space size={8}>
            <FileText size={16} className="text-[var(--ant-color-primary)]" />
            <span className="font-semibold text-sm">{reportTitle}</span>
          </Space>

          <div className="flex flex-wrap items-center gap-2">
            <Segmented<WeeklyReportLayout>
              aria-label={t('weeklyReport.layoutLabel', { defaultValue: '周报排版形式' })}
              value={layout}
              onChange={onLayoutChange}
              options={[
                {
                  value: 'timeline',
                  label: (
                    <Tooltip
                      title={t('weeklyReport.layoutTimelineHint', {
                        defaultValue: '按日期分组，每日内按项目整理'
                      })}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays size={14} />
                        <span>{t('weeklyReport.layoutTimeline', { defaultValue: '按时间' })}</span>
                      </span>
                    </Tooltip>
                  )
                },
                {
                  value: 'project',
                  label: (
                    <Tooltip
                      title={t('weeklyReport.layoutProjectHint', {
                        defaultValue: '按项目分组，每个项目内按日期整理'
                      })}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <FolderGit2 size={14} />
                        <span>{t('weeklyReport.layoutProject', { defaultValue: '按项目' })}</span>
                      </span>
                    </Tooltip>
                  )
                }
              ]}
            />

            <Button
              type="primary"
              icon={<Copy size={14} />}
              disabled={commits.length === 0}
              onClick={() => void handleCopyMarkdown()}
            >
              {t('weeklyReport.copyWeeklyReport', { defaultValue: '复制周报 Markdown' })}
            </Button>
          </div>
        </div>
      }
    >
      <div className="min-h-[360px] rounded border border-[var(--ant-color-border-secondary)] bg-[var(--ant-color-bg-container)]">
        <MarkdownReportPreview
          markdown={previewMarkdown}
          commits={commits}
          emptyDescription={t('weeklyReport.emptyMarkdown', { defaultValue: '暂无周报内容' })}
        />
      </div>
    </Card>
  )
}
