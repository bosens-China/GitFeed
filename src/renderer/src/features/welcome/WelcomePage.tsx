import { useState } from 'react'
import {
  ArrowRight,
  FileText,
  FolderGit2,
  FolderPlus,
  GitBranch,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RefreshCw
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RepositoryStatus } from '@shared/models'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent } from '@renderer/components/ui/card'
import { Switch } from '@renderer/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { useWorkbench } from '@renderer/hooks/useWorkbench'
import { EditRepoModal } from './EditRepoModal'

interface WelcomePageProps {
  onSelectProject: (repoId: string) => void
  onNavigateToWeeklyReport: () => void
}

export function WelcomePage({
  onSelectProject,
  onNavigateToWeeklyReport
}: WelcomePageProps): React.JSX.Element {
  const { t } = useTranslation()
  const {
    state: workbench,
    addRepository,
    updateRepo,
    checkRepoStatus,
    checkingRepoId,
    adding
  } = useWorkbench()
  const [editingRepoId, setEditingRepoId] = useState<string | null>(null)

  const repositories = workbench?.repositories ?? []
  const editingRepo = editingRepoId
    ? (repositories.find((repo) => repo.id === editingRepoId) ?? null)
    : null

  const renderStatusBadge = (status?: RepositoryStatus, errorMsg?: string): React.JSX.Element => {
    switch (status) {
      case 'available':
        return (
          <Badge variant="success" className="shrink-0">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            {t('settings.statusAvailable', { defaultValue: '可用' })}
          </Badge>
        )
      case 'empty':
        return (
          <Badge variant="secondary" className="shrink-0">
            <span className="size-1.5 rounded-full bg-muted-foreground" />
            {t('settings.statusEmpty', { defaultValue: '空仓库' })}
          </Badge>
        )
      case 'missing':
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="destructive" className="shrink-0">
                <span className="size-1.5 rounded-full bg-destructive" />
                {t('settings.statusMissing', { defaultValue: '路径失效' })}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {errorMsg || t('errors.PATH_MISSING', { defaultValue: '路径不存在' })}
            </TooltipContent>
          </Tooltip>
        )
      case 'not_git':
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="destructive" className="shrink-0">
                <span className="size-1.5 rounded-full bg-destructive" />
                {t('settings.statusNotGit', { defaultValue: '非 Git' })}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {errorMsg || t('errors.NOT_GIT', { defaultValue: '非 Git 仓库' })}
            </TooltipContent>
          </Tooltip>
        )
      case 'error':
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="warning" className="shrink-0">
                <span className="size-1.5 rounded-full bg-amber-500" />
                {t('settings.statusError', { defaultValue: '异常' })}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {errorMsg || t('errors.GIT_ERROR', { defaultValue: '读取失败' })}
            </TooltipContent>
          </Tooltip>
        )
      default:
        return (
          <Badge variant="info" className="shrink-0">
            <span className="size-1.5 rounded-full bg-sky-500" />
            {t('settings.statusUnknown', { defaultValue: '已就绪' })}
          </Badge>
        )
    }
  }

  // 1. 无工程时的引导欢迎页
  if (repositories.length === 0) {
    const steps = [
      {
        num: 1,
        title: t('welcome.step1Title', { defaultValue: '添加本地 Git 仓库' }),
        desc: t('welcome.step1Desc', { defaultValue: '选择本地 Git 仓库目录，自动检测可用性。' })
      },
      {
        num: 2,
        title: t('welcome.step2Title', { defaultValue: '筛选提交记录' }),
        desc: t('welcome.step2Desc', {
          defaultValue: '按时间、作者、项目和分支筛选需要纳入周报的提交。'
        })
      },
      {
        num: 3,
        title: t('welcome.step3Title', { defaultValue: '一键导出周报' }),
        desc: t('welcome.step3Desc', {
          defaultValue: '支持按时间或按项目实时预览，一键复制 Markdown 周报。'
        })
      }
    ]

    return (
      <div className="flex h-full flex-col overflow-hidden bg-surface">
        <div className="relative z-10 flex min-h-[56px] shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-6 py-3">
          <div className="flex items-center gap-2.5">
            <LayoutGrid size={18} className="shrink-0 text-primary" />
            <span className="text-base font-semibold text-foreground">
              {t('nav.overview', { defaultValue: '项目概览' })}
            </span>
          </div>

          <Button size="sm" disabled={adding} onClick={() => void addRepository()}>
            {adding ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            {t('sidebar.addBtn', { defaultValue: '添加项目' })}
          </Button>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center overflow-auto p-6 md:p-12">
          <div className="flex max-w-xl flex-col items-center gap-6 text-center">
            <div className="flex size-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
              <FolderGit2 size={30} />
            </div>

            <div className="space-y-2">
              <h1 className="m-0 text-2xl font-semibold tracking-tight text-foreground">
                {t('welcome.title', { defaultValue: '欢迎使用 GitFeed' })}
              </h1>
              <p className="m-0 text-sm leading-relaxed text-muted-foreground md:text-base">
                {t('welcome.subtitle', {
                  defaultValue:
                    '本地优先的个人周报工具，跨项目聚合 Git 提交，按真实工作日生成 Markdown 周报。'
                })}
              </p>
            </div>

            <Button
              size="default"
              disabled={adding}
              onClick={() => void addRepository()}
              className="h-10 px-6 text-sm"
            >
              {adding ? <Loader2 size={16} className="animate-spin" /> : <FolderPlus size={16} />}
              {t('welcome.addFirstRepo', { defaultValue: '添加第一个本地项目' })}
            </Button>

            <div className="mt-4 grid w-full grid-cols-1 gap-3.5 text-left md:grid-cols-3">
              {steps.map((step) => (
                <Card key={step.num}>
                  <CardContent className="p-4">
                    <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-primary">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground tabular-nums">
                        {step.num}
                      </span>
                      <span>{step.title}</span>
                    </div>
                    <p className="m-0 text-xs leading-relaxed text-muted-foreground">{step.desc}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // 2. 已有工程时的项目选择引导工作台
  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface">
      <div className="relative z-10 flex min-h-[56px] shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-6 py-3">
        <div className="flex items-center gap-2.5">
          <LayoutGrid size={18} className="shrink-0 text-primary" />
          <span className="text-base font-semibold text-foreground">
            {t('nav.overview', { defaultValue: '项目概览' })}
          </span>
          <Badge variant="default" className="font-mono tabular-nums">
            {t('stats.repoCountLabel', {
              count: repositories.length,
              defaultValue: `${repositories.length} 个项目`
            })}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={onNavigateToWeeklyReport}>
            <FileText size={14} />
            {t('nav.weeklyReport', { defaultValue: '周报整理' })}
          </Button>
          <Button size="sm" disabled={adding} onClick={() => void addRepository()}>
            {adding ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            {t('sidebar.addBtn', { defaultValue: '添加项目' })}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-6 md:p-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-5">
          <p className="m-0 text-xs text-muted-foreground">
            {t('welcome.projectsSubtitle', {
              defaultValue: '点击任意项目查看提交分析，或直接进入周报整理。'
            })}
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {repositories.map((repo) => {
              const isChecking = checkingRepoId === repo.id
              return (
                <Card
                  key={repo.id}
                  onClick={() => onSelectProject(repo.id)}
                  className="group flex h-full cursor-pointer flex-col justify-between p-4 transition-all hover:border-primary/60 hover:shadow-sm"
                >
                  <div>
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <FolderGit2 size={16} className="shrink-0 text-primary" />
                        <span className="truncate text-sm font-semibold text-foreground">
                          {repo.name}
                        </span>
                      </div>
                      {renderStatusBadge(repo.status, repo.errorMessage)}
                    </div>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <p className="mb-3 truncate font-mono text-[11px] text-muted-foreground">
                          {repo.path}
                        </p>
                      </TooltipTrigger>
                      <TooltipContent>{repo.path}</TooltipContent>
                    </Tooltip>

                    <div className="mb-3 flex items-center gap-2">
                      <Badge variant="secondary" className="max-w-full font-mono text-[11px]">
                        <GitBranch size={12} className="shrink-0" />
                        <span className="truncate">
                          {repo.selectedBranches?.length
                            ? repo.selectedBranches.join(', ')
                            : t('filterBar.defaultBranch', { defaultValue: '默认分支' })}
                        </span>
                      </Badge>
                    </div>
                  </div>

                  <div
                    className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className="flex cursor-pointer items-center gap-2 text-muted-foreground">
                      <Switch
                        checked={repo.enabledForReport}
                        onCheckedChange={(checked) =>
                          void updateRepo(repo.id, { enabledForReport: checked })
                        }
                      />
                      <span>{t('settings.participateReport', { defaultValue: '参与周报' })}</span>
                    </label>

                    <div className="flex items-center gap-0.5">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={isChecking}
                            aria-label={t('settings.recheck', { defaultValue: '重新检测' })}
                            onClick={() => void checkRepoStatus(repo.id)}
                          >
                            <RefreshCw size={14} className={isChecking ? 'animate-spin' : ''} />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {t('settings.recheck', { defaultValue: '重新检测' })}
                        </TooltipContent>
                      </Tooltip>

                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t('common.edit', { defaultValue: '编辑项目' })}
                            onClick={() => setEditingRepoId(repo.id)}
                          >
                            <Pencil size={14} />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {t('common.edit', { defaultValue: '编辑项目' })}
                        </TooltipContent>
                      </Tooltip>

                      <Button
                        variant="ghost"
                        size="sm"
                        className="px-2 text-primary hover:text-primary"
                        onClick={() => onSelectProject(repo.id)}
                      >
                        <span>{t('welcome.enterProject', { defaultValue: '进入分析' })}</span>
                        <ArrowRight
                          size={14}
                          className="transition-transform group-hover:translate-x-0.5"
                        />
                      </Button>
                    </div>
                  </div>
                </Card>
              )
            })}

            <button
              type="button"
              disabled={adding}
              onClick={() => void addRepository()}
              className="flex h-full min-h-[164px] cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border bg-card/70 p-6 text-center transition-colors hover:border-primary/60 hover:bg-accent/50 disabled:pointer-events-none disabled:opacity-50"
            >
              {adding ? (
                <Loader2 size={22} className="animate-spin text-primary" />
              ) : (
                <Plus size={22} className="text-muted-foreground" />
              )}
              <span className="text-sm font-medium text-muted-foreground">
                {t('welcome.addMoreProjects', { defaultValue: '添加更多本地项目' })}
              </span>
            </button>
          </div>
        </div>
      </div>

      <EditRepoModal
        open={Boolean(editingRepo)}
        onClose={() => setEditingRepoId(null)}
        repo={editingRepo}
      />
    </div>
  )
}
