import type {
  AiCatalogModel,
  AiCatalogProvider,
  AiCatalogSnapshot,
  AiProviderProtocol
} from '@shared/ai-providers'

export interface CatalogProviderOverlay {
  defaultBaseUrl?: string
  name?: string
  protocol?: AiProviderProtocol
  featured?: boolean
  featuredOrder?: number
  requiresApiKey?: boolean
  docUrl?: string
}

export const CATALOG_PROVIDER_OVERLAYS: Record<string, CatalogProviderOverlay> = {
  openai: {
    name: 'OpenAI',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    docUrl: 'https://platform.openai.com/docs/models',
    featured: true,
    featuredOrder: 1,
    requiresApiKey: true
  },
  anthropic: {
    name: 'Anthropic',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com',
    docUrl: 'https://docs.anthropic.com/en/docs/about-claude/models/overview',
    featured: true,
    featuredOrder: 2,
    requiresApiKey: true
  },
  google: {
    name: 'Google Gemini',
    protocol: 'google',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    docUrl: 'https://ai.google.dev/gemini-api/docs/models',
    featured: true,
    featuredOrder: 3,
    requiresApiKey: true
  },
  deepseek: {
    name: 'DeepSeek',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    docUrl: 'https://api-docs.deepseek.com/',
    featured: true,
    featuredOrder: 4,
    requiresApiKey: true
  },
  'alibaba-cn': {
    name: '阿里云百炼',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    docUrl: 'https://help.aliyun.com/zh/model-studio/',
    featured: true,
    featuredOrder: 5,
    requiresApiKey: true
  },
  zhipuai: {
    name: '智谱 GLM',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    docUrl: 'https://docs.bigmodel.cn/',
    featured: true,
    featuredOrder: 6,
    requiresApiKey: true
  },
  'moonshotai-cn': {
    name: 'Moonshot / Kimi',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    docUrl: 'https://platform.moonshot.cn/docs',
    featured: true,
    featuredOrder: 7,
    requiresApiKey: true
  },
  'siliconflow-cn': {
    name: '硅基流动',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.siliconflow.cn/v1',
    docUrl: 'https://docs.siliconflow.cn/',
    featured: true,
    featuredOrder: 8,
    requiresApiKey: true
  },
  volcengine: {
    name: '火山引擎方舟',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    docUrl: 'https://www.volcengine.com/docs/82379',
    featured: true,
    featuredOrder: 9,
    requiresApiKey: true
  },
  'minimax-cn': {
    name: 'MiniMax',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.minimaxi.com/anthropic',
    docUrl: 'https://platform.minimaxi.com/document',
    featured: true,
    featuredOrder: 10,
    requiresApiKey: true
  },
  openrouter: {
    name: 'OpenRouter',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    docUrl: 'https://openrouter.ai/models',
    featured: true,
    featuredOrder: 11,
    requiresApiKey: true
  },
  xai: {
    name: 'xAI (Grok)',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.x.ai/v1',
    docUrl: 'https://docs.x.ai/docs/models',
    featured: true,
    featuredOrder: 12,
    requiresApiKey: true
  },
  groq: {
    name: 'Groq',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    docUrl: 'https://console.groq.com/docs/models',
    featured: true,
    featuredOrder: 13,
    requiresApiKey: true
  },
  ollama: {
    name: 'Ollama',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'http://localhost:11434/v1',
    docUrl: 'https://ollama.com/library',
    featured: true,
    featuredOrder: 14,
    requiresApiKey: false
  },
  lmstudio: {
    name: 'LM Studio',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'http://127.0.0.1:1234/v1',
    docUrl: 'https://lmstudio.ai/docs',
    featured: true,
    featuredOrder: 15,
    requiresApiKey: false
  },
  mistral: {
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.mistral.ai/v1',
    requiresApiKey: true
  },
  togetherai: {
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.together.xyz/v1',
    requiresApiKey: true
  },
  deepinfra: {
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.deepinfra.com/v1/openai',
    requiresApiKey: true
  },
  perplexity: {
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.perplexity.ai',
    requiresApiKey: true
  },
  cerebras: {
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.cerebras.ai/v1',
    requiresApiKey: true
  },
  aihubmix: {
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://aihubmix.com/v1',
    requiresApiKey: true
  }
}

function model(
  id: string,
  name: string,
  extra: Partial<Omit<AiCatalogModel, 'id' | 'name' | 'toolCall'>> = {}
): AiCatalogModel {
  return { id, name, toolCall: true, ...extra }
}

