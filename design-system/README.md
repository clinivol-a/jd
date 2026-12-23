# 科立沃 A 方案设计与交互规范

CliniVol A V3.8 · 2026 年 12 月 23 日 · [项目进度](../docs/PROJECT_STATUS.md) · [新同事启动指南](../START_HERE.md) · [R2 销售建单与演示重建](../docs/HANDOFF_20261223_R2_CHANGES.md) · [首版页面改动](../docs/HANDOFF_20261223_CHANGES.md)

## 开始改界面前先读这六份

| 顺序 | 文档 | 用它确认什么 |
| --- | --- | --- |
| 1 | [开发约定](../AGENTS.md) | 方案 A 的范围、组件复用、修改与验收要求 |
| 2 | [视觉 Token](tokens.md) | 品牌色、语义色、字体、间距、圆角、阴影和主题 |
| 3 | [图标规范](icons.md) | 图标语义、笔画、尺寸和专业图标例外 |
| 4 | [组件规则](component-rules.md) | 表格、按钮、弹窗、提示、错误反馈和各角色的状态 |
| 5 | [页面与交互一致性](ui-ux-consistency.md) | 布局、导航、返回路径、跨角色操作 |
| 6 | [业务字段字典](../docs/product/field-dictionary.md) | 字段含义、数据来源、状态与关联关系 |

[产品说明](../PRODUCT.md)和[设计说明](../DESIGN.md)交代产品范围和设计依据。同一场景有多轮修订时，按[开发约定中的优先级](../AGENTS.md#优先级与冲突处理)处理。历史截图中的控件和测试数据只反映当时版本。

## 按开发任务查阅

| 任务 | 规范 | 代码与资源 |
| --- | --- | --- |
| 主题与组件 | [Figma 变量映射](figma-variable-mapping.md) · [Token 数据](tokens.json) | [运行时变量](../src/design-system/tokens.css) · [通用组件样式](../src/design-system/components.css) · [TDesign 入口](../src/design-system/tdesign.tsx) |
| 图标与阶段卡 | [阶段卡尺寸](stage-card-dimensions.md) · [阶段卡配色](stage-card-colors.md) | [图标组件](../src/design-system/CliniVolIcon.tsx) · [阶段卡样式](../src/design-system/stageCards.css) |
| 影像与模型、CAD 上游标注 | [工程标注与审核交接](professional-handoff-20261211.md#工程标注与正式版本交接) · [接口与验收](../docs/reconstruction-annotations-20261214.md) | [三维重建树](../src/review/SeriesPanel.tsx) · [只读标注](../src/cad/CadUpstreamAnnotations.tsx) |
| 三维重建工具栏 | [五类工具与图标](icons.md#三维重建专业工具栏2026-12-16) · [本次功能与验收](../docs/HANDOFF_20261223_CHANGES.md) | [工具](../src/reconstruction/ReconstructionTools.tsx) · [图标](../src/design-system/MedicalToolIcon.tsx) |
| 通用树操作 | [搜索、收起、重命名与本地测试入口](../docs/tree-interactions-20261211/DEVELOPER_HANDOFF.md) | [测试入口开关](../src/professional/localTestTools.ts) · [图层名称](../src/professional/EditableTreeName.tsx) |
| CAD 工具与视口 | [工作区基础](cad-round6.md) · [标尺与图标细节](cad-r6-six-ui.md) · [连续加工与参数面板](cad-workflow-20261211.md) | [专业工具清单](../src/cad/medicalCatalog.ts) · [工作区](../src/cad/CadWorkspace.tsx) |
| 鼠标、工作区标签、批量镂空、ViewCube | [最新交互与模型树规则](cad-interaction-model-tree-20261211.md) | [批量镂空](../src/cad/HollowBatchPanel.tsx) · [视角控件](../src/professional/ViewCube.tsx) |
| 有限元分析 | [专业工具、模型树与审批](fea-workspace-20261214.md) · [验收与运行边界](../docs/fea-20261214.md) | [分析工作区](../src/fea/FeaWorkspace.tsx) · [任务接口](../server/unified/fea.mjs) · [计算进程](../server/fea/worker.py) |
| 3D 打印 | [打印工作区](print-workspace-20261217.md) · [角色与执行权限](../docs/print-20261217-r2/roles.md) · [图标表](../docs/print-20261217-r2/screens/18-icons.png) | [工作区](../src/print/PrintWorkspace.tsx) · [任务接口](../server/unified/print.mjs) · [计算进程](../server/print/worker.py) |
| 成果交接与审核 | [三维重建、CAD、有限元及双端审核](professional-handoff-20261211.md) · [跨角色流程](../docs/CROSS_ROLE_WORKFLOW_20261201.md) | [专业审核](../src/review/ProfessionalReviewWorkspace.tsx) · [审核意见](../src/review/ReviewCommentsPanel.tsx) |
| 回归验收 | [验证记录](validation.md) · [验收清单](../docs/ACCEPTANCE_CHECKLIST.md) | [浏览器验证条件](../tests/browser/README.md) |

## 容易误用的旧规则

- CAD 的 B 区现为七项。视图入口已移入工具栏，旧图中的左侧四按钮和独立建模历史入口已移除。
- **正式版不显示本地测试入口。** CAD 模型树的「移除模型」（删除模型）、「载入模型」、三维重建影像序列的「载入影像」和[有限元模型树的「移除模型」「载入模型」](fea-workspace-20261214.md#本地载入模型)仅供本地测试。正式版三处标题栏均只保留「搜索」「收起」。[上线验收要求](../docs/tree-interactions-20261211/DEVELOPER_HANDOFF.md)
- 三维重建、CAD、有限元和 3D 打印的医生端和设计师端都从工具栏打开右侧「审核意见」浮窗。开关浮窗不挤压视图。医生点「添加建议」后，中央视图显示十字光标。设计师关窗后保留最后定位的图层。

## 页面参考

[工作台与任务](../.impeccable/surfaces/src-app-tsx.md) · [CAD](../.impeccable/surfaces/src-cad-cadworkspace-tsx.md) · [医生](../.impeccable/surfaces/src-doctor-doctorworkspace-tsx.md) · [组长](../.impeccable/surfaces/src-leader-leaderworkspace-tsx.md) · [管理员](../.impeccable/surfaces/src-admin-adminworkspace-tsx.md) · [通知](../.impeccable/surfaces/src-notifications-notificationcenter-tsx.md)

新增规范时把原文和这里的相对链接一起提交。交付前在仓库根目录运行 `node scripts/check-design-docs.mjs`，检查索引覆盖范围及 Git 中的文件。
