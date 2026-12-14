import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Copy, RefreshCw, RotateCcw, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { AiRunScope } from '@shared/ai'
import type { CommitItem } from '@shared/models'
import { Button } from '@renderer/components/ui/button'
import { Combobox } from '@renderer/components/ui/combobox'
import { Empty } from '@renderer/components/ui/empty'
import * as S from '@renderer/components/ui/select'
import { Spinner } from '@renderer/components/ui/spinner'
import { cn } from '@renderer/components/ui/utils'
import * as W from './AiAuthWidgets'
import { AiChatComposer, AiChatTurnBubble, IconTooltipButton } from './AiChatTurnBubble'
import * as h from './chatHelpers'
import { stripCommitPreviewLinks, useAiChat } from './useAiChat'
import { useAiConfiguredProviders, useAiProviderModels } from './useAiProviders'
import { useAiWorkbench } from './useAiWorkbench'

function fallbackNavigateToSettings(): void {
  if (typeof window !== 'undefined') window.location.hash = '#/settings'
}

type SelectOpt = { value: string; label: string }

function CompactSelect(p: {
  disabled: boolean
  value: string
  onChange: (v: string) => void
  cls: string
  label: string
  placeholder?: string
  options: SelectOpt[]
}): React.JSX.Element {
  return (
    <S.Select disabled={p.disabled} value={p.value} onValueChange={p.onChange}>
      <S.SelectTrigger size="sm" className={p.cls} aria-label={p.label}>
        <S.SelectValue placeholder={p.placeholder} />
      </S.SelectTrigger>
      <S.SelectContent>
        {p.options.map((o) => (
          <S.SelectItem key={o.value} value={o.value}>
            {o.label}
          </S.SelectItem>
        ))}
      </S.SelectContent>
    </S.Select>
  )
}

export interface AiAnalysisChatProps {
  scope: AiRunScope
  commits: CommitItem[]
  repoNames?: Record<string, string>
  inRightPanel?: boolean
  autoRunNonce?: number
  onOpenSettings?: () => void
}

