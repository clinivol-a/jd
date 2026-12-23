# CliniVol A V3.8 开发入门 · 2026 年 12 月 23 日 R3

本版对应 12 月 23 日更新三维重建对话框后的 A 方案。请使用分支 `codex/developer-handoff-20261223-r3`。同日的 R2 标签保留作历史对照。

## 获取并核对源码

在新的空目录中执行以下命令，保留原有工程和本地数据。

```sh
git clone --single-branch --branch codex/developer-handoff-20261223-r3 https://github.com/clinivol-a/jd.git
cd jd
git rev-parse HEAD
git diff --exit-code origin/codex/developer-handoff-20261223-r3
```

核对交付提交号，确认差异为空。先关闭占用 5278 或 5279 的旧服务，或给新工程分配一对空闲端口。两项服务必须从同一份工程启动。

[项目进度与交付边界](docs/PROJECT_STATUS.md) · [设计规范](design-system/README.md)

## 启动前端和本地服务

建议使用 Node.js 24、pnpm 11.25.0 和 Python 3.12。影像、有限元和打印使用独立环境。已有 12 月 16 日环境的开发者请补装打印依赖。按[打印引擎说明](docs/print-engine-20261217.md)准备 PrusaSlicer 2.9.8，未自动识别时用 `CV_PRUSA_SLICER` 指定 CLI。系统依赖和中文报告字体见[有限元运行说明](docs/fea-20261214.md)。

```sh
pnpm install --frozen-lockfile
CV_IMAGING_BASE_PYTHON=python3.12 pnpm imaging:setup
CV_FEA_BASE_PYTHON=python3.12 pnpm fea:setup
CV_PRINT_BASE_PYTHON=python3.12 pnpm print:setup
CV_DEV_PORT=5278 CV_AUTH_PORT=5279 pnpm admin:dev
```

