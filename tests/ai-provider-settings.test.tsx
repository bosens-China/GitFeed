import { createContext, createElement, useContext, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AiCatalogProvider,
  AiCatalogSnapshot,
  AiConfiguredProvider,
  AiProviderModelsResult
} from '../src/shared/ai-providers'
import type { AiSettings } from '../src/shared/ai'

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (node && typeof node === 'object' && 'props' in node) {
    return extractText((node as { props?: { children?: ReactNode } }).props?.children)
  }
  return ''
}

const hoisted = vi.hoisted(() => ({
  workbenchState: {
    settings: undefined as AiSettings | undefined,
    isUpdatingSettings: false,
    updateSettings: vi.fn()
  },
  catalogState: {
    catalog: {
      source: 'remote',
      fetchedAt: '2026-12-14T08:30:00.000Z',
      providerCount: 330,
      providers: [] as AiCatalogProvider[]
    } as AiCatalogSnapshot,
    providers: [] as AiCatalogProvider[],
    isLoading: false,
    isRefreshing: false,
    refreshCatalog: vi.fn()
  },
  configuredState: {
    providers: [] as AiConfiguredProvider[],
    enabledProviders: [] as AiConfiguredProvider[],
    isLoading: false,
    isSaving: false,
    isDeleting: false,
    saveProvider: vi.fn(),
    deleteProvider: vi.fn()
  },
  buttonClicks: new Map<string, () => void>(),
  deleteDialogHandlers: new Map<string, () => void>(),
  selectHandlers: new Map<string, { value?: string; onValueChange?: (v: string) => void }>(),
  comboboxByLabel: new Map<
    string,
    {
      value?: string
      options?: Array<{ value: string; label?: ReactNode }>
      onChange?: (value: string) => void
    }
  >(),
  checkboxProps: null as null | { checked?: boolean; onCheckedChange?: (checked: boolean) => void },
  passwordPlaceholder: ''
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? _key
  })
}))

vi.mock('../src/renderer/src/features/ai/useAiWorkbench', () => ({
  useAiWorkbench: () => hoisted.workbenchState
}))

vi.mock('../src/renderer/src/features/ai/useAiProviders', () => ({
  useAiProviderCatalog: () => hoisted.catalogState,
  useAiConfiguredProviders: () => hoisted.configuredState
}))

vi.mock('@renderer/components/ui/button', () => ({
  Button: ({
    children,
    onClick,
    disabled
  }: {
    children?: ReactNode
    onClick?: () => void
    disabled?: boolean
  }) => {
    const label = extractText(children).trim()
    if (label && onClick && !disabled) {
      hoisted.buttonClicks.set(label, onClick)
    }
    return createElement('button', { disabled }, children)
  }
}))

vi.mock('@renderer/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children?: ReactNode }) => children,
  Tooltip: ({ children }: { children?: ReactNode }) => children,
  TooltipTrigger: ({ children }: { children?: ReactNode }) => children,
  TooltipContent: () => null
}))

vi.mock('@renderer/components/ui/dialog', () => ({
  Dialog: ({ open, children }: { open?: boolean; children?: ReactNode }) =>
    open ? createElement('div', { role: 'dialog' }, children) : null,
  DialogContent: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  DialogHeader: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  DialogTitle: ({ children }: { children?: ReactNode }) => createElement('h2', null, children),
  DialogFooter: ({ children }: { children?: ReactNode }) => createElement('div', null, children)
}))

vi.mock('@renderer/components/ui/alert-dialog', () => {
  const TitleRefCtx = createContext<{ title: string }>({ title: '' })
  return {
    AlertDialog: ({ children }: { children?: ReactNode }) =>
      createElement(TitleRefCtx.Provider, { value: { title: '' } }, children),
    AlertDialogTrigger: ({ children }: { children?: ReactNode }) => children,
    AlertDialogContent: ({ children }: { children?: ReactNode }) =>
      createElement('div', { role: 'alertdialog' }, children),
    AlertDialogHeader: ({ children }: { children?: ReactNode }) =>
      createElement('div', null, children),
    AlertDialogTitle: ({ children }: { children?: ReactNode }) => {
      const ctx = useContext(TitleRefCtx)
      ctx.title = extractText(children).trim()
      return createElement('h3', null, children)
    },
    AlertDialogDescription: ({ children }: { children?: ReactNode }) =>
      createElement('p', null, children),
    AlertDialogFooter: ({ children }: { children?: ReactNode }) =>
      createElement('div', null, children),
    AlertDialogCancel: ({ children }: { children?: ReactNode }) =>
      createElement('button', null, children),
    AlertDialogAction: ({ children, onClick }: { children?: ReactNode; onClick?: () => void }) => {
      const ctx = useContext(TitleRefCtx)
      if (ctx.title && onClick) {
        hoisted.deleteDialogHandlers.set(ctx.title, onClick)
      }
      return createElement('button', null, children)
    }
  }
})

