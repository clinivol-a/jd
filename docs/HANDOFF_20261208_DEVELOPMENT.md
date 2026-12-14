# CliniVol A V3.8｜2026-12-08开发交付

> 2026-12-11 CAD 最新交互：[鼠标、拖动面板、订单 Tab 与特征树规范](../design-system/cad-interaction-model-tree-20261211.md)；[本轮文件、截图及验证](cad-interactions-20261211/REPORT.md)。本条覆盖旧版 B 六项、视口四快捷入口、独立建模历史及鼠标映射。

> 2026-12-11 树交互补充：[本地测试入口不上线、重命名与显示别名规则](tree-interactions-20261211/DEVELOPER_HANDOFF.md)。CAD 移除/载入模型、重建载入影像仅本地开发可见，正式构建不提供这些入口。

本文件是当前开发交付入口，优先于11月及12月4日的历史交付说明。最新代码包含此前确认的七项整改、全角色阶段卡片统一、卡片尺寸规范，以及12月8日四项收尾修复。界面和业务原型作为继续开发的基线，生产能力边界见下文。

## 固定版本与获取

- 仓库：<https://github.com/clinivol-a/jd>，用户已确认继续使用现有公开仓库。
- 交付分支：`codex/developer-handoff-20261208`。
- 固定版本Tag：`dev-handoff-v3.8-20261208`。使用下列命令取得完整SHA；后续开发以Tag为参照，不覆盖原型分支或历史Tag。

```sh
git clone --branch codex/developer-handoff-20261208 https://github.com/clinivol-a/jd.git
cd jd
git rev-parse dev-handoff-v3.8-20261208^{commit}
# 查看冻结版本时，可在自己的工作副本执行：
git switch --detach dev-handoff-v3.8-20261208
```

本次只推送新的交付分支和对应Tag，不修改main和此前交付分支。`vercel.json`为新交付分支显式禁用自动部署；本轮没有发布网站或执行Vercel操作。

## 安装与完整启动

环境：Node.js 24、pnpm 11.25.0、Python 3.10+。依赖以`pnpm-lock.yaml`为准；TDesign React固定1.18.4。医学影像索引当前依赖macOS/Linux文件锁，建议在这两种系统开发及验证。

```sh
pnpm install --frozen-lockfile
pnpm imaging:setup
CV_DEV_PORT=5260 CV_AUTH_PORT=5261 pnpm admin:dev
```

打开 <http://127.0.0.1:5260/>。`admin:dev`同时启动认证、管理员、组长、医生及共享业务API和Vite。不要只执行`pnpm dev`后把缺少API当作页面故障，也不要将静态dist当作完整后台。

若默认Python版本不够，可先指定：

```sh
CV_IMAGING_BASE_PYTHON=/path/to/python3.12 pnpm imaging:setup
```

仅为跨角色业务联调演示模拟成果提交时，在开发环境显式设置`CV_BUSINESS_SIMULATION=1`再启动；生成结果带模拟标记，不是专业成果。正式环境继续执行原真实成果校验，不能开启模拟绕过。

首次启动在开发人员自己的`.local/`中生成独立数据和随机本地凭据。管理员演示账号手机号为`13800000003`，密码在自己电脑生成的`.local/auth/admin-credentials.json`读取；不上传本机密码、不沿用固定验证码。其他角色通过本地演示账号或注册审核流程进入。测试数据与正式数据必须隔离。

Git不包含原机已有订单、附件、影像、账号、登录会话、私有备份和环境变量；新电脑不会自动得到原机全部业务案例。完整影像验收可按[影像管线说明](IMAGING_PIPELINE_20261202.md)生成合成样本，不运行近2GB大文件测试作为普通启动步骤。当前用户电脑仍复用原5278/5279及原私有运行库，不做数据迁移或重新登录。

## 模块与入口

| 模块 | 当前源码 | 交付重点 |
|---|---|---|
| 账号/身份/权限 | `src/auth/`、`server/auth/` | 注册审核、激活、岗位/角色/范围分离、账号ID及会话持久化 |
| 销售 | `src/sales/`、`server/unified/` | 新建订单、医院科室医生目录、标准项目名称、需求媒体点击预览、资料上传 |
| 业务组长 | `src/leader/`、`server/leader/` | 受理、交期、整单分配、已执行阶段禁止再分配、阶段卡 |
| 设计师 | `src/projects/`、`src/reconstruction/`、`src/cad/`、`src/business/` | 项目/任务视角、剩余时间、原工作区与任务Tabs、真实保存/提交 |
| 医生/共享审核 | `src/doctor/`、`src/review/`、`server/doctor/`、`server/unified/review*.mjs` | 原成果与空间定位、双向高亮、真实聊天、逐点修改复核及整份审核 |
| 管理员 | `src/admin/`、`server/admin/` | 目录/成员权限、审核与订单、项目名称停用确认、原生日期XLSX导出 |
| 医学影像 | `src/imaging/`、`server/imaging/` | 私有分片上传、解析、索引、原三切面与源体预览、授权读取 |
| Design System | `src/design-system/`、`design-system/` | Token、Light/Dark、专业Icon、全角色阶段卡配色与锁定尺寸 |

