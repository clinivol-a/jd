---
name: CliniVol Design System V1.0
description: Confirmed project dashboard, stable professional workspaces and Figma-backed semantic tokens
---

# CliniVol Design System V1.0

本轮（2026-11-03）已确认的最终Figma截图与以下规范替代旧的字号、色阶、圆角和专业分类描述。产品Logo与已实现交互保持，不建立新品牌。

- [Token与来源](design-system/tokens.md)
- [Icon规范与例外](design-system/icons.md)
- [组件与状态规则](design-system/component-rules.md)
- [三行/四行阶段卡片尺寸与间距（已锁定）](design-system/stage-card-dimensions.md)
- [Figma Variables映射](design-system/figma-variable-mapping.md)

运行实现为`src/design-system/tokens.css`及`CliniVolIcon.tsx`；`design-system/tokens.json`为上次运行快照。2026-11-03新增确认的Dark/Info/Shadow规范已写入Markdown，本轮已同步CSS/JSON，不以旧快照覆盖新规范。

品牌核心#0D7A5D、Light页面#F5F7F9，主要表面白色；常规正文14/22 Regular、卡片标题16/24 Medium、页面标题24/32 Medium。GlobalHeader56px，专业工具栏58px。进行中蓝、待审核橙、退回红、完成绿，与设计阶段Cyan/Purple/Yellow/Pink身份独立。

平台首页以稳定项目ID聚合。项目编号/医院/名称冻结左侧，操作冻结右侧；最近项目与通知统一进入同一项目详情。详情为项目基本信息、设计阶段、项目流转记录；宽内容四列阶段卡片，保留任务ID与原有工作区、只读审核和CAD解锁逻辑。

三维重建为AI/视图/图像/分割；不再开放主动文件入口或插件分类。AI缺真实处理能力的命令禁用，不伪造结果。CAD保持现有三栏、58px单排七方案Icon工具栏与32px状态栏：工具方案区右界和默认模型树宽度共享原`--layout-sidebar-width`（当前224px），Select按可用宽度伸缩并保留整控件点击及键盘操作；手动树宽独立保存，旧280px默认偏好迁移至共享默认值。A区214px槽位（每套5个专项工具及一个平面次级/溢出菜单），B区242px紧跟A区、间距16px，以与保存/提交共用的20px高、1px宽分隔线区分，顺序为撤销、重做、选区、测量、显示、网格信息；选区仅属于B。工具Active与三维重建相同，Light使用`--cv-brand-color`、Dark沿用`--brand-7`，白Icon引用`--cv-palette-white-1`，默认圆角4px；Disabled不填绿，Select/Tag保留原生状态。Icon保持24×24画板、1.5px描边、20px使用尺寸，More使用官方Ellipsis；A/B及视图同类下拉为纯文字，保留Active/Disabled、分组与键盘，触发Icon及模型树右键不改。Tooltip仅名称，长禁用原因在工具状态区。模型树只呈现实际对象分组与历史内容；标题栏移除模型在载入模型左，正式来源时移除禁用，不加标题文件行或“本地测试/退出测试/已加载”说明，实际文件名及错误状态保留。参数位于视口左上浮动面板（普通320px，标签/镂空348px），统一标题/关闭、源/目标与选区Label/Value、主要参数及简短提示，取消/保存选区或预览/确认固定在底部，长内容仅内部滚动；不重复表面选区Tag。短工具面板不使用整体折叠或重复小标题，右侧长对象属性保留分组折叠。测量、选区、取点保持单一建模操作；相机可临时接管并返回，不清草稿；着色模式互斥，格网/标尺独立分组。真实STL与原材质不因方案切换改变。49项专项工具按源模型、有效区域或可编辑实体准入，使用本地Worker与Manifold WASM生成实际网格、曲线、标记或几何检查；预览可取消，确认才进入工程历史与压缩自动保存，参数或工程内容变化使旧预览失效。手工补面、径向局部变形及采样检查各有边界，不能宣称临床或制造认证。来源、工程兼容与真实保存状态分别反馈。手动源按账号/任务/文件哈希隔离且禁止正式审核；移除有草稿或未保存编辑时先确认，flush失败阻止移除，面板与B区清空均确认且保留已保存选区。详见[CAD表面记录](.impeccable/surfaces/src-cad-cadworkspace-tsx.md)、[本轮功能整改报告](docs/cad-tools-functional-20261209/REPORT.md)、[49项工具矩阵](docs/cad-tools-functional-20261209/TOOL_MATRIX.md)及[截图索引](docs/cad-tools-functional-20261209/SCREENSHOTS.md)。二维医学画布黑色，医学3D视图白色，CAD沿用Light白/Dark#24292D，不受平台颜色重映射强制反色。

