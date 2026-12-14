import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiCatalogSnapshot } from '../src/shared/ai-providers'
import { listProviderModels } from '../src/main/ai/provider-models'
import { saveConfiguredProvider } from '../src/main/ai/provider-store'

const envState = vi.hoisted(() => ({
  userDataDir: ''
}))

vi.mock('electron', () => ({
  app: { getPath: () => envState.userDataDir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plain: string) => Buffer.from(`enc:${plain}`, 'utf8'),
    decryptString: (buf: Buffer) => buf.toString('utf8').replace(/^enc:/, '')
  }
}))

const mockCatalog: AiCatalogSnapshot = {
  source: 'seed',
  providerCount: 4,
  providers: [
    {
      id: 'openai',
      name: 'OpenAI',
      protocol: 'openai-compatible',
      defaultBaseUrl: 'https://api.openai.com/v1',
      requiresApiKey: true,
      models: [
        {
          id: 'gpt-4.1',
          name: 'GPT-4.1',
          toolCall: true,
          contextLimit: 1_047_576,
          outputLimit: 32_768
        },
        {
          id: 'o1-preview',
          name: 'o1 Preview',
          toolCall: false,
          reasoning: true
        }
      ]
    },
    {
      id: 'anthropic',
      name: 'Anthropic',
      protocol: 'anthropic',
      defaultBaseUrl: 'https://api.anthropic.com',
      requiresApiKey: true,
      models: [
        {
          id: 'claude-sonnet-4-5',
          name: 'Claude Sonnet 4.5',
          toolCall: true,
          reasoning: true,
          contextLimit: 200_000
        }
      ]
    },
    {
      id: 'google',
      name: 'Google Gemini',
      protocol: 'google',
      defaultBaseUrl: 'https://generativelanguage.googleapis.com',
      requiresApiKey: true,
      models: [
        {
          id: 'gemini-2.5-pro',
          name: 'Gemini 2.5 Pro',
          toolCall: true,
          reasoning: true,
          contextLimit: 1_048_576
        }
      ]
    },
    {
      id: 'ollama',
      name: 'Ollama',
      protocol: 'openai-compatible',
      defaultBaseUrl: 'http://localhost:11434/v1',
      requiresApiKey: false,
      models: [{ id: 'qwen3:8b', name: 'Qwen3 8B', toolCall: true }]
    }
  ]
}

