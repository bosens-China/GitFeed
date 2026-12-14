import type { AiErrorCode } from '@shared/ai'

const DISALLOWED_SIWC_RESPONSE_FIELDS = [
  'temperature',
  'top_p',
  'max_output_tokens',
  'max_tool_calls',
  'metadata',
  'user',
  'truncation',
  'background',
  'conversation',
  'previous_response_id',
  'moderation',
  'multi_agent',
  'prompt',
  'prompt_cache_retention',
  'safety_identifier',
  'top_logprobs'
] as const

export class AiServiceError extends Error {
  readonly code: AiErrorCode
  readonly status?: number

  constructor(code: AiErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'AiServiceError'
    this.code = code
    this.status = status
  }
}

function classifyCombinedError(
  combinedLower: string,
  detailMessage: string,
  status?: number
): { code: AiErrorCode; message: string } | null {
  if (combinedLower.includes('subscription_sharing_usage_limit_exceeded') || status === 429) {
    return {
      code: 'usage_limit_exceeded',
      message: '已达到 ChatGPT 订阅额度或应用的使用限额，请前往 ChatGPT 设置查看并调整额度。'
    }
  }
  if (combinedLower.includes('subscription_sharing_usage_unavailable') || status === 503) {
    return {
      code: 'usage_unavailable',
      message: 'ChatGPT 订阅额度校验暂时不可用，请稍后重试。'
    }
  }
  if (combinedLower.includes('subscription_sharing_user_not_eligible')) {
    return {
      code: 'plan_usage_not_granted',
      message: '当前 ChatGPT 账号或工作区暂不支持在该应用中使用 ChatGPT 订阅额度。'
    }
  }
  if (
    combinedLower.includes('subscription_sharing_invalid_user') ||
    combinedLower.includes('invalid_grant') ||
    status === 401
  ) {
    return {
      code: 'auth_expired',
      message: 'ChatGPT 登录状态已失效，请重新登录。'
    }
  }
  if (
    combinedLower.includes('model_not_found') ||
    combinedLower.includes('does not exist') ||
    combinedLower.includes('not available')
  ) {
    return {
      code: 'model_unavailable',
      message: detailMessage || '当前选择的模型不可用，请在模型列表中切换其他模型。'
    }
  }
  if (
    combinedLower.includes('subscription_sharing_unsupported_capability') ||
    combinedLower.includes('subscription_sharing_route_not_supported') ||
    status === 400
  ) {
    return {
      code: 'invalid_request',
      message: detailMessage || '请求参数不被当前 ChatGPT 接口支持。'
    }
  }
  if (status === 403) {
    return {
      code: 'plan_usage_not_granted',
      message: detailMessage || '当前账号无权调用该接口，请检查 ChatGPT 订阅额度授权状态。'
    }
  }
  return null
}

export function classifySiwcHttpError(
  status: number,
  bodyText: string
): { code: AiErrorCode; message: string } {
  let errorCode = ''
  let detailMessage = ''

  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { code?: string; message?: string; type?: string }
      detail?: string
      message?: string
    }
    errorCode = (parsed.error?.code || parsed.error?.type || '').toLowerCase()
    detailMessage = parsed.error?.message || parsed.detail || parsed.message || ''
  } catch {
    detailMessage = bodyText.trim().slice(0, 300)
  }

  const combined = `${errorCode} ${detailMessage}`.toLowerCase()
  return (
    classifyCombinedError(combined, detailMessage, status) ?? {
      code: 'unknown',
      message: detailMessage || `AI 服务请求失败（HTTP ${status}）`
    }
  )
}

