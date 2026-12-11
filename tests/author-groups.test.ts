import { describe, expect, it } from 'vitest'
import {
  authorGroupFilterKey,
  buildAuthorFilterOptions,
  defaultSelectedAuthorFilters,
  matchesSelectedAuthorFilters,
  pruneDeletedAuthorGroupKeys
} from '../src/shared/author-groups'
import { authorKey, type AuthorGroup, type AuthorIdentity } from '../src/shared/models'

const meWork: AuthorIdentity = { name: 'yliu', email: 'yliu@company.com' }
const mePersonal: AuthorIdentity = { name: 'Yliu Personal', email: 'yliu@gmail.com' }
const alice: AuthorIdentity = { name: 'Alice', email: 'alice@company.com' }
const bob: AuthorIdentity = { name: 'Bob', email: 'bob@company.com' }

const groups: AuthorGroup[] = [
  {
    id: 'me',
    name: '我自己',
    members: [meWork, mePersonal],
    isDefault: true
  },
  {
    id: 'fe',
    name: '前端组',
    members: [alice]
  }
]

describe('author groups filtering', () => {
  it('merges multiple Git identities for the same person into one group with case-insensitive email', () => {
    const selected = defaultSelectedAuthorFilters(groups)
    expect(selected).toEqual([authorGroupFilterKey('me')])

    expect(
      matchesSelectedAuthorFilters(
        { name: 'Different Name', email: 'YLIU@COMPANY.COM' },
        selected,
        groups
      )
    ).toBe(true)
    expect(matchesSelectedAuthorFilters(mePersonal, selected, groups)).toBe(true)
    expect(matchesSelectedAuthorFilters(alice, selected, groups)).toBe(false)
  })

  it('lists raw Git authors directly when no groups are configured', () => {
    const options = buildAuthorFilterOptions([meWork, alice], [], null, {
      groups: '角色分组',
      ungrouped: '未分组作者'
    })
    expect(options).toEqual([
      { label: 'yliu <yliu@company.com>', value: authorKey(meWork) },
      { label: 'Alice <alice@company.com>', value: authorKey(alice) }
    ])
  })

  it('lists author groups first and places ungrouped Git authors in a separate section', () => {
    const options = buildAuthorFilterOptions([meWork, alice, bob], groups, null, {
      groups: '角色分组',
      ungrouped: '未分组作者'
    })
    expect(options).toEqual([
      {
        label: '角色分组',
        options: [
          { label: '我自己 (2)', value: authorGroupFilterKey('me') },
          { label: '前端组 (1)', value: authorGroupFilterKey('fe') }
        ]
      },
      {
        label: '未分组作者',
        options: [{ label: 'Bob <bob@company.com>', value: authorKey(bob) }]
      }
    ])

    // Can mix group filter and ungrouped individual author filter
    const mixed = [authorGroupFilterKey('fe'), authorKey(bob)]
    expect(matchesSelectedAuthorFilters(alice, mixed, groups)).toBe(true)
    expect(matchesSelectedAuthorFilters(bob, mixed, groups)).toBe(true)
    expect(matchesSelectedAuthorFilters(meWork, mixed, groups)).toBe(false)
  })

  it('prunes deleted group keys without removing valid individual author keys', () => {
    const pruned = pruneDeletedAuthorGroupKeys(
      [authorGroupFilterKey('deleted'), authorKey(bob)],
      groups
    )
    expect(pruned).toEqual([authorKey(bob)])

    expect(pruneDeletedAuthorGroupKeys([authorGroupFilterKey('deleted')], groups)).toBeNull()
  })
})
