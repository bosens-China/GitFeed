import {
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AiAuthState, AiErrorCode } from '@shared/ai'
import type { AiCatalogModel } from '@shared/ai-providers'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { cn } from '@renderer/components/ui/utils'
import { formatContextLimit } from './chatHelpers'

interface ContinueWithChatGptButtonProps {
  loading?: boolean
  disabled?: boolean
  block?: boolean
  size?: 'xs' | 'sm' | 'default'
  label?: string
  onClick: () => void
}

export function ContinueWithChatGptButton({
  loading = false,
  disabled = false,
  block = false,
  size = 'sm',
  label,
  onClick
}: ContinueWithChatGptButtonProps): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Button
      size={size}
      disabled={disabled || loading}
      className={cn(block && 'w-full')}
      onClick={onClick}
    >
      {loading ? <Loader2 className="size-3.5 animate-spin" /> : <LogIn className="size-3.5" />}
      {label ?? t('ai.auth.continueWithChatGpt', { defaultValue: '使用 ChatGPT 登录' })}
    </Button>
  )
}

interface ChatGptPlanNoticeModalProps {
  open: boolean
  confirmLoading?: boolean
  onConfirm: () => void
  onOpenUsage: () => void
}

export function ChatGptPlanNoticeModal({
  open,
  confirmLoading = false,
  onConfirm,
  onOpenUsage
}: ChatGptPlanNoticeModalProps): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Dialog open={open}>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <span>
              {t('ai.auth.planNoticeTitle', { defaultValue: '正在使用你的 ChatGPT 订阅额度' })}
            </span>
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-sm text-foreground">
          <p className="leading-relaxed">
            {t('ai.auth.planNoticeBody', {
              defaultValue:
                'GitFeed 中的 AI 润色分析会直接消耗你的 ChatGPT 订阅额度，不会产生额外的 OpenAI API 费用。'
            })}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t('ai.auth.planNoticePrivacy', {
              defaultValue:
                '仅在你主动触发分析时，才会把当前筛选范围内的提交记录和按需读取的代码片段发送至 OpenAI。你随时可以在 ChatGPT 用量设置中调整上限或取消授权。'
            })}
          </p>
        </div>
        <DialogFooter className="sm:justify-between">
          <Button variant="link" className="px-0" onClick={onOpenUsage}>
            <ExternalLink className="size-3.5" />
            {t('ai.auth.manageUsage', { defaultValue: '管理额度' })}
          </Button>
          <Button disabled={confirmLoading} onClick={onConfirm}>
            {confirmLoading ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {t('ai.auth.planNoticeConfirm', { defaultValue: '知道了' })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface ChatGptPlanBadgeBarProps {
  onOpenUsage: () => void
  compact?: boolean
}

export function ChatGptPlanBadgeBar({
  onOpenUsage,
  compact = false
}: ChatGptPlanBadgeBarProps): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <Badge
        variant="info"
        className={cn('gap-1 font-medium', compact && 'px-1.5 py-0 text-[11px]')}
      >
        <ShieldCheck className="size-3" />
        <span>{t('ai.auth.usingChatGptPlan', { defaultValue: '使用 ChatGPT 订阅额度' })}</span>
      </Badge>
      <Button
        variant="link"
        size="xs"
        className={cn('h-auto py-0 text-xs', compact ? 'px-1 text-[11px]' : 'px-1.5')}
        onClick={onOpenUsage}
      >
        <ExternalLink className="size-3" />
        {t('ai.auth.manageUsage', { defaultValue: '管理额度' })}
      </Button>
    </div>
  )
}

interface AiModelOptionLabelProps {
  model: AiCatalogModel
  compact?: boolean
}