export function extractAiError(error: unknown): { code: AiErrorCode; message: string } {
  let cursor: unknown = error
  const visited = new Set<unknown>()
  while (cursor && typeof cursor === 'object' && !visited.has(cursor)) {
    visited.add(cursor)
    if (cursor instanceof AiServiceError) {
      return { code: cursor.code, message: cursor.message }
    }
    const maybe = cursor as {
      name?: string
      code?: unknown
      status?: unknown
      message?: unknown
      error?: { code?: unknown; type?: unknown; message?: unknown }
      cause?: unknown
    }
    if (maybe.name === 'AbortError' || maybe.code === 'ABORT_ERR') {
      return { code: 'run_cancelled', message: '已取消本次 AI 分析。' }
    }

    const codeText = [
      typeof maybe.code === 'string' ? maybe.code : '',
      typeof maybe.error?.code === 'string' ? maybe.error.code : '',
      typeof maybe.error?.type === 'string' ? maybe.error.type : ''
    ]
      .filter(Boolean)
      .join(' ')
    const msgText =
      typeof maybe.error?.message === 'string' && maybe.error.message
        ? maybe.error.message
        : typeof maybe.message === 'string'
          ? maybe.message
          : ''
    const status =
      typeof maybe.status === 'number' && maybe.status >= 400 ? maybe.status : undefined
    const combined = `${codeText} ${msgText}`.toLowerCase()

    const classified = classifyCombinedError(combined, msgText, status)
    if (classified) {
      return classified
    }
    if (status !== undefined) {
      return classifySiwcHttpError(status, msgText)
    }
    if (
      combined.includes('econnrefused') ||
      combined.includes('enotfound') ||
      combined.includes('fetch failed')
    ) {
      return { code: 'network_error', message: '网络连接失败，无法访问 OpenAI 服务。' }
    }
    cursor = maybe.cause
  }

  return {
    code: 'unknown',
    message: error instanceof Error ? error.message : 'AI 分析执行失败'
  }
}

export function sanitizeSiwcResponsesBody(rawBody: string): string {
  let parsed: Record<string, unknown>
  try {
    const value = JSON.parse(rawBody) as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return rawBody
    }
    parsed = value as Record<string, unknown>
  } catch {
    return rawBody
  }

  parsed.store = false
  parsed.stream = true

  if (typeof parsed.input === 'string') {
    parsed.input = [{ type: 'message', role: 'user', content: parsed.input }]
  } else if (Array.isArray(parsed.input)) {
    parsed.input = parsed.input.map((item) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const record = item as Record<string, unknown>
        if (record.role === 'system') {
          return { ...record, role: 'developer' }
        }
      }
      return item
    })
  }

  for (const field of DISALLOWED_SIWC_RESPONSE_FIELDS) {
    if (field in parsed) {
      delete parsed[field]
    }
  }

  return JSON.stringify(parsed)
}

function resolveRequestUrl(input: string | URL | Request): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

export function createSiwcFetch(options: {
  getAccessToken: (forceRefresh?: boolean) => Promise<string>
  onUnauthorized?: () => Promise<void>
  baseFetch?: typeof fetch
}): typeof fetch {
  const baseFetch = options.baseFetch ?? globalThis.fetch

  async function sendOnce(
    input: string | URL | Request,
    init: RequestInit | undefined,
    accessToken: string
  ): Promise<Response> {
    const url = resolveRequestUrl(input)
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    )
    headers.set('Authorization', `Bearer ${accessToken}`)

    let body = init?.body
    const isResponsesPost = method === 'POST' && /\/responses(?:\?|$)/u.test(url)
    if (isResponsesPost && typeof body === 'string') {
      body = sanitizeSiwcResponsesBody(body)
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json')
      }
    }

    try {
      return await baseFetch(input, { ...init, method, headers, body })
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new AiServiceError('run_cancelled', '已取消本次 AI 分析。')
      }
      throw new AiServiceError('network_error', '网络连接失败，无法访问 OpenAI 服务。')
    }
  }

  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const token = await options.getAccessToken(false)
    let response = await sendOnce(input, init, token)

    if (response.status === 401) {
      let refreshedToken: string | null = null
      try {
        refreshedToken = await options.getAccessToken(true)
      } catch (refreshError) {
        await options.onUnauthorized?.()
        throw refreshError
      }

      if (refreshedToken && refreshedToken !== token) {
        response = await sendOnce(input, init, refreshedToken)
      }
      if (response.status === 401) {
        await options.onUnauthorized?.()
      }
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '')
      const classified = classifySiwcHttpError(response.status, errorText)
      throw new AiServiceError(classified.code, classified.message, response.status)
    }

    return response
  }
}
