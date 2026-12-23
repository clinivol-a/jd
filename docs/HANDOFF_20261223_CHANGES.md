# CliniVol A V3.8 开发变更清单 · 2026 年 12 月 23 日

**本次交付把专业流程从有限元获批后的资料接收，推进到打印方案获批、进入待生产。** 设备回执只在隔离环境验证，尚未连接厂商设备，也未完成实物制造、质检、交付或关单。

| 版本 | 固定标签 | 交付分支 |
| --- | --- | --- |
| [12 月 16 日](HANDOFF_20261216_CHANGES.md) · `7af5487` | `dev-handoff-v3.8-20261216` | `codex/developer-handoff-20261216` |
| 12 月 23 日 | `dev-handoff-v3.8-20261223` | `codex/developer-handoff-20261223` |

[GitHub 逐文件对比](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261216...dev-handoff-v3.8-20261223) · [启动与依赖](../START_HERE.md) · [项目进度](PROJECT_STATUS.md) · [设计规范](../design-system/README.md)

## 接手本版

已有仓库请先保存本地修改，再从固定标签新建自己的开发分支。使用开发 ZIP 可直接按启动指南安装依赖，Git 历史、索引检查和早期验收附件请在仓库中查看。

```sh
git fetch origin --tags
git switch -c my-dev-1223 dev-handoff-v3.8-20261223
git rev-parse HEAD
git diff --stat dev-handoff-v3.8-20261216 dev-handoff-v3.8-20261223
```

## 相比上次交付

12 月 16 日已有三维重建五类工具栏、CAD 与有限元审核锁定和双端意见定位。本次增量按角色和页面划分如下。

| 角色或页面 | 本次改动 | 开发入口 |
| --- | --- | --- |
| 销售 · 创建订单 | 医学影像可一次上传多个原包，按序列汇总张数。普通附件独立展示，无内容时隐藏。 | [影像上传与受理](review-1221/imaging.md) |
| 组长 · 受理与分配 | 可预览切片、调窗和选择重建序列。按阶段安排负责人和计划日期，允许提前分配。更换或清空负责人需填写原因，已开始任务受保护。 | [分配窗口](../src/leader/LeaderOrderAssignmentDialog.tsx) · [影像预览](../src/leader/OrderImaging.tsx) |
| 任务首页、消息与统计 | 待分配按当前能处理的任务计数。直接上游批准且成果锁定后通知负责人，未分配时通知组长。查看详情不会开工，设计师主动开始或继续，读取失败允许重试。 | [状态规则](review-1221/workflow.md) · [任务激活](../server/unified/taskActivation.mjs) |
| 三维重建 | 按已确认序列切换和恢复工程，蒙版与模型可独立管理，按所选模型和标注提交。增加历史文件、Mesh 编辑、CT 支架排除与本地 AI 分割。 | [序列继承](review-1221/reconstruction.md) · [对象管理](../src/reconstruction/BenchPanel.tsx) |
| CAD、有限元与医生审核 | CAD 延续获批重建版本与工程标注。有限元补充材料选择、报告说明编辑、边界条件展示和网格结果比对。统一四个专业工作区属性栏收展，审核时可回看提交版本。 | [属性栏](review-1221/panels.md) · [报告编辑](../src/fea/FeaReportFields.tsx) |
| 管理员 | 可维护有限元材料名称与启停状态。工程师填写材料参数。打印专业权限和打印执行授权分别管理，撤销专业权限时同步撤销执行权。 | [材料维护](../src/admin/ProjectNameManager.tsx) · [成员授权](../src/admin/MemberAccessForm.tsx) |
| 3D 打印 · 设计师和审核人 | 新增专业工作区。接收获批 CAD 原始几何和匹配的分析资料，执行检查、摆放、支撑、切片及路径预览，生成试验 G-code 与 PDF。支持退回修改、复审和锁定。 | [工作区](../src/print/PrintWorkspace.tsx) · [业务接口](print-20261217/api.md) · [审核流程](print-20261217/business.md) |
| 打印执行 | 已授权且本人负责的任务可登记设备、核对文件、创建任务、再次确认启动。隔离适配器覆盖暂停、断连、恢复与归档。 | [权限和入口](print-20261217-r2/roles.md) · [执行说明](print-20261217-r2/execution.md) · [服务](../server/unified/printExecution.mjs) |

## 三维重建复测重点

