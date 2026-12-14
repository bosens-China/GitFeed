import { useMemo, useState } from 'react'
import dayjs from 'dayjs'
import {
  CheckCircle2,
  Database,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  Trash2
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type {
  AiCatalogProvider,
  AiConfiguredProvider,
  AiProviderProtocol,
  AiProviderSaveInput
} from '@shared/ai-providers'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@renderer/components/ui/alert-dialog'
import { Badge, type BadgeProps } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card'
import { Empty } from '@renderer/components/ui/empty'
import { Spinner } from '@renderer/components/ui/spinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { cn } from '@renderer/components/ui/utils'
import { AiProviderEditorModal } from './AiProviderEditorModal'
import { getProtocolMeta, getProviderMonogram, isKeyOptionalProvider } from './chatHelpers'
import { useAiConfiguredProviders, useAiProviderCatalog } from './useAiProviders'
import { useAiWorkbench } from './useAiWorkbench'

function getCatalogSourceBadge(
  source: 'remote' | 'cache' | 'seed',
  t: ReturnType<typeof useTranslation>['t']
): { variant: NonNullable<BadgeProps['variant']>; label: string } {
  if (source === 'remote') {
    return {
      variant: 'success',
      label: t('ai.providers.catalogSourceRemote', { defaultValue: '实时目录' })
    }
  }
  if (source === 'cache') {
    return {
      variant: 'info',
      label: t('ai.providers.catalogSourceCache', { defaultValue: '本地缓存' })
    }
  }
  return {
    variant: 'secondary',
    label: t('ai.providers.catalogSourceSeed', { defaultValue: '内置种子' })
  }
}

function getProtocolBadgeVariant(protocol: AiProviderProtocol): NonNullable<BadgeProps['variant']> {
  if (protocol === 'anthropic') return 'warning'
  if (protocol === 'google') return 'info'
  return 'default'
}

export function AiProviderSettings(): React.JSX.Element {
  const { t } = useTranslation()
  const { settings, isUpdatingSettings, updateSettings } = useAiWorkbench()
  const {
    catalog,
    providers: catalogProviders,
    isRefreshing,
    refreshCatalog
  } = useAiProviderCatalog()
  const {
    providers: configuredProviders,
    isLoading: isLoadingProviders,
    isSaving,
    isDeleting,
    saveProvider,
    deleteProvider
  } = useAiConfiguredProviders()

  const [modalOpen, setModalOpen] = useState(false)
  const [modalSession, setModalSession] = useState(0)
  const [editingProvider, setEditingProvider] = useState<AiConfiguredProvider | null>(null)
  const [initialCatalogProvider, setInitialCatalogProvider] = useState<AiCatalogProvider | null>(
    null
  )

  const featuredProviders = useMemo(
    () => catalogProviders.filter((item) => item.featured).slice(0, 8),
    [catalogProviders]
  )

  const activeProviderId =
    settings?.activeSource?.kind === 'provider' ? settings.activeSource.providerId : null

  const catalogBadge = getCatalogSourceBadge(catalog.source, t)
  const formattedUpdatedAt = catalog.fetchedAt
    ? dayjs(catalog.fetchedAt).format('MM-DD HH:mm')
    : null

  const openAddModal = (preset?: AiCatalogProvider): void => {
    setEditingProvider(null)
    setInitialCatalogProvider(preset ?? null)
    setModalSession((prev) => prev + 1)
    setModalOpen(true)
  }

  const openEditModal = (provider: AiConfiguredProvider): void => {
    setEditingProvider(provider)
    setInitialCatalogProvider(null)
    setModalSession((prev) => prev + 1)
    setModalOpen(true)
  }

  const handleSaveProvider = async (input: AiProviderSaveInput): Promise<void> => {
    const saved = await saveProvider(input)
    setModalOpen(false)
    if (configuredProviders.length === 0 && saved.enabled) {
      await updateSettings(
        { activeSource: { kind: 'provider', providerId: saved.id } },
        { silent: true }
      )
    }
  }

  const handleSetActive = async (providerId: string): Promise<void> => {
    await updateSettings({ activeSource: { kind: 'provider', providerId } })
  }

  const findCatalogMatch = (provider: AiConfiguredProvider): AiCatalogProvider | undefined => {
    if (!provider.catalogId) return undefined
    return catalogProviders.find((item) => item.id === provider.catalogId)
  }

  return (
    <>
      <Card>
        <CardHeader className="flex-wrap border-b border-border/70">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Server className="size-4 text-primary" />
            <span>
              {t('ai.providers.sectionTitle', { defaultValue: 'API Key 供应商与模型目录' })}
            </span>
            <Badge variant={catalogBadge.variant}>{catalogBadge.label}</Badge>
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={isRefreshing}
              onClick={() => void refreshCatalog()}
            >
              <RefreshCw className={cn('size-3.5', isRefreshing && 'animate-spin')} />
              {t('ai.providers.refreshCatalog', { defaultValue: '刷新目录' })}
            </Button>
            <Button size="sm" onClick={() => openAddModal()}>
              <Plus className="size-3.5" />
              {t('ai.providers.addProvider', { defaultValue: '添加供应商' })}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <Database className="size-3.5 text-primary" />
                <span>
                  {t('ai.providers.catalogSummary', {
                    count: catalog.providerCount || catalogProviders.length,
                    defaultValue: `已收录 ${catalog.providerCount || catalogProviders.length} 个主流与开源模型供应商`
                  })}
                </span>
              </div>
              <span>
                {formattedUpdatedAt
                  ? t('ai.providers.catalogUpdatedAt', {
                      time: formattedUpdatedAt,
                      defaultValue: `上次更新：${formattedUpdatedAt}`
                    })
                  : t('ai.providers.catalogNotFetched', { defaultValue: '使用内置目录数据' })}
              </span>
            </div>

            {isLoadingProviders ? (
              <div className="flex items-center justify-center py-8">
                <Spinner />
              </div>
            ) : configuredProviders.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-2 text-center">
                <Empty
                  className="py-4"
                  description={t('ai.providers.emptyDesc', {
                    defaultValue:
                      '尚未配置 API Key 供应商。可接入 OpenAI、Anthropic、Google、DeepSeek、阿里云百炼、Ollama 等任意服务。'
                  })}
                />
                {featuredProviders.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pb-2">
                    {featuredProviders.map((preset) => (
                      <Button
                        key={preset.id}
                        size="xs"
                        variant="outline"
                        onClick={() => openAddModal(preset)}
                      >
                        <span className="font-mono text-[10px] opacity-75">
                          {getProviderMonogram(preset.name)}
                        </span>
                        {preset.name}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {configuredProviders.map((provider) => {
                  const isActive = provider.enabled && activeProviderId === provider.id
                  const protocolMeta = getProtocolMeta(provider.protocol)
                  const catalogMatch = findCatalogMatch(provider)
                  const keyOptional = isKeyOptionalProvider(
                    provider.protocol,
                    provider.baseUrl,
                    catalogMatch
                  )

                  return (
                    <div
                      key={provider.id}
                      className={cn(
                        'flex flex-col gap-3 rounded-lg border p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between',
                        isActive ? 'border-primary/50 bg-primary/5' : 'border-border bg-card'
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 font-mono text-xs font-semibold text-primary">
                          {getProviderMonogram(provider.name)}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-medium text-foreground">
                              {provider.name}
                            </span>
                            <Badge variant={getProtocolBadgeVariant(provider.protocol)}>
                              {t(protocolMeta.labelKey, {
                                defaultValue: protocolMeta.defaultLabel
                              })}
                            </Badge>
                            {isActive && (
                              <Badge variant="success">
                                {t('ai.providers.activeBadge', { defaultValue: '当前使用' })}
                              </Badge>
                            )}
                            {!provider.enabled && (
                              <Badge variant="secondary">
                                {t('ai.providers.disabledBadge', { defaultValue: '已停用' })}
                              </Badge>
                            )}
                          </div>

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="truncate font-mono text-xs text-muted-foreground">
                                {provider.baseUrl}
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>{provider.baseUrl}</TooltipContent>
                          </Tooltip>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <KeyRound className="size-3" />
                              {provider.hasApiKey
                                ? provider.apiKeyHint || '****'
                                : keyOptional
                                  ? t('ai.providers.noApiKeyNeeded', { defaultValue: '无需密钥' })
                                  : t('ai.providers.noApiKeySet', { defaultValue: '未设置密钥' })}
                            </span>
                            {provider.defaultModel && (
                              <span className="font-mono text-xs text-foreground/80">
                                {t('ai.providers.defaultModelInline', {
                                  model: provider.defaultModel,
                                  defaultValue: `默认模型：${provider.defaultModel}`
                                })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {!isActive && (
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={!provider.enabled || isUpdatingSettings}
                            onClick={() => void handleSetActive(provider.id)}
                          >
                            <CheckCircle2 className="size-3.5" />
                            {t('ai.providers.setAsActive', { defaultValue: '设为当前使用' })}
                          </Button>
                        )}
                        <Button size="xs" variant="outline" onClick={() => openEditModal(provider)}>
                          <Pencil className="size-3.5" />
                          {t('ai.providers.editAction', { defaultValue: '编辑' })}
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              size="xs"
                              variant="outline"
                              className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                              {t('ai.providers.deleteAction', { defaultValue: '删除' })}
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>
                                {t('ai.providers.deleteConfirmTitle', {
                                  name: provider.name,
                                  defaultValue: `删除供应商“${provider.name}”？`
                                })}
                              </AlertDialogTitle>
                              <AlertDialogDescription>
                                {t('ai.providers.deleteConfirmDesc', {
                                  defaultValue: '将同时清除本地加密保存的 API Key。'
                                })}
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>
                                {t('common.cancel', { defaultValue: '取消' })}
                              </AlertDialogCancel>
                              <AlertDialogAction
                                disabled={isDeleting}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                onClick={() => void deleteProvider(provider.id)}
                              >
                                {t('common.remove', { defaultValue: '移除' })}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <AiProviderEditorModal
        key={`${editingProvider?.id ?? initialCatalogProvider?.id ?? 'new'}-${modalSession}`}
        open={modalOpen}
        editingProvider={editingProvider}
        initialCatalogProvider={initialCatalogProvider}
        catalogProviders={catalogProviders}
        saving={isSaving}
        onCancel={() => setModalOpen(false)}
        onSave={handleSaveProvider}
      />
    </>
  )
}
