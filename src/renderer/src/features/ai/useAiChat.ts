import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AgentSubscriber } from '@ag-ui/client'
import type { Message } from '@ag-ui/core'
import {
  toAiCommitDigest,
  type AiCommitDigest,
  type AiReportSnapshotState,
  type AiRunScope
} from '@shared/ai'
import type { AiActiveSource } from '@shared/ai-providers'
import type { CommitItem } from '@shared/models'
import {
  buildRetryTurnPlan,
  createChatId,
  extractToolResultText,
  isSnapshotState,
  looksLikeToolError,
  parseAiErrorCode,
  stripCommitPreviewLinks,
  stripIpcErrorPrefix,
  summarizeToolResult,
  toHistoryMessages,
  type AiChatTurn,
  type AiToolStep
} from './chatHelpers'
import { GitFeedIpcAgent } from './ipcAgent'

export { stripCommitPreviewLinks, type AiChatTurn, type AiToolStep }

export interface UseAiChatParams {
  scope: AiRunScope
  commits: CommitItem[]
  model?: string
  source?: AiActiveSource
}

export interface UseAiChatResult {
  turns: AiChatTurn[]
  isRunning: boolean
  snapshot: AiReportSnapshotState | null
  latestReportMarkdown: string
  sendMessage: (promptText: string) => Promise<void>
  retryLastTurn: (fallbackPrompt?: string) => Promise<void>
  cancelRun: () => void
  resetConversation: () => void
}

