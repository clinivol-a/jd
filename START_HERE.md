# CliniVol A V3.8 开发入门 · 2026 年 12 月 14 日 R3

本次开发基准为 `dev-handoff-v3.8-20261214-r3`。[对比 12 月 8 日版本](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261208...dev-handoff-v3.8-20261214-r3)可查看完整变更。

**第一次接手**　先读[项目进度与交付边界](docs/PROJECT_STATUS.md)，了解从销售建单到医生审核 CAD 的完整流程，以及有限元分析和 3D 打印尚待设计的部分。

**已有开发版本**　打开[旧页面改动清单](docs/HANDOFF_20261214_CHANGES.md)，按上次接入的版本对比，逐页核对改动、源码和回归场景。

先打开 **[设计规范总目录](design-system/README.md)**。阅读规范不需要安装依赖、登录系统或访问原开发电脑。开发专业工作区时请同时核对[模型树与影像序列](docs/tree-interactions-20261211/DEVELOPER_HANDOFF.md)、[CAD 交互](design-system/cad-interaction-model-tree-20261211.md)和[成果交接与审核](design-system/professional-handoff-20261211.md)。

**复测 R3**　按[三维重建与 CAD 标注交接](docs/reconstruction-annotations-20261214.md)核对同一订单的工作模型、审核版本和只读上游标注。旧版成果可能只有 STL，缺少历史标注时不补造数据。

## 上线前核对

| 工具栏 | 仅供本地测试，正式版不显示 | 正式版从左到右 |
| --- | --- | --- |
| CAD · 模型树 | 移除模型（删除模型）、载入模型 | 搜索、收起 |
| 三维重建 · 影像序列 | 载入影像 | 搜索、收起 |

验收时使用生产构建，检查两个工具栏。各角色均不显示上述三个测试入口。详见[正式版验收要求](docs/tree-interactions-20261211/DEVELOPER_HANDOFF.md)。

## 获取这次交付

使用源码 ZIP 时，解压后直接阅读规范并进入下方启动步骤。Git 版本核对和规范索引检查需要仓库元数据。

```sh
git clone --branch dev-handoff-v3.8-20261214-r3 https://github.com/clinivol-a/jd.git
cd jd
git rev-parse HEAD
git rev-parse 'dev-handoff-v3.8-20261214-r3^{commit}'
node scripts/check-design-docs.mjs
```

两个提交号应相同。按标签克隆后处于分离头指针状态，开始修改前请创建自己的开发分支。已有工作副本可先执行 `git fetch origin --tags`，保存本地改动后从 `dev-handoff-v3.8-20261214-r3` 创建分支。

## 启动前端和本地服务

使用 Node.js 24、pnpm 11.25.0 和 Python 3.11 或更高版本。推荐 macOS 或 Linux。新增的影像依赖 `scikit-image==0.26.0` 需要 Python 3.11 起，旧版文档中的 3.10 已不适用。进入仓库根目录后执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm imaging:setup
CV_DEV_PORT=5260 CV_AUTH_PORT=5261 pnpm admin:dev
```

打开 [本地工作台](http://127.0.0.1:5260/)。`pnpm dev` 只启动前端。首次运行会在本机生成单独的运行数据。账号初始化和影像依赖见[安装与完整启动](docs/HANDOFF_20261208_DEVELOPMENT.md#安装与完整启动)。

这次交付包括专业工作区源码、工程标注与 CAD 联动、批量镂空、视角操作、模型树、跨专业成果交接和 CAD 审核交互。仓库不提供原机业务库、会话、原始影像、私人测试模型或录屏。历史验收报告中标注为本地的附件不随本次交付分发。

现有的 `scripts/check-design-system.mjs` 会在登录页 `src/auth/AuthPages.tsx` 的图标适配检查处停止。该问题在上次交付时已存在，与上方的规范文档链接检查相互独立。

## 历史版本

以下日期、分支、端口和测试结果对应各自交付时点。获取本版请使用上方的分支和标签。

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
