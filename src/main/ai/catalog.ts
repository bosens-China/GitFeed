import fs from 'node:fs/promises'
import path from 'node:path'
import { app } from 'electron'
import { z } from 'zod'
import {
  AI_CATALOG_CACHE_TTL_MS,
  MODELS_DEV_API_URL,
  type AiCatalogModel,
  type AiCatalogProvider,
  type AiCatalogSnapshot,
  type AiProviderProtocol
} from '@shared/ai-providers'
import {
  CATALOG_PROVIDER_OVERLAYS,
  SEED_PROVIDERS,
  getFeaturedOrder,
  getSeedCatalogSnapshot
} from './catalog-seed'

const CATALOG_CACHE_VERSION = 1 as const
const CATALOG_FETCH_TIMEOUT_MS = 12_000

const RawModelsDevModelSchema = z
  .object({
    id: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    status: z.string().optional(),
    tool_call: z.boolean().optional(),
    reasoning: z.boolean().optional(),
    structured_output: z.boolean().optional(),
    limit: z
      .object({
        context: z.number().positive().optional(),
        output: z.number().positive().optional()
      })
      .passthrough()
      .optional()
  })
  .passthrough()

const RawModelsDevProviderSchema = z
  .object({
    id: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    npm: z.string().optional(),
    api: z.string().optional(),
    doc: z.string().optional(),
    env: z.array(z.string()).optional(),
    models: z.record(z.string(), z.unknown()).optional()
  })
  .passthrough()

const CachedCatalogModelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  toolCall: z.boolean(),
  reasoning: z.boolean().optional(),
  structuredOutput: z.boolean().optional(),
  contextLimit: z.number().optional(),
  outputLimit: z.number().optional(),
  isLiveDiscovered: z.boolean().optional()
})

const CachedCatalogProviderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  protocol: z.enum(['openai-compatible', 'anthropic', 'google']),
  defaultBaseUrl: z.string().min(1),
  docUrl: z.string().optional(),
  featured: z.boolean().optional(),
  requiresApiKey: z.boolean(),
  models: z.array(CachedCatalogModelSchema)
})

const CachedCatalogFileSchema = z.object({
  version: z.literal(CATALOG_CACHE_VERSION),
  fetchedAt: z.string().optional(),
  etag: z.string().optional(),
  providers: z.array(CachedCatalogProviderSchema)
})

interface CachedCatalogFile {
  version: typeof CATALOG_CACHE_VERSION
  fetchedAt?: string
  etag?: string
  providers: AiCatalogProvider[]
}

export interface GetProviderCatalogOptions {
  forceRefresh?: boolean
  baseFetch?: typeof fetch
  now?: () => number
}

function catalogCachePath(): string {
  return path.join(app.getPath('userData'), 'ai-provider-catalog.json')
}

async function atomicWriteJson(file: string, value: unknown): Promise<void> {
  const dir = path.dirname(file)
  const tempFile = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(tempFile, JSON.stringify(value), 'utf8')
  await fs.rename(tempFile, file)
}

export function normalizeBaseUrlForProtocol(
  rawUrl: string | undefined,
  protocol: AiProviderProtocol
): string | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.trim()
  if (!trimmed) return null

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null
  }

  let normalized = trimmed.replace(/\/+$/u, '')
  if (protocol === 'anthropic') {
    normalized = normalized.replace(/\/v1$/iu, '')
  } else if (protocol === 'google') {
    normalized = normalized.replace(/\/v1(?:beta)?$/iu, '')
  }
  return normalized
}

export function mapNpmToProtocol(npm: string | undefined): AiProviderProtocol | null {
  switch (npm) {
    case '@ai-sdk/anthropic':
      return 'anthropic'
    case '@ai-sdk/google':
      return 'google'
    case '@ai-sdk/openai':
    case '@ai-sdk/openai-compatible':
    case '@openrouter/ai-sdk-provider':
      return 'openai-compatible'
    default:
      return null
  }
}