Light/Dark颜色的来源、截图未给出的值、保留的面性Icon与复杂圆角限制均在上述规范中明确记录。当前无真实临床AI算法、服务端鉴权或制造级CAD精度能力。

主题最终规则：Light沿用最终Figma色板，页面背景唯一例外#F5F7F9；Dark品牌绿用用户指定十级阶梯与Brand8/7/9映射，其他颜色及阴影全部TDesign官方Dark。官方原品牌蓝独立保存为Info双主题备用色。Light/Dark三级阴影均使用官方默认值，参数已核对，不再待确认。

2026-12-10 CAD第五轮细化：数值控件保留原生TDesign行为，以32px／剩余宽度／32px三列及两侧`--cv-space-2`（8px）分开边框；模型树以实际对象为先，源选区与对象特征按需展开，稳定显示序号不改历史，生成参数重放后替换同一对象并追加修改记录。视口左侧“视图选项”是唯一视图菜单入口，B区只保留六项固定通用操作，ViewCube保留；可用工具Icon默认主要文字色。共享Cube以[C细节参考](docs/cad-ui-round5-20261210/C-detail-reference.png)及[最新用户修订](docs/cad-ui-round5-20261210/frame-horizontal-feedback.png)为准：较大圆角、单一连续中性框、绿色只填内面，边/角不作为可选目标或变绿；六面名统一水平正向，中心锚定、等比缩放及面内裁切，外置XYZ、六控件与拖动保留。各模块独立适配；CAD保留“上=+Y”标准面映射和真实初始化姿态，重建保存模型为Z-up、源体为Y-up，有限元/打印仅具接口、未接真实视口。重建固定白色视口显式使用`surface="light"`，六控件默认前景引用现有Gray7。依据与边界见[本轮报告](docs/cad-ui-round5-20261210/REPORT.md)与[精修对照](docs/cad-ui-round5-20261210/VIEWCUBE_REFINEMENT.md)；仅本地完成，不代表临床、完整订单或四模块验收。


**2026-12-10 CAD R6六项修订：** 执行[正式规范](design-system/cad-r6-six-ui.md)。侧栏展开三道杠、收起左右细箭头；视口仅缩放/平移/TD Rotate旋转/TD GridView视图四入口。专业面板动作共用30px容器（不改视口32px），可用Icon为primary、标题20px/行内16px；普通对象取消重复立方体并保留箭头槽，历史入口固定底部。连续坐标标尺核验实际正交投影与工作面，禁止伪造工程零点；保留独立动态比例尺。十个专项图标及共享使用一并检查20px/64px。本规则覆盖此前冲突条目，不改几何与业务规则。


**CAD R6本轮截图反馈（2026-12-10）：** 以六项规范的最新更新为准：Cube避开20px坐标尺并留12px净空；树按TD24px层级步进，保留20px槽，禁止重复叠加缩进；选区/特征与父模型只显示一个当前树节点，保留真实几何关联。参考模型恢复原立方体，视口旋转/视图用官方RotateIcon/GridViewIcon。只重绘支具1、接骨板1/2/5及颌面5，与保留的接骨板4区分，其余已确认资产不改。


**CAD R6交互细节（2026-12-10）：** 执行[七项截图反馈补充](design-system/cad-r6-six-ui.md)：导向孔共边不重描；四项导航Tooltip精确短文案且统一居右；选区/特征Hover左右8px但不扩大层级；属性编辑动作对齐标题且无Hover填充；历史名称/时间分列；仅增强左键缩放拖动、结束恢复原偏好；连续尺不得遮挡侧栏展开入口。保留真实参数、源只读、工程及业务规则。


**CAD R6五处界面补充（2026-12-10）：** 以[最新五处补充](design-system/cad-r6-six-ui.md)为准：视图图标按完整按钮居中；选区双击/F2原位重命名接入原撤销与自动保存，保持几何和源版本且只读禁用；设计分类用官方Layers，参考保留立方体；历史无横向溢出、记录水平12px/垂直8px留白；框选操作名称为“框选放大”。历史报告不改写。


**2026-12-11 CAD 交互与模型树最终补充：** 执行[鼠标、浮动面板与订单 Tab 规范](design-system/cad-interaction-model-tree-20261211.md)。右键旋转/中键平移；视图移入 B 区七项；工具面板标题可拖动；专业 Tab 同时仅一个订单；移除独立建模历史 UI；透气孔与固定带槽分组区分。本条覆盖前文同项冲突，未涉及的专业功能与业务约束保持。
