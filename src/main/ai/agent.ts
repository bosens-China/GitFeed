import { randomUUID } from 'node:crypto'
import { EventType, type BaseEvent } from '@ag-ui/core'
import { createAgent } from 'langchain'
import {
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_AI_WEEKLY_REPORT_SKILL,
  type AiReportSnapshotState,
  type AiRunCancelResult,
  type AiRunRequest
} from '@shared/ai'
import { DEFAULT_AI_ACTIVE_SOURCE, type AiActiveSource } from '@shared/ai-providers'
import { createChatModelForSource, extractProviderAiError } from './model-factory'
import {
  buildAgentSystemPrompt,
  buildConversationMessages,
  extractChunkText,
  serializeToolArgs,
  summarizeToolOutput
} from './prompt'
import { extractAiError } from './siwc-fetch'
import { createGitInspectionTools } from './tools'

export { buildAgentSystemPrompt }

const DEFAULT_RECURSION_LIMIT = 12

interface StreamEventLike {
  event: string
  name?: string
  run_id?: string
  data?: {
    chunk?: { content?: unknown }
    input?: unknown
    output?: unknown
    error?: unknown
  }
}

export interface StreamableAgent {
  streamEvents: (
    input: { messages: Array<{ role: 'user' | 'assistant'; content: string }> },
    options: { version: 'v2'; recursionLimit: number; signal: AbortSignal }
  ) => AsyncIterable<StreamEventLike>
}

export interface RunAiAnalysisOptions {
  request: AiRunRequest
  source?: AiActiveSource
  resolveSource?: () => Promise<AiActiveSource>
  model?: string
  resolveModel?: (source: AiActiveSource) => Promise<string>
  systemPrompt?: string
  resolveSystemPrompt?: () => Promise<string>
  skillPrompt?: string
  resolveSkillPrompt?: () => Promise<string>
  getAccessToken?: (forceRefresh?: boolean) => Promise<string>
  onUnauthorized?: () => Promise<void>
  resolveRepoPath: (repoId: string) => Promise<string | null>
  emitEvent: (event: BaseEvent) => void
  abortController?: AbortController
  baseFetch?: typeof fetch
  agentFactory?: (params: {
    model: string
    source: AiActiveSource
    systemPrompt: string
    tools: ReturnType<typeof createGitInspectionTools>
  }) => StreamableAgent
}

const activeRuns = new Map<string, AbortController>()

export function registerAiRunController(runId: string): AbortController {
  const existing = activeRuns.get(runId)
  if (existing) {
    existing.abort()
  }
  const controller = new AbortController()
  activeRuns.set(runId, controller)
  return controller
}

export function cancelAiRun(runId: string): AiRunCancelResult {
  const controller = activeRuns.get(runId)
  if (!controller) {
    return { canceled: false }
  }
  controller.abort()
  activeRuns.delete(runId)
  return { canceled: true }
}

async function defaultAgentFactory(params: {
  source: AiActiveSource
  model: string
  systemPrompt: string
  tools: ReturnType<typeof createGitInspectionTools>
  getAccessToken?: (forceRefresh?: boolean) => Promise<string>
  onUnauthorized?: () => Promise<void>
  baseFetch?: typeof fetch
}): Promise<StreamableAgent> {
  const llm = await createChatModelForSource({
    source: params.source,
    model: params.model,
    getAccessToken: params.getAccessToken,
    onUnauthorized: params.onUnauthorized,
    baseFetch: params.baseFetch
  })

  return createAgent({
    model: llm,
    tools: [...params.tools],
    systemPrompt: params.systemPrompt
  }) as unknown as StreamableAgent
}

