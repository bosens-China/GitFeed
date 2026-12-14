import type {
  AiCatalogModel,
  AiCatalogProvider,
  AiCatalogSnapshot,
  AiProviderModelsRequest,
  AiProviderModelsResult,
  AiProviderProtocol
} from '@shared/ai-providers'
import { getProviderCatalog, normalizeBaseUrlForProtocol } from './catalog'
import { getConfiguredProvider, getProviderApiKey, validateProviderBaseUrl } from './provider-store'
import { AiServiceError } from './siwc-fetch'

const LIVE_MODELS_TIMEOUT_MS = 10_000

interface DiscoveredModelRaw {
  id: string
  name?: string
  contextLimit?: number
  outputLimit?: number
}

export interface ListProviderModelsDeps {
  baseFetch?: typeof fetch
  getCatalog?: () => Promise<AiCatalogSnapshot>
}

function isOllamaLike(baseUrl: string, catalogId?: string): boolean {
  if (catalogId === 'ollama') return true
  try {
    const parsed = new URL(baseUrl)
    return parsed.port === '11434' || parsed.hostname.toLowerCase().includes('ollama')
  } catch {
    return false
  }
}

async function fetchJsonWithTimeout(
  baseFetch: typeof fetch,
  url: string,
  headers: Record<string, string>
): Promise<{ status: number; ok: boolean; json: unknown }> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), LIVE_MODELS_TIMEOUT_MS)
  try {
    const response = await baseFetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal
    })
    const text = await response.text().catch(() => '')
    let json: unknown = null
    if (text) {
      try {
        json = JSON.parse(text)
      } catch {
        json = null
      }
    }
    return { status: response.status, ok: response.ok, json }
  } finally {
    clearTimeout(timeout)
  }
}

function extractOpenAiModels(payload: unknown): DiscoveredModelRaw[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? Array.isArray((payload as { data?: unknown }).data)
        ? (payload as { data: unknown[] }).data
        : Array.isArray((payload as { models?: unknown }).models)
          ? (payload as { models: unknown[] }).models
          : []
      : []

  const results: DiscoveredModelRaw[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const record = item as { id?: unknown; name?: unknown }
    const id =
      typeof record.id === 'string' && record.id.trim()
        ? record.id.trim()
        : typeof record.name === 'string' && record.name.trim()
          ? record.name.trim()
          : ''
    if (!id) continue
    results.push({
      id,
      name: typeof record.name === 'string' && record.name.trim() ? record.name.trim() : id
    })
  }
  return results
}

function extractOllamaTagsModels(payload: unknown): DiscoveredModelRaw[] {
  if (!payload || typeof payload !== 'object') return []
  const rawModels = (payload as { models?: unknown }).models
  if (!Array.isArray(rawModels)) return []
  const results: DiscoveredModelRaw[] = []
  for (const item of rawModels) {
    if (!item || typeof item !== 'object') continue
    const record = item as { name?: unknown; model?: unknown }
    const id =
      typeof record.name === 'string' && record.name.trim()
        ? record.name.trim()
        : typeof record.model === 'string' && record.model.trim()
          ? record.model.trim()
          : ''
    if (!id) continue
    results.push({ id, name: id })
  }
  return results
}

function extractAnthropicModels(payload: unknown): DiscoveredModelRaw[] {
  if (!payload || typeof payload !== 'object') return []
  const data = (payload as { data?: unknown }).data
  if (!Array.isArray(data)) return []
  const results: DiscoveredModelRaw[] = []
  for (const item of data) {
    if (!item || typeof item !== 'object') continue
    const record = item as { id?: unknown; display_name?: unknown }
    if (typeof record.id !== 'string' || !record.id.trim()) continue
    const id = record.id.trim()
    const name =
      typeof record.display_name === 'string' && record.display_name.trim()
        ? record.display_name.trim()
        : id
    results.push({ id, name })
  }
  return results
}

