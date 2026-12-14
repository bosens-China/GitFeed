import { useState } from 'react'
import { Info, Settings, Sliders, Sparkles, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@renderer/components/ui/badge'
import { Spinner } from '@renderer/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { useWorkbench } from '@renderer/hooks/useWorkbench'
import { AiSettingsSection } from '../ai/AiSettingsSection'
import { AboutAndDiagnosticsCard } from './AboutAndDiagnosticsCard'
import { AuthorGroupsCard } from './AuthorGroupsCard'
import { GeneralPreferencesCard } from './GeneralPreferencesCard'
import { HolidayPreferencesCard } from './HolidayPreferencesCard'

export function SettingsPage(): React.JSX.Element {
  const { t } = useTranslation()
  const { state: workbench, isLoading } = useWorkbench()
  const [activeTabKey, setActiveTabKey] = useState<string>('groups')

  if (isLoading || !workbench) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <Spinner size="lg" />
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* 顶部统一 Header */}
      <header className="relative z-10 flex min-h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-6 py-3">
        <div className="flex items-center gap-2.5">
          <Settings className="size-4.5 shrink-0 text-primary" />
          <h1 className="m-0 text-base font-semibold tracking-tight text-foreground">
            {t('nav.settings', { defaultValue: '设置' })}
          </h1>
        </div>
      </header>

      {/* 主体 Tabs 内容区 */}
      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
        <div className="mx-auto max-w-4xl">
          <Tabs value={activeTabKey} onValueChange={setActiveTabKey} className="gap-4">
            <TabsList className="h-9 p-1">
              <TabsTrigger value="groups" className="h-7 px-3">
                <Users className="size-3.5" />
                <span>{t('settings.tabs.authorGroups', { defaultValue: '角色分组' })}</span>
                {workbench.authorGroups.length > 0 && (
                  <Badge variant="default" className="ml-0.5 px-1.5 py-0 font-mono text-[11px]">
                    {workbench.authorGroups.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="preferences" className="h-7 px-3">
                <Sliders className="size-3.5" />
                <span>{t('settings.tabs.preferences', { defaultValue: '通用偏好' })}</span>
              </TabsTrigger>
              <TabsTrigger value="ai" className="h-7 px-3">
                <Sparkles className="size-3.5" />
                <span>{t('settings.tabs.ai', { defaultValue: 'AI 分析' })}</span>
              </TabsTrigger>
              <TabsTrigger value="about" className="h-7 px-3">
                <Info className="size-3.5" />
                <span>{t('settings.tabs.about', { defaultValue: '关于与环境' })}</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="groups">
              <AuthorGroupsCard authorGroups={workbench.authorGroups} />
            </TabsContent>

            <TabsContent value="preferences">
              <div className="flex flex-col gap-4">
                <GeneralPreferencesCard />
                <HolidayPreferencesCard />
              </div>
            </TabsContent>

            <TabsContent value="ai">
              <AiSettingsSection />
            </TabsContent>

            <TabsContent value="about">
              <AboutAndDiagnosticsCard />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}
