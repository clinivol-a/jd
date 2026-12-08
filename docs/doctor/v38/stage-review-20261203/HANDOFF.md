# 医生端病例、阶段及成果审核专项交付

日期：2026-12-03。工作目录：`clinivol-a-v38-sales-designer`，A方案最新有效源码。本轮仅本地修改、测试和预览，没有Git Push或线上部署。

## 结果与入口

本机预览：[http://127.0.0.1:5278/#doctor/home](http://127.0.0.1:5278/#doctor/home)，切换林知远（医生，13800000005）。本机地址不能供其他电脑公开访问。

- 我的病例仍为一笔Order一行，单个审核Tag改为成果审核概况。摘要按每个实际申请阶段的最新有效提交最多计一次；无提交阶段不计入审核数量。点击摘要只读展示全部阶段。
- 病例详情依次为病例基本信息、设计阶段及审核情况、病例资料。包含未开始、进行中和无成果的全部实际申请阶段；分别展示任务状态、成果审核状态、正式成果与当前提交，待审指定人不冒充实际审核人。
- 查看成果按Order/Task/Artifact/Version精确关联，选择并滚动到原资料区。原三维重建、MPR、病人报告模式保留。PDF等受支持文件读取真实内容；ZIP等不支持在线预览的格式展示真实文件信息及授权下载。
- 审核中心仍以待审核成果和审核记录区分待办与已办。待审每行是具体成果提交，使用真实提交时间。个人审核历史严格九列，以具体Event与版本打开详情，旧意见、时间、操作人保持原事实。
- 病例的设计阶段与成果审核状态匹配同一阶段，其他条件继续AND；筛选、动态分页、返回来源上下文和失败重试保留。
- 服务端新增只读stageSummaries，从共享Order、Task、Artifact、Review投影；阶段摘要不授予文件或意见权限，也不修改原审核及订单完成条件。

## 主预览五笔订单

本表为主预览的实际投影，不是下文隔离闭环操作后的状态。稳定ID和逐阶段引用见[evidence/representative-orders.json](evidence/representative-orders.json)。

| 订单 | 实际阶段状态 | 订单状态 | 成果审核概况 |
| --- | --- | --- | --- |
| CV-2026-0066 | 三维重建已完成/通过；CAD待审核；有限元、打印未开始 | 处理中 | 1项通过 · 1项待审核 |
| CV-2026-0067 | 三维重建已完成/通过；CAD未开始 | 处理中 | 1项通过 |
| CV-2026-0068 | 三维重建V01退回、V02待审核；CAD未开始，旧退回事件仍独立可读 | 处理中 | 1项待审核 |
| CV-2026-0069 | 三维重建进行中且无提交；CAD未开始 | 处理中 | 暂无审核成果 |
| CV-2026-0070 | 三维重建、CAD均已完成/通过，保留两条独立审核决定 | 已完成 | 2项通过 |

订单状态只读共享Order。只有该单实际要求的全部专业任务满足原服务的完成条件后，统一服务才能结束整单；病例摘要不能通过数量反向写订单状态。

## 最终交付索引

| 用户要求 | 实际交付 |
| --- | --- |
| 1. 本轮文件与Diff | [CHANGES.md](CHANGES.md)、[DIFF.patch](DIFF.patch)，按本轮开始前快照生成，不含早前其他改动 |
| 2. 病例列表修改前后 | [REVIEW.html](REVIEW.html)首组对比，before-cases / light-1440-cases |
| 3. 详情Card顺序 | 同页面第二组对比；light-1440-detail-top、all-stages；浏览器实际检查三个Card标题顺序 |
| 4. 全部阶段展示 | 0066四阶段、0067两阶段、0069无成果，Light/Dark各四档视口 |
| 5. 五笔实际订单 | 上表、代表订单JSON、56项浏览器检查 |
| 6. 多阶段状态计算 | 32项规则/服务测试，覆盖单/双/三/四阶段、无成果、正式与新提交分离及版本选择 |
| 7. 联合筛选 | 同阶段联合匹配测试；joint-filter截图；三维重建待审不会误选只有CAD待审的0066 |
| 8. 审核记录精简 | 九列DOM断言；light-1440-history截图，保留精确审核时间列及横向滚动 |
| 9. 不同成果查看 | 0066-stage-0/1-result；有限元PDF、打印ZIP、无权限及缺失文件的实际操作截图 |
| 10. 跨角色回归 | 25项隔离闭环；销售、组长、设计师、管理员均读取相同稳定ID和完成事实 |
| 11. 多视口 | Light/Dark × 1366×900、1440×1000、1920×1080、1024×800横屏平板，40张核心页面截图 |
| 12. MD规范 | 下节列明7份权威/交接文件及本轮交付文档，冲突旧条款在原位置改写 |
| 13. 未完成与原因 | 本轮规定范围内无未完成项。格式及现有系统边界见文末，不将其写成已接入能力 |

## 验证

- 32项规则及真实服务测试通过，0失败：[tests.tap](evidence/tests.tap)。覆盖原审核闭环、病例与文件权限分离、多版本和任务完成条件等。
- TypeScript与Vite生产构建通过：[build.log](evidence/build.log)。保留既有大chunk提醒，未为压缩构建产物改动无关模块。
- 主预览56项浏览器检查通过，0页面脚本错误：[browser-verification.json](evidence/browser-verification.json)。包括精确成果请求、真实模型/MPR/报告、上下文恢复、Loading/Error重试。
- 25项隔离跨角色闭环通过：[flow-verification.json](evidence/flow-verification.json)。使用现有0066和0069的写时复制数据副本，实际提交、退回、多行意见、重提、逐阶段通过、下游解锁与整单完成。没有新增互不关联的静态订单。
- 三个阶段均通过及四阶段最终完成截图属于上述隔离测试；主预览0066仍为1项通过和1项待审。所有`qa-*`图片明确归为隔离证据。
- 实际PDF内容、ZIP授权下载、文件真实缺失404、只读医生文件403、匿名401均已验证。失败测试不返回伪成功或模型。
- 原主数据、账号、密码及29个有效会话保留：[main-preservation.json](evidence/main-preservation.json)。207份其他角色源码及共享状态机与交付基准一致：[scope-regression.json](evidence/scope-regression.json)。

复查命令（使用项目已有Node和依赖）：

```sh
node --test tests/doctor-stage-summary-20261203.test.mjs tests/doctor-case-review-state-20261203.test.mjs tests/doctor-workflow-20261202.test.mjs
node node_modules/typescript/bin/tsc -b
node node_modules/vite/bin/vite.js build
```

## MD规范修改摘要

| 文件 | 本轮原文修订 |
| --- | --- |
| design-system/component-rules.md | 医生表格粒度、摘要Popover、三卡顺序、九列历史、待审时间、查看权限 |
| design-system/ui-ux-consistency.md | 三层状态、全阶段展示、精确成果定位、同阶段筛选及返回上下文 |
| docs/product/field-dictionary.md | stageSummaries读模型、当前/正式引用、摘要口径、历史事件及原服务完成规则 |
| .impeccable/surfaces/src-doctor-doctorworkspace-tsx.md | 当前医生界面契约和本轮验证入口，历史证据不冒充新界面验收 |
| docs/doctor/v38/HANDOFF.md | 最新交付入口、资料权限、阶段及成果粒度、历史验收日期区分 |
| docs/doctor/v38/ux-20261203.md | 删除旧待审冗余订单列及旧标签描述，更新当前阶段/提交/历史语义 |
| docs/DATA_AND_API_HANDOFF.md | 只读阶段投影API与权限裁剪；不另造医生业务状态 |

## 当前能力边界

本轮未重新设计医学查看器、登录或其他角色。在线预览仅支持现有格式；其他授权成果提供文件信息及下载。原PACS/生产身份接入、临床算法及正式电子签署不属于本轮接入范围；原始合成演示文件和历史意见保持原身份，不改成真实临床数据。未部署、未Push。

[逐项验收](ACCEPTANCE.md) · [截图索引](SCREENSHOTS.md) · [离线对比及画廊](REVIEW.html)
