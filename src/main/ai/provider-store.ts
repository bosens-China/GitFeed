import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { app, safeStorage } from 'electron'
import { z } from 'zod'
import {
  AiProviderProtocolSchema,
  DEFAULT_AI_ACTIVE_SOURCE,
  type AiConfiguredProvider,
  type AiProviderSaveInput
} from '@shared/ai-providers'
import { AiServiceError } from './siwc-fetch'
import { readAiSettings, updateAiSettings } from './store'

const PROVIDERS_VERSION = 1 as const
const SECRETS_VERSION = 2 as const

const StoredProviderSchema = z.object({
  id: z.string().min(1).max(128),
  catalogId: z.string().min(1).max(128).optional(),
  name: z.string().min(1).max(120),
  protocol: AiProviderProtocolSchema,
  baseUrl: z.string().min(1).max(2048),
  hasApiKey: z.boolean(),
  apiKeyHint: z.string().max(64).optional(),
  defaultModel: z.string().min(1).max(200).optional(),
  enabled: z.boolean(),
  isCustom: z.boolean().optional()
})

const ProvidersFileSchema = z.object({
  version: z.literal(PROVIDERS_VERSION),
  providers: z.array(StoredProviderSchema)
})

interface ProvidersFile {
  version: typeof PROVIDERS_VERSION
  providers: AiConfiguredProvider[]
}

interface SecretEntry {
  format: 'safeStorage' | 'plain'
  payload: string
}

interface SecretsFileV2 {
  version: typeof SECRETS_VERSION
  entries: Record<string, SecretEntry>
  legacyUnreadableEnvelope?: {
    format: 'safeStorage'
    payload: string
  }
}

interface LegacySecretsPayload {
  version?: number
  keys?: Record<string, unknown>
}

interface LegacySecretsEnvelope {
  format?: 'safeStorage' | 'plain'
  payload?: unknown
}

let providerQueue: Promise<void> = Promise.resolve()

function providersFilePath(): string {
  return path.join(app.getPath('userData'), 'ai-providers.json')
}

function secretsFilePath(): string {
  return path.join(app.getPath('userData'), 'ai-provider-secrets.json')
}

function enqueueProviderTask<T>(task: () => Promise<T>): Promise<T> {
  const next = providerQueue.then(task)
  providerQueue = next.then(
    () => undefined,
    () => undefined
  )
  return next
}

async function atomicWriteFile(file: string, content: string, mode?: number): Promise<void> {
  const dir = path.dirname(file)
  const tempFile = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(tempFile, content, { encoding: 'utf8', mode })
  if (mode !== undefined && process.platform !== 'win32') {
    await fs.chmod(tempFile, mode).catch(() => undefined)
  }
  await fs.rename(tempFile, file)
}

function canUseSafeStorage(): boolean {
  try {
    return Boolean(
      safeStorage &&
      typeof safeStorage.isEncryptionAvailable === 'function' &&
      safeStorage.isEncryptionAvailable()
    )
  } catch {
    return false
  }
}

export function maskApiKey(rawKey: string): string {
  const key = rawKey.trim()
  if (key.length <= 4) return '****'
  const tail = key.slice(-4)
  if (key.length <= 8) return `****${tail}`
  const prefixMatch = /^([a-zA-Z]{2,4}[-_])/u.exec(key)
  if (prefixMatch) {
    return `${prefixMatch[1]}...${tail}`
  }
  return `****${tail}`
}

export function validateProviderBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new AiServiceError(
      'invalid_request',
      '供应商 API 地址格式无效，请输入有效的 http(s) 地址。'
    )
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AiServiceError('invalid_request', '供应商 API 地址仅支持 http 或 https 协议。')
  }
  return trimmed.replace(/\/+$/u, '')
}

function encodeSecretValue(plainValue: string): SecretEntry {
  const trimmed = plainValue.trim()
  if (canUseSafeStorage()) {
    const encrypted = safeStorage.encryptString(trimmed)
    return { format: 'safeStorage', payload: encrypted.toString('base64') }
  }
  return { format: 'plain', payload: trimmed }
}