export function AiAnalysisChat(props: AiAnalysisChatProps): React.JSX.Element {
  const { scope, commits, inRightPanel = true, autoRunNonce, onOpenSettings } = props
  const { t } = useTranslation()
  const router = useRouter({ warn: false })
  const [inputValue, setInputValue] = useState('')
  const [justSignedIn, setJustSignedIn] = useState(false)
  const [modelOverrides, setModelOverrides] = useState<Record<string, string>>({})
  const [generatedScopeSig, setGeneratedScopeSig] = useState<string | null>(null)
  const lastAutoRunRef = useRef(0)
  const pendingRegenRef = useRef<string | null>(null)
  const tr = (k: string, d: string, v?: Record<string, unknown>): string =>
    t(k, { defaultValue: d, ...v })

  const wb = useAiWorkbench()
  const { enabledProviders, isLoading: isLoadingProviders } = useAiConfiguredProviders()
  const isSiwcSignedIn = wb.authState?.status === 'signed_in'
  const isSiwcGranted = Boolean(wb.authState?.planUsageGranted)
  const source = h.resolveEffectiveAiSource({
    configuredSource: wb.settings?.activeSource,
    isSiwcSignedIn,
    isSiwcGranted,
    enabledProviders
  })
  const activeProv =
    source?.kind === 'provider'
      ? (enabledProviders.find((i) => i.id === source.providerId) ?? null)
      : null
  const provReq = useMemo(() => (activeProv ? { providerId: activeProv.id } : null), [activeProv])
  const provModels = useAiProviderModels(provReq, Boolean(activeProv))
  const activeModel =
    source?.kind === 'provider' && activeProv
      ? (modelOverrides[activeProv.id] ??
        (activeProv.defaultModel || provModels.models[0]?.id || ''))
      : (wb.settings?.selectedModel ?? wb.models[0]?.slug ?? undefined)

  const chat = useAiChat({
    scope,
    commits,
    model: activeModel?.trim() || undefined,
    source: source ?? undefined
  })
  const { sendMessage, turns, isRunning } = chat
  const { reportName: rn, defaultPrompt } = h.getAiPeriodMeta(scope.periodKind, t)
  const starterPrompts = h.buildAiStarterPrompts(t, scope.periodKind)
  const sourceOptions = h.buildAiSourceOptions({
    isSiwcReady: isSiwcSignedIn && isSiwcGranted,
    enabledProviders,
    t
  })
  const provModelOptions = provModels.models.map((m) => ({
    value: m.id,
    searchText: `${m.id} ${m.name}`,
    label: <W.AiModelOptionLabel model={m} compact />
  }))

  const scopeSig = h.buildAiScopeSignature(scope, commits.length)
  const isSiwc = source?.kind === 'siwc'
  const hasSource = Boolean(source && (!isSiwc || isSiwcGranted))
  const isLoadingAny = wb.isLoadingAuth || wb.isLoadingSettings || isLoadingProviders
  const isBusyLoading =
    isLoadingAny ||
    (isSiwc
      ? wb.isLoadingModels && !activeModel
      : Boolean(activeProv && provModels.isLoading && !activeModel))

  useEffect(() => {
    if (pendingRegenRef.current && !isRunning && turns.length === 0 && commits.length > 0) {
      const next = pendingRegenRef.current
      pendingRegenRef.current = null
      void sendMessage(next)
      return
    }
    const action = h.resolveAiAutoRunAction({
      autoRunNonce,
      lastHandledNonce: lastAutoRunRef.current,
      isLoading: isBusyLoading,
      hasAnyConfiguredSource: hasSource,
      turnsCount: turns.length,
      isRunning,
      commitsCount: commits.length
    })
    if (action === 'noop' || action === 'wait') return
    if (action === 'skip') {
      lastAutoRunRef.current = autoRunNonce!
      return
    }
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled || !autoRunNonce || autoRunNonce <= lastAutoRunRef.current) return
      lastAutoRunRef.current = autoRunNonce
      setGeneratedScopeSig(scopeSig)
      void sendMessage(defaultPrompt)
    })
    return () => {
      cancelled = true
    }
  }, [
    autoRunNonce,
    commits.length,
    defaultPrompt,
    hasSource,
    isBusyLoading,
    isRunning,
    scopeSig,
    sendMessage,
    turns.length
  ])

  const openSettings = (): void => {
    if (onOpenSettings) return onOpenSettings()
    if (router) void router.navigate({ to: '/settings' })
    else fallbackNavigateToSettings()
  }
  const handleSignIn = async (): Promise<void> => {
    const res = await wb.signIn()
    if (res.ok && res.authState.planUsageGranted && !res.authState.hasSeenPlanNotice)
      setJustSignedIn(true)
  }
  const handleCopy = async (markdown: string): Promise<void> => {
    const cleaned = stripCommitPreviewLinks(markdown).trim()
    if (!cleaned) {
      toast.info(tr('ai.chat.copyEmpty', `暂无可复制的 AI ${rn}内容`, { reportName: rn }))
      return
    }
    try {
      await navigator.clipboard.writeText(cleaned)
      toast.success(tr('ai.chat.copySuccess', `已复制 AI ${rn}到剪贴板`, { reportName: rn }))
    } catch {
      toast.error(tr('workbench.copyFailed', '复制失败'))
    }
  }
  const handleSend = (text: string): void => {
    const trimmed = text.trim()
    if (!trimmed || commits.length === 0 || isRunning) return
    setGeneratedScopeSig(scopeSig)
    void sendMessage(trimmed)
  }
  const resetChat = (regenPrompt?: string): void => {
    if (regenPrompt && (commits.length === 0 || isRunning)) return
    pendingRegenRef.current = regenPrompt ?? null
    setGeneratedScopeSig(regenPrompt ? scopeSig : null)
    chat.resetConversation()
  }
  const dismissNotice = (): void => {
    setJustSignedIn(false)
    void wb.updateSettings({ hasSeenPlanNotice: true }, { silent: true })
  }
  const retryTurn = (): void => {
    setGeneratedScopeSig(scopeSig)
    void chat.retryLastTurn(defaultPrompt)
  }
  const submitComposer = (text: string): void => {
    if (!text.trim() || commits.length === 0 || isRunning) return
    setInputValue('')
    handleSend(text)
  }

  const authProps = {
    signingIn: wb.isSigningIn,
    onSignIn: () => void handleSignIn(),
    onOpenSettings: openSettings,
    onOpenUsage: () => void wb.openUsageSettings()
  }
  const boxClass = inRightPanel
    ? 'flex h-full min-h-0 flex-col overflow-hidden bg-background'
    : 'flex h-[clamp(440px,calc(100vh-300px),760px)] min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-background'

  if (isLoadingAny || !source || (isSiwc && !isSiwcGranted))
    return isLoadingAny ? (
      <div className={cn(boxClass, 'items-center justify-center p-8')}>
        <Spinner />
      </div>
    ) : !source ? (
      <div className={boxClass}>
        <W.AiUnconfiguredEmptyState lastError={wb.authState?.lastError} {...authProps} />
      </div>
    ) : (
      <div className={cn(boxClass, 'items-center justify-center p-6')}>
        <div className="w-full max-w-lg">
          <W.AiErrorAlert code="plan_usage_not_granted" {...authProps} />
        </div>
      </div>
    )

  const isScopeStale =
    turns.length > 0 && generatedScopeSig !== null && generatedScopeSig !== scopeSig
  const unseenNotice = !wb.authState?.hasSeenPlanNotice && !wb.settings?.hasSeenPlanNotice
  const showNotice = isSiwc && isSiwcSignedIn && isSiwcGranted && (justSignedIn || unseenNotice)
  const modelLabel = tr('ai.chat.modelSelect', '选择分析模型')
  const copy = h.getAiChatCopy(t, rn, scope.timeRangeLabel, commits.length)

  return (
    <div className={boxClass}>
      {isSiwc && (
        <W.ChatGptPlanNoticeModal
          open={showNotice}
          confirmLoading={wb.isUpdatingSettings}
          onConfirm={dismissNotice}
          onOpenUsage={authProps.onOpenUsage}
        />
      )}
      <div className="shrink-0 border-b border-border bg-surface/60 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <CompactSelect
            disabled={isRunning}
            value={h.encodeActiveSourceKey(source)}
            onChange={(v) =>
              void wb.updateSettings({ activeSource: h.decodeActiveSourceKey(v) }, { silent: true })
            }
            cls="w-[128px] shrink-0"
            label={tr('ai.chat.sourceSelect', '选择 AI 来源')}
            options={sourceOptions}
          />
          <div className="min-w-0 flex-1">
            {isSiwc ? (
              <CompactSelect
                disabled={isRunning || wb.isLoadingModels}
                value={activeModel ?? ''}
                onChange={(v) => void wb.updateSettings({ selectedModel: v }, { silent: true })}
                cls="w-full"
                label={modelLabel}
                placeholder={tr('ai.chat.modelPlaceholder', '选择模型')}
                options={wb.models.map((m) => ({ value: m.slug, label: m.displayName || m.slug }))}
              />
            ) : (
              <Combobox
                freeSolo
                size="sm"
                data-testid="provider-model-combobox"
                aria-label={modelLabel}
                disabled={isRunning}
                value={activeModel ?? ''}
                options={provModelOptions}
                placeholder={tr('ai.providers.modelInputPlaceholder', '选择或输入模型 ID')}
                onChange={(v) =>
                  activeProv && setModelOverrides((p) => ({ ...p, [activeProv.id]: v }))
                }
              />
            )}
          </div>
          {!isSiwc && (
            <IconTooltipButton
              label={tr('ai.providers.refreshModelsTooltip', '实时刷新模型列表')}
              disabled={isRunning || provModels.isFetching}
              onClick={() => void provModels.refetch()}
            >
              <RefreshCw className={cn('size-3.5', provModels.isFetching && 'animate-spin')} />
            </IconTooltipButton>
          )}
          <IconTooltipButton
            label={tr('ai.chat.copyLatestReport', `复制 AI ${rn}`, { reportName: rn })}
            disabled={!chat.latestReportMarkdown.trim()}
            onClick={() => void handleCopy(chat.latestReportMarkdown)}
          >
            <Copy className="size-3.5" />
          </IconTooltipButton>
          <IconTooltipButton
            label={tr('ai.chat.reset', '清空对话')}
            disabled={turns.length === 0 && !isRunning}
            onClick={() => resetChat()}
          >
            <RotateCcw className="size-3.5" />
          </IconTooltipButton>
        </div>
      </div>
      {isSiwc && (
        <div className="flex shrink-0 items-center justify-between border-b border-border/70 bg-muted/30 px-3 py-1">
          <W.ChatGptPlanBadgeBar compact onOpenUsage={authProps.onOpenUsage} />
        </div>
      )}
      {isScopeStale && (
        <div
          data-testid="ai-period-updated-banner"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-accent/50 px-3 py-1.5 text-xs"
        >
          <span className="min-w-0 truncate text-foreground">{copy.banner}</span>
          <Button
            size="xs"
            variant="secondary"
            className="shrink-0"
            disabled={commits.length === 0 || isRunning}
            onClick={() => resetChat(defaultPrompt)}
          >
            {tr('ai.chat.regenerateForNewPeriod', '按新周期生成')}
          </Button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-3.5 py-3.5">
        {commits.length === 0 ? (
          <Empty className="my-auto" description={copy.noCommits} />
        ) : turns.length === 0 ? (
          <div className="my-auto flex flex-col items-center justify-center gap-4 py-6 text-center">
            <div className="max-w-sm space-y-1.5">
              <div className="text-sm font-semibold text-foreground">{copy.readyTitle}</div>
              <p className="text-xs leading-relaxed text-muted-foreground">{copy.readySub}</p>
            </div>
            <Button size="sm" onClick={() => handleSend(defaultPrompt)}>
              <Sparkles className="size-3.5" />
              {tr('ai.chat.startAnalysis', `立即生成${rn}`, { reportName: rn })}
            </Button>
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
              {starterPrompts.map((item) => (
                <Button
                  key={item.key}
                  variant="outline"
                  size="xs"
                  onClick={() => handleSend(item.prompt)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3.5">
            {turns.map((turn) => (
              <AiChatTurnBubble
                key={turn.id}
                turn={turn}
                commits={commits}
                {...authProps}
                onCopyMarkdown={(md) => void handleCopy(md)}
                onRetry={retryTurn}
              />
            ))}
          </div>
        )}
      </div>
      <AiChatComposer
        value={inputValue}
        disabled={commits.length === 0}
        isRunning={isRunning}
        onChange={setInputValue}
        onSubmit={submitComposer}
        onCancel={chat.cancelRun}
      />
    </div>
  )
}
