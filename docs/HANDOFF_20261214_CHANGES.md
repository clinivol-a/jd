# CliniVol A V3.8 · 12 月 14 日 R3 旧页面改动清单

**主要对比范围**　[12 月 8 日交付版 → 12 月 14 日 R3 开发交付版](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261208...dev-handoff-v3.8-20261214-r3)。页面表与文件清单覆盖这段时间的全部变更。

[先看全局流程、当前进度与待设计界面](PROJECT_STATUS.md)

**已经接过旧版的同事，请先核对自己负责的页面。** 相比 12 月 8 日，`src/` 和 `server/` 中修改了 51 个已有文件，新增了 67 个文件。只复制新建的 CAD 组件会漏掉病例排序、任务切换、审核返回、成果交接和服务端校验。请按模块合并，保留业务系统已有实现。

[设计规范总目录](../design-system/README.md) · [安装和启动](../START_HERE.md) · [正式版工具栏验收](tree-interactions-20261211/DEVELOPER_HANDOFF.md)

> **正式版不显示三个本地测试入口。** CAD 模型树的「移除模型」（删除模型）和「载入模型」、三维重建影像序列的「载入影像」仅供本地测试。正式版两处标题栏从左到右均为「搜索」「收起」。正式来源随任务加载。
>
> **联调注意**　[CAD 来源异常提示](../src/cad/medicalContext.ts)中还有“从模型树载入 STL”的本地提示。上线接入时，请按上游状态引导补交或重新关联正式成果，勿据此恢复载入按钮。

## 选自己的接入版本

点击日期查看从该次交付到本次固定标签 `dev-handoff-v3.8-20261214-r3` 的累计差异。下表只统计 `src/` 与 `server/` 下的文件，包含样式、类型及目录内说明。GitHub 对比页还包含规范、测试、依赖和其他文件。

