import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import {
  AiRunRequestSchema,
  AiSettingsUpdateSchema,
  type AiAgUiStreamPayload,
  type AiAuthState,
  type AiModelOption,
  type AiRunCancelResult,
  type AiRunStartResult,
  type AiSettings,
  type AiSignInResult
} from '@shared/ai'
import {
  AiProviderCatalogRequestSchema,
  AiProviderModelsRequestSchema,
  AiProviderSaveInputSchema,
  DEFAULT_AI_ACTIVE_SOURCE,
  type AiActiveSource,
  type AiCatalogSnapshot,
  type AiConfiguredProvider,
  type AiProviderModelsResult
} from '@shared/ai-providers'
import { IpcChannels, type IpcChannel } from '@shared/ipc'
import { readWorkbenchState } from '../store/workbench'
import { cancelAiRun, registerAiRunController, runAiAnalysis } from './agent'
import { getProviderCatalog } from './catalog'
import { listProviderModels } from './provider-models'
import {
  deleteConfiguredProvider,
  getConfiguredProvider,
  listConfiguredProviders,
  saveConfiguredProvider
} from './provider-store'
import { siwcService } from './siwc'
import { AiServiceError } from './siwc-fetch'
import { readAiSettings, resetAiSkill, updateAiSettings } from './store'

function registerTrustedAiHandler<Args extends unknown[], Result>(
  channel: IpcChannel,
  listener: (event: IpcMainInvokeEvent, ...args: Args) => Result | Promise<Result>
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender)
    if (!ownerWindow || event.senderFrame !== event.sender.mainFrame) {
      throw new Error('拒绝来自非受信任页面的请求')
    }
    return listener(event, ...(args as Args))
  })
}

async function resolveModelForRun(
  source: AiActiveSource,
  requestedModel?: string
): Promise<string> {
  if (source.kind === 'provider') {
    const provider = await getConfiguredProvider(source.providerId)
    if (!provider || !provider.enabled) {
      throw new AiServiceError(
        'provider_not_configured',
        '当前选择的 AI 供应商未配置或已禁用，请在设置中检查。'
      )
    }
    const candidate = requestedModel?.trim() || provider.defaultModel?.trim()
    if (candidate) return candidate

    const discovered = await listProviderModels({ providerId: provider.id })
    const preferred =
      discovered.models.find((item) => item.toolCall)?.id ?? discovered.models[0]?.id
    if (!preferred) {
      throw new AiServiceError('model_unavailable', '请先为该供应商选择或输入可用的模型 ID。')
    }
    return preferred
  }

  const settings = await readAiSettings()
  const candidate = requestedModel?.trim() || settings.selectedModel?.trim()
  if (candidate) return candidate

  const models = await siwcService.listModels()
  const first = models[0]?.slug
  if (!first) {
    throw new AiServiceError('model_unavailable', '未找到可用的 ChatGPT 模型，请稍后重试。')
  }
  await updateAiSettings({ selectedModel: first })
  return first
}

