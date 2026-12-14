import { createContext, createElement, useContext, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { EventType } from '@ag-ui/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHATGPT_USAGE_SETTINGS_URL,
  toAiCommitDigest,
  type AiAgUiStreamPayload,
  type AiAuthState,
  type AiModelOption,
  type AiRunScope,
  type AiSettings
} from '../src/shared/ai'
import type { AiCatalogModel, AiConfiguredProvider } from '../src/shared/ai-providers'
import { commitPreviewLink } from '../src/shared/markdown'
import type { CommitItem } from '../src/shared/models'

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (node && typeof node === 'object' && 'props' in node) {
    return extractText((node as { props?: { children?: ReactNode } }).props?.children)
  }
  return ''
}

const hoisted = vi.hoisted(() => ({
  openCommit: vi.fn(),
  routerNavigate: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  effectHook: {
    active: false,
    stateIndex: 0,
    refIndex: 0,
    states: [] as unknown[],
    refs: [] as Array<{ current: unknown }>,
    effects: [] as Array<() => void | (() => void)>
  },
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
  providersState: {
    providers: [] as AiConfiguredProvider[],
    enabledProviders: [] as AiConfiguredProvider[],
    isLoading: false,
    isSaving: false,
    isDeleting: false,
    saveProvider: vi.fn(),
    deleteProvider: vi.fn()
  },
  providerModelsState: {
    result: { models: [] as AiCatalogModel[], source: 'live' as const },
    models: [] as AiCatalogModel[],
    source: 'live' as const,
    warning: undefined as string | undefined,
    isLoading: false,
    isFetching: false,
    refetch: vi.fn()
  },
  lastUseAiChatParams: null as Record<string, unknown> | null,
  chatState: {
    turns: [] as Array<Record<string, unknown>>,
    isRunning: false,
    snapshot: null as Record<string, unknown> | null,
    latestReportMarkdown: '',
    sendMessage: vi.fn(),
    retryLastTurn: vi.fn(),
    cancelRun: vi.fn(),
    resetConversation: vi.fn()
  },
  buttonClicks: new Map<string, () => void>(),
  selectHandlers: new Map<string, { value?: string; onValueChange?: (value: string) => void }>(),
  comboboxProps: null as null | { value?: string; options?: unknown[]; freeSolo?: boolean },
  composerTextareaProps: null as null | {
    placeholder?: string
    disabled?: boolean
    onChange?: (event: { target: { value: string } }) => void
    onKeyDown?: (event: {
      key: string
      shiftKey?: boolean
      nativeEvent: { isComposing: boolean }
      preventDefault: () => void
    }) => void
  },
  modalOpen: false
}))

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)) => {
      if (!hoisted.effectHook.active) return actual.useState(initial)
      const idx = hoisted.effectHook.stateIndex++
      if (!(idx in hoisted.effectHook.states)) {
        hoisted.effectHook.states[idx] =
          typeof initial === 'function' ? (initial as () => T)() : initial
      }
      const setState = (next: T | ((prev: T) => T)): void => {
        hoisted.effectHook.states[idx] =
          typeof next === 'function'
            ? (next as (prev: T) => T)(hoisted.effectHook.states[idx] as T)
            : next
      }
      return [hoisted.effectHook.states[idx] as T, setState] as const
    },
    useRef: <T,>(initial: T) => {
      if (!hoisted.effectHook.active) return actual.useRef(initial)
      const idx = hoisted.effectHook.refIndex++
      if (!(idx in hoisted.effectHook.refs)) {
        hoisted.effectHook.refs[idx] = { current: initial }
      }
      return hoisted.effectHook.refs[idx] as { current: T }
    },
    useEffect: (cb: () => void | (() => void), deps?: readonly unknown[]) => {
      if (hoisted.effectHook.active) {
        hoisted.effectHook.effects.push(cb)
        return
      }
      return actual.useEffect(cb, deps)
    }
  }
})

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? _key,
    i18n: { resolvedLanguage: 'zh' }
  })
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ navigate: hoisted.routerNavigate })
}))

vi.mock('sonner', () => ({
  toast: {
    success: hoisted.toastSuccess,
    error: hoisted.toastError,
    info: hoisted.toastInfo
  }
}))

vi.mock('../src/renderer/src/features/commits/CommitInspectionContext', () => ({
  useCommitInspection: () => ({
    selection: null,
    openCommit: hoisted.openCommit,
    closeCommit: vi.fn()
  })
}))

vi.mock('../src/renderer/src/features/ai/useAiWorkbench', () => ({
  useAiWorkbench: () => hoisted.workbenchState
}))

vi.mock('../src/renderer/src/features/ai/useAiProviders', () => ({
  useAiConfiguredProviders: () => hoisted.providersState,
  useAiProviderModels: () => hoisted.providerModelsState
}))

vi.mock('../src/renderer/src/features/ai/useAiChat', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/renderer/src/features/ai/useAiChat')>()
  return {
    ...actual,
    useAiChat: (params: Record<string, unknown>) => {
      hoisted.lastUseAiChatParams = params
      return hoisted.chatState
    }
  }
})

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
    const label = extractText(children).trim() || ariaLabel || ''
    if (label && onClick && !disabled) {
      hoisted.buttonClicks.set(label, onClick)
    }
    return createElement('button', { disabled, 'aria-label': ariaLabel }, children)
  }
}))

