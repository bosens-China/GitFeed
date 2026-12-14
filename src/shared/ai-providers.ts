import { z } from 'zod'

export const MODELS_DEV_API_URL = 'https://models.dev/api.json'
export const AI_CATALOG_CACHE_TTL_MS = 6 * 60 * 60 * 1000

export const AiProviderProtocolSchema = z.enum(['openai-compatible', 'anthropic', 'google'])
export type AiProviderProtocol = z.infer<typeof AiProviderProtocolSchema>

export const AiActiveSourceSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('siwc')
    })
    .strict(),
  z
    .object({
      kind: z.literal('provider'),
      providerId: z.string().trim().min(1).max(128)
    })
    .strict()
])

export type AiActiveSource = z.infer<typeof AiActiveSourceSchema>

export const DEFAULT_AI_ACTIVE_SOURCE: AiActiveSource = { kind: 'siwc' }

export interface AiCatalogModel {
  id: string
  name: string
  toolCall: boolean
  reasoning?: boolean
  structuredOutput?: boolean
  contextLimit?: number
  outputLimit?: number
  isLiveDiscovered?: boolean
}

export interface AiCatalogProvider {
  id: string
  name: string
  protocol: AiProviderProtocol
  defaultBaseUrl: string
  docUrl?: string
  featured?: boolean
  requiresApiKey: boolean
  models: AiCatalogModel[]
}

export interface AiCatalogSnapshot {
  source: 'remote' | 'cache' | 'seed'
  fetchedAt?: string
  etag?: string
  providerCount: number
  providers: AiCatalogProvider[]
}

export interface AiConfiguredProvider {
  id: string
  catalogId?: string
  name: string
  protocol: AiProviderProtocol
  baseUrl: string
  hasApiKey: boolean
  apiKeyHint?: string
  defaultModel?: string
  enabled: boolean
  isCustom?: boolean
}

export const AiProviderCatalogRequestSchema = z
  .object({
    forceRefresh: z.boolean().optional()
  })
  .strict()

export type AiProviderCatalogRequest = z.infer<typeof AiProviderCatalogRequestSchema>

export const AiProviderSaveInputSchema = z
  .object({
    id: z.string().trim().min(1).max(128).optional(),
    catalogId: z.string().trim().min(1).max(128).optional(),
    name: z.string().trim().min(1).max(120),
    protocol: AiProviderProtocolSchema,
    baseUrl: z.string().trim().min(1).max(2048),
    apiKey: z.string().trim().max(4096).optional(),
    keepExistingApiKey: z.boolean().optional(),
    defaultModel: z.string().trim().max(200).optional(),
    enabled: z.boolean().optional(),
    isCustom: z.boolean().optional()
  })
  .strict()

export type AiProviderSaveInput = z.infer<typeof AiProviderSaveInputSchema>

export const AiProviderModelsRequestSchema = z
  .object({
    providerId: z.string().trim().min(1).max(128).optional(),
    protocol: AiProviderProtocolSchema.optional(),
    baseUrl: z.string().trim().min(1).max(2048).optional(),
    apiKey: z.string().trim().max(4096).optional(),
    catalogId: z.string().trim().min(1).max(128).optional()
  })
  .strict()

export type AiProviderModelsRequest = z.infer<typeof AiProviderModelsRequestSchema>

export interface AiProviderModelsResult {
  models: AiCatalogModel[]
  source: 'live' | 'catalog' | 'merged'
  warning?: string
}
