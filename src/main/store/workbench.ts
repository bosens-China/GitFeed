import fs from 'node:fs/promises'
import path from 'node:path'
import { app } from 'electron'
import { pruneDeletedAuthorGroupKeys } from '@shared/author-groups'
import {
  type AuthorGroup,
  type AuthorIdentity,
  type ProjectViewMemory,
  type RepositoryRecord,
  type RepositoryUpdate,
  type WeeklyViewMemory,
  type WorkbenchState
} from '@shared/models'
import { normalizeTimeRangeState } from '@shared/time-range'
import { readDefaultGitIdentity } from '../git/repository'

const STORE_VERSION = 4 as const
const DEFAULT_GROUP_ID = 'default-me'
const DEFAULT_GROUP_NAME = '我'
let mutationQueue: Promise<void> = Promise.resolve()

function storePath(): string {
  return path.join(app.getPath('userData'), 'workbench.json')
}

/** 优先沿用 v3 配置中的 myIdentities，没有时才读取系统全局 Git 身份。 */
async function createDefaultAuthorGroups(
  legacyIdentities: AuthorIdentity[] = []
): Promise<AuthorGroup[]> {
  let members = legacyIdentities
  if (members.length === 0) {
    const identity = await readDefaultGitIdentity()
    members = identity ? [identity] : []
  }
  return [
    {
      id: DEFAULT_GROUP_ID,
      name: DEFAULT_GROUP_NAME,
      members,
      isDefault: true
    }
  ]
}

async function emptyState(): Promise<WorkbenchState> {
  return {
    version: STORE_VERSION,
    repositories: [],
    activeRepositoryId: null,
    authorGroups: await createDefaultAuthorGroups(),
    includeMergeDefault: false
  }
}

export async function readWorkbenchState(): Promise<WorkbenchState> {
  let raw: string
  try {
    raw = await fs.readFile(storePath(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyState()
    throw error
  }

  let parsed: WorkbenchState
  try {
    parsed = JSON.parse(raw) as WorkbenchState
  } catch {
    throw new Error('GitFeed 配置文件已损坏，已保留原文件，请从备份恢复或检查 workbench.json')
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.repositories) ||
    parsed.repositories.some(
      (repo) =>
        !repo ||
        typeof repo.id !== 'string' ||
        typeof repo.path !== 'string' ||
        typeof repo.name !== 'string'
    )
  ) {
    throw new Error('GitFeed 配置文件格式无效，已保留原文件，请检查 workbench.json')
  }

  const repositories = parsed.repositories.map(normalizeRepository)
  const activeRepositoryId = repositories.some((repo) => repo.id === parsed.activeRepositoryId)
    ? parsed.activeRepositoryId
    : (repositories[0]?.id ?? null)

  const authorGroups = Array.isArray(parsed.authorGroups)
    ? normalizeAuthorGroups(parsed.authorGroups)
    : await createDefaultAuthorGroups(
        normalizeLegacyIdentities((parsed as { myIdentities?: unknown }).myIdentities)
      )
  const includeMergeDefault = Boolean(parsed.includeMergeDefault)

  return {
    version: STORE_VERSION,
    repositories,
    activeRepositoryId,
    authorGroups,
    includeMergeDefault,
    weeklyViewMemory: normalizeWeeklyViewMemory(parsed.weeklyViewMemory)
  }
}

function normalizeAuthorIdentity(value: unknown): AuthorIdentity | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const item = value as Partial<AuthorIdentity>
  if (typeof item.name !== 'string' || typeof item.email !== 'string') return null
  const name = item.name.trim().slice(0, 200)
  const email = item.email.trim().slice(0, 320)
  if (!name && !email) return null
  return { name: name || email, email }
}

function normalizeLegacyIdentities(value: unknown): AuthorIdentity[] {
  if (!Array.isArray(value)) return []
  return value
    .map(normalizeAuthorIdentity)
    .filter((member): member is AuthorIdentity => member !== null)
    .slice(0, 100)
}

