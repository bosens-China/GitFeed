import { useState } from 'react'
import { Badge, Button, Card, Col, Row, Space, Switch, Tag, Tooltip, Typography } from 'antd'
import {
  ArrowRight,
  FileText,
  FolderGit2,
  FolderPlus,
  GitBranch,
  LayoutGrid,
  Pencil,
  Plus,
  RefreshCw
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RepositoryStatus } from '@shared/models'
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
          <Badge status="success" text={t('settings.statusAvailable', { defaultValue: '可用' })} />
        )
      case 'empty':
        return (
          <Badge status="default" text={t('settings.statusEmpty', { defaultValue: '空仓库' })} />
        )
      case 'missing':
        return (
          <Tooltip title={errorMsg || t('errors.PATH_MISSING', { defaultValue: '路径不存在' })}>
            <Badge
              status="error"
              text={t('settings.statusMissing', { defaultValue: '路径失效' })}
            />
          </Tooltip>
        )
      case 'not_git':
        return (
          <Tooltip title={errorMsg || t('errors.NOT_GIT', { defaultValue: '非 Git 仓库' })}>
            <Badge status="error" text={t('settings.statusNotGit', { defaultValue: '非 Git' })} />
          </Tooltip>
        )
      case 'error':
        return (
          <Tooltip title={errorMsg || t('errors.GIT_ERROR', { defaultValue: '读取失败' })}>
            <Badge status="warning" text={t('settings.statusError', { defaultValue: '异常' })} />
          </Tooltip>
        )
      default:
        return (
          <Badge
            status="processing"
            text={t('settings.statusUnknown', { defaultValue: '已就绪' })}
          />
        )
    }
  }

  // 1. 无工程时的引导欢迎页
  if (repositories.length === 0) {
    return (
      <div className="flex h-full flex-col overflow-hidden bg-[var(--ant-color-bg-layout)]">
        {/* 顶部统一 Header */}
        <div className="relative z-10 flex min-h-[60px] shrink-0 items-center justify-between gap-4 border-b border-[var(--ant-color-border-secondary)] bg-[var(--ant-color-bg-container)] px-6 py-3.5 shadow-[0_2px_8px_rgba(0,0,0,0.05)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.3)]">
          <div className="flex items-center gap-2.5">
            <LayoutGrid size={18} className="text-[var(--ant-color-primary)] shrink-0" />
            <span className="text-base font-semibold text-[var(--ant-color-text)]">
              {t('nav.overview', { defaultValue: '项目概览' })}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="primary"
              icon={<Plus size={14} />}
              loading={adding}
              onClick={addRepository}
            >
              {t('sidebar.addBtn', { defaultValue: '添加项目' })}
            </Button>
          </div>
        </div>

        {/* 欢迎引导空状态 */}
        <div className="flex flex-1 flex-col items-center justify-center p-6 md:p-12 overflow-auto">
          <div className="max-w-xl text-center flex flex-col items-center gap-6">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--ant-color-primary)] text-white shadow-md">
              <FolderGit2 size={32} />
            </div>

            <div>
              <Typography.Title level={2} className="!mb-2">
                {t('welcome.title', { defaultValue: '欢迎使用 GitFeed' })}
              </Typography.Title>
              <Typography.Paragraph className="text-[var(--ant-color-text-secondary)] text-sm md:text-base leading-relaxed">
                {t('welcome.subtitle', {
                  defaultValue:
                    '本地优先的个人周报工具，跨项目聚合 Git 提交，按真实工作日生成 Markdown 周报。'
                })}
              </Typography.Paragraph>
            </div>

            <Button
              type="primary"
              size="large"
              icon={<FolderPlus size={18} />}
              loading={adding}
              onClick={addRepository}
              className="h-11 px-8 text-base shadow-xs"
            >
              {t('welcome.addFirstRepo', { defaultValue: '添加第一个本地项目' })}
            </Button>

            {/* 3步核心流程说明卡片 */}
            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4 w-full text-left">
              <Card
                size="small"
                variant="outlined"
                className="shadow-xs bg-[var(--ant-color-bg-container)]"
              >
                <div className="flex items-center gap-2 mb-1.5 font-semibold text-xs text-[var(--ant-color-primary)]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--ant-color-primary)] text-white text-[11px]">
                    1
                  </span>
                  <span>{t('welcome.step1Title', { defaultValue: '添加本地 Git 仓库' })}</span>
                </div>
                <p className="text-xs text-[var(--ant-color-text-secondary)] m-0">
                  {t('welcome.step1Desc', {
                    defaultValue: '选择本地 Git 仓库目录，自动检测可用性。'
                  })}
                </p>
              </Card>

              <Card
                size="small"
                variant="outlined"
                className="shadow-xs bg-[var(--ant-color-bg-container)]"
              >
                <div className="flex items-center gap-2 mb-1.5 font-semibold text-xs text-[var(--ant-color-primary)]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--ant-color-primary)] text-white text-[11px]">
                    2
                  </span>
                  <span>{t('welcome.step2Title', { defaultValue: '筛选提交记录' })}</span>
                </div>
                <p className="text-xs text-[var(--ant-color-text-secondary)] m-0">
                  {t('welcome.step2Desc', {
                    defaultValue: '按时间、作者、项目和分支筛选需要纳入周报的提交。'
                  })}
                </p>
              </Card>

              <Card
                size="small"
                variant="outlined"
                className="shadow-xs bg-[var(--ant-color-bg-container)]"
              >
                <div className="flex items-center gap-2 mb-1.5 font-semibold text-xs text-[var(--ant-color-primary)]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--ant-color-primary)] text-white text-[11px]">
                    3
                  </span>
                  <span>{t('welcome.step3Title', { defaultValue: '一键导出周报' })}</span>
                </div>
                <p className="text-xs text-[var(--ant-color-text-secondary)] m-0">
                  {t('welcome.step3Desc', {
                    defaultValue: '支持按时间或按项目实时预览，一键复制 Markdown 周报。'
                  })}
                </p>
              </Card>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // 2. 已有工程时的项目选择引导工作台
  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--ant-color-bg-layout)]">
      {/* 顶部统一 Header */}
      <div className="relative z-10 flex min-h-[60px] shrink-0 items-center justify-between gap-4 border-b border-[var(--ant-color-border-secondary)] bg-[var(--ant-color-bg-container)] px-6 py-3.5 shadow-[0_2px_8px_rgba(0,0,0,0.05)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.3)]">
        <div className="flex items-center gap-2.5">
          <LayoutGrid size={18} className="text-[var(--ant-color-primary)] shrink-0" />
          <span className="text-base font-semibold text-[var(--ant-color-text)]">
            {t('nav.overview', { defaultValue: '项目概览' })}
          </span>
          <Tag color="blue" bordered={false} className="m-0 font-mono text-xs">
            {t('stats.repoCountLabel', {
              count: repositories.length,
              defaultValue: `${repositories.length} 个项目`
            })}
          </Tag>
        </div>

        <div className="flex items-center gap-2">
          <Button icon={<FileText size={14} />} onClick={onNavigateToWeeklyReport}>
            {t('nav.weeklyReport', { defaultValue: '周报整理' })}
          </Button>
          <Button type="primary" icon={<Plus size={14} />} loading={adding} onClick={addRepository}>
            {t('sidebar.addBtn', { defaultValue: '添加项目' })}
          </Button>
        </div>
      </div>

      {/* 主体卡片区 */}
      <div className="min-h-0 flex-1 overflow-auto p-6 md:p-8">
        <div className="mx-auto max-w-5xl flex flex-col gap-5">
          <div className="text-xs text-[var(--ant-color-text-secondary)]">
            {t('welcome.projectsSubtitle', {
              defaultValue: '点击任意项目查看提交分析，或直接进入周报整理。'
            })}
          </div>

          {/* 项目卡片列表 */}
          <Row gutter={[16, 16]}>
            {repositories.map((repo) => (
              <Col xs={24} sm={12} lg={8} key={repo.id}>
                <Card
                  hoverable
                  variant="outlined"
                  className="group flex h-full flex-col justify-between shadow-xs bg-[var(--ant-color-bg-container)] transition-all hover:border-[var(--ant-color-primary)]"
                  onClick={() => onSelectProject(repo.id)}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FolderGit2
                          size={18}
                          className="text-[var(--ant-color-primary)] shrink-0"
                        />
                        <span className="font-semibold text-sm text-[var(--ant-color-text)] truncate">
                          {repo.name}
                        </span>
                      </div>
                      {renderStatusBadge(repo.status, repo.errorMessage)}
                    </div>

                    <Tooltip title={repo.path}>
                      <p className="font-mono text-[11px] text-[var(--ant-color-text-tertiary)] truncate mb-3">
                        {repo.path}
                      </p>
                    </Tooltip>

                    <div className="flex items-center gap-2 mb-3">
                      <Tag className="m-0 flex items-center gap-1 font-mono text-xs">
                        <GitBranch size={12} />
                        {repo.selectedBranches?.length
                          ? repo.selectedBranches.join(', ')
                          : t('filterBar.defaultBranch', { defaultValue: '默认分支' })}
                      </Tag>
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between border-t border-[var(--ant-color-border-secondary)] pt-3 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Space size={6}>
                      <span className="text-[var(--ant-color-text-secondary)]">
                        {t('settings.participateReport', { defaultValue: '参与周报' })}
                      </span>
                      <Switch
                        size="small"
                        checked={repo.enabledForReport}
                        onChange={(checked) =>
                          void updateRepo(repo.id, { enabledForReport: checked })
                        }
                      />
                    </Space>

                    <Space size={4}>
                      <Tooltip title={t('settings.recheck', { defaultValue: '重新检测' })}>
                        <Button
                          type="text"
                          icon={
                            <RefreshCw
                              size={14}
                              className={checkingRepoId === repo.id ? 'animate-spin' : ''}
                            />
                          }
                          loading={checkingRepoId === repo.id}
                          onClick={() => void checkRepoStatus(repo.id)}
                        />
                      </Tooltip>
                      <Tooltip title={t('common.edit', { defaultValue: '编辑项目' })}>
                        <Button
                          type="text"
                          icon={<Pencil size={14} />}
                          onClick={() => setEditingRepoId(repo.id)}
                        />
                      </Tooltip>
                      <div
                        className="ml-1 flex items-center gap-1 font-medium text-[var(--ant-color-primary)] opacity-80 group-hover:opacity-100 cursor-pointer"
                        onClick={() => onSelectProject(repo.id)}
                      >
                        <span>{t('welcome.enterProject', { defaultValue: '进入分析' })}</span>
                        <ArrowRight
                          size={14}
                          className="transition-transform group-hover:translate-x-0.5"
                        />
                      </div>
                    </Space>
                  </div>
                </Card>
              </Col>
            ))}

            {/* 添加更多工程卡片 */}
            <Col xs={24} sm={12} lg={8}>
              <div
                onClick={addRepository}
                className="flex h-full min-h-[160px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[var(--ant-color-border-secondary)] bg-[var(--ant-color-bg-container)] p-6 text-center transition-colors hover:border-[var(--ant-color-primary)] hover:bg-[var(--ant-color-fill-quaternary)]"
              >
                <Plus size={24} className="text-[var(--ant-color-text-tertiary)] mb-2" />
                <span className="text-sm font-medium text-[var(--ant-color-text-secondary)]">
                  {t('welcome.addMoreProjects', { defaultValue: '添加更多本地项目' })}
                </span>
              </div>
            </Col>
          </Row>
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
