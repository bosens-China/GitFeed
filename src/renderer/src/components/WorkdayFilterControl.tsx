import { useTranslation } from 'react-i18next'
import { Badge } from '@renderer/components/ui/badge'
import { Switch } from '@renderer/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

interface WorkdayFilterControlProps {
  checked: boolean
  hiddenCount: number
  onChange: (checked: boolean) => void
}

export function WorkdayFilterControl({
  checked,
  hiddenCount,
  onChange
}: WorkdayFilterControlProps): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="flex h-8 shrink-0 items-center gap-1.5">
      <Tooltip>
        <TooltipTrigger asChild>
          <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs text-foreground select-none">
            <Switch
              checked={checked}
              onCheckedChange={onChange}
              aria-label={t('filterBar.onlyWorkdays')}
            />
            <span>{t('filterBar.onlyWorkdays')}</span>
          </label>
        </TooltipTrigger>
        <TooltipContent>{t('filterBar.workdaysHint')}</TooltipContent>
      </Tooltip>
      {checked && hiddenCount > 0 && (
        <Badge variant="warning" className="text-[11px]">
          {t('filterBar.hiddenRestCommits', { count: hiddenCount })}
        </Badge>
      )}
    </div>
  )
}
