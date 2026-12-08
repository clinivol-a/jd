# CliniVol A V3.8 业务组长端初版验收记录（leader-r2）

日期：2026-11-30。基准：review-r7及当前有效未提交修改。完成本地代码、真实交互、测试和规范更新；未Push、未部署、未迁移线上数据。

> 本文记录初版验收。当前字段、固定列、展开、计划完成时间及通知规则已由[leader-r3专项验收](UI_UX_R3.md)替代；以下历史结果不作为当前UI规范。

## 本地使用

[打开当前本地预览](http://127.0.0.1:5278/#leader/home)，仅本机可访问。沿用登录页及演示数据按钮。

- 赵启明：19900008101，当前负责合肥。
- 许文清：19900008102，当前负责其既有区域配置。
- 可使用手机号验证码登录：先获取验证码，再在原“演示数据”面板查看本浏览器验证码后提交。随机密码仅在运行目录私有凭据文件中，不在压缩包或本报告中。
- 有职业岗位的组长保留原职业工作台，通过个人账户菜单进入组长端；内部无专业岗位组长默认进入。普通管理员不能代替组长日常受理。

## 完成结果

工作台、订单管理、任务调度三菜单已接入真实会话和同一业务库。五项统计单位明确；摘要按订单组织、每组最多7条。表格前三列及操作列实际冻结；近三个月默认日期、组合筛选、动态分页、返回上下文均已点击验证。

订单详情为四张纵向Card。退回原因及受理日期必填，取消无写入；受理创建唯一主项目和实际申请任务。调度按订单展开任务，可搜索合格工程师并查看真实负载；未开始任务可分配和有原因调整，计划不能晚于确认交期，执行后不可普通重分配。

预分配不改变未开始状态，也不解除上游正式成果门禁。当前组长责任、区域、必要权限、有效账号与组织均在服务端校验。账号切换、停用、责任变更及请求Body冒用不能越权。通知、流转与销售/设计师/管理员状态读取真实共享保存结果。

## 核心浏览器链路

隔离数据副本中实际完成销售新建与提交→组长登录核对→填写原因退回→销售看到实际意见并修改重提→原号受理→建立唯一项目及两阶段任务→分配三维和提前分配CAD→设计师接收→管理员与销售读取同一记录。刷新、重新登录以及实际停止/重启服务后关系保持。CAD开始请求在上游未通过时返回409。

| 对象 | 实际验收身份 |
|---|---|
| 业务编号 | CV-2026-0053 |
| Order.id | SO-8e6bb8d4 |
| Project.id | PRJ-e58ca530-7096-4df8-a1f4-9214036d84e9 |
| 三维任务 | TASK-c652c6fb-3968-4fec-b047-0a1c87b30484 |
| CAD任务 | TASK-c7388094-f727-47b0-91c8-1a91f51751bc |

任务阶段以[持久化ID证据](evidence/flow-identity.json)和[业务链路记录](evidence/browser-flow.json)为准，表中两个Task为同一项目的真实任务，底层不按名字关联。浏览器证据与本机展示数据相互隔离，因此不要求该验收编号出现在本机日常展示列表。

## 验证结果

| 范围 | 结果 | 证据 |
|---|---|---|
| TypeScript及生产构建 | 通过；既有大chunk提示保留 | 构建日志及源码 |
| 新组长服务/权限/幂等 | 9项通过 | [最终定向测试](evidence/last-focused.tap) |
| 共享服务加组长 | 18项通过 | [初轮共享测试](evidence/initial-shared-tests.tap) |
| 最终组长与审计适配 | 24项通过、0失败 | [最终定向测试](evidence/last-focused.tap) |
| 全量既有测试 | 341项，329通过、12项历史失败 | [完整输出](evidence/full-tests.tap)、[基线对照](evidence/test-summary.json) |
| 浏览器完整业务流 | 20步通过、页面异常0 | [跨角色记录](evidence/browser-flow.json) |
| 统计/筛选/分页/固定列/保存/隔离 | 8组通过、页面异常0 | [交互矩阵](evidence/browser-ui.json) |
| 视觉修正及键盘/错误恢复 | 7项通过、页面异常0 | [修正复核](evidence/browser-fix.json) |
| Header入口 | 通知、设置、锁屏、真实账号切换通过 | [Header记录](evidence/header-check.json) |
| 原三端及专业工作区 | 销售/管理/设计师页面通过；原陈屿三维与CAD实际打开 | [页面回归](evidence/browser-regression.json)、[专业回归](evidence/professional-smoke.json) |
| 冻结范围 | 155个既有源码文件SHA一致；只允许3个公共入口/组件适配 | [冻结核对](evidence/frozen-check.json) |
| 原业务记录 | 最后一次预览刷新前39笔订单、21个项目、52个任务逐项未改变，只补缺少场景 | [数据保留证据](evidence/main-preservation.json) |
| 当前5278预览 | 两位组长独立可用，演示数据按钮保留 | [实际访问](evidence/main-smoke.json) |

12项失败已在review-r7原压缩包副本复现，涉及旧迁移/权限假设和过期页面冻结快照等；没有新增失败。不将其标记为通过，也未为消除旧断言改写被冻结页面或放宽服务权限。旧副本缺配置导致的一项额外验证偏差已补齐文件重跑通过。

### 历史失败清单

- 20/16 baseline → new authenticated HTTP order → return/resubmit → idempotent acceptance → 21/17 → server restart
- V30 manual patient order creates internal association without requiring a Case selection or overwriting existing records
- all frozen UI, Header/Sidebar and professional code remain byte-identical to b77b92d
- current numbering authorization preserves all non-adapter UI, auth, CAD and tokens
- hospital-specific and incumbent mandate is retained only with valid permissions
- member regions persist, constrain future hospital candidates and reject stale global changes
- missing authorization or stage capabilities leaves the persistent database byte-identical
- new draft → return → resubmit → acceptance → assignment keeps one number/project and survives service restart
- one atomic migration retains verified identities, archives unmatched records and builds 16 linked projects with five/six states
- order ID association carries identical structured requirements into every authorized designer task
- ordinary sales cannot create historical access requests; migration preserves user records
- overview uses exact rows and leaves attachments/stages/activity byte-identical

流程截图记录实际业务验收过程；最终视觉以修正复核截图为准。

## 视觉及交互证据

Light/Dark均验证1366×720、1440×1000、1920×1000，另验证抽屉和分配Dialog在720/1000高度。导航展开/收起保持Header 56px、Sidebar224/64px。无数据完整列表120px留白，首页紧凑空状态。

独立复核最初指出阶段日期/依赖拥挤、Drawer操作及键盘、错误恢复位于滚动区下方三处问题；已一批修正。复核裁决为ship，准确范围为这三项修正均resolved，不扩称整套生产业务认证。[完整复核](evidence/finish-review.md) / [最终修正裁决](evidence/finish-verdict.md)。

- [浅色首页](evidence/home-light-1440.png) / [深色首页](evidence/home-dark-1440.png)
- [订单列表](evidence/orders-light-1440.png) / [收起导航](evidence/orders-collapsed-1366.png)
- [订单概览及附件](evidence/order-detail-top.png) / [四阶段与操作记录](evidence/order-detail-stages-history.png)
- [调度展开](evidence/schedule-expanded.png) / [进行中](evidence/schedule-processing.png) / [待审核](evidence/schedule-reviewing.png)
- [分配三维](evidence/05-assign-reconstruction.png) / [分配CAD](evidence/06-assign-CAD.png) / [调整分配](evidence/adjust-dialog.png)
- [上游依赖及固定Footer](evidence/task-upstream-drawer.png) / [120px空状态](evidence/orders-empty-120.png)
- [720高度失败反馈](evidence/save-network-error-720.png) / [冲突恢复](evidence/save-conflict-720.png) / [Loading](evidence/save-loading-720.png)
- [等待权限配置](evidence/configuration-pending.png) / [服务失败](evidence/service-error.png)

## 修改文件及规范

新增src/leader、server/leader和组长定向测试。既有源码仅改角色路由、账号菜单入口、AdminTable可选展开、管理员HTTP组长入口与必要共享数据校验。详见CHANGE_FILES.json和source-changes.patch；Diff以review-r7为基准，不把此前有效修改归成本轮。

更新UI/UX一致性、组件规则、字段字典、数据与API交付、业务设计、管理员及全模块交付文档；另新增组长surface brief。业务岗位/管理角色、当前责任与区域、统计单位、分配与执行门禁、调整及幂等的规则已写明。

## 边界

本轮是本地认证与持久化交互原型。生产数据库、正式短信/微信、PACS、跨设备原始影像归档、工程上传及医学审核写入、可靠推送仍需开发接入。浏览器私有上传未归档时，组长预览明确提示不可读取；不以其他文件或模型冒充。没有新增医学审核通过接口，也没有把隔离成果当作该患者真实成果。

未Push、未部署。源码包排除node_modules、dist、.git、.local、.vercel、环境变量和私有认证/运行数据。开发者取得源码后使用已有本地入口建立自己的隔离环境，不能据此获得用户本机业务库或原始工程。

## 头像配置补充

赵启明已使用原头像库的portrait-07.jpg，Header、个人账号菜单及刷新后显示均经浏览器验证；权限未变化。[效果截图](evidence/zhao-avatar-home.png) / [验证记录](evidence/zhao-avatar-check.json)。本次打包包含对应初始化配置和原图片，不包含私有运行账号数据。
