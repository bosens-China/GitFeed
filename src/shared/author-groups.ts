import { authorKey, matchesAnyIdentity, type AuthorGroup, type AuthorIdentity } from './models'

export const AUTHOR_GROUP_FILTER_PREFIX = '\u0001group\u0000'

export interface AuthorFilterOption {
  label: string
  value: string
}

export interface AuthorFilterOptionGroup {
  label: string
  options: AuthorFilterOption[]
}

export type AuthorFilterSelectOption = AuthorFilterOption | AuthorFilterOptionGroup

export function authorGroupFilterKey(groupId: string): string {
  return `${AUTHOR_GROUP_FILTER_PREFIX}${groupId}`
}

export function parseAuthorGroupFilterKey(key: string): string | null {
  if (!key.startsWith(AUTHOR_GROUP_FILTER_PREFIX)) return null
  return key.slice(AUTHOR_GROUP_FILTER_PREFIX.length)
}

export function matchesAuthorGroup(author: AuthorIdentity, group: AuthorGroup): boolean {
  if (group.members.length === 0) return false
  return matchesAnyIdentity(author, group.members)
}

/** 返回默认选中的筛选键；无默认分组时返回空数组（表示全部作者）。 */
export function defaultSelectedAuthorFilters(authorGroups: AuthorGroup[]): string[] {
  return authorGroups
    .filter((group) => group.isDefault && group.members.length > 0)
    .map((group) => authorGroupFilterKey(group.id))
}

export function matchesSelectedAuthorFilters(
  author: AuthorIdentity,
  selectedKeys: string[],
  authorGroups: AuthorGroup[]
): boolean {
  if (selectedKeys.length === 0) return true
  const groupsById = new Map(authorGroups.map((group) => [group.id, group]))
  const currentKey = authorKey(author)

  return selectedKeys.some((key) => {
    const groupId = parseAuthorGroupFilterKey(key)
    if (groupId !== null) {
      const group = groupsById.get(groupId)
      return group ? matchesAuthorGroup(author, group) : false
    }
    return key === currentKey
  })
}

function formatAuthorLabel(author: AuthorIdentity): string {
  return author.email ? `${author.name} <${author.email}>` : author.name
}

function formatFallbackAuthorKey(key: string): string {
  const [name, email = ''] = key.split('\u0000')
  return email ? `${name} <${email}>` : name
}

export function buildAuthorFilterOptions(
  availableAuthors: AuthorIdentity[],
  authorGroups: AuthorGroup[],
  selectedKeys: string[] | null,
  labels: {
    groups: string
    ungrouped: string
  }
): AuthorFilterSelectOption[] {
  const savedKeys = selectedKeys ?? []

  if (authorGroups.length === 0) {
    const options: AuthorFilterOption[] = availableAuthors.map((author) => ({
      label: formatAuthorLabel(author),
      value: authorKey(author)
    }))
    const known = new Set(options.map((item) => item.value))
    for (const key of savedKeys) {
      if (parseAuthorGroupFilterKey(key) !== null || known.has(key)) continue
      options.push({ label: formatFallbackAuthorKey(key), value: key })
    }
    return options
  }

  const groupOptions: AuthorFilterOption[] = authorGroups.map((group) => ({
    label: group.members.length > 0 ? `${group.name} (${group.members.length})` : group.name,
    value: authorGroupFilterKey(group.id)
  }))

  const ungroupedOptions: AuthorFilterOption[] = availableAuthors
    .filter((author) => !authorGroups.some((group) => matchesAuthorGroup(author, group)))
    .map((author) => ({
      label: formatAuthorLabel(author),
      value: authorKey(author)
    }))

  const knownUngrouped = new Set(ungroupedOptions.map((item) => item.value))
  for (const key of savedKeys) {
    if (parseAuthorGroupFilterKey(key) !== null || knownUngrouped.has(key)) continue
    ungroupedOptions.push({ label: formatFallbackAuthorKey(key), value: key })
  }

  const result: AuthorFilterOptionGroup[] = [
    {
      label: labels.groups,
      options: groupOptions
    }
  ]

  if (ungroupedOptions.length > 0) {
    result.push({
      label: labels.ungrouped,
      options: ungroupedOptions
    })
  }

  return result
}

export function pruneDeletedAuthorGroupKeys(
  selectedKeys: string[] | null,
  authorGroups: AuthorGroup[]
): string[] | null {
  if (!selectedKeys) return null
  const validGroupIds = new Set(authorGroups.map((group) => group.id))
  const filtered = selectedKeys.filter((key) => {
    const groupId = parseAuthorGroupFilterKey(key)
    return groupId === null || validGroupIds.has(groupId)
  })
  return filtered.length === selectedKeys.length
    ? selectedKeys
    : filtered.length > 0
      ? filtered
      : null
}
