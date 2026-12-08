# 医生端字段与文案定向修正（2026-12-03）

本轮回应四点反馈，只修改医生端及对应规范。本机预览：http://127.0.0.1:5278/#doctor/home；医生13800000005。未部署。

1. 审核中心待审核成果每行是一个任务的具体成果提交。同一订单三维重建和CAD均需审核时保留两行；审核记录每行是一项实际审核决定，同阶段退回重提也保留不同历史事件。
2. 原隔离演示中三条难懂的通过意见，在医生展示层统一为“已核对设计成果，同意通过。”。表格、详情、阶段、Timeline和通知共用同一映射；原事件及其他实际填写意见保留。
3. 病例设计阶段列从96px改为160px，四个原尺寸图标完整展示、禁止收缩；适当收窄名称、医院与日期字段。原Icon与Tooltip不变。窄视口继续横向滚动。
4. 原“进行中病例”Tag是首页统计带入的真实筛选条件，现明确写“订单状态：处理中”；关闭或重置会解除，不隐藏有效筛选。

## 验证

- 33项规则/服务测试通过，TypeScript和Vite构建通过。
- 17项实际浏览器检查通过：四阶段图标在Light 1366/1440/1920/1024及Dark 1440/1024均完整可见；0070保留两条不同阶段记录；列表、详情、阶段意见同源；统计带入、关闭与重置都实际生效。
- 审核事件及主预览业务状态均保持原值，未消费待办。未改其他角色、登录或共享专业审核状态机。

[浏览器记录](browser-verification.json) · [验证摘要](validation.json) · [本轮Diff](DIFF.patch)

截图：[四阶段](screenshots/light-1440-all-stage-icons.png)、[审核意见](screenshots/review-history-readable-notes.png)、[统计筛选](screenshots/explicit-processing-condition.png)。

主要文件：src/doctor/orderPresentation.tsx、doctor.css、model.ts、DoctorWorkspace.tsx、DoctorStageSummary.tsx；对应组件规范、一致性规范、Surface Brief及保护实际审核意见的定向测试同步更新。
