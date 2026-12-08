# 业务组长端 UI/UX 与任务调度专项交付（leader-r3）

日期：2026-11-30。基准为 `CliniVol-A-V3.8-20261130-leader-r2`；实际工作目录为 `clinivol-a-v38-sales-designer`。保留原未提交修改，不执行 Git Push、线上部署或线上数据变更。

> 本文为leader-r3历史验收；表头简化、范围说明、时间顺序等已被[leader-r4修订](UI_UX_R4.md)替代，当前按R4执行。

## 已完成的页面与流程

- 首页保留五张等高统计卡，以及上下排列的待审核订单、待分配任务两张全宽 Card。每张最多7笔订单、不分页、不设固定高度。待审核按当前提交时间先到先审、稳定ID排序；待分配按逾期、确认交期、创建时间与ID排序。
- 待审核摘要补齐11列；待分配摘要为10列，按订单聚合真实专业任务。“分配任务”直接定位调度订单并展开；两张卡的查看全部继承统一按钮。创建时间取真实created，待审核交期为待排期。
- 二级订单管理精简为8列；调度为8个业务列＋原生行首展开箭头，操作列仅查看详情。组长专项只冻结编号和操作列，其他端仍保留原默认固定规则。1440宽度订单、调度均无横向溢出；首页保留单层横向滚动，右端截图展示创建/交付字段，不缩字号或行高。
- 日期筛选沿用RangeControl，默认/重置近三个月，全部为真实选项。全部历史待办入口和“包含更早订单”用于访问三个月前仍有效订单；接口权限不扩大。筛选、动态分页、PageBack与展开上下文保留。
- 详情保留四张Card。概览按三列五行排列：编号/项目名称/医院；科室/医生/患者；阶段/订单状态/负责组长；需求数量/设计需求跨两列；预计交付/创建/最近更新时间。Label到Value实测8px，行间24px，同排顶部对齐。
- 受理后明确反馈实际创建的专业任务数量，提供“去分配任务”，不自动指定工程师。退回仍必填原因，销售修改重提保留原号。
- 展开区域显示符合筛选任务数与总数，可查看全部再返回筛选结果；全量阶段保持在父表，切换只改变显示。
- 计划时间统一改为计划完成时间，代表本专业阶段目标日期。新计划不早于业务今天、不晚于订单确认交期，展示前序计划；早于前序时明确提醒，同日不阻断。专业任务是否可开始仍检查上游正式成果通过并锁定。
- 工程师候选展示真实姓名、能力和进行中/待审核/已分配未开始数量。首次分配、仅负责人、仅计划、同时调整使用不同事件、反馈与前后值；无变化不增加有效事件或版本。重试幂等、过期版本409、失败保留输入。
- 通知只展示当前待审核/重提、最近分配结果、专业成果退回、上游阻塞和临近/逾期交付条件。复用稳定事件或条件ID，不制造第二条操作记录；自己执行的结果不计未读，已读按当前账号持久保存。
- 显式本地初始化补充两个区域各一笔独立的专业成果退回场景。每笔均有Order→Project→Task→Artifact、提交审核和关联医生退回意见；设计师与组长读取同条记录。synthetic、demoScenario、auditOrigin标记贯穿，不覆盖原有医学审核，也没有生成通过决定。

## 验收证据

