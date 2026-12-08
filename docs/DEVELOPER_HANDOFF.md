> **历史V1交付文档。当前版本请阅读[2026-12-08开发交付](HANDOFF_20261208_DEVELOPMENT.md)，以下旧能力和远端状态不代表最新版。**

# CliniVol A 开发交付 v1.0

日期：2026-11-04。唯一正式设计基准为当前React/TypeScript/Vite/TDesign应用；不另行制作HTML，不等待Figma才开始开发。UI源代码冻结于 `7e347c9d18abeb8491e0986bbcb0aebc885b4e0e`。本次交付文档与隔离整理提交由Tag `design-handoff-v1.0-20261104` 锁定，完整SHA见VERSION.json或 `git rev-parse design-handoff-v1.0-20261104^{commit}`。Tag不允许覆盖。

## 开发环境与安装

Node.js 24、pnpm 11.25.0（package.json）。执行 `pnpm install --frozen-lockfile`、`pnpm dev`；生产资源 `pnpm build` 输出dist。开发地址使用终端实际端口；本机现有预览4194。源码没有个人电脑绝对路径依赖。public/assets包含本地Logo、指定照片和演示STL，不能改为会话链接。锁文件是依赖实际版本依据，TDesign React固定1.18.4。

## 架构与页面

App.tsx负责持久化、主题、导航、任务Tabs、账号、通知与审核协调；projects/ProjectPages.tsx复用ProjectTable、StageLabel、ProjectStatus、ProjectEventList；projectModel.ts聚合项目及筛选，routes.ts处理hash路由。专业重建在App.tsx的Workspace/ProfessionalPanel/ViewGrid；CAD懒加载CadWorkspace，CadScene负责Three.js场景，cadProject及useCadHistory负责工程及历史。通用保存/提交展示复用WorkspaceTaskActions，日期统一dateTime.ts，审核列表统一reviewRecords.ts。

逐页入口、数据、行为与源码见SCREEN_INVENTORY。设置是App状态界面，刷新不恢复指定设置Tab；没有独立服务端设置路由。锁屏点击解锁目前直接返回，不验证密码；锁屏/未登录也是App状态，不是安全认证系统。Header账号切换当前禁用；账号管理进入设置，不存在完整医生工作台或管理员授权后台。

## 核心业务规则

- Order/Project稳定ID关联多个Task；任务ID、订单ID、模型ID不能用名称代替。医院读取项目字段；演示医院不代表真实客户或患者。
- 四阶段：三维重建、CAD设计、有限元分析、3D打印。五任务状态：未开始、进行中、待审核、审核退回、已完成。项目状态是关联任务的聚合，不等于一个Task状态；首页五卡统计的是权限/范围一致的专业任务，待处理=进行中+审核退回，允许类别重叠。
- 提交审核冻结当前成果；审核退回在同一问题串修改、回复并逐条标记，统一提交后才进入复核。通过的问题不因其他问题退回而重置，全部问题通过才可整项通过。工程师不能获得医生复核按钮。
- 审核人员未来按任务和授权配置，可为医生、管理员或其他授权人员；不得按设备所有人或业务员身份替代实际审核人。
- 当前CAD解锁由上游任务已完成且approvedModel存在决定。005未解锁，006成果只读，007可进入CAD。正式成果唯一，ID/提交快照和审计版本保留，但不面向工程师突出Vxx版本。其他未来阶段仍需正式后台实现权限与解锁，不能宣称全部后端已具备。
- 多任务Tab按唯一Task ID打开、切换、关闭；关闭只关闭视图。UI面板宽度和选择不能无条件触发工程保存。
- CAD真实工程内容变化防抖持久化；重建真实编辑按已有自动保存机制。保存时间来自成功写入完整时间戳，失败保留错误；无独立保存工程按钮，Ctrl/⌘+S兼容原操作。
- 进入重建自动使用Task关联Patient/Study/Series和前端已保存状态，不要求先下载导入；当前无DICOM后端解析。无真实下载资源时不可生成假DICOM。
- 项目流转只展示已记录事件，不能根据四阶段配置生成未来等待/通过记录；同订单聚合、Task详情再按阶段可见范围过滤。审核表只包含审核事件，分配/开始属于活动。历史人员不追改。演示种子与production来源隔离，不用演示数据回填真实记录。

