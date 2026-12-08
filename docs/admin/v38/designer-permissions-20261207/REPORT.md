# 工程设计师专业权限与任务分配联动｜2026-12-07

已保持现有岗位和角色体系，在成员与权限Drawer增加四项专业设计权限复选框及全选，采用现有TDesign组件和授权确认流程。成员表只显示实际配置的中文专业名称，顺序固定；无专业权限或无独立生效范围显示“-”。本人任务基础访问限制保持。

## 同源与兼容

`src/auth/designPermissions.mjs`是四项业务名称、授权映射、候选和访问检查的共用目录。成员列表、编辑初值、业务组长候选、管理端既有分配入口、后端首次/调整分配和个人专业任务访问均读取同一授权事实。已有permissions、positionPermissions和stages的明确授权在未配置新字段时兼容映射；保存后`designPermissions`为权威值，空数组不会被历史stages补回。当前主运行库既有账号和人员的权限数据与修改前一致，未批量重置。

撤销对应专业权限或移除设计岗位前，服务端检查共享任务和原管理登记中的未完成任务；有任务须先交接，拒绝时不写授权或任务。完成后的历史负责人、审核记录和成果不改写。专业设计权限不隐含管理权限；历史限定管理授权也不会因修改专业权限被补成完整管理员权限。原订单范围、负责组长及角色授权规则继续生效。

## 验证

- 自动化全量533项通过，新增8项专业权限实质测试：旧授权映射、单项/多项/全选/清空及持久化、非法/过期/未确认/越权请求、未完成任务撤销保护、候选与专业入口同源、人员停用及越范围、交接后撤销及旧候选重分配拒绝、专业授权与限定管理角色相互独立。
- 构建通过；已有Vite大分块提示保留。
- 隔离浏览器21项检查通过（0未捕获错误），覆盖成员初值、四项选择、全选保存、刷新回显、全部清空、列表中文及空范围、未完成任务交接保护、四阶段候选及空候选禁用。证据见本目录截图及RESULT.json；完整日志在`.local/design-permissions-20261207/`。
- 使用1440px与1024px桌面宽度检查Drawer，未修改全局字体、间距、样式、Header或其他岗位表单。
- 本地预览http://127.0.0.1:5278已实测可用。未重置登录、未部署。浏览器测试的成员和订单仅在私有运行副本，不写入用户主库。

## 文件

主要实现：src/auth/designPermissions.mjs及类型声明、server/unified/designAccess.mjs；src/admin/MemberAccessForm.tsx、AdminWorkspace.tsx、memberPolicy.mjs、model.ts、dataAuditRules.mjs；server/admin/memberAccess.mjs、service.mjs；server/unified/directory.mjs、orderAssignment.mjs、service.mjs、files.mjs、reconstruction.mjs；server/leader/service.mjs与src/leader两个分配Dialog/model.ts；src/App.tsx及auth/client.ts。

新测试见tests/designer-permissions-20261207.test.mjs。原有6份测试夹具补充明确的专业授权前提，岗位撤销测试改为先验证拒绝、任务完成后再撤销。仅本轮增量见[CHANGES.patch](CHANGES.patch)。