const SEED_MODELS_BY_PROVIDER: Record<string, AiCatalogModel[]> = {
  openai: [
    model('gpt-4.1', 'GPT-4.1', { contextLimit: 1_047_576, outputLimit: 32_768 }),
    model('gpt-4.1-mini', 'GPT-4.1 mini', { contextLimit: 1_047_576, outputLimit: 32_768 }),
    model('o4-mini', 'o4-mini', { reasoning: true, contextLimit: 200_000, outputLimit: 100_000 })
  ],
  anthropic: [
    model('claude-sonnet-4-5', 'Claude Sonnet 4.5', {
      reasoning: true,
      contextLimit: 200_000,
      outputLimit: 64_000
    }),
    model('claude-opus-4-1', 'Claude Opus 4.1', {
      reasoning: true,
      contextLimit: 200_000,
      outputLimit: 32_000
    }),
    model('claude-3-7-sonnet-latest', 'Claude 3.7 Sonnet', {
      reasoning: true,
      contextLimit: 200_000,
      outputLimit: 64_000
    })
  ],
  google: [
    model('gemini-2.5-pro', 'Gemini 2.5 Pro', {
      reasoning: true,
      contextLimit: 1_048_576,
      outputLimit: 65_536
    }),
    model('gemini-2.5-flash', 'Gemini 2.5 Flash', {
      reasoning: true,
      contextLimit: 1_048_576,
      outputLimit: 65_536
    })
  ],
  deepseek: [
    model('deepseek-chat', 'DeepSeek Chat', { contextLimit: 128_000, outputLimit: 8_192 }),
    model('deepseek-reasoner', 'DeepSeek Reasoner', {
      reasoning: true,
      contextLimit: 128_000,
      outputLimit: 64_000
    })
  ],
  'alibaba-cn': [
    model('qwen-plus', 'Qwen Plus', { contextLimit: 131_072, outputLimit: 16_384 }),
    model('qwen-max', 'Qwen Max', { contextLimit: 131_072, outputLimit: 8_192 }),
    model('qwen3-coder-plus', 'Qwen3 Coder Plus', { contextLimit: 1_000_000, outputLimit: 65_536 })
  ],
  zhipuai: [
    model('glm-4.5', 'GLM-4.5', { reasoning: true, contextLimit: 128_000, outputLimit: 96_000 }),
    model('glm-4-plus', 'GLM-4 Plus', { contextLimit: 128_000, outputLimit: 4_096 })
  ],
  'moonshotai-cn': [
    model('kimi-k2-0905-preview', 'Kimi K2', { contextLimit: 256_000, outputLimit: 32_768 }),
    model('moonshot-v1-128k', 'Moonshot v1 128K', { contextLimit: 128_000, outputLimit: 8_192 })
  ],
  'siliconflow-cn': [
    model('deepseek-ai/DeepSeek-V3', 'DeepSeek V3', { contextLimit: 128_000, outputLimit: 8_192 }),
    model('Qwen/Qwen3-32B', 'Qwen3 32B', { reasoning: true, contextLimit: 131_072 })
  ],
  volcengine: [
    model('deepseek-v3-250324', 'DeepSeek V3 (Ark)', {
      contextLimit: 128_000,
      outputLimit: 16_384
    }),
    model('doubao-1-5-pro-32k-250115', 'Doubao 1.5 Pro 32K', { contextLimit: 32_768 })
  ],
  'minimax-cn': [
    model('MiniMax-M1', 'MiniMax M1', { reasoning: true, contextLimit: 1_000_000 }),
    model('MiniMax-Text-01', 'MiniMax Text 01', { contextLimit: 1_000_000 })
  ],
  openrouter: [
    model('anthropic/claude-sonnet-4', 'Claude Sonnet 4', {
      reasoning: true,
      contextLimit: 200_000
    }),
    model('openai/gpt-4.1', 'GPT-4.1', { contextLimit: 1_047_576 }),
    model('google/gemini-2.5-pro', 'Gemini 2.5 Pro', { reasoning: true, contextLimit: 1_048_576 })
  ],
  xai: [
    model('grok-4', 'Grok 4', { reasoning: true, contextLimit: 256_000 }),
    model('grok-3', 'Grok 3', { contextLimit: 131_072 })
  ],
  groq: [
    model('llama-3.3-70b-versatile', 'Llama 3.3 70B Versatile', { contextLimit: 128_000 }),
    model('qwen/qwen3-32b', 'Qwen3 32B', { reasoning: true, contextLimit: 131_072 })
  ],
  ollama: [
    model('qwen3:8b', 'Qwen3 8B', { contextLimit: 32_768 }),
    model('llama3.2:latest', 'Llama 3.2', { contextLimit: 128_000 })
  ],
  lmstudio: [model('qwen2.5-coder-7b-instruct', 'Qwen 2.5 Coder 7B', { contextLimit: 32_768 })]
}

export const SEED_PROVIDERS: AiCatalogProvider[] = Object.entries(CATALOG_PROVIDER_OVERLAYS)
  .filter(([, overlay]) => overlay.featured)
  .sort(([, a], [, b]) => (a.featuredOrder ?? 999) - (b.featuredOrder ?? 999))
  .map(([id, overlay]) => ({
    id,
    name: overlay.name ?? id,
    protocol: overlay.protocol ?? 'openai-compatible',
    defaultBaseUrl: overlay.defaultBaseUrl ?? '',
    docUrl: overlay.docUrl,
    featured: true,
    requiresApiKey: overlay.requiresApiKey ?? true,
    models: SEED_MODELS_BY_PROVIDER[id] ?? []
  }))

export function getFeaturedOrder(providerId: string): number {
  return CATALOG_PROVIDER_OVERLAYS[providerId]?.featuredOrder ?? Number.MAX_SAFE_INTEGER
}

export function getSeedCatalogSnapshot(): AiCatalogSnapshot {
  return {
    source: 'seed',
    providerCount: SEED_PROVIDERS.length,
    providers: SEED_PROVIDERS.map((provider) => ({
      ...provider,
      models: provider.models.map((item) => ({ ...item }))
    }))
  }
}