vi.mock('@renderer/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children?: ReactNode }) => children,
  Tooltip: ({ children }: { children?: ReactNode }) => children,
  TooltipTrigger: ({ children }: { children?: ReactNode }) => children,
  TooltipContent: () => null
}))

vi.mock('@renderer/components/ui/dialog', () => ({
  Dialog: ({ open, children }: { open?: boolean; children?: ReactNode }) => {
    hoisted.modalOpen = Boolean(open)
    return open ? createElement('div', { role: 'dialog' }, children) : null
  },
  DialogContent: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  DialogHeader: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  DialogTitle: ({ children }: { children?: ReactNode }) => createElement('h2', null, children),
  DialogFooter: ({ children }: { children?: ReactNode }) => createElement('div', null, children)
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
      return createElement(
        'div',
        { 'data-select': ariaLabel ?? '', 'data-value': ctx.value ?? '' },
        children
      )
    },
    SelectValue: ({ placeholder }: { placeholder?: string }) => {
      const ctx = useContext(SelectCtx)
      return createElement('span', null, ctx.value || placeholder || '')
    },
    SelectContent: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
    SelectItem: ({ value, children }: { value: string; children?: ReactNode }) =>
      createElement('div', { 'data-option': value }, children)
  }
})

vi.mock('@renderer/components/ui/combobox', () => ({
  Combobox: ({
    value,
    options,
    placeholder,
    freeSolo,
    'data-testid': dataTestId
  }: {
    value?: string
    options?: Array<{ value: string; label?: ReactNode }>
    placeholder?: string
    freeSolo?: boolean
    'data-testid'?: string
  }) => {
    hoisted.comboboxProps = { value, options, freeSolo }
    return createElement(
      'div',
      { 'data-testid': dataTestId ?? 'combobox', 'data-value': value ?? '' },
      placeholder,
      (options ?? []).map((opt) =>
        createElement('span', { key: opt.value }, opt.label ?? opt.value)
      )
    )
  }
}))

vi.mock('@renderer/components/ui/textarea', () => ({
  Textarea: (props: {
    value?: string
    placeholder?: string
    disabled?: boolean
    onChange?: (event: { target: { value: string } }) => void
    onKeyDown?: (event: {
      key: string
      shiftKey?: boolean
      nativeEvent: { isComposing: boolean }
      preventDefault: () => void
    }) => void
  }) => {
    hoisted.composerTextareaProps = props
    return createElement('textarea', {
      defaultValue: props.value,
      placeholder: props.placeholder,
      disabled: props.disabled
    })
  }
}))

import { GitFeedIpcAgent } from '../src/renderer/src/features/ai/ipcAgent'
import { AiAnalysisChat } from '../src/renderer/src/features/ai/AiAnalysisChat'
import { AiMarkdownContent } from '../src/renderer/src/features/ai/AiMarkdownContent'
import {
  buildAiStarterPrompts,
  buildRetryTurnPlan,
  getAiPeriodMeta,
  looksLikeToolError,
  parseAiErrorCode,
  resolveAiAutoRunAction,
  stripCommitPreviewLinks,
  stripIpcErrorPrefix
} from '../src/renderer/src/features/ai/chatHelpers'
import enLocale from '../src/renderer/src/i18n/locales/en.json'
import zhLocale from '../src/renderer/src/i18n/locales/zh.json'

const sampleCommit: CommitItem = {
  hash: 'abcdef1234567890abcdef1234567890abcdef12',
  shortHash: 'abcdef1',
  authorName: 'yliu',
  authorEmail: 'yliu@example.com',
  authoredAt: '2026-12-10T09:00:00.000Z',
  message: 'feat(ai): add right-pane diff inspection',
  isMerge: false,
  branch: 'main',
  repoId: '/repos/GitFeed',
  repoName: 'GitFeed',
  files: []
}

const sampleScope: AiRunScope = {
  kind: 'project',
  title: 'GitFeed 工作周报',
  timeRangeLabel: '2026-12-07 ~ 2026-12-11',
  repoId: '/repos/GitFeed',
  repoName: 'GitFeed',
  language: 'zh'
}

const sampleProvider: AiConfiguredProvider = {
  id: 'deepseek-1',
  catalogId: 'deepseek',
  name: 'DeepSeek',
  protocol: 'openai-compatible',
  baseUrl: 'https://api.deepseek.com/v1',
  hasApiKey: true,
  apiKeyHint: 'sk-...4321',
  defaultModel: 'deepseek-chat',
  enabled: true
}

