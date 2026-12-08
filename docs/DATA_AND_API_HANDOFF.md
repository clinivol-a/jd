# 数据与接口需求对照（非后端API定稿）

> 2026-12-04终验更新：本轮以[最终审核规则](final-review-20261204/RULES.md)和[验收报告](final-review-20261204/REPORT.md)为准。医生审核退回文字必填，空间定位选填；此前退回总意见选填的说明已被覆盖。


本文基础表与各节记录当前隔离本地服务的实现及生产接入边界，不强制生产后端API。2026-12-02医生端契约已原位更新旧限制；早期分支描述保留其日期范围。所有病例标识和记录为原型演示，禁止当作真实患者数据导入。

|实体|现有字段/类型|流向/关联|未来接口需求|
|---|---|---|---|
|Account/User|UserProfile: name,employeeId,role,department,avatar,phone,email|账户设置→Header/锁屏；localStorage|查询/更新当前账户；头像文件授权；不得保存明文密码|
|Role/Permission|AuthService会话、角色/权限、业务范围及可用操作|本地服务校验订单责任、任务受让人、医生关联/病例授权及专业资格/指定|生产身份/权限存储与可靠审计接入；前端隐藏和缓存不作权限依据|
|Hospital|Project.hospital/dataOrigin/demoProjectMetadata|Order级→所有项目表及详情|真实医院主数据ID/名称，不推断合作关系|
|Project/Order|Order.id/businessNo/projectId；Project.id/orderId/taskIds；历史orderNo兼容|新链路显式ID投影；历史项目保持原聚合|按账户/日期查询项目、稳定ID及医院关联|
|Professional Task|id,title,taskType,status,owner,updated,deadline,upstreamTaskId|四阶段/五状态；项目→工作区|任务查询、权限、状态转换；服务端解锁判断|
|Patient Identifier|Task.patient|标识展示，不是完整患者病历|最小必要脱敏标识与访问控制|
|Medical Imaging Series|Order.imagingAssetId；ImagingAsset/Study/Series索引、尺寸/spacing/窗参数|授权Order/Task→固定资产→真实按需切面；医生MPR复用|生产对象存储/PACS与格式扩展；不能把源体预览称为分割成果|
|Engineering Project|CadProject: taskId,upstreamModelId,objects,sketches,features,camera,savedAt|cadProject/localStorage；重建workspace state|读取工程、增量或完整保存、保存成功戳、并发版本/错误|
|Design Result/Artifact|ApprovedModel id,name,version,format,approvedAt,approvedBy,approver；submission snapshot|通过→唯一正式成果→下游只读参考|成果上传下载、提交快照、锁定模型；版本审计保留|
|Review/Approval|Task.review、Artifact.id/version/revision/fileHash、reviewResponsibility；空间ReviewComment独立|实际文件提交→指定合资格审核人→原reviewResult退回/通过→精确锁定/下游门禁|生产认证、可靠审计及另行定义的电子签署；本地文字意见不得依赖空间批注存在|
|Activity/Audit Event|FlowEvent id,orderNo,taskId,type,name,at,actor,role,description,submissionId,modelId|projectEvents聚合；TaskFlow按阶段可见；reviewRecords审核投影|真实事件查询、唯一ID、时间戳、不可篡改/幂等；不生成未来事件|
|Notification|id,title,detail,createdAt,eventId,taskId,projectId,tone,unread,dismissed|Header和首页→同一ProjectTarget|列表/已读/关闭、真实收到时间、通知订阅与投递|

## 存储与迁移

clinivol-prototype-tasks是原任务，clinivol-catalog-tasks是隔离目录演示任务；clinivol-task-flow-events、clinivol-review-comments、clinivol-workspace-state、clinivol-upstream-feedback、clinivol-user-profile、clinivol-notification-preferences、clinivol-theme-preference沿用原键；CAD按任务保存工程/快照，见cadProject.ts。面板、视角、筛选等UI偏好与工程数据分开，不能因拖拽布局伪造工程保存。

后端接入前明确鉴权、数据来源demo/production、时区、并发与幂等、文件授权、错误结构、审计保留。审核意见position/slice/view/seriesId/camera必须能恢复空间定位。事件时间用完整ISO，显示按dateTime.ts，不把相对时间存成审计时间。实际操作人和审核角色必须由可信会话与权限得出，不能相信客户端填值。前端Owner名称映射不是正式权限系统。

浏览器语音识别仅辅助输入；真实语音服务另评估隐私及权限，不自动发送评论。当前本地已实现管理员成员授权、医生身份关联/单笔病例授权及专业审核人指定；生产实名认证、正式跨设备身份保证与法律电子签署未接入，不能把本机认证事件当作这些能力。


