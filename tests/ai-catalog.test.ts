import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AI_CATALOG_CACHE_TTL_MS } from '../src/shared/ai-providers'
import { getProviderCatalog, normalizeModelsDevPayload } from '../src/main/ai/catalog'
import { getSeedCatalogSnapshot } from '../src/main/ai/catalog-seed'

const envState = vi.hoisted(() => ({
  userDataDir: ''
}))

vi.mock('electron', () => ({
  app: { getPath: () => envState.userDataDir }
}))

function createSampleModelsDevPayload(): Record<string, unknown> {
  return {
    openai: {
      id: 'openai',
      name: 'OpenAI',
      npm: '@ai-sdk/openai',
      env: ['OPENAI_API_KEY'],
      models: {
        'gpt-4.1': {
          id: 'gpt-4.1',
          name: 'GPT-4.1',
          tool_call: true,
          structured_output: true,
          limit: { context: 1047576, output: 32768 }
        },
        'legacy-davinci': {
          id: 'legacy-davinci',
          name: 'Legacy Davinci',
          status: 'deprecated',
          tool_call: false
        }
      }
    },
    anthropic: {
      id: 'anthropic',
      name: 'Anthropic',
      npm: '@ai-sdk/anthropic',
      api: 'https://api.anthropic.com/v1',
      env: ['ANTHROPIC_API_KEY'],
      models: {
        'claude-sonnet-4-5': {
          id: 'claude-sonnet-4-5',
          name: 'Claude Sonnet 4.5',
          tool_call: true,
          reasoning: true,
          limit: { context: 200000, output: 64000 }
        }
      }
    },
    google: {
      id: 'google',
      name: 'Google',
      npm: '@ai-sdk/google',
      api: 'https://generativelanguage.googleapis.com/v1beta',
      env: ['GOOGLE_GENERATIVE_AI_API_KEY'],
      models: {
        'gemini-2.5-pro': {
          id: 'gemini-2.5-pro',
          name: 'Gemini 2.5 Pro',
          tool_call: true,
          reasoning: true,
          limit: { context: 1048576, output: 65536 }
        }
      }
    },
    'amazon-bedrock': {
      id: 'amazon-bedrock',
      name: 'Amazon Bedrock',
      npm: '@ai-sdk/amazon-bedrock',
      models: {
        'anthropic.claude': { id: 'anthropic.claude', name: 'Bedrock Claude', tool_call: true }
      }
    },
    customcompat: {
      id: 'customcompat',
      name: 'Custom Compat',
      npm: '@ai-sdk/openai-compatible',
      api: 'https://api.customcompat.example/v1/',
      models: {
        'compat-model': { id: 'compat-model', name: 'Compat Model', tool_call: true }
      }
    },
    'minimax-cn': {
      id: 'minimax-cn',
      name: 'MiniMax CN',
      npm: '@ai-sdk/openai-compatible',
      api: 'https://api.minimaxi.com/v1',
      models: {
        'MiniMax-M1': { id: 'MiniMax-M1', name: 'MiniMax M1', tool_call: true }
      }
    }
  }
}