## 已实现与限制

可运行前端：项目/任务筛选分页、详情导航、状态Tag、通知筛选跳转、主题、设置编辑、锁屏与演示退出、多Tab、侧栏拖拽、视图控制、CAD对象选择/属性/原型命令、审核问题定位回复/状态/提交交互及本地持久化。

演示：任务、医院、患者标识、评论、审核状态、二维图形、专业参数。STL为用户提供的演示资源，不能称为某患者正式医学成果。AI参数入口可演示，未连接服务时不产生真重建；蒙版统计缺体素数据时禁用。CAD是Three.js原型，工具框架和示意几何不是制造级CAD内核，禁用工具不能宣称可用。

待后端：真实账户、RBAC、认证/安全锁屏/登出、密码变更、审计不可篡改、工程云端保存及并发、文件授权下载、DICOM/PACS、算法任务调度、医生复核身份验证和签署、通知投递。浏览器语音识别依赖支持情况、权限及浏览器服务，需用户确认再发送，不保存原始录音。

## 部署状态

本地无Git远端，未提供GitHub仓库，无法核实远端保护规则或推送。现有A关联项目prj_ZoiOp3jFxDt6IyPOsBkD9sPPRcnp、团队team_A5XHIhGRBN6rFwrZN3D5j8fC来自原A绑定；API返回403团队授权不足。Production分支、Git关联、Preview保护及线上环境配置无法读取，未修改。未发布Preview，不把旧线上域名当作本交付版本链接。恢复授权后执行RELEASE_WORKFLOW。

## 规范与验收

先读AGENTS.md及design-system四份规范；运行tokens.css、tokens.json、dateTime.ts为实现依据。日期和Tag组件例外以最新component-rules为准。验收见ACCEPTANCE_CHECKLIST；数据/接口见DATA_AND_API_HANDOFF。


## 账号集成开发分支 V1.0 补充（2026-11-06）
本节仅说明隔离账号集成分支，不改变原设计交付Tag或已发布基线。注册必须手机验证、必填密码及确认、资料、管理员审核；批准前没有业务会话。批准后同账号支持短信与密码登录，扫码绑定增加凭证、不重复审核。原A工作区通过服务端会话门控最小包裹接入，业务数据仍为原前端演示数据。

新增 `GET /api/auth/registration/context`：读取当前设备的限时注册验证上下文（已验证手机号、一次性proof），仅用于衔接未注册短信登录/首次扫码，非业务授权。`POST register` 服务端强制密码格式，使用scrypt；publicAccount只返回hasPassword，不返回hash/salt。会话内部区分credentials与scan来源；解绑撤销scan来源会话、候选授权及未完成扫码，保留独立验证的其他凭证会话。

真实短信投递、微信官方身份、生产会话与权限存储、管理员审批接口和自然人唯一身份核验仍需后端接入。当前本地审批控制台服务于销售测试场景，不能视为真实管理员认证；医生等工作台未在此分支扩展。详见 `docs/auth/AUTH_V1_AUDIT.md` 的逐项证据及边界。


### 2026-11-06账号定向修正补充
未注册短信登录返回registrationRequired但前端必须留页提示，用户点击立即注册才读取限时context。注册提交改为organizationId，服务端目录解析名称，未知/待核实单位不可注册为正式单位。GET organizations返回source:isolated-demo目录；POST organizations/request持久保存pending申请，不直接创建单位。正式目录接口由未来管理员后端实现。

所有otp/send均需security/start或security/verify签发的设备、手机号、用途绑定permit，90秒一次性；验证码5分钟、60秒重发、5次校验，手机号及IP频控。当前挑战为隔离本地服务端计算校验，不等于正式反机器人服务。

scan/create增加provider=wechat|wecom；未绑定且本地可信fixture有手机号时返回注册context或显式绑定候选，否则短信验证。渠道凭证独立，业务账号复用。official IdentityProviders的start/verify契约保留，但尚未连接官方配置/回调流程，缺服务返回503。provider成员身份绝不直接赋平台权限。当前交付分支及原A页面不变；详见docs/auth/TARGETED_AUTH_20261106.md。
