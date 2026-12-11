import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App } from 'antd'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type {
  AuthorGroup,
  MultiRepoWeeklyQueryResult,
  ProjectViewMemory,
  RepositoryBranchOverride,
  RepositoryUpdate,
  TimeRangeState,
  WeeklyViewMemory,
  WorkbenchState
} from '@shared/models'

export const workbenchKey = ['workbench'] as const
export const weeklyActivityKey = (
  timeRange: TimeRangeState,
  includeMerge?: boolean,
  branchOverride?: RepositoryBranchOverride,
  repoId?: string
) =>
  [
    'weekly-activity',
    timeRange,
    includeMerge,
    branchOverride?.repoId,
    branchOverride?.branch,
    repoId
  ] as const

function localizeMainProcessError(
  error: Error,
  fallback: string,
  language: string,
  t: TFunction
): string {
  const knownErrors: Array<[string, string]> = [
    ['不是有效的 Git 仓库', 'errors.NOT_GIT'],
    ['仓库路径不存在', 'errors.PATH_MISSING'],
    ['系统 Git', 'errors.NO_GIT_BINARY'],
    ['已在工作台中', 'errors.DUPLICATE'],
    ['已在列表中', 'errors.DUPLICATE'],
    ['时间范围', 'errors.INVALID_RANGE']
  ]
  const matched = knownErrors.find(([text]) => error.message.includes(text))

  if (matched) return t(matched[1])
  return language.startsWith('zh') && error.message ? error.message : fallback
}

