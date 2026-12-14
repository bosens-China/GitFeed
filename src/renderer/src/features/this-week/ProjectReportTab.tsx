import { useMemo } from 'react'
import { Copy, FileText, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { AiReportPeriodKind } from '@shared/ai'
import { buildCommitsWeeklyReportMarkdown } from '@shared/markdown'
import type { CommitItem } from '@shared/models'
import type { HolidayCalendar } from '@shared/holiday-calendar'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent, CardHeader } from '@renderer/components/ui/card'
import { getAiPeriodMeta } from '@renderer/features/ai/chatHelpers'
import { useRightPanel } from '@renderer/features/workspace/RightPanelContext'
import { MarkdownReportPreview } from './MarkdownReportPreview'

interface ProjectReportTabProps {
  repoName: string
  timeRangeLabel?: string
  periodKind?: AiReportPeriodKind
  commits: CommitItem[]
  holidayCalendar?: HolidayCalendar
}

export function ProjectReportTab({
  repoName,
  timeRangeLabel,
  periodKind,
  commits,
  holidayCalendar
}: ProjectReportTabProps): React.JSX.Element {
  const { t } = useTranslation()
  const { aiOpen, openAi } = useRightPanel()
  const periodMeta = getAiPeriodMeta(periodKind, t)

  const reportTitle = `${repoName} ${t('thisWeek.reportPreviewTitle', { defaultValue: '工作周报' })}`

  const markdownText = useMemo(
    () =>
      buildCommitsWeeklyReportMarkdown(commits, {
        title: `${repoName} 工作周报`,
        timeRangeLabel,
        holidayCalendar
      }),
    [commits, holidayCalendar, repoName, timeRangeLabel]
  )

  const previewMarkdown = useMemo(
    () =>
      buildCommitsWeeklyReportMarkdown(commits, {
        title: `${repoName} 工作周报`,
        timeRangeLabel,
        linkCommits: true,
        holidayCalendar
      }),
    [commits, holidayCalendar, repoName, timeRangeLabel]
  )

  const handleCopy = async (): Promise<void> => {
    if (!markdownText.trim()) {
      toast.info(t('thisWeek.noCommitsToCopy', { defaultValue: '当前范围无提交，无法生成周报' }))
      return
    }
    try {
      await navigator.clipboard.writeText(markdownText)
      toast.success(
        t('thisWeek.copyProjectReportSuccess', {
          defaultValue: '已复制项目周报到剪贴板'
        })
      )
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
            onClick={() => void handleCopy()}
          >
            <Copy size={14} />
            {t('thisWeek.copyProjectReport', { defaultValue: '复制周报 Markdown' })}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-4">
        <div className="min-h-[360px] rounded-md border border-border bg-card">
          <MarkdownReportPreview
            markdown={previewMarkdown}
            commits={commits}
            emptyDescription={t('thisWeek.noCommits', { defaultValue: '当前筛选范围内无提交记录' })}
          />
        </div>
      </CardContent>
    </Card>
  )
}
