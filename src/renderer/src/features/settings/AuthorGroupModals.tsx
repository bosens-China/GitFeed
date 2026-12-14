import { useState, type FormEvent, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { authorKey, sameAuthor, type AuthorGroup, type AuthorIdentity } from '@shared/models'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Checkbox } from '@renderer/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Empty } from '@renderer/components/ui/empty'
import { Input } from '@renderer/components/ui/input'
import { Spinner } from '@renderer/components/ui/spinner'
import { cn } from '@renderer/components/ui/utils'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FormFieldProps {
  htmlFor: string
  label: string
  error: string | null
  children: ReactNode
}

function FormField({ htmlFor, label, error, children }: FormFieldProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-xs font-medium text-foreground">
        {label}
      </label>
      {children}
      {error && <p className="m-0 text-xs text-destructive">{error}</p>}
    </div>
  )
}

interface AuthorGroupFormDialogProps {
  open: boolean
  editingGroup: AuthorGroup | null
  defaultIsDefault: boolean
  onClose: () => void
  onSubmit: (values: { name: string; isDefault: boolean }) => Promise<boolean>
}

function AuthorGroupFormBody(props: Omit<AuthorGroupFormDialogProps, 'open'>): React.JSX.Element {
  const { editingGroup, defaultIsDefault, onClose, onSubmit } = props
  const { t } = useTranslation()
  const [name, setName] = useState(editingGroup?.name ?? '')
  const [isDefault, setIsDefault] = useState(
    editingGroup ? Boolean(editingGroup.isDefault) : defaultIsDefault
  )
  const [nameError, setNameError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setNameError(t('settings.authorGroupNameRequired', { defaultValue: '请输入分组名称' }))
      return
    }
    setNameError(null)
    setSubmitting(true)
    try {
      if (await onSubmit({ name: trimmed, isDefault })) onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>
          {editingGroup
            ? t('settings.editAuthorGroup', { defaultValue: '编辑角色分组' })
            : t('settings.createAuthorGroup', { defaultValue: '新建角色分组' })}
        </DialogTitle>
      </DialogHeader>
      <FormField
        htmlFor="author-group-name"
        label={t('settings.authorGroupName', { defaultValue: '分组名称' })}
        error={nameError}
      >
        <Input
          id="author-group-name"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            if (nameError) setNameError(null)
          }}
          placeholder={t('settings.authorGroupNamePlaceholder', {
            defaultValue: '例如：我、前端组、后端组'
          })}
          maxLength={100}
          autoFocus
          aria-invalid={Boolean(nameError)}
        />
      </FormField>
      <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground select-none">
        <Checkbox checked={isDefault} onCheckedChange={(c) => setIsDefault(c === true)} />
        <span>
          {t('settings.setAsDefaultGroup', {
            defaultValue: '设为默认选中分组（进入页面时默认只看该分组的提交）'
          })}
        </span>
      </label>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          {t('common.cancel', { defaultValue: '取消' })}
        </Button>
        <Button type="submit" disabled={submitting}>
          {t('common.confirm', { defaultValue: '确定' })}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function AuthorGroupFormDialog(props: AuthorGroupFormDialogProps): React.JSX.Element {
  return (
    <Dialog open={props.open} onOpenChange={(next) => !next && props.onClose()}>
      <DialogContent aria-describedby={undefined}>
        {props.open && <AuthorGroupFormBody key={props.editingGroup?.id ?? 'new'} {...props} />}
      </DialogContent>
    </Dialog>
  )
}

interface ManualMemberDialogProps {
  group: AuthorGroup | null
  onClose: () => void
  onSubmit: (group: AuthorGroup, member: AuthorIdentity) => Promise<boolean>
}