| 上次接入版本 | 起点 | 已有文件改动 | 新增文件 | 需要补看的旧版变化 |
| --- | --- | ---: | ---: | --- |
| [12 月 8 日](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261208...dev-handoff-v3.8-20261214-r3) | `ffc7c92` | 51 | 67 | 直接看下方的页面表 |
| [11 月 27 日](https://github.com/clinivol-a/jd/compare/dev-handoff-20261127...dev-handoff-v3.8-20261214-r3) | `25d01fb` | 107 | 200 | 先核对 [12 月 8 日交付](HANDOFF_20261208_DEVELOPMENT.md)、[跨角色变化](seven-fixes-20261208/REPORT.md)与[任务状态调整](final-four-20261208/REPORT.md) |
| [11 月 23 日 · V2](https://github.com/clinivol-a/jd/compare/a7f8d6ec39c9d6f953e19253a34ea6be8b0d524a...dev-handoff-v3.8-20261214-r3) | `a7f8d6e` | 79 | 252 | 再补看 [11 月 27 日全模块交付](HANDOFF_20261127_ALL_MODULES.md)的管理员、成员岗位、权限、区域和资产管理 |
| [11 月 4 日 · V1](https://github.com/clinivol-a/jd/compare/3f4911050c6b21e496c20a809730ca70cdfcd8f9...dev-handoff-v3.8-20261214-r3) | `3f49110` | 27 | 357 | 从[设计师工作台、项目详情、审核记录和通知的变化](DESIGNER_DELTA_V1_TO_V2.md)及 [V2 销售和账号交付](HANDOFF_20261123_V2.md)开始核对 |

### 已接入 12 月 14 日版本的同事

[从 R2 对比](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261214-r2...dev-handoff-v3.8-20261214-r3)涉及 29 个原有文件和 7 个新文件。[从上午版对比](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261214...dev-handoff-v3.8-20261214-r3)涉及 31 个原有文件和 7 个新文件。以上仅计 `src/` 和 `server/`。

**R3**　新增[三维重建与 CAD 标注交接](reconstruction-annotations-20261214.md)，涉及三维重建模型树、测量、成果选择、医生审核快照、CAD 参考模型及显示菜单。服务端校验影像来源、模型与标注版本，并修复下游未就绪时提前写入输入引用的问题。

**R2**　上午标签 `dev-handoff-v3.8-20261214` 保留作历史记录。R2 的界面补改集中在医生审核三维重建成果时的「审核意见」，涉及[工具栏](../src/App.tsx)、[审核工作区](../src/review/ProfessionalReviewWorkspace.tsx)和[浮窗样式](../src/review/review.css)。同步更新了规范和测试，服务端及业务流程没有新增改动。下方清单以 12 月 8 日为基准，已包含这次补改。

## 12 月 8 日以后，原有页面改在哪里

| 页面与入口 | 现在的行为 | 合并后重点检查 |
| --- | --- | --- |
| 全角色 · [头像和账号切换](../src/auth/AccountMenu.tsx) | 头像暂时加载失败会重试，切换账号时重置。退出登录清理该账号的 CAD 临时会话。 | 断网恢复、切换账号、退出重登后头像与工作区归属正确。 |
| 设计师 · [项目详情](../src/projects/ProjectPages.tsx)与[专业任务标签](../src/projects/professionalTabs.ts) | 同一订单的多个可访问阶段可并开，标签显示专业阶段和订单。跨订单先确认保存并切换。共享任务按实际阶段显示入口提示。 | 取消、保存失败、尚有未确认草稿时保留原订单。刷新只恢复一个订单的专业标签。 |
| 设计师 · [工作区保存与提交](../src/WorkspaceTaskActions.tsx) | 区分未修改、未保存、保存中、已保存和保存失败。保存时间跨日更新。离开 CAD 要等待保存检查。 | 切换任务、前进后退和退出登录时，未确认的修改不可被静默丢弃。 |
| 医生 · [工作台病例表、我的病例](../src/doctor/model.ts) | 两张表由待审核优先、按更新时间等排序改为按病例创建时间倒序，保留待我审核等筛选。 | 旧病例收到新审核任务后不应挤到新病例前面。两页筛选一致。 |
| 三维重建 · [影像与模型](../src/review/SeriesPanel.tsx) | 影像序列、分割结果和提交成果平级，审核通过后显示最终成果。搜索、收起与 CAD 一致。读取异常时可重试，成功后可关闭提示。患者节点固定，检查、序列及成果的展示名称可双击编辑。 | 名称按用户和任务保存。别名不改患者信息、源文件、审核版本或模型标识。 |
| 三维重建 · [源影像与模型](../src/reconstruction/SourceImagingViews.tsx) | 从任务影像生成 STL，显示计算状态并可重试。相同输入可复用结果。提交与最终成果显示版本和锁定状态。 | 首次生成、失败保留上次有效模型、重新打开以及医生看到的版本一致。 |
| 三维重建 · [测量与属性](../src/reconstruction/ReconstructionProperties.tsx) | 支持三维点、距离、角度、辅助线和区域边界，选择哪些标注随模型交付。 | 验证保存、重开、不同序列、不同订单与退回重提。切换模型不得沿用错误坐标。 |
| 医生 · [重建成果与工程标注](../src/business/SharedResultPreview.tsx) | 按送审版本读取来源模型和交付标注。审核讨论独立保存。 | 核对旧版本只读、复审时的选中模型和标注，旧成果缺少分割快照时不补写。 |
| CAD · [参考模型和上游标注](../src/cad/CadUpstreamAnnotations.tsx) | 获批标注可只读定位、逐条显隐和统一显隐，属性区显示详情。 | 无标注时隐藏入口。切换总开关应保留单项选择，切换任务和版本不能串用。 |
| 医生 · [三维重建审核意见](../src/review/ProfessionalReviewWorkspace.tsx) | 与 CAD 一致，进入时默认关闭。从三维重建专业工具栏打开独立浮窗，点击同一按钮或右上角关闭。发送建议后自动打开。 | 初审、复审和历史只读页均可开关。浮窗不挤压视图，不改变对象栏状态。关闭旧意见后回到当前版本。 |
| CAD · [工具方案、模型树和属性](../src/cad/CadWorkspace.tsx) | 按项目匹配[七套工具方案](../src/cad/medicalCatalog.ts)。参考模型、设计模型、提交成果分开，审核通过后显示最终成果。设计层和选区可重命名，分组和孔不自动加编号。 | 分别检查体外支具和手术导板。核对上游缺失提示、重命名、属性摘要和成果只读状态。 |
| CAD · [视口与工具面板](../design-system/cad-interaction-model-tree-20261211.md) | 视图并入顶部工具栏，移除原左侧四按钮和单独的建模历史入口。左键选择或取点，右键旋转，中键平移，滚轮缩放。浮动面板可拖动，错误放在标题下方。 | 标尺下仍能展开侧栏，操作视角不丢草稿，撤销和重做仍可用，错误不遮住底部按钮。 |
| CAD · 体外支具 → [透气镂空](../src/cad/HollowBatchPanel.tsx) | 放置前在壳体表面预览图案，过小时显示缩略图。可锁比例，逐项编辑、停用和删除，整批预览后确认。 | 取消不改工程，撤销按整批处理。重新编辑单孔后其他孔保留，提交按成品壳体交付。 |
| 重建与 CAD · [提交成果](../src/business/ResultSubmissionDialog.tsx) | 确认框去除重复小标题，重建按所选模型列出关联标注。CAD 先保存工程，仅允许勾选可交付实体，提交后保留独立的只读版本。 | 空选不可提交。核对多对象、退回修改、再次提交，旧版本不随当前编辑变化。 |
| 医生和设计师 · [CAD 审核意见](../src/review/SharedCadWorkspace.tsx) | 两端点击工具栏打开、关闭独立浮窗，不挤压画布。医生添加建议时中央画布显示十字光标，点有效表面后填写建议。[返回病例详情](../src/auth/IntegrationRoot.tsx)恢复医生路由。 | 双端开关、意见定位与版本切换、取消取点、病例返回按钮和浏览器后退。设计师离开时仍检查未保存修改。 |
| 下游 · [有限元工作区](../src/business/FiniteElementInput.tsx) | 读取已审核的 CAD 正式成果及对象清单，显示来源、版本、对象显隐和适配视图。当前范围为输入预览。 | 先审核后分配和先分配后审核都要核对。分配未齐或已有工作记录时不得提前写入输入引用，多个对象的相对位置不变。 |
| 多处共用 · [只读模型](../src/sales/business/ReadOnlyModel.tsx)和[视角控件](../src/professional/ViewCube.tsx) | 支持按页面启用视角控件与适配。弧箭头按屏幕方向旋转，左逆时针、右顺时针，三角按屏幕方向转动。 | 分别检查 CAD、重建和启用导航的只读预览。普通销售页面保留原滚动行为。 |

**分清旧版和本轮范围。** 销售录单与管理员共用项目名称、组长整单分配、任务倒计时区分等待分配和等待上游、阶段卡配色与尺寸，均已包含在 12 月 8 日交付。本轮没有直接修改销售订单列表、管理员前端、组长页面、登录表单、通知页或阶段卡样式。销售目录下的改动在共用只读模型组件，管理员服务目录下的改动在专业接口。

## 需要前后端一起核对的内容

- [接口入口](../server/admin/http.mjs)新增 `reconstruction-status`、`reconstruction-generate`、[`reconstruction-annotations`](../server/unified/reconstructionAnnotations.mjs)、`cad-submit`、`task-input-preview`。对照[重建任务](../server/unified/reconstructionJobs.mjs)、[CAD 交付对象](../server/unified/cadResults.mjs)和[下游激活](../server/unified/taskActivation.mjs)检查订单、任务、版本及文件校验。
- [审核意见](../server/unified/reviewCollaboration.mjs)的空间位置要同成果版本、对象 ID、对象文件校验值一起保存。退回后修改原工程，提交新版本，医生逐项复核后才可通过。见[交接与审核规范](../design-system/professional-handoff-20261211.md)。
- [依赖](../package.json)增加 `fflate` 和 `manifold-3d`，[影像环境](../server/imaging/requirements.txt)增加 `scikit-image==0.26.0`，需要 Python 3.11 或更高版本。旧环境请核对 Python 版本并按[启动指南](../START_HERE.md)更新依赖。
- [演示账号配置](../scripts/presentation/v38/roles.mjs)涉及业务组长和医生。演示数据与正式账号授权分开，勿复制本机账号、会话或影像。

## 核对文件

GitHub 可能折叠较大的差异。获取完整仓库和标签后，可将下列起点替换为上表中自己的提交号，按模块查看实际变更。

```sh
git fetch origin --tags
git diff --name-status dev-handoff-v3.8-20261208 dev-handoff-v3.8-20261214-r3 -- src server
git diff dev-handoff-v3.8-20261208 dev-handoff-v3.8-20261214-r3 -- src/App.tsx src/doctor src/review src/auth/IntegrationRoot.tsx
```

<details>
<summary>本次修改的 51 个已有文件 · 按目录展开</summary>

- `server/admin/`　[http.mjs](../server/admin/http.mjs)
- `server/auth/`　[service.mjs](../server/auth/service.mjs)
- `server/imaging/`　[requirements.txt](../server/imaging/requirements.txt)、[service.mjs](../server/imaging/service.mjs)、[worker.py](../server/imaging/worker.py)
- `server/unified/`　[files.mjs](../server/unified/files.mjs)、[formalResults.mjs](../server/unified/formalResults.mjs)、[professionalReview.mjs](../server/unified/professionalReview.mjs)、[reconstruction.mjs](../server/unified/reconstruction.mjs)、[reviewCollaboration.mjs](../server/unified/reviewCollaboration.mjs)、[service.mjs](../server/unified/service.mjs)、[simulation.mjs](../server/unified/simulation.mjs)、[taskActivation.mjs](../server/unified/taskActivation.mjs)
- `src/`　[App.tsx](../src/App.tsx)、[WorkspaceTaskActions.tsx](../src/WorkspaceTaskActions.tsx)、[index.css](../src/index.css)
- `src/auth/`　[AccountMenu.tsx](../src/auth/AccountMenu.tsx)、[IntegrationRoot.tsx](../src/auth/IntegrationRoot.tsx)、[client.ts](../src/auth/client.ts)
- `src/business/`　[SharedResultPreview.tsx](../src/business/SharedResultPreview.tsx)、[SharedSubmissionDialog.tsx](../src/business/SharedSubmissionDialog.tsx)、[SharedTaskWorkspace.tsx](../src/business/SharedTaskWorkspace.tsx)、[sharedWorkflow.css](../src/business/sharedWorkflow.css)
- `src/cad/`　[CadCommandParameters.tsx](../src/cad/CadCommandParameters.tsx)、[CadIcon.tsx](../src/cad/CadIcon.tsx)、[CadScene.ts](../src/cad/CadScene.ts)、[CadToolDropdown.tsx](../src/cad/CadToolDropdown.tsx)、[CadToolbarTools.tsx](../src/cad/CadToolbarTools.tsx)、[CadViewControls.tsx](../src/cad/CadViewControls.tsx)、[CadWorkspace.tsx](../src/cad/CadWorkspace.tsx)、[README.md](../src/cad/README.md)、[cad.css](../src/cad/cad.css)、[cadCommands.ts](../src/cad/cadCommands.ts)、[cadProject.ts](../src/cad/cadProject.ts)、[cadToolCatalog.ts](../src/cad/cadToolCatalog.ts)、[useCadPanels.ts](../src/cad/useCadPanels.ts)
- `src/design-system/`　[tdesign.tsx](../src/design-system/tdesign.tsx)、[tokens.css](../src/design-system/tokens.css)
- `src/doctor/`　[model.ts](../src/doctor/model.ts)
- `src/projects/`　[ProjectPages.tsx](../src/projects/ProjectPages.tsx)
- `src/reconstruction/`　[SavedReconstructionModel.tsx](../src/reconstruction/SavedReconstructionModel.tsx)、[SourceImagingViews.tsx](../src/reconstruction/SourceImagingViews.tsx)、[SourceVolumePreview.tsx](../src/reconstruction/SourceVolumePreview.tsx)、[sourceImaging.css](../src/reconstruction/sourceImaging.css)、[useSourceImaging.ts](../src/reconstruction/useSourceImaging.ts)
- `src/review/`　[ProfessionalReviewWorkspace.tsx](../src/review/ProfessionalReviewWorkspace.tsx)、[SeriesPanel.tsx](../src/review/SeriesPanel.tsx)、[SharedCadWorkspace.tsx](../src/review/SharedCadWorkspace.tsx)、[review.css](../src/review/review.css)、[types.ts](../src/review/types.ts)
- `src/sales/business/`　[ReadOnlyModel.tsx](../src/sales/business/ReadOnlyModel.tsx)

</details>

<details>
<summary>本次新增的 67 个文件 · 按目录展开</summary>

- `server/imaging/`　[surface.py](../server/imaging/surface.py)
- `server/unified/`　[cadResults.mjs](../server/unified/cadResults.mjs)、[reconstructionAnnotations.mjs](../server/unified/reconstructionAnnotations.mjs)、[reconstructionJobs.mjs](../server/unified/reconstructionJobs.mjs)、[taskInput.mjs](../server/unified/taskInput.mjs)
- `src/business/`　[FiniteElementInput.tsx](../src/business/FiniteElementInput.tsx)、[ResultSubmissionDialog.tsx](../src/business/ResultSubmissionDialog.tsx)、[resultSubmission.css](../src/business/resultSubmission.css)
- `src/cad/`　[AnnotationOverlay.tsx](../src/cad/AnnotationOverlay.tsx)、[CadCommandPanel.tsx](../src/cad/CadCommandPanel.tsx)、[CadCoordinateRulers.tsx](../src/cad/CadCoordinateRulers.tsx)、[CadMeasurements.ts](../src/cad/CadMeasurements.ts)、[CadRegionRow.tsx](../src/cad/CadRegionRow.tsx)、[CadSubmissionDialog.tsx](../src/cad/CadSubmissionDialog.tsx)、[CadToolAlert.tsx](../src/cad/CadToolAlert.tsx)、[CadUpstreamAnnotations.tsx](../src/cad/CadUpstreamAnnotations.tsx)、[CadViewportNavigation.tsx](../src/cad/CadViewportNavigation.tsx)、[HollowBatchPanel.tsx](../src/cad/HollowBatchPanel.tsx)、[HollowCursor.ts](../src/cad/HollowCursor.ts)、[MedicalPatternInput.tsx](../src/cad/MedicalPatternInput.tsx)、[MedicalToolPanel.tsx](../src/cad/MedicalToolPanel.tsx)、[cadDelivery.d.mts](../src/cad/cadDelivery.d.mts)、[cadDelivery.mjs](../src/cad/cadDelivery.mjs)、[cadLoading.ts](../src/cad/cadLoading.ts)、[cadLocalModel.ts](../src/cad/cadLocalModel.ts)、[cadModelSession.ts](../src/cad/cadModelSession.ts)、[cadMouse.ts](../src/cad/cadMouse.ts)、[cadPanelPosition.ts](../src/cad/cadPanelPosition.ts)、[cadRulerGeometry.ts](../src/cad/cadRulerGeometry.ts)、[cadScale.ts](../src/cad/cadScale.ts)、[cadTree.ts](../src/cad/cadTree.ts)、[flushStoredCadProject.ts](../src/cad/flushStoredCadProject.ts)、[hollowAspect.ts](../src/cad/hollowAspect.ts)、[hollowBatch.ts](../src/cad/hollowBatch.ts)、[medicalCatalog.ts](../src/cad/medicalCatalog.ts)、[medicalContext.ts](../src/cad/medicalContext.ts)、[medicalGeometry.ts](../src/cad/medicalGeometry.ts)、[medicalGeometry.worker.ts](../src/cad/medicalGeometry.worker.ts)、[medicalIcons.ts](../src/cad/medicalIcons.ts)、[medicalMesh.ts](../src/cad/medicalMesh.ts)、[medicalParameters.ts](../src/cad/medicalParameters.ts)、[medicalPatterns.ts](../src/cad/medicalPatterns.ts)、[medicalSelection.ts](../src/cad/medicalSelection.ts)、[medicalToolbar.ts](../src/cad/medicalToolbar.ts)、[useHollowSizing.tsx](../src/cad/useHollowSizing.tsx)、[useMedicalGeometry.ts](../src/cad/useMedicalGeometry.ts)
- `src/professional/`　[EditableTreeName.tsx](../src/professional/EditableTreeName.tsx)、[ProfessionalInputNumber.tsx](../src/professional/ProfessionalInputNumber.tsx)、[ProfessionalPanelAction.tsx](../src/professional/ProfessionalPanelAction.tsx)、[ViewCube.tsx](../src/professional/ViewCube.tsx)、[editableTreeName.css](../src/professional/editableTreeName.css)、[layerNames.ts](../src/professional/layerNames.ts)、[localTestTools.ts](../src/professional/localTestTools.ts)、[orbitViewCubeAdapter.ts](../src/professional/orbitViewCubeAdapter.ts)、[professional-number.css](../src/professional/professional-number.css)、[professionalPanelAction.css](../src/professional/professionalPanelAction.css)、[useLayerNames.ts](../src/professional/useLayerNames.ts)、[view-cube.css](../src/professional/view-cube.css)、[viewCubeGeometry.ts](../src/professional/viewCubeGeometry.ts)、[viewCubeMotion.ts](../src/professional/viewCubeMotion.ts)
- `src/projects/`　[professionalTabs.ts](../src/projects/professionalTabs.ts)
- `src/reconstruction/`　[AutomaticReconstruction.tsx](../src/reconstruction/AutomaticReconstruction.tsx)、[ReconstructionProperties.tsx](../src/reconstruction/ReconstructionProperties.tsx)、[engineeringAnnotations.ts](../src/reconstruction/engineeringAnnotations.ts)、[reconstructionProperties.css](../src/reconstruction/reconstructionProperties.css)、[useEngineeringAnnotations.ts](../src/reconstruction/useEngineeringAnnotations.ts)
- `src/review/`　[seriesDelivery.css](../src/review/seriesDelivery.css)

</details>