function extractGoogleModels(payload: unknown): DiscoveredModelRaw[] {
  if (!payload || typeof payload !== 'object') return []
  const models = (payload as { models?: unknown }).models
  if (!Array.isArray(models)) return []
  const results: DiscoveredModelRaw[] = []
  for (const item of models) {
    if (!item || typeof item !== 'object') continue
    const record = item as {
      name?: unknown
      displayName?: unknown
      supportedGenerationMethods?: unknown
      inputTokenLimit?: unknown
      outputTokenLimit?: unknown
    }
    if (typeof record.name !== 'string' || !record.name.trim()) continue
    if (
      Array.isArray(record.supportedGenerationMethods) &&
      !record.supportedGenerationMethods.includes('generateContent')
    ) {
      continue
    }
    const id = record.name.trim().replace(/^models\//u, '')
    if (!id) continue
    const name =
      typeof record.displayName === 'string' && record.displayName.trim()
        ? record.displayName.trim()
        : id
    results.push({
      id,
      name,
      contextLimit: typeof record.inputTokenLimit === 'number' ? record.inputTokenLimit : undefined,
      outputLimit: typeof record.outputTokenLimit === 'number' ? record.outputTokenLimit : undefined
    })
  }
  return results
}

async function fetchLiveModels(
  protocol: AiProviderProtocol,
  baseUrl: string,
  apiKey: string | undefined,
  catalogId: string | undefined,
  baseFetch: typeof fetch
): Promise<DiscoveredModelRaw[]> {
  if (protocol === 'anthropic') {
    const cleanBase = baseUrl.replace(/\/+$/u, '').replace(/\/v1$/iu, '')
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'anthropic-version': '2023-06-01'
    }
    if (apiKey) headers['x-api-key'] = apiKey
    const res = await fetchJsonWithTimeout(baseFetch, `${cleanBase}/v1/models`, headers)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return extractAnthropicModels(res.json)
  }

  if (protocol === 'google') {
    const cleanBase = baseUrl.replace(/\/+$/u, '').replace(/\/v1(?:beta)?$/iu, '')
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (apiKey) headers['x-goog-api-key'] = apiKey
    const res = await fetchJsonWithTimeout(baseFetch, `${cleanBase}/v1beta/models`, headers)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return extractGoogleModels(res.json)
  }

  const cleanBase = baseUrl.replace(/\/+$/u, '')
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`

  try {
    const res = await fetchJsonWithTimeout(baseFetch, `${cleanBase}/models`, headers)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return extractOpenAiModels(res.json)
  } catch (primaryError) {
    if (!isOllamaLike(baseUrl, catalogId)) {
      throw primaryError
    }
    const origin = new URL(baseUrl).origin
    const tagsRes = await fetchJsonWithTimeout(baseFetch, `${origin}/api/tags`, {
      Accept: 'application/json'
    })
    if (!tagsRes.ok) throw new Error(`HTTP ${tagsRes.status}`)
    return extractOllamaTagsModels(tagsRes.json)
  }
}

function findCatalogProvider(
  snapshot: AiCatalogSnapshot,
  catalogId: string | undefined,
  protocol: AiProviderProtocol,
  baseUrl: string
): AiCatalogProvider | undefined {
  if (catalogId) {
    const exact = snapshot.providers.find((provider) => provider.id === catalogId)
    if (exact) return exact
  }
  const normalizedTarget = normalizeBaseUrlForProtocol(baseUrl, protocol)
  if (!normalizedTarget) return undefined
  return snapshot.providers.find(
    (provider) =>
      provider.protocol === protocol &&
      normalizeBaseUrlForProtocol(provider.defaultBaseUrl, protocol) === normalizedTarget
  )
}

function mergeDiscoveredWithCatalog(
  discovered: DiscoveredModelRaw[],
  catalogModels: AiCatalogModel[]
): { models: AiCatalogModel[]; hydratedCount: number } {
  const byId = new Map(catalogModels.map((item) => [item.id, item]))
  const seen = new Set<string>()
  const merged: AiCatalogModel[] = []
  let hydratedCount = 0

  for (const item of discovered) {
    if (seen.has(item.id)) continue
    seen.add(item.id)

    const known = byId.get(item.id)
    if (known) {
      hydratedCount += 1
      merged.push({ ...known })
    } else {
      merged.push({
        id: item.id,
        name: item.name || item.id,
        toolCall: true,
        contextLimit: item.contextLimit,
        outputLimit: item.outputLimit,
        isLiveDiscovered: true
      })
    }
  }

  merged.sort((a, b) => {
    if (a.toolCall !== b.toolCall) return a.toolCall ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  return { models: merged, hydratedCount }
}

function formatFallbackWarning(error: unknown): string {
  const msg = error instanceof Error ? error.message : ''
  if (msg.includes('HTTP 401') || msg.includes('HTTP 403')) {
    return '凭据鉴权失败，未能实时拉取模型列表，已回退至目录模型。'
  }
  if (msg.includes('HTTP 404')) {
    return '该供应商未开放标准模型列表接口，已回退至目录模型。'
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return '拉取实时模型列表超时，已回退至目录模型。'
  }
  return '实时拉取模型列表失败，已回退至目录模型。'
}

export async function listProviderModels(
  request: AiProviderModelsRequest,
  deps: ListProviderModelsDeps = {}
): Promise<AiProviderModelsResult> {
  const baseFetch = deps.baseFetch ?? globalThis.fetch
  const loadCatalog = deps.getCatalog ?? (() => getProviderCatalog({ baseFetch }))

  const stored = request.providerId ? await getConfiguredProvider(request.providerId) : null
  if (request.providerId && !stored && (!request.protocol || !request.baseUrl)) {
    throw new AiServiceError('provider_not_configured', '未找到对应的已配置供应商。')
  }

  const protocol = request.protocol ?? stored?.protocol
  const rawBaseUrl = request.baseUrl?.trim() || stored?.baseUrl
  if (!protocol || !rawBaseUrl) {
    throw new AiServiceError('invalid_request', '请先选择协议并填写有效的供应商 API 地址。')
  }

  const baseUrl = validateProviderBaseUrl(rawBaseUrl)
  const catalogId = request.catalogId?.trim() || stored?.catalogId
  const explicitKey = request.apiKey?.trim()
  const apiKey =
    explicitKey && explicitKey.length > 0
      ? explicitKey
      : stored
        ? await getProviderApiKey(stored.id)
        : undefined

  const catalog = await loadCatalog().catch(() => ({
    source: 'seed' as const,
    providerCount: 0,
    providers: []
  }))
  const catalogProvider = findCatalogProvider(catalog, catalogId, protocol, baseUrl)
  const catalogModels = catalogProvider?.models ?? []

  try {
    const discovered = await fetchLiveModels(protocol, baseUrl, apiKey, catalogId, baseFetch)
    if (discovered.length === 0) {
      return {
        models: catalogModels,
        source: 'catalog',
        warning:
          catalogModels.length > 0
            ? '实时接口未返回可用模型，已展示目录模型。'
            : '实时接口未返回可用模型，你可以手动输入模型 ID。'
      }
    }
    const { models, hydratedCount } = mergeDiscoveredWithCatalog(discovered, catalogModels)
    return {
      models,
      source: hydratedCount > 0 ? 'merged' : 'live'
    }
  } catch (error) {
    return {
      models: catalogModels,
      source: 'catalog',
      warning: formatFallbackWarning(error)
    }
  }
}