function normalizeModelsRecord(rawModels: Record<string, unknown> | undefined): AiCatalogModel[] {
  if (!rawModels) return []
  const items: AiCatalogModel[] = []
  const seen = new Set<string>()

  for (const [key, rawValue] of Object.entries(rawModels)) {
    const parsed = RawModelsDevModelSchema.safeParse(rawValue)
    if (!parsed.success) continue
    const data = parsed.data
    if (data.status === 'deprecated') continue

    const id = (data.id || key).trim()
    if (!id || seen.has(id)) continue
    seen.add(id)

    items.push({
      id,
      name: (data.name || id).trim(),
      toolCall: Boolean(data.tool_call),
      reasoning: data.reasoning,
      structuredOutput: data.structured_output,
      contextLimit: data.limit?.context,
      outputLimit: data.limit?.output
    })
  }

  items.sort((a, b) => {
    if (a.toolCall !== b.toolCall) return a.toolCall ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  return items
}

export function normalizeModelsDevPayload(payload: unknown): AiCatalogProvider[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid models.dev payload')
  }

  const byId = new Map<string, AiCatalogProvider>()

  for (const [key, rawEntry] of Object.entries(payload as Record<string, unknown>)) {
    const parsed = RawModelsDevProviderSchema.safeParse(rawEntry)
    if (!parsed.success) continue

    const data = parsed.data
    const id = (data.id || key).trim()
    if (!id) continue

    const overlay = CATALOG_PROVIDER_OVERLAYS[id]
    const npmProtocol = mapNpmToProtocol(data.npm)
    const protocol = overlay?.protocol ?? npmProtocol
    if (!protocol) continue

    const rawBaseUrl =
      overlay?.defaultBaseUrl && overlay?.protocol
        ? overlay.defaultBaseUrl
        : data.api || overlay?.defaultBaseUrl
    const defaultBaseUrl = normalizeBaseUrlForProtocol(rawBaseUrl, protocol)
    if (!defaultBaseUrl) continue

    const models = normalizeModelsRecord(data.models)
    const fallbackSeed = SEED_PROVIDERS.find((seed) => seed.id === id)
    const effectiveModels = models.length > 0 ? models : (fallbackSeed?.models ?? [])

    byId.set(id, {
      id,
      name: overlay?.name ?? (data.name || id).trim(),
      protocol,
      defaultBaseUrl,
      docUrl: data.doc || overlay?.docUrl,
      featured: overlay?.featured || undefined,
      requiresApiKey: overlay?.requiresApiKey ?? (data.env ? data.env.length > 0 : true),
      models: effectiveModels
    })
  }

  for (const seed of SEED_PROVIDERS) {
    if (!byId.has(seed.id)) {
      byId.set(seed.id, {
        ...seed,
        models: seed.models.map((item) => ({ ...item }))
      })
    }
  }

  const providers = [...byId.values()]
  providers.sort((a, b) => {
    const aFeatured = Boolean(a.featured)
    const bFeatured = Boolean(b.featured)
    if (aFeatured !== bFeatured) return aFeatured ? -1 : 1
    if (aFeatured && bFeatured) {
      return getFeaturedOrder(a.id) - getFeaturedOrder(b.id)
    }
    return a.name.localeCompare(b.name)
  })
  return providers
}

async function readCachedCatalog(): Promise<CachedCatalogFile | null> {
  try {
    const text = await fs.readFile(catalogCachePath(), 'utf8')
    const parsed = CachedCatalogFileSchema.safeParse(JSON.parse(text))
    if (!parsed.success || parsed.data.providers.length === 0) {
      return null
    }
    return parsed.data
  } catch {
    return null
  }
}

async function writeCachedCatalog(cache: CachedCatalogFile): Promise<void> {
  await atomicWriteJson(catalogCachePath(), cache)
}

function toSnapshot(
  cache: CachedCatalogFile,
  source: AiCatalogSnapshot['source']
): AiCatalogSnapshot {
  return {
    source,
    fetchedAt: cache.fetchedAt,
    etag: cache.etag,
    providerCount: cache.providers.length,
    providers: cache.providers
  }
}

function isCacheFresh(cache: CachedCatalogFile, nowMs: number): boolean {
  if (!cache.fetchedAt) return false
  const fetchedMs = Date.parse(cache.fetchedAt)
  if (!Number.isFinite(fetchedMs)) return false
  return nowMs - fetchedMs < AI_CATALOG_CACHE_TTL_MS
}

export async function getProviderCatalog(
  options: GetProviderCatalogOptions = {}
): Promise<AiCatalogSnapshot> {
  const now = options.now ?? Date.now
  const baseFetch = options.baseFetch ?? globalThis.fetch
  const cached = await readCachedCatalog()

  if (!options.forceRefresh && cached && isCacheFresh(cached, now())) {
    return toSnapshot(cached, 'cache')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), CATALOG_FETCH_TIMEOUT_MS)

  try {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (cached?.etag) {
      headers['If-None-Match'] = cached.etag
    }

    const response = await baseFetch(MODELS_DEV_API_URL, {
      method: 'GET',
      headers,
      signal: controller.signal
    })

    const fetchedAt = new Date(now()).toISOString()

    if (response.status === 304 && cached) {
      const updated: CachedCatalogFile = {
        ...cached,
        fetchedAt,
        etag: response.headers.get('etag') ?? cached.etag
      }
      await writeCachedCatalog(updated).catch(() => undefined)
      return toSnapshot(updated, 'remote')
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    const rawJson = (await response.json()) as unknown
    const providers = normalizeModelsDevPayload(rawJson)
    if (providers.length === 0) {
      throw new Error('Empty catalog')
    }

    const nextCache: CachedCatalogFile = {
      version: CATALOG_CACHE_VERSION,
      fetchedAt,
      etag: response.headers.get('etag') ?? undefined,
      providers
    }
    await writeCachedCatalog(nextCache).catch(() => undefined)
    return toSnapshot(nextCache, 'remote')
  } catch {
    if (cached) {
      return toSnapshot(cached, 'cache')
    }
    return getSeedCatalogSnapshot()
  } finally {
    clearTimeout(timeout)
  }
}