export async function runAiAnalysis(options: RunAiAnalysisOptions): Promise<void> {
  const { request, emitEvent } = options
  const abortController = options.abortController ?? registerAiRunController(request.runId)

  const allowedRepoIds = new Set<string>(request.commits.map((commit) => commit.repoId))
  if (request.scope.repoId) {
    allowedRepoIds.add(request.scope.repoId)
  }

  const inspectedCommits = new Set<string>()
  const emitSnapshot = (
    phase: AiReportSnapshotState['phase'],
    extra: Partial<Omit<AiReportSnapshotState, 'phase' | 'model' | 'inspectedCommits'>> = {}
  ): void => {
    emitEvent({
      type: EventType.STATE_SNAPSHOT,
      timestamp: Date.now(),
      snapshot: {
        phase,
        model: resolvedModel || undefined,
        inspectedCommits: [...inspectedCommits],
        ...extra
      }
    } as BaseEvent)
  }

  let openMessageId: string | null = null
  let accumulatedText = ''
  let resolvedModel = options.model ?? request.model ?? ''
  let effectiveSource: AiActiveSource = options.source ?? request.source ?? DEFAULT_AI_ACTIVE_SOURCE

  const closeOpenMessage = (): void => {
    if (!openMessageId) return
    emitEvent({
      type: EventType.TEXT_MESSAGE_END,
      timestamp: Date.now(),
      messageId: openMessageId
    } as BaseEvent)
    openMessageId = null
  }

  const emitCancelled = (): void => {
    closeOpenMessage()
    emitSnapshot('cancelled', {
      reportMarkdown: accumulatedText || undefined,
      errorCode: 'run_cancelled',
      errorMessage: '已取消本次 AI 分析。'
    })
    emitEvent({
      type: EventType.RUN_ERROR,
      timestamp: Date.now(),
      message: '已取消本次 AI 分析。',
      code: 'run_cancelled'
    } as BaseEvent)
  }

  try {
    emitEvent({
      type: EventType.RUN_STARTED,
      timestamp: Date.now(),
      threadId: request.threadId,
      runId: request.runId
    } as BaseEvent)

    if (abortController.signal.aborted) {
      emitCancelled()
      return
    }

    emitSnapshot('analyzing')

    // Resolve source, auth, model, and skill inside the run so structured AiErrorCode flows via RUN_ERROR
    // and pre-launch cancellations abort cleanly before spending quota.
    if (!options.source && !request.source && options.resolveSource) {
      effectiveSource = await options.resolveSource()
    }
    if (effectiveSource.kind === 'siwc' && options.getAccessToken) {
      await options.getAccessToken(false)
    }
    if (abortController.signal.aborted) {
      emitCancelled()
      return
    }

    if (options.resolveModel) {
      resolvedModel = await options.resolveModel(effectiveSource)
    }
    const [resolvedSystemPrompt, resolvedPolishPrompt] = await Promise.all([
      options.resolveSystemPrompt
        ? options.resolveSystemPrompt()
        : Promise.resolve(options.systemPrompt ?? DEFAULT_AI_SYSTEM_PROMPT),
      options.resolveSkillPrompt
        ? options.resolveSkillPrompt()
        : Promise.resolve(options.skillPrompt ?? DEFAULT_AI_WEEKLY_REPORT_SKILL)
    ])

    if (abortController.signal.aborted) {
      emitCancelled()
      return
    }

    emitSnapshot('analyzing')

    const tools = createGitInspectionTools({
      allowedRepoIds,
      resolveRepoPath: options.resolveRepoPath,
      onInspectCommit: (hash) => {
        inspectedCommits.add(hash)
      }
    })

    const systemPrompt = buildAgentSystemPrompt(
      { systemPrompt: resolvedSystemPrompt, polishPrompt: resolvedPolishPrompt },
      request
    )
    const agent = options.agentFactory
      ? options.agentFactory({ model: resolvedModel, source: effectiveSource, systemPrompt, tools })
      : await defaultAgentFactory({
          source: effectiveSource,
          model: resolvedModel,
          systemPrompt,
          tools,
          getAccessToken: options.getAccessToken,
          onUnauthorized: options.onUnauthorized,
          baseFetch: options.baseFetch
        })

    const messages = buildConversationMessages(request)
    const stream = agent.streamEvents(
      { messages },
      {
        version: 'v2',
        recursionLimit: DEFAULT_RECURSION_LIMIT,
        signal: abortController.signal
      }
    )

    const activeToolIds = new Map<string, string>()

    for await (const ev of stream) {
      if (abortController.signal.aborted) break

      if (ev.event === 'on_chat_model_stream') {
        const delta = extractChunkText(ev.data?.chunk)
        if (!delta) continue

        if (!openMessageId) {
          openMessageId = `msg_${randomUUID()}`
          emitSnapshot('writing', { reportMarkdown: accumulatedText })
          emitEvent({
            type: EventType.TEXT_MESSAGE_START,
            timestamp: Date.now(),
            messageId: openMessageId,
            role: 'assistant'
          } as BaseEvent)
        }

        accumulatedText += delta
        emitEvent({
          type: EventType.TEXT_MESSAGE_CONTENT,
          timestamp: Date.now(),
          messageId: openMessageId,
          delta
        } as BaseEvent)
        continue
      }

      if (ev.event === 'on_tool_start') {
        const parentMessageId = openMessageId ?? undefined
        closeOpenMessage()
        const toolCallId = ev.run_id || `tool_${randomUUID()}`
        const toolCallName = ev.name || 'git_tool'
        activeToolIds.set(toolCallId, toolCallName)

        emitSnapshot('inspecting', { reportMarkdown: accumulatedText || undefined })
        emitEvent({
          type: EventType.TOOL_CALL_START,
          timestamp: Date.now(),
          toolCallId,
          toolCallName,
          parentMessageId
        } as BaseEvent)
        emitEvent({
          type: EventType.TOOL_CALL_ARGS,
          timestamp: Date.now(),
          toolCallId,
          delta: serializeToolArgs(ev.data?.input)
        } as BaseEvent)
        emitEvent({
          type: EventType.TOOL_CALL_END,
          timestamp: Date.now(),
          toolCallId
        } as BaseEvent)
        continue
      }

      if (ev.event === 'on_tool_end' || ev.event === 'on_tool_error') {
        const toolCallId = ev.run_id || ''
        if (!toolCallId || !activeToolIds.has(toolCallId)) continue
        activeToolIds.delete(toolCallId)

        const content =
          ev.event === 'on_tool_error'
            ? `Tool error: ${
                ev.data?.error instanceof Error
                  ? ev.data.error.message
                  : String(ev.data?.error ?? 'tool execution failed')
              }`
            : summarizeToolOutput(ev.data?.output)

        emitEvent({
          type: EventType.TOOL_CALL_RESULT,
          timestamp: Date.now(),
          messageId: `tool_msg_${randomUUID()}`,
          toolCallId,
          role: 'tool',
          content
        } as BaseEvent)
        emitSnapshot('analyzing', { reportMarkdown: accumulatedText || undefined })
      }
    }

    if (abortController.signal.aborted) {
      emitCancelled()
      return
    }

    closeOpenMessage()
    emitSnapshot('completed', { reportMarkdown: accumulatedText })
    emitEvent({
      type: EventType.RUN_FINISHED,
      timestamp: Date.now(),
      threadId: request.threadId,
      runId: request.runId
    } as BaseEvent)
  } catch (error) {
    closeOpenMessage()
    const extracted = abortController.signal.aborted
      ? { code: 'run_cancelled' as const, message: '已取消本次 AI 分析。' }
      : effectiveSource.kind === 'provider'
        ? extractProviderAiError(error)
        : extractAiError(error)
    emitSnapshot(extracted.code === 'run_cancelled' ? 'cancelled' : 'error', {
      reportMarkdown: accumulatedText || undefined,
      errorCode: extracted.code,
      errorMessage: extracted.message
    })
    emitEvent({
      type: EventType.RUN_ERROR,
      timestamp: Date.now(),
      message: extracted.message,
      code: extracted.code
    } as BaseEvent)
  } finally {
    if (activeRuns.get(request.runId) === abortController) {
      activeRuns.delete(request.runId)
    }
  }
}
