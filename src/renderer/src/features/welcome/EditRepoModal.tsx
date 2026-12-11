import { useEffect } from 'react'
import { App, Form, Input, Modal, Switch } from 'antd'
import { useTranslation } from 'react-i18next'
import type { RepositoryRecord } from '@shared/models'
import { ClosingMultiSelect } from '@renderer/components/ClosingMultiSelect'
import { useWorkbench } from '@renderer/hooks/useWorkbench'

interface EditRepoModalProps {
  open: boolean
  onClose: () => void
  repo: RepositoryRecord | null
}

export function EditRepoModal({ open, onClose, repo }: EditRepoModalProps): React.JSX.Element {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const { updateRepo } = useWorkbench()
  const [form] = Form.useForm()

  const branchOptions = Array.from(
    new Set([...(repo?.availableBranches ?? []), ...(repo?.selectedBranches ?? [])])
  ).map((branch) => ({ label: branch, value: branch }))

  useEffect(() => {
    if (repo && open) {
      form.setFieldsValue({
        name: repo.name,
        enabledForReport: repo.enabledForReport,
        selectedBranches: repo.selectedBranches || []
      })
    }
  }, [repo, open, form])

  const handleOk = async (): Promise<void> => {
    if (!repo) return
    try {
      const values = await form.validateFields()
      await updateRepo(repo.id, {
        name: values.name.trim(),
        enabledForReport: values.enabledForReport,
        selectedBranches: values.selectedBranches
      })
      message.success(t('settings.updateSuccess', { defaultValue: '项目配置已更新' }))
      onClose()
    } catch {
      // Form validation error
    }
  }

  return (
    <Modal
      open={open}
      destroyOnHidden
      title={t('settings.editRepoTitle', {
        name: repo?.name,
        defaultValue: `编辑项目：${repo?.name || ''}`
      })}
      onOk={() => void handleOk()}
      onCancel={onClose}
      okText={t('common.confirm', { defaultValue: '确定' })}
      cancelText={t('common.cancel', { defaultValue: '取消' })}
    >
      <Form form={form} layout="vertical" className="mt-4">
        <Form.Item
          name="name"
          label={t('settings.repoName', { defaultValue: '项目名称' })}
          rules={[
            {
              required: true,
              message: t('settings.repoNameRequired', { defaultValue: '请输入项目名称' })
            }
          ]}
        >
          <Input placeholder={t('settings.repoName', { defaultValue: '项目名称' })} />
        </Form.Item>

        <Form.Item
          name="enabledForReport"
          label={t('settings.participateReport', { defaultValue: '参与周报' })}
          valuePropName="checked"
        >
          <Switch />
        </Form.Item>

        <Form.Item
          name="selectedBranches"
          label={t('settings.branchesTracked', { defaultValue: '分析分支' })}
          tooltip={t('settings.branchesTooltip', {
            defaultValue: '选择需要统计和分析的本地分支，留空时使用默认分支'
          })}
        >
          <ClosingMultiSelect
            placeholder={t('settings.branchesPlaceholder', { defaultValue: '默认分支' })}
            options={branchOptions}
            className="w-full"
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