共享订单、项目、任务、成果及审核通过稳定ID和版本关联；显示的业务编号不能替代内部ID。不得把原型整套覆盖到开发团队已实现的系统，应按模块合并并对照最新验收确认行为。

## 当前有效规范与验收

1. [AGENTS.md](../AGENTS.md)：开发范围、部署隔离、临时文件管理规则。
2. [组件规则](../design-system/component-rules.md)、[Token](../design-system/tokens.md)、[图标](../design-system/icons.md)、[变量映射](../design-system/figma-variable-mapping.md)。
3. [阶段卡配色](../design-system/stage-card-colors.md)、[三行/四行卡片尺寸](../design-system/stage-card-dimensions.md)：改色不能顺带改高度/间距。
4. [12月8日四项收尾验收](final-four-20261208/REPORT.md)：逐项Diff、Light/Dark截图、实际XLSX、日期单元格验证、50项测试及71项浏览器检查。
5. [12月8日七项整改验收](seven-fixes-20261208/REPORT.md)、[全角色阶段卡验收](all-role-stage-colors-20261208/REPORT.md)。
6. [数据/API交接](DATA_AND_API_HANDOFF.md)、[业务字段字典](product/field-dictionary.md)、[跨角色工作流](CROSS_ROLE_WORKFLOW_20261201.md)、[订单时间规则](CROSS_ROLE_DELIVERY_TERMINOLOGY_20261201.md)。
7. [本地测试产物管理](LOCAL_ARTIFACTS.md)：禁止每次复制完整运行库；QA复用及临时目录所有权规则继续有效。

历史报告中的订单数、端口、测试数、能力限制和“未Push”是当时记录。以本交付入口及最新报告为准，不将旧报告数字冒充当前实时数据。

## 验证

交付冻结时额外执行全部 `tests/*.test.mjs`：**572项全部通过，0失败、0跳过**。见[完整日志](handoff/20261208/ALL_TESTS.txt)。

```sh
pnpm build
node --test tests/final-four-20261208.test.mjs tests/seven-fixes-20261208.test.mjs tests/downstream-activation-20261204.test.mjs tests/leader-order-assignment.test.mjs tests/admin-asset-orders-20261126.test.mjs tests/review-collaboration-20261204.test.mjs tests/review-spatial-markers-20261208.test.mjs tests/order-times-20261207.test.mjs
python3 docs/final-four-20261208/verify-xlsx.py
```

上述针对性50项测试、构建及独立XLSX检查的记录见最新验收目录。[从待提交源码生成的全新本地运行验证](handoff/20261208/FRESH_CHECKOUT.json)已通过：未带入原机运行库，生成独立凭据、实际登录管理员，读取七个标准项目名称并打开订单页面，浏览器无未捕获错误。该检查复用已安装依赖和Python解释器，没有重新下载依赖，不等于全新联网安装验收。近2GB传输测试会显著占用磁盘，只有针对上传边界验证时显式执行。不要复制浏览器用户数据或本机私有业务目录来让测试通过。

## 交付内容与能力边界

Git包含所有当前五角色源码、服务端本地实现、依赖锁文件、配置、规范、测试及正式验收材料；排除依赖、构建目录、`.env*`、`.local`、个人凭据、会话、重复的本地审阅截图及回滚源码ZIP。正式验收截图和合成测试资源保留。

当前具备可运行的本地业务和影像管线，但不等同生产系统完成。生产短信/微信、生产身份核验与签署、数据库/对象存储、分布式队列、备份保留策略、不可篡改审计及运维监控需继续开发。专业分割、CAD内核、有限元计算和制造能力以既有明确实现为准，不把联调占位成果或交互原型当作临床/制造级算法。

Excel文件的原生类型、序列值、日期格式及业务日期已独立验证；没有执行Microsoft Excel桌面人工点击排序。浏览器验收为本机Chromium，未覆盖Safari/手机及临床有效性认证。开发应在自己的环境继续集成验收。
