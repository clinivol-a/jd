# 医生账号开通与激活交接（2026-12-02）

本轮在既有A医生端及账号体系内完成本地扩展；原[医生端交付](../HANDOFF.md)和其带日期证据保留。未Push、未部署或迁移生产数据。

**2026-12-03更新：** 原历史手动开通方案已被[自动准备规则](../auto-activation-20261203/HANDOFF.md)覆盖，按钮移除、旧命令403；下方流程同步现行契约，证据表保留2026-12-02当日范围。

## 实际流程

1. 公开注册与退回补正均移除医生选项，服务端拒绝伪造doctor提交；内部职业岗位目录保留医生。
2. 销售维护或邀请填写完整医生档案及资质。管理员核对手机号、医院/科室、职称、证书编号及可读身份证明/执业证明，审核通过时预开通无密码待激活账号，保存明确verified Account ID↔Doctor ID绑定。
3. 医生本人首次用有效短信proof登录，重新核对当前身份关系及资质后激活一次，记录实际激活时间。以后可在同一账号设置密码、绑定微信；无需再次注册或审核。开通及激活不自动授予专业审核资格。
4. 管理员账号状态紧随资质审核状态：未开通、待激活、已激活、已停用、待核对；详情显示实际激活时间及实际accountIssue。新审核自动准备账号；完整、无冲突的正式历史已通过档案在启动、管理员快照及本人短信登录前自动补齐，无手动开通步骤。
5. 新审核关联已有医生账号仍确认ID及版本；历史仅在原档案/医院关系明确时自动关联，保留ID、密码、微信和激活事实。脱敏手机号、非正式目录或重复/冲突档案保持待核对，不改原资质和历史。唯一员工账号仍可本人短信登录，不因同号旧医生问题受阻；多登录账号ID拒绝。失败恢复本地相关存储，不记录虚假成功。

## 入口及实现

本机预览：[http://127.0.0.1:5278/](http://127.0.0.1:5278/)，仅本机可用。登录页“演示数据 → 测试账号”中，**林知远 · 医生 · 13800000005**紧随**赵启明 · 业务组长 · 13800000004**；“复制账号”复制手机号，成功反馈“已复制”。获取验证码后从本浏览器测试验证码区读取，再用短信登录。现有个人账户切换入口保留。

`DOCTOR-DEMO-05`是已有医生演示账号，保留原密码及绑定，不是本轮新建无密码待激活样例。账号列表排序仅改复制数组，不改变持久账号顺序。

| 范围 | 源码 |
|---|---|
| 开通、明确绑定、状态投影及本地失败恢复 | [server/doctor/accounts.mjs](../../../../server/doctor/accounts.mjs) |
| SMS首次激活、凭证及测试账号排序 | [server/auth/service.mjs](../../../../server/auth/service.mjs) |
| 公开岗位与补正拒绝doctor | [registrationSupport.mjs](../../../../server/auth/registrationSupport.mjs)、[registrationRevision.mjs](../../../../server/auth/registrationRevision.mjs)、[RoleSelect.tsx](../../../../src/auth/RoleSelect.tsx)、[AuthPages.tsx](../../../../src/auth/AuthPages.tsx) |
| 管理端资质通过/显式开通、账号状态及激活时间 | [server/admin/service.mjs](../../../../server/admin/service.mjs)、[AdminWorkspace.tsx](../../../../src/admin/AdminWorkspace.tsx)、[model.ts](../../../../src/admin/model.ts) |
| 复制账号与设置/修改密码 | [DevConsole.tsx](../../../../src/auth/DevConsole.tsx)、[devConsole.css](../../../../src/auth/devConsole.css)、[AccountSecurity.tsx](../../../../src/auth/AccountSecurity.tsx) |

原Logo、登录插画、四端及医生端工作区结构、品牌绿、TDesign控件与全局Token保留。字段和API契约见[字段字典](../../../product/field-dictionary.md#医生账号病例可见与专业审核2026-12-02)、[接口交接](../../../DATA_AND_API_HANDOFF.md#医生账号开通与首次激活)；没有另建视觉世界或全局sidecar。

## 已有验证证据

以下为2026-12-02实现与review阶段的原证据，不证明12-03自动补齐及后续修正；本次文档整理未重跑浏览器、测试或构建。

| 证据 | 结果 |
|---|---|
| [finish-review.md](finish-review.md) | **ship**，无material findings；仅本地桌面/横屏平板范围。 |
| [browser-verification.json](evidence/browser-verification.json) | QA 12项检查通过，13张截图，无页面脚本错误；包含新账号待激活→SMS激活→设置密码→原账号密码登录、资质/账号分列、公开注册拒绝医生及实际剪贴板。 |
| [main-browser-verification.json](evidence/main-browser-verification.json) | 主5278实际复制、账号顺序及SMS进入医生端等4项通过，无脚本错误；另2张截图。 |
| [main-reload-preservation.json](evidence/main-reload-preservation.json) | 重载后16个既有非会话JSON不变、28账号保留；10个未过期会话原到期时间、锁定、来源及凭证戳保留。数量仅为本次核验快照。 |
| [detector.json](evidence/detector.json) | 变更UI目标0 findings。 |
| [validation-notes.json](evidence/validation-notes.json) | 最终8项激活测试通过；`tsc -b`及Vite build通过，保留原chunk体积提示。定向回归73个单项通过；一个TS导入测试组直接Node运行先失败，经打包后其6项通过，不宣称原始直接运行全部通过。 |
| [激活测试源码](../../../../tests/doctor-account-activation-20261202.test.mjs) | 已随后续修正更新；现行历史自动准备及员工SMS回归结果见12-03交接，原8项通过记录仅属本节日期。 |

15张已验证截图由上述两份浏览器清单索引。重点：[1024×800确认](screenshots/03-approval-tablet.png)、[待激活](screenshots/04-pending-activation.png)、[首次SMS激活](screenshots/08-first-sms-activation.png)、[实际激活时间](screenshots/11-admin-activated-account.png)、[1366×900注册](screenshots/13-registration-1366.png)、[主预览复制](screenshots/14-main-doctor-copy-account.png)、[主预览医生端](screenshots/15-main-doctor-sms-home.png)。

## 数据与生产边界

当前为本机隔离JSON、会话及合成资质数据；失败恢复是本地同步协调，生产数据库、事务、并发及审计保障仍须正式接入。短信使用本地测试投递，不是已连接真实短信商；微信为原受控模拟流程，不是官方微信身份服务。verified合成绑定不代表真实执业资格、自然人唯一身份核验或生产身份保证。专业成果权限、精确版本及病例访问继续使用原服务，账号开通不扩大权限。
