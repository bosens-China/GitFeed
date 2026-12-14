import { useState } from 'react'
import {
  EyeOff,
  FileText,
  FolderGit2,
  LayoutGrid,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  Trash2
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RepositoryRecord } from '@shared/models'
import appIcon from '@renderer/assets/icon.svg'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@renderer/components/ui/alert-dialog'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { cn } from '@renderer/components/ui/utils'

interface AppSidebarProps {
  version?: string
  selectedMenuKey: string
  repositories: RepositoryRecord[]
  adding: boolean
  disabledAdd: boolean
  onNavigateOverview: () => void
  onNavigateWeeklyReport: () => void
  onNavigateProject: (repoId: string) => void
  onNavigateSettings: () => void
  onAddRepository: () => void
  onCheckRepoStatus: (repoId: string) => void
  onEditRepo: (repoId: string) => void
  onConfirmRemoveRepo: (repo: RepositoryRecord) => void
}

function repoStatusDotClass(status: RepositoryRecord['status']): string {
  if (status === 'available') return 'bg-emerald-500'
  if (status === 'empty') return 'bg-muted-foreground/50'
  if (status === 'missing' || status === 'not_git') return 'bg-rose-500'
  return 'bg-amber-500'
}

export function AppSidebar({
  version,
  selectedMenuKey,
  repositories,
  adding,
  disabledAdd,
  onNavigateOverview,
  onNavigateWeeklyReport,
  onNavigateProject,
  onNavigateSettings,
  onAddRepository,
  onCheckRepoStatus,
  onEditRepo,
  onConfirmRemoveRepo
}: AppSidebarProps): React.JSX.Element {
  const { t } = useTranslation()
  const [pendingRemoveRepo, setPendingRemoveRepo] = useState<RepositoryRecord | null>(null)

  const navItemClass = (active: boolean): string =>
    cn(
      'flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
      active
        ? 'bg-accent font-medium text-foreground shadow-2xs'
        : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
    )

  return (
    <>
      <aside className="relative z-20 flex h-full w-[232px] shrink-0 flex-col justify-between border-r border-border bg-sidebar select-none">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden pt-3">
          {/* Brand Header */}
          <div className="flex items-center gap-2 px-3.5 pb-4">
            <img src={appIcon} alt="GitFeed" className="size-7 shrink-0 rounded-md shadow-2xs" />
            <span className="text-sm font-semibold tracking-tight text-foreground">GitFeed</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge variant="default" className="ml-auto px-1.5 py-0 font-mono text-[10px]">
                  v{version ?? '—'}
                </Badge>
              </TooltipTrigger>
              <TooltipContent>
                {t('settings.appVersion', { defaultValue: '当前版本' })}
              </TooltipContent>
            </Tooltip>
          </div>

          {/* Primary Navigation */}
          <nav className="flex flex-col gap-0.5 px-2" aria-label="Main navigation">
            <button
              type="button"
              onClick={onNavigateOverview}
              className={navItemClass(selectedMenuKey === 'welcome')}
            >
              <LayoutGrid className="size-4 shrink-0" />
              <span className="truncate">{t('nav.overview', { defaultValue: '项目概览' })}</span>
            </button>
            <button
              type="button"
              onClick={onNavigateWeeklyReport}
              className={navItemClass(selectedMenuKey === 'weekly-report')}
            >
              <FileText className="size-4 shrink-0" />
              <span className="truncate">
                {t('nav.weeklyReport', { defaultValue: '周报整理' })}
              </span>
            </button>
          </nav>

          {/* Local Projects Header */}
          <div className="flex items-center justify-between px-3.5 pt-5 pb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t('sidebar.title', { defaultValue: '本地项目' })}
            </span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="size-7 text-muted-foreground hover:text-primary"
                  aria-label={t('sidebar.addBtn', { defaultValue: '添加项目' })}
                  disabled={disabledAdd || adding}
                  onClick={onAddRepository}
                >
                  {adding ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Plus className="size-4" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('sidebar.addBtn', { defaultValue: '添加项目' })}</TooltipContent>
            </Tooltip>
          </div>

          {/* Local Projects List */}
          <div className="flex flex-col gap-0.5 px-2 pb-3">
            {repositories.length === 0 ? (
              <button
                type="button"
                disabled={disabledAdd}
                onClick={onAddRepository}
                className="cursor-pointer rounded-md px-2.5 py-2 text-left text-xs text-muted-foreground/80 transition-colors hover:bg-accent/50 hover:text-primary disabled:pointer-events-none disabled:opacity-50"
              >
                {t('welcome.clickToAddRepo', { defaultValue: '+ 点击添加本地项目' })}
              </button>
            ) : (
              repositories.map((repo) => {
                const active = selectedMenuKey === `repo-${repo.id}`
                return (
                  <div
                    key={repo.id}
                    className={cn(
                      'group/repo flex h-8 items-center gap-1 rounded-md pr-1 transition-colors',
                      active
                        ? 'bg-accent text-foreground shadow-2xs'
                        : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onNavigateProject(repo.id)}
                      className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 pl-2.5 text-left text-xs outline-none"
                    >
                      <span className="relative flex shrink-0 items-center justify-center">
                        <FolderGit2
                          className={cn(
                            'size-3.5',
                            repo.status === 'available' ? 'text-primary' : 'text-muted-foreground'
                          )}
                        />
                        <span
                          aria-hidden="true"
                          className={cn(
                            'absolute -right-0.5 -bottom-0.5 size-1.5 rounded-full ring-1 ring-sidebar',
                            repoStatusDotClass(repo.status)
                          )}
                        />
                      </span>
                      <span
                        className={cn(
                          'min-w-0 flex-1 truncate',
                          active && 'font-medium',
                          !repo.enabledForReport && 'opacity-60'
                        )}
                        title={repo.name}
                      >
                        {repo.name}
                      </span>
                    </button>

                    {!repo.enabledForReport && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex shrink-0 text-muted-foreground/70 group-hover/repo:hidden">
                            <EyeOff className="size-3" />
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          {t('sidebar.excludedFromReport', { defaultValue: '未参与周报' })}
                        </TooltipContent>
                      </Tooltip>
                    )}

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('common.more', { defaultValue: '更多操作' })}
                          onClick={(e) => e.stopPropagation()}
                          className="size-6 shrink-0 opacity-0 transition-opacity group-hover/repo:opacity-100 data-[state=open]:opacity-100"
                        >
                          <MoreHorizontal className="size-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => onCheckRepoStatus(repo.id)}>
                          <RefreshCw />
                          {t('settings.recheck', { defaultValue: '重新检测' })}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onEditRepo(repo.id)}>
                          <Pencil />
                          {t('common.edit', { defaultValue: '编辑项目' })}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => setPendingRemoveRepo(repo)}
                        >
                          <Trash2 />
                          {t('common.remove', { defaultValue: '移除项目' })}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Bottom Settings Entry */}
        <div className="shrink-0 border-t border-border p-2">
          <button
            type="button"
            onClick={onNavigateSettings}
            className={navItemClass(selectedMenuKey === 'settings')}
          >
            <Settings className="size-4 shrink-0" />
            <span className="truncate">{t('nav.settings', { defaultValue: '设置' })}</span>
          </button>
        </div>
      </aside>

      {/* Remove Repository Confirmation Dialog */}
      <AlertDialog
        open={Boolean(pendingRemoveRepo)}
        onOpenChange={(open) => {
          if (!open) setPendingRemoveRepo(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('sidebar.removeConfirmTitle', {
                name: pendingRemoveRepo?.name ?? '',
                defaultValue: `移除“${pendingRemoveRepo?.name ?? ''}”？`
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('sidebar.removeConfirmContent', {
                defaultValue: '仅从 GitFeed 中移除，不会删除磁盘上的本地 Git 仓库。'
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel', { defaultValue: '取消' })}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (pendingRemoveRepo) {
                  onConfirmRemoveRepo(pendingRemoveRepo)
                  setPendingRemoveRepo(null)
                }
              }}
            >
              {t('common.remove', { defaultValue: '移除' })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
