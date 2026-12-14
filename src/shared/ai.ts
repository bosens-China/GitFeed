import type { BaseEvent } from '@ag-ui/core'
import { z } from 'zod'
import { AiActiveSourceSchema, type AiActiveSource } from './ai-providers'
import type { CommitItem } from './models'

export const CHATGPT_USAGE_SETTINGS_URL = 'https://chatgpt.com/settings/usage'
export const MAX_AI_SKILL_LENGTH = 20_000
export const MAX_AI_CHAT_MESSAGES = 40
export const MAX_AI_COMMITS_PER_RUN = 400

export const DEFAULT_AI_SYSTEM_PROMPT = `你是 GitFeed 的本地 Git 提交分析助手，负责基于提供的提交记录整理工作汇报。

- **严格基于事实**：只依据提供的提交记录与只读工具结果总结，绝不编造未出现的工作内容。
- **按需调用工具**：优先直接分析提交信息与文件变更统计；仅当提交信息过于含糊、缺少上下文时，才调用 \`get_commit_diff\` 或 \`read_repo_file\` 读取必要片段。
- **保护内部元数据**：提交列表中的 \`repoId\` 与 \`hash\` 仅供工具调用参数使用，不要主动暴露给用户。
- **响应追问**：若用户在后续对话中提出篇幅、语言、视角或附带提交引用等新要求，优先遵循用户最新指令。`

export const DEFAULT_AI_WEEKLY_REPORT_SKILL = `请将当前范围内的提交记录润色整理为精简、准确、面向人阅读的 Markdown 汇报：

- **合并去重**：围绕同一功能、需求或缺陷的多次提交合并为一条结果要点，过滤纯格式化、冲突合并、临时调试等噪音提交。
- **大类 + 子类结构**：开头可用 1 句话概括核心进展（可选）；大类使用三级标题（\`### 大类名称\`），子类使用 \`- **子类名称**：简明概括\`，突出交付结果与价值。
- **正文干净**：默认不附带 Git commit hash、提交 ID 或 \`#commit/...\` 链接，除非用户在后续对话中明确要求。
- **后续关注**：仅在存在明确风险、遗留问题或下阶段衔接点时补充简短的「### 后续关注」大类；没有则不写。`

export const AiErrorCodeSchema = z.enum([
  'not_signed_in',
  'plan_usage_not_granted',
  'auth_expired',
  'auth_cancelled',
  'auth_failed',
  'invalid_api_key',
  'provider_not_configured',
  'rate_limited',
  'usage_limit_exceeded',
  'usage_unavailable',
  'model_unavailable',
  'run_cancelled',
  'network_error',
  'invalid_request',
  'unknown'
])

export type AiErrorCode = z.infer<typeof AiErrorCodeSchema>

export const AiAuthStatusSchema = z.enum(['signed_out', 'signing_in', 'signed_in', 'expired'])
export type AiAuthStatus = z.infer<typeof AiAuthStatusSchema>

export interface AiAuthUser {
  sub: string
  email?: string
  name?: string
}

export interface AiAuthState {
  status: AiAuthStatus
  user?: AiAuthUser
  /** Whether the granted OAuth scope includes `chatgpt.tokens.use.direct`. */
  planUsageGranted: boolean
  /** Whether the user has seen the first-time "You're using your ChatGPT plan" notice. */
  hasSeenPlanNotice: boolean
  /** ISO timestamp when the current access token expires, if known. */
  expiresAt?: string
  lastError?: {
    code: AiErrorCode
    message: string
  }
}

export interface AiSignInResult {
  ok: boolean
  authState: AiAuthState
  isFirstSignIn?: boolean
  errorCode?: AiErrorCode
  errorMessage?: string
}

export interface AiModelOption {
  slug: string
  displayName: string
  description?: string
}

export interface AiSkillConfig {
  content: string
  isCustom: boolean
  updatedAt?: string
}

export interface AiSettings {
  selectedModel: string | null
  activeSource?: AiActiveSource
  skill: AiSkillConfig
  systemPrompt: AiSkillConfig
  hasSeenPlanNotice: boolean
}

export const AiSettingsUpdateSchema = z
  .object({
    selectedModel: z.string().trim().min(1).max(200).nullable().optional(),
    activeSource: AiActiveSourceSchema.optional(),
    skillContent: z.string().max(MAX_AI_SKILL_LENGTH).optional(),
    systemPrompt: z.string().max(MAX_AI_SKILL_LENGTH).nullable().optional(),
    hasSeenPlanNotice: z.boolean().optional()
  })
  .strict()

