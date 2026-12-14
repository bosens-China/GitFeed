import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { IpcChannels, type IpcChannel } from '@shared/ipc'
import {
  type AddRepositoryResult,
  type AuthorGroup,
  type AuthorIdentity,
  type MultiRepoWeeklyQueryResult,
  type ProjectViewMemory,
  type RepositoryBranchOverride,
  type RepositoryUpdate,
  type TimeRangeState,
  type WeeklyViewMemory,
  type WorkbenchState
} from '@shared/models'
import { MAX_TIME_RANGE_OFFSET, normalizeTimeRangeState } from '@shared/time-range'
import { getCommitDiff } from './git/commits'
import { diagnoseRepository, discoverRepoAuthors, queryMultiRepoCommits } from './git/query'
import { GitCommandError, runGit } from './git/run'
import { assertGitRepository, repositoryDisplayName, resolveBranchFallback } from './git/repository'
import { checkForUpdates } from './update'
import {
  checkHolidayUpdates,
  getHolidayStatus,
  readHolidayCalendar,
  setHolidayAutoUpdate
} from './holidays'
import { registerAiIpcHandlers } from './ai/ipc'
import {
  addRepositoryRecord,
  readWorkbenchState,
  removeRepositoryRecord,
  setActiveRepository,
  updateAuthorGroups,
  updateIncludeMergeDefault,
  updateProjectViewMemory,
  updateRepositoryRecord,
  updateWeeklyViewMemory
} from './store/workbench'

function registerHandler<Args extends unknown[], Result>(
  channel: IpcChannel,
  listener: (...args: Args) => Result | Promise<Result>
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    const ownerWindow = BrowserWindow.fromWebContents(event.sender)
    if (!ownerWindow || event.senderFrame !== event.sender.mainFrame) {
      throw new Error('拒绝来自非受信任页面的请求')
    }
    return listener(...(args as Args))
  })
}

function parseString(value: unknown, label: string, maxLength = 4096): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new Error(`${label}无效`)
  }
  return value
}

function parseRepositoryUpdate(value: unknown): RepositoryUpdate {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('项目配置无效')
  }

  const input = value as Record<string, unknown>
  const update: RepositoryUpdate = {}

  if ('name' in input) {
    update.name = parseString(input.name, '项目名称', 200).trim()
  }
  if ('enabledForReport' in input) {
    if (typeof input.enabledForReport !== 'boolean') {
      throw new Error('周报参与状态无效')
    }
    update.enabledForReport = input.enabledForReport
  }
  if ('selectedBranches' in input) {
    if (
      !Array.isArray(input.selectedBranches) ||
      input.selectedBranches.length > 100 ||
      !input.selectedBranches.every(
        (branch) => typeof branch === 'string' && branch.trim() && branch.length <= 255
      )
    ) {
      throw new Error('分支列表无效')
    }
    update.selectedBranches = [...new Set(input.selectedBranches.map((branch) => branch.trim()))]
  }

  if (Object.keys(update).length === 0) {
    throw new Error('没有可更新的项目配置')
  }
  return update
}

function parseIdentities(value: unknown): AuthorIdentity[] {
  if (!Array.isArray(value) || value.length > 100) {
    throw new Error('作者身份列表无效')
  }
  return value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('作者身份无效')
    }
    const identity = item as Record<string, unknown>
    const name = parseString(identity.name, '作者姓名', 200).trim()
    const rawEmail = typeof identity.email === 'string' ? identity.email.trim() : ''
    if (rawEmail.length > 320) {
      throw new Error('作者邮箱无效')
    }
    return { name, email: rawEmail }
  })
}

function parseAuthorGroups(value: unknown): AuthorGroup[] {
  if (!Array.isArray(value) || value.length > 50) {
    throw new Error('角色分组列表无效')
  }
  const seenIds = new Set<string>()
  return value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('角色分组无效')
    }
    const group = item as Record<string, unknown>
    const id = parseString(group.id, '分组标识', 100).trim()
    if (seenIds.has(id)) {
      throw new Error('角色分组标识重复')
    }
    seenIds.add(id)
    const name = parseString(group.name, '分组名称', 100).trim()
    const members = parseIdentities(group.members)
    if (group.isDefault !== undefined && typeof group.isDefault !== 'boolean') {
      throw new Error('默认分组标记无效')
    }
    return {
      id,
      name,
      members,
      isDefault: Boolean(group.isDefault)
    }
  })
}

