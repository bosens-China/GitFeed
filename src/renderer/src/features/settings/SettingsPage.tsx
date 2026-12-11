import { useState } from 'react'
import { Spin, Tabs, Tag } from 'antd'
import { Info, Settings, Sliders, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useWorkbench } from '@renderer/hooks/useWorkbench'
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
      <div className="flex h-full items-center justify-center">
        <Spin size="large" />
      </div>
    )
  }

  const tabItems = [
    {
      key: 'groups',
      label: (
        <span className="flex items-center gap-2 font-medium">
          <Users size={16} />
          {t('settings.tabs.authorGroups', { defaultValue: '角色分组' })}
          {workbench.authorGroups.length > 0 && (
            <Tag bordered={false} color="blue" className="ml-0.5 font-mono text-xs">
              {workbench.authorGroups.length}
            </Tag>
          )}
        </span>
      ),
      children: <AuthorGroupsCard authorGroups={workbench.authorGroups} />
    },
    {
      key: 'preferences',
      label: (
        <span className="flex items-center gap-2 font-medium">
          <Sliders size={16} />
          {t('settings.tabs.preferences', { defaultValue: '通用偏好' })}
        </span>
      ),
      children: (
        <div className="flex flex-col gap-4">
          <GeneralPreferencesCard />
          <HolidayPreferencesCard />
        </div>
      )
    },
    {
      key: 'about',
      label: (
        <span className="flex items-center gap-2 font-medium">
          <Info size={16} />
          {t('settings.tabs.about', { defaultValue: '关于与环境' })}
        </span>
      ),
      children: <AboutAndDiagnosticsCard />
    }
  ]

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--ant-color-bg-layout)]">
      {/* 顶部统一 Header */}
      <div className="relative z-10 flex min-h-[60px] shrink-0 items-center justify-between gap-4 border-b border-[var(--ant-color-border-secondary)] bg-[var(--ant-color-bg-container)] px-6 py-3.5 shadow-[0_2px_8px_rgba(0,0,0,0.05)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.3)]">
        <div className="flex items-center gap-2.5">
          <Settings size={18} className="text-[var(--ant-color-primary)] shrink-0" />
          <span className="text-base font-semibold text-[var(--ant-color-text)]">
            {t('nav.settings', { defaultValue: '设置' })}
          </span>
        </div>
      </div>

      {/* 主体 Tabs 内容区 */}
      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
        <div className="mx-auto max-w-4xl">
          <Tabs
            activeKey={activeTabKey}
            onChange={setActiveTabKey}
            items={tabItems}
            className="settings-tabs"
          />
        </div>
      </div>
    </div>
  )
}
