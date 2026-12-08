# 医生账号三态、手机号及资质资料（2026-12-03）

本轮最终规则覆盖[此前自动准备阶段](../auto-activation-20261203/HANDOFF.md)，原日期证据不改写。仅本地交付，未Push、部署或迁移生产数据。

## 当前契约

- 账号状态恰为已激活、待激活、未开通；资质已停用独立保留。停用凭证投影未开通且不重新启用，不显示额外账号状态或事项字段。
- 所有医生必须有完整有效唯一手机号，服务端草稿保存亦校验。用户授权仅修复已知隔离演示ADM-D01..06和D-QA-DIRECTORY-20261124，共7条手机号变更事件；稳定ID、资质状态、旧历史及文件保留，不修改任意真实账号手机号。
- 已通过医生自动准备无密码待激活账号，无手动开通或额外公开注册；本人首次有效SMS激活一次，保留真实时间。同Account ID后续设置密码/绑定微信，旧凭证及专业权限不改变。
- 管理员基本资料末尾始终申请时间→激活时间。销售和管理员共用DoctorMaterials及相同值/顺序：执业证书编号（原值或`-`）、身份证明、执业证明材料、其他附件；销售不隐藏证书，录入项移至资质材料并保持380px。

实现：[手机号修复/旧目录合并](../../../../server/doctor/legacyDemoPhones.mjs)、[账号协调](../../../../server/doctor/accounts.mjs)、[服务端建档校验](../../../../server/unified/institutionDirectory.mjs)、[共享资质组件](../../../../src/doctors/DoctorDetails.tsx)、[销售录入](../../../../src/sales/DoctorFields.tsx)。`doctorAccountDirectory`按稳定ID合并旧目录供医生访问，不复制或丢弃原资质/文件；新审核关联已有账号仍需ID/版本核对。唯一员工本人SMS仍可用，多登录账号ID拒绝，不新增专业审核资格。

## 本机结果与证据

主预览：[http://127.0.0.1:5278/](http://127.0.0.1:5278/)，仅本机。当前18个医生手机号完整唯一，14待激活、1已激活、3未开通；数量仅本次快照。修复后的ADM-D01（13900009101）已在QA实际首次SMS进入原医生身份。

| 证据 | 结果 |
|---|---|
| [tests.tap](evidence/tests.tap) | 已读取35/35通过。 |
| [QA浏览器](evidence/browser-verification.json) / [主浏览器](evidence/main-browser-verification.json) | 9/9及5/5通过，无脚本错误；覆盖手机号、三态、时间顺序、两端相同资质字段和值及实际首次SMS。 |
| [main-preservation.json](evidence/main-preservation.json) | 原37账号/密码/微信保留，新增5个无密码待激活；7条授权演示改号，原资质/业务/审计及6个有效会话截止时间保留。 |
| [build.log](evidence/build.log) / [detector](evidence/detector.json) | 实现阶段类型检查及Vite build通过，保留原chunk提示；detector为[]。 |
| [finish review](finish-review.md) | 代码/UI无material findings，ship；其要求的限定文档修正已在本次补齐。 |

7张QA截图：[管理员时间/资质](screenshots/01-admin-times-and-credentials.png)、[平板](screenshots/02-admin-credentials-tablet.png)、[三态](screenshots/03-only-three-account-states.png)、[旧档案待激活](screenshots/04-repaired-history-ready-for-login.png)、[销售相同资料](screenshots/05-sales-matching-credentials.png)、[销售输入](screenshots/06-sales-credential-entry.png)、[首次登录](screenshots/07-repaired-phone-first-login.png)。主预览：[管理员](screenshots/08-main-admin-confirmed.png)、[销售](screenshots/09-main-sales-confirmed.png)。本次文档整理未重跑浏览器、测试或构建。

当前使用本机隔离持久化及合成资质；授权演示手机号不是实际身份验证或临床资格。未接真实运营商短信、官方微信或生产身份核验，未部署。