export function useWorkbench(): {
  state: WorkbenchState | undefined
  error: Error | null
  isLoading: boolean
  addRepository: () => void
  removeRepository: (id: string) => void
  updateRepo: (id: string, partial: RepositoryUpdate) => Promise<void>
  saveProjectView: (id: string, memory: ProjectViewMemory) => Promise<void>
  saveWeeklyView: (memory: WeeklyViewMemory) => Promise<void>
  updateAuthorGroups: (groups: AuthorGroup[]) => Promise<void>
  updatePreferences: (includeMerge: boolean) => Promise<void>
  checkRepoStatus: (id: string) => Promise<void>
  checkingRepoId: string | null
  adding: boolean
  updating: boolean
} {
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const { t, i18n } = useTranslation()

  const query = useQuery({
    queryKey: workbenchKey,
    queryFn: () => window.api.getWorkbench()
  })

  const syncState = (state: WorkbenchState): void => {
    queryClient.setQueryData(workbenchKey, state)
    void queryClient.invalidateQueries({ queryKey: ['weekly-activity'] })
  }

  const addMutation = useMutation({
    mutationFn: () => window.api.addRepository(),
    onSuccess: (result) => {
      if (result.canceled) return
      syncState(result.state)
      message.success(t('workbench.addSuccess'))
    },
    onError: (error: Error) => {
      message.error(
        localizeMainProcessError(error, t('workbench.addFailed'), i18n.resolvedLanguage ?? '', t)
      )
    }
  })

  const removeMutation = useMutation({
    mutationFn: (id: string) => window.api.removeRepository(id),
    onSuccess: (state) => {
      syncState(state)
      message.success(t('workbench.removeSuccess'))
    },
    onError: (error: Error) => {
      message.error(
        localizeMainProcessError(error, t('workbench.removeFailed'), i18n.resolvedLanguage ?? '', t)
      )
    }
  })

  const updateRepoMutation = useMutation({
    mutationFn: ({ id, partial }: { id: string; partial: RepositoryUpdate }) =>
      window.api.updateRepo(id, partial),
    onSuccess: syncState,
    onError: (error: Error) => {
      message.error(error.message)
    }
  })

  const projectViewMutation = useMutation({
    mutationFn: ({ id, memory }: { id: string; memory: ProjectViewMemory }) =>
      window.api.updateProjectView(id, memory),
    onSuccess: (state) => queryClient.setQueryData(workbenchKey, state),
    onError: (error: Error) => message.error(error.message)
  })

  const weeklyViewMutation = useMutation({
    mutationFn: (memory: WeeklyViewMemory) => window.api.updateWeeklyView(memory),
    onSuccess: (state) => queryClient.setQueryData(workbenchKey, state),
    onError: (error: Error) => message.error(error.message)
  })

  const updateAuthorGroupsMutation = useMutation({
    mutationFn: (groups: AuthorGroup[]) => window.api.updateAuthorGroups(groups),
    onSuccess: (state) => queryClient.setQueryData(workbenchKey, state),
    onError: (error: Error) => {
      message.error(error.message)
    }
  })

  const updatePreferencesMutation = useMutation({
    mutationFn: (includeMerge: boolean) => window.api.updatePreferences(includeMerge),
    onSuccess: syncState,
    onError: (error: Error) => {
      message.error(error.message)
    }
  })

  const checkRepoStatusMutation = useMutation({
    mutationFn: (id: string) => window.api.checkRepoStatus(id),
    onSuccess: async (diag) => {
      await query.refetch()
      if (diag.status === 'available') {
        message.success(t('settings.repoAvailable', { defaultValue: '仓库正常可用' }))
      } else if (diag.status === 'empty') {
        message.info(t('settings.repoEmpty', { defaultValue: '空 Git 仓库（尚无提交）' }))
      } else {
        message.warning(diag.error || t('settings.repoUnavailable', { defaultValue: '仓库不可用' }))
      }
    },
    onError: (error: Error) => {
      message.error(error.message || t('settings.checkFailed', { defaultValue: '检测失败' }))
    }
  })

  return {
    state: query.data,
    error: query.error as Error | null,
    isLoading: query.isLoading,
    addRepository: () => addMutation.mutate(),
    removeRepository: (id: string) => removeMutation.mutate(id),
    updateRepo: async (id: string, partial: RepositoryUpdate) => {
      await updateRepoMutation.mutateAsync({ id, partial })
    },
    saveProjectView: async (id: string, memory: ProjectViewMemory) => {
      await projectViewMutation.mutateAsync({ id, memory })
    },
    saveWeeklyView: async (memory: WeeklyViewMemory) => {
      await weeklyViewMutation.mutateAsync(memory)
    },
    updateAuthorGroups: async (groups: AuthorGroup[]) => {
      await updateAuthorGroupsMutation.mutateAsync(groups)
    },
    updatePreferences: async (includeMerge: boolean) => {
      await updatePreferencesMutation.mutateAsync(includeMerge)
    },
    checkRepoStatus: async (id: string) => {
      await checkRepoStatusMutation.mutateAsync(id).catch(() => undefined)
    },
    checkingRepoId: checkRepoStatusMutation.isPending
      ? (checkRepoStatusMutation.variables ?? null)
      : null,
    adding: addMutation.isPending,
    updating: updateRepoMutation.isPending || updateAuthorGroupsMutation.isPending
  }
}

export function useWeeklyActivity(
  timeRange: TimeRangeState,
  overrideIncludeMerge?: boolean,
  branchOverride?: RepositoryBranchOverride,
  repoId?: string,
  enabled = true
): {
  data: MultiRepoWeeklyQueryResult | undefined
  isFetching: boolean
  isLoading: boolean
  refetch: () => void
  error: Error | null
} {
  const query = useQuery({
    queryKey: weeklyActivityKey(timeRange, overrideIncludeMerge, branchOverride, repoId),
    queryFn: () =>
      window.api.queryWeeklyActivity(timeRange, overrideIncludeMerge, branchOverride, repoId),
    staleTime: 5000,
    enabled
  })

  return {
    data: query.data,
    isFetching: query.isFetching,
    isLoading: query.isLoading,
    refetch: () => {
      void query.refetch()
    },
    error: query.error as Error | null
  }
}

export function useGitStatus(): {
  status: { ok: boolean; version?: string; error?: string } | undefined
  isLoading: boolean
  refetchStatus: () => Promise<unknown>
} {
  const query = useQuery({
    queryKey: ['app-git-status'],
    queryFn: () => window.api.getGitStatus(),
    staleTime: 30000
  })

  return {
    status: query.data,
    isLoading: query.isLoading,
    refetchStatus: () => query.refetch()
  }
}
