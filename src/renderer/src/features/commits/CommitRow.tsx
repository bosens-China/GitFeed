import { useState } from 'react'
import { ChevronRight, FileText, FolderGit2, GitBranch, GitMerge } from 'lucide-react'
import dayjs from 'dayjs'
import { useTranslation } from 'react-i18next'
import type { CommitItem, FileChangeStatus } from '@shared/models'
import { parseCommitCategory } from '@shared/commit-category'
import { computeStats } from '@shared/commit-utils'
import { CursorTooltip } from '@renderer/components/CursorTooltip'
import { Badge, type BadgeProps } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@renderer/components/ui/collapsible'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { cn } from '@renderer/components/ui/utils'

function categoryBadgeVariant(color: string): BadgeProps['variant'] {
  if (color === 'blue' || color === 'cyan' || color === 'geekblue') return 'info'
  if (color === 'red' || color === 'volcano') return 'destructive'
  if (color === 'green') return 'success'
  if (color === 'orange' || color === 'gold') return 'warning'
  if (color === 'purple' || color === 'magenta') return 'default'
  return 'secondary'
}

function fileStatusVariant(status: FileChangeStatus): BadgeProps['variant'] {
  if (status === 'A') return 'success'
  if (status === 'D') return 'destructive'
  return 'info'
}

export function CommitRow({
  commit,
  onSelect,
  showRepo = false
}: {
  commit: CommitItem
  onSelect: (commit: CommitItem, filePath?: string) => void
  showRepo?: boolean
}): React.JSX.Element {
  const { t } = useTranslation()
  const [filesOpen, setFilesOpen] = useState(false)
  const { additions: totalAdd, deletions: totalDel } = computeStats([commit])
  const category = parseCommitCategory(commit.message)

  return (
    <CursorTooltip title={dayjs(commit.authoredAt).format('YYYY-MM-DD HH:mm:ss')}>
      <div className="group/commit relative -mx-2.5 flex cursor-default flex-col gap-1.5 rounded-lg border border-transparent px-2.5 py-2 transition-colors hover:border-border/80 hover:bg-muted/50">
        {/* 提交标题与类别 */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            <Badge
              variant={categoryBadgeVariant(category.color)}
              className="mt-0.5 shrink-0 px-1.5 py-0 text-[11px]"
            >
              <span>{category.emoji}</span>
              <span>{category.label}</span>
            </Badge>
            <span className="cursor-default break-words text-sm font-medium leading-snug text-foreground">
              {commit.message}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="cursor-default font-mono text-xs tabular-nums text-muted-foreground">
              {dayjs(commit.authoredAt).format('HH:mm')}
            </span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="link"
                  size="xs"
                  onClick={() => onSelect(commit)}
                  className="h-6 px-1.5 font-mono text-xs"
                >
                  {commit.shortHash}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {t('commitDetails.openTooltip', {
                  hash: commit.shortHash,
                  defaultValue: `查看提交 ${commit.shortHash} 的详情与 Diff`
                })}
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* 元数据标签 */}
        <div className="flex flex-wrap items-center gap-2 pl-6 text-xs text-muted-foreground">
          {showRepo && (
            <Badge variant="secondary" className="px-1.5 py-0 text-[11px]">
              <FolderGit2 className="size-3" />
              {commit.repoName || t('commitList.otherRepo', { defaultValue: '其他项目' })}
            </Badge>
          )}
          <Badge variant="outline" className="px-1.5 py-0 font-mono text-[11px] font-normal">
            <GitBranch className="size-3" />
            {t('commitDetails.branch', { defaultValue: '查询分支' })}：{commit.branch}
          </Badge>

          {commit.isMerge && (
            <Badge variant="default" className="px-1.5 py-0 text-[11px]">
              <GitMerge className="size-3" />
              Merge
            </Badge>
          )}

          <span>{commit.authorName}</span>

          {commit.files.length > 0 && (
            <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs tabular-nums">
              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                +{totalAdd}
              </span>
              <span className="font-medium text-rose-600 dark:text-rose-400">-{totalDel}</span>
            </span>
          )}
        </div>

        {/* 变更文件 */}
        {commit.files.length > 0 && (
          <div className="pl-6 pt-0.5">
            <Collapsible open={filesOpen} onOpenChange={setFilesOpen}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  data-slot="collapsible-trigger"
                  className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-primary"
                >
                  <ChevronRight
                    className={cn(
                      'size-3.5 transition-transform duration-150',
                      filesOpen && 'rotate-90'
                    )}
                  />
                  <span>
                    {t('commitList.fileChanges', {
                      count: commit.files.length,
                      defaultValue: `${commit.files.length} 个文件变更`
                    })}
                  </span>
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-1.5">
                <ul className="m-0 flex list-none flex-col gap-0.5 pl-1 font-mono text-xs">
                  {commit.files.map((f, fIdx) => (
                    <li
                      key={fIdx}
                      className="group flex items-center justify-between gap-2 rounded px-1.5 py-1 transition-colors hover:bg-accent/70"
                    >
                      <span className="flex min-w-0 items-center gap-1.5 truncate">
                        <FileText className="size-3 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-primary" />
                        <Badge
                          variant={fileStatusVariant(f.status)}
                          className="shrink-0 px-1 py-0 text-[10px] font-semibold uppercase"
                        >
                          {f.status}
                        </Badge>
                        <Button
                          variant="link"
                          size="xs"
                          className="h-auto max-w-full truncate p-0 text-left font-mono text-xs"
                          title={f.path}
                          aria-label={t('commitDetails.openFileDiff', { file: f.path })}
                          onClick={() => onSelect(commit, f.path)}
                        >
                          {f.path}
                        </Button>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 text-right text-[11px] tabular-nums">
                        {f.additions !== null && (
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">
                            +{f.additions}
                          </span>
                        )}
                        {f.deletions !== null && (
                          <span className="font-medium text-rose-600 dark:text-rose-400">
                            -{f.deletions}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          </div>
        )}
      </div>
    </CursorTooltip>
  )
}
