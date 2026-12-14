import { useMemo } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import { useTranslation } from 'react-i18next'
import { commitPreviewLink } from '@shared/markdown'
import type { CommitItem } from '@shared/models'
import { Button } from '@renderer/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { useCommitInspection } from '../commits/CommitInspectionContext'

interface AiMarkdownContentProps {
  markdown: string
  commits: CommitItem[]
}

function buildCommitResolver(
  commits: CommitItem[]
): (href: string | undefined) => CommitItem | undefined {
  const byExactLink = new Map<string, CommitItem>()
  const byRepoAndHash = new Map<string, CommitItem>()
  const byHash = new Map<string, CommitItem[]>()

  for (const commit of commits) {
    byExactLink.set(commitPreviewLink(commit), commit)
    const repoKey = commit.repoId ?? commit.repoName ?? ''
    byRepoAndHash.set(`${repoKey}\0${commit.hash.toLowerCase()}`, commit)
    const lowerHash = commit.hash.toLowerCase()
    const list = byHash.get(lowerHash)
    if (list) {
      list.push(commit)
    } else {
      byHash.set(lowerHash, [commit])
    }
  }

  return (href: string | undefined): CommitItem | undefined => {
    if (!href) return undefined
    const exact = byExactLink.get(href)
    if (exact) return exact

    if (!href.startsWith('#commit/')) return undefined
    const rest = href.slice('#commit/'.length)
    const slashIdx = rest.lastIndexOf('/')
    if (slashIdx <= 0) return undefined

    const rawRepo = rest.slice(0, slashIdx)
    const hashPart = rest.slice(slashIdx + 1).toLowerCase()
    if (!hashPart) return undefined

    let decodedRepo = rawRepo
    try {
      decodedRepo = decodeURIComponent(rawRepo)
    } catch {
      decodedRepo = rawRepo
    }

    const byRepoExact =
      byRepoAndHash.get(`${decodedRepo}\0${hashPart}`) ??
      byRepoAndHash.get(`${rawRepo}\0${hashPart}`)
    if (byRepoExact) return byRepoExact

    const sameFullHash = byHash.get(hashPart)
    if (sameFullHash && sameFullHash.length === 1) {
      return sameFullHash[0]
    }

    if (hashPart.length >= 6) {
      const repoScoped = commits.filter((c) => {
        const repoKey = c.repoId ?? c.repoName ?? ''
        return (
          (repoKey === decodedRepo || repoKey === rawRepo || c.repoName === decodedRepo) &&
          c.hash.toLowerCase().startsWith(hashPart)
        )
      })
      if (repoScoped.length === 1) {
        return repoScoped[0]
      }
    }

    return undefined
  }
}

export function AiMarkdownContent({
  markdown,
  commits
}: AiMarkdownContentProps): React.JSX.Element {
  const { t } = useTranslation()
  const { openCommit } = useCommitInspection()

  const resolveCommit = useMemo(() => buildCommitResolver(commits), [commits])

  const components: Components = {
    h1: ({ children }) => (
      <h1 className="mt-1 mb-2.5 border-b border-border pb-1.5 text-base font-bold tracking-tight text-foreground first:mt-0">
        {children}
      </h1>
    ),
    h2: ({ children }) => (
      <h2 className="mt-3.5 mb-2 border-b border-border pb-1 text-sm font-bold text-foreground first:mt-0">
        {children}
      </h2>
    ),
    h3: ({ children }) => (
      <h3 className="mt-3 mb-1.5 text-[13px] font-semibold tracking-tight text-primary first:mt-0">
        {children}
      </h3>
    ),
    blockquote: ({ children }) => (
      <blockquote className="mx-0 my-2 rounded-r border-l-2 border-primary/70 bg-muted/60 px-3 py-1.5 text-xs leading-relaxed text-muted-foreground [&>p]:m-0">
        {children}
      </blockquote>
    ),
    ul: ({ children }) => <ul className="my-1.5 list-disc space-y-1 pl-5">{children}</ul>,
    ol: ({ children }) => <ol className="my-1.5 list-decimal space-y-1 pl-5">{children}</ol>,
    li: ({ children }) => (
      <li className="text-[13px] leading-relaxed text-foreground [&>strong]:font-semibold">
        {children}
      </li>
    ),
    p: ({ children }) => (
      <p className="my-1.5 text-[13px] leading-relaxed text-foreground first:mt-0 last:mb-0">
        {children}
      </p>
    ),
    pre: ({ children }) => (
      <pre className="my-2 overflow-auto rounded-md border border-border bg-muted/60 p-2.5 font-mono text-xs leading-relaxed">
        {children}
      </pre>
    ),
    a: ({ children, href }) => {
      const commit = resolveCommit(href)
      if (commit) {
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="secondary"
                size="xs"
                className="mx-0.5 h-5 px-1.5 py-0 font-mono text-[11px] text-primary hover:bg-primary/15"
                onClick={() => openCommit(commit)}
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
        )
      }

      if (href && /^https?:\/\//i.test(href)) {
        return (
          <a
            href={href}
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
        className={`${className ?? ''} rounded bg-muted px-1 py-0.5 font-mono text-[11.5px] text-primary`}
      >
        {children}
      </code>
    )
  }

  return (
    <div className="max-w-none select-text font-sans text-[13px] leading-relaxed text-foreground">
      <ReactMarkdown components={components} skipHtml>
        {markdown}
      </ReactMarkdown>
    </div>
  )
}
