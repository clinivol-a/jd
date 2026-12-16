# CliniVol Design System V1.0 — Icon

## 适配层

`src/design-system/CliniVolIcon.tsx`为唯一图标适配层，catalog适配在`tdesign.tsx`和`lucide.tsx`。原TDesign/Lucide语义名称保持，不改变菜单、Tooltip或命令处理器。CAD专用图标继续由CadIcon提供原有语义路径，但最终通过同一CliniVolIcon输出。TDesign组件内部生成的Icon保留组件行为，其描边通过限定`.t-icon [stroke-width]`归一，不作用于医学影像SVG。

- 作者画板24×24；运行尺寸16、20、24px，旧尺寸按16/20/24向上就近规范化，超大装饰图标不扩展新尺寸。
- 线性描边1.5；round端点与round连接；普通矩形rx=1。没有给SVG容器设置border-radius。
- CAD及四阶段Icon保留专业含义，不用无关通用符号替代几何命令。
- 五张统计卡要求保留的TDesign面性图标沿用原轮廓；面性符号没有可统一为1.5px的轮廓描边，属于明确的原有视觉例外。其尺寸与颜色仍使用适配层。
- 原始路径内非矩形复杂圆角保留作者几何，不能据round join宣称所有转角均精确为1px。若需要数学意义的逐路径1px圆角，需单独确认矢量母版。
- ViewCube立方体面、坐标轴、比例尺、医学CT/模型SVG属于视图几何，不是24px通用Icon，保持原视觉和可交互命中区域。

## 颜色与状态

默认继承text-color-primary；Header主题/通知/帮助/锁屏与Sidebar默认图标明确使用该Token。普通Hover中性容器灰；Selected/Active品牌色；选中侧栏为品牌底与白字白图标；Disabled使用text-color-disabled；Focus保持可见。语义通知、设计阶段、状态图标使用各自语义色，不强行涂成品牌绿。

## 侧栏折叠入口

销售、设计师、超级管理员及未来角色的左下角导航展开/收起统一使用tdesign-icons-react官方ViewListIcon，经tdesign.tsx的CliniVolIcon适配层导出，不手绘替代。两种状态使用同一图标，保留各入口既有16/20/24运行尺寸、按钮位置、颜色、Hover/Focus、Tooltip及动态aria-label；不改Sidebar宽度或动画。

## 四设计阶段

统一线性自绘几何，24画板、1.5描边、20px运行尺寸，定义于DesignStageIcon。三维重建为梯形重建平面与两条层线，CAD为等轴测立方体线框，有限元为三个圆形节点的分析网络，3D打印为框架、喷头及分层。统一18px光学范围，减少交叠细节以保证20px下可读。设计师项目表、任务表及审核记录表只显示共享DesignStageIcon（独立20px，无Tag背景、边框或文字），Tooltip展示完整阶段名称；项目行显示实际阶段集合，任务行与审核行只显示对应单个阶段。详情及其他需要完整名称的区域继续通过StageLabel使用官方Tag的icon属性展示Icon+名称，组件内尺寸见下文Tag例外。只展示实际存在的阶段，不虚构任务。2026-11-20确认的这三类表格Icon-only规则覆盖此前列表统一Tag规定。

- 三维重建：Cyan。
- CAD设计：Purple。
- 有限元分析：Yellow。
- 3D打印：Pink。

## 检查范围

工作台、项目/任务视角、Header、Sidebar、详情、审核、Dialog、Dropdown、三维重建与CAD使用同一导出层。不要全局覆写所有SVG的stroke/fill；否则会破坏材质、切片和ViewCube。

## 专业工具语义与历史说明

设计阶段图标以当前`DesignStageIcon`及上文四阶段定义为准；早期“长骨/骨性结构”“三角网格加力箭头”是已被最终阶段参考替代的历史方向，不用于替换当前阶段路径。AI分类的骨骼语义与设计阶段图标是不同用途。

AI主入口为骨骼轮廓与独立星光；十项子工具分别表达骨骼、器官、肺血管、支气管、腹部器官、脊柱肋骨、腹部大血管、肺叶、皮肤和Mesh。AI入口使用正常文字/图标色并保留现有参数确认，不统一禁用；未接入算法服务不能生成虚假结果。其他工具确实禁用时，文字与图标继承同一disabled色，不叠加opacity或重复灰色路径。

视图一级入口表达多视口，图像表达影像处理，分割表达区域/蒙版操作。参考平面、四角信息、区域生长、布尔、拆分、快速重建等沿用现有语义映射；已准确图标不得借全局审计重新绘制。CAD命令、医学方向标识和通用业务图标分别处理。

## Tag 内图标尺寸例外（2026-11-04）

设计阶段Tag遵循TDesign React 1.18.4的Tag图标尺寸`--td-font-size-body-medium=14px`及4px间距，使用官方icon属性。24px作者画板及1.5px笔画不变；独立设计阶段图标仍20px。此组件内例外替代上文将所有使用位置固定20px的说法。


