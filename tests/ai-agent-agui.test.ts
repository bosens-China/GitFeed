import { EventType, type BaseEvent } from '@ag-ui/core'
import { ChatAnthropic } from '@langchain/anthropic'
import { ChatGoogleGenerativeAI } from '@langchain/google-genai'
import { ChatOpenAI } from '@langchain/openai'
import { describe, expect, it, vi } from 'vitest'
import {
  AiRunScopeSchema,
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_AI_WEEKLY_REPORT_SKILL,
  type AiReportPeriodKind,
  type AiRunRequest
} from '../src/shared/ai'
import {
  buildAgentSystemPrompt,
  cancelAiRun,
  registerAiRunController,
  runAiAnalysis
} from '../src/main/ai/agent'
import { buildConversationMessages, getPromptReportName } from '../src/main/ai/prompt'
import { createChatModelForSource, extractProviderAiError } from '../src/main/ai/model-factory'
import { AiServiceError } from '../src/main/ai/siwc-fetch'
import { createGitInspectionTools } from '../src/main/ai/tools'

function sampleRequest(overrides: Partial<AiRunRequest> = {}): AiRunRequest {
  return {
    threadId: 'thread_1',
    runId: 'run_1',
    scope: {
      kind: 'weekly',
      title: '本周工作总结',
      timeRangeLabel: '2026-12-07 ~ 2026-12-11',
      layout: 'project',
      language: 'zh'
    },
    commits: [
      {
        hash: 'a'.repeat(40),
        shortHash: 'aaaaaaa',
        repoId: '/tmp/repo-a',
        repoName: 'Repo A',
        authorName: 'Alice',
        authorEmail: 'alice@example.com',
        authoredAt: '2026-12-10T10:00:00Z',
        message: 'fix: tighten panel layout',
        branch: 'main',
        isMerge: false,
        files: [
          {
            path: 'src/panel.tsx',
            status: 'M',
            additions: 12,
            deletions: 4,
            binary: false
          }
        ]
      }
    ],
    messages: [],
    ...overrides
  }
}

describe('Git inspection LangChain tools', () => {
  it('blocks access to repositories outside the run scope', async () => {
    const tools = createGitInspectionTools({
      allowedRepoIds: new Set(['/tmp/repo-a']),
      resolveRepoPath: async (repoId) => repoId
    })

    const diffTool = tools[0]
    const output = await diffTool.invoke({
      repoId: '/tmp/repo-secret',
      hash: 'a'.repeat(40)
    })
    expect(String(output)).toContain('outside the current analysis scope')
  })
})