## 账号集成开发分支 V1.0 补充（2026-11-06）
本节说明2026-11-06隔离账号集成阶段，不改变原设计交付Tag或已发布基线。当前内部员工公开注册仍须手机验证、必填密码及确认、资料、管理员审核；批准前没有业务会话。医生不再走公开注册或补正，改为下方2026-12-02销售建档/邀请、资质审核开通及首次短信激活。员工批准后同账号支持短信与密码登录，扫码绑定增加凭证、不重复审核。该阶段原A业务数据仍为前端演示；当前共享订单及医生端已使用下方本地持久服务，不能将旧边界解释为现在仅有前端守卫。

新增 `GET /api/auth/registration/context`：读取当前设备的限时注册验证上下文（已验证手机号、一次性proof），仅用于衔接未注册短信登录/首次扫码，非业务授权。`POST register` 服务端强制密码格式，使用scrypt，并拒绝doctor岗位；publicAccount只返回hasPassword，不返回hash/salt。会话内部区分credentials与scan来源；解绑撤销scan来源会话、候选授权及未完成扫码，保留独立验证的其他凭证会话。

真实短信投递、微信官方身份、生产会话与权限存储和自然人唯一身份核验仍需正式接入。早期销售审批控制台不等于生产管理员认证；当前已扩展本地管理员审批、成员权限及医生工作台，能力和限制以本文当前契约及`docs/doctor/v38/HANDOFF.md`为准。`docs/auth/AUTH_V1_AUDIT.md`仅证明当时阶段。


### 2026-11-06账号定向修正补充
未注册短信登录返回registrationRequired但前端必须留页提示，用户点击立即注册才读取限时context。员工注册提交organizationId，服务端目录解析名称，未知/待核实单位不可注册为正式单位；医生公开注册及退回补正均拒绝，已有待激活医生短信登录不进入注册。GET organizations保留目录适配；当前管理员已可维护本地公司目录，历史POST organizations/request申请保留但不直接创建单位。生产正式目录仍需接入。

所有otp/send均需security/start或security/verify签发的设备、手机号、用途绑定permit，90秒一次性；验证码5分钟、60秒重发、5次校验，手机号及IP频控。当前挑战为隔离本地服务端计算校验，不等于正式反机器人服务。

scan/create增加provider=wechat|wecom；未绑定且本地可信fixture有手机号时返回注册context或显式绑定候选，否则短信验证。渠道凭证独立，业务账号复用。official IdentityProviders的start/verify契约保留，但尚未连接官方配置/回调流程，缺服务返回503。provider成员身份绝不直接赋平台权限。当前交付分支及原A页面不变；详见docs/auth/TARGETED_AUTH_20261106.md。


## 2026-11-20｜本地跨角色统一业务服务

本节记录已经实现的本地契约，不是生产API强制定稿。唯一实现为`server/unified/service.mjs`，在现有`server/admin/http.mjs`与Auth设备会话内接入；前端适配见`src/business`。仅在local + demoMode启用；production返回404，未部署。

### 已实现接口

| 本地入口 | 输入 / 输出目的 | 校验 |
|---|---|---|
| GET /api/admin/business/sales | 当前销售授权Order/Project/实际事件快照 | 当前销售账号、ownerSalesId、医院范围 |
| POST /api/admin/business/save | order、version；保存草稿或修改退回订单 | 可编辑字段白名单、稳定ID、客户/医院/科室范围、并发版本；允许未填完整的草稿 |
| POST /api/admin/business/submit | order、version；校验并首次分配businessNo | 同一事务；patient引用及既有orderErrors；待审核重复请求返回原记录 |
| POST /api/admin/business/delete | 内部id、version | 仅本人未提交草稿；保留实际删除事件 |
| GET /api/admin/state | 管理端授权投影；linked-only时订单/任务/业务资产以共享服务为准，机构等保留现有来源 | 管理角色、orders:read、医院范围；资产/日志分别受权限控制 |
| POST /api/admin/command | 管理员command负责reassign监督；组长review-order/assign-order/assign-task使用leader-command，takeover关闭 | 共享ID路由至同一服务；实际责任人、审核/分配权限、能力与日期校验 |
| GET /api/admin/business/designer | 当前受让人的Task、项目摘要、实际相关事件 | designer + projects:own；仅assigneeId匹配记录 |
| POST /api/admin/business/task | id、version、start或submit；可附待审核成果ID/版本 | 上游正式成果门禁、任务所属人、状态；不生成审核通过/发布结果 |

所有变更依赖HttpOnly设备会话、同源Origin及X-CliniVol-Request校验，不接受body自报角色。错误使用4xx，不以本地前端成功回退掩盖断线。

### 持久化与身份

