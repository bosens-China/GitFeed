import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Copy,
  FileCode2,
  GitCompareArrows,
  Loader2,
  Send,
  Square,
  Wrench
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CommitItem } from '@shared/models'
import { Badge } from '@renderer/components/ui/badge'
import { Button, type ButtonProps } from '@renderer/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@renderer/components/ui/collapsible'
import { Spinner } from '@renderer/components/ui/spinner'
import { Textarea } from '@renderer/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { cn } from '@renderer/components/ui/utils'
import { AiErrorAlert } from './AiAuthWidgets'
import { AiMarkdownContent } from './AiMarkdownContent'
import type { AiChatTurn, AiToolStep } from './chatHelpers'

export function IconTooltipButton({
  label,
  variant = 'outline',
  disabled,
  onClick,
  children
}: {
  label: string
  variant?: ButtonProps['variant']
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={variant}
          size="icon-sm"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export function AiChatComposer({
  value,
  disabled,
  isRunning,
  onChange,
  onSubmit,
  onCancel
}: {
  value: string
  disabled: boolean
  isRunning: boolean
  onChange: (value: string) => void
  onSubmit: (value: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const placeholder = t('ai.chat.inputPlaceholder', {
    defaultValue: '继续补充要求，例如：压缩成 5 条要点、突出业务价值、改为英文版……'
  })

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }, [value])

  return (
    <div className="shrink-0 border-t border-border bg-background p-3">
      <div
        data-testid="ai-chat-composer"
        className="flex items-end gap-2 rounded-xl border border-input bg-card p-2 transition-shadow focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30"
      >
        <Textarea
          ref={textareaRef}
          rows={1}
          value={value}
          disabled={disabled}
          aria-label={placeholder}
          placeholder={placeholder}
          className="max-h-[140px] min-h-[32px] resize-none border-0 bg-transparent px-1.5 py-1 text-[13px] leading-relaxed shadow-none focus-visible:ring-0"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              onSubmit(value)
            }
          }}
        />
        {isRunning ? (
          <IconTooltipButton
            label={t('ai.chat.stopGeneration', { defaultValue: '停止生成' })}
            variant="destructive"
            onClick={onCancel}
          >
            <Square className="size-3.5 fill-current" />
          </IconTooltipButton>
        ) : (
          <IconTooltipButton
            label={t('ai.chat.sendMessage', { defaultValue: '发送' })}
            variant="default"
            disabled={disabled || !value.trim()}
            onClick={() => onSubmit(value)}
          >
            <Send className="size-3.5" />
          </IconTooltipButton>
        )}
      </div>
    </div>
  )
}

function formatToolLabel(
  step: AiToolStep,
  t: ReturnType<typeof useTranslation>['t']
): { title: string; description?: string; icon: React.JSX.Element } {
  const args = step.parsedArgs ?? {}
  if (step.toolName === 'get_commit_diff') {
    const hash = typeof args.hash === 'string' ? args.hash.slice(0, 7) : ''
    const filePath = typeof args.filePath === 'string' ? args.filePath : ''
    const detail = [hash, filePath].filter(Boolean).join(' · ')
    return {
      title: t('ai.tools.getCommitDiff', { defaultValue: '查看提交 Diff' }),
      description: detail || undefined,
      icon: <GitCompareArrows className="size-3 shrink-0 text-muted-foreground" />
    }
  }
  if (step.toolName === 'read_repo_file') {
    const filePath = typeof args.filePath === 'string' ? args.filePath : ''
    const ref = typeof args.ref === 'string' ? args.ref.slice(0, 7) : ''
    const detail = [filePath, ref].filter(Boolean).join(' @ ')
    return {
      title: t('ai.tools.readRepoFile', { defaultValue: '读取仓库文件' }),
      description: detail || undefined,
      icon: <FileCode2 className="size-3 shrink-0 text-muted-foreground" />
    }
  }
  return {
    title: step.toolName,
    description: step.argsText ? step.argsText.slice(0, 80) : undefined,
    icon: <Wrench className="size-3 shrink-0 text-muted-foreground" />
  }
}

function ToolStatusIcon({ status }: { status: AiToolStep['status'] }): React.JSX.Element {
  if (status === 'loading') {
    return <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
  }
  if (status === 'error') {
    return <AlertCircle className="size-3.5 shrink-0 text-destructive" />
  }
  return <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
}

