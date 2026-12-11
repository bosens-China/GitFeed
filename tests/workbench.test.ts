import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  addRepositoryRecord,
  readWorkbenchState,
  removeRepositoryRecord,
  updateAuthorGroups,
  updateProjectViewMemory,
  updateRepositoryRecord,
  updateWeeklyViewMemory
} from '../src/main/store/workbench'
import { authorGroupFilterKey } from '../src/shared/author-groups'

const storage = vi.hoisted(() => ({
  directory: '',
  defaultIdentity: { name: 'yliu', email: 'yliu@example.com' } as {
    name: string
    email: string
  } | null
}))
vi.mock('electron', () => ({ app: { getPath: () => storage.directory } }))
vi.mock('../src/main/git/repository', () => ({
  readDefaultGitIdentity: async () => storage.defaultIdentity
}))

beforeEach(async () => {
  storage.directory = await fs.mkdtemp(path.join(os.tmpdir(), 'gitfeed-store-'))
  storage.defaultIdentity = { name: 'yliu', email: 'yliu@example.com' }
})
afterEach(async () => {
  await fs.rm(storage.directory, { recursive: true, force: true })
})

it('initializes with default group 我 containing system default Git identity', async () => {
  const initial = await readWorkbenchState()
  expect(initial.version).toBe(4)
  expect(initial.authorGroups).toEqual([
    {
      id: 'default-me',
      name: '我',
      members: [{ name: 'yliu', email: 'yliu@example.com' }],
      isDefault: true
    }
  ])

  storage.defaultIdentity = null
  const withoutGitUser = await readWorkbenchState()
  expect(withoutGitUser.authorGroups).toEqual([
    {
      id: 'default-me',
      name: '我',
      members: [],
      isDefault: true
    }
  ])
})

it('migrates v3 identities, legacy presets and legacy branch filters', async () => {
  const file = path.join(storage.directory, 'workbench.json')
  await fs.writeFile(
    file,
    JSON.stringify({
      version: 3,
      repositories: [
        {
          id: '/repo',
          path: '/repo',
          name: 'Repo',
          filters: { branch: 'legacy' },
          viewMemory: {
            timeRange: { preset: 'lastWeek' },
            selectedAuthorKeys: ['Ann\u0000ann@example.com'],
            searchKeyword: 'fix',
            activeTabKey: 'changes',
            analysisBranch: 'topic'
          }
        }
      ],
      activeRepositoryId: '/repo',
      myIdentities: [
        { name: 'Ann', email: 'ann@work.example.com' },
        { name: 'Ann', email: 'ann@example.com' }
      ],
      includeMergeDefault: true
    })
  )

  const migrated = await readWorkbenchState()
  expect(migrated.authorGroups).toEqual([
    {
      id: 'default-me',
      name: '我',
      members: [
        { name: 'Ann', email: 'ann@work.example.com' },
        { name: 'Ann', email: 'ann@example.com' }
      ],
      isDefault: true
    }
  ])
  expect(migrated.includeMergeDefault).toBe(true)
  expect(migrated.repositories[0].selectedBranches).toEqual(['legacy'])
  expect(migrated.repositories[0].viewMemory).toEqual({
    timeRange: { preset: 'week', offset: -1 },
    selectedAuthorKeys: ['Ann\u0000ann@example.com'],
    onlyWorkdays: true,
    activeTabKey: 'changes',
    analysisBranch: 'topic'
  })

  await updateRepositoryRecord('/repo', { enabledForReport: false })
  const persisted = JSON.parse(await fs.readFile(file, 'utf8'))
  expect(persisted.version).toBe(4)
  expect(persisted.authorGroups[0].members).toHaveLength(2)
  expect(persisted).not.toHaveProperty('myIdentities')
})

it.each(['{"repositories": [', '{"repositories": [{}]}'])(
  'does not overwrite a damaged configuration during a mutation: %s',
  async (damaged) => {
    const file = path.join(storage.directory, 'workbench.json')
    await fs.writeFile(file, damaged)

    await expect(readWorkbenchState()).rejects.toThrow('配置文件')
    await expect(updateRepositoryRecord('repo', { enabledForReport: false })).rejects.toThrow(
      '配置文件'
    )
    expect(await fs.readFile(file, 'utf8')).toBe(damaged)
  }
)

it('persists weekly and project view preferences and prunes removed repo and group ids', async () => {
  await addRepositoryRecord({
    id: '/repo-a',
    path: '/repo-a',
    name: 'Repo A',
    enabledForReport: true,
    selectedBranches: ['main']
  })
  await addRepositoryRecord({
    id: '/repo-b',
    path: '/repo-b',
    name: 'Repo B',
    enabledForReport: true,
    selectedBranches: ['main']
  })

  await updateProjectViewMemory('/repo-a', {
    timeRange: { preset: 'week', offset: -1 },
    selectedAuthorKeys: [authorGroupFilterKey('fe')],
    onlyWorkdays: false,
    activeTabKey: 'changes',
    analysisBranch: 'main'
  })

  await updateWeeklyViewMemory({
    timeRange: { preset: 'quarter', offset: -1 },
    selectedAuthorKeys: [authorGroupFilterKey('fe')],
    selectedRepoIds: ['/repo-a', '/repo-b'],
    onlyWorkdays: false,
    reportLayout: 'project',
    activeTabKey: 'report'
  })

  await updateAuthorGroups([
    {
      id: 'fe',
      name: '前端组',
      members: [{ name: 'Alice', email: 'alice@example.com' }],
      isDefault: true
    }
  ])

  const saved = await readWorkbenchState()
  expect(saved.repositories[0].viewMemory).toMatchObject({
    timeRange: { preset: 'week', offset: -1 },
    selectedAuthorKeys: [authorGroupFilterKey('fe')],
    onlyWorkdays: false,
    activeTabKey: 'changes'
  })
  expect(saved.weeklyViewMemory).toEqual({
    timeRange: { preset: 'quarter', offset: -1 },
    selectedAuthorKeys: [authorGroupFilterKey('fe')],
    selectedRepoIds: ['/repo-a', '/repo-b'],
    onlyWorkdays: false,
    reportLayout: 'project',
    activeTabKey: 'report'
  })

  // Deleting all groups keeps [] (does not re-seed default group) and prunes stale group keys
  const afterGroupDelete = await updateAuthorGroups([])
  expect(afterGroupDelete.authorGroups).toEqual([])
  expect(afterGroupDelete.weeklyViewMemory?.selectedAuthorKeys).toBeNull()
  expect(afterGroupDelete.repositories[0].viewMemory?.selectedAuthorKeys).toBeNull()

  const afterRemove = await removeRepositoryRecord('/repo-a')
  expect(afterRemove.weeklyViewMemory?.selectedRepoIds).toEqual(['/repo-b'])
})
