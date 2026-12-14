import { Children, isValidElement, useMemo, type ReactNode } from 'react'
import dayjs from 'dayjs'
import ReactMarkdown, { type Components } from 'react-markdown'
import { useTranslation } from 'react-i18next'
import type { CommitItem } from '@shared/models'
import { commitPreviewLink } from '@shared/markdown'
import { CursorTooltip } from '@renderer/components/CursorTooltip'
import { Button } from '@renderer/components/ui/button'
import { Empty } from '@renderer/components/ui/empty'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from '@renderer/components/ui/tooltip'
import { useCommitInspection } from '../commits/CommitInspectionContext'

interface MarkdownReportPreviewProps {
  markdown: string
  commits: CommitItem[]
  emptyDescription?: string
}

function findLinkedCommit(
  node: ReactNode,
  commits: Map<string, CommitItem>
): CommitItem | undefined {
  if (!node || typeof node === 'string' || typeof node === 'number') return undefined
  if (isValidElement<{ href?: string; children?: ReactNode }>(node)) {
    return commits.get(node.props.href ?? '') ?? findLinkedCommit(node.props.children, commits)
  }
  for (const child of Children.toArray(node)) {
    const commit = findLinkedCommit(child, commits)
    if (commit) return commit
  }
  return undefined
}

export function MarkdownReportPreview({
  markdown,
  commits,
  emptyDescription
}: MarkdownReportPreviewProps): React.JSX.Element {
  const { t } = useTranslation()
  const { openCommit } = useCommitInspection()
  const commitsByLink = useMemo(
    () => new Map(commits.map((commit) => [commitPreviewLink(commit), commit])),
    [commits]
  )

  if (!markdown.trim()) {
    return (
      <Empty
        description={emptyDescription || t('thisWeek.noCommits', { defaultValue: '暂无周报内容' })}
        className="my-12"
      />
    )
  }

  const components: Components = {
    h1: ({ children }) => (
      <h1 className="mt-2 mb-4 border-b border-border pb-2 text-xl font-bold tracking-tight text-foreground">
        {children}
      </h1>
    ),
    h2: ({ children }) => (
      <h2 className="mt-6 mb-3 border-b border-border pb-1.5 text-base font-bold text-foreground">
        {children}
      </h2>
    ),
    h3: ({ children }) => (
      <h3 className="mt-4 mb-2 text-sm font-semibold text-primary">{children}</h3>
    ),
    blockquote: ({ children }) => (
      <blockquote className="mx-0 my-3 rounded-r border-l-3 border-primary bg-muted/60 px-3.5 py-2 font-mono text-xs leading-6 text-muted-foreground [&>p]:m-0">
        {children}
      </blockquote>
    ),
    ul: ({ children }) => <ul className="my-2 pl-4">{children}</ul>,
    li: ({ children }) => {
      const commit = findLinkedCommit(children, commitsByLink)
      const item = (
        <li className="my-1 list-disc rounded-md border border-transparent px-2 py-1 text-sm text-foreground transition-all duration-150 hover:border-border hover:bg-accent/60 cursor-default">
          {children}
        </li>
      )
      return commit ? (
        <CursorTooltip title={dayjs(commit.authoredAt).format('YYYY-MM-DD HH:mm:ss')}>
          {item}
        </CursorTooltip>
      ) : (
        item
      )
    },
    p: ({ children }) => <p className="my-1 text-foreground">{children}</p>,
    pre: ({ children }) => (
      <pre className="my-2 overflow-auto rounded-md bg-muted/60 p-3 font-mono text-xs leading-relaxed">
        {children}
      </pre>
    ),
    a: ({ children, href }) => {
      const commit = commitsByLink.get(href ?? '')

      if (commit) {
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="xs"
                className="mx-0.5 h-auto rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-primary hover:bg-accent"
                onClick={() => openCommit(commit)}
              >
                {commit.shortHash}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {t('commitDetails.openTooltip', {
                hash: commit.shortHash,
                defaultValue: `查看提交 ${commit.shortHash} 的详情`
              })}
            </TooltipContent>
          </Tooltip>
        )
      }

      if (href && /^https?:\/\//i.test(href)) {
        return (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="text-primary underline-offset-2 hover:underline"
            onClick={(event) => {
              event.preventDefault()
              void window.api.openExternal(href)
            }}
          >
            {children}
          </a>
        )
      }

      return <span className="text-muted-foreground">{children}</span>
    },
    code: ({ children, className }) => (
      <code
        className={`${className ?? ''} rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-primary`}
      >
        {children}
      </code>
    )
  }

  return (
    <TooltipProvider delayDuration={250}>
      <div className="max-w-none cursor-default select-text p-6 font-sans text-sm leading-relaxed text-foreground">
        <ReactMarkdown components={components} skipHtml>
          {markdown}
        </ReactMarkdown>
      </div>
    </TooltipProvider>
  )
}
