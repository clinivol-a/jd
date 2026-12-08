---
version: 1
slug: "src-doctor-doctorworkspace-tsx"
primary_target: "src/doctor/DoctorWorkspace.tsx"
related_targets: ["src/doctor/DoctorHistoryDrawer.tsx","src/doctor/navigation.ts","src/doctor/DoctorMpr.tsx","src/doctor/DoctorReportPreview.tsx","src/doctor/DoctorResultViewer.tsx","src/doctor/SalesDoctorAssistance.tsx","src/doctor/model.ts","src/doctor/doctor.css"]
---

# CliniVol A V3.8 医生工作台

## Scope and mode

Operate。医生用自己的科立沃账号查看明确授权病例、核对源影像/正式成果/报告，并审核被正式指定的精确专业成果版本。销售可现场协助展示，由医生本人认证、确认并承担审核责任。一级导航仅工作台、我的病例；具体成果审核从病例阶段进入，历史通过订单级Drawer追溯，不保留独立审核中心列表。

这是既有A视觉世界内的精确扩展，按code-led路径实施；没有替换品牌、概念竞争或新增视觉身份。根PRODUCT.md的早期设计师专用/无后端范围与DESIGN.md的早期鉴权限制是历史基线，不能推导当前医生表面仅改前端状态。当前本地接入及限制以[医生交接](../../docs/doctor/v38/HANDOFF.md)、最新源码和本轮证据为准。

## Inherited visual authority