describe('Live provider model discovery', () => {
  beforeEach(async () => {
    envState.userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gitfeed-ai-models-'))
  })

  afterEach(async () => {
    await fs.rm(envState.userDataDir, { recursive: true, force: true })
  })

  it('discovers OpenAI-compatible models, merges catalog metadata, and allows brand-new live models', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ id: 'gpt-4.1' }, { id: 'o1-preview' }, { id: 'gpt-5-brand-new' }]
        }),
        { status: 200 }
      )
    )

    const result = await listProviderModels(
      {
        catalogId: 'openai',
        protocol: 'openai-compatible',
        baseUrl: 'https://api.openai.com/v1/',
        apiKey: 'sk-test-1234'
      },
      { baseFetch: fetchMock, getCatalog: async () => mockCatalog }
    )

    expect(result.source).toBe('merged')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.openai.com/v1/models',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer sk-test-1234' })
      })
    )

    const known = result.models.find((m) => m.id === 'gpt-4.1')
    expect(known?.contextLimit).toBe(1_047_576)
    expect(known?.toolCall).toBe(true)

    const noTool = result.models.find((m) => m.id === 'o1-preview')
    expect(noTool?.toolCall).toBe(false)

    const brandNew = result.models.find((m) => m.id === 'gpt-5-brand-new')
    expect(brandNew?.isLiveDiscovered).toBe(true)
    expect(brandNew?.toolCall).toBe(true)
  })

  it('falls back to Ollama /api/tags when /v1/models fails', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('not found', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            models: [{ name: 'qwen3:8b' }, { name: 'deepseek-r1:14b' }]
          }),
          { status: 200 }
        )
      )

    const result = await listProviderModels(
      {
        catalogId: 'ollama',
        protocol: 'openai-compatible',
        baseUrl: 'http://localhost:11434/v1'
      },
      { baseFetch: fetchMock, getCatalog: async () => mockCatalog }
    )

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'http://localhost:11434/v1/models',
      expect.anything()
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://localhost:11434/api/tags',
      expect.anything()
    )
    expect(result.source).toBe('merged')
    expect(result.models.map((m) => m.id)).toContain('deepseek-r1:14b')
  })

  it('queries Anthropic /v1/models using x-api-key and anthropic-version headers', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            { id: 'claude-sonnet-4-5', display_name: 'Claude Sonnet 4.5' },
            { id: 'claude-sonnet-5-preview', display_name: 'Claude Sonnet 5 Preview' }
          ]
        }),
        { status: 200 }
      )
    )

    const result = await listProviderModels(
      {
        catalogId: 'anthropic',
        protocol: 'anthropic',
        baseUrl: 'https://api.anthropic.com/v1',
        apiKey: 'sk-ant-9999'
      },
      { baseFetch: fetchMock, getCatalog: async () => mockCatalog }
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/models',
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-api-key': 'sk-ant-9999',
          'anthropic-version': '2023-06-01'
        })
      })
    )
    expect(result.source).toBe('merged')
    expect(result.models.find((m) => m.id === 'claude-sonnet-5-preview')?.isLiveDiscovered).toBe(
      true
    )
  })

  it('queries Google /v1beta/models with x-goog-api-key header (never in URL) and filters generateContent', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-2.5-pro',
              displayName: 'Gemini 2.5 Pro',
              supportedGenerationMethods: ['generateContent', 'countTokens']
            },
            {
              name: 'models/embedding-001',
              displayName: 'Embedding 001',
              supportedGenerationMethods: ['embedContent']
            },
            {
              name: 'models/gemini-3-flash',
              displayName: 'Gemini 3 Flash',
              supportedGenerationMethods: ['generateContent'],
              inputTokenLimit: 2_000_000
            }
          ]
        }),
        { status: 200 }
      )
    )

    const result = await listProviderModels(
      {
        catalogId: 'google',
        protocol: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        apiKey: 'AIzaSy-secret-key'
      },
      { baseFetch: fetchMock, getCatalog: async () => mockCatalog }
    )

    const [calledUrl, init] = fetchMock.mock.calls[0]
    expect(String(calledUrl)).toBe('https://generativelanguage.googleapis.com/v1beta/models')
    expect(String(calledUrl)).not.toContain('AIzaSy-secret-key')
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('AIzaSy-secret-key')

    expect(result.models.map((m) => m.id)).toContain('gemini-2.5-pro')
    expect(result.models.map((m) => m.id)).toContain('gemini-3-flash')
    expect(result.models.map((m) => m.id)).not.toContain('embedding-001')
  })

  it('loads stored encrypted key by providerId and falls back to catalog on live failure', async () => {
    const saved = await saveConfiguredProvider({
      catalogId: 'openai',
      name: 'OpenAI',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-stored-key-7777'
    })

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('unauthorized', { status: 401 }))

    const result = await listProviderModels(
      { providerId: saved.id },
      { baseFetch: fetchMock, getCatalog: async () => mockCatalog }
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.openai.com/v1/models',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer sk-stored-key-7777' })
      })
    )
    expect(result.source).toBe('catalog')
    expect(result.models.map((m) => m.id)).toContain('gpt-4.1')
    expect(result.warning).toBeTruthy()
    expect(result.warning).not.toContain('sk-stored-key-7777')
  })

  it('rejects non-http(s) base URLs', async () => {
    await expect(
      listProviderModels({
        protocol: 'openai-compatible',
        baseUrl: 'javascript:alert(1)'
      })
    ).rejects.toThrow(/http/i)
  })
})