function ToolStepItem({ step }: { step: AiToolStep }): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { title, description, icon } = formatToolLabel(step, t)
  const hasDetail = Boolean(step.resultSummary)

  const headerContent = (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
      <ToolStatusIcon status={step.status} />
      {icon}
      <span className="shrink-0 text-xs font-medium text-foreground">{title}</span>
      {description ? (
        <span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground">
          {description}
        </span>
      ) : null}
    </div>
  )

  if (!hasDetail) {
    return (
      <div
        data-testid="ai-tool-step"
        data-tool-name={step.toolName}
        data-status={step.status}
        className="flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/35 px-2.5 py-1.5"
      >
        {headerContent}
      </div>
    )
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-testid="ai-tool-step"
      data-tool-name={step.toolName}
      data-status={step.status}
      className="rounded-md border border-border/70 bg-muted/35"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          aria-label={t('ai.chat.toggleToolDetails', { defaultValue: '展开或收起工具输出' })}
          className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 transition-colors hover:bg-muted/60"
        >
          {headerContent}
          <ChevronRight
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-90'
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t border-border/60 px-2.5 py-1.5">
        <div className="break-words font-mono text-[11px] leading-relaxed text-muted-foreground">
          {step.resultSummary}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

interface AiChatTurnBubbleProps {
  turn: AiChatTurn
  commits: CommitItem[]
  signingIn: boolean
  onCopyMarkdown: (markdown: string) => void
  onOpenUsage: () => void
  onOpenSettings?: () => void
  onRetry: () => void
  onSignIn: () => void
}

export function AiChatTurnBubble({
  turn,
  commits,
  signingIn,
  onCopyMarkdown,
  onOpenUsage,
  onOpenSettings,
  onRetry,
  onSignIn
}: AiChatTurnBubbleProps): React.JSX.Element {
  const { t } = useTranslation()

  if (turn.role === 'user') {
    return (
      <div data-testid="ai-user-turn" className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary px-3.5 py-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words text-primary-foreground shadow-2xs">
          {turn.content}
        </div>
      </div>
    )
  }

  const toolSteps = turn.toolSteps ?? []
  const hasTools = toolSteps.length > 0
  const isInitialLoading = turn.status === 'streaming' && !turn.content && !hasTools

  return (
    <div data-testid="ai-assistant-turn" className="group flex flex-col gap-1.5">
      {hasTools && (
        <div data-testid="ai-tool-trace" className="flex flex-col gap-1">
          {toolSteps.map((step) => (
            <ToolStepItem key={step.id} step={step} />
          ))}
        </div>
      )}

      {(isInitialLoading ||
        Boolean(turn.content) ||
        turn.status === 'cancelled' ||
        turn.status === 'error') && (
        <div className="rounded-lg border border-border bg-card p-3.5 shadow-2xs">
          <div className="flex flex-col gap-2">
            {isInitialLoading ? (
              <Spinner
                size="sm"
                label={t('ai.chat.thinking', { defaultValue: '正在分析提交记录……' })}
                className="justify-start py-0.5"
              />
            ) : null}

            {turn.content ? <AiMarkdownContent markdown={turn.content} commits={commits} /> : null}

            {turn.status === 'cancelled' && (
              <Badge variant="secondary" className="w-fit text-[11px]">
                {t('ai.chat.cancelled', { defaultValue: '已停止生成' })}
              </Badge>
            )}

            {turn.status === 'error' && (
              <AiErrorAlert
                code={turn.errorCode}
                message={turn.errorMessage}
                onOpenUsage={onOpenUsage}
                onOpenSettings={onOpenSettings}
                onRetry={onRetry}
                onSignIn={onSignIn}
                signingIn={signingIn}
              />
            )}
          </div>

          {turn.content.trim() && turn.status !== 'streaming' && (
            <div className="mt-2.5 flex items-center justify-end border-t border-border/60 pt-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="h-6 px-2 text-muted-foreground hover:text-foreground"
                    onClick={() => onCopyMarkdown(turn.content)}
                  >
                    <Copy className="size-3" />
                    {t('ai.chat.copyShort', { defaultValue: '复制 Markdown' })}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {t('ai.chat.copyMessage', { defaultValue: '复制此段 Markdown' })}
                </TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