## 跨角色语义复用（2026-11-13）

本文件是[A方案设计规范](../AGENTS.md)的图标权威入口；颜色引用[tokens.md](tokens.md)，Tag及交互引用[component-rules.md](component-rules.md)，页面一致性见[ui-ux-consistency.md](ui-ux-consistency.md)，业务含义见[field-dictionary.md](../docs/product/field-dictionary.md)。

1. 工程师、销售、未来医生与管理员的相同业务语义复用同一图标；不同语义不得只为颜色顺序而套用无关图形。
2. 四阶段顺序固定为三维重建、CAD设计、有限元分析、3D打印，分别使用Cyan、Purple、Yellow、Pink Token；共用`src/design-system/DesignStageIcon.tsx`及StageLabel，不分别维护角色版本。保留现有路径、Tooltip及组件尺寸例外。
3. Sidebar继续使用既有TDesign Icon及适配层；订单管理等既有菜单图标不因新增角色随意替换。统计卡沿用浅色容器与深色面性图标的已确认例外，不强改线性。
4. 可点击Icon使用实际按钮命中区、可见Focus、正确Hover和可访问名称；必要时Tooltip说明操作。装饰Icon不加假点击反馈。Primary与危险操作遵循自身语义，普通Hover用中性灰；Light/Dark均引用既有语义Token。
5. 禁止重复边界描边、透明叠色和灰色重影；1px微圆角是绘制目标，不是给SVG画板套圆角。不得全局修改SVG或覆盖医学影像、真实模型与ViewCube几何。

本轮仅修正文档中的历史冲突，不修改任何图标路径或运行样式。


### 2026-11-24｜管理员订单More

管理员订单更多操作统一通过CliniVol图标适配层使用TDesign官方`EllipsisIcon`（横向三点），20px显示、既有32px按钮点击区。不得旋转竖向MoreIcon或重新绘制。其他已确认图标与全局Token不变。

## 医生审核元数据身份符号（2026-12-08）

`src/review/DoctorIdentityIcon.tsx`沿用 Lucide 官方 `Stethoscope`（听诊器）轮廓，经 `CliniVolIcon` 适配：24×24、stroke 1.5、无填充、currentColor，实际16px及次级文字色。2026-12-08用户指出接头叠笔后，将原轮廓的分段路径与圆合为单个Path，一次描边，避免半透明次级文字色在接头重复叠深；不改变外形、尺寸、颜色或位置。不得恢复多元素重复描边或已被用户否决的自绘人物加听诊器图形。只用于具有实际审核账号ID且审核身份为doctor/医生的正式退回元数据；不得给管理员/设计师或未知身份显示医生符号。其余Icon、Logo和工具栏不替换。

## CAD 工具Icon与More（2026-12-09）

CAD专项工具保持24×24作者画板、1.5px描边、round端点/连接及20px实际尺寸；前次清理后的语义路径保留，本轮不修改路径。CAD“更多工具”继续复用既有适配层的TDesign官方`EllipsisIcon`。工具Active与三维重建相同：Light `--cv-brand-color`、Dark `--brand-7`、白Icon `--cv-palette-white-1`、4px默认圆角；Disabled不填绿，不改变Hover/Focus及Select/Tag原生状态。选区撤销/重做使用官方20px Icon文本按钮并保留名称Tooltip/aria-label。本地测试时，“移除模型”在“载入模型”左侧，正式来源时禁用移除。生产构建不显示这两个图标和三维重建的“载入影像”。各标题栏动作仅高亮自身。A/B及视图同类下拉采用纯文字，保留Active/Disabled、分组及键盘；触发Icon、官方Ellipsis、Select原生标识和模型树右键不改。工具Tooltip仍只显示名称，描述及禁用原因在工具状态区可访问。全局Icon、四阶段Icon、模型几何与View Cube保持各自既有规则。

当前状态证据见[本轮功能整改报告](../docs/cad-tools-functional-20261209/REPORT.md)及[双主题截图索引](../docs/cad-tools-functional-20261209/SCREENSHOTS.md)。[前次走查](../docs/cad-walkthrough-20261209/REPORT.md)保留Icon路径清理及检查板历史；其重复线段检测不等于全部曲线无交叠证明。本轮未改变全局Token、图标路径或专业几何。

## 专业工具与ViewCube边界（2026-12-10）

CAD普通可用工具默认引用主要文字色；Hover为中性背景，Active沿用上文品牌底/白Icon及4px圆角，Disabled使用原禁用语义，Focus可见。专业工具仍由同一适配层输出24×24、1.5px、20px图标，More仍为官方Ellipsis；本轮不重绘这些工具路径。

