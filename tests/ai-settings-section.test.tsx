import { createContext, createElement, useContext, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_AI_WEEKLY_REPORT_SKILL,
  type AiAuthState,
  type AiModelOption,
  type AiSettings
} from '../src/shared/ai'
import type { AiCatalogSnapshot, AiConfiguredProvider } from '../src/shared/ai-providers'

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
    authState: undefined as AiAuthState | undefined,
    settings: undefined as AiSettings | undefined,
    models: [] as AiModelOption[],
    isLoadingAuth: false,
    isLoadingSettings: false,
    isLoadingModels: false,
    isSigningIn: false,
    isSigningOut: false,
    isUpdatingSettings: false,
    isResettingSkill: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    updateSettings: vi.fn(),
    resetSkill: vi.fn(),
    openUsageSettings: vi.fn(),
    refetchModels: vi.fn()
  },
  catalogState: {
    catalog: { source: 'seed', providerCount: 15, providers: [] } as AiCatalogSnapshot,
    providers: [],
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
  modelChange: null as null | ((value: string) => void),
  textareas: new Map<
    string,
    { value: string; onChange?: (event: { target: { value: string } }) => void }
  >(),
  collapsibleDefaultOpen: undefined as boolean | undefined,
  forceCollapsibleOpen: false,
  stateHook: {
    active: false,
    index: 0,
    values: [] as unknown[]
  }
}))

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)) => {
      if (!hoisted.stateHook.active) return actual.useState(initial)
      const idx = hoisted.stateHook.index++
      if (!(idx in hoisted.stateHook.values)) {
        hoisted.stateHook.values[idx] =
          typeof initial === 'function' ? (initial as () => T)() : initial
      }
      const setState = (next: T | ((prev: T) => T)): void => {
        hoisted.stateHook.values[idx] =
          typeof next === 'function'
            ? (next as (prev: T) => T)(hoisted.stateHook.values[idx] as T)
            : next
      }
      return [hoisted.stateHook.values[idx] as T, setState] as const
    }
  }
})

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
    disabled,
    'aria-label': ariaLabel
  }: {
    children?: ReactNode
    onClick?: () => void
    disabled?: boolean
    'aria-label'?: string
  }) => {
    const label = extractText(children).trim()
    if (onClick && !disabled) {
      if (ariaLabel) hoisted.buttonClicks.set(ariaLabel, onClick)
      if (label) hoisted.buttonClicks.set(label, onClick)
    }
    return createElement('button', { disabled, 'aria-label': ariaLabel }, children)
  }
}))

vi.mock('@renderer/components/ui/collapsible', () => {
  const CollapsibleCtx = createContext<{ open: boolean }>({ open: false })
  return {
    Collapsible: ({
      defaultOpen,
      open,
      children,
      'data-testid': dataTestId
    }: {
      defaultOpen?: boolean
      open?: boolean
      children?: ReactNode
      'data-testid'?: string
    }) => {
      hoisted.collapsibleDefaultOpen = defaultOpen
      const isOpen = hoisted.forceCollapsibleOpen || Boolean(open ?? defaultOpen)
      return createElement(
        CollapsibleCtx.Provider,
        { value: { open: isOpen } },
        createElement(
          'div',
          { 'data-testid': dataTestId, 'data-state': isOpen ? 'open' : 'closed' },
          children
        )
      )
    },
    CollapsibleTrigger: ({ children }: { children?: ReactNode }) => children,
    CollapsibleContent: ({ children }: { children?: ReactNode }) => {
      const { open } = useContext(CollapsibleCtx)
      return open ? createElement('div', { 'data-slot': 'collapsible-content' }, children) : null
    }
  }
})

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

