# UI与专业工作区验收

[90页矩阵数据](evidence/visual-matrix.json)：5端 × Light/Dark ×1366/1440/1920 ×工作台/完整列表/详情。全部截图位于[visual-matrix](visual-matrix)。Header固定56px，页面无根节点横向溢出；展开侧栏224px、收起64px，主题及导航切换不改变Header高度。宽表保留内部横向滚动。

|本轮问题|修复与验证|
|---|---|
|退回文字可空|TDesign Form红星、Textarea下方错误、前后端去空白校验|
|0定位文字意见丢失|重建与CAD共用共享文字审核数据，单独显示空间定位数|
|CAD旧本地面板|接通服务端讨论、定位、已修改；按原文件快照定位，关闭恢复原工程|
|意见区空白过大|文字区不再按flex填满固定比例|
|已完成+12|删除硬编码，读真实任务数|
|待审核被称成果已锁定|待审核使用已提交审核；正式锁定仅用于审核通过|
|指定审核人被当已审核人|管理员未完成审核不显示已审核姓名/时间|
|医学影像默认偏小|物理宽高比不变，视图内Fit；定位点随真实切片定位可见|
|层厚浮点尾数|仅显示格式保留最多3位小数，1.1999999999999993显示1.2mm；底层值不改|
|迁移重复产生需求冲突|迁移所有字段后统一计算冲突，重复迁移保持幂等|

矩阵目视复核了代表性页面：品牌Logo、侧栏、标题与筛选间距、Checkbox文字间距、三列详情、阶段Icon、分页、操作列、状态Tag和深色语义表面。自动几何检查不能替代每个控件所有状态的人工穷举。专业新增面板另有实点和聊天验收，未重新设计专业工具。

关键截图：

- [必填与错误](screenshots/workflow-return-required.png)
- [重建A/B/C、讨论与修改](spatial/screenshots/designer-spatial-chat-and-modified.png)
- [CAD零定位文字](cad-review/screenshots/cad-zero-spatial-text-review.png)
- [CAD定位与讨论](cad-review/screenshots/cad-spatial-discussion-modified.png)
- [CAD深色1920](cad-review/screenshots/cad-spatial-1920-dark.png)
- [上游V02加载](screenshots/workflow-cad-approved-v02.png)
