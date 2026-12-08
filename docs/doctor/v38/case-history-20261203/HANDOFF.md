# 医生端双菜单、病例审核与历史追溯交付

2026-12-03。当前A方案：`clinivol-a-v38-sales-designer`。本轮仅本地修改、测试和文档更新，无Push、无部署。

本机预览：[医生工作台](http://127.0.0.1:5278/#doctor/home)。该地址仅本机访问。使用既有林知远医生账号；账号、密码、专业资格及主演示业务数据均未改。

## 结果与入口

医生仅“工作台 / 我的病例”两个菜单。首页默认全部授权病例，待本人审核优先；“只看待我审核”默认关闭，重置回全部及无创建日期限制。同一订单始终一行：首页最多7条，二级共用同一十二列表及动态分页，查看全部带入当前筛选。

三张统计为待我审核病例、进行中病例、本月已审核病例，均按不同Order计数，目标列表与统计同源。当前主预览为3 / 5 / 4；待审辅助数3项成果。数值随真实业务更新，不写死。本月依据本人实际通过/退回事件，0070的两次决定仍完整保存、仅病例统计去重。

病例详情三Card和紧凑阶段卡保持。唯一历史入口在“设计阶段及审核情况”标题右侧：查看审核记录＋ChevronRight。Drawer按实际决定倒序展示阶段、结果、时间、实际审核人、版本及意见；只看真实通过/退回，不把提交算决定。阶段Select只包含实际申请阶段，无记录紧凑Empty。Header固定、Body独立滚动，无无意义确认Footer。

历史行的查看详情定位精确Order/Task/Artifact/Version/Event并只读打开。返回恢复原病例、Drawer、阶段筛选与滚动。V01退回不被V02当前状态覆盖。实际检查发现历史详情的多行意见被旧CSS折叠，已修正为保留换行。

模型、MPR、报告及销售现场资料布局本轮源码未改。审核仍走原服务，正式锁定、指派与资格、revision、文件校验、下游门禁和全部实际任务完成条件保持。

## 现有五笔病例

| 主预览订单 | 实际状态与点击结果 |
| --- | --- |
| 0066 | 三维通过、CAD待审、分析/打印未开始，4阶段。CAD进入精确当前成果；历史看到已有三维决定。 |
| 0067 | 三维通过、CAD未开始，整单处理中。默认全部病例可找到，无效阶段无操作。 |
| 0068 | 当前审核进入V02；Drawer保留V01退回。V01详情显示原意见且无通过/退回按钮，返回恢复历史。 |
| 0069 | 三维进行中、CAD未开始，无成果无假按钮；主预览历史为空。 |
| 0070 | 三维及CAD均通过、整单完成。历史是两个独立Event，阶段筛选及详情分别对应正确对象。 |

以上主事实未修改。`qa-*`截图来自可丢弃副本，其中0069的新增退回/通过及0066的四阶段完成仅证明真实闭环，不表示主预览已消费待办。

## 路由、通知及权限

| 路径 | 已验证行为 |
| --- | --- |
| `#doctor/reviews` | 无上下文进入我的病例，不留空白重复审核列表。 |
| `#doctor/reviews?orderId=...` | 进入对应授权病例；旧查询参数不会被当成菜单名称。 |
| 旧成果/版本/Event上下文 | 经授权结果及历史事件解析，进入准确只读历史或当前成果；不猜另一版本，无权或非法参数安全回病例。 |
| `#doctor/review/:artifactId/:version/:eventId?` | 原当前成果审核和精确历史路由保持；有Event时只读。直接访问及刷新均有安全返回。 |
| 待审指派/提交通知 | 实际点击0068通知进入V02。 |
| 已完成通知 | 实际点击0070三维决定通知打开该病例Drawer并定位该Event，保留准确阶段；重复点击同一完成通知会重新定位，不沿用其他阶段的旧筛选。 |
| `#doctor/assisted/:id/:token` | 销售实际UI发起，指定医生本人确认后直接进入当前CAD；结果分别保留审核医生、协助销售、认证及确认事件。 |

新增`doctor-desk.caseReviewHistory`最小读模型：原授权Order和Artifact集合→严格匹配Order/Task/Project/Artifact/Version→实际pass/return Event。仅返回身份、阶段、结果、实际人/时间/意见，不返回raw before/after、文件内容或无权结果意见。不新增数据库或决定服务。只读病例授权不能查看别人的退回成果与意见；原可访问正式成果仍按原授权规则查看。撤销身份/资格、匿名访问、销售代审、重复或过期协助继续由原服务拒绝。

## 实际验证

- 45项规则/真实服务测试全部通过：[tests.tap](evidence/tests.tap)。覆盖Order去重、全量默认、旧创建日期、最早待办、同阶段联合筛选、月事件去重、精确历史权限、旧链接及原审核闭环。
- TypeScript和Vite构建通过：[build.log](evidence/build.log)。保留既有大chunk提示，未为消除提示调整无关模块。
- 主浏览器路径记录54条断言：[browser-verification.json](evidence/browser-verification.json)。包括真实筛选、统计跳转、分页返回、0066–0070、历史只读/筛选返回、旧链接、通知、主题及视口；断言记录包含兼容链接的复核，不声称都是互不重复的用例。
- 隔离真实业务闭环26条断言：[flow-verification.json](evidence/flow-verification.json)：实际密码登录、设计师提交→空退回拒绝→真实多行意见退回→重提V02→通过，保留V01；长意见独立滚动及返回位置；销售UI发起确认、销售代审403、医生本人协助通过；实际分析/打印通过后整单完成；设计师/组长/销售/管理员同状态及正式版本一致。
- 同一完成通知重复进入及通知来源历史返回另有2条实际点击断言：[notification-repeat-verification.json](evidence/notification-repeat-verification.json)。重新通知会准确定位，用户之后主动选择的阶段在历史详情返回时仍保留。
- 加载/错误/安全返回6条：[edge-verification.json](evidence/edge-verification.json)。加载延迟及503是明确的只读响应夹具，点击重试后读取真实数据；不存在/无权历史不显示审核动作，匿名真实API401。不改实际业务状态。
- 原销售、组长、管理员、设计师4个已认证工作台实际打开：[role-verification.json](evidence/role-verification.json)。
- 非医生原专业审核工作台另以隔离副本验证5条：[non-doctor-verification.json](evidence/non-doctor-verification.json)。主预览未配置此类账号，不能把未关联医生页当作通过。使用既有员工账号，仅副本增加既有专业资格及精确指派；原ReviewerWorkspace真实打开、审批及`professional-account`责任保留。主账号和权限未改。缺文件的旧提交由原服务拒绝；可核验真实文件的既有成果通过正常服务。
- Light/Dark ×1366×900、1440×1000、1920×1080、1024×800：首页全部/待审、二级列表、阶段及Drawer均已检查。同排等高、1366/1024两列、1440/1920四列，无页面级横向溢出；宽表继续内部横向滚动。另通过Header实际主题按钮确认应用状态和Token同步：[theme-verification.json](evidence/theme-verification.json)。
- 238份其他源文件逐字节不变，医生模型/MPR/报告/销售协助组件及原专业审核服务也不变：[scope-regression.json](evidence/scope-regression.json)。主业务文件哈希与本轮开始一致；账号、凭据和授权内容相同。本地后端重启保留23个当时有效会话：[main-preservation.json](evidence/main-preservation.json)。

## 文件、规范与验收资料

[修改文件](CHANGES.md) · [本轮Diff](DIFF.patch) · [前后截图与图库](REVIEW.html) · [截图索引](SCREENSHOTS.md)

规范在原位置修订：component-rules、ui-ux-consistency、field-dictionary、医生Surface Brief、医生HANDOFF/UX说明及DATA_AND_API_HANDOFF。移除“三菜单”“默认待审”“统计按成果/事件却跳病例”“独立审核中心历史”等冲突条款；原日期历史证据保留。

本轮要求范围内无未完成功能。既有生产身份、医院PACS、临床算法及法律电子签署未接入，不因本次UI整合宣称具备。非医生资格、长意见及审核消费在隔离副本验证；主预览0066–0070原状态完整保留。没有Push或部署。
