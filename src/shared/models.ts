export type TimeRangePreset = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom'

export interface TimeRangeState {
  preset: TimeRangePreset
  /** 相对当前自然周期的偏移（0 为当前周期，-1 为上一周期，+1 为下一周期），仅非 custom 使用 */
  offset?: number
  /** ISO string，仅 custom 使用 */
  customStart?: string
  /** ISO string，仅 custom 使用 */
  customEnd?: string
}

export interface AuthorIdentity {
  name: string
  email: string
}

export interface AuthorGroup {
  id: string
  name: string
  members: AuthorIdentity[]
  /** 是否在筛选栏中默认选中 */
  isDefault?: boolean
}

export type ProjectViewTab = 'report' | 'changes'
export type WeeklyReportLayout = 'timeline' | 'project'

/** 单工程分析页中需要跨会话恢复的稳定视图状态。 */
export interface ProjectViewMemory {
  timeRange: TimeRangeState
  /** null 表示跟随默认角色分组，数组表示手动覆盖（空数组表示全部作者）。 */
  selectedAuthorKeys: string[] | null
  onlyWorkdays: boolean
  activeTabKey: ProjectViewTab
  analysisBranch: string | null
}

/** 全仓周报页中需要跨会话恢复的稳定视图状态。 */
export interface WeeklyViewMemory {
  timeRange: TimeRangeState
  /** null 表示跟随设置中的「我的身份」，数组表示手动覆盖（空数组表示全部作者）。 */
  selectedAuthorKeys: string[] | null
  /** null 表示全部参与周报的工程，数组表示临时筛选的工程 ID。 */
  selectedRepoIds: string[] | null
  onlyWorkdays: boolean
  reportLayout: WeeklyReportLayout
  activeTabKey: ProjectViewTab
}

export type RepositoryStatus = 'available' | 'empty' | 'missing' | 'not_git' | 'error'

export interface RepositoryRecord {
  /** 规范化绝对路径 */
  id: string
  path: string
  name: string
  enabledForReport: boolean
  selectedBranches: string[]
  /** 最近一次检测到的本地分支，用于设置页安全选择 */
  availableBranches?: string[]
  status?: RepositoryStatus
  lastCheckedAt?: string
  errorMessage?: string
  viewMemory?: ProjectViewMemory
}

/** 仅用于当前查询的临时分支，不会写入工程配置。 */
export interface RepositoryBranchOverride {
  repoId: string
  branch: string
}

export type RepositoryUpdate = Partial<
  Pick<RepositoryRecord, 'name' | 'enabledForReport' | 'selectedBranches'>
>

export interface WorkbenchState {
  version: 4
  repositories: RepositoryRecord[]
  activeRepositoryId: string | null
  authorGroups: AuthorGroup[]
  includeMergeDefault: boolean
  weeklyViewMemory?: WeeklyViewMemory
}

export interface AddRepositoryResult {
  canceled: boolean
  state: WorkbenchState
}

export interface CommitDiffResult {
  patch: string
}

export type FileChangeStatus = 'A' | 'M' | 'D' | 'R' | 'C' | 'T' | 'U' | '?'

export interface FileChange {
  path: string
  status: FileChangeStatus
  previousPath?: string
  additions: number | null
  deletions: number | null
  binary: boolean
}

export interface CommitItem {
  hash: string
  shortHash: string
  authorName: string
  authorEmail: string
  authoredAt: string
  message: string
  isMerge: boolean
  /** 本次查询的分支范围，不表示提交仅属于其中某个分支。 */
  branch: string
  repoId?: string
  repoName?: string
  files: FileChange[]
}

export interface CommitStats {
  commitCount: number
  additions: number
  deletions: number
  changedFiles: number
}

export interface ActivityStats extends CommitStats {
  activeRepoCount: number
  activeDayCount: number
}

export interface ResolvedTimeRange {
  start: Date
  end: Date
  label: string
  timezone: string
}

export interface RepoQueryResult {
  repoId: string
  repoName: string
  repoPath: string
  status: RepositoryStatus
  branches: string[]
  resolvedBranches: string[]
  branchWarning?: string
  commits: CommitItem[]
  stats: CommitStats
  error?: string
}

export interface MultiRepoWeeklyQueryResult {
  ok: boolean
  timeRange: ResolvedTimeRange
  repos: RepoQueryResult[]
  allCommits: CommitItem[]
  summaryStats: ActivityStats
  error?: string
}

export function authorKey(author: AuthorIdentity): string {
  return `${author.name.trim()}\u0000${author.email.trim().toLowerCase()}`
}

export function sameAuthor(a: AuthorIdentity, b: AuthorIdentity): boolean {
  return (
    a.name.trim().toLowerCase() === b.name.trim().toLowerCase() &&
    a.email.trim().toLowerCase() === b.email.trim().toLowerCase()
  )
}

export function matchesIdentity(author: AuthorIdentity, identity: AuthorIdentity): boolean {
  if (author.email && identity.email) {
    return author.email.trim().toLowerCase() === identity.email.trim().toLowerCase()
  }
  return author.name.trim().toLowerCase() === identity.name.trim().toLowerCase()
}

export function matchesAnyIdentity(author: AuthorIdentity, identities: AuthorIdentity[]): boolean {
  if (identities.length === 0) return true
  return identities.some((identity) => matchesIdentity(author, identity))
}