function decodeSecretEntry(entry: SecretEntry | undefined): string | undefined {
  if (!entry || typeof entry.payload !== 'string') return undefined
  if (entry.format === 'safeStorage') {
    if (!canUseSafeStorage()) return undefined
    try {
      const decrypted = safeStorage.decryptString(Buffer.from(entry.payload, 'base64')).trim()
      return decrypted.length > 0 ? decrypted : undefined
    } catch {
      return undefined
    }
  }
  const plain = entry.payload.trim()
  return plain.length > 0 ? plain : undefined
}

function encodeLegacyKeysToEntries(rawKeys: Record<string, unknown>): Record<string, SecretEntry> {
  const entries: Record<string, SecretEntry> = {}
  for (const [id, value] of Object.entries(rawKeys)) {
    if (typeof value === 'string' && value.trim().length > 0) {
      entries[id] = encodeSecretValue(value)
    }
  }
  return entries
}

async function readSecretsFile(): Promise<SecretsFileV2> {
  const empty: SecretsFileV2 = { version: SECRETS_VERSION, entries: {} }
  let text: string
  try {
    text = await fs.readFile(secretsFilePath(), 'utf8')
  } catch {
    return empty
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return empty
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return empty
  }

  const record = parsed as Partial<SecretsFileV2> & LegacySecretsEnvelope & LegacySecretsPayload
  if (record.version === SECRETS_VERSION && record.entries && typeof record.entries === 'object') {
    const entries: Record<string, SecretEntry> = {}
    for (const [id, rawEntry] of Object.entries(record.entries)) {
      if (
        rawEntry &&
        typeof rawEntry === 'object' &&
        (rawEntry.format === 'safeStorage' || rawEntry.format === 'plain') &&
        typeof rawEntry.payload === 'string'
      ) {
        entries[id] = { format: rawEntry.format, payload: rawEntry.payload }
      }
    }
    return {
      version: SECRETS_VERSION,
      entries,
      legacyUnreadableEnvelope: record.legacyUnreadableEnvelope
    }
  }

  // Migrate legacy v1 envelope without losing unreadable encrypted blobs
  if (record.format === 'safeStorage' && typeof record.payload === 'string') {
    if (canUseSafeStorage()) {
      try {
        const decrypted = safeStorage.decryptString(Buffer.from(record.payload, 'base64'))
        const legacy = JSON.parse(decrypted) as LegacySecretsPayload
        if (legacy?.keys && typeof legacy.keys === 'object') {
          return { version: SECRETS_VERSION, entries: encodeLegacyKeysToEntries(legacy.keys) }
        }
      } catch {
        return {
          version: SECRETS_VERSION,
          entries: {},
          legacyUnreadableEnvelope: { format: 'safeStorage', payload: record.payload }
        }
      }
    }
    return {
      version: SECRETS_VERSION,
      entries: {},
      legacyUnreadableEnvelope: { format: 'safeStorage', payload: record.payload }
    }
  }

  if (record.format === 'plain' && record.payload && typeof record.payload === 'object') {
    const legacy = record.payload as LegacySecretsPayload
    if (legacy.keys && typeof legacy.keys === 'object') {
      return { version: SECRETS_VERSION, entries: encodeLegacyKeysToEntries(legacy.keys) }
    }
  }

  if (record.keys && typeof record.keys === 'object') {
    return { version: SECRETS_VERSION, entries: encodeLegacyKeysToEntries(record.keys) }
  }

  return empty
}

async function writeSecretsFile(file: SecretsFileV2): Promise<void> {
  await atomicWriteFile(secretsFilePath(), JSON.stringify(file), 0o600)
}

async function readProvidersFile(): Promise<AiConfiguredProvider[]> {
  try {
    const raw = await fs.readFile(providersFilePath(), 'utf8')
    const parsed = ProvidersFileSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) return []
    return parsed.data.providers.map((provider) => ({ ...provider }))
  } catch {
    return []
  }
}

