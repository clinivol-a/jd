import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MessagePlugin } from 'tdesign-react'
import { Vector3 } from 'three'
import type { Task } from '../App'
import type { ReviewPresentation } from '../review/types'
import { zUpFaces } from '../professional/viewCubeGeometry'
import { unifiedRequest } from '../business/unifiedClient'
import { cloneInstance, layout, placeFace, reconfigure, round } from './geometry'
import { activePlan, type PrintState } from './usePrintProject'
import { usePrintExecution } from './usePrintExecution'
import { kinds, type Hit, type SceneHandle } from './PrintScene'
import type { Instance, Kind, Layer, Plan, SourceModel, XYZ } from './types'

export type WorkspaceProps = {
  task: Task
  onSubmitted?: () => void
  presentation?: ReviewPresentation
  reviewing?: boolean
  onToggleReview?: () => void
  panel?: ReactNode
  count?: number
  blocked?: boolean
  onDraft?: (b: boolean) => void
  onLinked?: (id?: string) => void
  openSubmitted?: () => void
  returnToProject?: () => void
  submitRequest?: number
  executionEntry?: 'create' | 'progress' | 'record'
  onExecutionEntryConsumed?: () => void
}
export const isLocked = (props: WorkspaceProps) =>
  !!props.presentation || !!props.reviewing || !['进行中', '审核退回'].includes(props.task.status)