继承[现有A规范](../../design-system/ui-ux-consistency.md#医生端病例与成果审核2026-12-03-双菜单与病例审核历史)、[组件规则](../../design-system/component-rules.md#医生工作台组件边界2026-12-03-双菜单与病例审核历史)及运行Token。Logo、GlobalHeader、Sidebar、页面安全边距、Card与正文层级保持既有权威，不在此复制全局Token；品牌绿色不替代状态色。Light/Dark采用相同结构，医学切面保留深色视窗，模型沿用实际材质。

复用GlobalHeader、SettingsPage、PageBack、AdminTable、RangeControl、StageTypeIcon/StageLabel、NotificationCenter和原只读模型/影像预览。没有另建全局颜色、字体、阴影或控件体系；管理员医生档案审核Drawer的三个Section及状态机不套到此专业工作台。

## Composition and memorable interaction

首屏为欢迎区、三张等高统计卡及一张订单级“我的病例”摘要，不含双Tab。首页与二级病例共用完整十二列、授权Order集合、过滤和排序；首页最多7条，完整页动态分页。三卡均按不同Order统计：待我审核病例（至少一项实际可审待办）、进行中病例、本月已审核病例（本人本月真实通过/退回）。三卡都进对应病例条件，数字与列表同源；成果待办数仅作辅助说明。

默认及重置全部授权病例，无创建日期限制；只看待我审核Checkbox默认关闭，以服务端canReview且待审成果查找订单，一单多个待审仍一行。全部范围也待本人审核优先、组内最早提交升序，其余更新倒序；其他筛选AND，主动日期可清除。无待办保持明确Empty及查看全部病例入口，不暗中切全量。首页查看全部固定进入二级病例、保持条件。筛选、页码及滚动按来源恢复；进行中统计带入可关闭订单状态：处理中。新界面首次清除旧默认待审条件，之后明确选择按账号保存。

病例表保留成果审核概况数量与只读全阶段Popover，每个实际任务当前提交计一次。设计阶段与审核状态同stageSummary联合匹配，其他AND。订单编号中性正文，列表阶段Icon-only且四阶段完整不收缩、列宽至少160px，操作标题与文字对齐。病例详情三Card依次基本信息→紧凑设计阶段卡片→资料；基本信息不重复审核汇总。每阶段用“01 三维重建”式编号文字标题，右侧仅待审核/实际审核结果/无提交时任务状态之一，不重复两个状态；最多一个操作：可审时审核成果，否则有权限成果查看，无成果/无权不造按钮。阶段内部不铺文件名、意见、审核人或历史按钮；外层标题右侧唯一查看审核记录文本按钮带ChevronRight。

阶段内卡复用其他角色project-stage边框、圆角、20px内边距及16px网格；容器640px起两列、1140px起四列，狭窄时一列；同排等高，不设大固定高。资料保持标题→三种模式Tab→选择与工具→真实查看区域；共同24px边界，统一顶部选择栏，报告在同区列表和实际栅格间切换。资料面板移除620/1000/1400px通用最小高，按内容伸缩；仅模型/影像保持必要操作空间，已选中真实模型的加载/重置保留视窗空间，防止Card塌缩；无成果及报告空态自然收缩。

**关键交互：** 查看成果按Order/Task/Artifact精确选择并滚动到病例资料；三维重建审核复用原App.Workspace，CAD复用原CadWorkspace/CadScene，医生对真实模型或切片打点留言，设计师读取同一建议、定位和讨论。审核记录Drawer仅实际决定的阶段/结果，第二行完整时间、实际审核人和意见，无版本编号、阶段筛选或二次详情。固定Header、Body独立滚动；内部Event/Task/Artifact/Version精确关联保留，旧历史路由只读，完成通知定位原事件。

STL支持原只读旋转/缩放/平移、重置及隐藏；MPR复用实际索引、授权平面及SliceCanvas，支持三切面、Shift+滚轮/滑杆切片、联动定位、平移/缩放、窗宽窗位与复位。源体不是分割成果；单层/失败不伪造三维数据。报告包括订单实际关联附件及授权阶段成果，PDF/图片/文本经受控栅格预览；其他格式显示授权信息和原权限下载，阶段按钮精确切到对应模型或报告；无正式模型及无报告为紧凑Empty。

## Decisions, responsiveness and recovery

审核动作在专业工作区顶部，精确关联由内部ID/Version/revision/Event保证；历史Drawer不展示版本编号，内部仍保留每次真实决定；退回为次按钮、通过为主按钮。退回Dialog必填意见、允许换行，字段旁报错；通过确认精确对象。Loading锁重复请求，取消不保存，网络/服务失败保留输入。成功只来自原review-result返回及刷新后的统一快照。

病例报告采用显式inline预览，销售协助保留原报告Dialog和原MPR/模型默认布局。病例资料的caseLayout只在医生调用启用；Header/Sidebar及共享医学渲染器不变。详情默认三列，1100px以下两列；MPR桌面三列、窄屏两列加一张全宽、720px以下单列，工具行合理换行。空状态不套大固定高度。

原隔离演示三条通过意见在医生端各展示位置统一为“已核对设计成果，同意通过。”，原始审计与其他填写意见保留。Timeline使用既有绿色双行，第一行真实审核事件，第二行完整时间、实际操作人和意见，倒序且不生成未来事件。通知来自同一授权事件，八秒轮询与业务变化/回焦刷新不等于生产可靠推送。

## Access, version and responsibility boundaries

本地`server/doctor/access.mjs`核对已批准医生Account→verified Doctor/Hospital绑定；直接订单关系、明确单笔会诊授权或合资格成果指派决定病例可见范围。仅同院、姓名或手机号匹配不授权。能看病例不等于能审成果；无professional:review的医生仍保留医生端只读体验。IntegrationRoot优先医生路由，非医生专业审核人继续原ReviewerWorkspace。

决定共用原eligibleReviewers、assignReviewer、reviewerSnapshot、reviewResult、resultAccess，校验精确ID/Version/revision、当前提交、阶段资格、指定人、非自审和实际文件哈希。退回保留V01意见，修改重提新版本；通过仅锁定本次版本并按原规则解锁下游，开始时固定正式成果引用，无额外发布。相同决定精确重试幂等，旧版本或冲突拒绝写入。

App与CAD从实际Task.review读取普通文字意见、医生、时间、版本和轮次，与空间定位意见分区/计数。没有空间批注不能使文字意见变成0条；既有空间面板保留，医生本轮不写入虚构空间坐标。各角色读取相同审核事实。

销售现场入口有效15分钟，绑定Order/Task/Artifact/Version/revision/sha256、指定医生、销售及确认会话。销售仅展示本人授权订单，医生本人认证、核对并决定；结果保留reviewerAccountId、doctorId、reviewMethod、assistingSalesId、authenticationEventId和confirmationEventId。打开/复制/展示不是医生确认，销售不能改写医生身份。当前是受控本机身份流程，不是生产跨设备实名认证或法律电子签名。

## Account onboarding extension (updated 2026-12-03)

医生不从公开注册或退回补正选择岗位，前后端均排除/拒绝doctor，内部职业目录保留。销售建档或邀请补齐资质后，由管理员审核通过并预开通无初始密码的待激活账号，建立明确verified Account ID↔Doctor ID绑定；本人首次有效短信proof登录才激活一次。激活后同一账号可设置密码或绑定微信，不另建身份，也不自动授予专业审核资格。

管理员账号状态仅已激活/待激活/未开通，停用凭证投影未开通且不重新启用，资质已停用独立保留。基本资料末尾始终申请时间→激活时间；资质材料与销售共用DoctorMaterials，顺序和值相同：执业证书编号（原值或`-`）、身份证明、执业证明材料、其他附件。销售录入证书编号位于资质材料下，保持380px。新审核及历史已通过档案自动准备，无手动开通；本人首次SMS激活。手机号必填有效且唯一，服务端草稿亦校验；用户明确授权修复已知隔离演示ADM-D01..06及D-QA-DIRECTORY-20261124共7条手机号，按稳定ID保留原资质、旧历史和文件。其余账号关系仍严格核对，旧凭证保留，不扩大真实账号改号或审核权限。唯一员工本人SMS仍可用，多登录账号ID拒绝；沿用原TDesign及恢复行为。

登录“演示数据 → 测试账号”中，既有林知远13800000005紧随赵启明13800000004，支持“复制账号”；原凭证保留。职称只显示正常业务值，读取兼容去除“（合成示例）”，原来源与审计保留，不代表真实临床资质。当前证据见[三态及资料交接](../../docs/doctor/v38/three-states-20261203/HANDOFF.md)；[此前自动准备](../../docs/doctor/v38/auto-activation-20261203/HANDOFF.md)和[12-02交接](../../docs/doctor/v38/account-activation/HANDOFF.md)仅证明各自阶段，已由最终规则覆盖。本documenter未重跑浏览器；未接真实短信、官方微信或生产身份核验，未部署。

## Evidence and completion scope

以下保留原医生端完成时的证据及数量快照；本次账号开通扩展的后续核验另见上节交接，不改写原证据。

[最终完整finish review](../../docs/doctor/v38/finish-review.md)的disposition为**ship**，覆盖纠正后的38张截图及所提供源码/行为证据，结论仅为本地原型桌面/横屏平板交付。不是上线授权或临床/生产认证。截图包含1366/1440/1920桌面、横屏平板、Dark首页、资料/审核/协助状态与原四端回归，索引见[SCREENSHOTS.md](../../docs/doctor/v38/SCREENSHOTS.md)。Dark证据限于首页，不宣称每个Dialog/viewer在每种主题均已独立复验。

文档记录依据最后纠正后的源码、服务及上述审查/测试报告；本次documenter没有重新运行浏览器。实现阶段类型检查和Vite build通过，定向服务/影像/准备数据测试累计62项通过；build保留既有chunk体积提示。行为证据包含真实STL/切片/报告、失败保留输入、文字意见、V02精确锁定/CAD引用、本人协助确认、只读医生及原四端。

主预览为本机5278，原销售账号切换器可选择林知远医生13800000005。来源isolated-doctor-v38-20261202包含6笔合成病例、3个待审版本；原27账号及密码、67订单、88任务、20成果和8个未过期会话保留，证据见交接的main-preservation。数量是核验快照，不成为固定产品值。DICOM为128×128×48几何体模，STL为既有真实展示文件，报告明确无真实患者；synthetic verified绑定及资质材料不代表真实执业资格。

## Unresolved and handoff

生产数据库、医院PACS/DICOMweb、临床算法/诊断有效性、正式跨设备身份与电子签署未接入；本地文件持久化和审计引用不宣称不可篡改签名审计。医生与当前任务设计师的空间建议、逐条讨论、修改和复核已接入本地共享业务服务；只读历史绑定原成果文件，正式审批仍走原服务。生产实时推送未接入，当前以4秒轮询、窗口聚焦与本地业务变更事件刷新。文件预览支持与20MB边界见[接口交接](../../docs/DATA_AND_API_HANDOFF.md#2026-12-02医生端病例访问与受控现场协助)。

本轮无Push、部署或生产数据迁移。此为表面级扩展记录，未重写根PRODUCT.md、DESIGN.md、全局sidecar、Token或其他角色surface brief；不需生成新的设计身份sidecar。

## 2026-12-03 阶段专项

当前双菜单、病例口径和订单级历史以[最新交接](../../docs/doctor/v38/case-history-20261203/HANDOFF.md)为准；此前病例资料简化保留原日期证据；[阶段专项](../../docs/doctor/v38/stage-review-20261203/HANDOFF.md)作为前一轮证据保留。病例表为Order级数量概况，详情先全阶段后资料；审核历史归订单级Drawer、Event级精确只读详情，待审仍为具体Artifact提交。stageSummaries只读共享状态，摘要不改变Order完成规则，也不授予文件/意见访问。Light/Dark及1366/1440/1920和1024×800横屏平板均核验，源码Diff、32项规则服务测试、25项实际隔离闭环和截图见交接。原2026-12-02的finish review仅属于当日证据，不扩展为本轮新布局审查结论。

## 2026-12-04 专业审核与沟通恢复

“审核成果”进入原风格的专业影像工作区，保持Header。病例阶段卡使用编号文字及单一状态；审核历史Drawer仅操作记录，移除版本编号、阶段筛选和二次详情。专业工作区复用真实MPR、归档STL和原问题/聊天面板；空间点通过原文件三角面或具体影像体素存储，旧建议不会套到新文件。设计师重建工作区直接呈现建议和讨论，其他专业提交复用同一反馈工作区。首页筛选恢复16px上内边距，Checkbox保留官方8px标签间距。

本轮验证与当前限制见[专项交接](../../docs/doctor/v38/original-workspace-20261204/HANDOFF.md)，不以旧布局审查记录代替本轮证据。

## 2026-12-04 用户纠正后的原界面恢复

以用户最新截图纠正上一版近似界面：三维重建与CAD分别复用原组件及工具，PageBack箭头、实际阶段和订单编号恢复；移除本次成果选择、审核意见文字按钮及另造工具行。添加建议使用带Icon文字按钮，审批按钮保留原生TDesign反色和8px间距。医生阶段卡复用设计师负责人/进度/实心按钮，状态用待审核；资料成果选择只显示阶段。审核记录直接复用DoctorTimeline，完整日期时间，意见接在第二行。原文字退回意见也能在同事件下聊天，恢复语音入口与同步反馈，不伪造定位点。设计师工具栏额外查看提交成果已删除。当前证据见专项交接。