export function useAiChat({ scope, commits, model, source }: UseAiChatParams): UseAiChatResult {
  const [turns, setTurns] = useState<AiChatTurn[]>([])
  const [isRunning, setIsRunning] = useState<boolean>(false)
  const [snapshot, setSnapshot] = useState<AiReportSnapshotState | null>(null)

  const turnsRef = useRef<AiChatTurn[]>([])
  const agentRef = useRef<GitFeedIpcAgent | null>(null)
  const activeRunIdRef = useRef<string | null>(null)
  const activeAssistantIdRef = useRef<string | null>(null)
  const cancelledRunIdsRef = useRef<Set<string>>(new Set())

  const updateTurns = useCallback((updater: (prev: AiChatTurn[]) => AiChatTurn[]) => {
    setTurns((prev) => {
      const next = updater(prev)
      turnsRef.current = next
      return next
    })
  }, [])

  useEffect(() => {
    return () => {
      agentRef.current?.abortRun()
      activeRunIdRef.current = null
    }
  }, [])

  const commitDigests = useMemo<AiCommitDigest[]>(
    () =>
      commits
        .map((commit) => toAiCommitDigest(commit))
        .filter((item): item is AiCommitDigest => item !== null),
    [commits]
  )

  const updateAssistantTurn = useCallback(
    (assistantId: string, mutator: (turn: AiChatTurn) => AiChatTurn) => {
      updateTurns((prev) => prev.map((turn) => (turn.id === assistantId ? mutator(turn) : turn)))
    },
    [updateTurns]
  )

  const executeRun = useCallback(
    async (baseTurns: AiChatTurn[], agentMessages: Message[]): Promise<void> => {
      const runId = createChatId('run')
      const assistantTurnId = createChatId('assistant')
      const assistantTurn: AiChatTurn = {
        id: assistantTurnId,
        role: 'assistant',
        content: '',
        createdAt: new Date().toISOString(),
        toolSteps: [],
        status: 'streaming'
      }

      updateTurns(() => [...baseTurns, assistantTurn])
      setIsRunning(true)
      setSnapshot({ phase: 'analyzing', model })
      activeRunIdRef.current = runId
      activeAssistantIdRef.current = assistantTurnId

      if (!agentRef.current) {
        agentRef.current = new GitFeedIpcAgent({
          threadId: createChatId('thread'),
          scope,
          commits: commitDigests,
          model,
          source
        })
      } else {
        agentRef.current.setRunContext({ scope, commits: commitDigests, model, source })
      }

      const agent = agentRef.current
      agent.setMessages(agentMessages)

      const subscriber: AgentSubscriber = {
        onTextMessageContentEvent: ({ event }) => {
          if (activeRunIdRef.current !== runId) return
          updateAssistantTurn(assistantTurnId, (turn) => ({
            ...turn,
            content: `${turn.content}${event.delta}`
          }))
        },
        onToolCallStartEvent: ({ event }) => {
          if (activeRunIdRef.current !== runId) return
          updateAssistantTurn(assistantTurnId, (turn) => {
            const existing = turn.toolSteps ?? []
            if (existing.some((step) => step.id === event.toolCallId)) return turn
            return {
              ...turn,
              toolSteps: [
                ...existing,
                {
                  id: event.toolCallId,
                  toolName: event.toolCallName,
                  argsText: '',
                  status: 'loading'
                }
              ]
            }
          })
        },
        onToolCallArgsEvent: ({ event, toolCallBuffer, partialToolCallArgs }) => {
          if (activeRunIdRef.current !== runId) return
          updateAssistantTurn(assistantTurnId, (turn) => ({
            ...turn,
            toolSteps: (turn.toolSteps ?? []).map((step) =>
              step.id === event.toolCallId
                ? { ...step, argsText: toolCallBuffer, parsedArgs: partialToolCallArgs }
                : step
            )
          }))
        },
        onToolCallEndEvent: ({ event, toolCallArgs }) => {
          if (activeRunIdRef.current !== runId) return
          updateAssistantTurn(assistantTurnId, (turn) => ({
            ...turn,
            toolSteps: (turn.toolSteps ?? []).map((step) =>
              step.id === event.toolCallId ? { ...step, parsedArgs: toolCallArgs } : step
            )
          }))
        },
        onToolCallResultEvent: ({ event }) => {
          if (activeRunIdRef.current !== runId) return
          const contentText = extractToolResultText(event.content)
          const isErr = looksLikeToolError(contentText)
          const summary = summarizeToolResult(contentText)
          updateAssistantTurn(assistantTurnId, (turn) => ({
            ...turn,
            toolSteps: (turn.toolSteps ?? []).map((step) =>
              step.id === event.toolCallId
                ? { ...step, status: isErr ? 'error' : 'success', resultSummary: summary }
                : step
            )
          }))
        },
        onStateSnapshotEvent: ({ event }) => {
          if (activeRunIdRef.current !== runId || !isSnapshotState(event.snapshot)) return
          const nextSnapshot = event.snapshot
          setSnapshot(nextSnapshot)
          if (nextSnapshot.reportMarkdown) {
            updateAssistantTurn(assistantTurnId, (turn) =>
              turn.content.trim().length > 0
                ? turn
                : { ...turn, content: nextSnapshot.reportMarkdown ?? '' }
            )
          }
        },
        onRunErrorEvent: ({ event }) => {
          if (activeRunIdRef.current !== runId) return
          const wasCancelled =
            cancelledRunIdsRef.current.has(runId) || event.code === 'run_cancelled'
          const cleanMessage = stripIpcErrorPrefix(event.message)
          const errorCode = parseAiErrorCode(event.code, cleanMessage)
          updateAssistantTurn(assistantTurnId, (turn) => ({
            ...turn,
            status: wasCancelled ? 'cancelled' : 'error',
            errorCode: wasCancelled ? 'run_cancelled' : errorCode,
            errorMessage: wasCancelled ? undefined : cleanMessage,
            toolSteps: turn.toolSteps?.map((step) =>
              step.status === 'loading' ? { ...step, status: 'error' } : step
            )
          }))
        },
        onRunFinishedEvent: ({ outcome }) => {
          if (activeRunIdRef.current !== runId) return
          const wasCancelled = cancelledRunIdsRef.current.has(runId) || outcome === 'cancelled'
          updateAssistantTurn(assistantTurnId, (turn) => ({
            ...turn,
            status: turn.status === 'error' ? 'error' : wasCancelled ? 'cancelled' : 'done',
            toolSteps: turn.toolSteps?.map((step) =>
              step.status === 'loading'
                ? { ...step, status: wasCancelled ? 'error' : 'success' }
                : step
            )
          }))
        },
        onRunFailed: ({ error }) => {
          if (activeRunIdRef.current !== runId) return
          const wasCancelled = cancelledRunIdsRef.current.has(runId)
          const cleanMessage = stripIpcErrorPrefix(error.message)
          const errorCode = parseAiErrorCode(undefined, cleanMessage)
          updateAssistantTurn(assistantTurnId, (turn) => ({
            ...turn,
            status: wasCancelled ? 'cancelled' : 'error',
            errorCode: wasCancelled ? 'run_cancelled' : errorCode,
            errorMessage: wasCancelled ? undefined : cleanMessage,
            toolSteps: turn.toolSteps?.map((step) =>
              step.status === 'loading' ? { ...step, status: 'error' } : step
            )
          }))
        }
      }

      try {
        await agent.runAgent({ runId }, subscriber)
      } catch (error) {
        if (activeRunIdRef.current === runId && !cancelledRunIdsRef.current.has(runId)) {
          const cleanMessage = stripIpcErrorPrefix(
            error instanceof Error ? error.message : String(error)
          )
          const errorCode = parseAiErrorCode(undefined, cleanMessage)
          updateAssistantTurn(assistantTurnId, (turn) =>
            turn.status === 'error' || turn.status === 'cancelled'
              ? turn
              : { ...turn, status: 'error', errorCode, errorMessage: cleanMessage }
          )
        }
      } finally {
        cancelledRunIdsRef.current.delete(runId)
        if (activeRunIdRef.current === runId) {
          activeRunIdRef.current = null
          activeAssistantIdRef.current = null
          setIsRunning(false)
        }
      }
    },
    [commitDigests, model, scope, source, updateAssistantTurn, updateTurns]
  )

  const sendMessage = useCallback(
    async (rawPrompt: string): Promise<void> => {
      const promptText = rawPrompt.trim()
      if (!promptText || isRunning) return

      const userTurn: AiChatTurn = {
        id: createChatId('user'),
        role: 'user',
        content: promptText,
        createdAt: new Date().toISOString(),
        status: 'done'
      }
      const priorHistory = toHistoryMessages(turnsRef.current)
      await executeRun(
        [...turnsRef.current, userTurn],
        [...priorHistory, { id: userTurn.id, role: 'user', content: promptText }]
      )
    },
    [executeRun, isRunning]
  )

  const retryLastTurn = useCallback(
    async (fallbackPrompt?: string): Promise<void> => {
      if (isRunning) return
      const plan = buildRetryTurnPlan(turnsRef.current)
      if (!plan) {
        if (fallbackPrompt) {
          await sendMessage(fallbackPrompt)
        }
        return
      }
      await executeRun(plan.preservedTurns, plan.agentMessages)
    },
    [executeRun, isRunning, sendMessage]
  )

  const cancelRun = useCallback(() => {
    const runId = activeRunIdRef.current
    const assistantId = activeAssistantIdRef.current
    if (!runId) return
    cancelledRunIdsRef.current.add(runId)
    agentRef.current?.abortRun()
    if (assistantId) {
      updateAssistantTurn(assistantId, (turn) => ({
        ...turn,
        status: 'cancelled',
        toolSteps: turn.toolSteps?.map((step) =>
          step.status === 'loading' ? { ...step, status: 'error' } : step
        )
      }))
    }
    setSnapshot((prev) => (prev ? { ...prev, phase: 'cancelled' } : { phase: 'cancelled' }))
    activeRunIdRef.current = null
    activeAssistantIdRef.current = null
    setIsRunning(false)
  }, [updateAssistantTurn])

  const resetConversation = useCallback(() => {
    if (activeRunIdRef.current) {
      cancelledRunIdsRef.current.add(activeRunIdRef.current)
      agentRef.current?.abortRun()
      activeRunIdRef.current = null
      activeAssistantIdRef.current = null
    }
    agentRef.current = null
    setIsRunning(false)
    setSnapshot(null)
    updateTurns(() => [])
  }, [updateTurns])

  const latestReportMarkdown = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      const turn = turns[i]
      if (turn.role === 'assistant' && turn.content.trim()) return turn.content
    }
    return snapshot?.reportMarkdown ?? ''
  }, [snapshot?.reportMarkdown, turns])

  return {
    turns,
    isRunning,
    snapshot,
    latestReportMarkdown,
    sendMessage,
    retryLastTurn,
    cancelRun,
    resetConversation
  }
}
