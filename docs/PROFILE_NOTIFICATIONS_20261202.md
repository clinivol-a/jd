# 四端个人资料与通知中心｜2026-12-02

本轮仅调整 A 方案四角色的个人资料、微信操作展示和通知抽屉。沿用 CliniVol 品牌、当前 TDesign Token、Header、原有账户验证与业务入口；没有后端变更，也未部署。

## 已完成

- 个人资料姓名下只显示业务角色，不带组织后缀；删除内部账号字段，将“所属部门”改为“所属组织”，删除手机号修改提示，保留邮箱及现有编辑流程。
- “岗位 / 角色”分别显示：业务组长为“无专业岗位 / 业务组长”，管理员为“无专业岗位 / 管理员”，设计师为“普通员工 / 工程设计师”，销售为“普通员工 / 销售”。所属组织读取当前账号组织。（2026-12-04修正：按账号/成员组织ID或医院ID关联共享目录的当前名称；删除旧department和名称快照回退，未关联显示“-”。）
- 微信未绑定只显示“绑定微信”，已绑定只显示“解绑微信”，两种操作互斥并统一为 Outline。原手机号验证、能力限制及密码流程继续生效。
- 四端使用同一 `NotificationCenter`：右侧 560px Drawer，最大宽度为当前视口；固定标题、分类/阅读筛选及 Footer，消息区域独立滚动。Footer 左侧“全部标为已读”，右侧 Outline“关闭”；无未读时前者禁用。
- 顶部分为“全部 / 业务动态 / 审核通知”，分类数量取当前实际集合；阅读状态独立为“全部状态 / 只看未读 / 只看已读”，二者交集筛选。全部已读作用于当前角色提供的全部未读消息，不局限于当前筛选。
- 消息行依次呈现 20px 语义图标、标题、可用的业务编号/准确阶段、正文和时间/实际操作人；未读点及可跳转箭头位于右侧。行 Hover 为覆盖完整有效宽度的中性灰；长文案可换行。
- 最新确认已落实：空状态仅显示“暂无通知 / 暂无未读通知 / 暂无已读通知”主标题，`description={null}`；行内时间旁不重复分类文字，顶部分类 Tab 保留。
- 分类 Tab 支持方向键、Home/End 及可见焦点；消息按钮以自然可读文本形成名称，并补充屏幕阅读器可读的已读/未读及查看详情状态，保留标题、编号、正文和时间语境。

## 数据与能力边界

| 角色 | 通知来源与入口 | 已读记录 |
| --- | --- | --- |
| 设计师 | 原通知集合及项目/任务关联，继续进入现有通知目标 | 原通知 `unread` 状态，沿用当前账号浏览器存储 |
| 销售 | 原业务事件及订单、医生、申请目标；阶段优先取事件阶段，再按精确 `taskId` 匹配订单阶段 | 原事件 `read`，沿用当前账号 `sales-v1` 存储 |
| 业务组长 | 原 `leaderNotifications` 授权业务提醒，继续进入现有订单/调度入口 | 原本人事件规则及当前账号 `leader-read-events` |
| 管理员 | 仅由当前权限允许的真实待审核申请派生，进入现有审核详情 | 当前账号 `admin-notification-read`，按申请及版本标识 |

分类与图标按实际标题/事件类型映射；普通客户档案更新归业务动态。消息按实际时间倒序，缺少时间不补造；显示继续使用 `dateTime` 的现有动态时间规则。没有有效目标的消息仍可阅读/标已读，不伪造跳转。

已读状态是当前账号在当前浏览器的持久记录，本轮未增加服务端或跨设备已读同步。阅读不等于审批通过、任务完成或接受邀请；通知内没有新增业务命令。业务、账号、会话及医学流程未作数据迁移。

## 修改文件

共享组件及模型：`src/notifications/NotificationCenter.tsx`、`notificationCenter.css`、`notificationModel.mjs`、`notificationModel.d.mts`；模型测试：`tests/notification-center-20261202.test.mjs`；资料与适配器：`src/App.tsx`；安全展示：`src/auth/AccountSecurity.tsx`、`accountSecurity.css`；四端接入：`src/sales/SalesWorkspace.tsx`、`src/leader/LeaderWorkspace.tsx`、`src/admin/AdminWorkspace.tsx`；精确任务关联：`src/sales/model.ts` 的可选 `Event.taskId`；语义图标：`src/design-system/tdesign.tsx` 的 `InfoCircleIcon` 导出。

## 验证与交接

- [四端浏览器记录](../.local/profile-notifications-20261202/browser-verification.json)：四角色资料、微信单一操作、抽屉宽度、分类与已读交集、刷新后已读和原入口跳转通过；记录确认真实业务、账号和会话未变。
- [末次修正记录](../.local/profile-notifications-20261202/final-tweaks-verification.json)：在共享组件设计师入口复核最新空状态及行内分类文字删除，记录无错误。该末次记录不冒充再次全量执行四端。
- 通知模型 3 项测试通过，覆盖业务分类、交集筛选不修改源事件、实际时间排序；本轮日志为 `/private/tmp/clinivol-notification-tests.log`。
- 最终 `pnpm build`（`tsc -b && vite build`）通过；保留构建的大包体积提示。日志为 `/private/tmp/clinivol-notifications-final-build.log`。
- 独立复核提出的销售任务身份匹配和消息可访问名称两项均已修正，最终结论为该两项可交付，不代表后端或全产品重新审计。

[截图目录](../.impeccable/review/profile-notifications/) 中 `notifications-designer.png`、`mobile.png`、`dark.png`、`empty-final.png` 对应最终文字状态；其他角色通知截图早于最后两项文字删除，只用于其当时已核对的角色布局与数据展示。截图中的消息数量是验证快照，不是固定产品要求。

本轮文档与代码范围已完成；保持本地预览，未新增公开部署或服务端已读同步。
