# CliniVol A V3.8 开发变更清单 · 2026 年 12 月 16 日

**交付分支**　`codex/developer-handoff-20261216`

**固定标签**　`dev-handoff-v3.8-20261216`

**上次正式交付**　`dev-handoff-v3.8-20261214-r3`（`4f92b8769d6730a878e6315f5f073c064ecaead5`）

[本版与 R3 的完整差异](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261214-r3...dev-handoff-v3.8-20261216) · [12 月 8 日到 R3 的页面变更](HANDOFF_20261214_CHANGES.md) · [启动指南](../START_HERE.md) · [各角色交接进度](PROJECT_STATUS.md) · [设计规范](../design-system/README.md)

## 接手顺序

1. 已有 R3 工作副本先保存本地修改。获取固定标签并新建开发分支。首次接手按启动指南克隆。交付分支独立于 main。
2. 更新前后端及两个 Python 环境。R3 的有限元预览未包含本次计算服务。只更新前端会缺少作业、工程文件、体素处理和审核归档接口。
3. 用隔离订单沿上游正式成果复测。R3 已到 CAD 审核锁定，本次向后完成了有限元计算、退回修改、重算重提、复核通过和成果锁定。打印任务可接收资料，后续专业操作待设计。

```sh
git fetch origin --tags
git switch -c my-dev-1216 dev-handoff-v3.8-20261216
git diff --stat dev-handoff-v3.8-20261214-r3 dev-handoff-v3.8-20261216 -- src server
```

相对 R3，`src/` 和 `server/` 共新增 54 个文件，修改 64 个已有文件。以下按实际页面列出接入重点。

## 设计师 · 有限元分析

| 页面或步骤 | 开发需要接入和复测的行为 | 代码入口 |
| --- | --- | --- |
| 项目详情与模型树 | 从「开始分析」进入独立任务 Tab。按同一订单和任务读取获批 CAD，支持切换分析，单次选一个有效实体。保持原模型只读 | [工作区](../src/fea/FeaWorkspace.tsx) · [模型树](../src/fea/FeaTree.tsx) · [工程状态](../src/fea/useFeaProject.ts) |
| 前处理 | 检查几何 → 材料 → Gmsh TET4 体网格 → 表面总力或法向压力、固定约束 → 求解设置。检查失败保留原因，不自动修补正式实体 | [属性](../src/fea/FeaInspector.tsx) · [网格](../server/fea/geometry.py) |
| 求解与结果 | 线性静力计算支持直接法和共轭梯度法。核对进度、取消与重试，以及等效应力、总位移、极值定位、探针、变形显示和工况对比 | [计算任务](../server/fea/compute.mjs) · [求解](../server/fea/elasticity.py) · [视口](../src/fea/FeaViewport.tsx) |
| 报告与重提 | 生成并预览 PDF，下载计算数据。新报告精简内部编号，保留源数据校验。切换树节点不使求解失效，应用影响计算的变更后需重算并重新生成报告。已送审快照不可覆盖 | [报告预览](../src/fea/FeaReport.tsx) · [PDF](../server/fea/report.py) · [任务接口](../server/unified/fea.mjs) |
| 复核与交接 | 退回后逐项回复、标记修改并重提。复核通过锁定报告和应力与位移结果。按订单阶段向打印任务交接获批 CAD 原几何及匹配的分析资料，禁止使用放大变形后的几何 | [归档](../server/unified/feaArchive.mjs) · [下游输入](../server/unified/taskInput.mjs) |

[工作区规范](../design-system/fea-workspace-20261214.md) · [计算环境、隔离算例和限制](fea-20261214.md)。只验证了单实体、小变形、均质各向同性线弹性静力分析。非线性静力仅可保存草稿。早期抽查有 6 个 CAD 对象含非流形边，须先由上游处理。

## 设计师 · 三维重建

五类共 **60 个工具入口**，其中本轮新增 **22 项操作**。下表第二列为分类全部入口数量，第三列列出新增操作。已有工具继续按数据与权限决定可用状态，例如缺少可统计体素数据时「蒙版体积与统计」禁用。

