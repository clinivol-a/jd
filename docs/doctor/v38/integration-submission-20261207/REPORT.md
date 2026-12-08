# 四模块联调提交与自动保存整改｜2026-12-07

已移除三维重建顶部“保存工程”按钮，工程变更继续自动保存，实际显示保存中、已保存或保存失败。保留原工程草稿/提交基线及失败保护。四模块在明确启用的本地联调环境中，点击提交审核只出现一次“是否提交审核？”确认，不再要求准备或上传专业成果。

## 环境与数据边界

- 当前本机预览 `http://127.0.0.1:5278`，已实测 HTTP 200；未部署。
- 服务端开关：仅 `auth.mode=local`、`demoMode=true` 且显式配置时启用。配置为运行库 `professional-integration.json` 中的 `simulationSubmissions: true`，也支持服务器环境变量 `CV_BUSINESS_SIMULATION=1`。默认关闭；`NODE_ENV=production` 强制关闭，客户端请求不能自行启用。
- 本轮已启用 `.local/review-r3/runtime/professional-integration.json`；复用当前服务与登录，无清空账号、会话或浏览器存储。
- 模拟提交创建独立结果文件及 Artifact，以 `simulated:true`、`submissionKind:simulation`、`simulation.environment/generator/requestId/stage/sequence` 标识；通过后，上游引用与正式锁定记录继续保留模拟标识。
- 四模块通过同一业务提交和审核链，权限、任务归属、版本、状态、上游审核、唯一审核人、重复提交校验继续生效。关闭模拟环境后不得继续将模拟结果当作专业结果提交或审核。
- 生产及未启用联调的环境继续检查实际专业文件和当前重建模型，不把源影像预览声明成临床成果。原始 DICOM 文件、解析与多视图显示代码未更改，模拟文件不覆盖影像。

## 新订单浏览器验收

使用隔离运行副本，通过实际销售表单新建 **CV-2026-0081**，订单ID `SO-da9697e4`，原始影像为完整合成 DICOM 序列。组长实际受理并分配四个任务，随后由设计师及工程师提交，订单绑定的林知远医生审核。此验收订单仅在隔离副本，不写入用户正在操作的主运行库。

- 三维重建：源影像三视图自动载入；滚动切片后自动保存成功；顶部无多余保存按钮；无模型仍能确认提交；医生待审核可见；先退回、设计师读取文字意见、重新提交 V02、医生通过。
- CAD、有限元分析、3D 打印：均不先上传文件，使用同一确认框和模拟标识提交；医生待审可见，审批完成后自动解锁下一任务。
- 每次下一任务的 `inputArtifact` 精确指向上游已通过 ID/版本；旧退回版本及文件保留。最后一个阶段通过前订单始终处理中，四个阶段全部完成后整单已完成。
- 销售、组长、设计师、医生、管理员五端实际刷新后均读取同一订单号和已完成状态。

|阶段|最终任务状态|最新版本|最新审核|SHA256|
|---|---|---|---|---|
|1 三维重建|已完成|V02|审核通过|3e63f65346236949655f922dddcc5d4079081b2ee9a55a93cc6890d0ce30ddfc|
|2 CAD 设计|已完成|V01|审核通过|bc69964006a6199e33e9f01935a20bee401c4980238b06e4987887a123e8b2dc|
|3 有限元分析|已完成|V01|审核通过|31012df5141c5d75575b7757f21afeabc24980a028bf9d4071c895091981e238|
|4 3D 打印|已完成|V01|审核通过|cec6ed01412f71a3b24ca0d07a1426e1f8f05e3c2a3a7f791fac40d65a2a991f|

## 验证结果

- 浏览器完整流程 **45 项通过**，0 未捕获错误。创建/受理/分配另有 5 项检查通过。
- `node --experimental-strip-types --test tests/*.test.mjs`：**525/525 通过**。
- `pnpm run build`：通过；仅有既有大分块提示。
- 新增 6 项实质测试：默认关闭、四阶段流转、退回重提与幂等、权限/状态/上游保护、关闭环境后的模拟隔离、失败文件与事务回滚。
- 原始日志和完整证据位于 `.local/integration-flow-20261207/`，代码变更见 [CHANGES.patch](CHANGES.patch)。当前用户主库继续有真实交互，未回退其订单状态。

## 本轮文件

- `src/App.tsx`
- `src/business/SharedSubmissionDialog.tsx`
- `src/cad/CadWorkspace.tsx`
- `server/unified/service.mjs`
- `server/unified/reconstruction.mjs`
- `server/unified/professionalReview.mjs`
- `server/unified/formalResults.mjs`
- `server/admin/service.mjs`
- `server/unified/simulation.mjs`
- `tests/professional-simulation-20261207.test.mjs`

同步更新 component-rules、field-dictionary 和 START_HERE。尚未实现的专业分割、真实重建计算、求解及制造能力仍未接通；本轮完成的是业务联调机制。
