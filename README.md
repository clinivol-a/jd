# CliniVol A V3.8 · 2026 年 12 月 23 日开发交付 R2

固定标签 `dev-handoff-v3.8-20261223-r2` · 分支 `codex/developer-handoff-20261223`。请从标签新建开发分支。

[R2 变更与复测](docs/HANDOFF_20261223_R2_CHANGES.md) · [与 12 月 23 日首版对比](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261223...dev-handoff-v3.8-20261223-r2) · [首版变更](docs/HANDOFF_20261223_CHANGES.md) · [启动指南](START_HERE.md)

## 当前进度

**本轮复测入口**　先按[启动指南](START_HERE.md)启动本地集成服务。销售用程叙白登录，从「订单管理 → 新建订单」选择手动、报告或 PACS，使用合成资料提交后可回查业务编号。设计师用陈屿登录，从「我的项目 → 体验重建」打开预置 CT、蒙版和模型。演示工程按账号和项目独立保存，不进入订单审核。OCR 和 PACS 为本地模拟。

下游阶段沿用上版验证范围。

**本地已验证打印方案审核及执行软件流程，设备动作使用隔离测试回执。** 销售建单 → 组长确认影像、按阶段分配 → 设计师开始三维重建与医生审核 → CAD 设计与医生审核 → 有限元计算、生成报告 → 医生退回 → 设计师修改、重算并重提 → 医生复核通过 → 3D 打印准备、真实切片、自动报告与审核 → 获授权人员创建打印任务 → 核对设备与文件 → 按回执显示进度并归档。

- [有限元分析](docs/fea-20261214.md)支持单实体线性静力计算、云图查询和报告定位。3D 打印任务可接收原始获批 CAD 几何及匹配的有限元资料。已接入 PrusaSlicer 生成并回读试验 G-code。开发验证文件禁止用于实机下发。尚未对接厂商设备，测试回执不推进真实生产或关闭订单。
- 三维重建按确认的序列分别保存蒙版、模型和测量，增加历史文件、Mesh 编辑和[本地分割模型](docs/RECONSTRUCTION_LOCAL_MODELS.md)。四个专业工作区统一[属性栏交互](docs/review-1221/panels.md)。
- 当前为原型验证。运行环境、工程输入限制和测试覆盖范围见[项目进度](docs/PROJECT_STATUS.md)。

## 开发接入

[新同事启动指南](START_HERE.md) · [设计规范总目录](design-system/README.md) · [成果交接与审核](design-system/professional-handoff-20261211.md) · [工程约定](AGENTS.md)

使用 Node.js 24、pnpm 11.25.0 和 Python 3.12。完整启动前依次执行 `pnpm imaging:setup`、`pnpm fea:setup` 和 `pnpm print:setup`。按需另装器官或足骨权重，分别运行 `pnpm run imaging:organs` 或 `pnpm run imaging:feet`。原机账号、业务库、原始影像和权重不随本次交付分发。

**上线前**，确认 CAD 与有限元模型树的「移除模型」「载入模型」、三维重建影像序列的「载入影像」均隐藏，单独核查影像序列标题栏「打开工程」的访问范围。[测试入口与验收要求](docs/tree-interactions-20261211/DEVELOPER_HANDOFF.md)

## 历史交付记录

- [2026-12-16](docs/HANDOFF_20261216_CHANGES.md) 使用 `dev-handoff-v3.8-20261216`，完成有限元审核锁定与三维重建五类工具栏，打印阶段当时仅接收资料。

- [2026-12-14 R3](docs/HANDOFF_20261214_CHANGES.md) 使用 `dev-handoff-v3.8-20261214-r3`，完成三维重建工程标注向 CAD 交接、CAD 审核锁定和有限元接收预览。


> **开发交付（2026-12-08）**：先读[本次开发交付](docs/HANDOFF_20261208_DEVELOPMENT.md)及[最新四项收尾验收](docs/final-four-20261208/REPORT.md)。分支 `codex/developer-handoff-20261208`，固定Tag `dev-handoff-v3.8-20261208`。本分支禁用自动部署，原机私有数据和登录不随Git上传。
>
> 旧版启动要求仅适用于当时的依赖。本版请按[新同事启动指南](START_HERE.md)配置环境。

以下保留历史交付和原型说明；涉及旧的端口、角色范围、未接DICOM、清空本地存储等描述，不作为当前操作依据。

> **最新验收（2026-12-04）**：先读[START_HERE](START_HERE.md)及[最终报告](docs/final-review-20261204/REPORT.md)。488项测试通过，保留9笔历史源影像限制清单；早期交付说明作为历史保留。本轮未部署。

> **最新全模块开发交付（2026-11-27）**：请先阅读 [本次开发交付说明](docs/HANDOFF_20261127_ALL_MODULES.md)。分支 `codex/developer-handoff-20261127`，固定版本 `dev-handoff-20261127`，包含设计师、销售、管理员、账号及配套本地服务的当前全部源码。下文 V1/V2 的范围和状态为历史记录，以本次说明为准。本分支禁用 Git 自动部署，交付不代表生产系统已完成。

> **第二次设计交付（2026-11-23）**：开发请先读 [V2交付说明](docs/HANDOFF_20261123_V2.md) 与 [设计师V1→V2差异](docs/DESIGNER_DELTA_V1_TO_V2.md)。设计师端按增量合并，不覆盖已开发代码；销售与账号交互为本轮新增交付。**超级管理员UI未定稿，不作为开发基准。** 下文及旧交付文档中的历史发布/认证状态不代表V2现状。运行私有数据不随源码上传，本分支不自动部署。

