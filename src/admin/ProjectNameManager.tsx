import { formatDateTime } from '../dateTime'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Dialog, Form, Input, MessagePlugin, Tabs, Tag } from 'tdesign-react'
import { AdminTable } from './AdminTable'
import { unifiedRequest } from '../business/unifiedClient'
import type { ProjectNameOption as FieldOption } from '../sales/model'

const fields = [
  {
    label: '项目名称', nameLabel: '项目名称', maxlength: 60,
    list: 'project-names', command: 'project-name-command',
    disableHint: '停用后，新建订单时将无法选择该项目名称。已有订单及历史记录不受影响。',
  },
  {
    label: '有限元材料', nameLabel: '材料名称', maxlength: 120,
    list: 'fea-materials', command: 'fea-material-command',
    disableHint: '停用后，有限元分析时将无法再选择该材料。已保存的分析和报告不受影响。',
  },
]

export function ProjectNameManager({ tab, setTab }: { tab: string; setTab: (next: string) => void }) {
  const field = fields.find((entry) => entry.list === tab) ?? fields[0]
  const [items, setItems] = useState<FieldOption[]>([])
  const [newId, setNewId] = useState<string>()
  const [query, setQuery] = useState('')
  const [edit, setEdit] = useState<FieldOption | null | undefined>()
  const [disableTarget, setDisableTarget] = useState<FieldOption>()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const flight = useRef(false)
  const refresh = useCallback(async () => {
    const result = await unifiedRequest<{ items: FieldOption[] }>(field.list)
    setItems(result.items)
  }, [field.list])
  useEffect(() => {
    void refresh().catch((e) => setError((e as Error).message))
  }, [refresh])

  const beginEdit = (row: FieldOption | null) => {
    setName(row?.name ?? '')
    setError('')
    setEdit(row)
  }
  const close = () => {
    if (flight.current) return
    setEdit(undefined)
    setDisableTarget(undefined)
    setError('')
  }
  const command = async (body: unknown, success = '已保存') => {
    if (flight.current) return
    flight.current = true
    setBusy(true)
    setError('')
    try {
      const { item } = await unifiedRequest<{ item: FieldOption }>(field.command, body)
      setItems((current) => current.some((row) => row.id === item.id)
        ? current.map((row) => (row.id === item.id ? item : row))
        : [...current, item])
      if (edit === null) {
        setQuery('')
        setNewId(item.id)
      }
      setEdit(undefined)
      setDisableTarget(undefined)
      void MessagePlugin.success(success)
      await refresh().catch((e) => setError('已保存，列表刷新失败。' + (e as Error).message))
    } catch (e) {
      setError((e as Error).message)
      await refresh().catch(() => {})
    } finally {
      flight.current = false
      setBusy(false)
    }
  }
  const alert = error && <Alert theme="error" message={error} />
  return (
    <Card bordered={false} className="project-list-card">
      <div className="project-page-heading">
        <h1>字段管理</h1>
        <Button theme="primary" disabled={busy} onClick={() => beginEdit(null)}>新增{field.label}</Button>
      </div>
      <Tabs value={field.list} onChange={(value) => setTab(String(value))}>
        {fields.map((entry) => <Tabs.TabPanel key={entry.list} value={entry.list} label={entry.label} />)}
      </Tabs>
      {edit === undefined && !disableTarget && alert}
      <div className="project-filters">
        <label>
          <span>{field.nameLabel}</span>
          <Input aria-label={'搜索' + field.nameLabel} placeholder={'搜索' + field.nameLabel} clearable value={query} onChange={setQuery} />
        </label>
      </div>
      <AdminTable
        focusRowKey={newId}
        rows={items.filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()))}
        columns={[
          { key: field.list, label: field.nameLabel, width: 280, render: (row) => row.name },
          {
            key: 'status', label: '当前状态', width: 120,
            render: (row) => (
              <Tag theme={row.status === '已启用' ? 'success' : 'default'} variant="light">{row.status}</Tag>
            ),
          },
          { key: 'createdAt', label: '创建时间', width: 200, render: (row) => formatDateTime(row.createdAt) },
          {
            key: 'actions', label: '操作', width: 164,
            render: (row) => (
              <div className="admin-actions">
                <Button variant="text" theme="primary" disabled={busy} onClick={() => beginEdit(row)}>编辑</Button>
                <Button variant="text" theme="primary" disabled={busy} onClick={() => {
                  setError('')
                  if (row.status === '已启用') setDisableTarget(row)
                  else void command({ action: 'status', id: row.id, version: row.version, status: '已启用' }, '已启用')
                }}>
                  {row.status === '已启用' ? '停用' : '启用'}
                </Button>
              </div>
            ),
          },
        ]}
      />
      <Dialog
        visible={edit !== undefined}
        header={(edit ? '编辑' : '新增') + field.label}
        confirmBtn={{ tag: 'button', content: '保存', loading: busy, disabled: busy || !name.trim() }}
        cancelBtn={{ tag: 'button', content: '取消', disabled: busy }}
        onClose={close}
        onConfirm={() => void command({ action: edit ? 'edit' : 'create', id: edit?.id, version: edit?.version, name })}
      >
        {edit !== undefined && alert}
        <Form labelAlign="top">
          <Form.FormItem label={field.nameLabel} requiredMark>
            <><Input aria-label={field.nameLabel} placeholder={'请输入' + field.nameLabel} maxlength={field.maxlength} value={name} disabled={busy} onChange={setName} /></>
          </Form.FormItem>
        </Form>
      </Dialog>
      <Dialog
        visible={!!disableTarget}
        header={'停用' + field.label}
        confirmBtn={{ tag: 'button', content: '确认停用', loading: busy, disabled: busy }}
        cancelBtn={{ tag: 'button', content: '取消', disabled: busy }}
        closeOnOverlayClick={!busy}
        closeOnEscKeydown={!busy}
        onClose={close}
        onConfirm={() => {
          if (disableTarget) void command({ action: 'status', id: disableTarget.id, version: disableTarget.version, status: '已停用' }, '已停用')
        }}
      >
        {disableTarget && alert}
        <p>确定停用“{disableTarget?.name}”吗？</p>
        <p>{field.disableHint}</p>
      </Dialog>
    </Card>
  )
}
