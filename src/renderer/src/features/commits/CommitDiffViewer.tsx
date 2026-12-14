import { useTranslation } from 'react-i18next'
import type { DiffSideLine, ParsedDiffFile } from '@shared/unified-diff'
import { Empty } from '@renderer/components/ui/empty'
import { flattenHunkToUnifiedLines, type DiffViewMode } from './unified-diff-view'

function lineBgClass(kind?: 'context' | 'addition' | 'deletion'): string {
  if (kind === 'addition') return 'bg-emerald-500/10 dark:bg-emerald-500/14'
  if (kind === 'deletion') return 'bg-rose-500/10 dark:bg-rose-500/14'
  return 'bg-card'
}

function SplitDiffSide({ line }: { line: DiffSideLine | null }): React.JSX.Element {
  return (
    <div className={`grid min-w-0 grid-cols-[3rem_minmax(0,1fr)] ${lineBgClass(line?.kind)}`}>
      <span className="select-none border-r border-border px-1.5 py-0.5 text-right text-[11px] tabular-nums text-muted-foreground/70">
        {line?.lineNumber ?? ''}
      </span>
      <pre className="m-0 overflow-visible whitespace-pre px-2 py-0.5 font-mono text-xs leading-5 text-foreground">
        {line?.content ?? ''}
      </pre>
    </div>
  )
}

function UnifiedFileDiff({ file }: { file: ParsedDiffFile }): React.JSX.Element {
  const { t } = useTranslation()
  const headerLabel =
    file.oldPath && file.newPath && file.oldPath !== file.newPath
      ? `${file.oldPath} → ${file.newPath}`
      : (file.newPath ??
        file.oldPath ??
        t('commitDetails.unknownFile', { defaultValue: '未知文件' }))

  return (
    <div
      data-diff-mode="unified"
      className="overflow-x-auto rounded-md border border-border font-mono text-xs"
    >
      <div className="border-b border-border bg-muted/60 px-3 py-1.5 font-sans text-xs font-medium text-muted-foreground">
        <span className="break-all font-mono">{headerLabel}</span>
      </div>
      <div className="min-w-fit">
        {file.hunks.map((hunk, hunkIndex) => {
          const lines = flattenHunkToUnifiedLines(hunk)
          return (
            <div key={`${hunk.header}\u0000${hunkIndex}`}>
              <div className="border-y border-border bg-primary/8 px-3 py-1 text-[11px] text-primary">
                {hunk.header}
              </div>
              {lines.map((line, lineIndex) => {
                const sign = line.kind === 'addition' ? '+' : line.kind === 'deletion' ? '-' : ' '
                const signClass =
                  line.kind === 'addition'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : line.kind === 'deletion'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-muted-foreground/60'
                return (
                  <div
                    key={lineIndex}
                    className={`grid grid-cols-[2.75rem_2.75rem_1.25rem_minmax(0,1fr)] border-b border-border/60 last:border-b-0 ${lineBgClass(line.kind)}`}
                  >
                    <span className="select-none border-r border-border/60 px-1.5 py-0.5 text-right text-[11px] tabular-nums text-muted-foreground/70">
                      {line.oldLineNumber ?? ''}
                    </span>
                    <span className="select-none border-r border-border/60 px-1.5 py-0.5 text-right text-[11px] tabular-nums text-muted-foreground/70">
                      {line.newLineNumber ?? ''}
                    </span>
                    <span
                      className={`select-none py-0.5 text-center font-mono text-xs font-semibold ${signClass}`}
                    >
                      {sign}
                    </span>
                    <pre className="m-0 overflow-visible whitespace-pre py-0.5 pr-3 font-mono text-xs leading-5 text-foreground">
                      {line.content}
                    </pre>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function SplitFileDiff({ file }: { file: ParsedDiffFile }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div
      data-diff-mode="split"
      className="overflow-x-auto rounded-md border border-border font-mono text-xs"
    >
      <div className="sticky top-0 z-10 grid min-w-[780px] grid-cols-2 border-b border-border bg-muted/60 font-sans text-xs font-medium text-muted-foreground">
        <span className="truncate border-r border-border px-3 py-1.5">
          {file.oldPath ?? t('commitDetails.addedFile', { defaultValue: '无（新增文件）' })}
        </span>
        <span className="truncate px-3 py-1.5">
          {file.newPath ?? t('commitDetails.deletedFile', { defaultValue: '无（删除文件）' })}
        </span>
      </div>
      <div className="min-w-[780px]">
        {file.hunks.map((hunk, hunkIndex) => (
          <div key={`${hunk.header}\u0000${hunkIndex}`}>
            <div className="border-y border-border bg-primary/8 px-3 py-1 text-[11px] text-primary">
              {hunk.header}
            </div>
            {hunk.rows.map((row, rowIndex) => (
              <div
                key={rowIndex}
                className="grid grid-cols-2 border-b border-border/60 last:border-b-0"
              >
                <div className="min-w-0 border-r border-border/60">
                  <SplitDiffSide line={row.oldLine} />
                </div>
                <div className="min-w-0">
                  <SplitDiffSide line={row.newLine} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export function CommitDiffViewer({
  file,
  mode
}: {
  file: ParsedDiffFile
  mode: DiffViewMode
}): React.JSX.Element {
  const { t } = useTranslation()

  if (file.binary) {
    return (
      <Empty
        description={t('commitDetails.binaryDiff', { defaultValue: '二进制文件不支持文本预览' })}
      />
    )
  }

  if (file.hunks.length === 0) {
    return (
      <Empty
        description={t('commitDetails.noTextDiff', { defaultValue: '该文件没有可展示的文本差异' })}
      />
    )
  }

  return mode === 'split' ? <SplitFileDiff file={file} /> : <UnifiedFileDiff file={file} />
}
