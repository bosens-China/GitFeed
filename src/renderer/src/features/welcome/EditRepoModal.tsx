import { useMemo, useState, type FormEvent } from 'react'
import { Info, Loader2, Save } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { RepositoryRecord } from '@shared/models'
import { ClosingMultiSelect } from '@renderer/components/ClosingMultiSelect'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import { Switch } from '@renderer/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { useWorkbench } from '@renderer/hooks/useWorkbench'

interface EditRepoModalProps {
  open: boolean
  onClose: () => void
  repo: RepositoryRecord | null
}

function EditRepoForm({
  repo,
  onClose
}: {
  repo: RepositoryRecord
  onClose: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const { updateRepo } = useWorkbench()
  const [name, setName] = useState(repo.name)
  const [enabledForReport, setEnabledForReport] = useState(repo.enabledForReport)
  const [selectedBranches, setSelectedBranches] = useState<string[]>(repo.selectedBranches ?? [])
  const [nameError, setNameError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const branchOptions = useMemo(
    () =>
      Array.from(
        new Set([...(repo.availableBranches ?? []), ...(repo.selectedBranches ?? [])])
      ).map((branch) => ({ label: branch, value: branch })),
    [repo.availableBranches, repo.selectedBranches]
  )

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setNameError(t('settings.repoNameRequired', { defaultValue: '请输入项目名称' }))
      return
    }
    setSaving(true)
    try {
      await updateRepo(repo.id, {
        name: trimmed,
        enabledForReport,
        selectedBranches
      })
      toast.success(t('settings.updateSuccess', { defaultValue: '项目配置已更新' }))
      onClose()
    } catch {
      toast.error(t('workbench.loadFailed', { defaultValue: '更新项目配置失败' }))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="edit-repo-name" className="text-xs font-medium text-foreground">
          {t('settings.repoName', { defaultValue: '项目名称' })}
          <span className="ml-0.5 text-destructive">*</span>
        </label>
        <Input
          id="edit-repo-name"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            if (nameError) setNameError(null)
          }}
          placeholder={t('settings.repoName', { defaultValue: '项目名称' })}
          aria-invalid={Boolean(nameError)}
        />
        {nameError ? <p className="m-0 text-xs text-destructive">{nameError}</p> : null}
      </div>

      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2.5">
        <label htmlFor="edit-repo-enabled" className="text-xs font-medium text-foreground">
          {t('settings.participateReport', { defaultValue: '参与周报' })}
        </label>
        <Switch
          id="edit-repo-enabled"
          checked={enabledForReport}
          onCheckedChange={setEnabledForReport}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-foreground">
            {t('settings.branchesTracked', { defaultValue: '分析分支' })}
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={t('settings.branchesTooltip', {
                  defaultValue: '选择需要统计和分析的本地分支，留空时使用默认分支'
                })}
                className="inline-flex cursor-pointer items-center text-muted-foreground hover:text-foreground"
              >
                <Info size={13} />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              {t('settings.branchesTooltip', {
                defaultValue: '选择需要统计和分析的本地分支，留空时使用默认分支'
              })}
            </TooltipContent>
          </Tooltip>
        </div>
        <ClosingMultiSelect
          value={selectedBranches}
          onChange={setSelectedBranches}
          options={branchOptions}
          placeholder={t('settings.branchesPlaceholder', { defaultValue: '默认分支' })}
          className="w-full"
          aria-label={t('settings.branchesTracked', { defaultValue: '分析分支' })}
        />
      </div>

      <DialogFooter className="pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          {t('common.cancel', { defaultValue: '取消' })}
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          {t('common.confirm', { defaultValue: '保存' })}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function EditRepoModal({ open, onClose, repo }: EditRepoModalProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {t('settings.editRepoTitle', {
              name: repo?.name,
              defaultValue: `编辑项目：${repo?.name || ''}`
            })}
          </DialogTitle>
        </DialogHeader>

        {open && repo ? <EditRepoForm key={repo.id} repo={repo} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  )
}
