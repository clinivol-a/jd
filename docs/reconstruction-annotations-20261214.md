# CliniVol A V3.8 · 三维重建与 CAD 标注交接

2026-12-14 · `dev-handoff-v3.8-20261214-r3` · 基于 R2 `e5722dc` · [设计规范入口](../design-system/README.md) · [交互规则](../design-system/professional-handoff-20261211.md#工程标注与正式版本交接) · [字段字典](product/field-dictionary.md)

## 从销售到有限元输入

销售上传订单影像，组长完成任务分配。三维重建工程师进入任务后，系统从可用序列自动生成工作模型。工程师在「测量」中取点并确定交付范围，在「确认提交成果」中核对 STL 和关联标注。医生按正式版本审核。退回后可以修改参数、重新取点并另交新版本。通过后 STL 与工程标注一起锁定，CAD 读取获批版本。

CAD 的「参考模型」下新增只读「上游标注」。设计师可以定位、查看属性、逐条显隐，也可在 B 区「显示」菜单切换全部上游标注。CAD 提交仍只选设计实体。CAD 审核通过后，有限元读取已批准的 CAD 成果。当前验证到有限元输入，未扩展求解和打印工作区。

**上线注意**　CAD「载入模型」「移除模型」和三维重建「载入影像」仅用于本地测试。正式环境从业务关联加载数据，标题栏只保留搜索和收起。不要把测试入口作为交接条件。

## 为什么 CAD 没有上游标注

1. 设计师打开已分配、可编辑的三维重建任务，等待有效影像生成工作模型。模型出现在「影像与模型 → 分割结果」。旧版锁定成果如果只归档了 STL，可能只有「最终成果」可看。
2. 选中工作模型，在右栏「测量」选择「标注点」或「测量距离」，在三维表面取点。选中条目，勾选「随模型提交此标注」，等保存完成。
3. 提交对应模型时展开「关联标注」核对明细。医生通过该版本后，CAD 才能读取随该版本交付的标注。医生的「添加建议」进入审核意见，单独保留。
4. 在 CAD「参考模型 → 上游标注」定位，检查单项的眼睛图标和顶部「显示」菜单内的总开关。没有可交付标注时隐藏分组和开关。对照订单、版本和模型文件核查，禁止修改历史审核快照来补数据。

## 代码变更

下表中同一行的文件均相对于第一列目录。另更新本说明、`design-system/README.md`、`design-system/professional-handoff-20261211.md`、`docs/product/field-dictionary.md`。

| 目录 | 文件 | 主要责任 |
| --- | --- | --- |
| `src/` | `App.tsx` | 选择序列、工作模型、正式版本和标注。同步工具和提交状态 |
| `src/review/` | `SeriesPanel.tsx`、`seriesDelivery.css` | 影像与模型三目录、状态、搜索、标注定位 |
| `src/reconstruction/` | `useSourceImaging.ts`、`SourceImagingViews.tsx`、`sourceImaging.css`、`AutomaticReconstruction.tsx`、`SavedReconstructionModel.tsx` | 体数据、切片重试、任务轮询、恢复工作模型与正式预览 |
| `src/reconstruction/` | `engineeringAnnotations.ts`、`useEngineeringAnnotations.ts`、`ReconstructionProperties.tsx`、`reconstructionProperties.css` | 表面取点、测量、保存与重试、交付选择及对象属性 |
| `src/sales/business/` | `ReadOnlyModel.tsx` | 共用三维视窗中的射线取点、投影与居中定位 |
| `src/business/` | `ResultSubmissionDialog.tsx`、`SharedSubmissionDialog.tsx`、`SharedResultPreview.tsx`、`resultSubmission.css` | 候选、关联标注、版本校验及审核快照 |
| `src/cad/` | `cadLoading.ts`、`CadScene.ts`、`AnnotationOverlay.tsx`、`CadUpstreamAnnotations.tsx`、`CadWorkspace.tsx`、`CadToolbarTools.tsx`、`cad.css` | 核对上游、图形与模型变换、只读分组、属性、显隐偏好 |
| `server/imaging/` | `worker.py`、`surface.py` | 标记源空间、统一毫米、导出 LPS 坐标 |
| `server/admin/` | `http.mjs` | 业务接口路由 |
| `server/unified/` | `reconstructionJobs.mjs`、`reconstruction.mjs`、`reconstructionAnnotations.mjs`、`files.mjs` | 计算和缓存、源数据及几何校验、标注持久化、组合 STL |
| `server/unified/` | `service.mjs`、`formalResults.mjs`、`professionalReview.mjs`、`cadResults.mjs`、`taskActivation.mjs` | 提交事务、快照锁定、审核权限、CAD 引用和按分配状态激活下游 |
| `tests/` | `reconstruction-annotations-20261214.test.mjs`、`cad-upstream-annotations.test.mjs` | 多序列、来源、越权、版本与三维变换回归 |
| `tests/browser/` | `reconstruction-ct-20261214.mjs`、`reconstruction-annotations-20261214.mjs` | 使用获准的本地真实影像测试 API 及浏览器交互 |

## 接口与数据边界

以下路径使用 `/api/admin/business/` 前缀，沿用会话、写请求头和现有权限控制。新增写接口为 `reconstruction-annotations`。

| 方法与路径 | 请求 | 数据或校验 |
| --- | --- | --- |
| GET `reconstruction-status` | `taskId`、可选 `seriesId` | 返回当前任务的 `job`、`model`、有效 `models` 与跨序列等待标志。每个工作对象带标注及修订号 |
| POST `reconstruction-generate` | `taskId, assetId, seriesId, method, threshold?` | 自动或按参数重建，复用匹配缓存。新模型通过校验后才改当前指向 |
| GET `reconstruction-model` | `taskId, fileId` | 校验当前任务、所有者、序列、体素文件及 STL 后返回几何 |
| POST `reconstruction-annotations` | `taskId, fileId, annotationRevision, annotations[]` | 用当前修订号保存完整列表。每项含 `id, name, type, points, deliver`。服务端校验、重算距离和角度，返回含新修订号的 `model` |
| POST `reconstruction-submit` | 任务 `id, version`，`artifact` 内含幂等 ID、`version="server"`、首个文件引用与 `models[]` | 每个引用传 `fileId, annotationRevision`。事务内校验工作对象，生成正式版本，只冻结勾选模型中允许交付的标注 |
| GET `result-preview` 与 `result-file` | `resultId, version` | 校验成果归属和文件哈希。预览返回对应网格、来源及交付标注，文件接口返回归档文件。CAD 快照解析上游前独立核验访问权 |
| POST `review-result` | 原成果 ID、成果版本、修订号与审核决定 | 退回保留快照。通过后锁定，并按分配和上游完成状态激活下游 |
| POST `cad-submit`、GET `task-input-preview` | 既有 CAD 工程与交付对象、有限元任务 ID | 继续按正式 CAD 版本交接。有限元输入只包含 CAD 交付模型 |

标注以原 STL 的 LPS 毫米坐标保存。NiBabel 输出的世界坐标使用 RAS，导出时同步翻转仿射矩阵前两行的方向和原点。CAD 投影先减 STL 中心，再应用参考模型的世界变换与相机。切换版本时按成果 ID、版本、文件 ID 和 SHA-256 重新校验。旧正式版本不重写。旧工作几何若无法通过空间核验，需用原始影像重新生成。

单项保存请求过期时拒绝覆盖。模型外点、重复点、来源不符、跨单提交、锁定后改写都应失败。服务端按 0.01 mm 容差校验采样点到当前表面的距离。区域边界按各表面取点连线，距离为三维直线距离。

## 开发复测

1. 在隔离环境使用获准的影像文件，将 `CLINIVOL_QA_CT_ZIP` 指向本机验收 ZIP。先安装项目依赖及影像处理环境。浏览器测试复用本地 5278 端口的 A 方案 Vite 服务。如 Playwright 安装在工程外，用 `CLINIVOL_QA_PLAYWRIGHT` 指定其 ESM 入口。
2. 运行以下命令。标注浏览器脚本还需用 `CLINIVOL_QA_CT_SHA256` 配置本地授权样本的预期 SHA-256。脚本中取点位置依赖样本、视窗和初始相机，更换样本需重新校准。请预装 Playwright 和 Chromium，预留至少 800 MiB 临时空间。仓库不分发原始影像及其指纹。脚本创建独立账号与订单运行库，结束自动回收。只在本机私有证据目录留存选定截图及摘要。
3. 检查工程标注与医生意见相互独立、V01 退回后仍可回看、V02 通过后 CAD 文件一致、单项隐藏在总开关切换及刷新后保留。无标注订单不显示分组和开关。切片失败重试不应重复重建。

```sh
pnpm run build
node --test tests/reconstruction-annotations-20261214.test.mjs tests/cad-upstream-annotations.test.mjs
node tests/browser/reconstruction-ct-20261214.mjs
node tests/browser/reconstruction-ct-20261214.mjs --browser
node tests/browser/reconstruction-annotations-20261214.mjs
```

## 已验证范围与限制

- 本轮从真实 185 层 CT 计算两版 STL。300 HU 得到 72,776 面，350 HU 得到 42,554 面。验证了医生退回、复审通过、CAD 读取、CAD 成果再送审、有限元接收和跨订单隔离。销售上传、分配、CAD 成果提交及有限元交接使用真实业务接口。重建、标注、医生审核和 CAD 查看另做浏览器验证。
- 基础重建使用阈值、降采样、最大连通域和表面提取。当前仅归档 STL、参数和标注。没有持久化体素蒙版，未开放蒙版编辑或二维工程标注。此为工程联调，未经临床精度验证。
- 多模型合并仅限同一资产且具有一致的 DICOM 空间参考系，单次最多 30 项，合计不超过 40 万面，沿用文件体积限制。NIfTI 未声明空间单位时按毫米解释。多序列及 NIfTI 使用独立测试数据验证。
- 单个工作模型最多 256 条标注、合计 1,024 个点位，单个区域边界为 3 至 128 点。重新生成不同的几何不会自动迁移旧标注。