| 验收项 | 结果及证据 |
|---|---|
| 两张上下业务卡前后对照 | [leader-r2之前](r3-evidence/before-home-both-cards.png)、[leader-r3之后](r3-evidence/after-home-both-cards.png) |
| 首页完整字段 | [左端及业务身份](r3-evidence/after-home-both-cards.png)、[横向滚动后的时间和操作](r3-evidence/after-home-complete-fields-right.png) |
| 1440订单与调度 | [订单列表](r3-evidence/orders-light-1440.png)、[调度展开全部阶段](r3-evidence/expanded-all-four.png)；Table可见宽/滚动宽均为1168px |
| 详情布局 | [三列五行概览](r3-evidence/order-detail-layout.png)；字段坐标和8px间距见browser-matrix.json |
| 受理衔接 | [成功提示与下一步](r3-evidence/04b-accepted-next-step.png)、[实际流程](r3-evidence/browser-flow.json) |
| 筛选和展开 | [2/4说明](r3-evidence/filtered-two-of-four.png)、[全部4项](r3-evidence/expanded-all-four.png)，箭头Enter可展开/收起，返回保持筛选 |
| 计划与异常恢复 | [前序计划提醒](r3-evidence/upstream-plan-warning.png)、[网络失败保留输入](r3-evidence/network-error-retains-input.png)、[409固定Footer](r3-evidence/conflict-fixed-footer.png)；[记录](r3-evidence/browser-recovery.json) |
| 医生退回场景 | [专业任务详情与完整意见](r3-evidence/doctor-return-task.png)，同一提交成果ID/版本与设计师意见匹配 |
| Light/Dark及1366/1440/1920 | 每个尺寸覆盖首页/订单/调度、Header稳定、侧栏224/64、五卡等高；截图和[批量测量](r3-evidence/browser-matrix.json) |
| 操作列实际文字起点 | 表头x=1336px，首项操作文字x=1336px，差0px；编号/操作实际sticky，中间列实际滚动 |
| 跨角色与重启 | 销售提交→退回→原号重提→受理→定位→三维/CAD分配→三种调整→工程师接收→管理员/销售同号；实际服务进程重启后再登录验证，见[身份](r3-evidence/flow-identity.json)与[回归](r3-evidence/browser-regression.json) |
| 冻结端保护 | 相对leader-r2，除显式可选Table适配外157个既有src文件SHA256完全一致；销售、管理员成员/资产、设计师项目实际渲染通过，[哈希记录](r3-evidence/frozen-verification.json) |
| 原本地预览数据保护 | 重载原5278/5279端口后，原53订单、27项目、64任务、259事件、16成果逐条不变；仅增2订单/2项目/4任务/12事件/2成果，见[记录](r3-evidence/main-preservation.json) |

## 业务身份与测试

本轮隔离浏览器新建业务编号：`CV-2026-0055`，Order `SO-50ced38f`，Project `PRJ-4fe684d2-e8e7-49be-b2e4-5fd73df53095`。阶段与任务ID、最新计划、负责人见上面的身份文件。没有复制销售/设计师/管理员演示记录伪造联动；三端读取同一业务库。

- TypeScript与Vite生产构建通过；保留既有大chunk体积提示，不为此调整冻结模块。
- 本轮相关业务、权限、计划、退回和审计测试29项全部通过。
- 完整套件346项：334通过、12失败。12项失败名称与leader-r2交付记录完全相同，无新增失败；不是全套测试全绿。历史失败列表见[test-summary.json](r3-evidence/test-summary.json)。本轮未调整冻结模块去修复历史测试。
- 浏览器主链路13组、展示/布局9组、恢复5组、重启与冻结页面回归4组通过，均无pageerror。完整列表Empty顶部120px、低视口动态页容量、固定Dialog/Footer、原生禁用按钮和展开键盘可达均已检查。

## 规范、Diff和使用

修改冲突现行条款：[一致性规范](../../../design-system/ui-ux-consistency.md)、[组件规则](../../../design-system/component-rules.md)、[字段字典](../../product/field-dictionary.md)、[组长交接](HANDOFF.md)。初版验收保留为历史记录并明确指向本专项，不再作为当前字段和冻结规则。

本轮变更文件：[CHANGE_FILES_R3.json](CHANGE_FILES_R3.json)。相对leader-r2的源码、测试、规范Diff：[source-changes-r3.patch](source-changes-r3.patch)。既有Git工作区修改全部保留。

本地预览：[赵启明业务组长端](http://127.0.0.1:5278/#leader/home)，仅本机可访问。原头像、登录流程、演示数据按钮保留。账号19900008101通过原手机号验证码流程登录；私有密码、验证码和运行数据库不放入交付资料。

## 能力边界

这是本地真实认证与共享持久化原型。新增医生审核退回为明确隔离的合成生命周期，不代表生产医生实际签署或新增医学审核写入服务。生产审核写入、短信/微信、影像归档与可靠推送仍需原有后续接入；已读当前为账号隔离的本地持久状态，非跨设备通知服务。超过确认交期的任务不能以过去日期重新安排，须先协调交期；不能通过计划日期绕过正式成果门禁。
