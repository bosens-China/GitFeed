import { useState } from 'react'
import {
  App,
  Button,
  Card,
  Checkbox,
  Empty,
  Form,
  Input,
  List,
  Modal,
  Popconfirm,
  Space,
  Switch,
  Tag,
  Tooltip
} from 'antd'
import { FolderSearch, Pencil, Plus, Search, Trash2, UserPlus, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { authorKey, sameAuthor, type AuthorGroup, type AuthorIdentity } from '@shared/models'
import { useWorkbench } from '@renderer/hooks/useWorkbench'

interface AuthorGroupsCardProps {
  authorGroups: AuthorGroup[]
}

function createGroupId(): string {
  return `group-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function AuthorGroupsCard({ authorGroups }: AuthorGroupsCardProps): React.JSX.Element {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const { updateAuthorGroups } = useWorkbench()

  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState<AuthorGroup | null>(null)
  const [memberTargetGroupId, setMemberTargetGroupId] = useState<string | null>(null)
  const [discoverTargetGroupId, setDiscoverTargetGroupId] = useState<string | null>(null)
  const [discoveredAuthors, setDiscoveredAuthors] = useState<AuthorIdentity[]>([])
  const [loadingDiscovered, setLoadingDiscovered] = useState(false)
  const [authorFilterKeyword, setAuthorFilterKeyword] = useState('')
  const [selectedDiscoveredKeys, setSelectedDiscoveredKeys] = useState<Set<string>>(new Set())

  const [groupForm] = Form.useForm<{ name: string; isDefault: boolean }>()
  const [manualForm] = Form.useForm<{ name: string; email: string }>()

  const discoverTargetGroup =
    authorGroups.find((group) => group.id === discoverTargetGroupId) ?? null
  const memberTargetGroup = authorGroups.find((group) => group.id === memberTargetGroupId) ?? null

  const openCreateGroupModal = (): void => {
    setEditingGroup(null)
    groupForm.setFieldsValue({ name: '', isDefault: authorGroups.length === 0 })
    setGroupModalOpen(true)
  }

  const openEditGroupModal = (group: AuthorGroup): void => {
    setEditingGroup(group)
    groupForm.setFieldsValue({ name: group.name, isDefault: Boolean(group.isDefault) })
    setGroupModalOpen(true)
  }

  const handleSaveGroup = async (): Promise<void> => {
    try {
      const values = await groupForm.validateFields()
      const name = values.name.trim()
      if (
        authorGroups.some(
          (group) =>
            group.id !== editingGroup?.id && group.name.trim().toLowerCase() === name.toLowerCase()
        )
      ) {
        message.warning(t('settings.authorGroupNameExists', { defaultValue: '分组名称已存在' }))
        return
      }

      const next = editingGroup
        ? authorGroups.map((group) =>
            group.id === editingGroup.id
              ? { ...group, name, isDefault: Boolean(values.isDefault) }
              : group
          )
        : [
            ...authorGroups,
            {
              id: createGroupId(),
              name,
              members: [],
              isDefault: Boolean(values.isDefault)
            }
          ]

      await updateAuthorGroups(next)
      message.success(
        editingGroup
          ? t('settings.authorGroupUpdated', { defaultValue: '角色分组已更新' })
          : t('settings.authorGroupCreated', { defaultValue: '已创建角色分组' })
      )
      setGroupModalOpen(false)
    } catch {
      // form validation error
    }
  }

  const handleToggleDefault = async (groupId: string, isDefault: boolean): Promise<void> => {
    const next = authorGroups.map((group) =>
      group.id === groupId ? { ...group, isDefault } : group
    )
    await updateAuthorGroups(next)
  }

  const handleDeleteGroup = async (groupId: string): Promise<void> => {
    await updateAuthorGroups(authorGroups.filter((group) => group.id !== groupId))
    message.success(t('settings.authorGroupRemoved', { defaultValue: '已删除角色分组' }))
  }

  const handleRemoveMember = async (groupId: string, target: AuthorIdentity): Promise<void> => {
    const next = authorGroups.map((group) =>
      group.id === groupId
        ? { ...group, members: group.members.filter((member) => !sameAuthor(member, target)) }
        : group
    )
    await updateAuthorGroups(next)
    message.success(t('settings.identityRemoved', { defaultValue: '已移除成员' }))
  }

  const handleOpenDiscoverModal = async (groupId: string): Promise<void> => {
    setDiscoverTargetGroupId(groupId)
    setAuthorFilterKeyword('')
    setSelectedDiscoveredKeys(new Set())
    setLoadingDiscovered(true)
    try {
      const authors = await window.api.discoverAuthors()
      setDiscoveredAuthors(authors)
    } catch {
      message.error(t('settings.discoverFailed', { defaultValue: '扫描仓库作者失败' }))
    } finally {
      setLoadingDiscovered(false)
    }
  }

  const handleConfirmDiscovered = async (): Promise<void> => {
    if (!discoverTargetGroup) return
    const toAdd = discoveredAuthors.filter((author) =>
      selectedDiscoveredKeys.has(authorKey(author))
    )
    const existingKeys = new Set(discoverTargetGroup.members.map(authorKey))
    const mergedMembers = [...discoverTargetGroup.members]
    for (const item of toAdd) {
      if (!existingKeys.has(authorKey(item))) {
        mergedMembers.push(item)
        existingKeys.add(authorKey(item))
      }
    }
    const next = authorGroups.map((group) =>
      group.id === discoverTargetGroup.id ? { ...group, members: mergedMembers } : group
    )
    await updateAuthorGroups(next)
    message.success(t('settings.identitiesAdded', { defaultValue: '已添加选中的成员' }))
    setDiscoverTargetGroupId(null)
  }

  const handleAddManualMember = async (): Promise<void> => {
    if (!memberTargetGroup) return
    try {
      const values = await manualForm.validateFields()
      const newMember: AuthorIdentity = {
        name: values.name.trim(),
        email: values.email.trim()
      }
      if (memberTargetGroup.members.some((member) => sameAuthor(member, newMember))) {
        message.warning(t('settings.identityExists', { defaultValue: '该成员已在当前分组中' }))
        return
      }
      const next = authorGroups.map((group) =>
        group.id === memberTargetGroup.id
          ? { ...group, members: [...group.members, newMember] }
          : group
      )
      await updateAuthorGroups(next)
      message.success(t('settings.identityAdded', { defaultValue: '已添加成员' }))
      manualForm.resetFields()
      setMemberTargetGroupId(null)
    } catch {
      // form validation error
    }
  }

  const filteredDiscovered = discoveredAuthors.filter((author) => {
    if (!authorFilterKeyword.trim()) return true
    const kw = authorFilterKeyword.trim().toLowerCase()
    return author.name.toLowerCase().includes(kw) || author.email.toLowerCase().includes(kw)
  })

  return (
    <Card
      title={
        <div className="flex items-center justify-between gap-3">
          <Space size={8}>
            <Users size={18} className="text-[var(--ant-color-primary)]" />
            <span>{t('settings.authorGroupsTitle', { defaultValue: '角色分组管理' })}</span>
          </Space>
          <Button type="primary" icon={<Plus size={14} />} onClick={openCreateGroupModal}>
            {t('settings.createAuthorGroup', { defaultValue: '新建分组' })}
          </Button>
        </div>
      }
      variant="outlined"
      className="shadow-xs bg-[var(--ant-color-bg-container)]"
    >
      <div className="mb-4 text-xs text-[var(--ant-color-text-secondary)]">
        {t('settings.authorGroupsDesc', {
          defaultValue:
            '可将同一人的多个 Git 姓名与邮箱归入同一分组，或按成员创建多个分组（邮箱匹配不区分大小写）。未创建分组时，直接按 Git 作者筛选。'
        })}
      </div>

      {authorGroups.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <span className="text-xs text-[var(--ant-color-text-tertiary)]">
              {t('settings.noAuthorGroups', {
                defaultValue: '暂无角色分组。未创建分组时，筛选栏直接展示全部 Git 作者。'
              })}
            </span>
          }
          className="my-6"
        >
          <Button type="primary" icon={<Plus size={14} />} onClick={openCreateGroupModal}>
            {t('settings.createAuthorGroup', { defaultValue: '新建分组' })}
          </Button>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {authorGroups.map((group) => (
            <div
              key={group.id}
              className="rounded-lg border border-[var(--ant-color-border-secondary)] bg-[var(--ant-color-bg-layout)]/40 p-4"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <Space size={8} wrap>
                  <span className="text-sm font-semibold text-[var(--ant-color-text)]">
                    {group.name}
                  </span>
                  <Tag bordered={false} className="m-0 font-mono text-xs">
                    {t('settings.memberCount', {
                      count: group.members.length,
                      defaultValue: `${group.members.length} 位成员`
                    })}
                  </Tag>
                  {group.isDefault && (
                    <Tag color="blue" bordered={false} className="m-0 text-xs">
                      {t('settings.defaultGroupTag', { defaultValue: '默认选中' })}
                    </Tag>
                  )}
                </Space>

                <div className="flex flex-wrap items-center gap-1">
                  <Tooltip
                    title={t('settings.defaultGroupTooltip', {
                      defaultValue: '进入页面未手动筛选时自动选中该分组'
                    })}
                  >
                    <Space size={6} className="mr-1 text-xs text-[var(--ant-color-text-secondary)]">
                      <span>{t('settings.defaultGroupSwitch', { defaultValue: '默认' })}</span>
                      <Switch
                        checked={Boolean(group.isDefault)}
                        onChange={(checked) => void handleToggleDefault(group.id, checked)}
                      />
                    </Space>
                  </Tooltip>

                  <span className="mx-1 h-4 w-px bg-[var(--ant-color-border-secondary)]" />

                  <Tooltip
                    title={t('settings.discoverFromRepos', { defaultValue: '从仓库提取成员' })}
                  >
                    <Button
                      type="text"
                      aria-label={t('settings.discoverFromRepos', {
                        defaultValue: '从仓库提取成员'
                      })}
                      icon={<FolderSearch size={16} />}
                      onClick={() => void handleOpenDiscoverModal(group.id)}
                    />
                  </Tooltip>

                  <Tooltip title={t('settings.addIdentity', { defaultValue: '手动添加成员' })}>
                    <Button
                      type="text"
                      aria-label={t('settings.addIdentity', { defaultValue: '手动添加成员' })}
                      icon={<UserPlus size={16} />}
                      onClick={() => {
                        manualForm.resetFields()
                        setMemberTargetGroupId(group.id)
                      }}
                    />
                  </Tooltip>

                  <Tooltip title={t('settings.editAuthorGroup', { defaultValue: '编辑分组' })}>
                    <Button
                      type="text"
                      aria-label={t('settings.editAuthorGroup', { defaultValue: '编辑分组' })}
                      icon={<Pencil size={16} />}
                      onClick={() => openEditGroupModal(group)}
                    />
                  </Tooltip>

                  <Popconfirm
                    title={t('settings.removeAuthorGroupConfirm', {
                      name: group.name,
                      defaultValue: `删除分组“${group.name}”？`
                    })}
                    okText={t('common.remove', { defaultValue: '移除' })}
                    cancelText={t('common.cancel', { defaultValue: '取消' })}
                    okButtonProps={{ danger: true }}
                    onConfirm={() => void handleDeleteGroup(group.id)}
                  >
                    <Tooltip title={t('settings.deleteAuthorGroup', { defaultValue: '删除分组' })}>
                      <Button
                        type="text"
                        danger
                        aria-label={t('settings.deleteAuthorGroup', { defaultValue: '删除分组' })}
                        icon={<Trash2 size={16} />}
                      />
                    </Tooltip>
                  </Popconfirm>
                </div>
              </div>

              {group.members.length === 0 ? (
                <div className="text-xs text-[var(--ant-color-text-tertiary)]">
                  {t('settings.emptyGroupMembers', {
                    defaultValue: '暂无成员，点击右上角图标从仓库提取或手动添加。'
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {group.members.map((member) => (
                    <Tag
                      key={authorKey(member)}
                      closable
                      onClose={(event) => {
                        event.preventDefault()
                        void handleRemoveMember(group.id, member)
                      }}
                      className="m-0 flex items-center gap-1.5 py-1 px-2.5 font-mono text-xs"
                      color="blue"
                    >
                      <span className="font-semibold">{member.name}</span>
                      {member.email && <span className="opacity-75">&lt;{member.email}&gt;</span>}
                    </Tag>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 创建 / 编辑分组弹窗 */}
      <Modal
        title={
          editingGroup
            ? t('settings.editAuthorGroup', { defaultValue: '编辑角色分组' })
            : t('settings.createAuthorGroup', { defaultValue: '新建角色分组' })
        }
        open={groupModalOpen}
        onOk={() => void handleSaveGroup()}
        onCancel={() => setGroupModalOpen(false)}
        destroyOnHidden
        okText={t('common.confirm', { defaultValue: '确定' })}
        cancelText={t('common.cancel', { defaultValue: '取消' })}
      >
        <Form form={groupForm} layout="vertical" className="mt-4">
          <Form.Item
            name="name"
            label={t('settings.authorGroupName', { defaultValue: '分组名称' })}
            rules={[
              {
                required: true,
                whitespace: true,
                message: t('settings.authorGroupNameRequired', { defaultValue: '请输入分组名称' })
              }
            ]}
          >
            <Input
              placeholder={t('settings.authorGroupNamePlaceholder', {
                defaultValue: '例如：我、前端组、后端组'
              })}
              maxLength={100}
              autoFocus
            />
          </Form.Item>
          <Form.Item name="isDefault" valuePropName="checked" className="mb-0">
            <Checkbox>
              {t('settings.setAsDefaultGroup', {
                defaultValue: '设为默认选中分组（进入页面时默认只看该分组的提交）'
              })}
            </Checkbox>
          </Form.Item>
        </Form>
      </Modal>

      {/* 手动添加成员弹窗 */}
      <Modal
        title={t('settings.addMemberToGroup', {
          name: memberTargetGroup?.name ?? '',
          defaultValue: `向“${memberTargetGroup?.name ?? ''}”添加成员`
        })}
        open={Boolean(memberTargetGroup)}
        onOk={() => void handleAddManualMember()}
        onCancel={() => setMemberTargetGroupId(null)}
        destroyOnHidden
        okText={t('common.add', { defaultValue: '添加' })}
        cancelText={t('common.cancel', { defaultValue: '取消' })}
      >
        <Form form={manualForm} layout="vertical" className="mt-4">
          <Form.Item
            name="name"
            label={t('settings.authorName', { defaultValue: 'Git 姓名' })}
            rules={[
              {
                required: true,
                message: t('settings.nameRequired', { defaultValue: '请输入姓名' })
              }
            ]}
          >
            <Input
              placeholder={t('settings.authorNamePlaceholder', { defaultValue: '例如：yliu' })}
              autoFocus
            />
          </Form.Item>
          <Form.Item
            name="email"
            label={t('settings.authorEmail', { defaultValue: 'Git 邮箱' })}
            rules={[
              {
                required: true,
                message: t('settings.emailRequired', { defaultValue: '请输入邮箱' })
              },
              {
                type: 'email',
                message: t('settings.emailInvalid', { defaultValue: '邮箱格式不正确' })
              }
            ]}
          >
            <Input
              placeholder={t('settings.authorEmailPlaceholder', {
                defaultValue: '例如：user@example.com'
              })}
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* 从仓库提取成员弹窗 */}
      <Modal
        title={t('settings.discoverAuthorsForGroup', {
          name: discoverTargetGroup?.name ?? '',
          defaultValue: `从仓库为“${discoverTargetGroup?.name ?? ''}”提取成员`
        })}
        open={Boolean(discoverTargetGroup)}
        onOk={() => void handleConfirmDiscovered()}
        onCancel={() => setDiscoverTargetGroupId(null)}
        width={540}
        okText={t('common.confirmAdd', { defaultValue: '添加选中成员' })}
        cancelText={t('common.cancel', { defaultValue: '取消' })}
      >
        <div className="mt-2 flex flex-col gap-3">
          <Input
            prefix={<Search size={14} className="text-gray-400" />}
            placeholder={t('settings.searchAuthors', { defaultValue: '筛选作者姓名或邮箱……' })}
            value={authorFilterKeyword}
            onChange={(e) => setAuthorFilterKeyword(e.target.value)}
            allowClear
          />

          <div className="max-h-72 overflow-auto rounded border border-[var(--ant-color-border-secondary)] bg-[var(--ant-color-bg-container)] p-2">
            <List
              loading={loadingDiscovered}
              dataSource={filteredDiscovered}
              renderItem={(author) => {
                const key = authorKey(author)
                const isAlreadyAdded = Boolean(
                  discoverTargetGroup?.members.some((member) => sameAuthor(member, author))
                )
                const isChecked = selectedDiscoveredKeys.has(key)

                return (
                  <List.Item
                    key={key}
                    className="!py-1.5 cursor-pointer hover:bg-[var(--ant-color-fill-quaternary)] px-2 rounded"
                    onClick={() => {
                      if (isAlreadyAdded) return
                      setSelectedDiscoveredKeys((prev) => {
                        const next = new Set(prev)
                        if (next.has(key)) next.delete(key)
                        else next.add(key)
                        return next
                      })
                    }}
                  >
                    <div className="flex w-full items-center justify-between">
                      <Space size="middle">
                        <Checkbox checked={isAlreadyAdded || isChecked} disabled={isAlreadyAdded} />
                        <div className="font-mono text-xs">
                          <span className="font-semibold text-[var(--ant-color-text)]">
                            {author.name}
                          </span>{' '}
                          <span className="text-[var(--ant-color-text-secondary)]">
                            &lt;{author.email}&gt;
                          </span>
                        </div>
                      </Space>
                      {isAlreadyAdded && (
                        <Tag className="m-0 text-[10px]">
                          {t('settings.alreadyAdded', { defaultValue: '已添加' })}
                        </Tag>
                      )}
                    </div>
                  </List.Item>
                )
              }}
            />
          </div>
        </div>
      </Modal>
    </Card>
  )
}
