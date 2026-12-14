import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  CheckCircle2,
  ExternalLink,
  GitFork,
  Info,
  RefreshCw,
  Terminal,
  XCircle
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import appIcon from '@renderer/assets/icon.svg'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card'
import { cn } from '@renderer/components/ui/utils'
import { useGitStatus } from '@renderer/hooks/useWorkbench'
import type { UpdateCheckResult } from '@shared/update'

const GITHUB_PROJECT_URL = 'https://github.com/bosens-China/GitFeed'

export function AboutAndDiagnosticsCard(): React.JSX.Element {
  const { t } = useTranslation()
  const { status: gitStatus, isLoading: gitLoading, refetchStatus } = useGitStatus()
  const versionQuery = useQuery({
    queryKey: ['app-version'],
    queryFn: () => window.api.getAppVersion(),
    staleTime: Infinity
  })

  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false)
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)

  const handleCheckForUpdates = async (): Promise<void> => {
    setIsCheckingUpdate(true)
    try {
      const result = await window.api.checkForUpdates()
      setUpdateResult(result)
      if (result.status === 'update-available') {
        toast.info(t('settings.updateAvailable', { version: result.latestVersion }))
      } else if (result.status === 'up-to-date') {
        toast.success(t('settings.upToDate', { version: result.currentVersion }))
      } else {
        toast.info(t('settings.updateUnavailable'))
      }
    } catch {
      toast.error(t('settings.updateCheckFailed'))
    } finally {
      setIsCheckingUpdate(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 1. GitFeed 软件版本与发布信息卡片 */}
      <Card>
        <CardHeader className="border-b border-border">
          <CardTitle className="flex items-center gap-2">
            <Info className="size-4 shrink-0 text-primary" />
            <span>{t('settings.aboutAndDiagnostics', { defaultValue: '关于 GitFeed' })}</span>
          </CardTitle>
        </CardHeader>

        <CardContent className="pt-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5">
                <img
                  src={appIcon}
                  alt="GitFeed"
                  className="size-12 shrink-0 rounded-xl shadow-xs select-none"
                />
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <h2 className="m-0 text-base font-semibold tracking-tight text-foreground">
                      GitFeed
                    </h2>
                    <Badge variant="default" className="font-mono text-xs">
                      v{versionQuery.data ?? '—'}
                    </Badge>
                  </div>
                  <p className="m-0 mt-0.5 text-xs text-muted-foreground">
                    {t('settings.appSubtitle', {
                      defaultValue: '本地优先的跨项目 Git 周报与提交整理工具'
                    })}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" asChild>
                  <a href={GITHUB_PROJECT_URL} target="_blank" rel="noreferrer">
                    <GitFork className="size-3.5" />
                    <span>{t('settings.openGitHub', { defaultValue: '打开 GitHub' })}</span>
                  </a>
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  disabled={isCheckingUpdate}
                  onClick={() => void handleCheckForUpdates()}
                >
                  <RefreshCw className={cn('size-3.5', isCheckingUpdate && 'animate-spin')} />
                  <span>{t('settings.checkForUpdates', { defaultValue: '检查更新' })}</span>
                </Button>
              </div>
            </div>

            {updateResult?.status === 'update-available' && (
              <Alert variant="info">
                <Info />
                <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                  <AlertTitle>
                    {t('settings.updateAvailable', { version: updateResult.latestVersion })}
                  </AlertTitle>
                  <Button variant="link" size="xs" asChild className="h-auto p-0">
                    <a href={updateResult.releaseUrl} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-3.5" />
                      <span>{t('settings.viewRelease', { defaultValue: '查看发布说明' })}</span>
                    </a>
                  </Button>
                </div>
              </Alert>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 2. 系统本地 Git 运行环境诊断卡片 */}
      <Card>
        <CardHeader className="border-b border-border">
          <CardTitle className="flex items-center gap-2">
            <Terminal className="size-4 shrink-0 text-primary" />
            <span>{t('settings.environmentTitle', { defaultValue: '系统 Git 环境诊断' })}</span>
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            disabled={gitLoading}
            onClick={() => void refetchStatus()}
          >
            <RefreshCw className={cn('size-3.5', gitLoading && 'animate-spin')} />
            <span>{t('settings.recheck', { defaultValue: '重新检测' })}</span>
          </Button>
        </CardHeader>

        <CardContent className="pt-4">
          {gitStatus?.ok ? (
            <Alert variant="success">
              <CheckCircle2 />
              <div className="min-w-0 flex-1">
                <AlertTitle className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">
                    {t('settings.gitAvailable', { defaultValue: '本地 Git 环境就绪' })}
                  </span>
                  <Badge variant="success" className="font-mono text-[11px]">
                    {gitStatus.version}
                  </Badge>
                </AlertTitle>
                <AlertDescription>
                  {t('settings.gitDescOk', {
                    defaultValue: 'Git 命令可正常调用，只读分析与提交检索功能运行正常。'
                  })}
                </AlertDescription>
              </div>
            </Alert>
          ) : (
            <Alert variant="destructive">
              <XCircle />
              <div className="min-w-0 flex-1">
                <AlertTitle className="text-sm font-semibold">
                  {t('errors.NO_GIT_BINARY', { defaultValue: '未检测到系统 Git' })}
                </AlertTitle>
                <AlertDescription>
                  {gitStatus?.error ||
                    t('settings.gitNotFoundDesc', {
                      defaultValue:
                        'GitFeed 依赖系统环境中的 Git 命令，仅检测是否可用，不负责安装、升级或配置 Git。'
                    })}
                </AlertDescription>
              </div>
            </Alert>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