function normalizeAuthorGroups(rawGroups: unknown[]): AuthorGroup[] {
  const seenIds = new Set<string>()
  const groups: AuthorGroup[] = []
  for (const item of rawGroups) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const group = item as Partial<AuthorGroup>
    if (typeof group.id !== 'string' || typeof group.name !== 'string') continue
    const id = group.id.trim().slice(0, 100)
    const name = group.name.trim().slice(0, 100)
    if (!id || !name || seenIds.has(id)) continue
    seenIds.add(id)
    const members = Array.isArray(group.members)
      ? group.members
          .map(normalizeAuthorIdentity)
          .filter((member): member is AuthorIdentity => member !== null)
          .slice(0, 100)
      : []
    groups.push({
      id,
      name,
      members,
      isDefault: Boolean(group.isDefault)
    })
    if (groups.length >= 50) break
  }
  return groups
}

function normalizeRepository(
  repo: Partial<RepositoryRecord> & {
    id: string
    path: string
    name: string
    filters?: { branch?: string | null }
  }
): RepositoryRecord {
  const legacyBranch = repo.filters?.branch ?? null
  const selectedBranches = Array.isArray(repo.selectedBranches)
    ? repo.selectedBranches
    : legacyBranch
      ? [legacyBranch]
      : []

  return {
    id: repo.id,
    path: repo.path,
    name: repo.name,
    enabledForReport: repo.enabledForReport ?? true,
    selectedBranches,
    availableBranches: Array.isArray(repo.availableBranches)
      ? repo.availableBranches
      : selectedBranches,
    status: repo.status ?? 'available',
    lastCheckedAt: repo.lastCheckedAt,
    errorMessage: repo.errorMessage,
    viewMemory: normalizeProjectViewMemory(repo.viewMemory)
  }
}

function normalizeNullableStringList(value: unknown, maxItemLength: number): string[] | null {
  if (value === null || value === undefined) return null
  if (!Array.isArray(value)) return null
  return value
    .filter((item): item is string => typeof item === 'string' && item.length <= maxItemLength)
    .slice(0, 100)
}

function normalizeProjectViewMemory(value: unknown): ProjectViewMemory | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const memory = value as Partial<ProjectViewMemory>
  const timeRange = normalizeTimeRangeState(memory.timeRange)
  if (!timeRange) return undefined

  return {
    timeRange,
    selectedAuthorKeys: normalizeNullableStringList(memory.selectedAuthorKeys, 600),
    onlyWorkdays: typeof memory.onlyWorkdays === 'boolean' ? memory.onlyWorkdays : true,
    activeTabKey: memory.activeTabKey === 'changes' ? 'changes' : 'report',
    analysisBranch:
      typeof memory.analysisBranch === 'string' && memory.analysisBranch.length <= 255
        ? memory.analysisBranch
        : null
  }
}

function normalizeWeeklyViewMemory(value: unknown): WeeklyViewMemory | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const memory = value as Partial<WeeklyViewMemory>
  const timeRange = normalizeTimeRangeState(memory.timeRange)
  if (!timeRange) return undefined

  return {
    timeRange,
    selectedAuthorKeys: normalizeNullableStringList(memory.selectedAuthorKeys, 600),
    selectedRepoIds: normalizeNullableStringList(memory.selectedRepoIds, 4096),
    onlyWorkdays: typeof memory.onlyWorkdays === 'boolean' ? memory.onlyWorkdays : true,
    reportLayout: memory.reportLayout === 'project' ? 'project' : 'timeline',
    activeTabKey: memory.activeTabKey === 'changes' ? 'changes' : 'report'
  }
}

export async function writeWorkbenchState(state: WorkbenchState): Promise<void> {
  const file = storePath()
  const tempFile = `${file}.tmp`
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(tempFile, JSON.stringify(state, null, 2), 'utf8')
  await fs.rename(tempFile, file)
}