async function writeProvidersFile(providers: AiConfiguredProvider[]): Promise<void> {
  const file: ProvidersFile = {
    version: PROVIDERS_VERSION,
    providers
  }
  await atomicWriteFile(providersFilePath(), JSON.stringify(file, null, 2))
}

async function resetActiveSourceIfMatches(providerId: string): Promise<void> {
  const settings = await readAiSettings()
  if (
    settings.activeSource?.kind === 'provider' &&
    settings.activeSource.providerId === providerId
  ) {
    await updateAiSettings({ activeSource: DEFAULT_AI_ACTIVE_SOURCE })
  }
}

export async function listConfiguredProviders(): Promise<AiConfiguredProvider[]> {
  return readProvidersFile()
}

export async function getConfiguredProvider(
  providerId: string
): Promise<AiConfiguredProvider | null> {
  const providers = await readProvidersFile()
  return providers.find((item) => item.id === providerId) ?? null
}

export async function getProviderApiKey(providerId: string): Promise<string | undefined> {
  const secrets = await readSecretsFile()
  return decodeSecretEntry(secrets.entries[providerId])
}

export async function saveConfiguredProvider(
  input: AiProviderSaveInput
): Promise<AiConfiguredProvider> {
  return enqueueProviderTask(async () => {
    const baseUrl = validateProviderBaseUrl(input.baseUrl)
    const providers = await readProvidersFile()
    const secrets = await readSecretsFile()

    const existingIndex = input.id ? providers.findIndex((item) => item.id === input.id) : -1
    const existing = existingIndex >= 0 ? providers[existingIndex] : undefined
    const id = existing?.id ?? input.id?.trim() ?? `provider_${randomUUID().slice(0, 12)}`

    const providedKey = input.apiKey?.trim()
    let hasApiKey = false
    let apiKeyHint: string | undefined
    let secretsChanged = false

    if (providedKey && providedKey.length > 0) {
      secrets.entries[id] = encodeSecretValue(providedKey)
      secretsChanged = true
      hasApiKey = true
      apiKeyHint = maskApiKey(providedKey)
    } else if (
      existing &&
      (input.keepExistingApiKey === true ||
        (input.apiKey === undefined && input.keepExistingApiKey !== false))
    ) {
      const existingEntry = secrets.entries[id]
      const decoded = decodeSecretEntry(existingEntry)
      hasApiKey = Boolean(existingEntry || existing.hasApiKey)
      apiKeyHint = decoded ? maskApiKey(decoded) : existing.apiKeyHint
    } else {
      if (id in secrets.entries) {
        delete secrets.entries[id]
        secretsChanged = true
      }
      hasApiKey = false
      apiKeyHint = undefined
    }

    const normalizedModel = input.defaultModel?.trim()
    const saved: AiConfiguredProvider = {
      id,
      catalogId: input.catalogId?.trim() || undefined,
      name: input.name.trim(),
      protocol: input.protocol,
      baseUrl,
      hasApiKey,
      apiKeyHint,
      defaultModel: normalizedModel && normalizedModel.length > 0 ? normalizedModel : undefined,
      enabled: input.enabled ?? existing?.enabled ?? true,
      isCustom: input.isCustom ?? existing?.isCustom ?? !input.catalogId
    }

    const nextProviders =
      existingIndex >= 0
        ? providers.map((item, idx) => (idx === existingIndex ? saved : item))
        : [...providers, saved]

    if (secretsChanged) {
      await writeSecretsFile(secrets)
    }
    await writeProvidersFile(nextProviders)

    if (!saved.enabled) {
      await resetActiveSourceIfMatches(saved.id)
    }

    return saved
  })
}

export async function deleteConfiguredProvider(
  providerId: string
): Promise<AiConfiguredProvider[]> {
  return enqueueProviderTask(async () => {
    const id = providerId.trim()
    const providers = await readProvidersFile()
    const nextProviders = providers.filter((item) => item.id !== id)

    const secrets = await readSecretsFile()
    if (id in secrets.entries) {
      delete secrets.entries[id]
      await writeSecretsFile(secrets)
    }

    await writeProvidersFile(nextProviders)
    await resetActiveSourceIfMatches(id)

    return nextProviders
  })
}
