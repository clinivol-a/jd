import { useState } from 'react'
import { Alert, Dialog, Input, Radio } from 'tdesign-react'
import { analysisName, analysisTypes, defaultAnalysisType, type AnalysisType } from './analysisTypes.mjs'
import type { FeaState } from './useFeaProject'

export default function FeaNewAnalysis({ state, close }: { state: FeaState; close: () => void }) {
  const [type, setType] = useState<AnalysisType>(defaultAnalysisType)
  const [customName, setName] = useState<string>()
  const { busy, error, setError, changeCase, project } = state
  const base = analysisName(type)
  const used = (value: string) => project?.cases?.some((item) => item.name === value)
  let suggested = base
  for (let i = 2; used(suggested); i++) suggested = base + ' ' + i
  const name = customName ?? suggested
  const create = () => {
    if (busy || !name.trim()) return
    if (used(name.trim())) return setError('分析名称已存在。')
    void changeCase({ operation: 'create', analysisType: type, name: name.trim() })
  }
  return (
    <Dialog
      visible
      header="新建分析"
      width={420}
      cancelBtn={{ content: '取消', disabled: busy }}
      confirmBtn={{ content: '创建', loading: busy, disabled: !name.trim() }}
      onClose={() => {
        if (busy) return
        setError('')
        close()
      }}
      onConfirm={create}
    >
      <div className="fea-new-analysis">
        {error && <Alert theme="error" message={error} />}
        <div className="fea-create-types">
          <span id="fea-create-title">分析类型</span>
          <Radio.Group
            aria-labelledby="fea-create-title"
            value={type}
            disabled={busy}
            onChange={(value) => {
              setType(value as AnalysisType)
              if (!customName?.trim()) setName(undefined)
              setError('')
            }}
          >
            {analysisTypes.filter(({ id }) => id === 'linear-static' || id === 'nonlinear-static').map(({ id, name }) => (
              <Radio key={id} value={id}>{name}</Radio>
            ))}
          </Radio.Group>
        </div>
        <label>
          分析名称（支持自定义名称）
          <Input
            aria-label="分析名称"
            placeholder="请输入分析名称"
            value={name}
            disabled={busy}
            maxlength={120}
            onChange={(value) => {
              setName(value)
              setError('')
            }}
            onEnter={create}
          />
        </label>
      </div>
    </Dialog>
  )
}
