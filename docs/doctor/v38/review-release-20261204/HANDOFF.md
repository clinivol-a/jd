# 审核意见连续编号、可拖动分界线及退回后发布（2026-12-04）

本机预览：http://127.0.0.1:5278/ 。未部署。

## 完成

- 意见列表恢复A/B/C/D连续字母编号，包括原C下面的文字意见D；讨论标题对应问题D。原文字、聊天及已有坐标原样保留，文字记录不伪造空间坐标。
- 意见列表与讨论区之间的横线支持上下拖动，Hover显示row-resize，原生Pointer Capture保持拖动。也支持上下方向键及Home/End；上下限保留至少一个意见行和讨论输入区，窗口/输入区变化时自动收敛边界。只调整面板内部两区高度。
- 医生可连续打点、输入和确认多条意见；正式审核退回前，这一轮意见只对医生可见。已有定位标记在打点模式下不拦截影像/模型的表面点击。
- 复用原精确成果版本的review-return决定作为发布依据，不新增第二套审核状态，不改原权限、版本与文件锁定。
- 退回前，设计师无审核意见按钮、面板、定位点和相关意见通知；接口不返回本轮意见，直接read/reply/modified请求也被拒绝。
- 退回成功后才出现审核意见按钮；设计师点击打开，不自动弹出。三维重建与原CAD工作区一致。退回总意见选填，即使没有意见内容，也可以由0条按钮打开现有空状态。
- 设计师可继续定位、回复、逐条标记修改和重新提交。新提交开启新一轮：旧工作区面板关闭，按钮隐藏，新意见等待本轮正式退回。原审核记录保留；未删除聊天或改写审计。

## 修改

共用ReviewCommentsPanel及高度调节Hook；原App.Workspace与ProfessionalReviewWorkspace中的入口和打开时机；useReviewCollaboration中的结果版本绑定；共享服务的反馈读取、指令及设计师事件投影。具体文件与本轮增量见[changed-files.json](changed-files.json)、[DIFF.patch](DIFF.patch)。

GET review-collaboration对未退回的当前轮返回canView=false、comments=[]；正式退回后canView=true。设计师事件投影同步过滤尚未发布的review-comment事件。客户端按结果ID/Version隔离过期响应，避免重提后显示上一轮回包。原数据不迁移、不重写。

## 验证

- 31项相关服务测试通过，包括草稿隐藏、禁止提前读取/回复、真实退回后整批开放、失败退回不发布、重提后重新隐藏、通过不发布未退回意见、身份与真实文件/版本锁定。
- 29项双端隔离浏览器检查通过，包含D、上下拖动、极限和键盘、退回前API与通知不可见、追加意见不提前发布、退回后按钮主动打开、聊天与定位、重提关闭、CAD相同行为、1024/1920布局。
- 4项空意见退回边界检查通过；无浏览器运行错误。
- TypeScript及Vite构建通过。主预览业务数据保持原样；正式退回、聊天和重新提交验证只写入临时副本。账号、密码及原有效会话保留。

## 截图

- [D及可调节分界线](screenshots/doctor-resized.png)
- [退回前无意见入口](screenshots/designer-before-return.png)
- [退回后出现按钮、尚未打开](screenshots/designer-after-return-button.png)
- [主动打开整批意见](screenshots/designer-open-released-opinions.png)
- [CAD一致的意见入口](screenshots/cad-released-opinions.png)
