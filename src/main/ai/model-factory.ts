import { ChatAnthropic } from '@langchain/anthropic'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { ChatGoogleGenerativeAI } from '@langchain/google-genai'
import { ChatOpenAI } from '@langchain/openai'
import type { AiErrorCode } from '@shared/ai'
import type { AiActiveSource, AiConfiguredProvider } from '@shared/ai-providers'
import { CATALOG_PROVIDER_OVERLAYS } from './catalog-seed'
import { getConfiguredProvider, getProviderApiKey, validateProviderBaseUrl } from './provider-store'
import { SIWC_RESOURCE } from './siwc'
import { AiServiceError, createSiwcFetch } from './siwc-fetch'

export interface CreateChatModelParams {
  source: AiActiveSource
  model: string
  getAccessToken?: (forceRefresh?: boolean) => Promise<string>
  onUnauthorized?: () => Promise<void>
  baseFetch?: typeof fetch
  loadProvider?: (providerId: string) => Promise<AiConfiguredProvider | null>
  loadApiKey?: (providerId: string) => Promise<string | undefined>
}

function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const { hostname } = new URL(rawUrl)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
  } catch {
    return false
  }
}

function requiresApiKeyForProvider(provider: AiConfiguredProvider): boolean {
  if (provider.protocol === 'anthropic' || provider.protocol === 'google') {
    return true
  }
  const overlay = provider.catalogId ? CATALOG_PROVIDER_OVERLAYS[provider.catalogId] : undefined
  if (overlay?.requiresApiKey === false) {
    return false
  }
  if (isLocalhostUrl(provider.baseUrl)) {
    return false
  }
  return true
}

function redactSecrets(message: string): string {
  return message
    .replace(/Bearer\s+[A-Za-z0-9._-]+/giu, 'Bearer [REDACTED]')
    .replace(/\b(?:sk|pk|xai|gsk|AIza)[A-Za-z0-9_-]{8,}\b/gu, '[REDACTED]')
}

export function extractProviderAiError(error: unknown): { code: AiErrorCode; message: string } {
  let cursor: unknown = error
  const visited = new Set<unknown>()

  while (cursor && typeof cursor === 'object' && !visited.has(cursor)) {
    visited.add(cursor)
    if (cursor instanceof AiServiceError) {
      return { code: cursor.code, message: redactSecrets(cursor.message) }
    }

    const maybe = cursor as {
      name?: string
      code?: unknown
      status?: unknown
      statusCode?: unknown
      message?: unknown
      error?: { code?: unknown; type?: unknown; message?: unknown }
      cause?: unknown
    }

    if (maybe.name === 'AbortError' || maybe.code === 'ABORT_ERR') {
      return { code: 'run_cancelled', message: '已取消本次 AI 分析。' }
    }

    const statusCandidate =
      typeof maybe.status === 'number'
        ? maybe.status
        : typeof maybe.statusCode === 'number'
          ? maybe.statusCode
          : undefined
    const status = statusCandidate && statusCandidate >= 400 ? statusCandidate : undefined

    const codeText = [
      typeof maybe.code === 'string' ? maybe.code : '',
      typeof maybe.error?.code === 'string' ? maybe.error.code : '',
      typeof maybe.error?.type === 'string' ? maybe.error.type : ''
    ]
      .filter(Boolean)
      .join(' ')

    const rawMessage =
      typeof maybe.error?.message === 'string' && maybe.error.message
        ? maybe.error.message
        : typeof maybe.message === 'string'
          ? maybe.message
          : ''
    const safeMessage = redactSecrets(rawMessage).slice(0, 300)
    const combined = `${codeText} ${rawMessage}`.toLowerCase()

    if (
      status === 401 ||
      status === 403 ||
      combined.includes('invalid_api_key') ||
      combined.includes('authentication_error') ||
      combined.includes('incorrect api key') ||
      combined.includes('api key not valid') ||
      combined.includes('api_key_invalid') ||
      combined.includes('permission_denied') ||
      combined.includes('unauthorized')
    ) {
      return {
        code: 'invalid_api_key',
        message: 'API Key 无效或无访问权限，请在设置中检查该供应商的凭据配置。'
      }
    }

    if (
      status === 429 ||
      combined.includes('rate_limit') ||
      combined.includes('rate limit') ||
      combined.includes('too many requests') ||
      combined.includes('resource_exhausted') ||
      combined.includes('quota')
    ) {
      return {
        code: 'rate_limited',
        message: safeMessage || '当前供应商触发频率限制或配额不足，请稍后重试或切换模型。'
      }
    }

    if (
      status === 404 ||
      combined.includes('model_not_found') ||
      combined.includes('not_found_error') ||
      combined.includes('does not exist') ||
      combined.includes('is not found for api version')
    ) {
      return {
        code: 'model_unavailable',
        message: safeMessage || '当前选择的模型不可用或不存在，请刷新模型列表后重试。'
      }
    }

    if (status === 400 || combined.includes('invalid_request')) {
      return {
        code: 'invalid_request',
        message: safeMessage || '当前供应商拒绝了请求参数，请检查模型是否支持工具调用。'
      }
    }

    if (
      combined.includes('econnrefused') ||
      combined.includes('enotfound') ||
      combined.includes('etimedout') ||
      combined.includes('fetch failed') ||
      combined.includes('network')
    ) {
      return {
        code: 'network_error',
        message: '网络连接失败，无法连接到所选 AI 供应商接口。'
      }
    }

    cursor = maybe.cause
  }

  return {
    code: 'unknown',
    message: error instanceof Error ? redactSecrets(error.message).slice(0, 300) : 'AI 分析执行失败'
  }
}

