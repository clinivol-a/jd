# 审核意见定位、按钮与间距修正（2026-12-04）

当前本机预览：http://127.0.0.1:5278/ 。未部署。

## 完成

- 仅调整医生审核通过弹窗：标题至副标题8px，副标题至备注输入框16px。退回弹窗及其他模块Dialog保持原规则。
- 医生和设计师共用意见行删除灰色副标题，单行收紧为56px，保留完整行Hover、标题展开、实际意见、人员和讨论时间。
- 真正带坐标的意见排在前面，统一A/B/C编号，与同字母模型/切片标记一致。此前被编号为A的旧V01文字审核意见没有定位坐标；现用聊天Icon展示，点击可阅读完整原文和讨论，不切换或伪造定位点。原审核Event、意见、聊天和真实坐标保持不变。
- 设计师待审核状态仍锁定成果修改及重复提交；两个底部按钮提供实际禁用原因Tooltip。医生退回后可标记当前问题已修改，全部待修改点处理后可点击提交审核，进入原实际成果文件提交弹窗；原权限及状态机未放宽。
- 添加建议保留Edit Icon与品牌色；打点状态显示无Icon的default/text取消，取消后恢复添加建议，取消不创建意见。

## 修改与验证

涉及共用ReviewCommentsPanel、ProfessionalReviewWorkspace、原App.Workspace定位和禁用原因、医生Dialog局部样式、共享意见排序及对应回归测试。具体文件见[changed-files.json](changed-files.json)，本轮增量见[DIFF.patch](DIFF.patch)。

- 27项相关服务测试通过，包含新旧版本定位意见与无坐标文字讨论排序及审计保留。
- 21项隔离双端浏览器检查通过：两端A点可见且可点击、旧文字原文保留、灰色副标题移除、取消Icon/颜色、8px/16px实测、待审核禁用原因、真实退回后的逐点标记和原重新提交弹窗、1024/1920无横向溢出；无浏览器运行错误。
- TypeScript与Vite构建通过。
- 主预览业务数据字节语义未变。所有正式退回和标记修改的流程验证只在临时副本进行；账号、密码和原会话保持。

## 截图

- [医生定位与文字意见](screenshots/doctor-points-and-text.png)
- [设计师定位与文字意见](screenshots/designer-points-and-text.png)
- [通过副标题间距](screenshots/approval-compact-subtitle.png)
- [无Icon取消](screenshots/cancel-point-placement.png)
- [待审核按钮原因](screenshots/designer-pending-disabled-reason.png)
- [退回后可操作](screenshots/designer-returned-actions-ready.png)
- [原提交成果弹窗](screenshots/designer-submit-dialog.png)