describe('LangChain agent to AG-UI event translator', () => {
  it('composes two-layer system + polish prompts cleanly without forced commit hash links while keeping internal tool metadata', () => {
    const prompt = buildAgentSystemPrompt(
      { systemPrompt: DEFAULT_AI_SYSTEM_PROMPT, polishPrompt: DEFAULT_AI_WEEKLY_REPORT_SKILL },
      sampleRequest()
    )
    expect(prompt).toContain('## 系统提示词')
    expect(prompt).toContain('## 润色提示词')
    expect(prompt).toContain('## 当前分析范围与提交记录')
    expect(prompt).toContain('严格基于事实')
    expect(prompt).toContain('get_commit_diff')
    expect(prompt).toContain('大类 + 子类')
    expect(prompt).toContain('- **子类名称**')
    expect(prompt).toContain('不附带 Git commit hash')
    expect(prompt).toContain(`repoId=/tmp/repo-a`)
    expect(prompt).toContain(`hash=${'a'.repeat(40)}`)
    expect(prompt).not.toContain(`#commit/${encodeURIComponent('/tmp/repo-a')}/${'a'.repeat(40)}`)

    const customPrompt = buildAgentSystemPrompt(
      { systemPrompt: 'CUSTOM SYSTEM RULE', polishPrompt: 'CUSTOM POLISH STYLE' },
      sampleRequest()
    )
    expect(customPrompt).toContain('## 系统提示词\nCUSTOM SYSTEM RULE')
    expect(customPrompt).toContain('## 润色提示词\nCUSTOM POLISH STYLE')
  })

  it('maps periodKind to exact report names in system prompt and concise default conversation messages (including quarter -> 季报)', () => {
    const parsedScope = AiRunScopeSchema.parse({
      kind: 'weekly',
      title: 'Q4 工作汇总',
      timeRangeLabel: '2026-10-01 ~ 2026-12-31',
      periodKind: 'quarter',
      layout: 'project',
      language: 'zh'
    })
    expect(parsedScope.periodKind).toBe('quarter')

    const quarterReq = sampleRequest({ scope: parsedScope })
    const quarterPrompt = buildAgentSystemPrompt(
      { systemPrompt: DEFAULT_AI_SYSTEM_PROMPT, polishPrompt: DEFAULT_AI_WEEKLY_REPORT_SKILL },
      quarterReq
    )
    expect(quarterPrompt).toContain('目标类型：季报')
    expect(quarterPrompt).toContain('多项目季报')
    expect(quarterPrompt).toContain('###')
    expect(quarterPrompt).toContain('- **子类名称**')

    const quarterMsgs = buildConversationMessages(quarterReq)
    expect(quarterMsgs).toEqual([{ role: 'user', content: '润色下季报' }])

    const enQuarterMsgs = buildConversationMessages(
      sampleRequest({ scope: { ...parsedScope, language: 'en' } })
    )
    expect(enQuarterMsgs).toEqual([{ role: 'user', content: 'Polish this quarterly report' }])

    const customMsgs = buildConversationMessages(sampleRequest())
    expect(customMsgs).toEqual([{ role: 'user', content: '润色下当前工作汇报' }])

    const mapping: Array<[AiReportPeriodKind | undefined, string]> = [
      ['day', '日报'],
      ['week', '周报'],
      ['month', '月报'],
      ['quarter', '季报'],
      ['year', '年报'],
      ['custom', '工作汇报'],
      [undefined, '工作汇报']
    ]
    for (const [periodKind, expectedName] of mapping) {
      expect(getPromptReportName(periodKind, 'zh')).toBe(expectedName)
    }
  })

  it('streams tool calls, text chunks, state snapshots, and run completion as valid AG-UI events', async () => {
    const events: BaseEvent[] = []
    const req = sampleRequest({ runId: 'run_success' })
    let capturedSystemPrompt = ''

    await runAiAnalysis({
      request: req,
      model: 'gpt-6.1-sol',
      resolveSystemPrompt: async () => 'CUSTOM AGENT RULES',
      resolveSkillPrompt: async () => 'CUSTOM POLISH FORMAT',
      getAccessToken: async () => 'token',
      resolveRepoPath: async () => '/tmp/repo-a',
      emitEvent: (ev) => events.push(ev),
      agentFactory: ({ systemPrompt }) => {
        capturedSystemPrompt = systemPrompt
        return {
          async *streamEvents() {
            yield {
              event: 'on_tool_start',
              name: 'get_commit_diff',
              run_id: 'call_1',
              data: { input: { repoId: '/tmp/repo-a', hash: 'a'.repeat(40) } }
            }
            yield {
              event: 'on_tool_end',
              name: 'get_commit_diff',
              run_id: 'call_1',
              data: { output: { content: 'diff --git a/src/panel.tsx b/src/panel.tsx' } }
            }
            yield {
              event: 'on_chat_model_stream',
              data: { chunk: { content: '### 本周进展\n' } }
            }
            yield {
              event: 'on_chat_model_stream',
              data: {
                chunk: {
                  content: [
                    {
                      type: 'output_text',
                      text:
                        '- 优化右侧面板布局 [`aaaaaaa`](#commit/%2Ftmp%2Frepo-a/' +
                        'a'.repeat(40) +
                        ')'
                    }
                  ]
                }
              }
            }
          }
        }
      }
    })

    expect(capturedSystemPrompt).toContain('## 系统提示词\nCUSTOM AGENT RULES')
    expect(capturedSystemPrompt).toContain('## 润色提示词\nCUSTOM POLISH FORMAT')

    const types = events.map((ev) => ev.type)
    expect(types[0]).toBe(EventType.RUN_STARTED)
    expect(types).toContain(EventType.TOOL_CALL_START)
    expect(types).toContain(EventType.TOOL_CALL_ARGS)
    expect(types).toContain(EventType.TOOL_CALL_END)
    expect(types).toContain(EventType.TOOL_CALL_RESULT)
    expect(types).toContain(EventType.TEXT_MESSAGE_START)
    expect(types).toContain(EventType.TEXT_MESSAGE_CONTENT)
    expect(types).toContain(EventType.TEXT_MESSAGE_END)
    expect(types[types.length - 1]).toBe(EventType.RUN_FINISHED)

    const contentDeltas = events
      .filter((ev) => ev.type === EventType.TEXT_MESSAGE_CONTENT)
      .map((ev) => (ev as unknown as { delta: string }).delta)
      .join('')
    expect(contentDeltas).toContain('优化右侧面板布局')

    const finalSnapshot = [...events]
      .reverse()
      .find((ev) => ev.type === EventType.STATE_SNAPSHOT) as unknown as {
      snapshot: { phase: string; reportMarkdown: string }
    }
    expect(finalSnapshot.snapshot.phase).toBe('completed')
    expect(finalSnapshot.snapshot.reportMarkdown).toBe(contentDeltas)
  })

  it('supports canceling an in-flight run via cancelAiRun', async () => {
    const events: BaseEvent[] = []
    const req = sampleRequest({ runId: 'run_cancel_me' })

    const runPromise = runAiAnalysis({
      request: req,
      model: 'gpt-6.1-sol',
      skillPrompt: DEFAULT_AI_WEEKLY_REPORT_SKILL,
      getAccessToken: async () => 'token',
      resolveRepoPath: async () => '/tmp/repo-a',
      emitEvent: (ev) => events.push(ev),
      agentFactory: () => ({
        async *streamEvents(_input, opts) {
          yield { event: 'on_chat_model_stream', data: { chunk: { content: '开始分析...' } } }
          await new Promise<void>((resolve, reject) => {
            opts.signal.addEventListener('abort', () => {
              const err = new Error('aborted')
              err.name = 'AbortError'
              reject(err)
            })
            setTimeout(resolve, 5000)
          })
        }
      })
    })

    await vi.waitFor(() => {
      expect(events.some((ev) => ev.type === EventType.TEXT_MESSAGE_CONTENT)).toBe(true)
    })

    expect(cancelAiRun('run_cancel_me')).toEqual({ canceled: true })
    expect(cancelAiRun('non_existent')).toEqual({ canceled: false })
    await runPromise

    const errEvent = events.find((ev) => ev.type === EventType.RUN_ERROR) as unknown as {
      code?: string
    }
    expect(errEvent?.code).toBe('run_cancelled')
  })

  it('maps SIWC 429 errors into typed RUN_ERROR and error STATE_SNAPSHOT', async () => {
    const events: BaseEvent[] = []
    await runAiAnalysis({
      request: sampleRequest({ runId: 'run_quota_err' }),
      model: 'gpt-6.1-sol',
      skillPrompt: DEFAULT_AI_WEEKLY_REPORT_SKILL,
      getAccessToken: async () => 'token',
      resolveRepoPath: async () => '/tmp/repo-a',
      emitEvent: (ev) => events.push(ev),
      agentFactory: () => ({
        async *streamEvents() {
          yield { event: 'on_chain_start' }
          throw new AiServiceError('usage_limit_exceeded', '已达到限额', 429)
        }
      })
    })

    const errEvent = events.find((ev) => ev.type === EventType.RUN_ERROR) as unknown as {
      code?: string
    }
    expect(errEvent?.code).toBe('usage_limit_exceeded')
  })

  it('aborts pre-registered runs before spending quota when cancelled prior to launch', async () => {
    const events: BaseEvent[] = []
    const getAccessToken = vi.fn(async () => 'token')
    const agentFactory = vi.fn()
    const controller = registerAiRunController('run_pre_cancel')
    expect(cancelAiRun('run_pre_cancel')).toEqual({ canceled: true })

    await runAiAnalysis({
      request: sampleRequest({ runId: 'run_pre_cancel' }),
      abortController: controller,
      model: 'gpt-6.1-sol',
      skillPrompt: DEFAULT_AI_WEEKLY_REPORT_SKILL,
      getAccessToken,
      resolveRepoPath: async () => '/tmp/repo-a',
      emitEvent: (ev) => events.push(ev),
      agentFactory
    })

    expect(getAccessToken).not.toHaveBeenCalled()
    expect(agentFactory).not.toHaveBeenCalled()
    const errEvent = events.find((ev) => ev.type === EventType.RUN_ERROR) as unknown as {
      code?: string
    }
    expect(errEvent?.code).toBe('run_cancelled')
  })

  it('emits structured AiErrorCode on pre-stream auth/model error and handles on_tool_error', async () => {
    const authEvents: BaseEvent[] = []
    await runAiAnalysis({
      request: sampleRequest({ runId: 'run_auth_err' }),
      skillPrompt: DEFAULT_AI_WEEKLY_REPORT_SKILL,
      getAccessToken: async () => {
        throw new AiServiceError('plan_usage_not_granted', '未授权 ChatGPT 订阅额度')
      },
      resolveRepoPath: async () => '/tmp/repo-a',
      emitEvent: (ev) => authEvents.push(ev)
    })

    const authErr = authEvents.find((ev) => ev.type === EventType.RUN_ERROR) as unknown as {
      code?: string
    }
    expect(authErr?.code).toBe('plan_usage_not_granted')

    const toolErrEvents: BaseEvent[] = []
    await runAiAnalysis({
      request: sampleRequest({ runId: 'run_tool_err' }),
      model: 'gpt-6.1-sol',
      skillPrompt: DEFAULT_AI_WEEKLY_REPORT_SKILL,
      getAccessToken: async () => 'token',
      resolveRepoPath: async () => '/tmp/repo-a',
      emitEvent: (ev) => toolErrEvents.push(ev),
      agentFactory: () => ({
        async *streamEvents() {
          yield {
            event: 'on_tool_start',
            name: 'read_repo_file',
            run_id: 'call_bad',
            data: { input: { repoId: '/tmp/repo-a', ref: 'HEAD', filePath: '../bad' } }
          }
          yield {
            event: 'on_tool_error',
            name: 'read_repo_file',
            run_id: 'call_bad',
            data: { error: new Error('schema validation failed') }
          }
        }
      })
    })

    const toolResult = toolErrEvents.find(
      (ev) => ev.type === EventType.TOOL_CALL_RESULT
    ) as unknown as { content?: string; toolCallId?: string }
    expect(toolResult?.toolCallId).toBe('call_bad')
    expect(toolResult?.content).toBe('Tool error: schema validation failed')
  })

  it('runs multi-provider source without calling SIWC auth and classifies provider 401/429 errors', async () => {
    const getAccessToken = vi.fn(async () => 'should-not-be-used')
    const events: BaseEvent[] = []
    const req = sampleRequest({
      runId: 'run_provider_ok',
      source: { kind: 'provider', providerId: 'prov-deepseek' }
    })

    await runAiAnalysis({
      request: req,
      model: 'deepseek-chat',
      skillPrompt: DEFAULT_AI_WEEKLY_REPORT_SKILL,
      getAccessToken,
      resolveRepoPath: async () => '/tmp/repo-a',
      emitEvent: (ev) => events.push(ev),
      agentFactory: ({ source }) => {
        expect(source).toEqual({ kind: 'provider', providerId: 'prov-deepseek' })
        return {
          async *streamEvents() {
            yield { event: 'on_chat_model_stream', data: { chunk: { content: 'Provider OK' } } }
          }
        }
      }
    })

    expect(getAccessToken).not.toHaveBeenCalled()
    expect(events[events.length - 1]?.type).toBe(EventType.RUN_FINISHED)

    const errEvents: BaseEvent[] = []
    await runAiAnalysis({
      request: sampleRequest({
        runId: 'run_provider_429',
        source: { kind: 'provider', providerId: 'prov-deepseek' }
      }),
      model: 'deepseek-chat',
      skillPrompt: DEFAULT_AI_WEEKLY_REPORT_SKILL,
      resolveRepoPath: async () => '/tmp/repo-a',
      emitEvent: (ev) => errEvents.push(ev),
      agentFactory: () => ({
        async *streamEvents() {
          yield { event: 'on_chain_start' }
          throw Object.assign(new Error('Too Many Requests'), { status: 429 })
        }
      })
    })
    const runErr = errEvents.find((ev) => ev.type === EventType.RUN_ERROR) as unknown as {
      code?: string
    }
    expect(runErr?.code).toBe('rate_limited')
  })
})