ViewCube是由真实相机状态驱动的视图几何，不属于24px工具Icon。其C方案以[细节参考](../docs/cad-ui-round5-20261210/C-detail-reference.png)和[用户最新“整体框、仅选面、文字摆正”修订](../docs/cad-ui-round5-20261210/frame-horizontal-feedback.png)为准：较大圆角轮廓、单一连续中性框与独立内面；边/角不作为独立交互目标或变绿，仅内面可Hover、点击和键盘切换方向，绿色只填内面、文字使用反色语义。六面名统一水平正向，不随面旋转，以真实面中心锚定、按投影边界等比缩放及裁切；外置XYZ、两弧线和四三角保持完整，整体拖动保留。Cube无常驻绿色选中面，不受通用SVG描边、填色或工具Active规则覆盖。此最新确认覆盖旧边/角可选与旋转面名规则。方向色共用`--cv-axis-x/y/z`，分别派生既有Error/Success/Info，不另建色板或反转真实坐标；别名见[tokens.md](tokens.md#专业坐标轴派生别名2026-12-10)。

外围控件前景按实际画布选择。CAD沿用`surface="theme"`；`ReadOnlyModel`与`SourceVolumePreview`的renderer固定白底，两者显式`surface="light"`，仅六控件默认前景引用现有Gray7 `--cv-palette-gray-7`，避免全局Dark弱前景融入白底。Hover/Pressed/Focus/Disabled继续既有主题语义；此上下文不改Cube面色、医学视口背景、相机或其他Icon。白底默认六控件问题已由[独立定向复核](../docs/cad-ui-round5-20261210/INDEPENDENT_REVIEW.md)关闭，不等于全部表面再次验收或用户视觉批准。


**2026-12-10 CAD R6六项修订：** 执行[正式规范](cad-r6-six-ui.md)。侧栏展开三道杠、收起左右细箭头；视口仅缩放/平移/TD Rotate旋转/TD GridView视图四入口。专业面板动作共用30px容器（不改视口32px），可用Icon为primary、标题20px/行内16px；普通对象取消重复立方体并保留箭头槽，历史入口固定底部。连续坐标标尺核验实际正交投影与工作面，禁止伪造工程零点；保留独立动态比例尺。十个专项图标及共享使用一并检查20px/64px。本规则覆盖此前冲突条目，不改几何与业务规则。


**CAD R6本轮截图反馈（2026-12-10）：** 以六项规范的最新更新为准：Cube避开20px坐标尺并留12px净空；树按TD24px层级步进，保留20px槽，禁止重复叠加缩进；选区/特征与父模型只显示一个当前树节点，保留真实几何关联。参考模型恢复原立方体，视口旋转/视图用官方RotateIcon/GridViewIcon。只重绘支具1、接骨板1/2/5及颌面5，与保留的接骨板4区分，其余已确认资产不改。


**CAD R6交互细节（2026-12-10）：** 执行[七项截图反馈补充](cad-r6-six-ui.md)：导向孔共边不重描；四项导航Tooltip精确短文案且统一居右；选区/特征Hover左右8px但不扩大层级；属性编辑动作对齐标题且无Hover填充；历史名称/时间分列；仅增强左键缩放拖动、结束恢复原偏好；连续尺不得遮挡侧栏展开入口。保留真实参数、源只读、工程及业务规则。


**CAD R6五处界面补充（2026-12-10）：** 以[最新五处补充](cad-r6-six-ui.md)为准：视图图标按完整按钮居中；选区双击/F2原位重命名接入原撤销与自动保存，保持几何和源版本且只读禁用；设计分类用官方Layers，参考保留立方体；历史无横向溢出、记录水平12px/垂直8px留白；框选操作名称为“框选放大”。历史报告不改写。


**2026-12-11 CAD 交互与模型树最终补充：** 执行[鼠标、浮动面板与订单 Tab 规范](cad-interaction-model-tree-20261211.md)。右键旋转/中键平移；视图移入 B 区七项；工具面板标题可拖动；专业 Tab 同时仅一个订单；移除独立建模历史 UI；透气孔与固定带槽分组区分。本条覆盖前文同项冲突，未涉及的专业功能与业务约束保持。

## 三维重建专业工具栏（2026-12-16）

- 顶部按文件、重建、视图、图像、分割排列。分割用三块彼此留白的区域表达组织分区，去掉外框。[分类实图](../docs/reconstruction-mask-icons-20261216/segmentation-category.png) · [分割图标](../docs/reconstruction-mask-icons-20261216/segmentation-symbol.png)
- 新建、过滤、编辑、3D 擦除、分离、拆分、阴影和体积统计共用蒙版轮廓，分别叠加操作符号，轮廓与笔画之间留白。AI 辅助分割和 AI 分割保留星形标志，用选点工具与分区区分。应用筛选器采用应用格与漏斗，四角信息显隐采用眼睛和四角短线。
- 按工具栏实际 20 px 尺寸核对笔画，并检查浅色、深色、悬停、选中、禁用及窄屏「更多」状态。[图标对照](../docs/reconstruction-mask-icons-20261216/mask-icons.png) · [专业图标实现](../src/design-system/MedicalToolIcon.tsx)