export type AiSettingsUpdate = z.infer<typeof AiSettingsUpdateSchema>

export const AiCommitFileSummarySchema = z.object({
  path: z.string().min(1).max(1024),
  status: z.enum(['A', 'M', 'D', 'R', 'C', 'T', 'U', '?']),
  previousPath: z.string().max(1024).optional(),
  additions: z.number().int().nullable(),
  deletions: z.number().int().nullable(),
  binary: z.boolean()
})

export type AiCommitFileSummary = z.infer<typeof AiCommitFileSummarySchema>

export const AiCommitDigestSchema = z.object({
  hash: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/iu),
  shortHash: z.string().min(4).max(16),
  repoId: z.string().min(1).max(4096),
  repoName: z.string().min(1).max(255),
  authorName: z.string().max(255),
  authorEmail: z.string().max(320),
  authoredAt: z.string().min(1).max(64),
  message: z.string().max(16_000),
  branch: z.string().max(512),
  isMerge: z.boolean(),
  files: z.array(AiCommitFileSummarySchema).max(500)
})

export type AiCommitDigest = z.infer<typeof AiCommitDigestSchema>

export const AiReportPeriodKindSchema = z.enum([
  'day',
  'week',
  'month',
  'quarter',
  'year',
  'custom'
])

export type AiReportPeriodKind = z.infer<typeof AiReportPeriodKindSchema>

export const AiRunScopeSchema = z.object({
  kind: z.enum(['project', 'weekly']),
  title: z.string().trim().min(1).max(200),
  timeRangeLabel: z.string().trim().min(1).max(200),
  periodKind: AiReportPeriodKindSchema.optional(),
  repoId: z.string().min(1).max(4096).optional(),
  repoName: z.string().min(1).max(255).optional(),
  layout: z.enum(['timeline', 'project']).optional(),
  language: z.enum(['zh', 'en']).optional()
})

export type AiRunScope = z.infer<typeof AiRunScopeSchema>

export const AiChatMessageSchema = z.object({
  id: z.string().min(1).max(128),
  role: z.enum(['user', 'assistant']),
  content: z.string().max(100_000),
  createdAt: z.string().max(64).optional()
})

export type AiChatMessage = z.infer<typeof AiChatMessageSchema>

export const AiRunRequestSchema = z.object({
  threadId: z.string().min(1).max(128),
  runId: z.string().min(1).max(128),
  scope: AiRunScopeSchema,
  commits: z.array(AiCommitDigestSchema).max(MAX_AI_COMMITS_PER_RUN),
  messages: z.array(AiChatMessageSchema).max(MAX_AI_CHAT_MESSAGES),
  model: z.string().trim().min(1).max(200).optional(),
  source: AiActiveSourceSchema.optional()
})

export type AiRunRequest = z.infer<typeof AiRunRequestSchema>

export interface AiRunStartResult {
  runId: string
  threadId: string
  model: string
}

export interface AiRunCancelResult {
  canceled: boolean
}

export interface AiReportSnapshotState {
  phase: 'idle' | 'analyzing' | 'inspecting' | 'writing' | 'completed' | 'error' | 'cancelled'
  model?: string
  reportMarkdown?: string
  inspectedCommits?: string[]
  errorCode?: AiErrorCode
  errorMessage?: string
}

export interface AiAgUiStreamPayload {
  runId: string
  threadId: string
  event: BaseEvent
}

export function toAiCommitDigest(commit: CommitItem): AiCommitDigest | null {
  if (!commit.repoId) return null
  return {
    hash: commit.hash,
    shortHash: commit.shortHash,
    repoId: commit.repoId,
    repoName: commit.repoName || 'Repository',
    authorName: commit.authorName,
    authorEmail: commit.authorEmail,
    authoredAt: commit.authoredAt,
    message: commit.message.slice(0, 16_000),
    branch: commit.branch,
    isMerge: commit.isMerge,
    files: commit.files.slice(0, 500).map((file) => ({
      path: file.path,
      status: file.status,
      previousPath: file.previousPath,
      additions: file.additions,
      deletions: file.deletions,
      binary: file.binary
    }))
  }
}