| 分类 | 入口数 | 新增操作与验收重点 |
| --- | ---: | --- |
| 文件 | 6 | 新 DICOM 项目、新 NIfTI 项目、打开项目、保存项目、另存为、退出。验证恢复与离开保护。独立工程不进入订单正式送审，.cvp 依赖原资源、服务、任务及账号权限 |
| 重建 | 12 | AI 辅助分割从选点训练分类器，AI 分割采用本地高斯混合模型。两者可预览并应用，尚未接入预训练器官模型 |
| 视图 | 15 | 选择视角、快速定位、切面联动、切面复位、3D 导航指示器。核对单视图与四视图 |
| 图像 | 14 | 改变方向、组织图像、裁剪图像、应用筛选器、三角面显隐、投影方式、录像。前三项生成派生序列，保留原数据。筛选器仅改变显示 |
| 分割 | 13 | 智能填充轴状面闭合空洞。过滤蒙版可中值平滑、保留最大连通区或移除小连通区。检查预览、应用和恢复 |

**工具栏图标**　分割分类改用三块区域。八个蒙版工具统一主轮廓，操作符号区分用途。同步重绘 AI 星标、应用筛选器、四角信息显隐等。宽屏和窄屏「更多」共享状态，核对浅色、深色及禁用效果。

![五个分类](reconstruction-mask-icons-20261216/segmentation-category.png)

[图标对照](reconstruction-mask-icons-20261216/mask-icons.png) · [专业图标](../src/design-system/MedicalToolIcon.tsx) · [工具清单](../src/reconstruction/ReconstructionTools.tsx) · [指令绑定](../src/App.tsx) · [影像派生](../server/imaging/derive.py) · [体素蒙版](../server/imaging/voxel_masks.py) · [工程文件](../server/unified/reconstructionProjects.mjs)

## 医生、设计师与销售 · 已有页面变化

| 页面 | 本次改动与回归重点 | 代码入口 |
| --- | --- | --- |
| 医生病例详情 | 「查看成果」进入对应专业页。返回病例详情核对滚动位置。查看成果与正式待审核操作按权限区分 | [医生工作台](../src/doctor/DoctorWorkspace.tsx) · [导航](../src/doctor/navigation.ts) |
| 医生与设计师的三个专业界面 | 统一右侧意见浮窗、列表分区滚动和当前项深绿竖条。开关不压缩画布。医生添加建议时中央视图使用十字光标。快速切换不同意见，定位、选中行和讨论始终对应 | [面板](../src/review/ReviewCommentsPanel.tsx) · [双端规范](../design-system/professional-handoff-20261211.md) |
| 有限元双端审核 | 分别在云图、计算条件及报告第 1、2 页添加建议。退回后设计师按意见回到原提交的页码与页内位置。旧章节意见仍可定位。关窗后检查最后选择和求解有效性 | [审核界面](../src/fea/SharedFeaWorkspace.tsx) · [意见绑定](../server/unified/reviewCollaboration.mjs) |
| CAD 与三维重建 | 模型树行悬停与选中保留左右间距。设计师关闭浮窗保留最后查看的对象或图层，主动切换工作节点后再编辑。核对上游标注、已提交快照、未提交对象的可见范围 | [CAD](../src/cad/CadWorkspace.tsx) · [三维重建](../src/review/ProfessionalReviewWorkspace.tsx) |
| 成果与记录 | 日常入口隐藏 V01 等版本号，去掉孤立的「只读」字样，保留控件禁用反馈与权限限制。记录使用「第 N 次提交」，历史回看标明版本。来源和审计关联不变 | [版本显示规则](../src/review/submissionDisplay.ts) |
| 设计师任务目录 | 限制缓存大小，处理存储额度不足。核对历史记录较多时打开任务与本地工程保存 | [目录缓存](../src/business/linkedCatalog.ts) |
| 销售订单详情 | 「设计阶段」暂时移除「协助医生审核」入口，保留成果查看和原有授权分享。检查待审核、已完成两种状态 | [订单详情](../src/sales/OrderPages.tsx) · [成果](../src/sales/business/OrderResults.tsx) |

## 上线前核对

