import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Outlet,
  RouterProvider,
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useLocation,
  useNavigate,
  useParams
} from '@tanstack/react-router'
import { Alert, App, Button, Dropdown, Layout, Menu, Tag, Tooltip, Typography } from 'antd'
import type { MenuProps } from 'antd'
import {
  EyeOff,
  FileText,
  FolderGit2,
  LayoutGrid,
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
import { useTheme } from '@renderer/theme/context'
import { useWorkbench } from '@renderer/hooks/useWorkbench'
import { WelcomePage } from '@renderer/features/welcome/WelcomePage'
import { ThisWeekPage } from '@renderer/features/this-week/ThisWeekPage'
import { WeeklyReportPage } from '@renderer/features/weekly-report/WeeklyReportPage'
import { SettingsPage } from '@renderer/features/settings/SettingsPage'
import { EditRepoModal } from '@renderer/features/welcome/EditRepoModal'

const { Sider, Content } = Layout
const LAST_ROUTE_STORAGE_KEY = 'gitfeed-last-route'

function RootLayout(): React.JSX.Element {
  const { t } = useTranslation()
  const { isDark } = useTheme()
  const { modal } = App.useApp()
  const {
    state: workbench,
    error: workbenchError,
    addRepository,
    removeRepository,
    checkRepoStatus,
    adding
  } = useWorkbench()
  const location = useLocation()
  const navigate = useNavigate()

  const [editingRepoId, setEditingRepoId] = useState<string | null>(null)
  const restoredRouteRef = useRef(false)
  const versionQuery = useQuery({
    queryKey: ['app-version'],
    queryFn: () => window.api.getAppVersion(),
    staleTime: Infinity
  })

  const repositories = useMemo(() => workbench?.repositories ?? [], [workbench?.repositories])
  const editingRepo = editingRepoId
    ? (repositories.find((repo) => repo.id === editingRepoId) ?? null)
    : null

  // 根据当前路径自动推导高亮菜单项
  const decodedPathname = decodeURIComponent(location.pathname)
  const selectedMenuKey =
    decodedPathname === '/'
      ? 'welcome'
      : decodedPathname === '/weekly-report'
        ? 'weekly-report'
        : decodedPathname.startsWith('/project/')
          ? `repo-${decodedPathname.slice('/project/'.length)}`
          : decodedPathname === '/settings'
            ? 'settings'
            : ''

  // 启动时恢复上次停留的有效页面
  useEffect(() => {
    if (!workbench || restoredRouteRef.current) return
    restoredRouteRef.current = true
    if (decodedPathname !== '/') return

    try {
      const saved = localStorage.getItem(LAST_ROUTE_STORAGE_KEY)
      if (!saved || saved === '/') return
      if (saved === '/weekly-report' && repositories.length > 0) {
        void navigate({ to: '/weekly-report', replace: true })
        return
      }
      if (saved === '/settings') {
        void navigate({ to: '/settings', replace: true })
        return
      }
      if (saved.startsWith('/project/')) {
        const repoId = saved.slice('/project/'.length)
        if (repositories.some((repo) => repo.id === repoId)) {
          void navigate({ to: '/project/$repoId', params: { repoId }, replace: true })
        }
      }
    } catch {
      // Ignore storage read errors in restricted environments.
    }
  }, [decodedPathname, navigate, repositories, workbench])

  // 记录用户最近访问的有效页面
  useEffect(() => {
    if (!restoredRouteRef.current) return
    try {
      localStorage.setItem(LAST_ROUTE_STORAGE_KEY, decodedPathname)
    } catch {
      // Ignore storage write errors.
    }
  }, [decodedPathname])

  const handleRemoveRepo = (repo: RepositoryRecord): void => {
    modal.confirm({
      title: t('sidebar.removeConfirmTitle', {
        name: repo.name,
        defaultValue: `移除“${repo.name}”？`
      }),
      content: t('sidebar.removeConfirmContent', {
        defaultValue: '仅从 GitFeed 中移除，不会删除磁盘上的本地 Git 仓库。'
      }),
      okText: t('common.remove', { defaultValue: '移除' }),
      cancelText: t('common.cancel', { defaultValue: '取消' }),
      okButtonProps: { danger: true },
      onOk: () => {
        removeRepository(repo.id)
        const currentRepoId = decodedPathname.startsWith('/project/')
          ? decodedPathname.slice('/project/'.length)
          : ''
        if (currentRepoId === repo.id) {
          void navigate({ to: '/' })
        }
      }
    })
  }

  // 主导航项
  const topMenuItems: MenuProps['items'] = [
    {
      key: 'welcome',
      icon: <LayoutGrid size={16} />,
      label: t('nav.overview', { defaultValue: '项目概览' })
    },
    {
      key: 'weekly-report',
      icon: <FileText size={16} />,
      label: t('nav.weeklyReport', { defaultValue: '周报整理' })
    }
  ]

  // 本地工程列表项
  const repoMenuItems: MenuProps['items'] = repositories.map((repo) => ({
    key: `repo-${repo.id}`,
    icon: (
      <FolderGit2
        size={15}
        className={
          repo.status === 'available' ? 'text-[var(--ant-color-primary)]' : 'text-gray-400'
        }
      />
    ),
    label: (
      <div className="flex items-center justify-between group/repo w-full min-w-0 pr-0.5">
        <span
          className={`truncate flex-1 min-w-0 ${repo.enabledForReport ? '' : 'opacity-60'}`}
          title={repo.name}
        >
          {repo.name}
        </span>
        {!repo.enabledForReport && (
          <Tooltip title={t('sidebar.excludedFromReport', { defaultValue: '未参与周报' })}>
            <EyeOff
              size={12}
              className="shrink-0 ml-1 text-[var(--ant-color-text-quaternary)] group-hover/repo:hidden"
            />
          </Tooltip>
        )}
        <Dropdown
          menu={{
            items: [
              {
                key: 'recheck',
                icon: <RefreshCw size={14} />,
                label: t('settings.recheck', { defaultValue: '重新检测' }),
                onClick: (info) => {
                  info.domEvent.stopPropagation()
                  void checkRepoStatus(repo.id)
                }
              },
              {
                key: 'edit',
                icon: <Pencil size={14} />,
                label: t('common.edit', { defaultValue: '编辑项目' }),
                onClick: (info) => {
                  info.domEvent.stopPropagation()
                  setEditingRepoId(repo.id)
                }
              },
              {
                type: 'divider'
              },
              {
                key: 'remove',
                icon: <Trash2 size={14} />,
                danger: true,
                label: t('common.remove', { defaultValue: '移除项目' }),
                onClick: (info) => {
                  info.domEvent.stopPropagation()
                  handleRemoveRepo(repo)
                }
              }
            ]
          }}
          trigger={['click']}
        >
          <Button
            type="text"
            icon={<MoreHorizontal size={15} />}
            title={t('common.more', { defaultValue: '更多操作' })}
            onClick={(e) => e.stopPropagation()}
            className="opacity-0 group-hover/repo:opacity-100 transition-opacity !h-7 !w-7 p-0 shrink-0 ml-1"
          />
        </Dropdown>
      </div>
    )
  }))

  const settingsMenuItems: MenuProps['items'] = [
    {
      key: 'settings',
      icon: <Settings size={16} />,
      label: t('nav.settings', { defaultValue: '设置' })
    }
  ]

  return (
    <Layout className="h-screen w-screen overflow-hidden bg-[var(--ant-color-bg-layout)] flex flex-col">
      <Layout className="min-h-0 flex-1 flex-row overflow-hidden">
        {/* 经典左侧侧边栏 */}
        <Sider
          width={230}
          trigger={null}
          theme={isDark ? 'dark' : 'light'}
          style={{ background: 'var(--ant-color-bg-container)' }}
          className="relative z-20 !border-r !border-[var(--ant-color-border-secondary)] flex h-full shrink-0 flex-col justify-between select-none shadow-[2px_0_12px_rgba(0,0,0,0.06)] dark:shadow-[2px_0_12px_rgba(0,0,0,0.35)]"
        >
          <div className="flex h-full flex-col justify-between">
            {/* 顶部区域：主导航 + 本地工程列表 */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden pt-3">
              <div className="flex items-center gap-2 px-4 pb-4">
                <img
                  src={appIcon}
                  alt="GitFeed"
                  className="h-7 w-7 shrink-0 rounded-md shadow-xs"
                />
                <Typography.Text strong className="text-base tracking-tight">
                  GitFeed
                </Typography.Text>
                <Tooltip title={t('settings.appVersion', { defaultValue: '当前版本' })}>
                  <Tag bordered={false} color="blue" className="m-0 ml-auto font-mono text-[10px]">
                    v{versionQuery.data ?? '—'}
                  </Tag>
                </Tooltip>
              </div>
              {/* 主入口菜单（项目概览 / 全仓周报整理） */}
              <div className="px-2 pt-1">
                <Menu
                  mode="inline"
                  selectedKeys={[selectedMenuKey]}
                  items={topMenuItems}
                  onClick={({ key }) => {
                    if (key === 'welcome') void navigate({ to: '/' })
                    else if (key === 'weekly-report') void navigate({ to: '/weekly-report' })
                  }}
                  className="!border-r-0 font-medium"
                />
              </div>

              {/* 本地工程列表小标题 */}
              <div className="flex items-center justify-between px-4 pb-1 pt-5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ant-color-text-tertiary)]">
                  {t('sidebar.title', { defaultValue: '本地项目' })}
                </span>
                <Tooltip title={t('sidebar.addBtn', { defaultValue: '添加项目' })}>
                  <Button
                    type="text"
                    icon={<Plus size={15} />}
                    loading={adding}
                    disabled={Boolean(workbenchError)}
                    onClick={addRepository}
                    className="!h-7 !w-7 p-0 text-[var(--ant-color-text-tertiary)] hover:text-[var(--ant-color-primary)]"
                  />
                </Tooltip>
              </div>

              {/* 本地工程菜单 */}
              <div className="px-2">
                {repositories.length === 0 ? (
                  <div
                    className="cursor-pointer px-3 py-2 text-xs text-[var(--ant-color-text-quaternary)] transition-colors hover:text-[var(--ant-color-primary)]"
                    onClick={workbenchError ? undefined : addRepository}
                  >
                    {t('welcome.clickToAddRepo', { defaultValue: '+ 点击添加本地项目' })}
                  </div>
                ) : (
                  <Menu
                    mode="inline"
                    selectedKeys={[selectedMenuKey]}
                    items={repoMenuItems}
                    onClick={({ key }) => {
                      const repoId = String(key).replace('repo-', '')
                      void navigate({ to: '/project/$repoId', params: { repoId } })
                    }}
                    className="!border-r-0 font-medium"
                  />
                )}
              </div>
            </div>

            {/* 左下角设置入口 */}
            <div className="shrink-0 border-t border-[var(--ant-color-border-secondary)] p-2">
              <Menu
                mode="inline"
                selectedKeys={[selectedMenuKey === 'settings' ? 'settings' : '']}
                items={settingsMenuItems}
                onClick={() => void navigate({ to: '/settings' })}
                className="!border-r-0 font-medium"
              />
            </div>
          </div>
        </Sider>

        <Content className="min-w-0 h-full flex-1 overflow-hidden">
          {workbenchError ? (
            <Alert
              type="error"
              showIcon
              className="m-6"
              title={t('workbench.loadFailed', { defaultValue: '读取配置失败' })}
              description={workbenchError.message}
            />
          ) : (
            <Outlet />
          )}
        </Content>
      </Layout>

      {/* 本地工程编辑配置弹窗 */}
      <EditRepoModal
        open={Boolean(editingRepo)}
        onClose={() => setEditingRepoId(null)}
        repo={editingRepo}
      />
    </Layout>
  )
}

// 根路由
const rootRoute = createRootRoute({
  component: RootLayout
})

// 首页路由（项目概览）
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: function IndexComponent() {
    const navigate = useNavigate()
    return (
      <WelcomePage
        onSelectProject={(repoId) => void navigate({ to: '/project/$repoId', params: { repoId } })}
        onNavigateToWeeklyReport={() => void navigate({ to: '/weekly-report' })}
      />
    )
  }
})

// 单工程详情路由
const projectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/project/$repoId',
  component: function ProjectComponent() {
    const { repoId } = useParams({ from: '/project/$repoId' })
    return <ThisWeekPage key={repoId} selectedRepoId={repoId} />
  }
})

// 全仓周报汇总路由
const weeklyReportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/weekly-report',
  component: function WeeklyReportComponent() {
    const navigate = useNavigate()
    return <WeeklyReportPage onNavigateToThisWeek={() => void navigate({ to: '/' })} />
  }
})

// 设置路由
const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage
})

// 构建路由树并创建基于 HashHistory 的桌面路由实例
const routeTree = rootRoute.addChildren([
  indexRoute,
  projectRoute,
  weeklyReportRoute,
  settingsRoute
])

const hashHistory = createHashHistory()

const router = createRouter({
  routeTree,
  history: hashHistory
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

export function AppRouter(): React.JSX.Element {
  return <RouterProvider router={router} />
}