describe('GitFeedIpcAgent (AG-UI over Electron IPC)', () => {
  const originalWindow = globalThis.window

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window
    } else {
      globalThis.window = originalWindow
    }
  })

  it('streams AG-UI text, tool calls, state snapshot, source, and completion via AbstractAgent.runAgent', async () => {
    let listener: ((payload: AiAgUiStreamPayload) => void) | null = null
    const unsubscribeSpy = vi.fn(() => {
      listener = null
    })
    const aiRunStart = vi.fn(async (request) => {
      queueMicrotask(() => {
        const emit = (event: AiAgUiStreamPayload['event']): void => {
          listener?.({ runId: request.runId, threadId: request.threadId, event })
        }
        emit({ type: EventType.RUN_STARTED, threadId: request.threadId, runId: request.runId })
        emit({
          type: EventType.TOOL_CALL_START,
          toolCallId: 'tc-1',
          toolCallName: 'get_commit_diff'
        })
        emit({
          type: EventType.TOOL_CALL_ARGS,
          toolCallId: 'tc-1',
          delta: '{"repoId":"/repos/GitFeed","hash":"abcdef1"}'
        })
        emit({ type: EventType.TOOL_CALL_END, toolCallId: 'tc-1' })
        emit({
          type: EventType.TOOL_CALL_RESULT,
          messageId: 'tool-msg-1',
          toolCallId: 'tc-1',
          content: 'diff --git a/a.ts b/a.ts',
          role: 'tool'
        })
        emit({ type: EventType.TEXT_MESSAGE_START, messageId: 'msg-1', role: 'assistant' })
        emit({ type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'msg-1', delta: '完成 AI 分析' })
        emit({ type: EventType.TEXT_MESSAGE_END, messageId: 'msg-1' })
        emit({
          type: EventType.STATE_SNAPSHOT,
          snapshot: { phase: 'completed', reportMarkdown: '完成 AI 分析' }
        })
        emit({ type: EventType.RUN_FINISHED, threadId: request.threadId, runId: request.runId })
      })
      return { runId: request.runId, threadId: request.threadId, model: 'deepseek-chat' }
    })
    const aiRunCancel = vi.fn(async () => ({ canceled: true }))

    ;(globalThis as unknown as { window: { api: Record<string, unknown> } }).window = {
      api: {
        onAiAgUiEvent: (cb: (payload: AiAgUiStreamPayload) => void) => {
          listener = cb
          return unsubscribeSpy
        },
        aiRunStart,
        aiRunCancel
      }
    }

    const digest = toAiCommitDigest(sampleCommit)
    expect(digest).not.toBeNull()

    const agent = new GitFeedIpcAgent({
      threadId: 'thread-1',
      scope: sampleScope,
      commits: digest ? [digest] : [],
      model: 'deepseek-chat',
      source: { kind: 'provider', providerId: 'deepseek-1' }
    })
    agent.addMessage({ id: 'u-1', role: 'user', content: '生成本周周报' })

    const seenEvents: string[] = []
    let receivedDelta = ''
    let toolResultContent = ''

    await agent.runAgent(
      { runId: 'run-1' },
      {
        onEvent: ({ event }) => {
          seenEvents.push(event.type)
        },
        onTextMessageContentEvent: ({ event }) => {
          receivedDelta += event.delta
        },
        onToolCallResultEvent: ({ event }) => {
          toolResultContent = event.content
        }
      }
    )

    expect(aiRunStart).toHaveBeenCalledTimes(1)
    expect(aiRunStart.mock.calls[0][0]).toMatchObject({
      threadId: 'thread-1',
      runId: 'run-1',
      model: 'deepseek-chat',
      source: { kind: 'provider', providerId: 'deepseek-1' },
      scope: sampleScope
    })
    expect(receivedDelta).toBe('完成 AI 分析')
    expect(toolResultContent).toBe('diff --git a/a.ts b/a.ts')
    expect(seenEvents).toContain(EventType.TOOL_CALL_START)
    expect(seenEvents).toContain(EventType.STATE_SNAPSHOT)
    expect(seenEvents).toContain(EventType.RUN_FINISHED)
    expect(unsubscribeSpy).toHaveBeenCalledTimes(1)
    expect(aiRunCancel).not.toHaveBeenCalled()
  })

  it('invokes aiRunCancel when abortRun is called during an active run', async () => {
    let resolveStarted: (() => void) | null = null
    const started = new Promise<void>((resolve) => {
      resolveStarted = resolve
    })
    const unsubscribeSpy = vi.fn()
    const aiRunCancel = vi.fn(async () => ({ canceled: true }))
    ;(globalThis as unknown as { window: { api: Record<string, unknown> } }).window = {
      api: {
        onAiAgUiEvent: () => unsubscribeSpy,
        aiRunStart: vi.fn(async (req) => {
          resolveStarted?.()
          return { runId: req.runId, threadId: req.threadId, model: 'gpt-5' }
        }),
        aiRunCancel
      }
    }

    const agent = new GitFeedIpcAgent({ threadId: 'thread-2', scope: sampleScope, commits: [] })
    agent.addMessage({ id: 'u-2', role: 'user', content: '测试取消' })

    const runPromise = agent.runAgent({ runId: 'run-cancel' })
    await started
    agent.abortRun()
    await runPromise

    expect(aiRunCancel).toHaveBeenCalledWith('run-cancel')
    expect(unsubscribeSpy).toHaveBeenCalledTimes(1)
  })
})

