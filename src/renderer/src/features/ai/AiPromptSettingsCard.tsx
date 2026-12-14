import { useState } from 'react'
import { ChevronDown, Loader2, RotateCcw, Save, ShieldCheck, Wand2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  DEFAULT_AI_SYSTEM_PROMPT,
  DEFAULT_AI_WEEKLY_REPORT_SKILL,
  MAX_AI_SKILL_LENGTH,
  type AiSettings,
  type AiSettingsUpdate
} from '@shared/ai'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@renderer/components/ui/collapsible'
import { Textarea } from '@renderer/components/ui/textarea'

interface AiPromptSettingsCardProps {
  settings: AiSettings | undefined
  isUpdatingSettings: boolean
  isResettingSkill: boolean
  updateSettings: (update: AiSettingsUpdate, options?: { silent?: boolean }) => Promise<AiSettings>
  resetSkill: () => Promise<AiSettings>
}

export function AiPromptSettingsCard({
  settings,
  isUpdatingSettings,
  isResettingSkill,
  updateSettings,
  resetSkill
}: AiPromptSettingsCardProps): React.JSX.Element {
  const { t } = useTranslation()

  const savedSkill = settings?.skill.content ?? DEFAULT_AI_WEEKLY_REPORT_SKILL
  const [skillDraft, setSkillDraft] = useState<string | null>(null)
  const effectiveSkill = skillDraft ?? savedSkill
  const isSkillDirty = skillDraft !== null && skillDraft !== savedSkill
  const isSkillCustomOrModified =
    Boolean(settings?.skill.isCustom) || effectiveSkill !== DEFAULT_AI_WEEKLY_REPORT_SKILL

  const savedSystem = settings?.systemPrompt.content ?? DEFAULT_AI_SYSTEM_PROMPT
  const [systemDraft, setSystemDraft] = useState<string | null>(null)
  const effectiveSystem = systemDraft ?? savedSystem
  const isSystemDirty = systemDraft !== null && systemDraft !== savedSystem
  const isSystemCustomOrModified =
    Boolean(settings?.systemPrompt.isCustom) || effectiveSystem !== DEFAULT_AI_SYSTEM_PROMPT

  const handleSaveSkill = async (): Promise<void> => {
    const trimmed = effectiveSkill.trim()
    if (!trimmed) return
    await updateSettings({ skillContent: trimmed })
    setSkillDraft(null)
  }

  const handleResetSkill = async (): Promise<void> => {
    await resetSkill()
    setSkillDraft(null)
  }

  const handleSaveSystem = async (): Promise<void> => {
    const trimmed = effectiveSystem.trim()
    if (!trimmed) return
    await updateSettings({ systemPrompt: trimmed })
    setSystemDraft(null)
  }

  const handleResetSystem = async (): Promise<void> => {
    await updateSettings({ systemPrompt: null })
    setSystemDraft(null)
  }

  const customTag = t('ai.settings.promptCustomTag', { defaultValue: '已自定义' })
  const defaultTag = t('ai.settings.promptDefaultTag', { defaultValue: '默认' })

  return (
    <Card>
      <CardHeader className="flex-wrap border-b border-border/70">
        <CardTitle className="flex items-center gap-2">
          <Wand2 className="size-4 text-primary" />
          <span>{t('ai.settings.polishPromptTitle', { defaultValue: '润色提示词' })}</span>
        </CardTitle>
        <Badge variant={settings?.skill.isCustom ? 'info' : 'secondary'}>
          {settings?.skill.isCustom ? customTag : defaultTag}
        </Badge>
      </CardHeader>

      <CardContent className="pt-4">
        <div className="flex flex-col gap-4">
          {/* 1. 润色提示词（默认可见可直接编辑） */}
          <div className="flex flex-col gap-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t('ai.settings.polishPromptDesc', {
                defaultValue:
                  '控制汇报的排版结构、合并去重方式与语言风格，默认直接生效，可按团队习惯调整。'
              })}
            </p>

            <div className="flex flex-col gap-1">
              <Textarea
                aria-label={t('ai.settings.polishPromptEditorLabel', {
                  defaultValue: '润色提示词内容'
                })}
                value={effectiveSkill}
                maxLength={MAX_AI_SKILL_LENGTH}
                rows={8}
                className="min-h-[160px] max-h-[340px] font-mono text-xs leading-relaxed"
                onChange={(event) => setSkillDraft(event.target.value)}
              />
              <div className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                {effectiveSkill.length} / {MAX_AI_SKILL_LENGTH}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {t('ai.settings.polishPromptHint', {
                  defaultValue: '修改仅保存在本机，随时可一键恢复默认。'
                })}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={t('ai.settings.resetPolishPromptAria', {
                    defaultValue: '恢复默认润色提示词'
                  })}
                  disabled={!isSkillCustomOrModified || isUpdatingSettings || isResettingSkill}
                  onClick={() => void handleResetSkill()}
                >
                  {isResettingSkill ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="size-3.5" />
                  )}
                  {t('ai.settings.resetPolishPrompt', { defaultValue: '恢复默认' })}
                </Button>
                <Button
                  size="sm"
                  disabled={!isSkillDirty || !effectiveSkill.trim() || isUpdatingSettings}
                  onClick={() => void handleSaveSkill()}
                >
                  {isUpdatingSettings ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Save className="size-3.5" />
                  )}
                  {t('ai.settings.savePolishPrompt', { defaultValue: '保存润色提示词' })}
                </Button>
              </div>
            </div>
          </div>

          {/* 2. 系统提示词（默认折叠） */}
          <Collapsible
            defaultOpen={false}
            data-testid="system-prompt-collapsible"
            className="group rounded-lg border border-border/70 bg-muted/20"
          >
            <CollapsibleTrigger asChild>
              <button
                type="button"
                data-testid="system-prompt-trigger"
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/50"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldCheck className="size-4 shrink-0 text-muted-foreground" />
                    <span className="text-sm font-medium text-foreground">
                      {t('ai.settings.systemPromptTitle', { defaultValue: '系统提示词' })}
                    </span>
                    <Badge variant={settings?.systemPrompt.isCustom ? 'info' : 'secondary'}>
                      {settings?.systemPrompt.isCustom ? customTag : defaultTag}
                    </Badge>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {t('ai.settings.systemPromptHint', {
                      defaultValue: '控制工具调用与事实约束，默认折叠'
                    })}
                  </span>
                </div>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
              </button>
            </CollapsibleTrigger>

            <CollapsibleContent className="border-t border-border/70 px-3.5 py-3">
              <div className="flex flex-col gap-3">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t('ai.settings.systemPromptDesc', {
                    defaultValue: '定义助手角色、事实约束与只读工具按需调用规则，通常保持默认即可。'
                  })}
                </p>

                <div className="flex flex-col gap-1">
                  <Textarea
                    aria-label={t('ai.settings.systemPromptEditorLabel', {
                      defaultValue: '系统提示词内容'
                    })}
                    value={effectiveSystem}
                    maxLength={MAX_AI_SKILL_LENGTH}
                    rows={6}
                    className="min-h-[120px] max-h-[280px] font-mono text-xs leading-relaxed"
                    onChange={(event) => setSystemDraft(event.target.value)}
                  />
                  <div className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                    {effectiveSystem.length} / {MAX_AI_SKILL_LENGTH}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {t('ai.settings.systemPromptLocalHint', {
                      defaultValue: '修改仅保存在本机，随时可一键恢复默认规则。'
                    })}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={t('ai.settings.resetSystemPromptAria', {
                        defaultValue: '恢复默认系统提示词'
                      })}
                      disabled={!isSystemCustomOrModified || isUpdatingSettings}
                      onClick={() => void handleResetSystem()}
                    >
                      <RotateCcw className="size-3.5" />
                      {t('ai.settings.resetSystemPrompt', { defaultValue: '恢复默认' })}
                    </Button>
                    <Button
                      size="sm"
                      disabled={!isSystemDirty || !effectiveSystem.trim() || isUpdatingSettings}
                      onClick={() => void handleSaveSystem()}
                    >
                      {isUpdatingSettings ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Save className="size-3.5" />
                      )}
                      {t('ai.settings.saveSystemPrompt', { defaultValue: '保存系统提示词' })}
                    </Button>
                  </div>
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </CardContent>
    </Card>
  )
}
