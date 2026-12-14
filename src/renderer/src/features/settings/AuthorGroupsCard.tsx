import { useState, type ReactNode } from 'react'
import { FolderSearch, Pencil, Plus, Trash2, UserPlus, Users, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { authorKey, sameAuthor, type AuthorGroup, type AuthorIdentity } from '@shared/models'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@renderer/components/ui/alert-dialog'
import { Badge } from '@renderer/components/ui/badge'
import { Button, buttonVariants } from '@renderer/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card'
import { Empty } from '@renderer/components/ui/empty'
import { Separator } from '@renderer/components/ui/separator'
import { Switch } from '@renderer/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { useWorkbench } from '@renderer/hooks/useWorkbench'
import {
  AuthorGroupFormDialog,
  DiscoverAuthorsDialog,
  ManualMemberDialog
} from './AuthorGroupModals'

interface AuthorGroupsCardProps {
  authorGroups: AuthorGroup[]
}

function createGroupId(): string {
  return `group-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function IconActionButton({
  label,
  icon,
  className,
  onClick
}: {
  label: string
  icon: ReactNode
  className?: string
  onClick: () => void
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          className={className}
          onClick={onClick}
        >
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export function AuthorGroupsCard({ authorGroups }: AuthorGroupsCardProps): React.JSX.Element {
  const { t } = useTranslation()
  const { updateAuthorGroups } = useWorkbench()

  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState<AuthorGroup | null>(null)
  const [memberTargetGroupId, setMemberTargetGroupId] = useState<string | null>(null)
  const [discoverTargetGroupId, setDiscoverTargetGroupId] = useState<string | null>(null)
  const [deleteTargetGroupId, setDeleteTargetGroupId] = useState<string | null>(null)
  const [discoveredAuthors, setDiscoveredAuthors] = useState<AuthorIdentity[]>([])
  const [loadingDiscovered, setLoadingDiscovered] = useState(false)

  const discoverTargetGroup =
    authorGroups.find((group) => group.id === discoverTargetGroupId) ?? null
  const memberTargetGroup = authorGroups.find((group) => group.id === memberTargetGroupId) ?? null
  const deleteTargetGroup = authorGroups.find((group) => group.id === deleteTargetGroupId) ?? null

  const openCreateGroupModal = (): void => {
    setEditingGroup(null)
    setGroupModalOpen(true)
  }

  const openEditGroupModal = (group: AuthorGroup): void => {
    setEditingGroup(group)
    setGroupModalOpen(true)
  }

  const handleSaveGroup = async (values: {
    name: string
    isDefault: boolean
  }): Promise<boolean> => {
    const name = values.name.trim()
    if (
      authorGroups.some(
        (group) =>
          group.id !== editingGroup?.id && group.name.trim().toLowerCase() === name.toLowerCase()
      )
    ) {
      toast.warning(t('settings.authorGroupNameExists', { defaultValue: '分组名称已存在' }))
      return false
    }

    const next = editingGroup
      ? authorGroups.map((group) =>
          group.id === editingGroup.id
            ? { ...group, name, isDefault: Boolean(values.isDefault) }
            : group
        )
      : [
          ...authorGroups,
          { id: createGroupId(), name, members: [], isDefault: Boolean(values.isDefault) }
        ]

    await updateAuthorGroups(next)
    toast.success(
      editingGroup
        ? t('settings.authorGroupUpdated', { defaultValue: '角色分组已更新' })
        : t('settings.authorGroupCreated', { defaultValue: '已创建角色分组' })
    )
    return true
  }

  const handleToggleDefault = async (groupId: string, isDefault: boolean): Promise<void> => {
    await updateAuthorGroups(
      authorGroups.map((group) => (group.id === groupId ? { ...group, isDefault } : group))
    )
  }

  const handleDeleteGroup = async (groupId: string): Promise<void> => {
    await updateAuthorGroups(authorGroups.filter((group) => group.id !== groupId))
    toast.success(t('settings.authorGroupRemoved', { defaultValue: '已删除角色分组' }))
  }

  const handleRemoveMember = async (groupId: string, target: AuthorIdentity): Promise<void> => {
    await updateAuthorGroups(
      authorGroups.map((group) =>
        group.id === groupId
          ? { ...group, members: group.members.filter((member) => !sameAuthor(member, target)) }
          : group
      )
    )
    toast.success(t('settings.identityRemoved', { defaultValue: '已移除成员' }))
  }

  const handleOpenDiscoverModal = async (groupId: string): Promise<void> => {
    setDiscoverTargetGroupId(groupId)
    setLoadingDiscovered(true)
    try {
      setDiscoveredAuthors(await window.api.discoverAuthors())
    } catch {
      toast.error(t('settings.discoverFailed', { defaultValue: '扫描仓库作者失败' }))
    } finally {
      setLoadingDiscovered(false)
    }
  }

  const handleConfirmDiscovered = async (
    targetGroup: AuthorGroup,
    selectedAuthors: AuthorIdentity[]
  ): Promise<void> => {
    const existingKeys = new Set(targetGroup.members.map(authorKey))
    const mergedMembers = [...targetGroup.members]
    for (const item of selectedAuthors) {
      if (!existingKeys.has(authorKey(item))) {
        mergedMembers.push(item)
        existingKeys.add(authorKey(item))
      }
    }
    await updateAuthorGroups(
      authorGroups.map((group) =>
        group.id === targetGroup.id ? { ...group, members: mergedMembers } : group
      )
    )
    toast.success(t('settings.identitiesAdded', { defaultValue: '已添加选中的成员' }))
  }

  const handleAddManualMember = async (
    targetGroup: AuthorGroup,
    newMember: AuthorIdentity
  ): Promise<boolean> => {
    if (targetGroup.members.some((member) => sameAuthor(member, newMember))) {
      toast.warning(t('settings.identityExists', { defaultValue: '该成员已在当前分组中' }))
      return false
    }
    await updateAuthorGroups(
      authorGroups.map((group) =>
        group.id === targetGroup.id ? { ...group, members: [...group.members, newMember] } : group
      )
    )
    toast.success(t('settings.identityAdded', { defaultValue: '已添加成员' }))
    return true
  }

  return (
    <Card>
      <CardHeader className="border-b border-border">
        <CardTitle className="flex items-center gap-2">
          <Users className="size-4 shrink-0 text-primary" />
          <span>{t('settings.authorGroupsTitle', { defaultValue: '角色分组管理' })}</span>
        </CardTitle>
        <Button size="sm" onClick={openCreateGroupModal}>
          <Plus className="size-3.5" />
          <span>{t('settings.createAuthorGroup', { defaultValue: '新建分组' })}</span>
        </Button>
      </CardHeader>

      <CardContent className="pt-4">
        <p className="m-0 mb-4 text-xs leading-relaxed text-muted-foreground">
          {t('settings.authorGroupsDesc', {
            defaultValue:
              '可将同一人的多个 Git 姓名与邮箱归入同一分组，或按成员创建多个分组（邮箱匹配不区分大小写）。未创建分组时，直接按 Git 作者筛选。'
          })}
        </p>

        {authorGroups.length === 0 ? (
          <Empty
            icon={<Users className="size-5" />}
            description={t('settings.noAuthorGroups', {
              defaultValue: '暂无角色分组。未创建分组时，筛选栏直接展示全部 Git 作者。'
            })}
            action={
              <Button size="sm" onClick={openCreateGroupModal}>
                <Plus className="size-3.5" />
                <span>{t('settings.createAuthorGroup', { defaultValue: '新建分组' })}</span>
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-3">
            {authorGroups.map((group) => (
              <div key={group.id} className="rounded-lg border border-border bg-surface/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{group.name}</span>
                    <Badge variant="secondary" className="font-mono text-xs">
                      {t('settings.memberCount', {
                        count: group.members.length,
                        defaultValue: `${group.members.length} 位成员`
                      })}
                    </Badge>
                    {group.isDefault && (
                      <Badge variant="default" className="text-xs">
                        {t('settings.defaultGroupTag', { defaultValue: '默认选中' })}
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <label className="mr-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground select-none">
                          <span>{t('settings.defaultGroupSwitch', { defaultValue: '默认' })}</span>
                          <Switch
                            checked={Boolean(group.isDefault)}
                            onCheckedChange={(checked) =>
                              void handleToggleDefault(group.id, checked)
                            }
                            aria-label={t('settings.defaultGroupSwitch', { defaultValue: '默认' })}
                          />
                        </label>
                      </TooltipTrigger>
                      <TooltipContent>
                        {t('settings.defaultGroupTooltip', {
                          defaultValue: '进入页面未手动筛选时自动选中该分组'
                        })}
                      </TooltipContent>
                    </Tooltip>

                    <Separator orientation="vertical" className="mx-1 h-4" />

                    <IconActionButton
                      label={t('settings.discoverFromRepos', { defaultValue: '从仓库提取成员' })}
                      icon={<FolderSearch className="size-4" />}
                      onClick={() => void handleOpenDiscoverModal(group.id)}
                    />
                    <IconActionButton
                      label={t('settings.addIdentity', { defaultValue: '手动添加成员' })}
                      icon={<UserPlus className="size-4" />}
                      onClick={() => setMemberTargetGroupId(group.id)}
                    />
                    <IconActionButton
                      label={t('settings.editAuthorGroup', { defaultValue: '编辑分组' })}
                      icon={<Pencil className="size-4" />}
                      onClick={() => openEditGroupModal(group)}
                    />
                    <IconActionButton
                      label={t('settings.deleteAuthorGroup', { defaultValue: '删除分组' })}
                      icon={<Trash2 className="size-4" />}
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setDeleteTargetGroupId(group.id)}
                    />
                  </div>
                </div>

                {group.members.length === 0 ? (
                  <div className="text-xs text-muted-foreground">
                    {t('settings.emptyGroupMembers', {
                      defaultValue: '暂无成员，点击右上角图标从仓库提取或手动添加。'
                    })}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {group.members.map((member) => (
                      <Badge
                        key={authorKey(member)}
                        variant="info"
                        className="gap-1.5 py-1 pr-1.5 pl-2.5 font-mono text-xs"
                      >
                        <span className="font-semibold">{member.name}</span>
                        {member.email && <span className="opacity-75">&lt;{member.email}&gt;</span>}
                        <button
                          type="button"
                          aria-label={t('common.remove', { defaultValue: '移除' })}
                          onClick={() => void handleRemoveMember(group.id, member)}
                          className="inline-flex size-4 cursor-pointer items-center justify-center rounded-sm opacity-70 transition-opacity hover:bg-sky-500/20 hover:opacity-100"
                        >
                          <X className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <AuthorGroupFormDialog
        open={groupModalOpen}
        editingGroup={editingGroup}
        defaultIsDefault={authorGroups.length === 0}
        onClose={() => setGroupModalOpen(false)}
        onSubmit={handleSaveGroup}
      />

      <ManualMemberDialog
        group={memberTargetGroup}
        onClose={() => setMemberTargetGroupId(null)}
        onSubmit={handleAddManualMember}
      />

      <DiscoverAuthorsDialog
        group={discoverTargetGroup}
        discoveredAuthors={discoveredAuthors}
        loading={loadingDiscovered}
        onClose={() => setDiscoverTargetGroupId(null)}
        onConfirm={handleConfirmDiscovered}
      />

      <AlertDialog
        open={Boolean(deleteTargetGroup)}
        onOpenChange={(next) => !next && setDeleteTargetGroupId(null)}
      >
        <AlertDialogContent aria-describedby={undefined}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.removeAuthorGroupConfirm', {
                name: deleteTargetGroup?.name ?? '',
                defaultValue: `删除分组“${deleteTargetGroup?.name ?? ''}”？`
              })}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={buttonVariants({ variant: 'outline' })}>
              {t('common.cancel', { defaultValue: '取消' })}
            </AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: 'destructive' })}
              onClick={() =>
                deleteTargetGroup &&
                void handleDeleteGroup(deleteTargetGroup.id).then(() =>
                  setDeleteTargetGroupId(null)
                )
              }
            >
              {t('common.remove', { defaultValue: '移除' })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
