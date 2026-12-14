import type { Message } from '@ag-ui/core'
import {
  AiErrorCodeSchema,
  type AiErrorCode,
  type AiReportPeriodKind,
  type AiReportSnapshotState,
  type AiRunScope
} from '@shared/ai'
import type {
  AiActiveSource,
  AiCatalogModel,
  AiCatalogProvider,
  AiConfiguredProvider,
  AiProviderProtocol,
  AiProviderSaveInput
} from '@shared/ai-providers'

export interface AiToolStep {
  id: string
  toolName: string
  argsText: string
  parsedArgs?: Record<string, unknown>
  status: 'loading' | 'success' | 'error'
  resultSummary?: string
}

export interface AiChatTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  toolSteps?: AiToolStep[]
  status?: 'streaming' | 'done' | 'error' | 'cancelled'
  errorCode?: AiErrorCode
  errorMessage?: string
}

export function createChatId(prefix: string): string {
  const uid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  return `${prefix}-${uid}`
}

export function stripIpcErrorPrefix(message: string): string {
  return message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '').trim()
}

const TOOL_ERROR_PREFIXES = ['Tool error:', 'Error:', '错误：', '{"error"']

export function parseAiErrorCode(code: unknown, fallbackMessage?: string): AiErrorCode {
  const parsed = AiErrorCodeSchema.safeParse(code)
  if (parsed.success) return parsed.data
  const found =
    fallbackMessage &&
    AiErrorCodeSchema.options.find((item) => item !== 'unknown' && fallbackMessage.includes(item))
  return found || 'unknown'
}

export function extractToolResultText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((p) =>
      p && typeof p === 'object' && 'text' in p && typeof p.text === 'string' ? p.text : ''
    )
    .join('\n')
}

export function looksLikeToolError(content: string): boolean {
  const trimmed = content.trim()
  return TOOL_ERROR_PREFIXES.some((prefix) => trimmed.startsWith(prefix))
}

export function summarizeToolResult(content: string): string {
  const singleLine = content.replace(/\s+/g, ' ').trim()
  return singleLine.length <= 140 ? singleLine : `${singleLine.slice(0, 140)}…`
}

export const isSnapshotState = (value: unknown): value is AiReportSnapshotState =>
  Boolean(value && typeof value === 'object' && 'phase' in value)

