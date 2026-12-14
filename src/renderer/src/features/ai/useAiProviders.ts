import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import type {
  AiCatalogModel,
  AiCatalogProvider,
  AiCatalogSnapshot,
  AiConfiguredProvider,
  AiProviderModelsRequest,
  AiProviderModelsResult,
  AiProviderSaveInput
} from '@shared/ai-providers'
import { aiSettingsKey } from './useAiWorkbench'

export const aiProviderCatalogKey = ['ai-provider-catalog'] as const
export const aiConfiguredProvidersKey = ['ai-configured-providers'] as const

const EMPTY_CATALOG_SNAPSHOT: AiCatalogSnapshot = {
  source: 'seed',
  providerCount: 0,
  providers: []
}

const EMPTY_MODELS_RESULT: AiProviderModelsResult = {
  models: [],
  source: 'catalog'
}

export function aiProviderModelsKey(request: AiProviderModelsRequest | null): readonly unknown[] {
  if (!request) return ['ai-provider-models', null]
  return [
    'ai-provider-models',
    request.providerId ?? null,
    request.protocol ?? null,
    request.baseUrl ?? null,
    request.catalogId ?? null,
    Boolean(request.apiKey)
  ]
}

function getWindowApi(): Window['api'] | undefined {
  return typeof window !== 'undefined' ? window.api : undefined
}

export interface UseAiProviderCatalogResult {
  catalog: AiCatalogSnapshot
  providers: AiCatalogProvider[]
  isLoading: boolean
  isRefreshing: boolean
  refreshCatalog: () => Promise<AiCatalogSnapshot>
}

export function useAiProviderCatalog(): UseAiProviderCatalogResult {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  const catalogQuery = useQuery({
    queryKey: aiProviderCatalogKey,
    queryFn: async (): Promise<AiCatalogSnapshot> => {
      const api = getWindowApi()
      if (typeof api?.aiGetProviderCatalog !== 'function') {
        return EMPTY_CATALOG_SNAPSHOT
      }
      return api.aiGetProviderCatalog()
    },
    staleTime: 5 * 60_000,
    retry: false
  })

  const refreshMutation = useMutation({
    mutationFn: async (): Promise<AiCatalogSnapshot> => {
      const api = getWindowApi()
      if (typeof api?.aiGetProviderCatalog !== 'function') {
        return EMPTY_CATALOG_SNAPSHOT
      }
      return api.aiGetProviderCatalog({ forceRefresh: true })
    },
    onSuccess: (snapshot) => {
      queryClient.setQueryData(aiProviderCatalogKey, snapshot)
      if (snapshot.source === 'remote') {
        toast.success(
          t('ai.providers.catalogRefreshSuccess', {
            count: snapshot.providerCount,
            defaultValue: `已刷新模型目录（共 ${snapshot.providerCount} 个供应商）`
          })
        )
      } else {
        toast.info(
          t('ai.providers.catalogRefreshFallback', {
            defaultValue: '未能连接远端目录，当前使用本地缓存或内置种子'
          })
        )
      }
    },
    onError: (error: Error) => {
      toast.error(
        error.message ||
          t('ai.providers.catalogRefreshFailed', { defaultValue: '刷新模型目录失败，请稍后重试' })
      )
    }
  })

  const catalog = catalogQuery.data ?? EMPTY_CATALOG_SNAPSHOT

  return {
    catalog,
    providers: catalog.providers,
    isLoading: catalogQuery.isLoading,
    isRefreshing: refreshMutation.isPending,
    refreshCatalog: () => refreshMutation.mutateAsync()
  }
}

export interface UseAiConfiguredProvidersResult {
  providers: AiConfiguredProvider[]
  enabledProviders: AiConfiguredProvider[]
  isLoading: boolean
  isSaving: boolean
  isDeleting: boolean
  saveProvider: (input: AiProviderSaveInput) => Promise<AiConfiguredProvider>
  deleteProvider: (providerId: string) => Promise<AiConfiguredProvider[]>
}