- 同一`.local/unified-business/state.json`保存orders/projects/tasks/events/artifacts/年流水；文件和目录受本机私有权限保护，不能提交到Git。
- 写事务使用独占文件锁，重读当前状态，校验唯一及关系约束，fsync临时文件后原子rename；提交失败不消耗号。并发锁冲突409，客户端可重试。多实例可共用同一本地路径。
- 这不是分布式生产数据库。进程崩溃遗留write.lock需确认无活跃写入后人工处理；生产需数据库唯一约束、事务、备份、权限目录及可靠审计存储。
- 业务号只对外显示；内部Order/Project/Task使用独立ID。新Task.orderNo映射内部Project.id，保留原工程关联键。pending成果元数据包含orderId/projectId/taskId/resultId/version，不伪造已审核成果。
- 原ADM数据和旧工程项目不自动关联；仅明确登记的隔离退回fixture允许按原号延续。未知旧号与工程映射需人工确认。

### 当前接入与未完成边界（按2026-12-02修正）

1. 本地目录已维护医院/医生/销售/工程师权限及医生绑定/病例授权；生产数据库、正式主数据治理及跨系统同步未接入，不能靠前端自报批准。
2. 本地已实现上传实际字节→私有影像归档/自动索引→设计师和授权医生读取真实切面，见下方2 GB影像节；缺失、未解析或失败按实际状态拒绝，不用示例影像替代。生产对象存储/PACS仍未接入。
3. 本地已实现实际成果上传、指定专业审核决定、精确正式锁定、下游门禁和受控分享；没有额外发布步骤。工程自动保存沿原机制，生产工程快照、可靠推送与临床交付能力尚未完成。
4. 原工程自动保存仍使用既有按账号/Task ID隔离的工程机制，未借本轮改写；原正式成果与审核历史不迁移、不改身份。

启动现有集成服务：`CV_DEV_PORT=5260 CV_AUTH_PORT=5261 node server/admin/dev.mjs`。不需要新的Vercel项目或部署配置。


## 2026-11-23｜统一目录与可恢复的演示数据迁移

当前本地演示目录以UnifiedBusinessService为业务权威。销售、管理员、设计师分别读取`/api/admin/business/sales`、`/api/admin/state`、`/api/admin/business/designer`，响应投影遵循账号、医院、任务受让人权限。`catalogMode: linked-only`时不再合并旧SO、ADM或独立CV目录记录。UI表头、布局、筛选、分页与专业界面不在本轮变更范围。

迁移工具：`scripts/migrate-linked-demo.mjs`。默认仅在临时副本生成计划；`--apply`才写入私有本地业务库。整个计划先离盘计算，完成后在原服务写锁内校验基线哈希并原子提交。失败不消费编号、不留下部分项目；重复执行按revision返回既有身份。拒绝Production/Vercel/公开认证环境运行。

本轮后续授权改为归档无可靠关系数据，并保留不少于15条可关联项目。当前20条销售记录/16个设计师项目不是未来上限。2个原关联不变，另建14组隔离合成项目，4条销售受理前/取消状态不提前进入设计师。旧30条订单/13个独立项目及事件在legacyArchives和私有备份中完整保留；不得把归档改名冒充关联成功。

新增订单的实际接口路径仍为：save（无号草稿）→submit（原子分配businessNo、待审核）→组长leader-command审核退回/重提/受理→唯一Project及申请阶段Task→assign-order（整单首次分配）→授权设计师投影。重复受理返回同一个Project，不新增第二组任务。服务失败明确反馈，缓存不等于已同步成功。

完整本地HTTP验收在临时目录、临时端口执行：20/16→新建→退回重提→受理→分配→21/17→重启恢复。证据见`docs/repairs/business-migration-20261123/new-order-chain.json`，临时数据不写入本机20/16演示基线。

该迁移阶段不是生产数据库/医院PACS/专业算法接入。当时合成专业审核事件由本地脚本准备、带synthetic来源；当前审核人实际写入另见本地四端/医生服务，不增加公开审批后门。迁移场景附件使用已有fixtureAttachments确定性文件及展示模型，不能宣称为实际患者成果。原2笔共享订单当时缺失的NII Blob未重建或冒充原文件；后续实际文件以私有归档引用为准。

运行数据和认证资料不提交Git，不放入public目录；仅拉取代码不会自动获得用户本机数据。恢复/移交数据时使用私有备份，按账号保留文件、业务库及本地存储，不把认证凭据写进交付报告。

## 2026-11-30｜真实业务组长本地入口

