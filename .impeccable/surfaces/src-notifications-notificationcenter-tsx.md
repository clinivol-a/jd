---
version: 1
slug: "src-notifications-notificationcenter-tsx"
primary_target: "src/notifications/NotificationCenter.tsx"
related_targets: ["src/notifications/notificationCenter.css", "src/notifications/notificationModel.mjs", "src/App.tsx", "src/sales/SalesWorkspace.tsx", "src/leader/LeaderWorkspace.tsx", "src/admin/AdminWorkspace.tsx", "src/auth/AccountSecurity.tsx", "src/auth/accountSecurity.css"]
---

# CliniVol A 四端共享通知中心

## Scope and mode

Operate。在现有 A 视觉世界中统一设计师、销售、业务组长、管理员的 Header 通知抽屉，同时按本轮确认调整个人资料字段及微信操作展示。本说明记录已实现的表面与数据适配，不生成新的全局身份或 Token。

继承当前 CliniVol Logo、品牌绿、TDesign 组件/语义变量与现有字体层级。默认 Light，兼容既有 Dark 偏好；两种主题使用同一构图。Header、Sidebar、专业任务 Tabs、医学工作区、保存/提交/审核逻辑保持现有行为。

## Composition and interaction

右侧 TDesign Drawer 宽 560px，最大宽度为视口。标题“通知中心”旁显示实际未读总数；固定 Header 和 Footer，中间内容由四个分类 Tab、阅读状态工具栏和独立滚动的列表组成。Footer 左侧“全部标为已读”作用于角色提供的全部未读集合，无未读则禁用；右侧为 Outline“关闭”。

分类为“全部 / 业务动态 / 审核通知”，计数使用实际集合。阅读状态独立筛选全部/未读/已读，先按实际时间倒序，再取筛选交集。分类 Tab 可使用左右方向键、Home/End，选中项与可见焦点分开表达。窄屏收敛到视口宽度，行文案换行，保留 Footer 和分类入口。

消息行不再套独立卡片。左侧为 20px TDesign 成功、警告、信息或中性图标，中部是标题、可用的编号/准确任务阶段、正文和时间/实际操作人，右侧为未读点及可跳转箭头。正文沿用 14/22，次要时间和数量 12/20；未读标题 Medium，已读标题 Regular。图标使用对应语义色，选中 Tab 和未读点使用品牌色；整行 Hover 使用主题中性灰，覆盖完整有效宽度。

整行为原生按钮：点击先标已读，有有效授权目标时再调用原入口。可访问名称保留自然行文本，并以隐藏文字补充已读/未读、查看详情；不能用只包含短标题的 `aria-label` 覆盖业务编号、正文和时间。

**最新确认：** 空状态只保留对应“暂无通知”等主标题，`description={null}`；行内元信息不再重复“审核通知 / 业务动态 / 账户系统”，只显示可用的实际时间及操作人。顶部分类 Tab 保留。

## Profile and security companion changes

姓名下只显示业务角色，去掉组织后缀；资料保留姓名、所属组织、岗位 / 角色、手机号和邮箱，删除内部账号及手机号修改提示。岗位/角色值按当前四角色显示为“无专业岗位 / 业务组长”“无专业岗位 / 管理员”“普通员工 / 工程设计师”“普通员工 / 销售”。微信绑定与解绑互斥并统一 Outline，沿用原验证与能力限制。

## Data and service boundaries

设计师适配原通知和项目/任务引用；销售适配原事件与已读标记，阶段通过事件阶段或精确 `taskId` 关联，不取同订单的任意阶段；组长适配真实授权提醒及账号已读 ID；管理员仅派生当前权限允许的真实待审核申请，使用申请版本形成稳定通知身份。没有有效目标的消息只读，不伪造跳转。

已读持久化沿用当前账号的浏览器存储，刷新可保留且账号隔离；本轮未增加服务端或跨设备同步。全部已读只改变阅读状态，不执行审批、任务完成或其他业务命令。缺失时间/操作人/引用不补造，数量随真实集合变化。

## Evidence and completion scope

[交接与证据说明](../../docs/PROFILE_NOTIFICATIONS_20261202.md)记录四端浏览器验证、末次共享组件文字复核、3 项模型测试及最终 TypeScript/Vite 构建通过。独立复核的销售任务身份和可访问名称问题已修正。真实业务、账号和会话未变，无后端变更、无部署。

最终文字截图是 `notifications-designer.png`、`mobile.png`、`dark.png`、`empty-final.png`；其他角色通知截图早于最后两项文字删除，不能作为所有文字均为最终状态的证据。全局 `DESIGN.md`、全局 sidecar 与既有其他 surface brief 本轮不改写。
