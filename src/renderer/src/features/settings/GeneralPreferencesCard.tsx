import { Monitor, Moon, Settings, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLocalStorageState } from 'ahooks'
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card'
import { Segmented } from '@renderer/components/ui/segmented'
import { Switch } from '@renderer/components/ui/switch'
import { useTheme } from '@renderer/theme/context'
import type { ThemeMode } from '@renderer/theme/types'
import { useWorkbench } from '@renderer/hooks/useWorkbench'

type LanguagePreference = 'system' | 'zh' | 'en'

export function GeneralPreferencesCard(): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const { mode, setMode } = useTheme()
  const { state: workbench, updatePreferences } = useWorkbench()

  const [langPref, setLangPref] = useLocalStorageState<LanguagePreference>('gitfeed-language', {
    defaultValue: 'system'
  })

  const currentLangPref: LanguagePreference =
    langPref === 'zh' || langPref === 'en' ? langPref : 'system'

  const handleLangChange = (val: LanguagePreference): void => {
    setLangPref(val)
    if (val === 'system') {
      const sysLang = navigator.language.toLowerCase()
      void i18n.changeLanguage(sysLang.startsWith('zh') ? 'zh' : 'en')
    } else {
      void i18n.changeLanguage(val)
    }
  }

  return (
    <Card>
      <CardHeader className="border-b border-border">
        <CardTitle className="flex items-center gap-2">
          <Settings className="size-4 shrink-0 text-primary" />
          <span>{t('settings.generalPreferences', { defaultValue: '通用偏好' })}</span>
        </CardTitle>
      </CardHeader>

      <CardContent className="pt-1 pb-2">
        <div className="flex flex-col">
          {/* 外观设置 */}
          <div className="flex flex-col gap-2.5 border-b border-border py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-foreground">
                {t('settings.appearance', { defaultValue: '外观主题' })}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {t('settings.appearanceDesc', { defaultValue: '支持标准默认浅色与深色模式切换' })}
              </div>
            </div>
            <Segmented<ThemeMode>
              size="sm"
              aria-label={t('settings.appearance', { defaultValue: '外观主题' })}
              value={mode}
              onChange={setMode}
              options={[
                {
                  value: 'system',
                  icon: <Monitor className="size-3.5" />,
                  label: t('settings.system', { defaultValue: '跟随系统' })
                },
                {
                  value: 'light',
                  icon: <Sun className="size-3.5" />,
                  label: t('settings.light', { defaultValue: '浅色' })
                },
                {
                  value: 'dark',
                  icon: <Moon className="size-3.5" />,
                  label: t('settings.dark', { defaultValue: '深色' })
                }
              ]}
            />
          </div>

          {/* 语言设置 */}
          <div className="flex flex-col gap-2.5 border-b border-border py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-foreground">
                {t('settings.language', { defaultValue: '界面语言' })}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {t('settings.languageDesc', { defaultValue: '选择您习惯的语言界面' })}
              </div>
            </div>
            <Segmented<LanguagePreference>
              size="sm"
              aria-label={t('settings.language', { defaultValue: '界面语言' })}
              value={currentLangPref}
              onChange={handleLangChange}
              options={[
                {
                  value: 'system',
                  label: t('settings.langSystem', { defaultValue: '系统默认' })
                },
                {
                  value: 'zh',
                  label: '简体中文'
                },
                {
                  value: 'en',
                  label: 'English'
                }
              ]}
            />
          </div>

          {/* 合并提交偏好 */}
          <div className="flex flex-col gap-2.5 py-3.5 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-foreground">
                {t('settings.includeMergeDefault', { defaultValue: '默认包含合并提交' })}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {t('settings.includeMergeDesc', {
                  defaultValue: '默认关闭。开启后，跨仓库统计与提交列表中将包含分支合并提交。'
                })}
              </div>
            </div>
            <Switch
              checked={workbench?.includeMergeDefault ?? false}
              onCheckedChange={(val) => void updatePreferences(val)}
              aria-label={t('settings.includeMergeDefault', { defaultValue: '默认包含合并提交' })}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