- GET /api/admin/business/leader：当前组长负责的orders/projects/tasks/events、有效内部engineers及真实工作量。Order.leaderId必须等于当前账号，且医院处于实际区域范围；草稿不进入。读取本订单历史不等于全局audit:read。
- POST /api/admin/business/leader-command：支持review-order、assign-order与assign-task，复用UnifiedBusinessService.manage。review-order提交id/version/result及退回reason或confirmedDeliveryDate；assign-order提交Order.id/version及全部阶段assignments，每项为Task.id/version/assignee/plannedDate；assign-task仅用于首次整单分配完成后未开始任务的调整，提交Task.id/version/assignee/plannedDate及reason。角色、操作者、范围不接受Body自报。
- AuthService有效会话、approved账号、启用成员、有效内部组织、非管理员的leader角色、负责区域和三项必要权限缺一不可。缺配置403/LEADER_CONFIGURATION_REQUIRED，锁定423。责任变更后旧组长失权；超级管理员、普通销售及设计师不能冒用组长入口。
- 普通组长不再使用/api/admin/state和/api/admin/command。附件仍复用order-attachment，先校验当前订单责任；成果预览另需assets:read及精确ID/版本/实际可用衍生资源。无原文件下载及医学审核写入口。
- 并发依赖订单/任务version；同一受理交期的精确重试返回原项目，改变过期数据409。上一任务版本、相同操作者及相同负责人/日期/原因的重试不新增分配事件；其他过期请求409。已有分配调整必填原因，执行后不可普通重新分配。
- 前端15秒轮询及回焦刷新；筛选、分页和已读按账号隔离，不作为权限依据。生产推送和通知持久化未接入。
- admin:dev显式启用leaderExamples；默认AdminService不额外加入。仅local+demoMode、无公开origin且非production/Vercel执行。稳定ID判重，保留用户修改与原业务号，不伪造通过的医学审核。随机密码只写私有.local/auth/leader-credentials.json，禁止提交Git、交付或放public。

入口与角色说明见docs/leader/v38/HANDOFF.md。同一Order→Project→Task→Artifact/Review链路不变，组长无医学审核决定权。影像归档及指定专业审核当前已在本地服务实现；生产数据库/PACS、正式认证与生产审计仍不在当前范围。

## 2026-12-01｜首次整单统一分配

首次分配必须使用assign-order一次提交全部实际阶段；遗漏、重复、外来任务、任一版本/资格/日期错误均整笔回滚。assign-task不再接受单任务首次分配。全部阶段确认负责人之前禁止新开始任务，原上游正式成果门禁仍独立生效。批次精确重试不重复发出assigned事件；后续阶段调整仅限未开始，必填原因。具体边界、兼容策略与验证见[整单首次分配交接](leader/v38/INITIAL_ORDER_ASSIGNMENT_20261201.md)。


## 2026-12-01 本地四端闭环（最新）

本节替代前文仅有待审核元数据、尚无本地审核写入的旧限制；生产环境仍关闭。完整流程、验证账号、准备数据维护和已验证边界见[四端共享业务流转验收](CROSS_ROLE_WORKFLOW_20261201.md)。

| 接口 | 当前本地契约 |
| --- | --- |
| POST /api/admin/business/order-upload | 保留给原有小文件/富文本适配，20MB；新建订单第三步改用下方分片接口，不把大文件放入 JSON |
| GET /api/admin/business/order-file?id= | 读取精确归档文件，校验销售归属、组长责任、管理员权限、任务负责人或明确审核关系 |
| GET /api/admin/business/task-file?orderId=&fileId= | 任务及审核页按同一订单引用读取资料，保留旧确定性附件兼容，不返回其他订单文件 |
| POST /api/admin/business/result-upload | 当前任务负责人、任务 ID 与本次实际成果文件；只允许进行中或审核退回任务 |
| POST /api/admin/business/task | start/submit；HTTP 提交须绑定已归档且属于此人的本任务成果文件，服务端分配提交版本 |
| POST /api/admin/command | assign-reviewer，精确成果 ID、resultVersion、并发 revision、reviewerId 与指定原因；不授予管理角色专业审核权 |
| GET /api/admin/business/reviewer | 仅指定的有效专业审核人可见的成果及相关订单/任务资料 |
| POST /api/admin/business/review-result | 精确成果版本、revision、approved/returned、意见；正式退回文字意见必填、空间定位意见可选，通过需有实际文件，已决定/正式版本不可改写 |
| GET /api/admin/business/result-preview | 当前授权范围内的实际 STL 几何或成果文件信息 |
| GET /api/admin/business/result-file | 精确成果 ID 和版本的受控读取；销售仅可读已正式通过的成果 |

共享文件在本地 unified-business/files 中按服务端随机 ID 保存，业务记录绑定 sha256，不写入公开资源目录。提交、决定及正式锁定使用同一事务关系。新提交创建新版本；不覆盖历史文件、决定或原医学身份。整单所有实际任务完成后统一转为已完成。

## 2026-12-02｜医生端、病例访问与受控现场协助

### 医生账号开通与首次激活