describe('AiMarkdownContent & stripCommitPreviewLinks', () => {
  beforeEach(() => {
    hoisted.openCommit.mockClear()
    hoisted.buttonClicks.clear()
  })

  it('opens matching commit in right diff panel when clicking #commit links', () => {
    const link = commitPreviewLink(sampleCommit)
    const markdown = `- 完成右侧 Diff 面板重构 ([\`abcdef1\`](${link}))\n- 普通文本 \`abcdef1\` 不应自动变成按钮`
    renderToStaticMarkup(createElement(AiMarkdownContent, { markdown, commits: [sampleCommit] }))

    expect(hoisted.buttonClicks.has('abcdef1')).toBe(true)
    hoisted.buttonClicks.get('abcdef1')?.()
    expect(hoisted.openCommit).toHaveBeenCalledWith(sampleCommit)
  })

  it('strips internal #commit preview wrappers for SHA-1 and SHA-256 hashes', () => {
    const link = commitPreviewLink(sampleCommit)
    expect(stripCommitPreviewLinks(`- 完成功能 ([\`abcdef1\`](${link}))`)).toBe(
      '- 完成功能 (`abcdef1`)'
    )
    const sha256 = 'a'.repeat(64)
    expect(stripCommitPreviewLinks(`- SHA256 ([\`${sha256}\`](#commit/%2Frepo/${sha256}))`)).toBe(
      `- SHA256 (\`${sha256}\`)`
    )
  })

  it('renders ordered lists without list-disc on li items and unordered lists with list-disc on ul', () => {
    const html = renderToStaticMarkup(
      createElement(AiMarkdownContent, {
        markdown: '1. 第一项\n2. 第二项\n\n- 无序项',
        commits: []
      })
    )
    expect(html).toContain('list-decimal')
    expect(html).toContain('list-disc')
    expect(html).not.toMatch(/<li[^>]*list-disc/)
  })

  it('detects Tool error prefix, parses model_unavailable, strips IPC prefix, and retries without duplicating user turn', () => {
    expect(looksLikeToolError('Tool error: commit not found')).toBe(true)
    expect(looksLikeToolError('diff --git a/a.ts b/a.ts')).toBe(false)
    expect(parseAiErrorCode(undefined, 'model_unavailable: gpt-x')).toBe('model_unavailable')
    expect(
      stripIpcErrorPrefix("Error invoking remote method 'ai:runStart': Error: 请先登录 ChatGPT")
    ).toBe('请先登录 ChatGPT')

    const plan = buildRetryTurnPlan([
      { id: 'u1', role: 'user', content: '第一轮问题', createdAt: 't1', status: 'done' },
      { id: 'a1', role: 'assistant', content: '第一轮回答', createdAt: 't2', status: 'done' },
      { id: 'u2', role: 'user', content: '精简为 5 条', createdAt: 't3', status: 'done' },
      {
        id: 'a2',
        role: 'assistant',
        content: '',
        createdAt: 't4',
        status: 'error',
        errorCode: 'usage_limit_exceeded'
      }
    ])
    expect(plan?.preservedTurns.map((t) => t.id)).toEqual(['u1', 'a1', 'u2'])
    expect(plan?.agentMessages.map((m) => `${m.role}:${m.content}`)).toEqual([
      'user:第一轮问题',
      'assistant:第一轮回答',
      'user:精简为 5 条'
    ])

    const prompts = buildAiStarterPrompts((_k, opts) => opts?.defaultValue ?? _k)
    expect(prompts).toHaveLength(3)
    expect(prompts.map((item) => item.prompt)).toEqual([
      '润色下当前工作汇报',
      '压缩成 5 条以内重点',
      '梳理核心进展与风险'
    ])
  })
})