function mutateWorkbenchState(mutate: (state: WorkbenchState) => void): Promise<WorkbenchState> {
  const result = mutationQueue.then(async () => {
    const state = await readWorkbenchState()
    mutate(state)
    await writeWorkbenchState(state)
    return state
  })
  mutationQueue = result.then(
    () => undefined,
    () => undefined
  )
  return result
}

export async function addRepositoryRecord(record: RepositoryRecord): Promise<WorkbenchState> {
  return mutateWorkbenchState((state) => {
    if (state.repositories.some((repo) => repo.id === record.id)) {
      throw Object.assign(new Error('该仓库已在工作台中'), { code: 'DUPLICATE' as const })
    }
    state.repositories.push(record)
    state.activeRepositoryId = record.id
  })
}

export async function removeRepositoryRecord(id: string): Promise<WorkbenchState> {
  return mutateWorkbenchState((state) => {
    state.repositories = state.repositories.filter((repo) => repo.id !== id)
    if (state.activeRepositoryId === id) {
      state.activeRepositoryId = state.repositories[0]?.id ?? null
    }
    if (state.weeklyViewMemory?.selectedRepoIds) {
      const remaining = state.weeklyViewMemory.selectedRepoIds.filter((repoId) => repoId !== id)
      state.weeklyViewMemory.selectedRepoIds = remaining.length > 0 ? remaining : null
    }
  })
}

export async function updateRepositoryRecord(
  id: string,
  update: RepositoryUpdate &
    Partial<
      Pick<RepositoryRecord, 'availableBranches' | 'status' | 'lastCheckedAt' | 'errorMessage'>
    >
): Promise<WorkbenchState> {
  return mutateWorkbenchState((state) => {
    const repoIndex = state.repositories.findIndex((item) => item.id === id)
    if (repoIndex === -1) {
      throw new Error('仓库不存在')
    }
    state.repositories[repoIndex] = {
      ...state.repositories[repoIndex],
      ...update
    }
  })
}

export async function updateAuthorGroups(groups: AuthorGroup[]): Promise<WorkbenchState> {
  return mutateWorkbenchState((state) => {
    state.authorGroups = groups
    if (state.weeklyViewMemory) {
      state.weeklyViewMemory.selectedAuthorKeys = pruneDeletedAuthorGroupKeys(
        state.weeklyViewMemory.selectedAuthorKeys,
        groups
      )
    }
    for (const repo of state.repositories) {
      if (repo.viewMemory) {
        repo.viewMemory.selectedAuthorKeys = pruneDeletedAuthorGroupKeys(
          repo.viewMemory.selectedAuthorKeys,
          groups
        )
      }
    }
  })
}

export async function updateIncludeMergeDefault(
  includeMergeDefault: boolean
): Promise<WorkbenchState> {
  return mutateWorkbenchState((state) => {
    state.includeMergeDefault = includeMergeDefault
  })
}

export async function setActiveRepository(id: string | null): Promise<WorkbenchState> {
  return mutateWorkbenchState((state) => {
    if (id && !state.repositories.some((repo) => repo.id === id)) {
      throw new Error('仓库不存在')
    }
    state.activeRepositoryId = id
  })
}

export async function updateProjectViewMemory(
  id: string,
  viewMemory: ProjectViewMemory
): Promise<WorkbenchState> {
  return mutateWorkbenchState((state) => {
    const repo = state.repositories.find((item) => item.id === id)
    if (!repo) throw new Error('仓库不存在')
    repo.viewMemory = viewMemory
  })
}

export async function updateWeeklyViewMemory(
  weeklyViewMemory: WeeklyViewMemory
): Promise<WorkbenchState> {
  return mutateWorkbenchState((state) => {
    state.weeklyViewMemory = weeklyViewMemory
  })
}