`server/doctor/accounts.mjs`协调本地资质目录、AuthService、统一业务绑定及管理员人员记录。新档案经销售建档/邀请及有权限管理员资质审核，通过与账号准备保持同一本地失败恢复范围。`ensureApprovedDoctorAccounts`在启动、管理员快照及本人短信登录前自动补齐历史已通过档案，无手动开通。2026-12-03最终规则授权`legacyDemoPhones.mjs`仅修复隔离旧演示ADM-D01..06及D-QA-DIRECTORY-20261124的手机号，共7条实际变更；`doctorAccountDirectory`按稳定ID合并旧目录供医生访问，不复制/丢弃原文件或资质，不改旧资质决定/历史。服务端保存医生草稿亦须完整有效唯一手机号；本地协调不等于生产跨库事务。

| 方法 / 入口 | 当前本地输入、输出与约束 |
|---|---|
| GET `/api/auth/roles` | `items/registrationOptions`公开申请投影均排除doctor；内部RoleDirectory保留医生。前端注册/补正也过滤并清除旧doctor预选。 |
| POST `/api/auth/register` / `/api/auth/registration/resubmit` | 伪造`requestedRole=doctor`返回403；不创建账号或修改原退回申请。员工原密码及审核流程保留。 |
| GET `/api/admin/state` | 自动协调历史已通过档案；授权投影含`accountStatus/accountId/activatedAt/accountLinkCandidate?`，账号状态仅已激活/待激活/未开通，与Doctor.status独立。停用凭证投影未开通，不重新启用；无额外账号事项UI字段。候选含`id/name/phone/role/version/status`且手机号脱敏，本身不授权。基本资料时间顺序始终申请时间→激活时间。 |
| POST `/api/admin/command`，`action=review-doctor,result=approved` | `id/version/basis`及既有审核字段；有同手机号医生候选时必须附`existingAccountId/accountVersion`。新建无密码、无微信、无专业审核权限的approved医生账号，`activationStatus=pending`，保存`doctorRecordId/preOpenedAt`及明确verified绑定。返回档案和账号状态。 |
| POST `/api/admin/command`，`action=provision-doctor-account` | 已退役，返回403；UI不显示“开通账号”，历史自动准备不依赖管理员手动命令。 |
| POST `/api/auth/login/sms` | 消耗同设备、手机号、用途login的有效一次性proof及协议确认后自动协调历史档案。唯一现有员工账号不因同号旧医生准备问题受阻；多个匹配登录账号ID拒绝，不误改员工身份。待激活医生核对verified绑定、手机号及当前资质后，首次写`activationStatus=active`、`activatedAt/phoneVerifiedAt`及实际激活事件，之后保留原时刻；无效/复用proof、停用或失效身份不能激活。修复后的已批准旧演示直接用本人SMS进入原Doctor ID，不另注册。 |
| POST `/api/auth/password/set` | 已激活有效会话；`password`仍为8–64位字母数字。无密码需`purpose=set-password`的本人proof，有密码需`current`；更新同Account ID并按原流程撤销会话、重新登录。待激活不能用密码重置、密码或扫码绕过首次短信激活。 |

新资质审核关联已有医生账号时，`existingAccountId/accountVersion`须匹配当前`authorizationVersion`（兼容reviewVersion/1），且未绑定其他医生。历史关联核对原doctorRecordId/医院关系及版本；保留既有ID、密码、微信和激活事实，冲突仍拒绝准备。授权补齐的演示号码不是任意真实账号改号权限；只新增可追溯手机号、账号及绑定事件，不覆盖旧历史，重复协调不重复建号。新绑定含`accountId/doctorId/hospitalId/status=verified/verifiedBy/verifiedAt/reason/version`；自动准备/激活不授予专业审核资格，停用凭证不重启，激活时间不伪造。销售与管理员资质详情统一返回/显示同一certificate及材料，顺序为执业证书编号（原值或`-`）、身份证明、执业证明材料、其他附件。

主预览登录“演示数据 → 测试账号”把既有`DOCTOR-DEMO-05`林知远13800000005显示在赵启明13800000004之后，“复制账号”复制其手机号；仅排序复制数组。此账号保留原凭证。职称兼容去除确切“（合成示例）”，不改原职称来源/审计或宣称真实资质。现行规则及证据见[三态及资料交接](doctor/v38/three-states-20261203/HANDOFF.md)，[此前自动准备阶段](doctor/v38/auto-activation-20261203/HANDOFF.md)及[12-02证据](doctor/v38/account-activation/HANDOFF.md)仅属各自日期范围；未接真实短信、官方微信或生产身份核验，未部署。

### 病例与成果接口

实现为`server/doctor/access.mjs`、`service.mjs`和原`server/unified/professionalReview.mjs`，经`server/admin/http.mjs`同一AuthService会话接入。以下入口前缀均为`/api/admin/business/`，仍仅local + demoMode启用，production返回404；写请求保持同源Origin及`X-CliniVol-Request: 1`校验。