export async function createChatModelForSource(
  params: CreateChatModelParams
): Promise<BaseChatModel> {
  const model = params.model.trim()
  if (!model) {
    throw new AiServiceError('model_unavailable', '未选择可用的 AI 模型。')
  }

  if (params.source.kind === 'siwc') {
    if (!params.getAccessToken) {
      throw new AiServiceError('not_signed_in', '请先使用 ChatGPT 登录。')
    }
    const siwcFetch = createSiwcFetch({
      getAccessToken: params.getAccessToken,
      onUnauthorized: params.onUnauthorized,
      baseFetch: params.baseFetch
    })
    return new ChatOpenAI({
      model,
      apiKey: 'siwc-managed',
      useResponsesApi: true,
      streaming: true,
      zdrEnabled: true,
      maxRetries: 0,
      configuration: {
        baseURL: SIWC_RESOURCE,
        fetch: siwcFetch
      }
    })
  }

  const loadProvider = params.loadProvider ?? getConfiguredProvider
  const loadApiKey = params.loadApiKey ?? getProviderApiKey

  const provider = await loadProvider(params.source.providerId)
  if (!provider || !provider.enabled) {
    throw new AiServiceError(
      'provider_not_configured',
      '当前选择的 AI 供应商未配置或已禁用，请在设置中检查。'
    )
  }

  const baseUrl = validateProviderBaseUrl(provider.baseUrl)
  const apiKey = (await loadApiKey(provider.id))?.trim()
  if (requiresApiKeyForProvider(provider) && !apiKey) {
    throw new AiServiceError(
      'invalid_api_key',
      '当前供应商尚未配置 API Key，请在设置中补充后再试。'
    )
  }

  if (provider.protocol === 'anthropic') {
    const normalizedBaseUrl = baseUrl.replace(/\/v1$/iu, '')
    return new ChatAnthropic({
      model,
      apiKey: apiKey!,
      streaming: true,
      maxRetries: 0,
      clientOptions: {
        baseURL: normalizedBaseUrl,
        ...(params.baseFetch ? { fetch: params.baseFetch } : {})
      }
    })
  }

  if (provider.protocol === 'google') {
    const normalizedBaseUrl = baseUrl.replace(/\/v1(?:beta)?$/iu, '')
    return new ChatGoogleGenerativeAI({
      model,
      apiKey: apiKey!,
      streaming: true,
      maxRetries: 0,
      baseUrl: normalizedBaseUrl
    })
  }

  return new ChatOpenAI({
    model,
    apiKey: apiKey || 'local-no-key',
    streaming: true,
    maxRetries: 0,
    configuration: {
      baseURL: baseUrl,
      ...(params.baseFetch ? { fetch: params.baseFetch } : {})
    }
  })
}