1. **文件与影像。** 用两组序列分别生成蒙版和模型，切换、保存、重开，核对结果归属及版本。检查[历史文件、打开和另存为](../src/reconstruction/useEngineeringFiles.tsx)，确认不同账号、任务间不能互开。`.cvp` 引用本机资源，移交文件时不能假设它包含全部影像。独立工程不能代替订单成果送审。DICOM 标签脱敏无法消除像素内烧录的信息。
2. **对象管理。** 右侧页签为「蒙版 / 模型 / 测量」。验证新建、阈值分割、区域生长、计算零件、显隐和批量 STL 导出。核对测距与测角提示只在测量页显示，切换页签后不残留。检查历史文件图标、右下角 ViewCube、工具栏保存反馈、对话框取消与主操作。[文件测试](../tests/browser/reconstruction-files-1222.mjs) · [稳定性测试](../tests/browser/reconstruction-stability-1222.mjs)
3. **支架和 Mesh。** 检查 CT 中可分离的扫描支架是否排除，骨性结构是否保留。粘连或形态相似时需人工复核。检查[包裹计算](../server/imaging/mesh_wrap.py)随模型尺度和计算预算调整，允许修改间隙等参数。核对选区、抓取、磁铁、平滑、撤销重做、保存为新模型和原模型保留。[编辑工作区](../src/reconstruction/MeshWorkspace.tsx) · [浏览器场景](../tests/browser/reconstruction-mesh-editor.mjs)
4. **AI。** 先执行 `pnpm imaging:setup`，再按需执行 `pnpm run imaging:organs` 和 `pnpm run imaging:feet`。TotalSegmentator 提供 140 个可选条目，FennecSeg limbs28 增加足骨整体、跗骨、跖骨、趾骨四项，条目包含组合目标。权重、原始影像和本机环境不随交付分发。结果需逐层复核，仅供研发评审，未验证临床精度。[模型环境](RECONSTRUCTION_LOCAL_MODELS.md) · [足骨安装与限制](reconstruction-foot-ai.md)

## 联调与上线注意事项

- 使用 Node.js 24、pnpm 11.25.0 和 Python 3.12。执行 `pnpm install --frozen-lockfile`，再分别初始化影像、有限元、打印环境。开发服务使用 `CV_DEV_PORT=5278 CV_AUTH_PORT=5279 pnpm admin:dev`。仅启动前端无法进行完整计算。
- 上线前隐藏 CAD 和有限元模型树的「移除模型」「载入模型」以及三维重建的「载入影像」本地测试入口。影像序列标题栏现有「打开工程」还需单独核查权限。文件菜单中独立工程读写与正式送审分别验收。关闭演示数据、试算和模拟提交入口。
- [有限元](fea-20261214.md)当前按合格的单实体、线性静力工况验收，非线性仅存草稿。验证报告参数、计算版本、审批版本一致，切片使用获批 CAD 几何。
- [打印环境](print-engine-20261217.md)需执行 `pnpm print:setup` 并准备 PrusaSlicer 2.9.8，必要时配置 `CV_PRUSA_SLICER` 和中文字体。普通本地服务未接入真实打印机，开发 G-code 禁止用于实机。不能用测试回执推进真实生产或关单。

## 验证记录与复测命令

**本次交付检查（12 月 23 日）** 使用待交付源码隔离构建，TypeScript 和 Vite 通过，仍有大分块提示。32 个 Node 专项测试文件共 171 项通过、零跳过。Python 支架排除 7 项、足骨 2 项通过。足骨测试覆盖空间和标签处理及模型加载，未以此推断分割准确性。

**另行复测的历史问题**　3 个历史脚本共 4 项，1 项通过、3 项失败。下列失败也见于 12 月 21 日的本地记录，未修改断言来绕过检查。

| 检查项 | 本次结果与接手建议 |
| --- | --- |
| `doctor-demo-seed-20261202` | 演示数据在生成重建成果前尝试提交，需调整演示准备顺序。 |
| `linked-demo-freeze` | 旧冻结样式快照与当前 `tokens.css` 不一致，需核实快照范围。 |
| `presentation-console` | 演示用认证替身缺少 `auth.publicAccount`，需补齐测试接口。 |
| `node scripts/check-design-system.mjs`（独立检查） | 在三维重建工具栏旧清单处停止，需核对「快速重建」等新增命令后继续检查。 |

**复测准备。** 仅使用获授权的隔离测试数据。将 `CLINIVOL_CT_PACKAGES` 指向两份分包所在目录，`CLINIVOL_QA_CT_ZIP` 指向中心孔合成 CT ZIP。若需浏览器联调，另按[浏览器验收说明](../tests/browser/README.md)准备 Playwright。固定标签的 Git 工作副本中可用以下命令复测，核对跳过项和失败项。

```sh
pnpm run build
node scripts/check-design-docs.mjs
base=dev-handoff-v3.8-20261216
current=dev-handoff-v3.8-20261223
{ git diff --name-only "$base" "$current" -- 'tests/*.test.mjs'
  printf '%s\n' tests/reconstruction-*.test.mjs
} | sort -u | xargs node --experimental-strip-types --test --test-concurrency=2
.local/imaging-python/bin/python tests/reconstruction-scan-support.py
.local/organ-ai/venv/bin/python tests/reconstruction-foot-ai.py
node --experimental-strip-types --test --test-concurrency=1 tests/doctor-demo-seed-20261202.test.mjs tests/linked-demo-freeze.test.mjs tests/presentation-console.test.mjs
node scripts/check-design-system.mjs
```

**此前联调记录（12 月 21 日）**　[四阶段场景](../tests/flow-20261221.mjs)使用两份合成 CT 原包，在同一隔离订单完成重建、CAD、有限元及打印方案审核。打印 V01 退回，V02 通过并进入待生产。该记录与本次打包专项分别统计。本次未重跑所有角色的浏览器操作、百万面模型或实机打印。