| 方法 / 入口 | 当前本地输入、输出与权限 |
|---|---|
| GET `doctor-desk` | `doctorSnapshot`按当前医生账号返回授权`cases/artifacts/events/caseReviewHistory/asOf/canReview`；身份关联缺失时返回restricted及原因，不错误路由到销售。病例按稳定Order ID，成果按ID+Version。cases[].stageSummaries返回全部实际申请阶段的最小只读任务/审核摘要；详情见下方投影规则。 |
| POST `doctor-access` | 管理员且有`people:manage`；`accountId/doctorId/reason/status/version`配置或撤销可信绑定，核对已批准医生账号、已审核档案和医院，保留实际管理员/时间/依据及并发历史；并非开放的前端自报身份。 |
| POST `doctor-case-grant` | 同一管理员权限；`accountId/doctorId/orderId/reason/expiresAt?/status/id?/version?`新增、调整或撤销单笔病例授权，日期须有效且在未来，保留历史。不自动授予专业审核资格。 |
| GET `doctor-report-preview?orderId=&fileId=&page=` | 当前合法医生病例关系或销售本人订单；只能读取该订单materials内实际附件。允许PDF、PNG/JPEG/WebP、text/plain；20MB在线上限，合法页码，返回image/png及`X-Preview-Pages`。无权限/不存在/过大/格式不支持/读取失败分别拒绝，不能改读其他订单文件。 |
| GET `doctor-result-document?resultId=&version=&page=` | 复用原`resultAccess`精确成果权限；受控协助可改用`assistanceId`，仍校验同一成果/版本/revision/哈希及销售归属。相同文档格式、20MB及栅格页预览边界。STL继续走原result-preview/只读模型查看器。 |
| GET `review-assistance-targets?orderId=` | 销售本人有权订单中仍待审核、未锁定且已指定具备阶段资格医生的精确成果列表；选择姓名本身不授予权限。 |
| POST `review-assistance-create` | 销售提交`id/resultVersion/version`，再次核对当前提交及revision。建立15分钟waiting记录，绑定Order/Task/Artifact/Version/revision/fileHash/doctorAccountId/salesId；只返回一次原始token，持久化tokenHash。 |
| GET `review-assistance-preview?assistanceId=` / `review-assistance-file?assistanceId=` | 仅该协助销售、有效waiting/confirmed记录；实时核对订单归属、指定医生、版本、revision、实际文件sha256。提供受控展示不允许销售调用审核决定。 |
| POST `review-assistance-confirm` | 医生本人会话提交`id/token`；校验病例访问、指定医生、阶段资格、非自审、有效期、当前提交/哈希以及实际authenticationEventId。记录doctorId、sessionReference及confirmationEventId；未认证扫码不能确认。 |
| POST `review-result`（复用） | `id/resultVersion/version/result/reason/assistanceId?`仍由原reviewResult执行；只接受approved/returned，意见最长1000字；所有专业审核人正式退回文字意见必填、空间定位意见可选；通过备注留空时自动记录“已核对设计成果，同意通过。”。医生直接审核要求有效绑定及认证事件；协助审核须匹配本人确认会话，决定后消耗确认。销售自身不能代审。 |

医生stageSummaries从共享Order.plannedStages、Task、Artifact和Event只读计算，不写Order/Task状态：stage/taskId/taskStatus、当前reviewStatus/hasSubmission、hasFormalResult、授权裁剪的currentResult/formalResult{id,version}、实际可见reviewerName/reviewedAt/reviewNote。无Task为null；无提交审核状态为null。Task.review精确引用优先，兼容按真实submittedAt、版本和revision识别最新提交；正式引用仍用formalArtifact。状态摘要允许医生理解授权病例进度，不同时返回未经原成果访问规则允许的文件引用或意见。原resultAccess逐次校验Order授权、专业指派或本人历史/正式锁定及文件哈希，未增加文件读取授权。

病例概况只计每个实际阶段的最新提交一次；联合筛选必须同一阶段匹配。历史保留Event ID及精确成果ID/Version，当前重提不替代过去意见。订单完成仍由原professionalReview统一服务在本单全部实际任务完成时处理，不由医生摘要计算写入。

病例可见与成果可审严格分开：有效Account→Doctor→Hospital绑定后，直接订单医生关系、明确单笔grant或合资格的成果指派允许看该病例背景；同院、同名或手机号相同均不足以授权。专业决定继续由`eligibleReviewers/assignReviewer/reviewerSnapshot/reviewResult/resultAccess`校验权限、具体阶段、精确指派、非自审、最新提交、版本、revision及文件一致性。其他非医生专业审核人继续原ReviewerWorkspace，不因医生优先路由失去入口；管理员的成员/档案审核不等于医学成果审核。

医生病例资料三种来源独立：已审核并锁定的本订单实际STL，Order→ImagingAsset→Study/Series授权索引及按需切面，原订单关联报告实际字节。审核详情始终显示本次提交ID+Version，不能用旧正式模型代替。MPR复用下节影像能力，完整体数据才开放三切面；单层、缺失、解析中/失败或源引用变化如实反馈。无正式模型/无报告保持空状态，不伪造成功。

