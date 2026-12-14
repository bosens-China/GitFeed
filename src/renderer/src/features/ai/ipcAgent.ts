import { AbstractAgent, type AgentConfig, type RunAgentInput } from '@ag-ui/client'
import { EventType, type BaseEvent, type Message } from '@ag-ui/core'
import { Observable } from 'rxjs'
import {
  MAX_AI_CHAT_MESSAGES,
  MAX_AI_COMMITS_PER_RUN,
  type AiChatMessage,
  type AiCommitDigest,
  type AiRunRequest,
  type AiRunScope
} from '@shared/ai'
import type { AiActiveSource } from '@shared/ai-providers'

export interface GitFeedIpcAgentConfig extends AgentConfig {
  scope: AiRunScope
  commits: AiCommitDigest[]
  model?: string
  source?: AiActiveSource
}

function extractMessageText(message: Message): string {
  if (typeof message.content === 'string') {
    return message.content
  }
  if (!Array.isArray(message.content)) {
    return ''
  }
  return message.content
    .map((part) => {
      if (part && typeof part === 'object' && 'text' in part && typeof part.text === 'string') {
        return part.text
      }
      return ''
    })
    .join('')
}

function toAiChatMessages(messages: Message[]): AiChatMessage[] {
  const result: AiChatMessage[] = []
  for (const msg of messages) {
    if (msg.role !== 'user' && msg.role !== 'assistant') {
      continue
    }
    const content = extractMessageText(msg)
    if (!content) {
      continue
    }
    result.push({
      id: msg.id,
      role: msg.role,
      content: content.slice(0, 100_000)
    })
  }
  return result.slice(-MAX_AI_CHAT_MESSAGES)
}

export class GitFeedIpcAgent extends AbstractAgent {
  private scope: AiRunScope
  private commits: AiCommitDigest[]
  private model?: string
  private source?: AiActiveSource
  private activeRun: { runId: string; cancel: () => void } | null = null

  constructor(config: GitFeedIpcAgentConfig) {
    super({
      agentId: config.agentId ?? 'gitfeed-weekly-report-agent',
      description: config.description ?? 'GitFeed local-first AI commit analysis agent',
      threadId: config.threadId,
      initialMessages: config.initialMessages,
      initialState: config.initialState,
      debug: config.debug,
      maxEnforcedEntries: config.maxEnforcedEntries
    })
    this.scope = config.scope
    this.commits = config.commits
    this.model = config.model
    this.source = config.source
  }

  setRunContext(context: {
    scope: AiRunScope
    commits: AiCommitDigest[]
    model?: string
    source?: AiActiveSource
  }): void {
    this.scope = context.scope
    this.commits = context.commits
    this.model = context.model
    this.source = context.source
  }

  run(input: RunAgentInput): Observable<BaseEvent> {
    const trimmedModel = this.model?.trim()
    const request: AiRunRequest = {
      threadId: input.threadId,
      runId: input.runId,
      scope: this.scope,
      commits: this.commits.slice(0, MAX_AI_COMMITS_PER_RUN),
      messages: toAiChatMessages(input.messages),
      ...(trimmedModel ? { model: trimmedModel } : {}),
      ...(this.source ? { source: this.source } : {})
    }

    return new Observable<BaseEvent>((subscriber) => {
      let terminalReached = false
      let disposed = false

      const cleanup = (cancelRemote: boolean): void => {
        if (disposed) return
        disposed = true
        unsubscribeIpc()
        if (this.activeRun?.runId === input.runId) {
          this.activeRun = null
        }
        if (cancelRemote && !terminalReached) {
          void window.api.aiRunCancel(input.runId).catch(() => undefined)
        }
      }

      const unsubscribeIpc = window.api.onAiAgUiEvent((payload) => {
        if (disposed || payload.runId !== input.runId) {
          return
        }
        subscriber.next(payload.event)
        if (
          payload.event.type === EventType.RUN_FINISHED ||
          payload.event.type === EventType.RUN_ERROR
        ) {
          terminalReached = true
          cleanup(false)
          subscriber.complete()
        }
      })

      this.activeRun = {
        runId: input.runId,
        cancel: () => {
          cleanup(true)
          subscriber.complete()
        }
      }

      void window.api.aiRunStart(request).catch((error: unknown) => {
        if (disposed) return
        terminalReached = true
        cleanup(false)
        subscriber.error(error instanceof Error ? error : new Error(String(error)))
      })

      return () => {
        cleanup(true)
      }
    })
  }

  override abortRun(): void {
    const active = this.activeRun
    if (!active) return
    active.cancel()
  }

  override clone(): GitFeedIpcAgent {
    return new GitFeedIpcAgent({
      agentId: this.agentId,
      description: this.description,
      threadId: this.threadId,
      initialMessages: [...this.messages],
      initialState: this.state,
      scope: this.scope,
      commits: [...this.commits],
      model: this.model,
      source: this.source
    })
  }
}
