import { generateKeyPairSync, sign } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AI_SYSTEM_PROMPT, DEFAULT_AI_WEEKLY_REPORT_SKILL } from '../src/shared/ai'
import {
  SIWC_AGENT_NAME_HINT,
  SIWC_DYNAMIC_CLIENT_ID,
  SIWC_ISSUER,
  SIWC_JWKS_URL,
  SIWC_MODELS_URL,
  SIWC_RESOURCE,
  SIWC_REVOKE_URL,
  SIWC_TOKEN_URL,
  createSiwcService
} from '../src/main/ai/siwc'
import {
  AiServiceError,
  createSiwcFetch,
  extractAiError,
  sanitizeSiwcResponsesBody
} from '../src/main/ai/siwc-fetch'
import {
  readAiSettings,
  readStoredCredentials,
  resetAiSkill,
  updateAiSettings
} from '../src/main/ai/store'

const envState = vi.hoisted(() => ({
  userDataDir: '',
  encryptionAvailable: true
}))

vi.mock('electron', () => ({
  app: { getPath: () => envState.userDataDir },
  shell: { openExternal: vi.fn(async () => undefined) },
  safeStorage: {
    isEncryptionAvailable: () => envState.encryptionAvailable,
    encryptString: (plain: string) => Buffer.from(`enc:${plain}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      const str = buf.toString('utf8')
      if (!str.startsWith('enc:')) throw new Error('corrupt')
      return str.slice(4)
    }
  }
}))

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function createSignedIdToken(
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'],
  claims: Record<string, unknown>,
  kid = 'test-key-1'
): string {
  const header = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }))
  const payload = toBase64Url(JSON.stringify(claims))
  const sig = sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey)
  return `${header}.${payload}.${toBase64Url(sig)}`
}

describe('AI settings and encrypted credentials store', () => {
  beforeEach(async () => {
    envState.userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gitfeed-ai-store-'))
    envState.encryptionAvailable = true
  })

  afterEach(async () => {
    await fs.rm(envState.userDataDir, { recursive: true, force: true })
  })

  it('reads default prompts, persists custom edits, stays backward-compatible, and resets cleanly', async () => {
    const initial = await readAiSettings()
    expect(initial.skill.isCustom).toBe(false)
    expect(initial.skill.content).toBe(DEFAULT_AI_WEEKLY_REPORT_SKILL)
    expect(initial.systemPrompt.isCustom).toBe(false)
    expect(initial.systemPrompt.content).toBe(DEFAULT_AI_SYSTEM_PROMPT)
    expect(initial.hasSeenPlanNotice).toBe(false)

    const updated = await updateAiSettings({
      selectedModel: 'gpt-6.1-sol',
      skillContent: 'Custom polish instructions',
      systemPrompt: 'Custom system rules',
      hasSeenPlanNotice: true
    })
    expect(updated.selectedModel).toBe('gpt-6.1-sol')
    expect(updated.skill.isCustom).toBe(true)
    expect(updated.skill.content).toBe('Custom polish instructions')
    expect(updated.systemPrompt.isCustom).toBe(true)
    expect(updated.systemPrompt.content).toBe('Custom system rules')
    expect(updated.hasSeenPlanNotice).toBe(true)

    const reset = await resetAiSkill()
    expect(reset.skill.isCustom).toBe(false)
    expect(reset.skill.content).toBe(DEFAULT_AI_WEEKLY_REPORT_SKILL)
    expect(reset.systemPrompt.isCustom).toBe(true)
    expect(reset.systemPrompt.content).toBe('Custom system rules')
    expect(reset.selectedModel).toBe('gpt-6.1-sol')

    const resetSystem = await updateAiSettings({ systemPrompt: null })
    expect(resetSystem.systemPrompt.isCustom).toBe(false)
    expect(resetSystem.systemPrompt.content).toBe(DEFAULT_AI_SYSTEM_PROMPT)
    expect(resetSystem.systemPrompt.updatedAt).toBeUndefined()
  })
})

describe('SIWC OAuth + PKCE + Dynamic Registration + Refresh + Revoke', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const publicJwk = {
    ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>),
    kid: 'test-key-1'
  }

  beforeEach(async () => {
    envState.userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gitfeed-siwc-'))
    envState.encryptionAvailable = true
  })

  afterEach(async () => {
    await fs.rm(envState.userDataDir, { recursive: true, force: true })
  })

  it('completes dynamic registration, verifies RS256 id_token, serializes refresh, lists models, and revokes on sign-out', async () => {
    const seenAuthUrls: URL[] = []
    let lastNonce = ''
    let refreshCalls = 0
    let revokeBody = ''

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === SIWC_JWKS_URL) {
        return new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 })
      }
      if (url === SIWC_TOKEN_URL) {
        const params = new URLSearchParams(String(init?.body ?? ''))
        const grantType = params.get('grant_type')
        if (grantType === 'authorization_code') {
          expect(params.get('client_id')).toBe('oaiapp_issued_001')
          expect(params.get('resource')).toBe(SIWC_RESOURCE)
          expect(params.get('code_verifier')).toBeTruthy()
          const idToken = createSignedIdToken(privateKey, {
            iss: SIWC_ISSUER,
            sub: 'user_abc123',
            aud: 'oaiapp_issued_001',
            exp: Math.floor(Date.now() / 1000) + 3600,
            nonce: lastNonce,
            email: 'dev@example.com',
            name: 'Dev User'
          })
          return new Response(
            JSON.stringify({
              access_token: 'atk_initial',
              refresh_token: 'rtk_initial',
              id_token: idToken,
              token_type: 'Bearer',
              expires_in: 10, // short TTL so getValidAccessToken triggers refresh
              scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
            }),
            { status: 200 }
          )
        }
        if (grantType === 'refresh_token') {
          refreshCalls += 1
          await new Promise((r) => setTimeout(r, 25))
          expect(params.get('client_id')).toBe('oaiapp_issued_001')
          expect(params.get('refresh_token')).toBe('rtk_initial')
          expect(params.get('resource')).toBe(SIWC_RESOURCE)
          return new Response(
            JSON.stringify({
              access_token: 'atk_rotated',
              refresh_token: 'rtk_rotated',
              expires_in: 3600
            }),
            { status: 200 }
          )
        }
      }
      if (url === SIWC_MODELS_URL) {
        expect(new Headers(init?.headers).get('authorization')).toBe('Bearer atk_rotated')
        return new Response(
          JSON.stringify({
            models: [
              { slug: 'gpt-6.1-sol', display_name: 'GPT-6.1 Sol', visibility: 'list' },
              { slug: 'internal-hidden', display_name: 'Hidden', visibility: 'hide' }
            ]
          }),
          { status: 200 }
        )
      }
      if (url === SIWC_REVOKE_URL) {
        revokeBody = String(init?.body ?? '')
        return new Response('', { status: 200 })
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    const service = createSiwcService({
      fetchImpl: fetchMock,
      signInTimeoutMs: 5000,
      openExternal: async (urlStr) => {
        const authUrl = new URL(urlStr)
        seenAuthUrls.push(authUrl)
        lastNonce = authUrl.searchParams.get('nonce') || ''
        const redirectUri = authUrl.searchParams.get('redirect_uri') || ''
        expect(redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/u)
        const cb = new URL(redirectUri)
        cb.searchParams.set('code', 'auth_code_xyz')
        cb.searchParams.set('state', authUrl.searchParams.get('state') || '')
        cb.searchParams.set('client_id', 'oaiapp_issued_001')
        const cbRes = await fetch(cb.toString())
        expect(cbRes.status).toBe(200)
      }
    })

    const signInResult = await service.signIn()
    expect(signInResult.ok).toBe(true)
    expect(signInResult.isFirstSignIn).toBe(true)
    expect(signInResult.authState.status).toBe('signed_in')
    expect(signInResult.authState.planUsageGranted).toBe(true)
    expect(signInResult.authState.user?.email).toBe('dev@example.com')

    // Verify dynamic client registration params
    expect(seenAuthUrls[0].searchParams.get('client_id')).toBe(SIWC_DYNAMIC_CLIENT_ID)
    expect(seenAuthUrls[0].searchParams.get('agent_name_hint')).toBe(SIWC_AGENT_NAME_HINT)
    expect(seenAuthUrls[0].searchParams.get('ext_agent_host_id')).toMatch(/^urn:uuid:/u)
    expect(seenAuthUrls[0].searchParams.get('code_challenge_method')).toBe('S256')

    // Verify credentials file is stored encrypted via safeStorage
    const rawFile = await fs.readFile(path.join(envState.userDataDir, 'ai-auth.json'), 'utf8')
    expect(rawFile).toContain('"format":"safeStorage"')
    expect(rawFile).not.toContain('atk_initial')

    // Concurrent calls to getValidAccessToken must serialize refresh into 1 HTTP request
    const [t1, t2] = await Promise.all([
      service.getValidAccessToken(),
      service.getValidAccessToken()
    ])
    expect(t1).toBe('atk_rotated')
    expect(t2).toBe('atk_rotated')
    expect(refreshCalls).toBe(1)

    // listModels filters visibility === 'list'
    const models = await service.listModels()
    expect(models).toEqual([
      { slug: 'gpt-6.1-sol', displayName: 'GPT-6.1 Sol', description: undefined }
    ])

    // Sign out revokes refresh token & retains clientId + hostId
    const signedOut = await service.signOut()
    expect(signedOut.status).toBe('signed_out')
    expect(revokeBody).toContain('token=rtk_rotated')
    expect(revokeBody).toContain('client_id=oaiapp_issued_001')

    const retained = await readStoredCredentials()
    expect(retained.clientId).toBe('oaiapp_issued_001')
    expect(retained.extAgentHostId).toMatch(/^urn:uuid:/u)
    expect(retained.accessToken).toBeUndefined()
  })

  it('reports plan_usage_not_granted when chatgpt.tokens.use.direct is omitted', async () => {
    let lastNonce = ''
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === SIWC_JWKS_URL) {
        return new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 })
      }
      const idToken = createSignedIdToken(privateKey, {
        iss: SIWC_ISSUER,
        sub: 'user_identity_only',
        aud: 'oaiapp_issued_002',
        exp: Math.floor(Date.now() / 1000) + 3600,
        nonce: lastNonce
      })
      return new Response(
        JSON.stringify({
          access_token: 'atk_id_only',
          id_token: idToken,
          scope: 'openid profile email'
        }),
        { status: 200 }
      )
    }) as unknown as typeof fetch

    const service = createSiwcService({
      fetchImpl: fetchMock,
      signInTimeoutMs: 5000,
      openExternal: async (urlStr) => {
        const authUrl = new URL(urlStr)
        lastNonce = authUrl.searchParams.get('nonce') || ''
        const cb = new URL(authUrl.searchParams.get('redirect_uri') || '')
        cb.searchParams.set('code', 'code_2')
        cb.searchParams.set('state', authUrl.searchParams.get('state') || '')
        cb.searchParams.set('client_id', 'oaiapp_issued_002')
        await fetch(cb.toString())
      }
    })

    const result = await service.signIn()
    expect(result.ok).toBe(false)
    expect(result.errorCode).toBe('plan_usage_not_granted')
    expect(result.authState.planUsageGranted).toBe(false)
  })

  it('returns signed_out (never signing_in) when sign-in is cancelled or fails', async () => {
    const service = createSiwcService({
      fetchImpl: vi.fn() as unknown as typeof fetch,
      signInTimeoutMs: 5000,
      openExternal: async (urlStr) => {
        const authUrl = new URL(urlStr)
        const cb = new URL(authUrl.searchParams.get('redirect_uri') || '')
        cb.searchParams.set('error', 'access_denied')
        cb.searchParams.set('state', authUrl.searchParams.get('state') || '')
        await fetch(cb.toString())
      }
    })

    const result = await service.signIn()
    expect(result.ok).toBe(false)
    expect(result.errorCode).toBe('auth_cancelled')
    expect(result.authState.status).toBe('signed_out')
    expect(result.authState.status).not.toBe('signing_in')
  })
})

describe('SIWC Responses API fetch sanitizer and error mapping', () => {
  it('enforces store=false, stream=true, developer role, and strips unsupported fields', () => {
    const sanitized = JSON.parse(
      sanitizeSiwcResponsesBody(
        JSON.stringify({
          model: 'gpt-6.1-sol',
          temperature: 0.7,
          top_p: 0.9,
          max_output_tokens: 2000,
          metadata: { source: 'test' },
          previous_response_id: 'resp_1',
          store: true,
          stream: false,
          input: [
            { type: 'message', role: 'system', content: 'Be concise' },
            { type: 'message', role: 'user', content: 'Hello' }
          ]
        })
      )
    )

    expect(sanitized.store).toBe(false)
    expect(sanitized.stream).toBe(true)
    expect(sanitized.input[0].role).toBe('developer')
    expect(sanitized.input[1].role).toBe('user')
    expect(sanitized.temperature).toBeUndefined()
    expect(sanitized.top_p).toBeUndefined()
    expect(sanitized.max_output_tokens).toBeUndefined()
    expect(sanitized.metadata).toBeUndefined()
    expect(sanitized.previous_response_id).toBeUndefined()
  })

  it('injects bearer token and maps 429 usage limit errors to AiServiceError', async () => {
    const baseFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer fresh_token')
      const body = JSON.parse(String(init?.body))
      expect(body.store).toBe(false)
      expect(body.stream).toBe(true)
      return new Response(
        JSON.stringify({
          error: {
            code: 'subscription_sharing_usage_limit_exceeded',
            message: 'Weekly limit reached'
          }
        }),
        { status: 429 }
      )
    }) as unknown as typeof fetch

    const siwcFetch = createSiwcFetch({
      getAccessToken: async () => 'fresh_token',
      baseFetch
    })

    await expect(
      siwcFetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        body: JSON.stringify({ model: 'gpt-6.1-sol', input: 'hi' })
      })
    ).rejects.toMatchObject({
      name: 'AiServiceError',
      code: 'usage_limit_exceeded'
    } satisfies Partial<AiServiceError>)
  })

  it('extracts SSE nested error codes without HTTP status and handles 401 refresh + invalidation', async () => {
    expect(
      extractAiError({
        error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'Cap reached' }
      }).code
    ).toBe('usage_limit_exceeded')

    expect(
      extractAiError({
        code: 'model_not_found',
        message: 'Requested model unavailable'
      }).code
    ).toBe('model_unavailable')

    const onUnauthorized = vi.fn(async () => undefined)
    let callCount = 0
    const baseFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      callCount += 1
      const auth = new Headers(init?.headers).get('authorization')
      if (callCount === 1) {
        expect(auth).toBe('Bearer stale_token')
        return new Response('unauthorized', { status: 401 })
      }
      expect(auth).toBe('Bearer refreshed_token')
      return new Response('still unauthorized', { status: 401 })
    }) as unknown as typeof fetch

    const siwcFetch = createSiwcFetch({
      getAccessToken: async (forceRefresh) => (forceRefresh ? 'refreshed_token' : 'stale_token'),
      onUnauthorized,
      baseFetch
    })

    await expect(
      siwcFetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        body: JSON.stringify({ model: 'gpt-6.1-sol', input: 'hi' })
      })
    ).rejects.toMatchObject({ code: 'auth_expired' })
    expect(callCount).toBe(2)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })
})
