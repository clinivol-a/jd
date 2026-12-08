# 17项交付核对

|序号|要求|当前交付与结论|
|---|---|---|
|1|六类已指出问题根因与修复|[REPORT.md](REPORT.md) 六项表格|
|2|主动发现问题|[REPORT.md](REPORT.md) 追加问题与模型格式、阶段初值、区域撤销等修复|
|3|顾清和/周景明实际权限|[IDENTITIES.md](IDENTITIES.md)，1项对保存11/有效14项，未自动扩权|
|4|角色筛选截图|[唯一六角色及全部](screenshots/03-unique-role-options.png)|
|5|同名身份映射|[IDENTITIES.json](IDENTITIES.json)，不按姓名合并；旧李明原档不足已说明|
|6|医生角色/医院/授权截图|[医生编辑](screenshots/04-doctor-professional-grant-and-hospital.png)，顾之衡无医院证据，显示待核验|
|7|未保存弹窗及真实操作|[guard证明](evidence/guard-proof.json)、[CAD保存证明](evidence/cad-save-proof.json)、专项截图|
|8|当前全部订单审计|[82笔CSV](ORDERS.csv)、[详细JSON](ORDERS.json)、[例外](EXCEPTIONS.md)|
|9|新单全流程|[CV-2026-0080操作与7份文件](WORKFLOW.md)，仅在当前数据副本新增|
|10|退回/修改重提|重建V01→退回、V02→多点退回、V03通过；CAD V01退回→不同字节V02通过|
|11|CAD精确正式上游|[JOURNEY.json](evidence/JOURNEY.json) cadUpstream 和批准哈希，未引用退回版或其他订单|
|12|五端一致性/权限|[VISIBILITY.json](VISIBILITY.json)、[重启后的五端核对](evidence/restart-proof.json)|
|13|五端主要页面视觉|[UI.md](UI.md)，90张当前截图及专项控件截图|
|14|测试成功/失败/未执行|[TESTS.md](TESTS.md)，519自动测试通过，明确临床算法与真实制造未执行|
|15|实际修改与Diff|[CHANGES.md](CHANGES.md)、[patch](CHANGES.patch)、[前后哈希](CHANGES.json)|
|16|规范/字段更新|[组件规范](../../design-system/component-rules.md)、[业务字段](../product/field-dictionary.md)、根目录START_HERE.md|
|17|可回退备份|[BACKUP.md](BACKUP.md)，3721项私有备份与2635项源包一致性证明|

存量异常与算法边界没有伪装修复；本轮验收结论为“代码整改及业务流转验证完成，存量资料和专业能力限制需按例外处理”。
