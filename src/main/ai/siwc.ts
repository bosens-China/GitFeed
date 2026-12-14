import { shell } from 'electron'
import type { AiAuthState, AiAuthUser, AiModelOption, AiSignInResult } from '@shared/ai'
import { AiServiceError, classifySiwcHttpError, extractAiError } from './siwc-fetch'
import {
  SIWC_AGENT_NAME_HINT,
  SIWC_AUTHORIZE_URL,
  SIWC_DYNAMIC_CLIENT_ID,
  SIWC_ISSUER,
  SIWC_JWKS_URL,
  SIWC_REQUIRED_PLAN_SCOPE,
  SIWC_RESOURCE,
  SIWC_SCOPES,
  buildAuthorizeUrl,
  createIdTokenVerifier,
  createPkcePair,
  parseScopes,
  randomToken,
  runLoopbackCallback
} from './siwc-oauth'
import {
  clearSessionTokens,
  ensureHostCredentials,
  readAiSettings,
  readStoredCredentials,
  saveStoredCredentials,
  type StoredSiwcCredentials
} from './store'

export {
  SIWC_AGENT_NAME_HINT,
  SIWC_AUTHORIZE_URL,
  SIWC_DYNAMIC_CLIENT_ID,
  SIWC_ISSUER,
  SIWC_JWKS_URL,
  SIWC_REQUIRED_PLAN_SCOPE,
  SIWC_RESOURCE,
  SIWC_SCOPES
}
export const SIWC_TOKEN_URL = 'https://auth.openai.com/api/accounts/oauth/token'
export const SIWC_REVOKE_URL = 'https://auth.openai.com/api/accounts/oauth/revoke'
export const SIWC_MODELS_URL = 'https://api.openai.com/v1/models'

const DEFAULT_SIGN_IN_TIMEOUT_MS = 180_000
const REFRESH_SKEW_MS = 60_000

interface OAuthTokenResponse {
  access_token?: string
  refresh_token?: string
  id_token?: string
  token_type?: string
  expires_in?: number
  scope?: string
  client_id?: string
}

export interface SiwcServiceOptions {
  fetchImpl?: typeof fetch
  openExternal?: (url: string) => Promise<void>
  signInTimeoutMs?: number
}

export interface SiwcService {
  getAuthState: () => Promise<AiAuthState>
  signIn: () => Promise<AiSignInResult>
  signOut: () => Promise<AiAuthState>
  getValidAccessToken: (forceRefresh?: boolean) => Promise<string>
  invalidateSession: () => Promise<void>
  listModels: () => Promise<AiModelOption[]>
}

