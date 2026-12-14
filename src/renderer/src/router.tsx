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
import { AlertCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RepositoryRecord } from '@shared/models'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import { useWorkbench } from '@renderer/hooks/useWorkbench'
import { WelcomePage } from '@renderer/features/welcome/WelcomePage'
import { ThisWeekPage } from '@renderer/features/this-week/ThisWeekPage'
import { WeeklyReportPage } from '@renderer/features/weekly-report/WeeklyReportPage'
import { SettingsPage } from '@renderer/features/settings/SettingsPage'
import { EditRepoModal } from '@renderer/features/welcome/EditRepoModal'
import { RightPanelProvider } from '@renderer/features/workspace/RightPanelContext'
import { RightWorkspacePanel } from '@renderer/features/workspace/RightWorkspacePanel'
import { AppSidebar } from '@renderer/features/workspace/AppSidebar'

const LAST_ROUTE_STORAGE_KEY = 'gitfeed-last-route'

function RootLayout(): React.JSX.Element {
  const { t } = useTranslation()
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

  const decodedPathname = decodeURIComponent(location.pathname)
  const workspaceKey = decodedPathname || '/'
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

  useEffect(() => {
    if (!restoredRouteRef.current) return
    try {
      localStorage.setItem(LAST_ROUTE_STORAGE_KEY, decodedPathname)
    } catch {
      // Ignore storage write errors.
    }
  }, [decodedPathname])

  const handleConfirmRemoveRepo = (repo: RepositoryRecord): void => {
    removeRepository(repo.id)
    const currentRepoId = decodedPathname.startsWith('/project/')
      ? decodedPathname.slice('/project/'.length)
      : ''
    if (currentRepoId === repo.id) {
      void navigate({ to: '/' })
    }
  }

  return (
    <RightPanelProvider workspaceKey={workspaceKey}>
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-background">
        <div className="flex min-h-0 flex-1 flex-row overflow-hidden">
          <AppSidebar
            version={versionQuery.data}
            selectedMenuKey={selectedMenuKey}
            repositories={repositories}
            adding={adding}
            disabledAdd={Boolean(workbenchError)}
            onNavigateOverview={() => void navigate({ to: '/' })}
            onNavigateWeeklyReport={() => void navigate({ to: '/weekly-report' })}
            onNavigateProject={(repoId) =>
              void navigate({ to: '/project/$repoId', params: { repoId } })
            }
            onNavigateSettings={() => void navigate({ to: '/settings' })}
            onAddRepository={addRepository}
            onCheckRepoStatus={(repoId) => void checkRepoStatus(repoId)}
            onEditRepo={setEditingRepoId}
            onConfirmRemoveRepo={handleConfirmRemoveRepo}
          />

          <main className="h-full min-w-[340px] flex-1 overflow-hidden bg-muted/35 dark:bg-muted/15">
            {workbenchError ? (
              <div className="p-6">
                <Alert variant="destructive">
                  <AlertCircle />
                  <div>
                    <AlertTitle>
                      {t('workbench.loadFailed', { defaultValue: '读取配置失败' })}
                    </AlertTitle>
                    <AlertDescription>{workbenchError.message}</AlertDescription>
                  </div>
                </Alert>
              </div>
            ) : (
              <Outlet />
            )}
          </main>

          <RightWorkspacePanel />
        </div>

        <EditRepoModal
          open={Boolean(editingRepo)}
          onClose={() => setEditingRepoId(null)}
          repo={editingRepo}
        />
      </div>
    </RightPanelProvider>
  )
}

const rootRoute = createRootRoute({
  component: RootLayout
})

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

const projectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/project/$repoId',
  component: function ProjectComponent() {
    const { repoId } = useParams({ from: '/project/$repoId' })
    return <ThisWeekPage key={repoId} selectedRepoId={repoId} />
  }
})

const weeklyReportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/weekly-report',
  component: function WeeklyReportComponent() {
    const navigate = useNavigate()
    return <WeeklyReportPage onNavigateToThisWeek={() => void navigate({ to: '/' })} />
  }
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage
})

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