# CliniVol Web UX Prototype

面向专业工程师的 CliniVol A 桌面交互原型。平台层使用 TDesign React；新版首页聚合手术项目，三维重建和 CAD 保持独立任务身份。默认亮色，保留已有深色偏好；设计基准见 design-system/。

## 本地运行

```bash
pnpm install
pnpm dev
```

浏览器打开终端显示的 Local URL。生产构建：

```bash
pnpm build
```

## 核心验证路径

1. 首页「我的项目」按项目编号进入详情；日期筛选只影响项目表。
2. 任务006已完成，可只读查看重建成果；任务007可继续CAD设计。
3. 任务004待审核，任务005因上游未通过而不可进入。
4. 通知、最近项目和完整项目列表进入同一项目详情，再由设计阶段进入专业工作区。
5. 专业工作区真实编辑继续走既有自动保存与提交审核；审核退回后在同一意见串处理。
6. 任务Tab关闭只关闭工作区视图，不删除任务或工程。

## 组件边界

- TDesign：平台卡片、项目/任务表格、导航、按钮、标签、表单、通知抽屉和弹窗。
- 自主专业布局：固定单排工具栏、Patient/Study/Series、四视图、对象属性、CAD参数面板与模型树。
- 统一基础：src/design-system/ 的Token、图标适配与规范文档。

## 说明

- 所有患者、订单与审核信息均为模拟数据。
- 原型不解析 DICOM，也不执行真实分割、重建或医学计算。
- 四视图中的灰阶图形、交叉线、模型、测量数据与性能信息均为演示效果。
- 浏览器状态使用 `localStorage` 保存；如需恢复初始数据，可清除当前站点的本地存储。

## A正式升级集成（2026-11-03）

本集成以A的`9d9f7f300952c1630059dfcf8abf562a5f4fc873`为基底，只迁入确认的项目页面、路由、日期及只读适配。没有导入E*扩展任务、实验存储、实验Vercel绑定或部署配置；CAD工程/快照与A原localStorage键保留。

- 备份Tag：`backup/a-before-project-dashboard-20261103`。
- 原目录与分支保持不变：`clinivol3d-v2-web-ux-clinivol3d-v2` / `codex/clinivol-a-cad-view-controls`。
- 集成worktree：`clinivol-a-dashboard-design-system-v1`。
- 集成分支：`codex/a-dashboard-design-system-v1`。
- 项目页面：`#home`、`#projects`、`#project/订单ID`；专业工作区继续使用`#workspace/任务ID`和`#cad/任务ID`。
- `#task/任务ID`旧入口兼容转向所属项目；底层任务身份不删除。
- 浅色/深色与字体、Icon等规范以`design-system/`四份Markdown为准；先读AGENTS。
- 首页五卡与可点击任务列表使用同一权限和月份范围，按实际专业任务计算，不叠加无明细的历史12项。当前固定目录种子本月测试为4/2/2/2/6。
- 医院为本原型已知订单的demo元数据，不代表真实客户合作；production记录无医院时显示空值。

### 安全恢复（不覆盖或删除当前工作）

原A目录和分支仍可直接运行，不需reset。若要额外恢复一份干净备份：

```bash
git show --no-patch backup/a-before-project-dashboard-20261103
git worktree add -b codex/a-restored-20261103 ../clinivol-a-restored-20261103 backup/a-before-project-dashboard-20261103
```

该命令建立另一可运行目录，不改当前集成分支、不丢弃未提交文件。不要执行reset --hard或clean -fd。

### 验证与本地预览

```bash
node scripts/check-a-integration.mjs
node scripts/check-design-system.mjs
node scripts/check-cad-history.mjs
pnpm run build
pnpm exec vite preview --host 127.0.0.1 --port 4194 --strictPort
```

本地集成地址：http://127.0.0.1:4194/。4192原A和4193实验服务保持隔离；本轮没有线上部署授权，不调用发布工具。

### 能力边界

- AI十项开放正常颜色参数入口；无真实计算服务时如实反馈，不产生虚假医学结果。
- 蒙版体积与统计已移至视图，缺体素蒙版而禁用。
- STL属性统计已移至视图；任务006关联现有真实STL资源时可读取三角面、包围盒与文件大小；没有实际文件的任务禁用。没有伪造体积数据。
- 医学DICOM、原有分割及CAD仍是此前确认的交互原型能力；不新增专业几何算法或宣称临床/制造可用。
- Dark品牌绿、官方Dark非品牌值、独立Info双主题蓝阶及官方三级阴影已于2026-11-03确认，见design-system/tokens.md及figma-variable-mapping.md。本轮已同步CSS/JSON运行实现；未修改Figma。面性统计Icon不伪装成线性，复杂路径不伪称精确1px转角。

4194与4192是不同浏览器Origin，本地验收不会自动复制原A浏览器存储。兼容性脚本验证原A任务记录、患者字段和审核记录可用原键恢复；原A端口的数据、工程与提交快照保持不动。后续正式同源发布时继续使用原键，本轮不执行线上替换或跨Origin数据搬运。

## 正式开发交付

从[开发交付说明](docs/DEVELOPER_HANDOFF.md)开始；[页面清单](docs/SCREEN_INVENTORY.md)、[数据/接口](docs/DATA_AND_API_HANDOFF.md)、[验收](docs/ACCEPTANCE_CHECKLIST.md)、[更新与Preview](docs/RELEASE_WORKFLOW.md)。正式交付Tag为design-handoff-v1.0-20261104，完整SHA通过Git解析；线上状态以docs/VERSION.json为准，当前未发布Preview。