function fresh(m: SourceModel, plan: Plan): Instance {
  return {
    id: crypto.randomUUID(),
    name: m.name,
    objectId: m.objectId,
    position: [plan.settings.bed[0] / 2, plan.settings.bed[1] / 2, 0],
    rotation: [0, 0, 0],
    locked: false,
    visible: true,
  }
}
const noPaths: Layer[] = []
type Menu = { x: number; y: number; id: string; kind: 'plan' | 'item' | 'source' }
export function usePrintEditor(props: WorkspaceProps, state: PrintState, expand: () => void) {
  const p = state.p!,
    config = p.config,
    models = p.models,
    plan = activePlan(config),
    items = plan.instances,
    s = plan.settings
  const result = p.results[plan.id],
    stats = result?.stale ? undefined : result?.stats,
    check = result?.check
  const readonly = isLocked(props),
    spatial = props.presentation?.spatial
  const [pane, show] = useState(readonly ? '最终成果' : '打印方案'),
    [tool, activate] = useState('')
  const [selected, select] = useState(''),
    [source, inspect] = useState(''),
    [mode, switchMode] = useState<'setup' | 'support' | 'preview' | 'execute'>('setup')
  const [menu, context] = useState<Menu>(),
    [dialog, ask] = useState(''),
    [name, rename] = useState(''),
    [target, setTarget] = useState('')
  const [grid, setGrid] = useState(true),
    [platform, setBed] = useState(true),
    [envelope, setEnvelope] = useState(false),
    [axes, setAxes] = useState(true),
    [ruler, setRuler] = useState(true),
    [bodies, setBodies] = useState(true),
    [wire, setWire] = useState(false)
  const [showOverhang, overhang] = useState(false),
    [supportVisible, showSupports] = useState(true),
    [perspective, projection] = useState(false)
  const [issue, highlight] = useState<number>(),
    [supportIndex, pickBar] = useState<number>(),
    [points, setPoints] = useState<XYZ[]>([])
  const [face, setFace] = useState<Hit>()
  const scene = useRef<SceneHandle>(),
    [visible, toggle] = useState<Record<string, boolean>>({})
  const [layer, seek] = useState(1),
    [cumulative, stack] = useState(true),
    [hidden, hide] = useState<Kind[]>(['travel'])
  const [playing, play] = useState(false),
    [byPath, trace] = useState(false),
    [fraction, advance] = useState(1),
    [speed, rate] = useState(1)
  const [paths, load] = useState<{ key: string; data: Layer[] }>(),
    [retry, reload] = useState(0)
  const execution = usePrintExecution(props, state.loaded, mode === 'execute', pane, (section) => {
    jump(section, '', 'execute')
    setBodies(true)
    overhang(false)
    if (section === '打印记录') {
      setBed(true)
      toggle({})
      requestAnimationFrame(() => scene.current?.fit())
    }
    expand()
  })
  const inTask = mode === 'execute' && !!execution.job
  const manual = inTask && execution.manual
  const liveLayer =
    inTask &&
    !manual &&
    execution.job &&
    ['printing', 'paused'].includes(execution.job.status) &&
    execution.job.layer &&
    stats &&
    execution.job.layer > 0 &&
    execution.job.layer <= stats.layers
      ? execution.job.layer
      : undefined
  const preview = (mode === 'preview' || manual) && !!stats,
    supportMode = mode === 'support',
    report = pane === '打印报告' || pane === '静力分析报告'
  const item = items.find((i) => i.id === selected),
    src = models.find((m) => m.objectId === (pane === '上游模型' ? source : item?.objectId)) || models[0]
  const layerUrl =
    stats && state.loaded
      ? result?.layersHash
        ? state.url('layers').replace(/&rev=\d+$/, '&layersHash=' + result.layersHash)
        : state.url('layers')
      : ''
  const layers = paths?.key === layerUrl ? paths.data : noPaths
  const busy = !state.reporting && (state.active || !!state.working)
  const blocked = state.blocked
  const status = state.reporting
    ? '生成打印准备报告中'
    : state.working === 'check'
      ? '检查中'
      : state.working === 'report'
        ? '生成报告中'
        : state.working === 'submit'
          ? '提交中'
          : busy
            ? p.job?.message || '切片中'
            : result?.stale
              ? '切片已失效'
              : stats
                ? '切片完成'
                : p.job?.status === 'cancelled'
                  ? '已取消'
                  : '打印准备'
  const checkStatus =
    state.working === 'check'
      ? '检查中'
      : !check
        ? '未检查'
        : check.issues.some((i) => i.severity === 'error')
          ? '存在错误'
          : check.issues.some((i) => i.severity === 'warning')
            ? '存在警告'
            : '通过'
  const submitReason = blocked
    ? '请等待当前操作完成'
    : props.blocked
      ? '请先处理审核意见'
      : p.returnedResult
        ? '请按意见调整方案或工程说明并更新报告'
        : !stats
          ? '请先完成切片'
          : !result?.report
            ? '请生成打印准备报告'
            : state.dirty
              ? '请等待工程保存'
              : ''
  const displayPlan = useMemo(() => {
    if (pane === '上游模型') return { ...plan, instances: [{ ...fresh(src, plan), id: src.objectId }] }
    if (readonly) return { ...plan, instances: items.map((i) => ({ ...i, visible: visible[i.id] ?? true })) }
    return plan
  }, [plan, visible, readonly, pane === '上游模型', src])
  useEffect(() => {
    if (!(preview || inTask) || !layerUrl || paths?.key === layerUrl) return
    const controller = new AbortController()
    unifiedRequest<Layer[]>(layerUrl.split('/business/')[1], undefined, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data) || data.length !== stats?.layers)
          throw new Error('路径文件与层数不符，请重新切片。')
        if (!controller.signal.aborted) load({ key: layerUrl, data })
      })
      .catch((e) => {
        if (!controller.signal.aborted) state.fail(e.message)
      })
    return () => controller.abort()
  }, [preview, inTask, layerUrl, retry])
  const total = stats?.layers || 1
  const go = (n: number) => {
    if (inTask) execution.inspect(true)
    play(false)
    seek(Math.max(1, Math.min(n, total)))
    advance(1)
  }
  useEffect(() => {
    if (!playing || !preview || !layers.length || report) return
    const timer = setTimeout(
      () => {
        if (byPath && fraction < 1) advance((v) => Math.min(1, v + 0.04))
        else if (layer < total) {
          seek(layer + 1)
          advance(byPath ? 0 : 1)
        } else play(false)
      },
      (byPath ? 48 : 250) / speed,
    )
    return () => clearTimeout(timer)
  }, [playing, layer, preview, layers, byPath, fraction, speed, report])
  function jump(next: string, id = '', modeNext: 'setup' | 'preview' | 'support' | 'execute' = 'setup') {
    play(false)
    advance(1)
    setPoints([])
    activate('')
    setFace(undefined)
    highlight(undefined)
    pickBar(undefined)
    switchMode(modeNext)
    select(id)
    show(next)
    if (next === '打印方案' || next === '最终成果') requestAnimationFrame(() => scene.current?.fit())
  }
  function patch(change: Partial<Plan>) {
    if (blocked) return
    const next = { ...plan, ...change }
    state.update({ ...config, plans: config.plans.map((c) => (c.id === plan.id ? next : c)) })
  }
  function instances(list: Instance[], arrange = false) {
    if (list.length > 60) return void MessagePlugin.warning('每个方案最多保留 60 个实例。')
    try {
      const next = arrange ? layout({ ...plan, instances: list }, models) : list
      const update = reconfigure(plan, next)
      if (update.add.length + update.block.length < plan.add.length + plan.block.length)
        void MessagePlugin.info('摆放已改变，请重新指定支撑点和禁止区域。')
      patch(update)
    } catch (e) {
      state.fail((e as Error).message)
      return false
    }
    return true
  }
  function modify(i: Instance, change: Partial<Instance>) {
    if (i.locked && (change.position || change.rotation)) return
    instances(items.map((x) => (x.id === i.id ? { ...x, ...change } : x)))
  }
  function add(obj: Instance) {
    if (instances([...items, obj], true)) jump('打印对象', obj.id)
  }
  function quantity(i: Instance, n: number) {
    const same = items.filter((t) => t.objectId === i.objectId)
    const remove = same
      .filter((t) => !t.locked && t.id !== i.id)
      .slice()
      .reverse()
      .slice(0, Math.max(0, same.length - n))
    if (remove.length < same.length - n) return void MessagePlugin.warning('请先解锁需要移除的实例。')
    if (n !== same.length)
      instances(
        [
          ...items.filter((t) => !remove.includes(t)),
          ...Array.from({ length: Math.max(0, n - same.length) }, () => cloneInstance(i)),
        ],
        true,
      )
  }
  function switchPlan(id: string, plans = config.plans) {
    if (blocked) return
    state.update({ activeId: id, plans })
    jump('打印方案')
    go(1)
  }
  function planAction(action: string, id: string) {
    const other = config.plans.find((t) => t.id === id),
      obj = items.find((t) => t.id === id)
    if (action === '定位') {
      if (obj && !obj.visible && !blocked) modify(obj, { visible: true })
      if (readonly) toggle((v) => ({ ...v, [id]: true }))
      jump('打印对象', id)
      scene.current?.fit(id)
      return
    }
    if (action === '显隐') {
      if (readonly) toggle({ ...visible, [id]: !(visible[id] ?? true) })
      else if (obj) modify(obj, { visible: !obj.visible })
      return
    }
    if (blocked) return
    if (action === '锁定' && obj) modify(obj, { locked: !obj.locked })
    if (action === '复制实例' && obj) add(cloneInstance(obj))
    if (action === '添加到方案') add(fresh(models.find((m) => m.objectId === id)!, plan))
    if (action === '删除实例' && obj && !obj.locked) {
      instances(items.filter((t) => t.id !== id))
      if (selected === id) jump('打印方案')
    }
    if (action === '删除方案' && other && config.plans.length > 1) {
      setTarget(id)
      ask(action)
    }
    if ((action === '重命名' || action === '行内重命名') && (other || obj)) {
      rename((other || obj)!.name)
      setTarget(id)
      ask(action)
    }
    if (action === '新建方案' || action === '复制方案') {
      if (config.plans.length >= 16) return void MessagePlugin.warning('最多可保存 16 个方案。')
      const freshId = crypto.randomUUID()
      let num = 1
      while (config.plans.some((c) => c.name === '打印方案 ' + String(num))) num++
      const next: Plan = other
        ? {
            ...other,
            id: freshId,
            name: other.name.slice(0, 114) + ' 副本',
            instances: other.instances.map((i) => ({ ...i, id: crypto.randomUUID() })),
          }
        : {
            ...plan,
            id: freshId,
            name: '打印方案 ' + String(num),
            add: [],
            block: [],
            instances: models.map((m) => fresh(m, plan)),
            notes: '',
          }
      if (!other)
        try {
          next.instances = layout(next, models)
        } catch (e) {
          state.fail((e as Error).message)
        }
      switchPlan(freshId, [...config.plans, next])
    }
  }
  async function confirm() {
    if (blocked) return
    if (dialog === '重命名' || dialog === '行内重命名') {
      if (!name.trim()) return
      state.update({
        ...config,
        plans: config.plans.map((t) =>
          t.id === target
            ? { ...t, name: name.trim() }
            : t.id !== plan.id
              ? t
              : { ...t, instances: items.map((i) => (i.id === target ? { ...i, name: name.trim() } : i)) },
        ),
      })
    }
    if (dialog === '删除方案' && config.plans.length > 1) {
      const next = config.plans.filter((t) => t.id !== target)
      switchPlan(target === plan.id ? next[0].id : plan.id, next)
    }
    if (dialog === '确认提交成果' && !submitReason) await state.run('submit')
    ask('')
  }
  function refreshSupport(change: Partial<Plan>) {
    if (blocked) return
    patch(change)
    pickBar(undefined)
    showSupports(true)
    overhang(true)
    void state.run('check')
  }
  function removeBar(idx: number) {
    const bar = check?.supports[idx]
    if (!bar) return
    const [x, y, , z] = bar
    const match = plan.add.findIndex((pt) => Math.hypot(pt[0] - x, pt[1] - y) < s.spacing / 2)
    refreshSupport(
      match >= 0 ? { add: plan.add.filter((_, n) => n !== match) } : { block: [...plan.block, [x, y, z]] },
    )
  }
  function locate(n: number) {
    const issue = check?.issues[n]
    if (!issue) return
    jump('模型检查')
    setBodies(true)
    highlight(n)
    overhang(issue.kind === 'overhang')
    requestAnimationFrame(() => scene.current?.focusIssue(issue))
  }
  function togglePath(kind: Kind) {
    hide((prev) => (prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]))
  }
  function choose(n: string) {
    if (report && !['打印报告', '提交审核', '返回打印准备'].includes(n))
      show(inTask ? '打印进度' : preview ? '切片结果' : readonly ? '最终成果' : '打印方案')
    if (inTask && ['设备信息', '打印进度', '打印文件', '打印记录'].includes(n)) {
      if (n === '打印进度') {
        execution.inspect(false)
        play(false)
      }
      show(n)
      expand()
      return
    }
    const path = kinds.find((k) => n === 'path-' + k)
    if (path) {
      togglePath(path)
      return
    }
    const direction = zUpFaces.find((f) => f.name + '视图' === n)
    if (direction || n === '等轴测') {
      scene.current?.adapter.direction(direction?.normal || [1, -1, 1])
      return
    }
    switch (n) {
      case '返回打印方案':
        jump('最终成果')
        return
      case '适配视图':
        scene.current?.fit()
        return
      case '切换透视视图':
      case '切换正交视图':
        projection(!perspective)
        return
      case '坐标轴':
        setAxes(!axes)
        return
      case '成型范围':
        setEnvelope(!envelope)
        return
      case '标尺':
        setRuler(!ruler)
        return
      case '模型':
        setBodies(!bodies)
        return
      case '打印平台':
        setBed(!platform)
        return
      case '平台网格':
        setGrid(!grid)
        return
      case '三角网格':
        setWire(!wire)
        return
      case '显示支撑':
        showSupports(!supportVisible)
        return
      case '悬空区域':
        overhang(!showOverhang)
        return
      case '选取三角面':
      case '选取对象':
      case '两点距离':
      case '三点角度':
        activate(n)
        setPoints([])
        setFace(undefined)
        return
      case '清空选区':
      case '结束测量':
      case '退出工具':
        activate('')
        setPoints([])
        setFace(undefined)
        pickBar(undefined)
        highlight(undefined)
        if (n === '清空选区') {
          select('')
          if (pane === '打印对象') show('打印方案')
        }
        return
      case '网格信息':
        show(n)
        expand()
        return
      case '模型检查':
        jump(n)
        overhang(true)
        expand()
        if (!readonly) void state.run('check')
        return
      case '移动':
      case '旋转':
      case '放置':
      case '方向建议': {
        const id = item?.id || items.find((i) => i.visible && !i.locked)?.id
        jump(n === '方向建议' ? n : '打印对象', id)
        activate(n)
        expand()
        return
      }
      case '自动排版':
        jump('打印方案')
        instances(items, true)
        return
      case '打印设置':
        jump(n)
        expand()
        return
      case '支撑':
        jump(n, '', 'support')
        showSupports(true)
        overhang(true)
        expand()
        if (!check && !readonly && items.length) void state.run('check')
        return
      case '悬空检查':
      case '支撑检查':
        overhang(true)
        show('支撑')
        activate(n)
        void state.run('check')
        return
      case '自动支撑':
        activate(n)
        refreshSupport({ settings: { ...s, support: true } })
        return
      case '添加支撑':
      case '删除支撑':
      case '禁止支撑区域':
        activate(tool === n ? '' : n)
        show('支撑')
        showSupports(true)
        return
      case '清空支撑':
        activate('')
        refreshSupport({ settings: { ...s, support: false }, add: [], block: [] })
        return
      case '返回打印准备':
        jump(readonly ? '最终成果' : '打印方案')
        overhang(false)
        return
      case '开始切片':
        play(false)
        activate('')
        load(undefined)
        expand()
        void state.run('slice').then((ok) => {
          if (ok) {
            jump('切片结果', '', 'preview')
            seek(1)
            stack(true)
          } else jump('模型检查')
        })
        return
      case '切片结果':
        if (stats) {
          jump(n, '', 'preview')
          go(1)
        }
        return
      case '单层显示':
      case '累计显示':
        stack(n === '累计显示')
        return
      case '上一层':
      case '下一层':
        go(layer + (n === '上一层' ? -1 : 1))
        return
      case '路径预览':
        trace(!byPath)
        advance(byPath ? 1 : 0)
        play(!byPath)
        show('切片结果')
        return
      case '播放':
        if (!playing && layer === total && fraction === 1) {
          seek(1)
          advance(byPath ? 0 : 1)
        }
        play(!playing)
        return
      case '打印报告':
        play(false)
        if (result?.report) show(n)
        else if (stats && !readonly)
          void state.run('report').then((ok) => {
            if (ok) show(n)
          })
        return
      case '提交审核':
        if (!submitReason) ask('确认提交成果')
        return
    }
  }
  function onPick(hit: Hit | null) {
    if (spatial?.placing) {
      if (hit && pane !== '上游模型')
        spatial.onPick({
          kind: 'print',
          field: preview ? 'layer' : 'model',
          ...(preview ? { layer } : { instanceId: hit.id }),
          point: hit.point,
          camera: hit.camera,
          target: hit.target,
        })
      else void MessagePlugin.info('请在打印对象、切片或打印报告上定位。')
      return
    }
    if (!hit) {
      if (!tool && mode === 'setup' && ['打印对象', '上游模型', '网格信息', '方向建议'].includes(pane)) {
        // Deselect without jump(), which also refits the print bed.
        select('')
        inspect('')
        show('打印方案')
      }
      return
    }
    const obj = items.find((i) => i.id === hit.id)
    if (tool === '两点距离' || tool === '三点角度') {
      setPoints([...(points.length === (tool === '三点角度' ? 3 : 2) ? [] : points), hit.point])
      return
    }
    if (tool === '选取三角面') {
      setFace(hit)
      return
    }
    if (supportMode) {
      if (hit.mark !== undefined && tool === '删除支撑') {
        const key = hit.block ? 'block' : 'add'
        refreshSupport({ [key]: plan[key].filter((_, i) => i !== hit.mark) })
      } else if (hit.support !== undefined) {
        if (tool === '删除支撑') removeBar(hit.support)
        else pickBar(hit.support)
      } else if (obj && (tool === '添加支撑' || tool === '禁止支撑区域')) {
        const key = tool === '添加支撑' ? 'add' : 'block'
        refreshSupport({ [key]: [...plan[key], hit.point.map(round)] })
      }
      return
    }
    if (preview || inTask) return
    if (pane === '上游模型') {
      if (hit.id === source) expand()
      return
    }
    if (!obj) return
    expand()
    if (tool === '放置' && !blocked && !obj.locked) {
      modify(obj, { position: [obj.position[0], obj.position[1], 0], rotation: placeFace(obj, hit.normal) })
      activate('')
    }
    select(obj.id)
    show('打印对象')
  }
  const focus = useRef('')
  useEffect(() => {
    if (!spatial?.focusRequest || !state.loaded) return
    const a = spatial.marks.find((m) => m.id === spatial.selectedId)?.anchor
    const key = props.presentation?.result.id + '-' + spatial.focusRequest
    if (a?.kind !== 'print' || focus.current === key) return
    focus.current = key
    if (a.field === 'report') {
      play(false)
      show('打印报告')
    } else {
      if (a.field === 'layer') {
        jump('切片结果', '', 'preview')
        go(a.layer || 1)
        stack(false)
        hide([])
      } else {
        jump('打印对象', a.instanceId)
        if (a.instanceId) toggle((v) => ({ ...v, [a.instanceId!]: true }))
      }
      scene.current?.locate(a)
    }
  }, [spatial?.focusRequest, state.loaded, spatial?.selectedId])
  const previous = useRef(readonly)
  useEffect(() => {
    if (!state.loaded || previous.current === readonly) return
    previous.current = readonly
    if (readonly && !spatial?.selectedId) jump('最终成果')
  }, [state.loaded, readonly])
  const request = useRef(0)
  useEffect(() => {
    if (props.submitRequest && props.submitRequest !== request.current && state.loaded && !readonly) {
      request.current = props.submitRequest
      if (submitReason) void MessagePlugin.warning(submitReason)
      else choose('提交审核')
    }
  }, [props.submitRequest, state.loaded, readonly])
  useEffect(() => {
    if (!state.loaded) return
    if (
      (!stats && mode === 'preview') ||
      (pane === '打印报告' && !result?.report) ||
      (selected && !item) ||
      (!readonly && pane === '最终成果')
    )
      jump('打印方案')
  }, [stats, pane, selected, item, mode, state.loaded, readonly, result?.report])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        document.querySelector('.print-editor')?.closest('[hidden]') ||
        dialog ||
        execution.modal ||
        props.panel ||
        props.presentation?.panel ||
        (e.target instanceof HTMLElement &&
          e.target.closest('input,textarea,select,[contenteditable=true],.t-dialog,.t-input-number'))
      )
        return
      const k = e.key.toLowerCase()
      if (e.metaKey || e.ctrlKey) {
        if (!['s', 'z', 'y'].includes(k) || readonly) return
        e.preventDefault()
        if (k === 's') void state.save()
        else (k === 'y' || e.shiftKey ? state.redo : state.undo)?.()
      } else if (k === 'escape') {
        play(false)
        if (report) show(inTask ? '打印文件' : preview ? '切片结果' : '打印方案')
        else choose(!tool && mode === 'setup' && pane === '打印对象' ? '清空选区' : '退出工具')
      } else if (k === 'f') choose('适配视图')
      else if (k === 'f2' && !blocked) {
        e.preventDefault()
        planAction('重命名', item?.id || plan.id)
      } else if (k === 'delete' && !blocked) {
        if (supportMode && supportIndex !== undefined) removeBar(supportIndex)
        else if (item && pane === '打印对象') planAction('删除实例', item.id)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const measure = points.map((v) => new Vector3(...v))
  const reading =
    measure.length === 2
      ? round(measure[0].distanceTo(measure[1])) + ' mm'
      : measure.length === 3
        ? round((measure[0].sub(measure[1]).angleTo(measure[2].sub(measure[1])) * 180) / Math.PI) + '°'
        : ''
  return {
    props,
    execution,
    inTask,
    liveLayer,
    p,
    plan,
    config,
    items,
    item,
    src,
    s,
    result,
    stats,
    check,
    readonly,
    spatial,
    pane,
    mode,
    tool,
    selected,
    source,
    inspect,
    expand,
    jump,
    show,
    menu,
    context,
    dialog,
    ask,
    name,
    rename,
    target,
    grid,
    wire,
    envelope,
    axes,
    ruler,
    bodies,
    platform,
    supportVisible,
    showOverhang,
    perspective,
    issue,
    supportIndex,
    points,
    face,
    reading,
    scene,
    displayPlan,
    layer: liveLayer ?? layer,
    go,
    cumulative,
    hidden,
    togglePath,
    playing,
    play,
    byPath,
    fraction,
    speed,
    rate,
    layers,
    reload,
    preview,
    supportMode,
    report,
    busy,
    blocked,
    status,
    checkStatus,
    submitReason,
    patch,
    instances,
    modify,
    quantity,
    switchPlan,
    planAction,
    confirm,
    refreshSupport,
    removeBar,
    locate,
    choose,
    onPick,
    state,
  }
}
export type Editor = ReturnType<typeof usePrintEditor>
