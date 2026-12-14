import { CheckCircle2, Loader2, LogOut, Sparkles, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import { Spinner } from '@renderer/components/ui/spinner'
import { AiErrorAlert, ChatGptPlanBadgeBar, ContinueWithChatGptButton } from './AiAuthWidgets'
import { AiPromptSettingsCard } from './AiPromptSettingsCard'
import { AiProviderSettings } from './AiProviderSettings'
import { useAiWorkbench } from './useAiWorkbench'

export function AiSettingsSection(): React.JSX.Element {
  const { t } = useTranslation()
  const {
    authState,
    settings,
    models,
    isLoadingAuth,
    isLoadingSettings,
    isLoadingModels,
    isSigningIn,
    isSigningOut,
    isUpdatingSettings,
    isResettingSkill,
    signIn,
    signOut,
    updateSettings,
    resetSkill,
    openUsageSettings
  } = useAiWorkbench()

  if (isLoadingAuth || isLoadingSettings) {
    return (
      <div className="flex items-center justify-center p-12">
        <Spinner />
      </div>
    )
  }

  const isSignedIn = authState?.status === 'signed_in'
  const isSiwcActive = !settings?.activeSource || settings.activeSource.kind === 'siwc'
  const activeModel = settings?.selectedModel ?? models[0]?.slug ?? undefined

  return (
    <div className="flex flex-col gap-4">
      {/* 1. ChatGPT 快捷登录（SIWC） */}
      <Card>
        <CardHeader className="flex-wrap border-b border-border/70">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <span>{t('ai.settings.accountTitle', { defaultValue: 'ChatGPT 账号与模型' })}</span>
            {isSignedIn && authState.planUsageGranted && isSiwcActive && (
              <Badge variant="success">
                {t('ai.providers.activeBadge', { defaultValue: '当前使用' })}
              </Badge>
            )}
          </CardTitle>
          {isSignedIn && authState.planUsageGranted && !isSiwcActive && (
            <Button
              size="xs"
              variant="outline"
              disabled={isUpdatingSettings}
              onClick={() => void updateSettings({ activeSource: { kind: 'siwc' } })}
            >
              <CheckCircle2 className="size-3.5" />
              {t('ai.providers.setAsActive', { defaultValue: '设为当前使用' })}
            </Button>
          )}
        </CardHeader>

        <CardContent className="pt-4">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <User className="size-4" />
                </div>
                <div className="space-y-1">
                  {isSignedIn ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {authState.user?.name ||
                            authState.user?.email ||
                            t('ai.settings.signedInAccount', { defaultValue: 'ChatGPT 账号' })}
                        </span>
                        <Badge variant="success">
                          {t('ai.settings.connected', { defaultValue: '已连接' })}
                        </Badge>
                      </div>
                      {authState.user?.email && authState.user?.name && (
                        <div className="text-xs text-muted-foreground">{authState.user.email}</div>
                      )}
                      {authState.planUsageGranted && (
                        <div className="pt-0.5">
                          <ChatGptPlanBadgeBar onOpenUsage={() => void openUsageSettings()} />
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-medium text-foreground">
                        {t('ai.settings.notConnectedTitle', { defaultValue: '未登录 ChatGPT' })}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {t('ai.settings.notConnectedDesc', {
                          defaultValue:
                            '登录后可使用你的 ChatGPT 订阅额度润色周报。未触发 AI 分析时，GitFeed 不会上传任何本地仓库数据。'
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="shrink-0">
                {isSignedIn ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isSigningOut}
                    onClick={() => void signOut()}
                  >
                    {isSigningOut ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <LogOut className="size-3.5" />
                    )}
                    {t('ai.auth.signOut', { defaultValue: '退出登录' })}
                  </Button>
                ) : (
                  <ContinueWithChatGptButton loading={isSigningIn} onClick={() => void signIn()} />
                )}
              </div>
            </div>

            {isSignedIn && !authState.planUsageGranted && (
              <AiErrorAlert
                code="plan_usage_not_granted"
                onSignIn={() => void signIn()}
                signingIn={isSigningIn}
              />
            )}

            {isSignedIn && authState.planUsageGranted && (
              <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-medium text-foreground">
                    {t('ai.settings.defaultModel', { defaultValue: '默认分析模型' })}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {t('ai.settings.defaultModelDesc', {
                      defaultValue:
                        '选择 AI 周报分析默认使用的 ChatGPT 模型，也可在对话顶部临时切换。'
                    })}
                  </div>
                </div>
                <Select
                  disabled={isUpdatingSettings || isLoadingModels}
                  value={activeModel ?? ''}
                  onValueChange={(value) => void updateSettings({ selectedModel: value })}
                >
                  <SelectTrigger
                    size="sm"
                    className="w-full sm:w-[220px]"
                    aria-label={t('ai.settings.defaultModel', { defaultValue: '默认分析模型' })}
                  >
                    <SelectValue
                      placeholder={t('ai.chat.modelPlaceholder', { defaultValue: '选择模型' })}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {models.map((item) => (
                      <SelectItem key={item.slug} value={item.slug}>
                        {item.displayName || item.slug}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 2. API Key 供应商与模型目录 */}
      <AiProviderSettings />

      {/* 3. 润色提示词与系统提示词 */}
      <AiPromptSettingsCard
        settings={settings}
        isUpdatingSettings={isUpdatingSettings}
        isResettingSkill={isResettingSkill}
        updateSettings={updateSettings}
        resetSkill={resetSkill}
      />
    </div>
  )
}