vi.mock('@renderer/components/ui/input', () => ({
  Input: ({
    type,
    value,
    placeholder
  }: {
    type?: string
    value?: string
    placeholder?: string
  }) => {
    if (type === 'password') {
      hoisted.passwordPlaceholder = placeholder ?? ''
    }
    return createElement('input', { type: type ?? 'text', defaultValue: value, placeholder })
  }
}))

vi.mock('@renderer/components/ui/checkbox', () => ({
  Checkbox: ({
    checked,
    onCheckedChange
  }: {
    checked?: boolean
    onCheckedChange?: (checked: boolean) => void
  }) => {
    hoisted.checkboxProps = { checked, onCheckedChange }
    return createElement('input', { type: 'checkbox', defaultChecked: Boolean(checked) })
  }
}))

vi.mock('@renderer/components/ui/switch', () => ({
  Switch: ({ checked }: { checked?: boolean }) =>
    createElement('input', { type: 'checkbox', role: 'switch', defaultChecked: Boolean(checked) })
}))

vi.mock('@renderer/components/ui/select', () => {
  const SelectCtx = createContext<{ value?: string; onValueChange?: (v: string) => void }>({})
  return {
    Select: ({
      value,
      onValueChange,
      children
    }: {
      value?: string
      onValueChange?: (v: string) => void
      children?: ReactNode
    }) => createElement(SelectCtx.Provider, { value: { value, onValueChange } }, children),
    SelectTrigger: ({
      'aria-label': ariaLabel,
      children
    }: {
      'aria-label'?: string
      children?: ReactNode
    }) => {
      const ctx = useContext(SelectCtx)
      if (ariaLabel) {
        hoisted.selectHandlers.set(ariaLabel, ctx)
      }
      return createElement('div', { 'data-select': ariaLabel ?? '' }, children)
    },
    SelectValue: () => {
      const ctx = useContext(SelectCtx)
      return createElement('span', null, ctx.value ?? '')
    },
    SelectContent: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
    SelectItem: ({ value, children }: { value: string; children?: ReactNode }) =>
      createElement('div', { 'data-option': value }, children)
  }
})

vi.mock('@renderer/components/ui/combobox', () => ({
  Combobox: (props: {
    'aria-label'?: string
    value?: string
    options?: Array<{ value: string; label?: ReactNode }>
    onChange?: (value: string) => void
    'data-testid'?: string
  }) => {
    if (props['aria-label']) {
      hoisted.comboboxByLabel.set(props['aria-label'], {
        value: props.value,
        options: props.options,
        onChange: props.onChange
      })
    }
    return createElement(
      'div',
      { 'data-testid': props['data-testid'] ?? 'combobox', 'data-value': props.value ?? '' },
      (props.options ?? []).map((opt) =>
        createElement('div', { key: opt.value }, opt.label ?? opt.value)
      )
    )
  }
}))

import { AiProviderEditorModal } from '../src/renderer/src/features/ai/AiProviderEditorModal'
import { AiProviderSettings } from '../src/renderer/src/features/ai/AiProviderSettings'
import {
  buildAiSourceOptions,
  buildProviderSaveInput,
  filterProviderModels,
  formatContextLimit,
  isKeyOptionalProvider,
  parseAiErrorCode,
  resolveEffectiveAiSource
} from '../src/renderer/src/features/ai/chatHelpers'

const sampleCatalogProviders: AiCatalogProvider[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    featured: true,
    requiresApiKey: true,
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat', toolCall: true, contextLimit: 128000 },
      { id: 'deepseek-reasoner', name: 'DeepSeek R1', toolCall: false, contextLimit: 64000 }
    ]
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com',
    featured: true,
    requiresApiKey: true,
    models: [
      { id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5', toolCall: true, contextLimit: 200000 }
    ]
  },
  {
    id: 'ollama',
    name: 'Ollama',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'http://localhost:11434/v1',
    featured: true,
    requiresApiKey: false,
    models: [{ id: 'qwen3:14b', name: 'Qwen 3 14B', toolCall: true, contextLimit: 32768 }]
  },
  {
    id: 'moonshotai-cn',
    name: 'Kimi (Moonshot)',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    featured: false,
    requiresApiKey: true,
    models: [{ id: 'kimi-k2', name: 'Kimi K2', toolCall: true, contextLimit: 131072 }]
  }
]