export const stripCommitPreviewLinks = (markdown: string): string =>
  markdown.replace(/\[(`?[0-9a-f]{4,64}`?)\]\(<?#commit\/[^>)\s]+>?\)/gi, '$1')

export const toHistoryMessages = (turns: AiChatTurn[]): Message[] =>
  turns
    .filter((t) => t.content.trim().length > 0 && t.status !== 'error')
    .map((t) => ({ id: t.id, role: t.role, content: t.content }))

export interface RetryTurnPlan {
  preservedTurns: AiChatTurn[]
  agentMessages: Message[]
  userTurn: AiChatTurn
}

export function buildRetryTurnPlan(turns: AiChatTurn[]): RetryTurnPlan | null {
  let idx = turns.length - 1
  while (idx >= 0 && turns[idx].role !== 'user') idx -= 1
  if (idx < 0) return null
  const userTurn = turns[idx]
  return {
    preservedTurns: turns.slice(0, idx + 1),
    agentMessages: [
      ...toHistoryMessages(turns.slice(0, idx)),
      { id: userTurn.id, role: 'user', content: userTurn.content }
    ],
    userTurn
  }
}

const PROVIDER_SOURCE_PREFIX = 'provider:'

export const encodeActiveSourceKey = (source: AiActiveSource): string =>
  source.kind === 'siwc' ? 'siwc' : `${PROVIDER_SOURCE_PREFIX}${source.providerId}`

export function decodeActiveSourceKey(key: string): AiActiveSource {
  if (key.startsWith(PROVIDER_SOURCE_PREFIX)) {
    const providerId = key.slice(PROVIDER_SOURCE_PREFIX.length).trim()
    if (providerId) return { kind: 'provider', providerId }
  }
  return { kind: 'siwc' }
}

export function resolveEffectiveAiSource(params: {
  configuredSource?: AiActiveSource
  isSiwcSignedIn: boolean
  isSiwcGranted: boolean
  enabledProviders: AiConfiguredProvider[]
}): AiActiveSource | null {
  const { configuredSource, isSiwcSignedIn, isSiwcGranted, enabledProviders } = params
  if (configuredSource?.kind === 'provider') {
    if (enabledProviders.some((item) => item.id === configuredSource.providerId))
      return configuredSource
  } else if (configuredSource?.kind === 'siwc' && isSiwcSignedIn && isSiwcGranted) {
    return { kind: 'siwc' }
  }
  if (isSiwcSignedIn && isSiwcGranted) return { kind: 'siwc' }
  if (enabledProviders.length > 0) return { kind: 'provider', providerId: enabledProviders[0].id }
  return isSiwcSignedIn ? { kind: 'siwc' } : null
}

export function formatContextLimit(limit?: number): string | null {
  if (!limit || !Number.isFinite(limit) || limit <= 0) return null
  if (limit >= 1_000_000) {
    const m = limit / 1_000_000
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`
  }
  return limit >= 1_000 ? `${Math.round(limit / 1_000)}K` : String(limit)
}

export function getProviderMonogram(name: string): string {
  const cleaned = name.trim()
  if (!cleaned) return 'AI'
  const words = cleaned.match(/[A-Za-z0-9]+/g)
  if (words && words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase()
  return (
    words && words[0].length >= 2 ? words[0].slice(0, 2) : Array.from(cleaned).slice(0, 2).join('')
  ).toUpperCase()
}

const PROTOCOL_META: Record<AiProviderProtocol, { labelKey: string; defaultLabel: string }> = {
  anthropic: {
    labelKey: 'ai.providers.protocolAnthropic',
    defaultLabel: 'Anthropic'
  },
  google: { labelKey: 'ai.providers.protocolGoogle', defaultLabel: 'Google' },
  'openai-compatible': {
    labelKey: 'ai.providers.protocolOpenAi',
    defaultLabel: 'OpenAI 兼容'
  }
}

export function getProtocolMeta(p: AiProviderProtocol): (typeof PROTOCOL_META)[AiProviderProtocol] {
  return PROTOCOL_META[p]
}

export function filterProviderModels(
  models: AiCatalogModel[],
  toolCallOnly: boolean
): AiCatalogModel[] {
  return toolCallOnly ? models.filter((item) => item.toolCall) : models
}

export function resolveInitialProviderModel(provider?: AiCatalogProvider | null): string {
  return provider?.models.find((item) => item.toolCall)?.id ?? provider?.models[0]?.id ?? ''
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const p = new URL(value.trim()).protocol
    return p === 'http:' || p === 'https:'
  } catch {
    return false
  }
}

export function isLocalhostOpenAiUrl(protocol: AiProviderProtocol, baseUrl: string): boolean {
  if (protocol !== 'openai-compatible') return false
  try {
    const { protocol: p, hostname } = new URL(baseUrl.trim())
    return (
      (p === 'http:' || p === 'https:') &&
      ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname.toLowerCase())
    )
  } catch {
    return false
  }
}

export function isKeyOptionalProvider(
  protocol: AiProviderProtocol,
  baseUrl: string,
  catalogMatch?: AiCatalogProvider | null
): boolean {
  return (
    Boolean(catalogMatch && !catalogMatch.requiresApiKey) || isLocalhostOpenAiUrl(protocol, baseUrl)
  )
}

export function buildProviderSaveInput(params: {
  editingProvider: AiConfiguredProvider | null
  catalogId?: string
  name: string
  protocol: AiProviderProtocol
  baseUrl: string
  apiKey: string
  defaultModel: string
  enabled: boolean
  isCustom: boolean
}): AiProviderSaveInput {
  const apiKey = params.apiKey.trim()
  const defaultModel = params.defaultModel.trim()
  return {
    ...(params.editingProvider ? { id: params.editingProvider.id } : {}),
    ...(params.catalogId ? { catalogId: params.catalogId } : {}),
    name: params.name.trim(),
    protocol: params.protocol,
    baseUrl: params.baseUrl.trim(),
    ...(apiKey ? { apiKey } : {}),
    ...(params.editingProvider?.hasApiKey && !apiKey ? { keepExistingApiKey: true } : {}),
    ...(defaultModel ? { defaultModel } : {}),
    enabled: params.enabled,
    isCustom: params.isCustom
  }
}

export type TranslateFn = (
  key: string,
  options?: { defaultValue?: string; [key: string]: unknown }
) => string

export interface AiPeriodMeta {
  periodKind: AiReportPeriodKind
  reportName: string
  actionLabel: string
  panelTitle: string
  defaultPrompt: string
}

const AI_PERIOD_DEFAULTS: Record<AiReportPeriodKind, [string, string, string, string]> = {
  day: ['日报', 'AI 生成日报', 'AI 日报整理', '润色下日报'],
  week: ['周报', 'AI 生成周报', 'AI 周报整理', '润色下周报'],
  month: ['月报', 'AI 生成月报', 'AI 月报整理', '润色下月报'],
  quarter: ['季报', 'AI 生成季报', 'AI 季报整理', '润色下季报'],
  year: ['年报', 'AI 生成年报', 'AI 年报整理', '润色下年报'],
  custom: ['工作汇报', 'AI 生成汇报', 'AI 报告整理', '润色下当前工作汇报']
}

export function getAiPeriodMeta(periodKind?: AiReportPeriodKind, t?: TranslateFn): AiPeriodMeta {
  const kind: AiReportPeriodKind = periodKind ?? 'custom'
  const [reportName, actionLabel, panelTitle, defaultPrompt] = AI_PERIOD_DEFAULTS[kind]
  const tr: TranslateFn = t ?? ((_k, opts) => opts?.defaultValue ?? _k)
  return {
    periodKind: kind,
    reportName: tr(`ai.period.${kind}.reportName`, { defaultValue: reportName }),
    actionLabel: tr(`ai.period.${kind}.actionLabel`, { defaultValue: actionLabel }),
    panelTitle: tr(`ai.period.${kind}.panelTitle`, { defaultValue: panelTitle }),
    defaultPrompt: tr(`ai.period.${kind}.defaultPrompt`, { defaultValue: defaultPrompt })
  }
}

export const AI_PROVIDER_PROTOCOLS: AiProviderProtocol[] = [
  'openai-compatible',
  'anthropic',
  'google'
]

export function buildAiStarterPrompts(
  t: TranslateFn,
  periodKind?: AiReportPeriodKind
): Array<{ key: string; label: string; prompt: string }> {
  const { reportName, defaultPrompt } = getAiPeriodMeta(periodKind, t)
  const shortName =
    periodKind && periodKind !== 'custom'
      ? reportName
      : t('ai.period.shortReport', { defaultValue: '汇报' })
  return [
    {
      key: 'default-report',
      label: t('ai.chat.starterTheme', { reportName: shortName, defaultValue: `润色${shortName}` }),
      prompt: defaultPrompt
    },
    {
      key: 'top-five',
      label: t('ai.chat.starterBullets', { defaultValue: '压缩成 5 条以内重点' }),
      prompt: t('ai.chat.starterBulletsPrompt', { defaultValue: '压缩成 5 条以内重点' })
    },
    {
      key: 'risks-followup',
      label: t('ai.chat.starterRisks', { defaultValue: '梳理核心进展与风险' }),
      prompt: t('ai.chat.starterRisksPrompt', { defaultValue: '梳理核心进展与风险' })
    }
  ]
}

export function buildAiSourceOptions(params: {
  isSiwcReady: boolean
  enabledProviders: AiConfiguredProvider[]
  t: TranslateFn
}): Array<{ value: string; label: string }> {
  const list = params.enabledProviders.map((p) => ({
    value: encodeActiveSourceKey({ kind: 'provider', providerId: p.id }),
    label: p.name
  }))
  return params.isSiwcReady
    ? [
        { value: 'siwc', label: params.t('ai.chat.sourceSiwc', { defaultValue: 'ChatGPT 订阅' }) },
        ...list
      ]
    : list
}

export type AiAutoRunAction = 'noop' | 'wait' | 'skip' | 'run'

export function buildAiScopeSignature(scope: AiRunScope, commitCount: number): string {
  return `${scope.periodKind ?? 'custom'}:${scope.timeRangeLabel}:${commitCount}`
}

export function resolveAiAutoRunAction(p: {
  autoRunNonce?: number
  lastHandledNonce: number
  isLoading: boolean
  hasAnyConfiguredSource: boolean
  turnsCount: number
  isRunning: boolean
  commitsCount: number
}): AiAutoRunAction {
  if (!p.autoRunNonce || p.autoRunNonce <= p.lastHandledNonce) return 'noop'
  if (p.isLoading) return 'wait'
  if (!p.hasAnyConfiguredSource || p.turnsCount > 0 || p.commitsCount === 0) return 'skip'
  return p.isRunning ? 'wait' : 'run'
}

export function getAiChatCopy(
  t: TranslateFn,
  reportName: string,
  dateRange: string,
  count: number
): { noCommits: string; readyTitle: string; readySub: string; banner: string } {
  const noCommitsD = '当前筛选范围内没有提交记录，调整筛选后再开始 AI 分析'
  const titleD = `已就绪，当前范围共 ${count} 条提交`
  const subD =
    'AI 会自动按主题合并去重、精简表达；遇到含糊的提交时，会按需只读查看本地 Diff 或代码。'
  const bannerD = `当前周期已更新为 ${reportName}（${dateRange}）`
  return {
    noCommits: t('ai.chat.noCommits', { defaultValue: noCommitsD }),
    readyTitle: t('ai.chat.readyTitle', { count, defaultValue: titleD }),
    readySub: t('ai.chat.readySubtitle', { defaultValue: subD }),
    banner: t('ai.chat.periodUpdatedBanner', { reportName, dateRange, defaultValue: bannerD })
  }
}

export function buildProtocolSelectOptions(
  t: TranslateFn
): Array<{ value: AiProviderProtocol; label: string }> {
  return AI_PROVIDER_PROTOCOLS.map((value) => ({
    value,
    label: t(PROTOCOL_META[value].labelKey, { defaultValue: PROTOCOL_META[value].defaultLabel })
  }))
}
