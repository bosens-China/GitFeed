import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { app, safeStorage } from 'electron'
import {
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_AI_WEEKLY_REPORT_SKILL,
  MAX_AI_SKILL_LENGTH,
  type AiAuthUser,
  type AiSettings,
  type AiSettingsUpdate
} from '@shared/ai'
import {
  AiActiveSourceSchema,
  DEFAULT_AI_ACTIVE_SOURCE,
  type AiActiveSource
} from '@shared/ai-providers'

const SETTINGS_VERSION = 1 as const
const CREDENTIALS_VERSION = 1 as const

interface RawAiSettingsFile {
  version: 1
  selectedModel: string | null
  activeSource: AiActiveSource
  skillPrompt: string | null
  skillUpdatedAt?: string
  customSystemPrompt: string | null
  systemPromptUpdatedAt?: string
  hasSeenPlanNotice: boolean
}

export interface StoredSiwcCredentials {
  version: 1
  extAgentHostId: string
  clientId?: string
  issuer?: string
  user?: AiAuthUser
  idToken?: string
  accessToken?: string
  refreshToken?: string
  expiresAt?: string
  grantedScopes: string[]
  savedAt?: string
}

interface EncryptedCredentialsEnvelope {
  format: 'safeStorage'
  payload: string
}

interface PlainCredentialsEnvelope {
  format: 'plain'
  payload: StoredSiwcCredentials
}

type CredentialsEnvelope = EncryptedCredentialsEnvelope | PlainCredentialsEnvelope

let settingsQueue: Promise<void> = Promise.resolve()
let credentialsQueue: Promise<void> = Promise.resolve()

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'ai-settings.json')
}

function credentialsPath(): string {
  return path.join(app.getPath('userData'), 'ai-auth.json')
}

function defaultRawSettings(): RawAiSettingsFile {
  return {
    version: SETTINGS_VERSION,
    selectedModel: null,
    activeSource: DEFAULT_AI_ACTIVE_SOURCE,
    skillPrompt: null,
    customSystemPrompt: null,
    hasSeenPlanNotice: false
  }
}

function toPublicSettings(raw: RawAiSettingsFile): AiSettings {
  const custom =
    typeof raw.skillPrompt === 'string' && raw.skillPrompt.trim().length > 0
      ? raw.skillPrompt.slice(0, MAX_AI_SKILL_LENGTH)
      : null
  const customSystem =
    typeof raw.customSystemPrompt === 'string' && raw.customSystemPrompt.trim().length > 0
      ? raw.customSystemPrompt.slice(0, MAX_AI_SKILL_LENGTH)
      : null
  return {
    selectedModel: raw.selectedModel ?? null,
    activeSource: raw.activeSource ?? DEFAULT_AI_ACTIVE_SOURCE,
    skill: {
      content: custom ?? DEFAULT_AI_WEEKLY_REPORT_SKILL,
      isCustom: custom !== null,
      updatedAt: custom !== null ? raw.skillUpdatedAt : undefined
    },
    systemPrompt: {
      content: customSystem ?? DEFAULT_AI_SYSTEM_PROMPT,
      isCustom: customSystem !== null,
      updatedAt: customSystem !== null ? raw.systemPromptUpdatedAt : undefined
    },
    hasSeenPlanNotice: Boolean(raw.hasSeenPlanNotice)
  }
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

async function readRawSettings(): Promise<RawAiSettingsFile> {
  try {
    const raw = await fs.readFile(settingsPath(), 'utf8')
    const parsed = JSON.parse(raw) as Partial<RawAiSettingsFile>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return defaultRawSettings()
    }
    const parsedSource = AiActiveSourceSchema.safeParse(parsed.activeSource)
    return {
      version: SETTINGS_VERSION,
      selectedModel:
        typeof parsed.selectedModel === 'string' && parsed.selectedModel.trim().length > 0
          ? parsed.selectedModel.trim().slice(0, 200)
          : null,
      activeSource: parsedSource.success ? parsedSource.data : DEFAULT_AI_ACTIVE_SOURCE,
      skillPrompt:
        typeof parsed.skillPrompt === 'string' && parsed.skillPrompt.trim().length > 0
          ? parsed.skillPrompt.slice(0, MAX_AI_SKILL_LENGTH)
          : null,
      skillUpdatedAt: typeof parsed.skillUpdatedAt === 'string' ? parsed.skillUpdatedAt : undefined,
      customSystemPrompt:
        typeof parsed.customSystemPrompt === 'string' && parsed.customSystemPrompt.trim().length > 0
          ? parsed.customSystemPrompt.slice(0, MAX_AI_SKILL_LENGTH)
          : null,
      systemPromptUpdatedAt:
        typeof parsed.systemPromptUpdatedAt === 'string' ? parsed.systemPromptUpdatedAt : undefined,
      hasSeenPlanNotice: Boolean(parsed.hasSeenPlanNotice)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return defaultRawSettings()
    }
    return defaultRawSettings()
  }
}