export function createSiwcService(options: SiwcServiceOptions = {}): SiwcService {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const openExternal = options.openExternal ?? ((url: string) => shell.openExternal(url))
  const signInTimeoutMs = options.signInTimeoutMs ?? DEFAULT_SIGN_IN_TIMEOUT_MS
  const verifyIdToken = createIdTokenVerifier(fetchImpl)

  let activeSignInPromise: Promise<AiSignInResult> | null = null
  let activeRefreshPromise: Promise<string> | null = null

  function buildAuthState(
    creds: StoredSiwcCredentials,
    hasSeenPlanNotice: boolean,
    ignoreActiveSignIn = false
  ): AiAuthState {
    if (!ignoreActiveSignIn && activeSignInPromise) {
      return {
        status: 'signing_in',
        user: creds.user,
        planUsageGranted: creds.grantedScopes.includes(SIWC_REQUIRED_PLAN_SCOPE),
        hasSeenPlanNotice,
        expiresAt: creds.expiresAt
      }
    }

    if (!creds.accessToken && !creds.refreshToken) {
      return {
        status: 'signed_out',
        planUsageGranted: false,
        hasSeenPlanNotice
      }
    }

    const expired = Boolean(creds.expiresAt) && Date.parse(creds.expiresAt as string) <= Date.now()
    if (expired && !creds.refreshToken) {
      return {
        status: 'expired',
        user: creds.user,
        planUsageGranted: creds.grantedScopes.includes(SIWC_REQUIRED_PLAN_SCOPE),
        hasSeenPlanNotice,
        expiresAt: creds.expiresAt
      }
    }

    return {
      status: 'signed_in',
      user: creds.user,
      planUsageGranted: creds.grantedScopes.includes(SIWC_REQUIRED_PLAN_SCOPE),
      hasSeenPlanNotice,
      expiresAt: creds.expiresAt
    }
  }

  async function getAuthState(): Promise<AiAuthState> {
    const [creds, settings] = await Promise.all([readStoredCredentials(), readAiSettings()])
    return buildAuthState(creds, settings.hasSeenPlanNotice)
  }

  async function executeSignIn(): Promise<AiSignInResult> {
    const [existingCreds, settings] = await Promise.all([ensureHostCredentials(), readAiSettings()])
    const isFirstSignIn = !settings.hasSeenPlanNotice

    const { codeVerifier, codeChallenge } = createPkcePair()
    const state = randomToken(24)
    const nonce = randomToken(24)
    const authorizeUrl = buildAuthorizeUrl({
      clientId: existingCreds.clientId,
      extAgentHostId: existingCreds.extAgentHostId,
      idToken: existingCreds.idToken,
      email: existingCreds.user?.email,
      grantedScopes: existingCreds.grantedScopes,
      state,
      nonce,
      codeChallenge
    })

    try {
      const { code, issuedClientId, redirectUri } = await runLoopbackCallback({
        authorizeUrl,
        expectedState: state,
        existingClientId: existingCreds.clientId,
        openExternal,
        timeoutMs: signInTimeoutMs
      })

      const form = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: issuedClientId,
        code,
        code_verifier: codeVerifier,
        redirect_uri: redirectUri,
        resource: SIWC_RESOURCE
      })

      const tokenResponse = await fetchImpl(SIWC_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString()
      })
      const tokenText = await tokenResponse.text()
      if (!tokenResponse.ok) {
        const classified = classifySiwcHttpError(tokenResponse.status, tokenText)
        throw new AiServiceError(
          classified.code === 'unknown' ? 'auth_failed' : classified.code,
          classified.message,
          tokenResponse.status
        )
      }

      const tokenJson = JSON.parse(tokenText) as OAuthTokenResponse
      if (!tokenJson.access_token || !tokenJson.id_token) {
        throw new AiServiceError('auth_failed', '令牌交换响应缺少必要凭据')
      }

      const claims = await verifyIdToken(tokenJson.id_token, issuedClientId, nonce)
      const grantedScopes = parseScopes(tokenJson.scope)
      const expiresInSec = typeof tokenJson.expires_in === 'number' ? tokenJson.expires_in : 3600
      const expiresAt = new Date(Date.now() + expiresInSec * 1000).toISOString()

      const user: AiAuthUser = { sub: claims.sub, email: claims.email, name: claims.name }
      const saved = await saveStoredCredentials({
        version: 1,
        extAgentHostId: existingCreds.extAgentHostId,
        clientId: issuedClientId,
        issuer: SIWC_ISSUER,
        user,
        idToken: tokenJson.id_token,
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt,
        grantedScopes,
        savedAt: new Date().toISOString()
      })

      const planUsageGranted = saved.grantedScopes.includes(SIWC_REQUIRED_PLAN_SCOPE)
      const authState: AiAuthState = {
        status: 'signed_in',
        user: saved.user,
        planUsageGranted,
        hasSeenPlanNotice: settings.hasSeenPlanNotice,
        expiresAt: saved.expiresAt
      }

      if (!planUsageGranted) {
        return {
          ok: false,
          authState,
          isFirstSignIn,
          errorCode: 'plan_usage_not_granted',
          errorMessage: '未授予 ChatGPT 订阅额度权限，请重新授权以启用 AI 分析。'
        }
      }

      return { ok: true, authState, isFirstSignIn }
    } catch (error) {
      const extracted = extractAiError(error)
      const creds = await readStoredCredentials()
      const authState = buildAuthState(creds, settings.hasSeenPlanNotice, true)
      authState.lastError = { code: extracted.code, message: extracted.message }
      return {
        ok: false,
        authState,
        errorCode: extracted.code,
        errorMessage: extracted.message
      }
    }
  }

  async function signIn(): Promise<AiSignInResult> {
    if (activeSignInPromise) return activeSignInPromise
    const run = executeSignIn().finally(() => {
      if (activeSignInPromise === run) activeSignInPromise = null
    })
    activeSignInPromise = run
    return run
  }

  async function refreshAccessToken(creds: StoredSiwcCredentials): Promise<string> {
    if (activeRefreshPromise) return activeRefreshPromise
    const task = (async () => {
      if (!creds.refreshToken || !creds.clientId) {
        await clearSessionTokens()
        throw new AiServiceError('auth_expired', 'ChatGPT 登录状态已过期，请重新登录。')
      }

      const form = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: creds.clientId,
        refresh_token: creds.refreshToken,
        resource: SIWC_RESOURCE
      })

      const response = await fetchImpl(SIWC_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString()
      })
      const text = await response.text()
      if (!response.ok) {
        if (response.status === 400 || response.status === 401 || text.includes('invalid_grant')) {
          await clearSessionTokens()
          throw new AiServiceError(
            'auth_expired',
            'ChatGPT 会话已失效，请重新登录。',
            response.status
          )
        }
        const classified = classifySiwcHttpError(response.status, text)
        throw new AiServiceError(classified.code, classified.message, response.status)
      }

      const tokenJson = JSON.parse(text) as OAuthTokenResponse
      if (!tokenJson.access_token) {
        throw new AiServiceError('auth_expired', '刷新令牌未返回有效访问凭据')
      }

      const expiresInSec = typeof tokenJson.expires_in === 'number' ? tokenJson.expires_in : 3600
      const nextScopes = tokenJson.scope ? parseScopes(tokenJson.scope) : creds.grantedScopes
      await saveStoredCredentials({
        ...creds,
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token ?? creds.refreshToken,
        idToken: tokenJson.id_token ?? creds.idToken,
        expiresAt: new Date(Date.now() + expiresInSec * 1000).toISOString(),
        grantedScopes: nextScopes,
        savedAt: new Date().toISOString()
      })
      return tokenJson.access_token
    })().finally(() => {
      if (activeRefreshPromise === task) activeRefreshPromise = null
    })
    activeRefreshPromise = task
    return task
  }

  async function getValidAccessToken(forceRefresh = false): Promise<string> {
    const creds = await readStoredCredentials()
    if (!creds.accessToken && !creds.refreshToken) {
      throw new AiServiceError('not_signed_in', '请先使用 ChatGPT 账号登录。')
    }
    if (!creds.grantedScopes.includes(SIWC_REQUIRED_PLAN_SCOPE)) {
      throw new AiServiceError(
        'plan_usage_not_granted',
        '当前登录未授权 ChatGPT 订阅额度，请重新授权。'
      )
    }

    const expiresAtMs = creds.expiresAt ? Date.parse(creds.expiresAt) : 0
    if (!forceRefresh && creds.accessToken && expiresAtMs > Date.now() + REFRESH_SKEW_MS) {
      return creds.accessToken
    }
    return refreshAccessToken(creds)
  }

  async function invalidateSession(): Promise<void> {
    await clearSessionTokens()
  }

  async function signOut(): Promise<AiAuthState> {
    const creds = await readStoredCredentials()
    if (creds.refreshToken && creds.clientId) {
      const form = new URLSearchParams({
        token: creds.refreshToken,
        token_type_hint: 'refresh_token',
        client_id: creds.clientId
      })
      await fetchImpl(SIWC_REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString()
      }).catch(() => undefined)
    }

    const cleared = await clearSessionTokens()
    const settings = await readAiSettings()
    return buildAuthState(cleared, settings.hasSeenPlanNotice)
  }

  async function listModels(): Promise<AiModelOption[]> {
    let accessToken = await getValidAccessToken(false)
    let response = await fetchImpl(SIWC_MODELS_URL, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` }
    })
    if (response.status === 401) {
      try {
        accessToken = await getValidAccessToken(true)
      } catch (err) {
        await clearSessionTokens()
        throw err
      }
      response = await fetchImpl(SIWC_MODELS_URL, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` }
      })
      if (response.status === 401) {
        await clearSessionTokens()
      }
    }
    const text = await response.text()
    if (!response.ok) {
      const classified = classifySiwcHttpError(response.status, text)
      throw new AiServiceError(classified.code, classified.message, response.status)
    }

    const parsed = JSON.parse(text) as {
      models?: Array<{
        slug?: string
        display_name?: string
        visibility?: string
        description?: string
      }>
      data?: Array<{ id?: string }>
    }

    if (Array.isArray(parsed.models)) {
      return parsed.models
        .filter((item) => item && typeof item.slug === 'string' && item.visibility === 'list')
        .map((item) => ({
          slug: item.slug as string,
          displayName: item.display_name?.trim() || (item.slug as string),
          description: typeof item.description === 'string' ? item.description : undefined
        }))
    }

    if (Array.isArray(parsed.data)) {
      return parsed.data
        .filter((item) => item && typeof item.id === 'string')
        .map((item) => ({ slug: item.id as string, displayName: item.id as string }))
    }

    return []
  }

  return { getAuthState, signIn, signOut, getValidAccessToken, invalidateSession, listModels }
}

export const siwcService = createSiwcService()
