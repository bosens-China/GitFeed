import { useMemo, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Sparkles,
  Wrench
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type {
  AiCatalogModel,
  AiCatalogProvider,
  AiConfiguredProvider,
  AiProviderModelsResult,
  AiProviderProtocol,
  AiProviderSaveInput
} from '@shared/ai-providers'
import { Alert, AlertTitle } from '@renderer/components/ui/alert'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Checkbox } from '@renderer/components/ui/checkbox'
import { Combobox } from '@renderer/components/ui/combobox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import { Switch } from '@renderer/components/ui/switch'
import { cn } from '@renderer/components/ui/utils'
import { AiModelOptionLabel } from './AiAuthWidgets'
import {
  buildProtocolSelectOptions,
  buildProviderSaveInput,
  filterProviderModels,
  getProtocolMeta,
  getProviderMonogram,
  isKeyOptionalProvider,
  isValidHttpUrl,
  resolveInitialProviderModel
} from './chatHelpers'

export interface AiProviderEditorModalProps {
  open: boolean
  editingProvider: AiConfiguredProvider | null
  initialCatalogProvider?: AiCatalogProvider | null
  catalogProviders: AiCatalogProvider[]
  saving?: boolean
  onCancel: () => void
  onSave: (input: AiProviderSaveInput) => Promise<unknown>
}