export function AiModelOptionLabel({
  model,
  compact = false
}: AiModelOptionLabelProps): React.JSX.Element {
  const { t } = useTranslation()
  const ctx = formatContextLimit(model.contextLimit)
  return (
    <div className="flex items-center justify-between gap-2 py-0.5">
      <span className="min-w-0 truncate font-mono text-xs">{model.id}</span>
      <span className="flex shrink-0 items-center gap-1">
        {model.toolCall && (
          <Badge variant="info" className="px-1.5 py-0 text-[10px]">
            {compact
              ? t('ai.providers.toolCallShort', { defaultValue: '工具' })
              : t('ai.providers.toolCallBadge', { defaultValue: '工具调用' })}
          </Badge>
        )}
        {model.isLiveDiscovered && (
          <Badge variant="success" className="px-1.5 py-0 text-[10px]">
            {compact
              ? t('ai.providers.liveShort', { defaultValue: '新' })
              : t('ai.providers.liveBadge', { defaultValue: '实时发现' })}
          </Badge>
        )}
        {ctx && (
          <Badge variant="secondary" className="px-1.5 py-0 font-mono text-[10px]">
            {ctx}
          </Badge>
        )}
      </span>
    </div>
  )
}

interface AiErrorAlertProps {
  code?: AiErrorCode
  message?: string
  onOpenUsage?: () => void
  onOpenSettings?: () => void
  onRetry?: () => void
  onSignIn?: () => void
  signingIn?: boolean
  className?: string
}

export function AiErrorAlert({
  code = 'unknown',
  message,
  onOpenUsage,
  onOpenSettings,
  onRetry,
  onSignIn,
  signingIn = false,
  className
}: AiErrorAlertProps): React.JSX.Element {
  const { t } = useTranslation()

  const settingsBtn = (variant: 'default' | 'outline' = 'default'): React.ReactNode =>
    onOpenSettings ? (
      <Button size="xs" variant={variant} onClick={onOpenSettings}>
        <Settings className="size-3" />
        {t('ai.errors.checkSettings', { defaultValue: '前往设置检查' })}
      </Button>
    ) : null

  const retryBtn = (variant: 'default' | 'outline' = 'outline'): React.ReactNode =>
    onRetry ? (
      <Button size="xs" variant={variant} onClick={onRetry}>
        <RefreshCw className="size-3" />
        {t('common.retry', { defaultValue: '重试' })}
      </Button>
    ) : null

  let variant: 'warning' | 'destructive' = 'destructive'
  let title = t('ai.errors.genericTitle', { defaultValue: 'AI 分析未完成' })
  let description =
    message ||
    t('ai.errors.genericDesc', { defaultValue: '请求过程中发生异常，请检查网络或稍后重试。' })
  let actions: React.ReactNode = retryBtn('outline')

  if (code === 'usage_limit_exceeded') {
    variant = 'warning'
    title = t('ai.errors.usageLimitTitle', { defaultValue: 'ChatGPT 订阅额度已达上限' })
    description =
      message ||
      t('ai.errors.usageLimitDesc', {
        defaultValue:
          '当前周期内可用于外部应用的 ChatGPT 订阅额度已用完。你可以前往 ChatGPT 用量设置查看恢复时间或调整应用额度上限，也可以稍后重试。'
      })
    actions = (
      <>
        {onOpenUsage && (
          <Button size="xs" variant="outline" onClick={onOpenUsage}>
            <ExternalLink className="size-3" />
            {t('ai.auth.manageUsage', { defaultValue: '管理额度' })}
          </Button>
        )}
        {retryBtn('default')}
      </>
    )
  } else if (code === 'plan_usage_not_granted') {
    variant = 'warning'
    title = t('ai.errors.planNotGrantedTitle', { defaultValue: '尚未授权使用 ChatGPT 订阅额度' })
    description = t('ai.errors.planNotGrantedDesc', {
      defaultValue:
        '你已登录账号，但未勾选授权在 GitFeed 中使用 ChatGPT 订阅额度。请重新授权后再使用 AI 分析。'
    })
    actions = (
      <>
        {onSignIn && (
          <ContinueWithChatGptButton
            size="xs"
            loading={signingIn}
            label={t('ai.auth.reauthorizeChatGpt', { defaultValue: '重新授权 ChatGPT' })}
            onClick={onSignIn}
          />
        )}
        {settingsBtn('default')}
      </>
    )
  } else if (code === 'auth_expired' || code === 'not_signed_in') {
    variant = 'warning'
    title = t('ai.errors.authExpiredTitle', { defaultValue: 'ChatGPT 登录状态已失效' })
    description =
      message ||
      t('ai.errors.authExpiredDesc', { defaultValue: '请重新使用 ChatGPT 登录以继续分析。' })
    actions = onSignIn ? (
      <ContinueWithChatGptButton size="xs" loading={signingIn} onClick={onSignIn} />
    ) : null
  } else if (code === 'invalid_api_key') {
    variant = 'destructive'
    title = t('ai.errors.invalidApiKeyTitle', { defaultValue: 'API Key 无效或权限不足' })
    description =
      message ||
      t('ai.errors.invalidApiKeyDesc', {
        defaultValue:
          '当前供应商拒绝了鉴权请求。请前往设置核对 API Key、接口地址（Base URL）以及模型访问权限。'
      })
    actions = (
      <>
        {settingsBtn('default')}
        {retryBtn('outline')}
      </>
    )
  } else if (code === 'provider_not_configured') {
    variant = 'warning'
    title = t('ai.errors.providerNotConfiguredTitle', { defaultValue: 'AI 供应商尚未配置或已停用' })
    description =
      message ||
      t('ai.errors.providerNotConfiguredDesc', {
        defaultValue: '请先在设置中配置并启用可用的 API Key 供应商，或切换为 ChatGPT 订阅。'
      })
    actions = settingsBtn('default')
  } else if (code === 'rate_limited') {
    variant = 'warning'
    title = t('ai.errors.rateLimitedTitle', { defaultValue: '模型服务触发频率限制' })
    description =
      message ||
      t('ai.errors.rateLimitedDesc', {
        defaultValue: '当前供应商触发了速率或配额限制，请稍等片刻后重试，或切换其他模型 / 供应商。'
      })
    actions = (
      <>
        {retryBtn('default')}
        {settingsBtn('outline')}
      </>
    )
  }

  return (
    <Alert variant={variant} className={className}>
      {variant === 'warning' ? <AlertTriangle /> : <AlertCircle />}
      <div className="min-w-0 flex-1">
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          <span>{description}</span>
          {actions ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">{actions}</div>
          ) : null}
        </AlertDescription>
      </div>
    </Alert>
  )
}