审核退回在原Artifact/Version及Task.review保留实际意见、审核人、时间和轮次；设计师重建/CAD入口直接读取普通文字记录，与原空间批注独立。新提交是新成果版本，不继承旧决定；通过锁定准确版本并更新Task.approvedModel，下游开始时固定同一正式成果引用，无额外发布。相同人/决定/意见的精确重试幂等；不同决定、旧revision、旧提交或文件变化拒绝，事务失败不显示成功。

责任字段`reviewResponsibility`及同一事件保留`reviewerAccountId/doctorId/reviewMethod/assistingSalesId/authenticationEventId/confirmationEventId`，并关联订单、任务、成果、版本、结果、意见和实际时间。直接医生审核无协助字段；非医生审核记录`professional-account`及真实账号。销售展示、复制入口和页面访问均不等于医生阅读或决定。此为受控本机身份流程，尚无生产跨设备身份保证或法律电子签名。

医生UI仅工作台/我的病例两个菜单；具体成果review、历史Event及销售assisted路由保留，旧reviews按明确授权上下文兼容。首页和二级共用完整十二列Order表，一单一行，首页最多7条、完整页动态分页；默认/重置全部授权及无创建日期限制，“只看待我审核”默认关闭。按本人真实可审待办优先、组内最早提交升序，其余更新倒序。三统计全部按不同Order计数，三卡均进入对应病例条件；本月已审来自本人实际决定事件，与列表同源。

`caseReviewHistory`由既有共享事件及原已授权Order/Artifact集合只读投影实际通过/退回，严核同Order/Task/Project及精确Artifact/Version。返回id、orderId、taskId、resultId、resultVersion、stage、reviewStatus、type/title、actorId/actor、at、reason；不返回无权结果意见、文件内容或raw before/after。订单级Drawer展示全部授权轮次，点击Event进入精确只读详情，返回恢复病例、Drawer、阶段及滚动。提交/指派通知直达当前成果，完成通知定位历史事件；不新建数据库或审核状态机。审核完成仍由原review-result写入唯一事件，设计师、销售、组长、管理员读取同一成果、责任与进度，非医生ReviewerWorkspace不变。当前交付见[双菜单专项](doctor/v38/case-history-20261203/HANDOFF.md)。

`prepareDoctorDemo`仅显式初始化来源`isolated-doctor-v38-20261202`的6笔合成关联病例，稳定ID判重且重复执行幂等；普通服务启动不自动补病例。医生账号`DOCTOR-DEMO-05`关联`DOCTOR-DEMO-RECORD-05`，仅本机受控入口选择；合成资质与verified绑定不证明真实执业资格。DICOM为128×128×48几何体模、STL复用既有真实展示文件、报告明确不含真实患者。原27账号及密码、67订单、88任务、20成果与8个未过期会话保留证据见[医生交接](doctor/v38/HANDOFF.md)及其evidence。数量是本次核验快照，不是固定产品值。

当前本地私有文件持久化、会话及审计引用不等于生产数据库、PACS/DICOMweb、临床算法、诊断有效性或不可篡改签名审计。医生本轮不写空间批注；已有设计师空间面板保留。本轮未Push、未部署或迁移生产数据。


## 2026-12-02｜2 GB 医学影像上传与自动索引（覆盖旧的订单影像限制）

销售新建/编辑订单第三步的医学影像和其他附件：单文件 2,000,000,000 字节，订单 8,000,000,000 字节、最多 12000 文件；当前本地每账号保留上传记录累计配额 20 GB，历史版本同样占用配额。分片为 8,000,000 字节。富文本图片/视频及医生证明材料保持原限制，不扩大为 2 GB。原始字节保存到私有 `unified-business/files`；IndexedDB 不再是订单大文件的数据源。

| 接口（前缀 /api/admin/business/） | 当前本地契约 |
| --- | --- |
| POST uploads/init | ownerId、稳定 orderId、name、size、sha256、category、relativePath；返回会话及已收到分片，按账号/订单/文件校验值续传 |
| GET uploads/:id | 真实 receivedChunks、uploadStatus、合并回执；不由前端补写成功 |
| PUT uploads/:id/chunks/:index | 二进制流、Content-Length、X-Chunk-SHA256；逐片校验、原子落盘，失败可重试 |
| POST uploads/:id/complete | 流式合并、整文件 SHA-256、实际内容校验、fsync 后回执；医学影像立即进入后台队列 |
| POST uploads/discard | 仅草稿/审核退回可移除有效引用，保留旧字节、历史资产及审计 |
| GET imaging?orderId= | 受授权的 ImagingAsset、解析状态/阶段/结果、分开的 Study/Series，不返回私有路径 |
| GET imaging-plane?orderId=&taskId=&assetId=&seriesId=&axis=&index= | 按需读取单个规范空间切面 float32；不把完整 ZIP/体数据送进浏览器 JS |
| GET imaging-volume-preview?orderId=&taskId=&assetId=&seriesId= | 同一真实源影像的缩小体数据显示，最多 96³；不是分割/模型成果 |

