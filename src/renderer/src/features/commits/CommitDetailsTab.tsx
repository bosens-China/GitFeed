import { useState } from 'react'
import { Binary, Check, Copy, FileCode2, GitBranch, GitMerge } from 'lucide-react'
import dayjs from 'dayjs'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { CommitItem, FileChangeStatus } from '@shared/models'
import { Badge, type BadgeProps } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Empty } from '@renderer/components/ui/empty'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

function statusVariant(status: FileChangeStatus): BadgeProps['variant'] {
  if (status === 'A') return 'success'
  if (status === 'D') return 'destructive'
  if (status === 'R' || status === 'C') return 'warning'
  return 'info'
}

export function CommitDetailsTab({
  commit,
  onSelectFile
}: {
  commit: CommitItem
  onSelectFile: (filePath: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [copiedHash, setCopiedHash] = useState(false)
  const additions = commit.files.reduce((total, file) => total + (file.additions ?? 0), 0)
  const deletions = commit.files.reduce((total, file) => total + (file.deletions ?? 0), 0)

  const handleCopyHash = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(commit.hash)
      setCopiedHash(true)
      toast.success(t('commitList.hashCopied', { defaultValue: '已复制完整 Hash' }))
      window.setTimeout(() => setCopiedHash(false), 1800)
    } catch {
      toast.error(t('workbench.copyFailed', { defaultValue: '复制失败' }))
    }
  }

  const copyTooltip = copiedHash
    ? t('commitList.hashCopied', { defaultValue: '已复制完整 Hash' })
    : t('commitList.copyHashTooltip', { defaultValue: '复制完整 Hash' })

  return (
    <div className="flex flex-col gap-4 pt-1">
      <div>
        <div className="text-xs font-medium text-muted-foreground">
          {t('commitDetails.message', { defaultValue: '提交信息' })}
        </div>
        <p className="mt-1.5 mb-0 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border/70 bg-muted/50 px-3 py-2.5 text-sm leading-relaxed text-foreground">
          {commit.message}
        </p>
      </div>

      <dl className="m-0 grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-surface/50 p-3 text-xs">
        <div className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-start gap-2">
          <dt className="text-muted-foreground">
            {t('commitDetails.hash', { defaultValue: '完整 Hash' })}
          </dt>
          <dd className="m-0 flex min-w-0 items-start gap-1.5">
            <code className="min-w-0 flex-1 break-all rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              {commit.hash}
            </code>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="size-6 shrink-0"
                  aria-label={copyTooltip}
                  onClick={() => void handleCopyHash()}
                >
                  {copiedHash ? (
                    <Check className="size-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{copyTooltip}</TooltipContent>
            </Tooltip>
          </dd>
        </div>

        <div className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-center gap-2">
          <dt className="text-muted-foreground">
            {t('commitDetails.repository', { defaultValue: '项目' })}
          </dt>
          <dd className="m-0 truncate text-foreground">{commit.repoName || '—'}</dd>
        </div>

        <div className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-start gap-2">
          <dt className="text-muted-foreground">
            {t('commitDetails.author', { defaultValue: '作者' })}
          </dt>
          <dd className="m-0 break-all text-foreground">
            {commit.authorName} &lt;{commit.authorEmail}&gt;
          </dd>
        </div>

        <div className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-center gap-2">
          <dt className="text-muted-foreground">
            {t('commitDetails.authoredAt', { defaultValue: '提交时间' })}
          </dt>
          <dd className="m-0 font-mono text-xs tabular-nums text-foreground">
            {dayjs(commit.authoredAt).format('YYYY-MM-DD HH:mm:ss')}
          </dd>
        </div>

        <div className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-center gap-2">
          <dt className="text-muted-foreground">
            {t('commitDetails.branch', { defaultValue: '查询分支' })}
          </dt>
          <dd className="m-0 flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="font-mono text-[11px]">
              <GitBranch className="size-3" />
              {commit.branch}
            </Badge>
            {commit.isMerge && (
              <Badge variant="default" className="text-[11px]">
                <GitMerge className="size-3" />
                Merge
              </Badge>
            )}
          </dd>
        </div>
      </dl>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
            <FileCode2 className="size-4 text-primary" />
            {t('commitDetails.files', {
              count: commit.files.length,
              defaultValue: `${commit.files.length} 个变更文件`
            })}
          </span>
          <span className="inline-flex items-center gap-2 font-mono text-xs tabular-nums">
            <span className="font-medium text-emerald-600 dark:text-emerald-400">+{additions}</span>
            <span className="font-medium text-rose-600 dark:text-rose-400">-{deletions}</span>
          </span>
        </div>

        {commit.files.length === 0 ? (
          <Empty
            description={t('commitDetails.noFiles', {
              defaultValue: '没有文件变更记录'
            })}
          />
        ) : (
          <ul className="m-0 max-h-72 list-none divide-y divide-border overflow-auto rounded-lg border border-border bg-card p-0 font-mono text-xs">
            {commit.files.map((file) => (
              <li
                key={`${file.previousPath ?? ''}\u0000${file.path}`}
                className="flex items-start justify-between gap-2 px-3 py-2 transition-colors hover:bg-muted/50"
              >
                <div className="flex min-w-0 items-start gap-2">
                  <Badge
                    variant={statusVariant(file.status)}
                    className="mt-0.5 shrink-0 px-1 py-0 text-[10px] font-semibold uppercase"
                  >
                    {file.status}
                  </Badge>
                  <Button
                    variant="link"
                    size="xs"
                    className="h-auto whitespace-normal break-all p-0 text-left font-mono text-xs"
                    onClick={() => onSelectFile(file.path)}
                  >
                    {file.previousPath && file.previousPath !== file.path
                      ? `${file.previousPath} → ${file.path}`
                      : file.path}
                  </Button>
                </div>

                <div className="shrink-0">
                  {file.binary ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex text-muted-foreground">
                          <Binary className="size-3.5" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        {t('commitDetails.binaryFile', { defaultValue: '二进制文件' })}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">
                        +{file.additions ?? 0}
                      </span>
                      <span className="font-medium text-rose-600 dark:text-rose-400">
                        -{file.deletions ?? 0}
                      </span>
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
