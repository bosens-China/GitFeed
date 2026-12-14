import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  deleteConfiguredProvider,
  getConfiguredProvider,
  getProviderApiKey,
  listConfiguredProviders,
  maskApiKey,
  saveConfiguredProvider
} from '../src/main/ai/provider-store'
import { readAiSettings, updateAiSettings } from '../src/main/ai/store'

const envState = vi.hoisted(() => ({
  userDataDir: '',
  encryptionAvailable: true
}))

vi.mock('electron', () => ({
  app: { getPath: () => envState.userDataDir },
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

describe('Encrypted AI provider store', () => {
  beforeEach(async () => {
    envState.userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gitfeed-ai-providers-'))
    envState.encryptionAvailable = true
  })

  afterEach(async () => {
    await fs.rm(envState.userDataDir, { recursive: true, force: true })
  })

  it('masks API keys safely without leaking raw secret', () => {
    expect(maskApiKey('sk-proj-abcdefgh1234')).toBe('sk-...1234')
    expect(maskApiKey('AIzaSyD-secret-9876')).toBe('****9876')
    expect(maskApiKey('short')).toBe('****hort')
    expect(maskApiKey('1234')).toBe('****')
  })

  it('encrypts secrets via safeStorage and never exposes plaintext key in provider profiles', async () => {
    const rawKey = 'sk-super-secret-value-9988'
    const saved = await saveConfiguredProvider({
      catalogId: 'deepseek',
      name: 'DeepSeek',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1/',
      apiKey: rawKey,
      defaultModel: 'deepseek-chat',
      enabled: true
    })

    expect(saved.baseUrl).toBe('https://api.deepseek.com/v1')
    expect(saved.hasApiKey).toBe(true)
    expect(saved.apiKeyHint).toBe('sk-...9988')
    expect(JSON.stringify(saved)).not.toContain(rawKey)

    const profilesRaw = await fs.readFile(
      path.join(envState.userDataDir, 'ai-providers.json'),
      'utf8'
    )
    expect(profilesRaw).not.toContain(rawKey)

    const secretsRaw = await fs.readFile(
      path.join(envState.userDataDir, 'ai-provider-secrets.json'),
      'utf8'
    )
    expect(secretsRaw).toContain('"format":"safeStorage"')
    expect(secretsRaw).not.toContain(rawKey)

    expect(await getProviderApiKey(saved.id)).toBe(rawKey)
    expect((await getConfiguredProvider(saved.id))?.name).toBe('DeepSeek')
  })

  it('supports keepExistingApiKey on update, key rotation, and key removal', async () => {
    const created = await saveConfiguredProvider({
      catalogId: 'anthropic',
      name: 'Anthropic',
      protocol: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      apiKey: 'sk-ant-first-1111'
    })

    const kept = await saveConfiguredProvider({
      id: created.id,
      catalogId: 'anthropic',
      name: 'Anthropic Primary',
      protocol: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      apiKey: '',
      keepExistingApiKey: true,
      defaultModel: 'claude-sonnet-4-5'
    })
    expect(kept.hasApiKey).toBe(true)
    expect(kept.apiKeyHint).toBe('sk-...1111')
    expect(await getProviderApiKey(created.id)).toBe('sk-ant-first-1111')

    const rotated = await saveConfiguredProvider({
      id: created.id,
      catalogId: 'anthropic',
      name: 'Anthropic Primary',
      protocol: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      apiKey: 'sk-ant-second-2222'
    })
    expect(rotated.apiKeyHint).toBe('sk-...2222')
    expect(await getProviderApiKey(created.id)).toBe('sk-ant-second-2222')

    const cleared = await saveConfiguredProvider({
      id: created.id,
      catalogId: 'anthropic',
      name: 'Anthropic Primary',
      protocol: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      apiKey: '',
      keepExistingApiKey: false
    })
    expect(cleared.hasApiKey).toBe(false)
    expect(cleared.apiKeyHint).toBeUndefined()
    expect(await getProviderApiKey(created.id)).toBeUndefined()
  })

  it('rejects non-http(s) baseUrl values', async () => {
    await expect(
      saveConfiguredProvider({
        name: 'Bad Provider',
        protocol: 'openai-compatible',
        baseUrl: 'file:///etc/passwd'
      })
    ).rejects.toThrow(/http/i)
  })

  it('deletes provider secret and resets activeSource back to SIWC when deleting active provider', async () => {
    const saved = await saveConfiguredProvider({
      catalogId: 'google',
      name: 'Google Gemini',
      protocol: 'google',
      baseUrl: 'https://generativelanguage.googleapis.com',
      apiKey: 'AIzaSy-secret-4321'
    })

    await updateAiSettings({ activeSource: { kind: 'provider', providerId: saved.id } })
    expect((await readAiSettings()).activeSource).toEqual({
      kind: 'provider',
      providerId: saved.id
    })

    const remaining = await deleteConfiguredProvider(saved.id)
    expect(remaining).toEqual([])
    expect(await listConfiguredProviders()).toEqual([])
    expect(await getProviderApiKey(saved.id)).toBeUndefined()
    expect((await readAiSettings()).activeSource).toEqual({ kind: 'siwc' })
  })

  it('falls back to 0600 plain envelope when safeStorage is unavailable', async () => {
    envState.encryptionAvailable = false
    const saved = await saveConfiguredProvider({
      name: 'Local Proxy',
      protocol: 'openai-compatible',
      baseUrl: 'http://127.0.0.1:8080/v1',
      apiKey: 'sk-plain-fallback-5555'
    })

    const secretsFile = path.join(envState.userDataDir, 'ai-provider-secrets.json')
    const stat = await fs.stat(secretsFile)
    if (process.platform !== 'win32') {
      expect(stat.mode & 0o777).toBe(0o600)
    }
    expect(await getProviderApiKey(saved.id)).toBe('sk-plain-fallback-5555')
  })

  it('resets activeSource back to SIWC when disabling the currently active provider', async () => {
    const saved = await saveConfiguredProvider({
      catalogId: 'deepseek',
      name: 'DeepSeek',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-ds-1234',
      enabled: true
    })

    await updateAiSettings({ activeSource: { kind: 'provider', providerId: saved.id } })
    expect((await readAiSettings()).activeSource).toEqual({
      kind: 'provider',
      providerId: saved.id
    })

    const disabled = await saveConfiguredProvider({
      id: saved.id,
      catalogId: 'deepseek',
      name: 'DeepSeek',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      keepExistingApiKey: true,
      enabled: false
    })
    expect(disabled.enabled).toBe(false)
    expect((await readAiSettings()).activeSource).toEqual({ kind: 'siwc' })
  })

  it('preserves existing encrypted secrets when safeStorage cannot decrypt them during another save', async () => {
    const first = await saveConfiguredProvider({
      catalogId: 'openai',
      name: 'OpenAI',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-first-secret-1111'
    })

    // Simulate keychain temporarily unavailable while saving a second provider
    envState.encryptionAvailable = false
    const second = await saveConfiguredProvider({
      catalogId: 'deepseek',
      name: 'DeepSeek',
      protocol: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-second-secret-2222'
    })

    // Keychain becomes available again -> first provider's secret was NOT wiped!
    envState.encryptionAvailable = true
    expect(await getProviderApiKey(first.id)).toBe('sk-first-secret-1111')
    expect(await getProviderApiKey(second.id)).toBe('sk-second-secret-2222')
  })
})