- 生产环境隐藏 CAD、有限元模型树的「移除模型」「载入模型」及三维重建影像序列的「载入影像」。不要误删「文件」菜单中的独立新建工程功能。[测试开关](../src/professional/localTestTools.ts)
- 有限元本地 STL 试算和模拟提交只用于独立验证，不产生医生待办。正式任务须校验订单、角色、上游版本、几何文件及计算存档的一致性。核实 Gmsh 许可、报告字体与计算资源隔离。
- 当前为本地原型及隔离业务联调，未做临床精度、生产负载或制造验收。未包含原机业务数据、账户、原始影像和个人测试文件。

## 复测命令

在仓库根目录按[启动指南](../START_HERE.md)装好依赖和两个 Python 环境。构建通过，有大分块提示。以下 38 个 Node 测试文件共 223 项通过，另有 7 项力学测试通过。

```sh
pnpm run build
node scripts/check-design-docs.mjs
.local/fea-python/bin/python3 -B tests/fea-mechanics.py
node --test --test-concurrency=2 \
  tests/automatic-doctor-reviewer-20261204.test.mjs \
  tests/cad-batch-delivery-20261214.test.mjs \
  tests/cad-hollow-aspect-20261214.test.mjs \
  tests/cad-hollow-batch-20261214.test.mjs \
  tests/cad-upstream-annotations.test.mjs \
  tests/cad-walkthrough-20261209.test.mjs \
  tests/cross-role-flow-20261201.test.mjs \
  tests/delivery-eligibility-20261211.test.mjs \
  tests/designer-catalog-cache.test.mjs \
  tests/designer-permissions-20261207.test.mjs \
  tests/doctor-case-history-20261203.test.mjs \
  tests/doctor-case-list-20261203.test.mjs \
  tests/doctor-current-review-20261204.test.mjs \
  tests/doctor-workflow-20261202.test.mjs \
  tests/downstream-activation-20261204.test.mjs \
  tests/fea-business-20261214.test.mjs \
  tests/fea-local-model.test.mjs \
  tests/imaging-pipeline-20261202.test.mjs \
  tests/imaging-planes-20261202.test.mjs \
  tests/layer-names-20261211.test.mjs \
  tests/leader-order-assignment.test.mjs \
  tests/medical-cad-20261209.test.mjs \
  tests/professional-handoff-20261211.test.mjs \
  tests/professional-simulation-20261207.test.mjs \
  tests/reconstruction-annotations-20261214.test.mjs \
  tests/reconstruction-derive-20261216.test.mjs \
  tests/reconstruction-draft-20261207.test.mjs \
  tests/reconstruction-masks-20261216.test.mjs \
  tests/reconstruction-project-files.test.mjs \
  tests/reconstruction-source-20261201.test.mjs \
  tests/reconstruction-submit-20261207.test.mjs \
  tests/reconstruction-view-tools-20261216.test.mjs \
  tests/reconstruction-working-series.test.mjs \
  tests/review-collaboration-20261204.test.mjs \
  tests/review-spatial-markers-20261208.test.mjs \
  tests/submission-display.test.mjs \
  tests/unified-business.test.mjs \
  tests/view-cube-motion-20261214.test.mjs
```

浏览器专项另需启动本地 5278 服务，准备 Playwright、Chromium 和 Google Chrome。若 Playwright 未在当前项目解析路径内，分别将 `CLINIVOL_QA_PLAYWRIGHT` 和 `PLAYWRIGHT_MODULE` 设为本机 Playwright 模块入口。以下默认使用隔离数据，无需私人 CT 样本。

```sh
node tests/fea-view-reviewer.mjs
node tests/fea-view-reviewer.mjs --doctor
node tests/reconstruction-toolbar-browser.mjs
```

- 两种审核身份及三维重建工具栏专项均通过。医生端三维重建意见 E 曾出现一次等待超时，随后连续复测未复现。浏览器与业务接口分段验证，未从销售建单起逐屏重跑全部角色。
- 独立的 `node scripts/check-design-system.mjs` 仍在 R3 已有的登录页图标适配检查处停止。该页本次未改。
