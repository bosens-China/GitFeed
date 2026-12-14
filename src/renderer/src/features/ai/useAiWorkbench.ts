import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import {
  CHATGPT_USAGE_SETTINGS_URL,
  type AiAuthState,
  type AiModelOption,
  type AiSettings,
  type AiSettingsUpdate,
  type AiSignInResult
} from '@shared/ai'

export const aiAuthStateKey = ['ai-auth-state'] as const
export const aiSettingsKey = ['ai-settings'] as const
export const aiModelsKey = ['ai-models'] as const

export interface UseAiWorkbenchResult {
  authState: AiAuthState | undefined
  settings: AiSettings | undefined
  models: AiModelOption[]
  isLoadingAuth: boolean
  isLoadingSettings: boolean
  isLoadingModels: boolean
  isSigningIn: boolean
  isSigningOut: boolean
  isUpdatingSettings: boolean
  isResettingSkill: boolean
  signIn: () => Promise<AiSignInResult>
  signOut: () => Promise<AiAuthState>
  updateSettings: (update: AiSettingsUpdate, options?: { silent?: boolean }) => Promise<AiSettings>
  resetSkill: () => Promise<AiSettings>
  openUsageSettings: () => Promise<void>
  refetchModels: () => Promise<unknown>
}

export function useAiWorkbench(): UseAiWorkbenchResult {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  const authQuery = useQuery({
    queryKey: aiAuthStateKey,
    queryFn: () => window.api.aiGetAuthState(),
    staleTime: 10_000
  })

  const settingsQuery = useQuery({
    queryKey: aiSettingsKey,
    queryFn: () => window.api.aiGetSettings(),
    staleTime: 30_000
  })

  const canFetchModels =
    authQuery.data?.status === 'signed_in' && Boolean(authQuery.data.planUsageGranted)

  const modelsQuery = useQuery({
    queryKey: aiModelsKey,
    queryFn: () => window.api.aiListModels(),
    enabled: canFetchModels,
    staleTime: 60_000,
    retry: false
  })

  const signInMutation = useMutation({
    mutationFn: () => window.api.aiSignIn(),
    onSuccess: (result) => {
      queryClient.setQueryData(aiAuthStateKey, result.authState)
      void queryClient.invalidateQueries({ queryKey: aiSettingsKey })
      if (result.ok && result.authState.planUsageGranted) {
        void queryClient.invalidateQueries({ queryKey: aiModelsKey })
        toast.success(t('ai.auth.signInSuccess', { defaultValue: '已登录 ChatGPT' }))
      } else if (result.errorCode && result.errorCode !== 'auth_cancelled') {
        toast.error(
          result.errorMessage || t('ai.auth.signInFailed', { defaultValue: '登录失败，请稍后重试' })
        )
      }
    },
    onError: (error: Error) => {
      toast.error(
        error.message || t('ai.auth.signInFailed', { defaultValue: '登录失败，请稍后重试' })
      )
    }
  })

  const signOutMutation = useMutation({
    mutationFn: () => window.api.aiSignOut(),
    onSuccess: (nextAuthState) => {
      queryClient.setQueryData(aiAuthStateKey, nextAuthState)
      queryClient.removeQueries({ queryKey: aiModelsKey })
      toast.success(t('ai.auth.signOutSuccess', { defaultValue: '已退出 ChatGPT 登录' }))
    },
    onError: (error: Error) => {
      toast.error(
        error.message || t('ai.auth.signOutFailed', { defaultValue: '退出登录失败，请稍后重试' })
      )
    }
  })

  const updateSettingsMutation = useMutation({
    mutationFn: ({ update }: { update: AiSettingsUpdate; silent?: boolean }) =>
      window.api.aiUpdateSettings(update),
    onSuccess: (nextSettings, variables) => {
      queryClient.setQueryData(aiSettingsKey, nextSettings)
      if (variables.update.hasSeenPlanNotice !== undefined) {
        queryClient.setQueryData<AiAuthState | undefined>(aiAuthStateKey, (prev) =>
          prev ? { ...prev, hasSeenPlanNotice: nextSettings.hasSeenPlanNotice } : prev
        )
      }
      if (!variables.silent) {
        toast.success(
          variables.update.systemPrompt === null
            ? t('ai.settings.systemPromptResetSuccess', { defaultValue: '已恢复默认系统提示词' })
            : t('ai.settings.saved', { defaultValue: 'AI 设置已保存' })
        )
      }
    },
    onError: (error: Error) => {
      toast.error(
        error.message || t('ai.settings.saveFailed', { defaultValue: '保存 AI 设置失败' })
      )
    }
  })

  const resetSkillMutation = useMutation({
    mutationFn: () => window.api.aiResetSkill(),
    onSuccess: (nextSettings) => {
      queryClient.setQueryData(aiSettingsKey, nextSettings)
      toast.success(t('ai.settings.skillResetSuccess', { defaultValue: '已恢复默认润色提示词' }))
    },
    onError: (error: Error) => {
      toast.error(
        error.message ||
          t('ai.settings.skillResetFailed', { defaultValue: '恢复默认润色提示词失败' })
      )
    }
  })

  const openUsageSettings = async (): Promise<void> => {
    try {
      await window.api.openExternal(CHATGPT_USAGE_SETTINGS_URL)
    } catch {
      toast.error(
        t('ai.auth.openUsageFailed', {
          defaultValue: '无法打开浏览器，请手动访问 ChatGPT 用量设置'
        })
      )
    }
  }

  return {
    authState: authQuery.data,
    settings: settingsQuery.data,
    models: modelsQuery.data ?? [],
    isLoadingAuth: authQuery.isLoading,
    isLoadingSettings: settingsQuery.isLoading,
    isLoadingModels: modelsQuery.isFetching,
    isSigningIn: signInMutation.isPending,
    isSigningOut: signOutMutation.isPending,
    isUpdatingSettings: updateSettingsMutation.isPending,
    isResettingSkill: resetSkillMutation.isPending,
    signIn: () => signInMutation.mutateAsync(),
    signOut: () => signOutMutation.mutateAsync(),
    updateSettings: (update, options) =>
      updateSettingsMutation.mutateAsync({ update, silent: options?.silent }),
    resetSkill: () => resetSkillMutation.mutateAsync(),
    openUsageSettings,
    refetchModels: () => modelsQuery.refetch()
  }
}
