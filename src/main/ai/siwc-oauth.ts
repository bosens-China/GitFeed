import { createHash, createPublicKey, randomBytes, verify, type JsonWebKey } from 'node:crypto'
import http, { type Server } from 'node:http'
import { AiServiceError } from './siwc-fetch'

export const SIWC_ISSUER = 'https://auth.openai.com'
export const SIWC_AUTHORIZE_URL = 'https://auth.openai.com/api/accounts/authorize'
export const SIWC_JWKS_URL = 'https://auth.openai.com/.well-known/jwks.json'
export const SIWC_RESOURCE = 'https://api.openai.com/v1'
export const SIWC_DYNAMIC_CLIENT_ID = 'dynamic_agent_client'
export const SIWC_AGENT_NAME_HINT = 'GitFeed'
export const SIWC_REQUIRED_PLAN_SCOPE = 'chatgpt.tokens.use.direct'
export const SIWC_SCOPES =
  'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'

export function buildAuthorizeUrl(params: {
  clientId?: string
  extAgentHostId: string
  idToken?: string
  email?: string
  grantedScopes: string[]
  state: string
  nonce: string
  codeChallenge: string
}): string {
  const isInitialRegistration = !params.clientId
  const url = new URL(SIWC_AUTHORIZE_URL)
  url.searchParams.set(
    'client_id',
    isInitialRegistration ? SIWC_DYNAMIC_CLIENT_ID : (params.clientId as string)
  )
  if (isInitialRegistration) {
    url.searchParams.set('agent_name_hint', SIWC_AGENT_NAME_HINT)
  } else {
    if (params.idToken) url.searchParams.set('id_token_hint', params.idToken)
    if (params.email) url.searchParams.set('login_hint', params.email)
    if (!params.grantedScopes.includes(SIWC_REQUIRED_PLAN_SCOPE)) {
      url.searchParams.set('prompt', 'consent')
    }
  }
  url.searchParams.set('ext_agent_host_id', params.extAgentHostId)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', SIWC_SCOPES)
  url.searchParams.set('resource', SIWC_RESOURCE)
  url.searchParams.set('state', params.state)
  url.searchParams.set('nonce', params.nonce)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('code_challenge', params.codeChallenge)
  return url.toString()
}

const CALLBACK_PATH = '/auth/callback'
const JWT_CLOCK_SKEW_SECONDS = 60

interface JwksResponse {
  keys?: Array<JsonWebKey & { kid?: string; use?: string; alg?: string }>
}

export interface VerifiedIdTokenClaims {
  sub: string
  email?: string
  name?: string
}

export function toBase64Url(buffer: Buffer): string {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = toBase64Url(randomBytes(32))
  const codeChallenge = toBase64Url(createHash('sha256').update(codeVerifier).digest())
  return { codeVerifier, codeChallenge }
}

export function randomToken(bytes = 24): string {
  return toBase64Url(randomBytes(bytes))
}