function ManualMemberFormBody(
  props: Omit<ManualMemberDialogProps, 'group'> & { group: AuthorGroup }
): React.JSX.Element {
  const { group, onClose, onSubmit } = props
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<{ name: string | null; email: string | null }>({
    name: null,
    email: null
  })
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmedName = name.trim()
    const trimmedEmail = email.trim()
    const nextErrors = {
      name: trimmedName ? null : t('settings.nameRequired', { defaultValue: '请输入姓名' }),
      email: !trimmedEmail
        ? t('settings.emailRequired', { defaultValue: '请输入邮箱' })
        : EMAIL_PATTERN.test(trimmedEmail)
          ? null
          : t('settings.emailInvalid', { defaultValue: '邮箱格式不正确' })
    }
    setErrors(nextErrors)
    if (nextErrors.name || nextErrors.email) return

    setSubmitting(true)
    try {
      if (await onSubmit(group, { name: trimmedName, email: trimmedEmail })) onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>
          {t('settings.addMemberToGroup', {
            name: group.name,
            defaultValue: `向“${group.name}”添加成员`
          })}
        </DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-3.5">
        <FormField
          htmlFor="manual-author-name"
          label={t('settings.authorName', { defaultValue: 'Git 姓名' })}
          error={errors.name}
        >
          <Input
            id="manual-author-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              if (errors.name) setErrors((prev) => ({ ...prev, name: null }))
            }}
            placeholder={t('settings.authorNamePlaceholder', { defaultValue: '例如：yliu' })}
            autoFocus
            aria-invalid={Boolean(errors.name)}
          />
        </FormField>
        <FormField
          htmlFor="manual-author-email"
          label={t('settings.authorEmail', { defaultValue: 'Git 邮箱' })}
          error={errors.email}
        >
          <Input
            id="manual-author-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (errors.email) setErrors((prev) => ({ ...prev, email: null }))
            }}
            placeholder={t('settings.authorEmailPlaceholder', {
              defaultValue: '例如：user@example.com'
            })}
            aria-invalid={Boolean(errors.email)}
          />
        </FormField>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          {t('common.cancel', { defaultValue: '取消' })}
        </Button>
        <Button type="submit" disabled={submitting}>
          {t('common.add', { defaultValue: '添加' })}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ManualMemberDialog(props: ManualMemberDialogProps): React.JSX.Element {
  return (
    <Dialog open={Boolean(props.group)} onOpenChange={(next) => !next && props.onClose()}>
      <DialogContent aria-describedby={undefined}>
        {props.group && (
          <ManualMemberFormBody key={props.group.id} {...props} group={props.group} />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface DiscoverAuthorsDialogProps {
  group: AuthorGroup | null
  discoveredAuthors: AuthorIdentity[]
  loading: boolean
  onClose: () => void
  onConfirm: (group: AuthorGroup, selectedAuthors: AuthorIdentity[]) => Promise<void>
}

function DiscoverAuthorsBody(
  props: Omit<DiscoverAuthorsDialogProps, 'group'> & { group: AuthorGroup }
): React.JSX.Element {
  const { group, discoveredAuthors, loading, onClose, onConfirm } = props
  const { t } = useTranslation()
  const [keyword, setKeyword] = useState('')
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [submitting, setSubmitting] = useState(false)

  const trimmed = keyword.trim().toLowerCase()
  const filtered = trimmed
    ? discoveredAuthors.filter(
        (a) => a.name.toLowerCase().includes(trimmed) || a.email.toLowerCase().includes(trimmed)
      )
    : discoveredAuthors

  const toggleKey = (key: string): void => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleConfirm = async (): Promise<void> => {
    setSubmitting(true)
    try {
      await onConfirm(
        group,
        discoveredAuthors.filter((a) => selectedKeys.has(authorKey(a)))
      )
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>
          {t('settings.discoverAuthorsForGroup', {
            name: group.name,
            defaultValue: `从仓库为“${group.name}”提取成员`
          })}
        </DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            inputSize="sm"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={t('settings.searchAuthors', { defaultValue: '筛选作者姓名或邮箱……' })}
            className="pr-8 pl-8"
          />
          {keyword && (
            <button
              type="button"
              aria-label={t('common.close', { defaultValue: '关闭' })}
              onClick={() => setKeyword('')}
              className="absolute top-1/2 right-2 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <div className="max-h-72 overflow-auto rounded-lg border border-border bg-background p-1.5">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Spinner size="sm" />
            </div>
          ) : filtered.length === 0 ? (
            <Empty
              className="py-6"
              description={t('filterBar.noAuthors', { defaultValue: '当前范围暂无作者' })}
            />
          ) : (
            <div className="flex flex-col gap-0.5">
              {filtered.map((author) => {
                const key = authorKey(author)
                const isAdded = group.members.some((m) => sameAuthor(m, author))
                return (
                  <div
                    key={key}
                    onClick={() => !isAdded && toggleKey(key)}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-md px-2 py-1.5 transition-colors',
                      isAdded ? 'cursor-default opacity-65' : 'cursor-pointer hover:bg-accent'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Checkbox
                        checked={isAdded || selectedKeys.has(key)}
                        disabled={isAdded}
                        onClick={(e) => e.stopPropagation()}
                        onCheckedChange={() => !isAdded && toggleKey(key)}
                      />
                      <div className="truncate font-mono text-xs">
                        <span className="font-semibold text-foreground">{author.name}</span>{' '}
                        <span className="text-muted-foreground">&lt;{author.email}&gt;</span>
                      </div>
                    </div>
                    {isAdded && (
                      <Badge variant="secondary" className="text-[10px]">
                        {t('settings.alreadyAdded', { defaultValue: '已添加' })}
                      </Badge>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          {t('common.cancel', { defaultValue: '取消' })}
        </Button>
        <Button onClick={() => void handleConfirm()} disabled={loading || submitting}>
          {t('common.confirmAdd', { defaultValue: '添加选中成员' })}
        </Button>
      </DialogFooter>
    </div>
  )
}

export function DiscoverAuthorsDialog(props: DiscoverAuthorsDialogProps): React.JSX.Element {
  return (
    <Dialog open={Boolean(props.group)} onOpenChange={(next) => !next && props.onClose()}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-[540px]">
        {props.group && <DiscoverAuthorsBody key={props.group.id} {...props} group={props.group} />}
      </DialogContent>
    </Dialog>
  )
}