export function useAiConfiguredProviders(): UseAiConfiguredProvidersResult {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  const providersQuery = useQuery({
    queryKey: aiConfiguredProvidersKey,
    queryFn: async (): Promise<AiConfiguredProvider[]> => {
      const api = getWindowApi()
      if (typeof api?.aiListConfiguredProviders !== 'function') {
        return []
      }
      return api.aiListConfiguredProviders()
    },
    staleTime: 30_000
  })

  const saveMutation = useMutation({
    mutationFn: async (input: AiProviderSaveInput): Promise<AiConfiguredProvider> => {
      const api = getWindowApi()
      if (typeof api?.aiSaveConfiguredProvider !== 'function') {
        throw new Error(t('ai.providers.apiUnavailable', { defaultValue: '供应商配置接口不可用' }))
      }
      return api.aiSaveConfiguredProvider(input)
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: aiConfiguredProvidersKey })
      void queryClient.invalidateQueries({ queryKey: aiSettingsKey })
      void queryClient.invalidateQueries({ queryKey: ['ai-provider-models', saved.id] })
      toast.success(
        t('ai.providers.saveSuccess', {
          name: saved.name,
          defaultValue: `已保存供应商“${saved.name}”`
        })
      )
    },
    onError: (error: Error) => {
      toast.error(
        error.message || t('ai.providers.saveFailed', { defaultValue: '保存供应商配置失败' })
      )
    }
  })

  const deleteMutation = useMutation({
    mutationFn: async (providerId: string): Promise<AiConfiguredProvider[]> => {
      const api = getWindowApi()
      if (typeof api?.aiDeleteConfiguredProvider !== 'function') {
        throw new Error(t('ai.providers.apiUnavailable', { defaultValue: '供应商配置接口不可用' }))
      }
      return api.aiDeleteConfiguredProvider(providerId)
    },
    onSuccess: (remaining, providerId) => {
      queryClient.setQueryData(aiConfiguredProvidersKey, remaining)
      void queryClient.invalidateQueries({ queryKey: aiConfiguredProvidersKey })
      void queryClient.invalidateQueries({ queryKey: aiSettingsKey })
      queryClient.removeQueries({ queryKey: ['ai-provider-models', providerId] })
      toast.success(t('ai.providers.deleteSuccess', { defaultValue: '已删除供应商配置' }))
    },
    onError: (error: Error) => {
      toast.error(
        error.message || t('ai.providers.deleteFailed', { defaultValue: '删除供应商配置失败' })
      )
    }
  })

  const providers = useMemo(() => providersQuery.data ?? [], [providersQuery.data])
  const enabledProviders = useMemo(() => providers.filter((item) => item.enabled), [providers])

  return {
    providers,
    enabledProviders,
    isLoading: providersQuery.isLoading,
    isSaving: saveMutation.isPending,
    isDeleting: deleteMutation.isPending,
    saveProvider: (input) => saveMutation.mutateAsync(input),
    deleteProvider: (providerId) => deleteMutation.mutateAsync(providerId)
  }
}

export interface UseAiProviderModelsResult {
  result: AiProviderModelsResult
  models: AiCatalogModel[]
  source: AiProviderModelsResult['source']
  warning?: string
  isLoading: boolean
  isFetching: boolean
  refetch: () => Promise<unknown>
}

export function useAiProviderModels(
  request: AiProviderModelsRequest | null,
  enabled = true
): UseAiProviderModelsResult {
  const api = getWindowApi()
  const canQuery = Boolean(enabled && request && typeof api?.aiListProviderModels === 'function')

  const query = useQuery({
    queryKey: aiProviderModelsKey(request),
    queryFn: async (): Promise<AiProviderModelsResult> => {
      if (!request || typeof api?.aiListProviderModels !== 'function') {
        return EMPTY_MODELS_RESULT
      }
      return api.aiListProviderModels(request)
    },
    enabled: canQuery,
    staleTime: 60_000,
    retry: false
  })

  const result = query.data ?? EMPTY_MODELS_RESULT

  return {
    result,
    models: result.models,
    source: result.source,
    warning: result.warning,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    refetch: () => query.refetch()
  }
}