export function parseScopes(scopeText?: string): string[] {
  if (!scopeText) return []
  return [
    ...new Set(
      scopeText
        .split(/\s+/u)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ]
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padLen = (4 - (padded.length % 4)) % 4
  const json = Buffer.from(`${padded}${'='.repeat(padLen)}`, 'base64').toString('utf8')
  return JSON.parse(json) as T
}

function buildCallbackHtml(ok: boolean, message: string): string {
  const title = ok ? 'GitFeed 登录成功' : 'GitFeed 登录未完成'
  const escaped = message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f7f8fa;color:#111827}
main{max-width:420px;padding:28px 32px;border-radius:14px;background:#fff;box-shadow:0 8px 30px rgba(0,0,0,.08);text-align:center}
h1{font-size:18px;margin:0 0 10px}p{font-size:14px;color:#4b5563;line-height:1.6;margin:0}</style>
</head><body><main><h1>${title}</h1><p>${escaped}</p></main></body></html>`
}

export function createIdTokenVerifier(fetchImpl: typeof fetch) {
  let cachedJwks: Array<JsonWebKey & { kid?: string }> = []

  async function loadJwks(forceRefresh = false): Promise<Array<JsonWebKey & { kid?: string }>> {
    if (!forceRefresh && cachedJwks.length > 0) return cachedJwks
    const response = await fetchImpl(SIWC_JWKS_URL)
    if (!response.ok) {
      throw new AiServiceError('auth_failed', `无法获取 OpenAI 公钥（HTTP ${response.status}）`)
    }
    const parsed = (await response.json()) as JwksResponse
    const keys = Array.isArray(parsed.keys) ? parsed.keys : []
    if (keys.length === 0) {
      throw new AiServiceError('auth_failed', 'OpenAI 公钥列表为空')
    }
    cachedJwks = keys
    return cachedJwks
  }

  return async function verifyIdToken(
    idToken: string,
    expectedClientId: string,
    expectedNonce: string
  ): Promise<VerifiedIdTokenClaims> {
    const parts = idToken.split('.')
    if (parts.length !== 3) {
      throw new AiServiceError('auth_failed', 'ID Token 格式无效')
    }

    const [headerB64, payloadB64, signatureB64] = parts
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64)
    if (header.alg !== 'RS256') {
      throw new AiServiceError(
        'auth_failed',
        `不支持的 ID Token 签名算法: ${header.alg ?? 'unknown'}`
      )
    }

    let keys = await loadJwks(false)
    let jwk = header.kid ? keys.find((item) => item.kid === header.kid) : keys[0]
    if (!jwk) {
      keys = await loadJwks(true)
      jwk = header.kid ? keys.find((item) => item.kid === header.kid) : keys[0]
    }
    if (!jwk) {
      throw new AiServiceError('auth_failed', '未找到匹配的 OpenAI 公钥以校验 ID Token')
    }

    const publicKey = createPublicKey({ key: jwk, format: 'jwk' })
    const signaturePadded = signatureB64.replace(/-/g, '+').replace(/_/g, '/')
    const padLen = (4 - (signaturePadded.length % 4)) % 4
    const signature = Buffer.from(`${signaturePadded}${'='.repeat(padLen)}`, 'base64')
    const valid = verify(
      'RSA-SHA256',
      Buffer.from(`${headerB64}.${payloadB64}`),
      publicKey,
      signature
    )
    if (!valid) {
      throw new AiServiceError('auth_failed', 'ID Token 签名校验失败')
    }

    const payload = decodeBase64UrlJson<{
      iss?: string
      sub?: string
      aud?: string | string[]
      exp?: number
      nonce?: string
      email?: string
      name?: string
    }>(payloadB64)

    const nowSec = Math.floor(Date.now() / 1000)
    const audiences = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : []

    if (payload.iss !== SIWC_ISSUER) {
      throw new AiServiceError('auth_failed', 'ID Token 签发方不匹配')
    }
    if (!audiences.includes(expectedClientId)) {
      throw new AiServiceError('auth_failed', 'ID Token 受众与当前客户端不匹配')
    }
    if (typeof payload.exp !== 'number' || payload.exp + JWT_CLOCK_SKEW_SECONDS < nowSec) {
      throw new AiServiceError('auth_expired', 'ID Token 已过期')
    }
    if (payload.nonce !== expectedNonce) {
      throw new AiServiceError('auth_failed', 'ID Token Nonce 校验失败')
    }
    if (!payload.sub || typeof payload.sub !== 'string') {
      throw new AiServiceError('auth_failed', 'ID Token 缺少用户标识')
    }

    return {
      sub: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      name: typeof payload.name === 'string' ? payload.name : undefined
    }
  }
}

export async function runLoopbackCallback(options: {
  authorizeUrl: string
  expectedState: string
  existingClientId?: string
  openExternal: (url: string) => Promise<void>
  timeoutMs: number
}): Promise<{ code: string; issuedClientId: string; redirectUri: string }> {
  let server: Server | null = null
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null

  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (cb: () => void): void => {
      if (settled) return
      settled = true
      if (timeoutHandle) clearTimeout(timeoutHandle)
      if (server) {
        server.close(() => undefined)
      }
      cb()
    }

    server = http.createServer((req, res) => {
      let reqUrl: URL
      try {
        reqUrl = new URL(req.url || '/', 'http://127.0.0.1')
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Bad request')
        return
      }
      if (reqUrl.pathname !== CALLBACK_PATH) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Not found')
        return
      }

      const state = reqUrl.searchParams.get('state') || ''
      const error = reqUrl.searchParams.get('error')
      const code = reqUrl.searchParams.get('code') || ''
      const callbackClientId = reqUrl.searchParams.get('client_id') || ''

      if (state !== options.expectedState) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(buildCallbackHtml(false, '登录状态校验失败，请返回 GitFeed 重试。'))
        finish(() => reject(new AiServiceError('auth_failed', 'OAuth state 校验失败')))
        return
      }

      if (error) {
        const cancelled = error === 'access_denied'
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(buildCallbackHtml(false, '你已取消或拒绝授权，可随时返回 GitFeed 重试。'))
        finish(() =>
          reject(
            new AiServiceError(
              cancelled ? 'auth_cancelled' : 'auth_failed',
              cancelled ? '已取消 ChatGPT 登录授权。' : `ChatGPT 登录失败: ${error}`
            )
          )
        )
        return
      }

      if (!code) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(buildCallbackHtml(false, '未收到授权码，请返回 GitFeed 重试。'))
        finish(() => reject(new AiServiceError('auth_failed', '回调缺少授权码')))
        return
      }

      if (
        options.existingClientId &&
        callbackClientId &&
        callbackClientId !== options.existingClientId
      ) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(buildCallbackHtml(false, '返回的客户端标识与当前会话不匹配。'))
        finish(() => reject(new AiServiceError('auth_failed', '回调 client_id 与现有会话不匹配')))
        return
      }

      const issuedClientId = options.existingClientId || callbackClientId
      if (!issuedClientId || issuedClientId === SIWC_DYNAMIC_CLIENT_ID) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(buildCallbackHtml(false, '动态注册未返回有效 client_id，请重试。'))
        finish(() => reject(new AiServiceError('auth_failed', '动态客户端注册未返回 client_id')))
        return
      }

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(buildCallbackHtml(true, '授权已完成，现在可以关闭此页面并返回 GitFeed。'))
      const address = server?.address()
      const port = typeof address === 'object' && address ? address.port : 0
      finish(() =>
        resolve({
          code,
          issuedClientId,
          redirectUri: `http://127.0.0.1:${port}${CALLBACK_PATH}`
        })
      )
    })

    server.on('error', (err) => {
      finish(() => reject(new AiServiceError('auth_failed', `本地回调监听失败: ${err.message}`)))
    })

    server.listen(0, '127.0.0.1', () => {
      const address = server?.address()
      const port = typeof address === 'object' && address ? address.port : 0
      const redirectUri = `http://127.0.0.1:${port}${CALLBACK_PATH}`
      const finalUrl = new URL(options.authorizeUrl)
      finalUrl.searchParams.set('redirect_uri', redirectUri)

      timeoutHandle = setTimeout(() => {
        finish(() => reject(new AiServiceError('auth_cancelled', '登录超时，请重新发起登录。')))
      }, options.timeoutMs)

      void options.openExternal(finalUrl.toString()).catch((err) => {
        finish(() =>
          reject(
            new AiServiceError(
              'auth_failed',
              `无法打开系统浏览器: ${err instanceof Error ? err.message : String(err)}`
            )
          )
        )
      })
    })
  })
}
