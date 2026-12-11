import type { CommitItem, WeeklyReportLayout } from './models'
import { computeStats } from './commit-utils'
import { localDateKey } from './time-range'
import { computeHolidayActivityStats, type HolidayCalendar } from './holiday-calendar'

function escapeMarkdownInline(text: string): string {
  return text.replace(/\s*\r?\n\s*/g, ' ').replace(/([\\`*_[\]{}()|<>])/g, '\\$1')
}

export function commitPreviewLink(commit: CommitItem): string {
  return `#commit/${encodeURIComponent(commit.repoId ?? commit.repoName ?? '')}/${commit.hash}`
}

function repoGroupKey(commit: CommitItem): string {
  return commit.repoId ?? commit.repoName ?? ''
}

function repoDisplayName(commit: CommitItem): string {
  return commit.repoName || '其他项目'
}

function formatDayHeading(day: string, holidayCalendar?: HolidayCalendar): string {
  const holiday = holidayCalendar?.days.get(day)
  const dateLabel = holiday
    ? ` · ${escapeMarkdownInline(holiday.name)}${holiday.isOffDay ? '放假' : '调休上班'}`
    : ''
  return `${day}${dateLabel}`
}

function appendCommitLine(
  lines: string[],
  commit: CommitItem,
  reference: (commit: CommitItem) => string
): void {
  const [subject, ...body] = commit.message.replace(/\r\n/g, '\n').split('\n')
  const time = new Date(commit.authoredAt).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
  lines.push(`- ${time} ${escapeMarkdownInline(subject || '（无标题）')} (${reference(commit)})`)
  if (body.length > 0) {
    const bodyText = body.join('\n')
    let fence = '~~~'
    while (bodyText.includes(fence)) fence += '~'
    lines.push('', `  ${fence}text`)
    for (const line of body) {
      lines.push(`  ${line}`)
    }
    lines.push(`  ${fence}`)
  }
  lines.push('')
}

function groupCommitsByRepo(sortedCommits: CommitItem[]): Array<{
  key: string
  repoName: string
  commits: CommitItem[]
}> {
  const grouped = Map.groupBy(sortedCommits, repoGroupKey)
  return Array.from(grouped.entries()).map(([key, repoCommits]) => ({
    key,
    repoName: repoDisplayName(repoCommits[0]),
    commits: repoCommits
  }))
}

export function buildCommitsWeeklyReportMarkdown(
  commits: CommitItem[],
  options: {
    title?: string
    timeRangeLabel?: string
    showRepo?: boolean
    layout?: WeeklyReportLayout
    linkCommits?: boolean
    holidayCalendar?: HolidayCalendar
  } = {}
): string {
  if (commits.length === 0) {
    return ''
  }

  const reference = (commit: CommitItem): string => {
    const code = `\`${commit.shortHash}\``
    return options.linkCommits ? `[${code}](<${commitPreviewLink(commit)}>)` : code
  }

  const lines: string[] = []
  const title = options.title || '工作周报'
  lines.push(`# ${escapeMarkdownInline(title)}`, '')

  const stats = computeStats(commits)
  const summaryLines: string[] = []
  if (options.timeRangeLabel) {
    summaryLines.push(`> 周期：${options.timeRangeLabel}`)
  }
  summaryLines.push(
    `> 汇总：共 ${commits.length} 次提交，代码变动 +${stats.additions.toLocaleString()} / -${stats.deletions.toLocaleString()} 行，涉及 ${stats.changedFiles} 个文件。`
  )
  if (options.holidayCalendar) {
    const activity = computeHolidayActivityStats(commits, options.holidayCalendar)
    summaryLines.push(
      activity.unknownDayCount === 0
        ? `> 日期：活跃工作日 ${activity.workdayCount} 天，活跃休息日 ${activity.restDayCount} 天。`
        : `> 日期：${activity.unknownDayCount} 个活跃日期缺少节假日数据，工作日统计暂不可用。`
    )
  }
  lines.push(
    ...summaryLines.map((line, index) => (index < summaryLines.length - 1 ? `${line}  ` : line)),
    ''
  )

  const sortedCommits = [...commits].sort(
    (a, b) => Date.parse(b.authoredAt) - Date.parse(a.authoredAt)
  )
  const layout: WeeklyReportLayout = options.layout ?? 'timeline'

  if (options.showRepo && layout === 'project') {
    for (const repoGroup of groupCommitsByRepo(sortedCommits)) {
      lines.push(`## ${escapeMarkdownInline(repoGroup.repoName)}`, '')
      const byDay = Map.groupBy(repoGroup.commits, (commit) => localDateKey(commit.authoredAt))
      for (const [day, dayCommits] of byDay) {
        lines.push(`### ${formatDayHeading(day, options.holidayCalendar)}`, '')
        for (const commit of dayCommits) {
          appendCommitLine(lines, commit, reference)
        }
      }
    }
    return lines.join('\n').trim()
  }

  const byDay = Map.groupBy(sortedCommits, (commit) => localDateKey(commit.authoredAt))
  for (const [day, dayCommits] of byDay) {
    lines.push(`## ${formatDayHeading(day, options.holidayCalendar)}`, '')
    if (options.showRepo) {
      for (const repoGroup of groupCommitsByRepo(dayCommits)) {
        lines.push(`### ${escapeMarkdownInline(repoGroup.repoName)}`, '')
        for (const commit of repoGroup.commits) {
          appendCommitLine(lines, commit, reference)
        }
      }
    } else {
      for (const commit of dayCommits) {
        appendCommitLine(lines, commit, reference)
      }
    }
  }

  return lines.join('\n').trim()
}
