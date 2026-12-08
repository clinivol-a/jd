# CliniVol A V3.8｜12月8日四项收尾修复验收

以当前A方案最新工作区为基线，保留此前已确认功能及磁盘管理规则。本轮完成四项修复；没有Push或线上部署。本地预览：[http://127.0.0.1:5278/](http://127.0.0.1:5278/)，仅本机访问。

## 1. 设计师剩余时间

修改文件：`src/projects/taskRemaining.mjs`、`taskRemaining.d.mts`、`projectModel.ts`、`ProjectPages.tsx`。[本轮精确Diff](01-task-countdown.diff)。Diff相对本轮开始时的文件快照生成，不包含之前尚未提交的改动。

修改前：未开始的CAD等任务也直接按交期显示紧急倒计时。

修改后：完成为`-`，待审核为“等待审核”；仅未开始任务检查整单分配及正式上游成果，分别显示中性的“等待分配”“等待上游”。已满足条件、进行中及审核退回继续正常计算；缺少有效交期为`-`。

将现有上游判断提取为`taskUpstreamReady`，由原`canEnter`和倒计时共用。共享任务依据服务端`upstreamApproved`，旧CAD任务保持“上游已完成且有正式模型”的判断；没有改变实际准入、原始状态、交期或逾期统计。进行中与审核退回不再受展示层等待判断影响。

已实际验证：三维重建V01提交→医生退回三点意见→设计师回复、标记修改及提交V02→医生逐点复核并审核通过→下游CAD被原服务端逻辑解锁，保持原交期，已打开任务表自动从“等待上游”恢复倒计时。

| 场景 | Light | Dark |
|---|---|---|
| 同一订单中进行中任务“剩余8小时”、下游“等待上游” | [截图](task-wait-and-countdown-light.png) | [截图](task-wait-and-countdown-dark.png) |
| 上游正式成果通过后，任务表自动更新 | [截图](task-after-official-approval-light.png) | [截图](task-after-official-approval-dark.png) |

“剩余8小时”使用隔离浏览器时钟，未改数据库交期。自动化覆盖四种专业阶段及三维→CAD→有限元→3D打印的连续正式成果依赖、分配优先级、缺失字段、审核退回、待审核、已完成及无有效日期。

## 2. 项目名称停用确认

修改文件：`src/admin/ProjectNameManager.tsx`。[本轮精确Diff](02-disable-confirmation.diff)。未修改项目名称服务端命令及七个标准选项。

修改前：点击“停用”即发送状态请求。

修改后：弹出TDesign“停用项目名称”Dialog，说明停用影响；取消不发送修改请求，确认才调用原服务端命令。提交期间Loading、原生按钮禁用并有同步请求锁；失败保留实际错误和确认框。成功后根据服务端返回记录更新状态Tag、刷新列表并提示成功。启用保持直接操作。

已实际验证：取消零请求；故意制造真实版本冲突后显示“记录已更新，请刷新后重试”，服务端仍启用；延迟响应时按钮Loading、一次点击仅一次请求；成功Tag更新；销售不能越权停用。销售已打开的新建订单Select随原业务同步及时读取最新启用目录。测试使用额外隔离验收条目，未改变七个标准名称；已有订单快照保持不变。

[Light确认框](disable-dialog-light.png) · [Dark确认框](disable-dialog-dark.png) · [真实版本冲突](disable-conflict.png)

## 3. 空间意见始终全文展示

修改文件：`src/review/ReviewCommentsPanel.tsx`、`src/review/review.css`、`src/index.css`；同步正式规范`design-system/component-rules.md`。[本轮精确Diff](03-spatial-list.diff)。

修改前：顶部整体收起后，仅保留选中意见。

修改后：删除整体折叠按钮、`expanded`状态、可见条目过滤分支及无用折叠样式；始终渲染全部意见，每条自然换行。保留右上关闭、独立滚动、选中高亮、按ID自动滚动、双向影像定位、状态Tag、真实聊天及输入、底部标记修改/提交/复核操作。

`useReviewSplit.ts`无需改动，其Pointer/键盘调整高度及ResizeObserver保持原实现；启用条件直接依据意见和讨论是否存在，不再依赖折叠状态。

已验证医生、设计师两端各三条超过100字的意见；右侧A/B/C均能选择左侧对应标记，左侧任意标记能选中并滚动右侧原意见，其他标记与条目不消失。新意见讨论初始为空，两端实际发送的两条消息保持一致；未改写既有意见或聊天记录。

| 场景 | Light | Dark |
|---|---|---|
| 设计师三条完整意见 | [完整截图](designer-all-three-light.png) | [完整截图](designer-all-three-dark.png) |
| 医生三条完整意见 | [完整截图](doctor-all-three-light.png) | [完整截图](doctor-all-three-dark.png) |
| 设计师常用1440×1000视口 | [截图](designer-opinions-light-1000.png) | [截图](designer-opinions-dark-1000.png) |
| 医生常用1440×1000视口 | [截图](doctor-opinions-light-1000.png) | [截图](doctor-opinions-dark-1000.png) |
| 设计师1366×700小屏 | [截图](designer-opinions-light-700.png) | [截图](designer-opinions-dark-700.png) |
| 医生1366×700小屏 | [截图](doctor-opinions-light-700.png) | [截图](doctor-opinions-dark-700.png) |

三条全文同屏的附加截图使用1440×1440视口；常用及小屏通过列表独立滚动浏览全部条目，不截断正文，输入框和底部操作可访问。[设计师选中B](designer-B-bidirectional.png) · [医生选中B](doctor-B-bidirectional.png)。影像是隔离环境已有的合成CT，不代表临床验证。

## 4. XLSX原生日期类型

修改文件：`server/admin/orderExport.mjs`、`server/admin/assetExport.mjs`。[本轮精确Diff](04-excel-dates.diff)。未引入新的导出库。

修改前：创建时间已是日期时间，后两列为普通文本。

修改后：保留原`dateColumns`日期时间能力，增加`dateOnlyColumns`；仅日期严格校验业务日历日，以UTC零时作为序列计算坐标，直接生成整数序列，不进行时区转换。占位符退回普通文本，完整日期时间沿用原IANA时区转换。原字体、行高、列宽、13字段顺序、筛选、脱敏、导出权限及审计保持不变。

实际通过管理员页面“导出报表”下载：[orders-actual.xlsx](orders-actual.xlsx)，87笔匹配订单，包含全部筛选结果。销售调用相同命令被服务端拒绝。导出保留原成功/失败审计。

| 列 | 验证结果 | 原生格式 |
|---|---|---|
| K 创建时间 | 87个数值日期时间 | `yyyy-mm-dd hh:mm` |
| L 期望完成时间 | 87个整数日期序列 | `yyyy-mm-dd` |
| M 订单预计交付时间 | 57个整数日期序列 | `yyyy-mm-dd` |
| 文本占位符 | “待排期”27个，`-`3个 | 原文本 |

独立使用Python标准库ZIP/XML读取实际下载文件，逐单与原始业务日期比对：所有日期类型、格式ID、序列值、无时区偏移、13列表头、自动筛选范围均通过。L/M均无小数时间，未产生08:00或前日16:00。

[机器验证结果](xlsx-validation.json) · [原日期对照](xlsx-expected-dates.json) · [只读验证程序](verify-xlsx.py)。运行`python3 docs/final-four-20261208/verify-xlsx.py`可复验。自动化另覆盖UTC、上海、洛杉矶时区、跨日创建时间、闰日、非法日期及文本公式不执行；已有资产信息导出回归通过。

## 自动化与构建

- 新增[tests/final-four-20261208.test.mjs](../../tests/final-four-20261208.test.mjs)，5项测试覆盖本轮日期/倒计时逻辑。
- 共50项针对性Node测试通过，0失败、0跳过：[测试日志](tests.log)。包含此前七项修复相关基础测试、下游激活、整单分配、资产导出、共享审核协作、空间标记及订单时间测试。
- 71项实际浏览器检查通过，0未捕获页面错误：[浏览器检查明细](browser-evidence.json)。复用同一个隔离QA运行库及一个浏览器实例，分角色Context；未复制完整运行库。
- 最终`pnpm run build`通过：[构建日志](build.log)。Vite仍有既有大包体积提示，本轮未扩大到包拆分重构。

## 五角色关键联动与范围核验

| 角色 | 本轮验证 | Light / Dark |
|---|---|---|
| 销售 | 新建订单启用目录、目录更新、停用/导出越权拒绝、既有订单阶段卡 | [Light](sales-business-smoke-light.png) / [Dark](sales-business-smoke-dark.png) |
| 设计师 | 等待上游、正常计时、自动解锁更新、定位/回复/标记/重提、既有阶段卡 | [Light](designer-business-smoke-light.png) / [Dark](designer-business-smoke-dark.png) |
| 医生 | 三点意见、定位/聊天、逐点复核及整份通过、病例阶段卡 | [Light](doctor-business-smoke-light.png) / [Dark](doctor-business-smoke-dark.png) |
| 业务组长 | 原订单阶段卡、原分配门禁与正式成果依赖自动化回归 | [Light](leader-business-smoke-light.png) / [Dark](leader-business-smoke-dark.png) |
| 管理员 | 停用确认/真实冲突/Loading、实际全量XLSX导出、订单阶段卡 | [Light](admin-business-smoke-light.png) / [Dark](admin-business-smoke-dark.png) |

[五角色运行尺寸与颜色采样](five-role-metrics.json)；[保护文件哈希核对](scope-check.json)：正式Token、共享阶段色卡、组长CSS、尺寸规范及其他角色卡片页面共8个文件与本轮开始完全一致。`ProjectPages.tsx`仅倒计时调用增加现有任务集合，未改变卡片结构、尺寸、间距或配色。[颜色常量检查](color-check.json)确认没有新增颜色常量。

[现有登录保护核验](live-session-check.json)：正式运行库13个账号、凭据、配置及认证审计文件与此前只读基线完全一致。设备会话文件在运行期间有变化，未作历史逐会话内容比对；本轮未直接写入、清空或重建该文件，未修改会话有效期或恢复规则。前端5278进程保持常驻；服务端代码修改由原watch进程受控自动重载，保留原私有运行目录及会话，没有清空登录或重建正式数据。

## 未完成或未验证的部分

四项代码修复与上述本地验收均已完成。以下边界明确保留：

- 未在Microsoft Excel桌面客户端中人工点击排序/筛选；已经独立验证实际XLSX原生数值类型、日期格式、可排序数值及日期筛选范围，不能将其描述为Excel桌面人工验收。
- 浏览器验收为本机Chromium，未新增Safari/手机或临床医学有效性认证；未扩展到未修改的CAD、有限元及3D打印建模工具全量回归。
- 本轮只更新工作区和验收材料，未更新此前Latest ZIP，未Git Push、未部署线上。