export function registerAiIpcHandlers(): void {
  registerTrustedAiHandler(IpcChannels.aiGetAuthState, async (): Promise<AiAuthState> => {
    return siwcService.getAuthState()
  })

  registerTrustedAiHandler(IpcChannels.aiSignIn, async (): Promise<AiSignInResult> => {
    return siwcService.signIn()
  })

  registerTrustedAiHandler(IpcChannels.aiSignOut, async (): Promise<AiAuthState> => {
    return siwcService.signOut()
  })

  registerTrustedAiHandler(IpcChannels.aiListModels, async (): Promise<AiModelOption[]> => {
    return siwcService.listModels()
  })

  registerTrustedAiHandler(IpcChannels.aiGetSettings, async (): Promise<AiSettings> => {
    return readAiSettings()
  })

  registerTrustedAiHandler(
    IpcChannels.aiUpdateSettings,
    async (_event, rawUpdate: unknown): Promise<AiSettings> => {
      const parsed = AiSettingsUpdateSchema.parse(rawUpdate)
      return updateAiSettings(parsed)
    }
  )

  registerTrustedAiHandler(IpcChannels.aiResetSkill, async (): Promise<AiSettings> => {
    return resetAiSkill()
  })

  registerTrustedAiHandler(
    IpcChannels.aiGetProviderCatalog,
    async (_event, rawOptions: unknown): Promise<AiCatalogSnapshot> => {
      const options =
        rawOptions === undefined ? {} : AiProviderCatalogRequestSchema.parse(rawOptions)
      return getProviderCatalog({ forceRefresh: options.forceRefresh })
    }
  )

  registerTrustedAiHandler(
    IpcChannels.aiListConfiguredProviders,
    async (): Promise<AiConfiguredProvider[]> => {
      return listConfiguredProviders()
    }
  )

  registerTrustedAiHandler(
    IpcChannels.aiSaveConfiguredProvider,
    async (_event, rawInput: unknown): Promise<AiConfiguredProvider> => {
      const input = AiProviderSaveInputSchema.parse(rawInput)
      return saveConfiguredProvider(input)
    }
  )

  registerTrustedAiHandler(
    IpcChannels.aiDeleteConfiguredProvider,
    async (_event, rawProviderId: unknown): Promise<AiConfiguredProvider[]> => {
      if (
        typeof rawProviderId !== 'string' ||
        !rawProviderId.trim() ||
        rawProviderId.length > 128
      ) {
        throw new Error('供应商标识无效')
      }
      return deleteConfiguredProvider(rawProviderId.trim())
    }
  )

  registerTrustedAiHandler(
    IpcChannels.aiListProviderModels,
    async (_event, rawRequest: unknown): Promise<AiProviderModelsResult> => {
      const request = AiProviderModelsRequestSchema.parse(rawRequest)
      return listProviderModels(request)
    }
  )

  registerTrustedAiHandler(
    IpcChannels.aiRunStart,
    async (event, rawRequest: unknown): Promise<AiRunStartResult> => {
      const request = AiRunRequestSchema.parse(rawRequest)

      // Register AbortController synchronously before any await so cancel-before-start aborts cleanly.
      const abortController = registerAiRunController(request.runId)

      const sender = event.sender
      const emitEvent = (aguiEvent: AiAgUiStreamPayload['event']): void => {
        if (sender.isDestroyed()) return
        const payload: AiAgUiStreamPayload = {
          runId: request.runId,
          threadId: request.threadId,
          event: aguiEvent
        }
        sender.send(IpcChannels.aiAgUiEvent, payload)
      }

      const resolveRepoPath = async (repoId: string): Promise<string | null> => {
        const workbench = await readWorkbenchState()
        const repo = workbench.repositories.find((item) => item.id === repoId)
        return repo ? repo.path : null
      }

      // Start streaming on next microtask so renderer receives runStart resolution cleanly
      // and all auth/model errors propagate with structured AiErrorCode via AG-UI RUN_ERROR.
      queueMicrotask(() => {
        void runAiAnalysis({
          request,
          abortController,
          resolveSource: async () =>
            (await readAiSettings()).activeSource ?? DEFAULT_AI_ACTIVE_SOURCE,
          getAccessToken: (forceRefresh) => siwcService.getValidAccessToken(forceRefresh),
          onUnauthorized: () => siwcService.invalidateSession(),
          resolveModel: (source) => resolveModelForRun(source, request.model),
          resolveSystemPrompt: async () => (await readAiSettings()).systemPrompt.content,
          resolveSkillPrompt: async () => (await readAiSettings()).skill.content,
          resolveRepoPath,
          emitEvent
        })
      })

      return {
        runId: request.runId,
        threadId: request.threadId,
        model: request.model?.trim() ?? ''
      }
    }
  )

  registerTrustedAiHandler(
    IpcChannels.aiRunCancel,
    async (_event, rawRunId: unknown): Promise<AiRunCancelResult> => {
      if (typeof rawRunId !== 'string' || !rawRunId.trim() || rawRunId.length > 128) {
        throw new Error('运行标识无效')
      }
      return cancelAiRun(rawRunId.trim())
    }
  )
}