function parseTimeRange(value: unknown): TimeRangeState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('时间范围无效')
  }
  const input = value as Record<string, unknown>
  if (input.offset !== undefined) {
    if (
      typeof input.offset !== 'number' ||
      !Number.isInteger(input.offset) ||
      input.offset < -MAX_TIME_RANGE_OFFSET ||
      input.offset > MAX_TIME_RANGE_OFFSET
    ) {
      throw new Error('时间偏移无效')
    }
  }
  const normalized = normalizeTimeRangeState(value)
  if (!normalized) {
    throw new Error('时间范围类型无效')
  }
  if (normalized.preset === 'custom') {
    return {
      preset: 'custom',
      customStart: parseString(normalized.customStart, '开始时间', 100),
      customEnd: parseString(normalized.customEnd, '结束时间', 100)
    }
  }
  return normalized
}

function parseBranchOverride(value: unknown): RepositoryBranchOverride | undefined {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('临时分支查询参数无效')
  }

  const input = value as Record<string, unknown>
  return {
    repoId: parseString(input.repoId, '项目标识'),
    branch: parseString(input.branch, '分支名称', 255).trim()
  }
}

function parseNullableStringList(
  value: unknown,
  label: string,
  maxItemLength: number
): string[] | null {
  if (value === null) return null
  if (
    !Array.isArray(value) ||
    value.length > 100 ||
    !value.every((item) => typeof item === 'string' && item.length <= maxItemLength)
  ) {
    throw new Error(`${label}无效`)
  }
  return [...new Set(value)]
}

function parseProjectViewMemory(value: unknown): ProjectViewMemory {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('项目视图状态无效')
  }
  const input = value as Record<string, unknown>
  const selectedAuthorKeys = parseNullableStringList(input.selectedAuthorKeys, '作者筛选状态', 600)
  if (input.activeTabKey !== 'report' && input.activeTabKey !== 'changes') {
    throw new Error('项目页签状态无效')
  }
  const onlyWorkdays = input.onlyWorkdays ?? true
  if (typeof onlyWorkdays !== 'boolean') {
    throw new Error('仅工作日筛选状态无效')
  }
  if (
    input.analysisBranch !== null &&
    (typeof input.analysisBranch !== 'string' || input.analysisBranch.length > 255)
  ) {
    throw new Error('分析分支状态无效')
  }
  return {
    timeRange: parseTimeRange(input.timeRange),
    selectedAuthorKeys,
    onlyWorkdays,
    activeTabKey: input.activeTabKey,
    analysisBranch: input.analysisBranch
  }
}

function parseWeeklyViewMemory(value: unknown): WeeklyViewMemory {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('周报视图状态无效')
  }
  const input = value as Record<string, unknown>
  const selectedAuthorKeys = parseNullableStringList(input.selectedAuthorKeys, '作者筛选状态', 600)
  const selectedRepoIds = parseNullableStringList(input.selectedRepoIds, '项目筛选状态', 4096)
  if (typeof input.onlyWorkdays !== 'boolean') {
    throw new Error('仅工作日筛选状态无效')
  }
  if (input.reportLayout !== 'timeline' && input.reportLayout !== 'project') {
    throw new Error('周报排版形式无效')
  }
  if (input.activeTabKey !== 'report' && input.activeTabKey !== 'changes') {
    throw new Error('周报页签状态无效')
  }
  return {
    timeRange: parseTimeRange(input.timeRange),
    selectedAuthorKeys,
    selectedRepoIds,
    onlyWorkdays: input.onlyWorkdays,
    reportLayout: input.reportLayout,
    activeTabKey: input.activeTabKey
  }
}

function parseCommitHash(value: unknown): string {
  const hash = parseString(value, '提交 Hash', 64).trim()
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/iu.test(hash)) {
    throw new Error('提交 Hash 无效')
  }
  return hash
}

