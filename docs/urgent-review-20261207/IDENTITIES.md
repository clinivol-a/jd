# 当前身份与同名审计

实际登录记录 42 条，原始成员登记 38 条。以下身份按稳定 ID 保留；姓名只用于显示。

|姓名|稳定ID|手机号|账号状态|来源|医生绑定|处理|
|---|---|---|---|---|---|---|
|李明|4wX73gX6C0PZ63nF9tMh-gs24LTG8OhkMA2t_b8vsn8|138****0002|approved|legacy-admin-directory|-|保留，不按姓名合并|
|李明|li-ming|-|no-login-account|legacy-admin-directory|-|仅归档旧成员投影，历史保留|
|沈言|review-account-2|199****4102|approved|isolated-review-fixture|-|保留，不按姓名合并|
|沈言|ADM-E02|199****8109|approved|isolated-workflow-20261201|-|保留，不按姓名合并|
|顾清和|review-account-3|199****4103|rejected|isolated-review-fixture|-|保留，不按姓名合并|
|顾清和|ADM-M01|-|no-login-account|legacy-admin-directory|-|保留，不按姓名合并|
|周明哲|DOCTOR-1b37af21-d1c9-498d-9e1f-3ecbc5645451|199****1002|approved|doctor-directory-approval|D-2 / H-B|保留，不按姓名合并|
|周明哲|DOCTOR-85c86417-49e6-41ac-9219-d4eb1cb31a10|139****9101|approved|doctor-directory-approval|ADM-D01 / ADM-H01|保留，不按姓名合并|
|许承安|DOCTOR-4246b61d-0b28-41d2-84b0-2b7a51d71b8c|199****2005|approved|doctor-directory-approval|D26-5 / H-B|保留，不按姓名合并|
|许承安|DOCTOR-f7e3be03-4fc7-45f5-a205-935f5de284fc|199****2925|approved|doctor-directory-approval|D-72ebae07-cbb8-4e7a-a7c3-7baeb67f6cc5 / H-79c3c14b-2347-4484-a339-e7d618f959d2|保留，不按姓名合并|
|林致远|DOCTOR-628c9fc4-d612-4f81-9a3e-fb953c110bc4|199****1001|approved|doctor-directory-approval|D-1 / H-A|保留，不按姓名合并|
|林致远|DOCTOR-a234845c-2435-4c75-8369-b6b82a255619|139****9102|approved|doctor-directory-approval|ADM-D02 / ADM-H02|保留，不按姓名合并|

顾之衡 WORKFLOW-REVIEWER-01 缺少已核验 Doctor Binding：组织改为待核验，关闭无依据的专业审核资格；没有猜测或新建医院。

顾清和 ADM-M01 无登录账号，仅保留 doctors:review。周景明 super-admin 保存11项权限，现有兼容逻辑实际生效14项；未改写原授权。review-account-3 是已退回的同名申请，不能据姓名与 ADM-M01 合并。

li-ming 的原登录已存在真实归档审计事件；仅停止重复的在职成员投影。原始账号归档文件缺失，不能证实与现销售李明为同一自然人，因此未合并账号或迁移历史业务。