上传 `uploading/completed/failed`、解析 `queued/processing/completed/failed`（缺资料为 missing）与前端切片/体视图的等待、加载、完成、失败分别管理。上传完成即建立异步任务，销售可在 queued/processing 提交。组长 Drawer 自动刷新真实阶段；受理必须 completed 且 usable，HTTP 同样检查。退回保留意见，补件不更换业务编号。技术可读取不代替组长对设计资料的判断。

受理将 ImagingAsset ID 固定到原订单及任务。任务按 Order ID → Project ID → Task ID 读取，有权限的负责人可访问同一索引；已开始设计的订单不能静默替换附件，任务固定引用与当前源不符时拒绝读取。销售、负责组长和管理员共享同一 Attachment ID 与文件字节。访问不通过患者名或文件名匹配。专业审核仍由指定审核人执行，CAD 仅在上游审核通过并锁定正式成果后执行，没有成果发布步骤。

本地解析使用 Python 3.10+、pydicom、NiBabel、SimpleITK/GDCM、NumPy、pylibjpeg；`pnpm imaging:setup` 安装锁定依赖，也可用 `CV_IMAGING_BASE_PYTHON` 指定安装解释器，服务用 `CV_IMAGING_PYTHON` 指定运行解释器。解析状态、索引和重启恢复保存在私有目录，不依赖页面打开。ZIP 限制路径、符号链接、加密、解压体积/数量与压缩比。审计保存在 `unified-business/imaging/audit.ndjson`，含账号/订单/资产/事件，普通日志不写像素或患者内容。

实际边界：支持轴对齐、有完整空间信息的单帧 DICOM 灰度序列，以及有有效 qform/sform 的 3D NIfTI；不同 Study/Series 保留，按空间位置排序。斜位需重采样、增强多帧功能组、当前解码器不支持的压缩编码会明确失败，不伪造解析成功。多患者混包、缺层/几何冲突及损坏资料不允许受理。单层可预览但不能作为完整三维重建输入。服务器建立技术索引及源体预览，不自动分割、不生成 STL，不代表 PACS/临床有效性认证。

这是已运行的本地私有文件系统和解析子进程链路；生产对象存储、分布式任务队列、PACS、备份及保留策略仍需按正式部署环境接入，原生产业务 API 开关保持不变。复现与验收见 `docs/IMAGING_PIPELINE_20261202.md`。

## 七项整改接口与数据约束（2026-12-08）

| 接口 | 实际服务端约束 |
|---|---|
| GET `/api/admin/business/project-names` | 已审核超级管理员读取全部目录；具有sales:landing的销售只读取启用项；其他账号拒绝。 |
| POST `/api/admin/business/project-name-command` | 超级管理员本人会话；action=create/edit/status，编辑/状态更新须id/version，重名409、过期409、无效名称422；不提供永久删除。 |
| GET `/api/admin/business/directory` | 原销售医院/医生范围保持，增加同目录启用的projectNames；不维护前端静态名单。 |
| POST business/save、business/submit | 同原订单归属/版本/状态校验；新增目录ID及名称快照校验。HTTP输入不能启用fixtureSeed/legacyProjectName，后者只用于受控本地历史示例初始化。 |
| POST `/api/admin/command`，action=export-orders | 已审核超级管理员且有orders:read及既有assets:export-metadata导出授权；服务端用同orderMatches过滤全部有权订单，接受query/status/hospitalId/department/stage/leaderId/range/view，无分页参数；筛选日期与显示使用请求者有效IANA时区。返回真实XLSX，患者名脱敏，不含身份证。成功/失败均记录真实操作者、时间和结果，成功保存筛选、时区、精确订单ID和数量。 |
| GET review-collaboration / POST review-comment | 仍逐次核对任务归属、具体成果及版本、实际文件、医生资格及本轮退回可见性。回复authorId由本人会话写入；头像只通过同ID的可信账号目录补齐，不由姓名推断，不回写历史消息。 |

业务目录文件位于当前运行数据根的`business-configuration/project-names.json`，与订单数据库分开、原子替换；停用不影响旧快照。未配置目录的独立旧服务适配器保持兼容，正式本地AdminService始终提供目录，新HTTP订单不能绕过选项校验。

组长卡片试验只使用`.leader-stage-trial`作用域；不扩展销售、医生、设计师和管理员的阶段卡。正式审核退回必填、逐点复核不等于正式通过、成果锁定及下游门禁均沿用原服务。