vi.mock('@renderer/components/ui/alert-dialog', () => ({
  AlertDialog: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  AlertDialogTrigger: ({ children }: { children?: ReactNode }) => children,
  AlertDialogContent: () => null,
  AlertDialogHeader: () => null,
  AlertDialogTitle: () => null,
  AlertDialogDescription: () => null,
  AlertDialogFooter: () => null,
  AlertDialogCancel: () => null,
  AlertDialogAction: () => null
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
    }) => {
      hoisted.modelChange = onValueChange ?? null
      return createElement(SelectCtx.Provider, { value: { value, onValueChange } }, children)
    },
    SelectTrigger: ({ children }: { children?: ReactNode }) => {
      const ctx = useContext(SelectCtx)
      return createElement(
        'div',
        { 'data-testid': 'model-select', 'data-value': ctx.value ?? '' },
        children
      )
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

vi.mock('@renderer/components/ui/textarea', () => ({
  Textarea: ({
    value,
    onChange,
    'aria-label': ariaLabel
  }: {
    value?: string
    onChange?: (event: { target: { value: string } }) => void
    'aria-label'?: string
  }) => {
    hoisted.textareas.set(ariaLabel ?? 'textarea', { value: value ?? '', onChange })
    return createElement('textarea', { defaultValue: value, 'aria-label': ariaLabel })
  }
}))

import { AiSettingsSection } from '../src/renderer/src/features/ai/AiSettingsSection'

function renderStateful(): string {
  hoisted.stateHook.active = true
  hoisted.stateHook.index = 0
  hoisted.buttonClicks.clear()
  hoisted.textareas.clear()
  try {
    return renderToStaticMarkup(createElement(AiSettingsSection))
  } finally {
    hoisted.stateHook.active = false
  }
}

describe('AiSettingsSection (shadcn)', () => {
  beforeEach(() => {
    hoisted.buttonClicks.clear()
    hoisted.modelChange = null
    hoisted.textareas.clear()
    hoisted.collapsibleDefaultOpen = undefined
    hoisted.forceCollapsibleOpen = false
    hoisted.stateHook.values = []
    hoisted.workbenchState.signIn.mockReset()
    hoisted.workbenchState.signOut.mockReset()
    hoisted.workbenchState.updateSettings.mockReset()
    hoisted.workbenchState.resetSkill.mockReset()
    hoisted.workbenchState.openUsageSettings.mockReset()
    hoisted.workbenchState.models = []
    hoisted.configuredState.providers = []
    hoisted.configuredState.enabledProviders = []
  })

  it('renders signed-out SIWC, providers section, editable polish prompt, and default-collapsed system prompt', () => {
    hoisted.workbenchState.authState = {
      status: 'signed_out',
      planUsageGranted: false,
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.settings = {
      selectedModel: null,
      skill: { content: DEFAULT_AI_WEEKLY_REPORT_SKILL, isCustom: false },
      systemPrompt: { content: DEFAULT_AI_SYSTEM_PROMPT, isCustom: false },
      hasSeenPlanNotice: false
    }

    const html = renderToStaticMarkup(createElement(AiSettingsSection))

    expect(html).toContain('未登录 ChatGPT')
    expect(html).toContain('使用 ChatGPT 登录')
    expect(html).toContain('API Key 供应商与模型目录')
    expect(html).toContain('润色提示词')
    expect(html).toContain('系统提示词')
    expect(html).toContain('控制工具调用与事实约束，默认折叠')
    expect(html).toContain('默认')
    expect(hoisted.collapsibleDefaultOpen).toBe(false)
    expect(hoisted.textareas.get('润色提示词内容')?.value).toBe(DEFAULT_AI_WEEKLY_REPORT_SKILL)
    expect(hoisted.textareas.has('系统提示词内容')).toBe(false)

    hoisted.buttonClicks.get('使用 ChatGPT 登录')?.()
    expect(hoisted.workbenchState.signIn).toHaveBeenCalledTimes(1)
  })

  it('renders signed-in account, model picker, usage link, provider activation switch, and editable polish + expanded system prompts with save/reset', async () => {
    hoisted.workbenchState.authState = {
      status: 'signed_in',
      user: { sub: 'sub-1', name: 'Yliu', email: 'yliu@example.com' },
      planUsageGranted: true,
      hasSeenPlanNotice: true
    }
    hoisted.workbenchState.settings = {
      selectedModel: 'gpt-5',
      activeSource: { kind: 'provider', providerId: 'p-1' },
      skill: { content: '自定义润色风格', isCustom: true },
      systemPrompt: { content: '自定义系统规则', isCustom: true },
      hasSeenPlanNotice: true
    }
    hoisted.workbenchState.models = [
      { slug: 'gpt-5', displayName: 'GPT-5' },
      { slug: 'gpt-5-mini', displayName: 'GPT-5 Mini' }
    ]
    hoisted.forceCollapsibleOpen = true

    const html = renderStateful()

    expect(html).toContain('Yliu')
    expect(html).toContain('yliu@example.com')
    expect(html).toContain('使用 ChatGPT 订阅额度')
    expect(html).toContain('默认分析模型')
    expect(html).toContain('已自定义')
    expect(hoisted.textareas.get('润色提示词内容')?.value).toBe('自定义润色风格')
    expect(hoisted.textareas.get('系统提示词内容')?.value).toBe('自定义系统规则')

    hoisted.buttonClicks.get('设为当前使用')?.()
    expect(hoisted.workbenchState.updateSettings).toHaveBeenCalledWith({
      activeSource: { kind: 'siwc' }
    })

    hoisted.modelChange?.('gpt-5-mini')
    expect(hoisted.workbenchState.updateSettings).toHaveBeenCalledWith({
      selectedModel: 'gpt-5-mini'
    })

    hoisted.buttonClicks.get('管理额度')?.()
    expect(hoisted.workbenchState.openUsageSettings).toHaveBeenCalledTimes(1)

    hoisted.buttonClicks.get('恢复默认润色提示词')?.()
    expect(hoisted.workbenchState.resetSkill).toHaveBeenCalledTimes(1)

    hoisted.buttonClicks.get('恢复默认系统提示词')?.()
    expect(hoisted.workbenchState.updateSettings).toHaveBeenCalledWith({
      systemPrompt: null
    })

    // Edit both prompts and save them independently
    hoisted.textareas.get('润色提示词内容')?.onChange?.({ target: { value: '新的润色提示词' } })
    hoisted.textareas.get('系统提示词内容')?.onChange?.({ target: { value: '新的系统提示词' } })
    renderStateful()

    hoisted.buttonClicks.get('保存润色提示词')?.()
    expect(hoisted.workbenchState.updateSettings).toHaveBeenCalledWith({
      skillContent: '新的润色提示词'
    })

    hoisted.buttonClicks.get('保存系统提示词')?.()
    expect(hoisted.workbenchState.updateSettings).toHaveBeenCalledWith({
      systemPrompt: '新的系统提示词'
    })

    hoisted.buttonClicks.get('退出登录')?.()
    expect(hoisted.workbenchState.signOut).toHaveBeenCalledTimes(1)
  })

  it('shows plan_usage_not_granted warning and hides model selector', () => {
    hoisted.workbenchState.authState = {
      status: 'signed_in',
      user: { sub: 'sub-2', email: 'test@example.com' },
      planUsageGranted: false,
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.settings = {
      selectedModel: null,
      skill: { content: DEFAULT_AI_WEEKLY_REPORT_SKILL, isCustom: false },
      systemPrompt: { content: DEFAULT_AI_SYSTEM_PROMPT, isCustom: false },
      hasSeenPlanNotice: false
    }

    const html = renderToStaticMarkup(createElement(AiSettingsSection))

    expect(html).toContain('尚未授权使用 ChatGPT 订阅额度')
    expect(hoisted.modelChange).toBeNull()
  })
})