export function registerIpcHandlers(): void {
  registerHandler(IpcChannels.workbenchGet, async (): Promise<WorkbenchState> => {
    return readWorkbenchState()
  })

  registerHandler(IpcChannels.workbenchAdd, async (): Promise<AddRepositoryResult> => {
    const window = BrowserWindow.getFocusedWindow()
    const dialogOptions = {
      title: '添加 Git 仓库',
      properties: ['openDirectory' as const]
    }
    const result = window
      ? await dialog.showOpenDialog(window, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions)

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, state: await readWorkbenchState() }
    }

    try {
      const repoPath = await assertGitRepository(result.filePaths[0])
      const diagnosis = await diagnoseRepository(repoPath)
      const { branch: defaultBranch } = resolveBranchFallback(
        null,
        diagnosis.branches,
        diagnosis.headBranch,
        diagnosis.headBranch === null
      )

      const state = await addRepositoryRecord({
        id: repoPath,
        path: repoPath,
        name: repositoryDisplayName(repoPath),
        enabledForReport: true,
        selectedBranches: defaultBranch ? [defaultBranch] : [],
        availableBranches: diagnosis.branches,
        status: diagnosis.status,
        lastCheckedAt: new Date().toISOString()
      })
      return { canceled: false, state }
    } catch (error) {
      if (error instanceof GitCommandError) throw new Error(error.message)
      const code = (error as { code?: string }).code
      if (code === 'DUPLICATE') throw new Error('该仓库已在工作台中')
      if (code === 'PATH_MISSING') throw new Error('仓库路径不存在或不可访问')
      if (code === 'NOT_GIT') throw new Error('所选目录不是有效的 Git 仓库')
      throw new Error(error instanceof Error ? error.message : '添加仓库失败')
    }
  })

  registerHandler(IpcChannels.workbenchRemove, async (id: unknown): Promise<WorkbenchState> => {
    return removeRepositoryRecord(parseString(id, '项目标识'))
  })

  registerHandler(IpcChannels.workbenchSetActive, async (id: unknown): Promise<WorkbenchState> => {
    return setActiveRepository(id === null ? null : parseString(id, '项目标识'))
  })

  registerHandler(
    IpcChannels.workbenchUpdateRepo,
    async (id: unknown, update: unknown): Promise<WorkbenchState> => {
      return updateRepositoryRecord(parseString(id, '项目标识'), parseRepositoryUpdate(update))
    }
  )

  registerHandler(
    IpcChannels.workbenchUpdateProjectView,
    async (id: unknown, memory: unknown): Promise<WorkbenchState> => {
      return updateProjectViewMemory(parseString(id, '项目标识'), parseProjectViewMemory(memory))
    }
  )

  registerHandler(
    IpcChannels.workbenchUpdateWeeklyView,
    async (memory: unknown): Promise<WorkbenchState> => {
      return updateWeeklyViewMemory(parseWeeklyViewMemory(memory))
    }
  )

  registerHandler(
    IpcChannels.workbenchUpdateAuthorGroups,
    async (groups: unknown): Promise<WorkbenchState> => {
      return updateAuthorGroups(parseAuthorGroups(groups))
    }
  )

  registerHandler(
    IpcChannels.workbenchUpdatePreferences,
    async (includeMergeDefault: unknown): Promise<WorkbenchState> => {
      if (typeof includeMergeDefault !== 'boolean') throw new Error('合并提交偏好无效')
      return updateIncludeMergeDefault(includeMergeDefault)
    }
  )

  registerHandler(IpcChannels.workbenchDiscoverAuthors, async (): Promise<AuthorIdentity[]> => {
    const state = await readWorkbenchState()
    const allAuthorsMap = new Map<string, AuthorIdentity>()
    for (const repo of state.repositories) {
      const authors = await discoverRepoAuthors(repo.path)
      for (const author of authors) {
        const key = `${author.name.trim().toLowerCase()}\u0000${author.email.trim().toLowerCase()}`
        if (!allAuthorsMap.has(key)) allAuthorsMap.set(key, author)
      }
    }
    return Array.from(allAuthorsMap.values()).sort((a, b) => a.name.localeCompare(b.name))
  })

  registerHandler(IpcChannels.repositoryCheckStatus, async (id: unknown) => {
    const parsedId = parseString(id, '项目标识')
    const state = await readWorkbenchState()
    const repo = state.repositories.find((item) => item.id === parsedId)
    if (!repo) throw new Error('项目不存在')

    const diagnosis = await diagnoseRepository(repo.path)
    await updateRepositoryRecord(parsedId, {
      availableBranches: diagnosis.branches,
      status: diagnosis.status,
      lastCheckedAt: new Date().toISOString(),
      errorMessage: diagnosis.error
    })
    return diagnosis
  })

  registerHandler(
    IpcChannels.repositoryCommitDiff,
    async (id: unknown, hash: unknown): Promise<{ patch: string }> => {
      const parsedId = parseString(id, '项目标识')
      const parsedHash = parseCommitHash(hash)
      const state = await readWorkbenchState()
      const repo = state.repositories.find((item) => item.id === parsedId)
      if (!repo) throw new Error('项目不存在')
      return { patch: await getCommitDiff(repo.path, parsedHash) }
    }
  )

  registerHandler(
    IpcChannels.weeklyQueryActivity,
    async (
      timeRangeState: unknown,
      overrideIncludeMerge?: unknown,
      branchOverride?: unknown,
      repoId?: unknown
    ): Promise<MultiRepoWeeklyQueryResult> => {
      if (overrideIncludeMerge !== undefined && typeof overrideIncludeMerge !== 'boolean') {
        throw new Error('合并提交查询参数无效')
      }
      const state = await readWorkbenchState()
      const includeMerge =
        typeof overrideIncludeMerge === 'boolean' ? overrideIncludeMerge : state.includeMergeDefault
      const parsedRepoId = repoId === undefined ? undefined : parseString(repoId, '项目标识')
      if (parsedRepoId && !state.repositories.some((repo) => repo.id === parsedRepoId)) {
        throw new Error('项目不存在')
      }
      const parsedBranchOverride = parseBranchOverride(branchOverride)
      if (
        parsedBranchOverride &&
        !state.repositories.some((repo) => repo.id === parsedBranchOverride.repoId)
      ) {
        throw new Error('项目不存在')
      }
      return queryMultiRepoCommits({
        repos: state.repositories,
        timeRangeState: parseTimeRange(timeRangeState),
        includeMerge,
        branchOverride: parsedBranchOverride,
        repoId: parsedRepoId
      })
    }
  )

  registerHandler(IpcChannels.appGetVersion, (): string => {
    return app.getVersion()
  })

  registerHandler(
    IpcChannels.appGetGitStatus,
    async (): Promise<{ ok: boolean; version?: string; error?: string }> => {
      try {
        const { stdout } = await runGit(process.cwd(), ['--version'])
        return { ok: true, version: stdout.trim() }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Git 检测失败'
        }
      }
    }
  )

  registerHandler(IpcChannels.appCheckForUpdates, async () => {
    return checkForUpdates(app.getVersion())
  })

  registerHandler(IpcChannels.appOpenExternal, async (url: unknown): Promise<void> => {
    const raw = parseString(url, '外部链接', 2048).trim()
    let parsed: URL
    try {
      parsed = new URL(raw)
    } catch {
      throw new Error('外部链接格式无效')
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('仅支持打开 http 或 https 链接')
    }
    await shell.openExternal(parsed.toString())
  })

  registerHandler(IpcChannels.holidaysGetStatus, () => getHolidayStatus())
  registerHandler(IpcChannels.holidaysGetCalendar, () => readHolidayCalendar())
  registerHandler(IpcChannels.holidaysSetAutoUpdate, (enabled: unknown) => {
    if (typeof enabled !== 'boolean') throw new Error('节假日自动更新设置无效')
    return setHolidayAutoUpdate(enabled)
  })
  registerHandler(IpcChannels.holidaysCheck, async () => {
    await checkHolidayUpdates()
    return getHolidayStatus()
  })

  registerAiIpcHandlers()
}