describe('AiAnalysisChat UI states (shadcn right-panel native)', () => {
  beforeEach(() => {
    hoisted.openCommit.mockClear()
    hoisted.routerNavigate.mockReset()
    hoisted.buttonClicks.clear()
    hoisted.selectHandlers.clear()
    hoisted.comboboxProps = null
    hoisted.composerTextareaProps = null
    hoisted.modalOpen = false
    hoisted.lastUseAiChatParams = null
    hoisted.workbenchState.signIn.mockReset()
    hoisted.workbenchState.updateSettings.mockReset()
    hoisted.workbenchState.openUsageSettings.mockReset()
    hoisted.providersState.providers = []
    hoisted.providersState.enabledProviders = []
    hoisted.providerModelsState.models = []
    hoisted.providerModelsState.refetch.mockReset()
    hoisted.chatState.sendMessage.mockReset()
    hoisted.chatState.retryLastTurn.mockReset()
    hoisted.chatState.cancelRun.mockReset()
    hoisted.chatState.resetConversation.mockReset()
    hoisted.chatState.turns = []
    hoisted.chatState.isRunning = false
    hoisted.chatState.latestReportMarkdown = ''
  })

  it('shows both Continue with ChatGPT and Configure API Key Provider when unconfigured', () => {
    hoisted.workbenchState.authState = {
      status: 'signed_out',
      planUsageGranted: false,
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.signIn.mockResolvedValue({
      ok: true,
      authState: { status: 'signed_in', planUsageGranted: true, hasSeenPlanNotice: false }
    })

    const html = renderToStaticMarkup(
      createElement(AiAnalysisChat, { scope: sampleScope, commits: [sampleCommit] })
    )

    expect(html).toContain('h-full min-h-0 flex-col overflow-hidden bg-background')
    expect(html).toContain('使用 AI 润色分析周报')
    expect(html).toContain('GitFeed 默认完全在本地运行')
    expect(html).toContain('使用 ChatGPT 登录')
    expect(html).toContain('配置 API Key 供应商')

    hoisted.buttonClicks.get('使用 ChatGPT 登录')?.()
    expect(hoisted.workbenchState.signIn).toHaveBeenCalledTimes(1)

    hoisted.buttonClicks.get('配置 API Key 供应商')?.()
    expect(hoisted.routerNavigate).toHaveBeenCalledWith({ to: '/settings' })
  })

  it('shows re-authorization alert and settings shortcut when plan usage scope was not granted and no provider exists', () => {
    hoisted.workbenchState.authState = {
      status: 'signed_in',
      planUsageGranted: false,
      hasSeenPlanNotice: false
    }

    const html = renderToStaticMarkup(
      createElement(AiAnalysisChat, { scope: sampleScope, commits: [sampleCommit] })
    )

    expect(html).toContain('尚未授权使用 ChatGPT 订阅额度')
    expect(html).toContain('重新授权 ChatGPT')
    expect(html).toContain('前往设置检查')
    hoisted.buttonClicks.get('前往设置检查')?.()
    expect(hoisted.routerNavigate).toHaveBeenCalledWith({ to: '/settings' })
  })

  it('does not trap user on plan_usage_not_granted when SIWC lacks grant but an enabled API Key provider exists', () => {
    hoisted.workbenchState.authState = {
      status: 'signed_in',
      planUsageGranted: false,
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.settings = {
      selectedModel: 'gpt-5',
      activeSource: { kind: 'siwc' },
      skill: { content: 'default', isCustom: false },
      systemPrompt: { content: 'default system', isCustom: false },
      hasSeenPlanNotice: false
    }
    hoisted.providersState.providers = [sampleProvider]
    hoisted.providersState.enabledProviders = [sampleProvider]
    hoisted.providerModelsState.models = [
      { id: 'deepseek-chat', name: 'DeepSeek Chat', toolCall: true }
    ]

    const html = renderToStaticMarkup(
      createElement(AiAnalysisChat, { scope: sampleScope, commits: [sampleCommit] })
    )

    expect(html).toContain('立即生成工作汇报')
    expect(html).not.toContain('尚未授权使用 ChatGPT 订阅额度')
    expect(hoisted.lastUseAiChatParams).toMatchObject({
      model: 'deepseek-chat',
      source: { kind: 'provider', providerId: 'deepseek-1' }
    })
  })

  it('omits whitespace-only model IDs and shows Spinner while settings are loading', () => {
    hoisted.workbenchState.isLoadingSettings = true
    const loadingHtml = renderToStaticMarkup(
      createElement(AiAnalysisChat, { scope: sampleScope, commits: [sampleCommit] })
    )
    expect(loadingHtml).toContain('data-slot="spinner"')
    hoisted.workbenchState.isLoadingSettings = false

    hoisted.workbenchState.authState = {
      status: 'signed_out',
      planUsageGranted: false,
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.settings = {
      selectedModel: null,
      activeSource: { kind: 'provider', providerId: 'blank-model' },
      skill: { content: 'default', isCustom: false },
      systemPrompt: { content: 'default system', isCustom: false },
      hasSeenPlanNotice: false
    }
    const blankProvider: AiConfiguredProvider = {
      ...sampleProvider,
      id: 'blank-model',
      defaultModel: '   '
    }
    hoisted.providersState.providers = [blankProvider]
    hoisted.providersState.enabledProviders = [blankProvider]
    hoisted.providerModelsState.models = []

    renderToStaticMarkup(
      createElement(AiAnalysisChat, { scope: sampleScope, commits: [sampleCommit] })
    )
    expect(hoisted.lastUseAiChatParams?.model).toBeUndefined()
  })

  it('allows chatting with an API Key provider when SIWC is signed out and hides ChatGPT plan badge', () => {
    hoisted.workbenchState.authState = {
      status: 'signed_out',
      planUsageGranted: false,
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.settings = {
      selectedModel: 'gpt-5',
      activeSource: { kind: 'siwc' },
      skill: { content: 'default', isCustom: false },
      systemPrompt: { content: 'default system', isCustom: false },
      hasSeenPlanNotice: false
    }
    hoisted.providersState.providers = [sampleProvider]
    hoisted.providersState.enabledProviders = [sampleProvider]
    hoisted.providerModelsState.models = [
      {
        id: 'deepseek-chat',
        name: 'DeepSeek Chat',
        toolCall: true,
        isLiveDiscovered: true,
        contextLimit: 128000
      }
    ]

    const html = renderToStaticMarkup(
      createElement(AiAnalysisChat, { scope: sampleScope, commits: [sampleCommit] })
    )

    expect(html).toContain('立即生成工作汇报')
    expect(html).toContain('deepseek-chat')
    expect(html).toContain('工具')
    expect(html).toContain('新')
    expect(html).toContain('128K')
    expect(hoisted.comboboxProps?.freeSolo).toBe(true)
    expect(html).not.toContain('使用 ChatGPT 订阅额度')
    expect(html).not.toContain('管理额度')
    expect(hoisted.modalOpen).toBe(false)
    expect(hoisted.lastUseAiChatParams).toMatchObject({
      model: 'deepseek-chat',
      source: { kind: 'provider', providerId: 'deepseek-1' }
    })

    hoisted.buttonClicks.get('实时刷新模型列表')?.()
    expect(hoisted.providerModelsState.refetch).toHaveBeenCalledTimes(1)
  })

  it('switches between SIWC and API Key provider sources and handles new provider error alerts', () => {
    hoisted.workbenchState.authState = {
      status: 'signed_in',
      user: { sub: 'u1', name: 'yliu' },
      planUsageGranted: true,
      hasSeenPlanNotice: true
    }
    hoisted.workbenchState.settings = {
      selectedModel: 'gpt-5',
      activeSource: { kind: 'siwc' },
      skill: { content: 'default', isCustom: false },
      systemPrompt: { content: 'default system', isCustom: false },
      hasSeenPlanNotice: true
    }
    hoisted.workbenchState.models = [{ slug: 'gpt-5', displayName: 'GPT-5' }]
    hoisted.providersState.providers = [sampleProvider]
    hoisted.providersState.enabledProviders = [sampleProvider]
    hoisted.chatState.turns = [
      { id: 'u1', role: 'user', content: '生成周报', createdAt: 't1' },
      {
        id: 'a1',
        role: 'assistant',
        content: '',
        createdAt: 't2',
        status: 'error',
        errorCode: 'invalid_api_key',
        errorMessage: '401 Unauthorized'
      },
      {
        id: 'a2',
        role: 'assistant',
        content: '',
        createdAt: 't3',
        status: 'error',
        errorCode: 'rate_limited'
      },
      {
        id: 'a3',
        role: 'assistant',
        content: '',
        createdAt: 't4',
        status: 'error',
        errorCode: 'provider_not_configured'
      }
    ]

    const html = renderToStaticMarkup(
      createElement(AiAnalysisChat, { scope: sampleScope, commits: [sampleCommit] })
    )

    expect(html).toContain('API Key 无效或权限不足')
    expect(html).toContain('401 Unauthorized')
    expect(html).toContain('模型服务触发频率限制')
    expect(html).toContain('AI 供应商尚未配置或已停用')
    expect(html).toContain('前往设置检查')

    hoisted.selectHandlers.get('选择 AI 来源')?.onValueChange?.('provider:deepseek-1')
    expect(hoisted.workbenchState.updateSettings).toHaveBeenCalledWith(
      { activeSource: { kind: 'provider', providerId: 'deepseek-1' } },
      { silent: true }
    )

    hoisted.buttonClicks.get('前往设置检查')?.()
    expect(hoisted.routerNavigate).toHaveBeenCalledWith({ to: '/settings' })
  })

  it('renders collapsible tool trace, clickable commit links, first-sign-in modal, composer, and 429 recovery', () => {
    hoisted.workbenchState.authState = {
      status: 'signed_in',
      user: { sub: 'u1', name: 'yliu', email: 'yliu@example.com' },
      planUsageGranted: true,
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.settings = {
      selectedModel: 'gpt-5',
      activeSource: { kind: 'siwc' },
      skill: { content: 'default skill', isCustom: false },
      systemPrompt: { content: 'default system', isCustom: false },
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.models = [{ slug: 'gpt-5', displayName: 'GPT-5' }]

    const commitLink = commitPreviewLink(sampleCommit)
    hoisted.chatState.turns = [
      { id: 'u-1', role: 'user', content: '生成本周周报', createdAt: '2026-12-11T00:00:00Z' },
      {
        id: 'a-1',
        role: 'assistant',
        content: `### 核心进展\n- **面板重构**：完成右侧 Diff 面板 ([\`abcdef1\`](${commitLink}))`,
        createdAt: '2026-12-11T00:00:01Z',
        status: 'error',
        errorCode: 'usage_limit_exceeded',
        toolSteps: [
          {
            id: 'tc-1',
            toolName: 'get_commit_diff',
            argsText: '{}',
            parsedArgs: { hash: sampleCommit.hash },
            status: 'success',
            resultSummary: '+20 -5 src/router.tsx'
          },
          {
            id: 'tc-2',
            toolName: 'read_repo_file',
            argsText: '{}',
            parsedArgs: { filePath: 'missing.ts', ref: 'HEAD' },
            status: 'error',
            resultSummary: 'Tool error: file not found'
          }
        ]
      }
    ]
    hoisted.chatState.latestReportMarkdown = '### 核心进展'

    const html = renderToStaticMarkup(
      createElement(AiAnalysisChat, {
        scope: sampleScope,
        commits: [sampleCommit],
        inRightPanel: false
      })
    )

    expect(hoisted.modalOpen).toBe(true)
    expect(html).toContain('h-[clamp(440px,calc(100vh-300px),760px)]')
    expect(html).toContain('正在使用你的 ChatGPT 订阅额度')
    expect(html).toContain('使用 ChatGPT 订阅额度')
    expect(html).toContain('ChatGPT 订阅额度已达上限')
    expect(html).toContain('data-testid="ai-tool-trace"')
    expect(html).toContain('data-tool-name="get_commit_diff" data-status="success"')
    expect(html).toContain('查看提交 Diff')
    expect(html).toContain('data-tool-name="read_repo_file" data-status="error"')
    expect(html).toContain('读取仓库文件')
    expect(html).toContain('data-testid="ai-chat-composer"')
    expect(hoisted.composerTextareaProps).not.toBeNull()

    hoisted.buttonClicks.get('abcdef1')?.()
    expect(hoisted.openCommit).toHaveBeenCalledWith(sampleCommit)
    hoisted.buttonClicks.get('管理额度')?.()
    expect(hoisted.workbenchState.openUsageSettings).toHaveBeenCalledTimes(1)
    hoisted.buttonClicks.get('重试')?.()
    expect(hoisted.chatState.retryLastTurn).toHaveBeenCalledTimes(1)
    expect(hoisted.chatState.sendMessage).not.toHaveBeenCalled()
    expect(CHATGPT_USAGE_SETTINGS_URL).toBe('https://chatgpt.com/settings/usage')
  })

  it('renders quarter period copy (季报) and supports Chinese/English getAiPeriodMeta & starter prompts', () => {
    const lookupLocale = (
      dict: Record<string, unknown>,
      key: string,
      opts?: { defaultValue?: string; [k: string]: unknown }
    ): string => {
      const value = key
        .split('.')
        .reduce<unknown>(
          (acc, part) =>
            acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[part] : undefined,
          dict
        )
      let text = typeof value === 'string' ? value : (opts?.defaultValue ?? key)
      if (opts) {
        for (const [k, v] of Object.entries(opts)) {
          if (k !== 'defaultValue') text = text.replaceAll(`{{${k}}}`, String(v))
        }
      }
      return text
    }

    const quarterZh = getAiPeriodMeta('quarter', (k, opts) => lookupLocale(zhLocale, k, opts))
    expect(quarterZh).toEqual({
      periodKind: 'quarter',
      reportName: '季报',
      actionLabel: 'AI 生成季报',
      panelTitle: 'AI 季报整理',
      defaultPrompt: '润色下季报'
    })

    const weekZh = getAiPeriodMeta('week', (k, opts) => lookupLocale(zhLocale, k, opts))
    expect(weekZh.defaultPrompt).toBe('润色下周报')
    expect(getAiPeriodMeta('day', (k, opts) => lookupLocale(zhLocale, k, opts)).defaultPrompt).toBe(
      '润色下日报'
    )
    expect(
      getAiPeriodMeta('month', (k, opts) => lookupLocale(zhLocale, k, opts)).defaultPrompt
    ).toBe('润色下月报')
    expect(
      getAiPeriodMeta('year', (k, opts) => lookupLocale(zhLocale, k, opts)).defaultPrompt
    ).toBe('润色下年报')
    expect(
      getAiPeriodMeta('custom', (k, opts) => lookupLocale(zhLocale, k, opts)).defaultPrompt
    ).toBe('润色下当前工作汇报')

    const quarterEn = getAiPeriodMeta('quarter', (k, opts) => lookupLocale(enLocale, k, opts))
    expect(quarterEn).toEqual({
      periodKind: 'quarter',
      reportName: 'Quarterly Report',
      actionLabel: 'AI Quarterly Report',
      panelTitle: 'AI Quarterly Summary',
      defaultPrompt: 'Polish this quarterly report'
    })
    expect(
      getAiPeriodMeta('week', (k, opts) => lookupLocale(enLocale, k, opts)).defaultPrompt
    ).toBe('Polish this weekly report')
    expect(
      getAiPeriodMeta('custom', (k, opts) => lookupLocale(enLocale, k, opts)).defaultPrompt
    ).toBe('Polish this work report')

    const quarterPrompts = buildAiStarterPrompts(
      (k, opts) => lookupLocale(zhLocale, k, opts),
      'quarter'
    )
    expect(quarterPrompts).toEqual([
      { key: 'default-report', label: '润色季报', prompt: '润色下季报' },
      { key: 'top-five', label: '压缩成 5 条以内重点', prompt: '压缩成 5 条以内重点' },
      { key: 'risks-followup', label: '梳理核心进展与风险', prompt: '梳理核心进展与风险' }
    ])

    const quarterPromptsEn = buildAiStarterPrompts(
      (k, opts) => lookupLocale(enLocale, k, opts),
      'quarter'
    )
    expect(quarterPromptsEn).toEqual([
      {
        key: 'default-report',
        label: 'Polish Quarterly Report',
        prompt: 'Polish this quarterly report'
      },
      {
        key: 'top-five',
        label: 'Condense into 5 key highlights',
        prompt: 'Condense into 5 key highlights'
      },
      {
        key: 'risks-followup',
        label: 'Summarize progress and risks',
        prompt: 'Summarize progress and risks'
      }
    ])

    hoisted.workbenchState.authState = {
      status: 'signed_out',
      planUsageGranted: false,
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.settings = {
      selectedModel: null,
      activeSource: { kind: 'provider', providerId: 'deepseek-1' },
      skill: { content: 'default', isCustom: false },
      systemPrompt: { content: 'default system', isCustom: false },
      hasSeenPlanNotice: true
    }
    hoisted.providersState.providers = [sampleProvider]
    hoisted.providersState.enabledProviders = [sampleProvider]
    hoisted.providerModelsState.models = [
      { id: 'deepseek-chat', name: 'DeepSeek Chat', toolCall: true }
    ]

    const quarterScope: AiRunScope = {
      ...sampleScope,
      periodKind: 'quarter',
      title: 'Q4 工作季报',
      timeRangeLabel: '2026-10-01 ~ 2026-12-31'
    }
    const html = renderToStaticMarkup(
      createElement(AiAnalysisChat, { scope: quarterScope, commits: [sampleCommit] })
    )
    expect(html).toContain('立即生成季报')
    expect(html).toContain('复制 AI 季报')
    expect(html).toContain('润色季报')
    hoisted.buttonClicks.get('立即生成季报')?.()
    expect(hoisted.chatState.sendMessage).toHaveBeenCalledWith('润色下季报')
  })

  it('auto-runs immediately when autoRunNonce increments while empty & ready, does not re-run when turns exist, and shows stale-period banner', async () => {
    expect(
      resolveAiAutoRunAction({
        autoRunNonce: 1,
        lastHandledNonce: 0,
        isLoading: true,
        hasAnyConfiguredSource: true,
        turnsCount: 0,
        isRunning: false,
        commitsCount: 1
      })
    ).toBe('wait')
    expect(
      resolveAiAutoRunAction({
        autoRunNonce: 1,
        lastHandledNonce: 0,
        isLoading: false,
        hasAnyConfiguredSource: false,
        turnsCount: 0,
        isRunning: false,
        commitsCount: 1
      })
    ).toBe('skip')
    expect(
      resolveAiAutoRunAction({
        autoRunNonce: 1,
        lastHandledNonce: 0,
        isLoading: false,
        hasAnyConfiguredSource: true,
        turnsCount: 0,
        isRunning: false,
        commitsCount: 0
      })
    ).toBe('skip')

    hoisted.workbenchState.authState = {
      status: 'signed_out',
      planUsageGranted: false,
      hasSeenPlanNotice: false
    }
    hoisted.workbenchState.settings = {
      selectedModel: null,
      activeSource: { kind: 'provider', providerId: 'deepseek-1' },
      skill: { content: 'default', isCustom: false },
      systemPrompt: { content: 'default system', isCustom: false },
      hasSeenPlanNotice: true
    }
    hoisted.providersState.providers = [sampleProvider]
    hoisted.providersState.enabledProviders = [sampleProvider]
    hoisted.providerModelsState.models = [
      { id: 'deepseek-chat', name: 'DeepSeek Chat', toolCall: true }
    ]

    const renderStateful = (
      props: Parameters<typeof AiAnalysisChat>[0]
    ): { html: string; cleanups: Array<() => void> } => {
      hoisted.effectHook.active = true
      hoisted.effectHook.stateIndex = 0
      hoisted.effectHook.refIndex = 0
      hoisted.effectHook.effects = []
      hoisted.buttonClicks.clear()
      const cleanups: Array<() => void> = []
      try {
        const html = renderToStaticMarkup(createElement(AiAnalysisChat, props))
        for (const effect of hoisted.effectHook.effects) {
          const cleanup = effect()
          if (typeof cleanup === 'function') cleanups.push(cleanup)
        }
        return { html, cleanups }
      } finally {
        hoisted.effectHook.active = false
      }
    }

    hoisted.effectHook.states = []
    hoisted.effectHook.refs = []

    const weekScope: AiRunScope = {
      ...sampleScope,
      periodKind: 'week',
      timeRangeLabel: '2026-12-07 ~ 2026-12-11'
    }

    // 0. Empty commits -> skips & consumes nonce so later non-empty commits never silently fire
    renderStateful({ scope: weekScope, commits: [], autoRunNonce: 1 })
    await Promise.resolve()
    expect(hoisted.chatState.sendMessage).not.toHaveBeenCalled()
    renderStateful({ scope: weekScope, commits: [sampleCommit], autoRunNonce: 1 })
    await Promise.resolve()
    expect(hoisted.chatState.sendMessage).not.toHaveBeenCalled()

    // 1. Model loading -> should wait and NOT trigger sendMessage yet
    hoisted.providerModelsState.isLoading = true
    hoisted.providersState.enabledProviders = [{ ...sampleProvider, defaultModel: '' }]
    hoisted.providerModelsState.models = []
    renderStateful({ scope: weekScope, commits: [sampleCommit], autoRunNonce: 2 })
    await Promise.resolve()
    expect(hoisted.chatState.sendMessage).not.toHaveBeenCalled()

    // 2. Ready under StrictMode double-mount -> Mount 1 cleanup cancels its microtask, Mount 2 fires once
    hoisted.providerModelsState.isLoading = false
    hoisted.providersState.enabledProviders = [sampleProvider]
    hoisted.providerModelsState.models = [
      { id: 'deepseek-chat', name: 'DeepSeek Chat', toolCall: true }
    ]
    const mount1 = renderStateful({ scope: weekScope, commits: [sampleCommit], autoRunNonce: 2 })
    for (const cleanup of mount1.cleanups) cleanup()
    renderStateful({ scope: weekScope, commits: [sampleCommit], autoRunNonce: 2 })
    await Promise.resolve()
    expect(hoisted.chatState.sendMessage).toHaveBeenCalledTimes(1)
    expect(hoisted.chatState.sendMessage).toHaveBeenCalledWith(
      getAiPeriodMeta('week').defaultPrompt
    )

    // 3. With existing turns and incremented autoRunNonce -> must NOT wipe or re-trigger
    hoisted.chatState.turns = [
      { id: 'u1', role: 'user', content: getAiPeriodMeta('week').defaultPrompt, createdAt: 't1' },
      { id: 'a1', role: 'assistant', content: '### 本周进展', createdAt: 't2', status: 'done' }
    ]
    renderStateful({ scope: weekScope, commits: [sampleCommit], autoRunNonce: 3 })
    await Promise.resolve()
    expect(hoisted.chatState.sendMessage).toHaveBeenCalledTimes(1)

    // 4. Period changes to quarter while turns exist -> shows compact banner + 按新周期生成
    const quarterScope: AiRunScope = {
      ...sampleScope,
      periodKind: 'quarter',
      timeRangeLabel: '2026-10-01 ~ 2026-12-31'
    }
    const { html: staleHtml } = renderStateful({
      scope: quarterScope,
      commits: [sampleCommit],
      autoRunNonce: 3
    })
    expect(staleHtml).toContain('data-testid="ai-period-updated-banner"')
    expect(staleHtml).toContain('当前周期已更新为 季报（2026-10-01 ~ 2026-12-31）')
    expect(staleHtml).toContain('按新周期生成')

    // 5. Clicking 按新周期生成 resets conversation and triggers quarter prompt once turns clear
    hoisted.buttonClicks.get('按新周期生成')?.()
    expect(hoisted.chatState.resetConversation).toHaveBeenCalledTimes(1)
    hoisted.chatState.turns = []
    renderStateful({ scope: quarterScope, commits: [sampleCommit], autoRunNonce: 3 })
    await Promise.resolve()
    expect(hoisted.chatState.sendMessage).toHaveBeenCalledTimes(2)
    expect(hoisted.chatState.sendMessage).toHaveBeenLastCalledWith(
      getAiPeriodMeta('quarter').defaultPrompt
    )
  })
})
