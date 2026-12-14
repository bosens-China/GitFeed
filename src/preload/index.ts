import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels } from '@shared/ipc'
import type {
  AddRepositoryResult,
  AuthorGroup,
  AuthorIdentity,
  CommitDiffResult,
  MultiRepoWeeklyQueryResult,
  ProjectViewMemory,
  RepositoryBranchOverride,
  RepositoryUpdate,
  TimeRangeState,
  WeeklyViewMemory,
  WorkbenchState
} from '@shared/models'
import type { UpdateCheckResult } from '@shared/update'
import type { HolidayStatus, HolidayYearData } from '@shared/holidays'
import type {
  AiAgUiStreamPayload,
  AiAuthState,
  AiModelOption,
  AiRunCancelResult,
  AiRunRequest,
  AiRunStartResult,
  AiSettings,
  AiSettingsUpdate,
  AiSignInResult
} from '@shared/ai'
import type {
  AiCatalogSnapshot,
  AiConfiguredProvider,
  AiProviderCatalogRequest,
  AiProviderModelsRequest,
  AiProviderModelsResult,
  AiProviderSaveInput
} from '@shared/ai-providers'

const api = {
  platform: process.platform,
  getWorkbench: (): Promise<WorkbenchState> => ipcRenderer.invoke(IpcChannels.workbenchGet),
  addRepository: (): Promise<AddRepositoryResult> => ipcRenderer.invoke(IpcChannels.workbenchAdd),
  removeRepository: (id: string): Promise<WorkbenchState> =>
    ipcRenderer.invoke(IpcChannels.workbenchRemove, id),
  setActiveRepository: (id: string | null): Promise<WorkbenchState> =>
    ipcRenderer.invoke(IpcChannels.workbenchSetActive, id),
  updateRepo: (id: string, partial: RepositoryUpdate): Promise<WorkbenchState> =>
    ipcRenderer.invoke(IpcChannels.workbenchUpdateRepo, id, partial),
  updateProjectView: (id: string, memory: ProjectViewMemory): Promise<WorkbenchState> =>
    ipcRenderer.invoke(IpcChannels.workbenchUpdateProjectView, id, memory),
  updateWeeklyView: (memory: WeeklyViewMemory): Promise<WorkbenchState> =>
    ipcRenderer.invoke(IpcChannels.workbenchUpdateWeeklyView, memory),
  updateAuthorGroups: (groups: AuthorGroup[]): Promise<WorkbenchState> =>
    ipcRenderer.invoke(IpcChannels.workbenchUpdateAuthorGroups, groups),
  updatePreferences: (includeMergeDefault: boolean): Promise<WorkbenchState> =>
    ipcRenderer.invoke(IpcChannels.workbenchUpdatePreferences, includeMergeDefault),
  discoverAuthors: (): Promise<AuthorIdentity[]> =>
    ipcRenderer.invoke(IpcChannels.workbenchDiscoverAuthors),
  checkRepoStatus: (id: string) => ipcRenderer.invoke(IpcChannels.repositoryCheckStatus, id),
  getCommitDiff: (id: string, hash: string): Promise<CommitDiffResult> =>
    ipcRenderer.invoke(IpcChannels.repositoryCommitDiff, id, hash),
  queryWeeklyActivity: (
    timeRange: TimeRangeState,
    overrideIncludeMerge?: boolean,
    branchOverride?: RepositoryBranchOverride,
    repoId?: string
  ): Promise<MultiRepoWeeklyQueryResult> =>
    ipcRenderer.invoke(
      IpcChannels.weeklyQueryActivity,
      timeRange,
      overrideIncludeMerge,
      branchOverride,
      repoId
    ),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke(IpcChannels.appGetVersion),
  getGitStatus: (): Promise<{ ok: boolean; version?: string; error?: string }> =>
    ipcRenderer.invoke(IpcChannels.appGetGitStatus),
  checkForUpdates: (): Promise<UpdateCheckResult> =>
    ipcRenderer.invoke(IpcChannels.appCheckForUpdates),
  openExternal: (url: string): Promise<void> =>
    ipcRenderer.invoke(IpcChannels.appOpenExternal, url),
  getHolidayStatus: (): Promise<HolidayStatus> => ipcRenderer.invoke(IpcChannels.holidaysGetStatus),
  getHolidayCalendar: (): Promise<HolidayYearData[]> =>
    ipcRenderer.invoke(IpcChannels.holidaysGetCalendar),
  setHolidayAutoUpdate: (enabled: boolean): Promise<HolidayStatus> =>
    ipcRenderer.invoke(IpcChannels.holidaysSetAutoUpdate, enabled),
  checkHolidayUpdates: (): Promise<HolidayStatus> => ipcRenderer.invoke(IpcChannels.holidaysCheck),
  onHolidayUpdated: (listener: () => void): (() => void) => {
    const wrapped = (): void => {
      listener()
    }
    ipcRenderer.on(IpcChannels.holidaysUpdated, wrapped)
    return () => {
      ipcRenderer.removeListener(IpcChannels.holidaysUpdated, wrapped)
    }
  },
  aiGetAuthState: (): Promise<AiAuthState> => ipcRenderer.invoke(IpcChannels.aiGetAuthState),
  aiSignIn: (): Promise<AiSignInResult> => ipcRenderer.invoke(IpcChannels.aiSignIn),
  aiSignOut: (): Promise<AiAuthState> => ipcRenderer.invoke(IpcChannels.aiSignOut),
  aiListModels: (): Promise<AiModelOption[]> => ipcRenderer.invoke(IpcChannels.aiListModels),
  aiGetSettings: (): Promise<AiSettings> => ipcRenderer.invoke(IpcChannels.aiGetSettings),
  aiUpdateSettings: (update: AiSettingsUpdate): Promise<AiSettings> =>
    ipcRenderer.invoke(IpcChannels.aiUpdateSettings, update),
  aiResetSkill: (): Promise<AiSettings> => ipcRenderer.invoke(IpcChannels.aiResetSkill),
  aiGetProviderCatalog: (options?: AiProviderCatalogRequest): Promise<AiCatalogSnapshot> =>
    ipcRenderer.invoke(IpcChannels.aiGetProviderCatalog, options),
  aiListConfiguredProviders: (): Promise<AiConfiguredProvider[]> =>
    ipcRenderer.invoke(IpcChannels.aiListConfiguredProviders),
  aiSaveConfiguredProvider: (input: AiProviderSaveInput): Promise<AiConfiguredProvider> =>
    ipcRenderer.invoke(IpcChannels.aiSaveConfiguredProvider, input),
  aiDeleteConfiguredProvider: (providerId: string): Promise<AiConfiguredProvider[]> =>
    ipcRenderer.invoke(IpcChannels.aiDeleteConfiguredProvider, providerId),
  aiListProviderModels: (request: AiProviderModelsRequest): Promise<AiProviderModelsResult> =>
    ipcRenderer.invoke(IpcChannels.aiListProviderModels, request),
  aiRunStart: (request: AiRunRequest): Promise<AiRunStartResult> =>
    ipcRenderer.invoke(IpcChannels.aiRunStart, request),
  aiRunCancel: (runId: string): Promise<AiRunCancelResult> =>
    ipcRenderer.invoke(IpcChannels.aiRunCancel, runId),
  onAiAgUiEvent: (listener: (payload: AiAgUiStreamPayload) => void): (() => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, payload: AiAgUiStreamPayload): void => {
      listener(payload)
    }
    ipcRenderer.on(IpcChannels.aiAgUiEvent, wrapped)
    return () => {
      ipcRenderer.removeListener(IpcChannels.aiAgUiEvent, wrapped)
    }
  }
}

export type GitFeedApi = typeof api

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.api = api
}
