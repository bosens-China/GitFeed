import {
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_AI_WEEKLY_REPORT_SKILL,
  type AiCommitDigest,
  type AiReportPeriodKind,
  type AiRunRequest
} from '@shared/ai'

const MAX_TOOL_RESULT_PREVIEW_CHARS = 600

const PERIOD_REPORT_NAME_ZH: Record<AiReportPeriodKind, string> = {
  day: '日报',
  week: '周报',
  month: '月报',
  quarter: '季报',
  year: '年报',
  custom: '工作汇报'
}

const PERIOD_REPORT_NAME_EN: Record<AiReportPeriodKind, string> = {
  day: 'Daily Report',
  week: 'Weekly Report',
  month: 'Monthly Report',
  quarter: 'Quarterly Report',
  year: 'Annual Report',
  custom: 'Work Report'
}

export function getPromptReportName(
  periodKind?: AiReportPeriodKind,
  language: 'zh' | 'en' = 'zh'
): string {
  const kind: AiReportPeriodKind = periodKind ?? 'custom'
  return language === 'en' ? PERIOD_REPORT_NAME_EN[kind] : PERIOD_REPORT_NAME_ZH[kind]
}

function formatCommitForPrompt(commit: AiCommitDigest): string {
  const filesSummary = commit.files
    .slice(0, 15)
    .map((file) => {
      const stats = file.binary ? 'binary' : `+${file.additions ?? 0}/-${file.deletions ?? 0}`
      return `${file.status} ${file.path} (${stats})`
    })
    .join(', ')
  const extraFiles = commit.files.length > 15 ? ` (+${commit.files.length - 15} more files)` : ''
  return [
    `- [internal meta: repoId=${commit.repoId} | hash=${commit.hash}] repo=${commit.repoName} | author=${commit.authorName} | at=${commit.authoredAt} | branch=${commit.branch}${commit.isMerge ? ' | merge' : ''}`,
    `  message: ${commit.message.replace(/\n+/g, ' / ').slice(0, 600)}`,
    `  files: ${filesSummary || '(no file stats)'}${extraFiles}`
  ].join('\n')
}

export interface AgentPromptLayers {
  systemPrompt?: string
  polishPrompt: string
}

export function buildAgentSystemPrompt(
  prompts: string | AgentPromptLayers,
  request: AiRunRequest
): string {
  const systemLayer =
    typeof prompts === 'string'
      ? DEFAULT_AI_SYSTEM_PROMPT
      : prompts.systemPrompt?.trim() || DEFAULT_AI_SYSTEM_PROMPT
  const polishLayer =
    typeof prompts === 'string'
      ? prompts.trim() || DEFAULT_AI_WEEKLY_REPORT_SKILL
      : prompts.polishPrompt.trim() || DEFAULT_AI_WEEKLY_REPORT_SKILL
  const reportName = getPromptReportName(request.scope.periodKind, 'zh')
  const scopeLabel =
    request.scope.kind === 'weekly'
      ? `多项目${reportName}（${request.scope.title} / ${request.scope.timeRangeLabel}）`
      : `单项目${reportName}（${request.scope.repoName || request.scope.title} / ${request.scope.timeRangeLabel}）`
  const preferredLanguage = request.scope.language === 'en' ? 'English' : '简体中文'
  const groupingHint =
    request.scope.layout === 'timeline' ? '可按时间脉络或主题分组' : '优先按项目或主题分组'
  const commitSection =
    request.commits.length > 0
      ? request.commits.map(formatCommitForPrompt).join('\n')
      : '（当前筛选范围内没有提交记录）'

  return `## 系统提示词
${systemLayer.trim()}

## 润色提示词
${polishLayer.trim()}

## 当前分析范围与提交记录
- 目标类型：${reportName}
- 分析范围：${scopeLabel}
- 默认语言：${preferredLanguage}（${groupingHint}）
- 提交记录（共 ${request.commits.length} 条；\`repoId\` 与 \`hash\` 仅用于只读工具参数）：
${commitSection}`
}

export function buildConversationMessages(
  request: AiRunRequest
): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (request.messages.length > 0) {
    return request.messages.map((msg) => ({
      role: msg.role,
      content: msg.content
    }))
  }
  const periodKind = request.scope.periodKind ?? 'custom'
  const reportName = getPromptReportName(periodKind, request.scope.language === 'en' ? 'en' : 'zh')
  const defaultPrompt =
    request.scope.language === 'en'
      ? `Polish this ${reportName.toLowerCase()}`
      : periodKind === 'custom'
        ? '润色下当前工作汇报'
        : `润色下${reportName}`
  return [{ role: 'user', content: defaultPrompt }]
}

export function extractChunkText(chunk: { content?: unknown } | undefined): string {
  if (!chunk) return ''
  if (typeof chunk.content === 'string') return chunk.content
  if (Array.isArray(chunk.content)) {
    let text = ''
    for (const part of chunk.content) {
      if (typeof part === 'string') {
        text += part
      } else if (part && typeof part === 'object') {
        const block = part as { type?: string; text?: unknown }
        if (
          (block.type === 'text' || block.type === 'output_text' || block.type === undefined) &&
          typeof block.text === 'string'
        ) {
          text += block.text
        }
      }
    }
    return text
  }
  return ''
}

export function serializeToolArgs(input: unknown): string {
  if (typeof input === 'string') return input
  if (input && typeof input === 'object' && 'input' in input) {
    const inner = (input as { input?: unknown }).input
    if (typeof inner === 'string') return inner
    try {
      return JSON.stringify(inner ?? {})
    } catch {
      return '{}'
    }
  }
  try {
    return JSON.stringify(input ?? {})
  } catch {
    return '{}'
  }
}

export function summarizeToolOutput(output: unknown): string {
  let raw = ''
  if (typeof output === 'string') {
    raw = output
  } else if (output && typeof output === 'object' && 'content' in output) {
    const content = (output as { content?: unknown }).content
    raw = typeof content === 'string' ? content : JSON.stringify(content ?? '')
  } else {
    try {
      raw = JSON.stringify(output ?? '')
    } catch {
      raw = String(output ?? '')
    }
  }
  if (raw.length <= MAX_TOOL_RESULT_PREVIEW_CHARS) return raw
  return `${raw.slice(0, MAX_TOOL_RESULT_PREVIEW_CHARS)}…`
}
