import { AlertCircle, AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RepoQueryResult } from '@shared/models'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'

export function RepositoryQueryErrors({
  repos = []
}: {
  repos?: RepoQueryResult[]
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const failed = repos.filter((repo) => repo.error || !['available', 'empty'].includes(repo.status))
  if (failed.length === 0) return null

  const allFailed = failed.length === repos.length

  return (
    <Alert variant={allFailed ? 'destructive' : 'warning'} className="mb-4">
      {allFailed ? <AlertCircle /> : <AlertTriangle />}
      <div className="min-w-0 flex-1">
        <AlertTitle>
          {t('workbench.incompleteResults', {
            defaultValue: '部分项目读取失败，当前统计和周报可能不完整，请检查后刷新。'
          })}
        </AlertTitle>
        <AlertDescription>
          <ul className="m-0 list-disc pl-5">
            {failed.map((repo) => (
              <li key={repo.repoId}>
                {repo.repoName}：{repo.error || t('workbench.loadFailed')}
              </li>
            ))}
          </ul>
        </AlertDescription>
      </div>
    </Alert>
  )
}