function enqueueSettings<T>(task: () => Promise<T>): Promise<T> {
  const next = settingsQueue.then(task)
  settingsQueue = next.then(
    () => undefined,
    () => undefined
  )
  return next
}

function enqueueCredentials<T>(task: () => Promise<T>): Promise<T> {
  const next = credentialsQueue.then(task)
  credentialsQueue = next.then(
    () => undefined,
    () => undefined
  )
  return next
}

export async function readAiSettings(): Promise<AiSettings> {
  const raw = await readRawSettings()
  return toPublicSettings(raw)
}

export async function updateAiSettings(update: AiSettingsUpdate): Promise<AiSettings> {
  return enqueueSettings(async () => {
    const current = await readRawSettings()
    if (update.selectedModel !== undefined) {
      current.selectedModel = update.selectedModel
    }
    if (update.activeSource !== undefined) {
      current.activeSource = update.activeSource
    }
    if (update.hasSeenPlanNotice !== undefined) {
      current.hasSeenPlanNotice = update.hasSeenPlanNotice
    }
    if (update.skillContent !== undefined) {
      const trimmed = update.skillContent.trim()
      if (!trimmed || trimmed === DEFAULT_AI_WEEKLY_REPORT_SKILL.trim()) {
        current.skillPrompt = null
        current.skillUpdatedAt = undefined
      } else {
        current.skillPrompt = update.skillContent.slice(0, MAX_AI_SKILL_LENGTH)
        current.skillUpdatedAt = new Date().toISOString()
      }
    }
    if (update.systemPrompt !== undefined) {
      const trimmed = update.systemPrompt?.trim() ?? ''
      if (!trimmed || trimmed === DEFAULT_AI_SYSTEM_PROMPT.trim()) {
        current.customSystemPrompt = null
        current.systemPromptUpdatedAt = undefined
      } else {
        current.customSystemPrompt = update.systemPrompt!.slice(0, MAX_AI_SKILL_LENGTH)
        current.systemPromptUpdatedAt = new Date().toISOString()
      }
    }
    await atomicWriteFile(settingsPath(), JSON.stringify(current, null, 2))
    return toPublicSettings(current)
  })
}

export async function resetAiSkill(): Promise<AiSettings> {
  return enqueueSettings(async () => {
    const current = await readRawSettings()
    current.skillPrompt = null
    current.skillUpdatedAt = undefined
    await atomicWriteFile(settingsPath(), JSON.stringify(current, null, 2))
    return toPublicSettings(current)
  })
}

function defaultCredentials(): StoredSiwcCredentials {
  return {
    version: CREDENTIALS_VERSION,
    extAgentHostId: `urn:uuid:${randomUUID()}`,
    grantedScopes: []
  }
}