打开[本地工作台](http://127.0.0.1:5278/)。`pnpm dev` 仅启动前端。首次运行使用本机新建的运行数据，账号初始化见[安装与完整启动](docs/HANDOFF_20261208_DEVELOPMENT.md#安装与完整启动)，端口和 Python 版本沿用上方配置。请勿提交本地凭据、会话、业务库或影像。在 Git 工作副本中另运行 `node scripts/check-design-docs.mjs` 核对文档链接。

### 先验收销售建单和演示重建

仅验收这两项时，安装前端和影像依赖即可。启动命令使用 macOS / Linux shell 语法。更新代码后请重启前后端。首次安装会在本机生成以下凭据，禁止复制到群聊、Git 或打包目录。

| 角色 | 本机登录资料 | 操作 |
| --- | --- | --- |
| 销售 · 程叙白 | `.local/auth/review-r3-credentials.json` 的 `DEMO-R3-sales-central` | 订单管理 → 新建订单。手动选择医院、科室和医生，填写测试患者信息，再通过「选择文件」上传测试影像。报告上传两张测试图片后点「开始识别」。PACS 留空查询、选择检查后导入。三条路径都需补全服务需求，等待影像解析后提交 |
| 设计师 · 陈屿 | `.local/auth/test-credentials.json` 中 `13800000001` 对应的本机密码 | 工作台 → 我的项目 → CV261102-0301 → 进入重建。如已打开其他订单，选择「保存并切换」。加载合成 CT 后选「分割 → 新建蒙版」或「重建 → Mesh 编辑」 |

需要查看本地验证码或使用测试控制台时，另开 `http://127.0.0.1:5278/?qa=1`。普通页面不显示测试工具。

找不到示例时，在「我的项目」清空原有筛选，日期包含 2026-09-01 至 2026-11-02。仅关联任务模式不会展示预置项目。报告识别和 PACS 返回合成样本，勿上传患者资料。演示重建仅保存在本机。真实订单仍要经组长受理和分配，历史流程见 [R2 验收步骤](docs/HANDOFF_20261223_R2_CHANGES.md)。

本地预训练模型按需安装。基础影像环境就绪后执行 `pnpm run imaging:organs` 或 `pnpm run imaging:feet`，重启服务，按[分割模型说明](docs/RECONSTRUCTION_LOCAL_MODELS.md)核对设备、权重和输入限制。

设计师点击「开始设计」后选择已确认的影像序列，从「对象管理 → 蒙版 → ＋」开始，或使用「重建 → 快速重建」。

## 快速确认版本和工具状态

1. 用设计师账号进入三维重建，在「重建 → AI 辅助分割」中核对「高斯分类器」与「刷新服务」。连接状态由本机服务返回。打开弹窗后可取消，不用提交订单。
2. 在同一工程依次打开「新建蒙版」「阈值分割」「区域生长」，各自核对参数并取消。要用「智能填充」或「过滤蒙版」，先选中一条具体蒙版。只切换页签不会选中蒙版。
3. 「快速重建」直接运行并显示进度。请在可编辑的测试工程中执行。视图显隐、复位等即时命令通过画面变化验收。
4. 用已授权的本地 DICOM 测试包执行「文件 → 新 DICOM 项目」。检查三个切面，分割后计算零件，光滑并保留源模型。保存后重开，导出 STL 再导入核对。STL 可验证网格操作，不能替代原始 CT 验收影像分割。
5. 正式订单用销售上传测试影像，组长预览选中后受理并分配。各阶段由负责人主动开始。重建提交审核后，核对 CAD 接收的成果版本。用合格实体完成 CAD 审核，再核对有限元输入和报告。审核退回后需再次主动开始。
6. 在本地复测单序列 CT 的分割、退回、重新提交及 CAD 接收，可运行以下命令。使用独立测试数据，禁止将影像、用户凭据或运行库加入 Git。

```sh
CV_TOOLBAR_CT_ZIP="/absolute/path/to/test-ct.zip" node --experimental-strip-types --test tests/reconstruction-toolbar-ct.mjs
```

## 首次联调与上线核对

先用同一隔离订单核对[三维重建标注与 CAD](docs/reconstruction-annotations-20261214.md)、[双端审核](design-system/professional-handoff-20261211.md)和[有限元工作区](design-system/fea-workspace-20261214.md)。正式计算需要获批、封闭、拓扑合格的 CAD 实体。没有上游任务的独立工程不能代替正式送审。

| 工具栏 | 仅供本地测试，正式版不显示 | 正式版从左到右 |
| --- | --- | --- |
| CAD · 模型树 | 移除模型（删除模型）、载入模型 | 搜索、收起 |
| 三维重建 · 影像序列 | 载入影像 | 搜索、收起 |
| 有限元分析 · 模型树 | 移除模型、载入模型 | 搜索、收起 |

验收时使用生产构建，确认各角色均不显示上述测试入口。有限元开发环境支持[独立载入 STL](design-system/fea-workspace-20261214.md#本地载入模型)。详见[正式版验收要求](docs/tree-interactions-20261211/DEVELOPER_HANDOFF.md)。

三维重建影像序列标题栏现有「打开工程」入口，上线前需单独核对访问范围并隐藏测试用途入口。文件菜单的独立工程读写应分开验收。正式环境须关闭本地试算和模拟提交。打印任务需具备打印专业权限、本人任务分配和上游批准成果。审核通过后，另需管理员在「机构与成员 → 成员管理 → 编辑 → 功能权限」开启「打印执行」才可创建任务。普通本地服务没有模拟打印机，登记设备后仍会显示未连接。

现有的 `scripts/check-design-system.mjs` 在三维重建工具栏旧清单检查处停止，清单尚未覆盖「快速重建」。该检查与规范文档链接检查相互独立。

## 历史版本

以下日期、分支、端口和测试结果对应各自交付时点。获取本版请使用上方的 R3 分支。

### 2026-12-08 开发交付

- [开发获取、安装、完整启动与交付范围](docs/HANDOFF_20261208_DEVELOPMENT.md)
- [最新四项收尾修复、Diff及验收](docs/final-four-20261208/REPORT.md)
- [已确认的全角色卡片配色](design-system/stage-card-colors.md) · [锁定高度和间距](design-system/stage-card-dimensions.md)

当时的交付分支 `codex/developer-handoff-20261208`，固定Tag `dev-handoff-v3.8-20261208`。本机已有预览仍为5278/5279；开发新电脑按交付说明生成自己的本地运行数据。此前“最新”“未Push”等文字均为历史时点记录，本轮以此入口为准。未部署网站。

---

以下为历史启动及各轮修订记录：

## 2026-12-08｜本地预览启动

地址：http://127.0.0.1:5278/ 。电脑重启后，本地开发服务需要重新启动；在 Finder 中双击项目根目录的 `启动CliniVol.command`。脚本会先检查现有服务，避免重复启动，继续使用 `.local/review-r3/runtime` 原数据目录。若只有部分服务存活，脚本不会杀掉正在运行的服务。

自动启动曾通过用户级 LaunchAgent 尝试，macOS 返回 `Operation not permitted`；未启用，失败配置已移出 LaunchAgents，不会持续重试。不能将当前状态描述为开机自启。日志：`.local/review-r3/preview-recovery.log`。

# CliniVol A V3.8｜2026-12-08 当前整改入口

最新：[12月8日七项整改与跨角色验收](docs/seven-fixes-20261208/REPORT.md)。标准项目名称目录、组长卡片试验、任务剩余时间、订单报表、医生身份Icon、空间全文/双向定位和真实账号聊天已落实。旧计数为各次报告当时快照，不作为当前订单总量。

以下为12月7日历史交接：

最新增量：已完成 [四模块联调提交与自动保存整改](docs/doctor/v38/integration-submission-20261207/REPORT.md)。移除多余保存按钮，显式本地联调模式支持无专业结果确认提交；CV-2026-0081 隔离新单四阶段及五角色闭环通过，525 项测试通过。以下旧报告的成果完整性限制在联调环境中由该增量覆盖，正式环境校验保留。

当前主库实际 **82笔订单**；本轮权限与身份修复、新单五角色隔离闭环、519项测试、构建及90张核心页面检查见 [最新报告](docs/urgent-review-20261207/REPORT.md)。

- [仍存在的资料与能力限制](docs/urgent-review-20261207/EXCEPTIONS.md)：0077/0079成果或资格异常、9笔历史影像限制，真实重建算法与制造未接入，不能宣称全部无异常。
- [82笔逐单结果](docs/urgent-review-20261207/ORDERS.md) · [同名身份映射](docs/urgent-review-20261207/IDENTITIES.md)
- [CV-2026-0080实际新单闭环与文件哈希](docs/urgent-review-20261207/WORKFLOW.md)（仅存在运行副本）
- [测试级别与结果](docs/urgent-review-20261207/TESTS.md) · [视觉截图](docs/urgent-review-20261207/UI.md) · [Diff](docs/urgent-review-20261207/CHANGES.md) · [备份](docs/urgent-review-20261207/BACKUP.md)

只复用本机 http://127.0.0.1:5278；不清空用户存储或登录，不重置原运行库，不部署。历史报告保留以下，仅供追溯，不代替本轮当前数据验收。

---

> 2026-12-04后续修复：CV-2026-0078首次提交漏关联审核人已修复；正常流程自动关联已核验且合格的订单医生，不再依赖管理员手动指派。495项测试及真实浏览器首提/重提验证通过。见[修复交接](docs/doctor/v38/auto-reviewer-20261204/HANDOFF.md)。

# CliniVol A V3.8｜最新交付入口

当前有效版本：2026-12-04演示前最终审查。本目录属于A方案，仅本地修改与预览，未发布线上。

先读[最终报告](docs/final-review-20261204/REPORT.md)，再读[仍需原始影像的9笔订单](docs/final-review-20261204/EXCEPTIONS.md)。不能将这些历史文件缺失/空间信息无效/单层记录当作完整专业演示数据。

- [全部79笔逐单结果](docs/final-review-20261204/ORDERS.md)
- [正式审核规则](docs/final-review-20261204/RULES.md)
- [新单27步、成果版本与上下游证据](docs/final-review-20261204/WORKFLOW.md)
- [五端UI截图与矩阵](docs/final-review-20261204/UI.md)
- [测试](docs/final-review-20261204/TESTS.md)
- [演示账号/订单/顺序及能力边界](docs/final-review-20261204/DEMO.md)
- [本轮修改与Diff](docs/final-review-20261204/CHANGES.md)

只复用当前本机127.0.0.1:5278预览；不要清空LocalStorage、重置共享运行库或覆盖已有账号和会话。分享源码包排除了`.local`、环境变量、依赖和构建输出，不能用空运行库代替用户当前运行数据。完整变更前私有备份另保存在原工作目录，不进入可分享包。
