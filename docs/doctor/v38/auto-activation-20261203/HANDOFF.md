# 医生账号自动准备与职称显示（2026-12-03）

本轮覆盖[12-02交接](../account-activation/HANDOFF.md)中的历史手动开通方案；原日期证据保留。仅本地修改，未Push、部署或迁移生产数据。

**同日后续规则已覆盖本阶段：** 现行三态、授权演示手机号修复及两端资质字段见[最终交接](../three-states-20261203/HANDOFF.md)；本文件的原测试/截图/数量仅证明前一阶段，不作为当前状态规则。

## 当前契约

- 新医生资质审核通过即自动准备无密码待激活账号；历史已通过档案在启动、管理员快照及本人短信登录前自动补齐。旧目录稳定ID合并供医生访问，原文件/资质保留。无“开通账号”按钮，旧`provision-doctor-account`命令403。
- 首次本人短信登录核验verified Account ID↔Doctor ID、手机号及当前资质后激活一次；不额外公开注册。后续密码/微信仍用同Account ID，不自动授予专业审核资格。
- 新审核关联已有医生账号仍确认ID及版本；历史自动关联核对原档案/医院关系及当前版本，保留原ID、密码、微信与激活事实，不重写原资质决定和历史。
- 账号显示仅已激活/待激活/未开通，停用凭证显示未开通且不重启，资质已停用另行保留。手机号必填有效且唯一，草稿保存亦由服务端校验；用户已授权修复隔离旧演示ADM-D01..06及D-QA-DIRECTORY-20261124，不推广为真实账号改号。唯一员工本人SMS仍可用，多登录账号ID拒绝。
- 管理员基本资料始终申请时间→激活时间；销售/管理员共用资质字段和值，依次执业证书编号（原值或`-`）、身份证明、执业证明材料、其他附件。销售证书输入在资质材料下，保持380px。
- 职称仅显示正常业务值；`doctorTitle`读取兼容去除确切“（合成示例）”，目录及销售快照共用，未来医生演示种子为“主任医师”。原存储来源及审计保留，不代表真实临床资质。

实现：[accounts.mjs](../../../../server/doctor/accounts.mjs)的`ensureApprovedDoctorAccounts`、[认证服务](../../../../server/auth/service.mjs)、[管理服务](../../../../server/admin/service.mjs)、[职称兼容](../../../../src/doctors/doctorDisplay.mjs)、[目录读取](../../../../server/unified/institutionDirectory.mjs)。字段/API见[字典](../../../product/field-dictionary.md#医生账号病例可见与专业审核2026-12-02)及[接口交接](../../../DATA_AND_API_HANDOFF.md#医生账号开通与首次激活)。

## 前一阶段快照及验证（已覆盖，原证据保留）

主预览：[http://127.0.0.1:5278/](http://127.0.0.1:5278/)，仅本机。前一阶段曾有9个新待激活、1个已激活、5个旧“待核对”和3个未开通；此快照已被后续授权手机号修复及三态交付覆盖，不代表当前状态。

| 证据 | 结果 |
|---|---|
| [tests.tap](evidence/tests.tap) | 已读取最终33/33通过，包含员工SMS回归及多登录账号歧义阻断。 |
| [QA浏览器](evidence/browser-verification.json) / [主预览浏览器](evidence/main-browser-verification.json) | 7/7及6/6通过，无脚本错误；实际历史首次SMS、激活时间、正常职称、无手动按钮及旧命令403。 |
| [首次准备保留](evidence/main-preservation.json) | 原28账号完整保留，新增9个待激活；资质目录、原业务/审计保留，5个有效会话原截止时间保留。 |
| [职称修正保留](evidence/copy-fix-preservation.json) | 原37账号不变，无重复新号；资质/业务/审计及5个有效会话截止时间保留。 |
| [SMS修正保留](evidence/sms-fix-preservation.json) | 原37账号不变，无重复新号；资质/业务/审计及6个有效会话截止时间保留。 |
| [build.log](evidence/build.log) / [detector](evidence/detector.json) | 实现阶段类型检查及Vite build通过，保留原chunk体积提示；detector为[]。 |

现存7张最终截图：[历史待激活](screenshots/01-history-pending-without-button.png)、[横屏平板](screenshots/02-history-pending-tablet.png)、[首次SMS工作台](screenshots/04-first-sms-doctor-workspace.png)、[实际激活时间](screenshots/05-real-first-login-activation-time.png)、[正常职称](screenshots/07-main-normal-doctor-title.png)、[主预览状态](screenshots/08-main-automatic-status-list.png)、[无开通按钮](screenshots/09-main-pending-without-button.png)。本次文档整理未重跑浏览器、测试或构建。

当前为本机隔离持久化与合成资质；本地同步协调及失败恢复不等于生产数据库事务或身份保证。未接真实运营商短信、官方微信、生产身份/执业核验，未部署。