describe('Multi-protocol LangChain model factory', () => {
  it('instantiates ChatOpenAI, ChatAnthropic, and ChatGoogleGenerativeAI cleanly', async () => {
    const openaiModel = await createChatModelForSource({
      source: { kind: 'provider', providerId: 'p-openai' },
      model: 'deepseek-chat',
      loadProvider: async () => ({
        id: 'p-openai',
        catalogId: 'deepseek',
        name: 'DeepSeek',
        protocol: 'openai-compatible',
        baseUrl: 'https://api.deepseek.com/v1',
        hasApiKey: true,
        enabled: true
      }),
      loadApiKey: async () => 'sk-deepseek-test'
    })
    expect(openaiModel).toBeInstanceOf(ChatOpenAI)

    const ollamaModel = await createChatModelForSource({
      source: { kind: 'provider', providerId: 'p-ollama' },
      model: 'qwen3:8b',
      loadProvider: async () => ({
        id: 'p-ollama',
        catalogId: 'ollama',
        name: 'Ollama',
        protocol: 'openai-compatible',
        baseUrl: 'http://localhost:11434/v1',
        hasApiKey: false,
        enabled: true
      }),
      loadApiKey: async () => undefined
    })
    expect(ollamaModel).toBeInstanceOf(ChatOpenAI)

    const anthropicModel = await createChatModelForSource({
      source: { kind: 'provider', providerId: 'p-anthropic' },
      model: 'claude-sonnet-4-5',
      loadProvider: async () => ({
        id: 'p-anthropic',
        catalogId: 'anthropic',
        name: 'Anthropic',
        protocol: 'anthropic',
        baseUrl: 'https://api.anthropic.com/v1',
        hasApiKey: true,
        enabled: true
      }),
      loadApiKey: async () => 'sk-ant-test'
    })
    expect(anthropicModel).toBeInstanceOf(ChatAnthropic)
    expect((anthropicModel as unknown as { apiUrl?: string }).apiUrl).toBe(
      'https://api.anthropic.com'
    )

    const googleModel = await createChatModelForSource({
      source: { kind: 'provider', providerId: 'p-google' },
      model: 'gemini-2.5-pro',
      loadProvider: async () => ({
        id: 'p-google',
        catalogId: 'google',
        name: 'Google Gemini',
        protocol: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        hasApiKey: true,
        enabled: true
      }),
      loadApiKey: async () => 'AIzaSy-test'
    })
    expect(googleModel).toBeInstanceOf(ChatGoogleGenerativeAI)
    expect((googleModel as unknown as { baseUrl?: string }).baseUrl).toBe(
      'https://generativelanguage.googleapis.com'
    )
  })

  it('throws typed errors for missing/disabled provider or missing API key and classifies SDK errors', async () => {
    await expect(
      createChatModelForSource({
        source: { kind: 'provider', providerId: 'missing' },
        model: 'gpt-4.1',
        loadProvider: async () => null,
        loadApiKey: async () => undefined
      })
    ).rejects.toMatchObject({ code: 'provider_not_configured' })

    await expect(
      createChatModelForSource({
        source: { kind: 'provider', providerId: 'p-cloud' },
        model: 'gpt-4.1',
        loadProvider: async () => ({
          id: 'p-cloud',
          catalogId: 'openai',
          name: 'OpenAI',
          protocol: 'openai-compatible',
          baseUrl: 'https://api.openai.com/v1',
          hasApiKey: false,
          enabled: true
        }),
        loadApiKey: async () => undefined
      })
    ).rejects.toMatchObject({ code: 'invalid_api_key' })

    expect(
      extractProviderAiError(Object.assign(new Error('Unauthorized'), { status: 401 })).code
    ).toBe('invalid_api_key')
    expect(
      extractProviderAiError(Object.assign(new Error('Rate limit'), { status: 429 })).code
    ).toBe('rate_limited')
    expect(
      extractProviderAiError(Object.assign(new Error('Not found'), { status: 404 })).code
    ).toBe('model_unavailable')
    expect(extractProviderAiError(new Error('connect ECONNREFUSED 127.0.0.1:11434')).code).toBe(
      'network_error'
    )
    const redacted = extractProviderAiError(new Error('failed with Bearer sk-secret-1234567890'))
    expect(redacted.message).not.toContain('sk-secret-1234567890')
  })
})