describe('AI provider catalog service', () => {
  beforeEach(async () => {
    envState.userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gitfeed-ai-catalog-'))
  })

  afterEach(async () => {
    await fs.rm(envState.userDataDir, { recursive: true, force: true })
  })

  it('provides curated offline seed snapshot with featured Global, CN, and local providers', () => {
    const seed = getSeedCatalogSnapshot()
    expect(seed.source).toBe('seed')
    expect(seed.providerCount).toBeGreaterThanOrEqual(15)

    const ids = seed.providers.map((provider) => provider.id)
    expect(ids).toContain('openai')
    expect(ids).toContain('anthropic')
    expect(ids).toContain('google')
    expect(ids).toContain('deepseek')
    expect(ids).toContain('alibaba-cn')
    expect(ids).toContain('minimax-cn')
    expect(ids).toContain('ollama')
    expect(ids).toContain('lmstudio')

    const ollama = seed.providers.find((provider) => provider.id === 'ollama')
    expect(ollama?.requiresApiKey).toBe(false)
    expect(ollama?.defaultBaseUrl).toBe('http://localhost:11434/v1')
    expect(seed.providers.every((provider) => provider.models.some((m) => m.toolCall))).toBe(true)
  })

  it('normalizes models.dev payload, filters deprecated and exotic SDKs, and applies overlays', () => {
    const providers = normalizeModelsDevPayload(createSampleModelsDevPayload())

    expect(providers.some((p) => p.id === 'amazon-bedrock')).toBe(false)

    const openai = providers.find((p) => p.id === 'openai')
    expect(openai?.protocol).toBe('openai-compatible')
    expect(openai?.defaultBaseUrl).toBe('https://api.openai.com/v1')
    expect(openai?.featured).toBe(true)
    expect(openai?.models.map((m) => m.id)).toEqual(['gpt-4.1'])

    const anthropic = providers.find((p) => p.id === 'anthropic')
    expect(anthropic?.protocol).toBe('anthropic')
    expect(anthropic?.defaultBaseUrl).toBe('https://api.anthropic.com')

    const google = providers.find((p) => p.id === 'google')
    expect(google?.protocol).toBe('google')
    expect(google?.defaultBaseUrl).toBe('https://generativelanguage.googleapis.com')

    const custom = providers.find((p) => p.id === 'customcompat')
    expect(custom?.protocol).toBe('openai-compatible')
    expect(custom?.defaultBaseUrl).toBe('https://api.customcompat.example/v1')

    // Overlay protocol + defaultBaseUrl takes precedence over mismatched data.api
    const minimax = providers.find((p) => p.id === 'minimax-cn')
    expect(minimax?.protocol).toBe('anthropic')
    expect(minimax?.defaultBaseUrl).toBe('https://api.minimaxi.com/anthropic')

    expect(providers.some((p) => p.id === 'ollama')).toBe(true)
  })

  it('fetches remote catalog, caches to disk, respects TTL, and handles ETag 304 on refresh', async () => {
    let nowMs = Date.parse('2026-12-14T10:00:00.000Z')
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(createSampleModelsDevPayload()), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: '"v1-etag"' }
      })
    )

    const first = await getProviderCatalog({ baseFetch: fetchMock, now: () => nowMs })
    expect(first.source).toBe('remote')
    expect(first.etag).toBe('"v1-etag"')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Within TTL -> returns cache without hitting network
    nowMs += 60_000
    const cached = await getProviderCatalog({ baseFetch: fetchMock, now: () => nowMs })
    expect(cached.source).toBe('cache')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Force refresh -> sends If-None-Match and updates fetchedAt on 304
    nowMs += AI_CATALOG_CACHE_TTL_MS + 1_000
    fetchMock.mockResolvedValueOnce(
      new Response(null, {
        status: 304,
        headers: { etag: '"v1-etag"' }
      })
    )
    const revalidated = await getProviderCatalog({
      forceRefresh: true,
      baseFetch: fetchMock,
      now: () => nowMs
    })
    expect(revalidated.source).toBe('remote')
    expect(revalidated.fetchedAt).toBe(new Date(nowMs).toISOString())
    const [, init] = fetchMock.mock.calls[1]
    expect((init?.headers as Record<string, string>)['If-None-Match']).toBe('"v1-etag"')
  })

  it('falls back to seed when offline on first launch and to cache when offline later', async () => {
    const failingFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('network down'))

    const offlineSeed = await getProviderCatalog({ baseFetch: failingFetch })
    expect(offlineSeed.source).toBe('seed')
    expect(offlineSeed.providerCount).toBeGreaterThanOrEqual(15)

    // Populate cache via successful remote fetch
    const okFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(createSampleModelsDevPayload()), {
        status: 200,
        headers: { etag: '"v2"' }
      })
    )
    const remote = await getProviderCatalog({ forceRefresh: true, baseFetch: okFetch })
    expect(remote.source).toBe('remote')

    // Force refresh fails -> falls back to persisted cache
    const fallbackCache = await getProviderCatalog({ forceRefresh: true, baseFetch: failingFetch })
    expect(fallbackCache.source).toBe('cache')
    expect(fallbackCache.providers.some((p) => p.id === 'customcompat')).toBe(true)
  })
})