export function AiProviderEditorModal({
  open,
  editingProvider,
  initialCatalogProvider = null,
  catalogProviders,
  saving = false,
  onCancel,
  onSave
}: AiProviderEditorModalProps): React.JSX.Element {
  const { t } = useTranslation()
  const initialPreset = editingProvider ? null : initialCatalogProvider

  const [catalogId, setCatalogId] = useState<string | undefined>(
    () => editingProvider?.catalogId ?? initialPreset?.id
  )
  const [isCustom, setIsCustom] = useState<boolean>(() =>
    editingProvider ? Boolean(editingProvider.isCustom) : !initialPreset
  )
  const [name, setName] = useState<string>(() => editingProvider?.name ?? initialPreset?.name ?? '')
  const [protocol, setProtocol] = useState<AiProviderProtocol>(
    () => editingProvider?.protocol ?? initialPreset?.protocol ?? 'openai-compatible'
  )
  const [baseUrl, setBaseUrl] = useState<string>(
    () => editingProvider?.baseUrl ?? initialPreset?.defaultBaseUrl ?? ''
  )
  const [apiKey, setApiKey] = useState<string>('')
  const [showApiKey, setShowApiKey] = useState<boolean>(false)
  const [defaultModel, setDefaultModel] = useState<string>(
    () => editingProvider?.defaultModel ?? resolveInitialProviderModel(initialPreset)
  )
  const [enabled, setEnabled] = useState<boolean>(() => editingProvider?.enabled ?? true)
  const [toolCallOnly, setToolCallOnly] = useState<boolean>(true)
  const [liveResult, setLiveResult] = useState<AiProviderModelsResult | null>(null)
  const [isPullingModels, setIsPullingModels] = useState<boolean>(false)
  const [pullError, setPullError] = useState<string | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  const featuredProviders = useMemo(
    () => catalogProviders.filter((p) => p.featured),
    [catalogProviders]
  )
  const activeCatalog = useMemo(() => {
    const id = catalogId ?? editingProvider?.catalogId
    return id ? (catalogProviders.find((p) => p.id === id) ?? null) : null
  }, [catalogId, catalogProviders, editingProvider?.catalogId])

  const requiresApiKey = !isKeyOptionalProvider(protocol, baseUrl, activeCatalog)
  const baseModels: AiCatalogModel[] = useMemo(
    () => liveResult?.models ?? activeCatalog?.models ?? [],
    [activeCatalog?.models, liveResult]
  )
  const visibleModels = useMemo(
    () => filterProviderModels(baseModels, toolCallOnly),
    [baseModels, toolCallOnly]
  )

  const applyCatalogSelection = (provider: AiCatalogProvider | null): void => {
    setCatalogId(provider?.id)
    setIsCustom(!provider)
    setName(provider?.name ?? '')
    setProtocol(provider?.protocol ?? 'openai-compatible')
    setBaseUrl(provider?.defaultBaseUrl ?? '')
    setDefaultModel(resolveInitialProviderModel(provider))
    setLiveResult(null)
    setPullError(null)
    setValidationError(null)
  }

  const handlePullLiveModels = async (): Promise<void> => {
    const trimmedUrl = baseUrl.trim()
    if (!isValidHttpUrl(trimmedUrl)) {
      setPullError(
        t('ai.providers.invalidBaseUrl', {
          defaultValue: '请先输入有效的 http:// 或 https:// 接口地址'
        })
      )
      return
    }
    if (typeof window === 'undefined' || typeof window.api?.aiListProviderModels !== 'function')
      return

    setIsPullingModels(true)
    setPullError(null)
    try {
      const trimmedKey = apiKey.trim()
      const result = await window.api.aiListProviderModels({
        ...(editingProvider ? { providerId: editingProvider.id } : {}),
        protocol,
        baseUrl: trimmedUrl,
        ...(trimmedKey ? { apiKey: trimmedKey } : {}),
        ...(catalogId ? { catalogId } : {})
      })
      setLiveResult(result)
      if (!defaultModel.trim() && result.models.length > 0) {
        setDefaultModel((result.models.find((m) => m.toolCall) ?? result.models[0]).id)
      }
    } catch (error) {
      setPullError(
        error instanceof Error
          ? error.message
          : t('ai.providers.pullModelsFailed', { defaultValue: '实时拉取模型失败，请检查配置' })
      )
    } finally {
      setIsPullingModels(false)
    }
  }

  const handleSubmit = async (): Promise<void> => {
    if (!name.trim()) {
      return setValidationError(
        t('ai.providers.nameRequired', { defaultValue: '请输入供应商显示名称' })
      )
    }
    if (!isValidHttpUrl(baseUrl)) {
      return setValidationError(
        t('ai.providers.invalidBaseUrl', {
          defaultValue: '请输入有效的 http:// 或 https:// 接口地址'
        })
      )
    }
    setValidationError(null)
    await onSave(
      buildProviderSaveInput({
        editingProvider,
        catalogId,
        name,
        protocol,
        baseUrl,
        apiKey,
        defaultModel,
        enabled,
        isCustom
      })
    )
  }

  const protocolOptions = useMemo(() => buildProtocolSelectOptions(t), [t])
  const catalogOptions = useMemo(
    () =>
      catalogProviders.map((provider) => {
        const meta = getProtocolMeta(provider.protocol)
        return {
          value: provider.id,
          searchText: `${provider.name} ${provider.id} ${provider.defaultBaseUrl}`,
          label: `${provider.name} · ${t(meta.labelKey, { defaultValue: meta.defaultLabel })}`
        }
      }),
    [catalogProviders, t]
  )
  const modelOptions = useMemo(
    () =>
      visibleModels.map((model) => ({
        value: model.id,
        searchText: `${model.id} ${model.name}`,
        label: <AiModelOptionLabel model={model} />
      })),
    [visibleModels]
  )

  const apiKeyPlaceholder = editingProvider?.hasApiKey
    ? t('ai.providers.apiKeyKeepPlaceholder', {
        hint: editingProvider.apiKeyHint ?? '****',
        defaultValue: `已保存密钥（${editingProvider.apiKeyHint ?? '****'}），留空则保持不变`
      })
    : requiresApiKey
      ? t('ai.providers.apiKeyPlaceholder', { defaultValue: '请输入 API Key（本地加密存储）' })
      : t('ai.providers.apiKeyOptionalPlaceholder', { defaultValue: '可选，如无需鉴权请留空' })

  const nameLabel = t('ai.providers.fieldName', { defaultValue: '供应商名称' })
  const protocolLabel = t('ai.providers.fieldProtocol', { defaultValue: '接口协议' })
  const baseUrlLabel = t('ai.providers.fieldBaseUrl', { defaultValue: '接口地址（Base URL）' })
  const apiKeyLabel = t('ai.providers.fieldApiKey', { defaultValue: 'API Key' })
  const defaultModelLabel = t('ai.providers.fieldDefaultModel', { defaultValue: '默认分析模型' })

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onCancel() : undefined)}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[88vh] overflow-y-auto sm:max-w-[620px]"
      >
        <DialogHeader>
          <DialogTitle>
            {editingProvider
              ? t('ai.providers.editModalTitle', {
                  name: editingProvider.name,
                  defaultValue: `编辑供应商：${editingProvider.name}`
                })
              : t('ai.providers.addModalTitle', { defaultValue: '添加 API Key 供应商' })}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          {!editingProvider && (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  {t('ai.providers.featuredTitle', { defaultValue: '热门供应商快速填充' })}
                </span>
                <Button
                  size="xs"
                  variant={isCustom ? 'default' : 'outline'}
                  onClick={() => applyCatalogSelection(null)}
                >
                  {t('ai.providers.customProvider', { defaultValue: '自定义供应商' })}
                </Button>
              </div>
              {featuredProviders.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {featuredProviders.map((provider) => (
                    <Button
                      key={provider.id}
                      size="xs"
                      variant={!isCustom && catalogId === provider.id ? 'default' : 'outline'}
                      onClick={() => applyCatalogSelection(provider)}
                    >
                      <span className="font-mono text-[10px] opacity-75">
                        {getProviderMonogram(provider.name)}
                      </span>
                      {provider.name}
                    </Button>
                  ))}
                </div>
              )}
              <Combobox
                size="sm"
                allowClear
                data-testid="catalog-provider-combobox"
                aria-label={t('ai.providers.searchCatalogLabel', {
                  defaultValue: '搜索全部目录供应商'
                })}
                placeholder={t('ai.providers.searchCatalogPlaceholder', {
                  count: catalogProviders.length,
                  defaultValue: `搜索全部 ${catalogProviders.length} 个目录供应商（名称 / ID / 地址）……`
                })}
                value={isCustom ? '' : (catalogId ?? '')}
                options={catalogOptions}
                onChange={(selectedId) =>
                  applyCatalogSelection(
                    selectedId
                      ? (catalogProviders.find((item) => item.id === selectedId) ?? null)
                      : null
                  )
                }
              />
            </div>
          )}

          {validationError && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>{validationError}</AlertTitle>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-foreground">{nameLabel}</label>
              <Input
                inputSize="sm"
                aria-label={nameLabel}
                placeholder={t('ai.providers.fieldNamePlaceholder', {
                  defaultValue: '例如：DeepSeek、阿里云百炼'
                })}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-foreground">{protocolLabel}</label>
              <Select
                value={protocol}
                onValueChange={(value) => {
                  setProtocol(value as AiProviderProtocol)
                  setLiveResult(null)
                }}
              >
                <SelectTrigger size="sm" aria-label={protocolLabel}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {protocolOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-foreground">{baseUrlLabel}</label>
            <Input
              inputSize="sm"
              aria-label={baseUrlLabel}
              className="font-mono text-xs"
              placeholder="https://api.openai.com/v1"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
            <span className="text-[11px] text-muted-foreground">
              {t('ai.providers.fieldBaseUrlHint', {
                defaultValue: '支持修改为中转代理、镜像站或本地网关地址（如 Ollama / One-API）。'
              })}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1 text-xs font-medium text-foreground">
                <KeyRound className="size-3" />
                <span>{apiKeyLabel}</span>
              </label>
              {!requiresApiKey && (
                <span className="text-[11px] text-muted-foreground">
                  {t('ai.providers.apiKeyOptional', {
                    defaultValue: '本地服务通常无需密钥，可留空'
                  })}
                </span>
              )}
            </div>
            <div className="relative flex items-center">
              <Input
                inputSize="sm"
                type={showApiKey ? 'text' : 'password'}
                aria-label={apiKeyLabel}
                autoComplete="off"
                className="pr-8"
                value={apiKey}
                placeholder={apiKeyPlaceholder}
                onChange={(e) => setApiKey(e.target.value)}
              />
              <button
                type="button"
                aria-label={
                  showApiKey
                    ? t('ai.providers.hideApiKey', { defaultValue: '隐藏密钥' })
                    : t('ai.providers.showApiKey', { defaultValue: '显示密钥' })
                }
                onClick={() => setShowApiKey((prev) => !prev)}
                className="absolute right-2 inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground"
              >
                {showApiKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-primary" />
                <span className="text-xs font-medium text-foreground">{defaultModelLabel}</span>
                {liveResult && (
                  <Badge variant="success" className="px-1.5 py-0 text-[10px]">
                    {liveResult.source === 'catalog'
                      ? t('ai.providers.modelsSourceCatalog', { defaultValue: '目录回退' })
                      : t('ai.providers.modelsSourceLive', { defaultValue: '实时拉取' })}
                    {` (${visibleModels.length}/${baseModels.length})`}
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-foreground select-none">
                  <Checkbox
                    checked={toolCallOnly}
                    onCheckedChange={(checked) => setToolCallOnly(checked === true)}
                  />
                  <span className="inline-flex items-center gap-1">
                    <Wrench className="size-3 text-muted-foreground" />
                    {t('ai.providers.toolCallOnly', { defaultValue: '仅看支持工具调用' })}
                  </span>
                </label>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={isPullingModels}
                  onClick={() => void handlePullLiveModels()}
                >
                  <RefreshCw className={cn('size-3', isPullingModels && 'animate-spin')} />
                  {t('ai.providers.pullLiveModels', { defaultValue: '实时拉取模型' })}
                </Button>
              </div>
            </div>
            <Combobox
              freeSolo
              size="sm"
              data-testid="default-model-combobox"
              aria-label={defaultModelLabel}
              value={defaultModel}
              options={modelOptions}
              placeholder={t('ai.providers.modelInputPlaceholder', {
                defaultValue: '选择模型，或直接输入任意新发布模型 ID'
              })}
              onChange={setDefaultModel}
            />
            {pullError && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>{pullError}</AlertTitle>
              </Alert>
            )}
            {liveResult?.warning && (
              <Alert variant="warning">
                <AlertTriangle />
                <AlertTitle>{liveResult.warning}</AlertTitle>
              </Alert>
            )}
            <span className="text-[11px] text-muted-foreground">
              {t('ai.providers.modelInputHint', {
                defaultValue:
                  '支持直接输入任意新发布模型 ID；开启“仅看支持工具调用”便于按需只读查看本地 Diff。'
              })}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 pt-1">
            <div>
              <div className="text-xs font-medium text-foreground">
                {t('ai.providers.fieldEnabled', { defaultValue: '启用此供应商' })}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {t('ai.providers.fieldEnabledDesc', {
                  defaultValue: '启用后可在 AI 对话顶部切换使用。'
                })}
              </div>
            </div>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </div>
        </div>

        <DialogFooter className="pt-2">
          <Button variant="outline" onClick={onCancel}>
            {t('common.cancel', { defaultValue: '取消' })}
          </Button>
          <Button disabled={saving} onClick={() => void handleSubmit()}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {t('common.confirm', { defaultValue: '确定' })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