describe('AiProviderSettings & AiProviderEditorModal (shadcn)', () => {
  const originalWindow = globalThis.window

  beforeEach(() => {
    hoisted.buttonClicks.clear()
    hoisted.deleteDialogHandlers.clear()
    hoisted.selectHandlers.clear()
    hoisted.comboboxByLabel.clear()
    hoisted.checkboxProps = null
    hoisted.passwordPlaceholder = ''
    hoisted.workbenchState.updateSettings.mockReset()
    hoisted.catalogState.refreshCatalog.mockReset()
    hoisted.configuredState.saveProvider.mockReset()
    hoisted.configuredState.deleteProvider.mockReset()
    hoisted.catalogState.providers = sampleCatalogProviders
    hoisted.catalogState.catalog = {
      source: 'remote',
      fetchedAt: '2026-12-14T08:30:00.000Z',
      providerCount: 330,
      providers: sampleCatalogProviders
    }
    hoisted.workbenchState.settings = {
      selectedModel: null,
      activeSource: { kind: 'siwc' },
      skill: { content: 'default', isCustom: false },
      systemPrompt: { content: 'default system', isCustom: false },
      hasSeenPlanNotice: true
    }
  })

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window
    } else {
      globalThis.window = originalWindow
    }
  })

  it('renders catalog status header, refreshes catalog, lists configured providers, sets active, and deletes via AlertDialog', () => {
    const deepseek: AiConfiguredProvider = {
      id: 'p-deepseek',
      catalogId: 'deepseek',
      name: 'DeepSeek',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      hasApiKey: true,
      apiKeyHint: 'sk-...8888',
      defaultModel: 'deepseek-chat',
      enabled: true
    }
    const ollama: AiConfiguredProvider = {
      id: 'p-ollama',
      catalogId: 'ollama',
      name: 'Ollama Local',
      protocol: 'openai-compatible',
      baseUrl: 'http://localhost:11434/v1',
      hasApiKey: false,
      defaultModel: 'qwen3:14b',
      enabled: true
    }
    hoisted.configuredState.providers = [deepseek, ollama]
    hoisted.configuredState.enabledProviders = [deepseek, ollama]

    const html = renderToStaticMarkup(createElement(AiProviderSettings))

    expect(html).toContain('实时目录')
    expect(html).toContain('330')
    expect(html).toContain('DeepSeek')
    expect(html).toContain('sk-...8888')
    expect(html).toContain('deepseek-chat')
    expect(html).toContain('Ollama Local')
    expect(html).toContain('无需密钥')
    expect(html).not.toContain('https://models.dev/logos')

    hoisted.buttonClicks.get('刷新目录')?.()
    expect(hoisted.catalogState.refreshCatalog).toHaveBeenCalledTimes(1)

    hoisted.buttonClicks.get('设为当前使用')?.()
    expect(hoisted.workbenchState.updateSettings).toHaveBeenCalledWith({
      activeSource: { kind: 'provider', providerId: 'p-ollama' }
    })

    hoisted.deleteDialogHandlers.get('删除供应商“DeepSeek”？')?.()
    expect(hoisted.configuredState.deleteProvider).toHaveBeenCalledWith('p-deepseek')
  })

  it('hides active badge on disabled providers and treats custom localhost OpenAI-compatible URLs as key-optional', () => {
    const disabledActive: AiConfiguredProvider = {
      id: 'p-disabled',
      name: 'Disabled Provider',
      protocol: 'openai-compatible',
      baseUrl: 'http://127.0.0.1:11434/v1',
      hasApiKey: false,
      enabled: false,
      isCustom: true
    }
    hoisted.workbenchState.settings = {
      selectedModel: null,
      activeSource: { kind: 'provider', providerId: 'p-disabled' },
      skill: { content: 'default', isCustom: false },
      systemPrompt: { content: 'default system', isCustom: false },
      hasSeenPlanNotice: true
    }
    hoisted.configuredState.providers = [disabledActive]
    hoisted.configuredState.enabledProviders = []

    const html = renderToStaticMarkup(createElement(AiProviderSettings))
    expect(html).toContain('已停用')
    expect(html).not.toContain('>当前使用<')
    expect(html).toMatch(/<button disabled="">.*设为当前使用<\/button>/)
    expect(html).toContain('无需密钥')
    expect(isKeyOptionalProvider('openai-compatible', 'http://localhost:1234/v1', null)).toBe(true)
    expect(isKeyOptionalProvider('openai-compatible', 'https://api.openai.com/v1', null)).toBe(
      false
    )
    expect(
      buildAiSourceOptions({
        isSiwcReady: false,
        enabledProviders: [],
        t: (_k, o) => o?.defaultValue ?? _k
      })
    ).toEqual([])
  })

  it('renders featured chips, catalog search, toolCall filter, and custom model input in Add modal', () => {
    const onSave = vi.fn(async () => undefined)
    const html = renderToStaticMarkup(
      createElement(AiProviderEditorModal, {
        open: true,
        editingProvider: null,
        initialCatalogProvider: sampleCatalogProviders[0],
        catalogProviders: sampleCatalogProviders,
        onCancel: vi.fn(),
        onSave
      })
    )

    expect(html).toContain('热门供应商快速填充')
    expect(html).toContain('自定义供应商')
    expect(html).toContain('DeepSeek')
    expect(html).toContain('Anthropic')
    expect(html).toContain('Ollama')
    expect(html).toContain('仅看支持工具调用')
    expect(html).toContain('实时拉取模型')

    expect(hoisted.checkboxProps?.checked).toBe(true)
    expect(hoisted.comboboxByLabel.get('默认分析模型')?.options?.map((o) => o.value)).toEqual([
      'deepseek-chat'
    ])
    expect(html).toContain('128K')
    expect(html).toContain('工具调用')

    const catalogCombobox = hoisted.comboboxByLabel.get('搜索全部目录供应商')
    expect(catalogCombobox?.options).toHaveLength(4)
  })

  it('keeps existing API key when editing with blank password input and calls live model pull API', async () => {
    const aiListProviderModels = vi.fn(async (): Promise<AiProviderModelsResult> => ({
      source: 'merged',
      models: [
        {
          id: 'deepseek-v4-live',
          name: 'deepseek-v4-live',
          toolCall: true,
          isLiveDiscovered: true,
          contextLimit: 128000
        }
      ]
    }))
    ;(globalThis as unknown as { window: { api: Record<string, unknown> } }).window = {
      api: { aiListProviderModels }
    }

    const editingProvider: AiConfiguredProvider = {
      id: 'p-ds-1',
      catalogId: 'deepseek',
      name: 'DeepSeek Prod',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      hasApiKey: true,
      apiKeyHint: 'sk-...9999',
      defaultModel: 'deepseek-chat',
      enabled: true
    }
    const onSave = vi.fn(async () => undefined)

    renderToStaticMarkup(
      createElement(AiProviderEditorModal, {
        open: true,
        editingProvider,
        catalogProviders: sampleCatalogProviders,
        onCancel: vi.fn(),
        onSave
      })
    )

    expect(hoisted.passwordPlaceholder).toContain('sk-...9999')

    await hoisted.buttonClicks.get('实时拉取模型')?.()
    expect(aiListProviderModels).toHaveBeenCalledWith({
      providerId: 'p-ds-1',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      catalogId: 'deepseek'
    })

    await hoisted.buttonClicks.get('确定')?.()
    expect(onSave).toHaveBeenCalledWith({
      id: 'p-ds-1',
      catalogId: 'deepseek',
      name: 'DeepSeek Prod',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      keepExistingApiKey: true,
      defaultModel: 'deepseek-chat',
      enabled: true,
      isCustom: false
    })
  })

  it('supports pure helpers for keepExistingApiKey, tool_call filtering, custom model IDs, source resolution, and error codes', () => {
    const models = [
      { id: 'm-tool', name: 'Tool Model', toolCall: true, isLiveDiscovered: true },
      { id: 'm-plain', name: 'Plain Model', toolCall: false }
    ]
    expect(filterProviderModels(models, true).map((m) => m.id)).toEqual(['m-tool'])
    expect(filterProviderModels(models, false).map((m) => m.id)).toEqual(['m-tool', 'm-plain'])

    expect(formatContextLimit(128_000)).toBe('128K')
    expect(formatContextLimit(1_000_000)).toBe('1M')

    const customModelPayload = buildProviderSaveInput({
      editingProvider: {
        id: 'p1',
        name: 'Custom',
        protocol: 'anthropic',
        baseUrl: 'https://proxy.example.com',
        hasApiKey: true,
        enabled: true
      },
      name: 'Custom',
      protocol: 'anthropic',
      baseUrl: 'https://proxy.example.com',
      apiKey: '   ',
      defaultModel: 'claude-brand-new-2026',
      enabled: true,
      isCustom: true
    })
    expect(customModelPayload).toMatchObject({
      id: 'p1',
      keepExistingApiKey: true,
      defaultModel: 'claude-brand-new-2026'
    })
    expect(customModelPayload.apiKey).toBeUndefined()

    expect(
      resolveEffectiveAiSource({
        configuredSource: { kind: 'siwc' },
        isSiwcSignedIn: false,
        isSiwcGranted: false,
        enabledProviders: [
          {
            id: 'p1',
            name: 'DeepSeek',
            protocol: 'openai-compatible',
            baseUrl: 'https://api.deepseek.com/v1',
            hasApiKey: true,
            enabled: true
          }
        ]
      })
    ).toEqual({ kind: 'provider', providerId: 'p1' })

    expect(parseAiErrorCode(undefined, 'invalid_api_key: 401')).toBe('invalid_api_key')
    expect(parseAiErrorCode(undefined, 'provider_not_configured')).toBe('provider_not_configured')
    expect(parseAiErrorCode(undefined, 'rate_limited: 429')).toBe('rate_limited')
  })
})
