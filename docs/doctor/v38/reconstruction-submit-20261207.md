# 三维重建提交确认｜2026-12-07

已移除三维重建提交中的文件选择和冗长说明。点击只打开“是否提交审核？”确认框，取消无业务请求；确认后直接提交当前工程已保存模型，不再弹出第二个成功确认框。其他阶段的提交方式未调整。

工作区右下角和提交读取同一workspaceModel文件引用。服务端核验当前任务、设计师归属、模型类型、最新文件ID及文件校验值；旧定位仍查看其原成果版本。打开确认前恢复当前工作模型，防止历史意见定位改变本次提交对象。成功后待审核并只读；网络响应中断重试复用原提交标识，状态同步失败不再次创建提交。

修改文件：src/App.tsx、src/business/SharedSubmissionDialog.tsx、src/reconstruction/SourceImagingViews.tsx、src/reconstruction/SavedReconstructionModel.tsx、server/admin/http.mjs、server/unified/service.mjs、server/unified/reconstruction.mjs；规范见design-system/component-rules.md最新条目。

验证：22项相关测试通过，本地构建通过；隔离浏览器14项检查通过，0未捕获错误。覆盖取消、无模型、显示与提交的实际文件/模型哈希一致、医生待审可见、提交只读、响应中断重试幂等及原历史版本保留。证据在原工作目录.local/reconstruction-confirm-20261207/。未修改原订单审核状态、原文件或账号，未部署。

未完成事项：实际源影像任务的分割、重建模型计算及生成后保存仍未接通。右下角SourceVolumePreview显示源影像体数据，不产生蒙版或STL；没有实际模型时明确提示“当前工程尚未生成可提交的重建成果。”。本次未将预览、截图或示例几何伪造成重建结果，也未新增医学算法。