function normalizeCredentials(input: unknown): StoredSiwcCredentials {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return defaultCredentials()
  }
  const raw = input as Partial<StoredSiwcCredentials>
  const extAgentHostId =
    typeof raw.extAgentHostId === 'string' && raw.extAgentHostId.trim().length > 0
      ? raw.extAgentHostId.trim()
      : `urn:uuid:${randomUUID()}`

  const user =
    raw.user && typeof raw.user === 'object' && typeof raw.user.sub === 'string' && raw.user.sub
      ? {
          sub: raw.user.sub,
          email: typeof raw.user.email === 'string' ? raw.user.email : undefined,
          name: typeof raw.user.name === 'string' ? raw.user.name : undefined
        }
      : undefined

  return {
    version: CREDENTIALS_VERSION,
    extAgentHostId,
    clientId: typeof raw.clientId === 'string' && raw.clientId ? raw.clientId : undefined,
    issuer: typeof raw.issuer === 'string' && raw.issuer ? raw.issuer : undefined,
    user,
    idToken: typeof raw.idToken === 'string' && raw.idToken ? raw.idToken : undefined,
    accessToken:
      typeof raw.accessToken === 'string' && raw.accessToken ? raw.accessToken : undefined,
    refreshToken:
      typeof raw.refreshToken === 'string' && raw.refreshToken ? raw.refreshToken : undefined,
    expiresAt: typeof raw.expiresAt === 'string' && raw.expiresAt ? raw.expiresAt : undefined,
    grantedScopes: Array.isArray(raw.grantedScopes)
      ? raw.grantedScopes.filter((scope): scope is string => typeof scope === 'string' && !!scope)
      : [],
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : undefined
  }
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

async function readCredentialsFile(): Promise<StoredSiwcCredentials | null> {
  let text: string
  try {
    text = await fs.readFile(credentialsPath(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    return null
  }

  try {
    const envelope = JSON.parse(text) as Partial<CredentialsEnvelope>
    if (envelope.format === 'safeStorage' && typeof envelope.payload === 'string') {
      if (!canUseSafeStorage()) return null
      const decrypted = safeStorage.decryptString(Buffer.from(envelope.payload, 'base64'))
      return normalizeCredentials(JSON.parse(decrypted))
    }
    if (envelope.format === 'plain' && envelope.payload) {
      return normalizeCredentials(envelope.payload)
    }
    return normalizeCredentials(envelope)
  } catch {
    return null
  }
}

async function writeCredentialsFile(creds: StoredSiwcCredentials): Promise<void> {
  const normalized = normalizeCredentials(creds)
  let envelope: CredentialsEnvelope
  if (canUseSafeStorage()) {
    const encrypted = safeStorage.encryptString(JSON.stringify(normalized))
    envelope = { format: 'safeStorage', payload: encrypted.toString('base64') }
  } else {
    envelope = { format: 'plain', payload: normalized }
  }
  await atomicWriteFile(credentialsPath(), JSON.stringify(envelope), 0o600)
}

export async function readStoredCredentials(): Promise<StoredSiwcCredentials> {
  const existing = await readCredentialsFile()
  return existing ?? defaultCredentials()
}

export async function ensureHostCredentials(): Promise<StoredSiwcCredentials> {
  return enqueueCredentials(async () => {
    const existing = await readCredentialsFile()
    if (existing) return existing
    const fresh = defaultCredentials()
    await writeCredentialsFile(fresh)
    return fresh
  })
}

export async function saveStoredCredentials(
  creds: StoredSiwcCredentials
): Promise<StoredSiwcCredentials> {
  return enqueueCredentials(async () => {
    const normalized = normalizeCredentials(creds)
    await writeCredentialsFile(normalized)
    return normalized
  })
}

export async function clearSessionTokens(): Promise<StoredSiwcCredentials> {
  return enqueueCredentials(async () => {
    const existing = (await readCredentialsFile()) ?? defaultCredentials()
    const cleared: StoredSiwcCredentials = {
      version: CREDENTIALS_VERSION,
      extAgentHostId: existing.extAgentHostId,
      clientId: existing.clientId,
      issuer: existing.issuer,
      grantedScopes: []
    }
    await writeCredentialsFile(cleared)
    return cleared
  })
}
