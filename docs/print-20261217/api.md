# 3D 打印工作区接口

2026-12-17 · 科立沃 A 方案 V3.8 · 本地开发验证

请求前缀为 `/api/admin/business/`。沿用当前登录会话和同源校验。POST 请求发送 JSON，包含 `X-CliniVol-Request: 1`，请求体上限 2 MiB。客户端字段见 [types.ts](../../src/print/types.ts)，权限与审核流程见 [业务说明](business.md)。

## 工程与文件

| 方法 | 路径 | 参数 | 响应 |
| --- | --- | --- | --- |
| GET | `print-project` | `taskId`，可选 `resultId`、`version` | `Project` |
| GET | `print-file` | `taskId`、`kind`，按文件类型提供 `planId`，可选 `resultId`、`version`、`rev` | 文件内容 |
| POST | `print-save` | `{taskId, revision, config}` | 已保存的 `Project` |
| POST | `print-run` | `{taskId, revision, action}`，操作可选 `check`、`slice`、`report` | 包含 `job` 的 `Project` |
| POST | `print-cancel` | `{taskId, jobId}` | 取消当前计算后的 `Project` |
| POST | `print-device` | `{taskId, revision, action, jobId?}`，操作可选 `prepare`、`cancel` | 包含 `device.jobs` 的 `Project` |
| POST | `print-submit` | `{taskId, revision}` | `{resultId, version}` |

- 设计师用 `taskId` 读取工作工程。查看已提交快照时须同时传入该打印任务的 `resultId` 和 `version`。快照只包含本轮提交的方案。工程的 `source.resultId` 和 `source.version` 指向获批 CAD，不能用于查询打印快照。
- 首次读取返回默认方案和 `revision=0`。保存、开始计算、完成计算、取消、创建或取消本地作业都会更新修订号。写入时使用最近一次服务响应的 `revision`。文件查询中的 `rev` 也对应此修订号。
- `config.activeId` 指定当前方案。计算、准备作业和提交只作用于该方案。各方案结果位于 `results[planId]`，包括可选的 `check`、`stats`、`report` 和 `stale`。服务端只接收配置，不接受客户端提供的计算结果或文件引用。
- 启动计算后轮询 `print-project`，核对 `job.id`。状态为 `running`、`done`、`failed` 或 `cancelled`。失败原因见 `job.error`。计算时允许取消，禁止并发保存同一工程。服务重启后，上次未结束的作业会提示中断，可重新运行。
- `print-device` 的 `prepare` 需要有效切片。取消时传入对应的本地作业 ID。当前 `device.status` 为 `unconfigured`，作业仅有 `prepared` 和 `cancelled`。本地准备不会向设备发送文件，方案失效时对应准备作业自动取消。

| 文件类型 `kind` | 是否需要 `planId` | 内容 |
| --- | --- | --- |
| `layers` | 是 | JSON 数组 `Layer[]`，每层包含 `z` 和 `paths` |
| `gcode` | 是 | G-code 试验文件，按附件下载 |
| `report` | 是 | 可内嵌查看的打印准备 PDF |
| `fea-report` | 否 | 上游已审核的有限元报告 PDF |
| `fea-data` | 否 | 上游已审核的有限元结果 JSON |

每条路径为 `[kind, [x1, y1, x2, y2, ...]]`。外壁、内壁、填充、表层、支撑、空移对应 `outer`、`inner`、`fill`、`skin`、`support`、`travel`。未选择有限元的订单没有对应的分析文件。

## 方案字段与验证预设

`Config` 包含 1 至 16 个方案。每个方案最多 60 个实例，计算前至少有一个实例。方案与实例名称最多 120 字，`notes` 最多 2000 字。实例通过 `objectId` 引用当前订单的获批 CAD 实体。位置为旋转后的包围盒 XY 中心和底面 Z，按右手坐标系 Z 向上，平台最小点为原点。旋转使用 XYZ 欧拉角，单位为度。`add`、`block` 分别保存手动支撑点和禁用支撑点的世界坐标，各最多 1000 个点。

| 设置 | 可选范围 | 默认值 |
| --- | --- | --- |
| `device`、`bed` | FDM-220 对应 220 × 220 × 250 mm，FDM-300 对应 300 × 300 × 300 mm | FDM-220 |
| `material` | PLA 或 PETG，线径固定 1.75 mm | PLA |
| `layer` | 0.1、0.2、0.3、0.4 mm，须小于喷嘴直径 | 0.2 mm |
| `nozzle` | 0.4、0.6、0.8 mm | 0.6 mm |
| `infill` | 0–100% | 15% |
| `speed` | 10–120 mm/s | 50 mm/s |
| `price` | 0–10000 元/kg | 100 元/kg |
| `support` | 布尔值，控制自动支撑 | 关闭 |
| `angle` | 20–80°，整数 | 45° |
| `spacing` | 2–12 mm | 4 mm |
| `gap` | 0–1 mm | 0.2 mm |

## 计算服务

[compute.mjs](../../server/print/compute.mjs) 导出异步函数 `compute(input, signal)`。`input` 包含 `action`、`plan`、`models` 和 `meta`。`signal` 为 `AbortSignal`。服务端从当前任务取得 CAD 网格和来源信息，并传入订单、项目、操作者、生成时间及上游版本。

| 操作 | 输入与输出 |
| --- | --- |
| `check` | 返回 `{check}`，含检查问题、各实例悬空面、支撑预览和模型高度。 |
| `slice` | 执行检查与切片，返回 `{check, stats, layers, gcode}`。G-code 为 Buffer，统计单位依次包含层数、毫米、克、秒和元，`filament` 为耗材长度，单位为毫米。 |
| `report` | 复用与当前方案匹配的检查、切片统计、归档路径和 G-code 校验值，返回 `{pdf: Buffer, pages: number}`。页数用于审核定位校验。 |

本地最多同时运行两项计算，单项超时为 120 秒。文件与工程分别归档，读取时验证订单、任务、文件用途和 SHA-256。失效切片不能继续导出、提交或准备作业。

## 审核定位

打印审核沿用 `review-collaboration`、`review-comment` 和 `review-result`。创建意见时，`anchor.kind` 固定为 `print`。每条意见绑定原成果 ID、版本和报告文件哈希。

| `anchor.field` | 定位字段 |
| --- | --- |
| `model` | 方案内的 `instanceId` 与平台坐标 `point: [x, y, z]` |
| `layer` | 从 1 开始的 `layer`，可附平台坐标 `point` |
| `report` | `reportPoint: {page, x, y}`，页码从 1 开始，x、y 均为 0 到 1 的页面相对坐标 |

模型与分层意见可一并保存 `camera` 和 `target` 三维坐标。提交时需已生成有效的切片和报告。退回后应根据意见调整方案或工程说明、更新报告，处理完定位意见后再提交。批准仅锁定数字方案与试验文件，订单仍处于「处理中」。

常见 HTTP 错误包括未登录 401、权限不足 403、缺少文件 404、来源或修订冲突 409、请求过大 413、参数无效 422、队列已满 429。异步计算错误以 `job.status` 与 `job.error` 为准。