interface AiUnconfiguredEmptyStateProps {
  lastError?: AiAuthState['lastError']
  signingIn: boolean
  onSignIn: () => void
  onOpenSettings: () => void
  onOpenUsage: () => void
}

export function AiUnconfiguredEmptyState({
  lastError,
  signingIn,
  onSignIn,
  onOpenSettings,
  onOpenUsage
}: AiUnconfiguredEmptyStateProps): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-[300px] flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Sparkles className="size-5" />
      </div>
      <div className="max-w-md space-y-1.5">
        <div className="text-sm font-semibold text-foreground">
          {t('ai.auth.emptyTitle', { defaultValue: '使用 AI 润色分析周报' })}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('ai.auth.emptyPrivacyDesc', {
            defaultValue:
              'GitFeed 默认完全在本地运行。登录 ChatGPT 或配置 API Key 供应商并由你主动触发分析后，才会将当前筛选范围内的提交记录与按需检查的代码片段发送至所选模型服务，帮助你合并去重、精简周报。'
          })}
        </p>
      </div>
      <div className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[11px] text-muted-foreground">
        <ShieldCheck className="size-3.5 shrink-0 text-primary" />
        <span>
          {t('ai.auth.emptyPlanHint', {
            defaultValue: '支持 ChatGPT 订阅快捷登录，或自行配置任意 API Key 供应商'
          })}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <ContinueWithChatGptButton loading={signingIn} onClick={onSignIn} />
        <Button size="sm" variant="outline" onClick={onOpenSettings}>
          <KeyRound className="size-3.5" />
          {t('ai.providers.configureProviderCta', { defaultValue: '配置 API Key 供应商' })}
        </Button>
      </div>
      {lastError && lastError.code !== 'auth_cancelled' && (
        <div className="w-full max-w-md text-left">
          <AiErrorAlert
            code={lastError.code}
            message={lastError.message}
            onOpenUsage={onOpenUsage}
            onOpenSettings={onOpenSettings}
            onSignIn={onSignIn}
            signingIn={signingIn}
          />
        </div>
      )}
    </div>
  )
}
