# CAD R6 六项界面整改验收 · 2026-12-10

> 历史验收记录。文中以文件名标注的原始附件仅留存于本地。当前规则见[设计规范总目录](../../design-system/README.md)。

基于本轮开始时的最新A V3.8 CAD R6工作区；Diff仅比较本轮源文件快照，保留此前未提交修改。仅本地修改，无Git Push或部署；没有修改几何处理器、任务ID、订单类型、审核/分配规则及正式业务数据。

## 修改结果

| 项目 | 修改前 | 修改后及文件 |
|---|---|---|
| 左右侧栏 | 右侧收起后仍三道杠，右标题存在额外翻转；名称不一致 | 展开标题均20px ViewList；收起左向右/右向左16px细箭头，边缘框同高；Tooltip/aria一致。CadWorkspace、cad.css |
| 视口导航 | 适配/平移/组合旋转/框选/设置五入口，旋转被渲染别名替换 | 缩放ZoomIn实际DOLLY、Move1平移、旧单弧旋转、立方体视图四入口。适配/框选进入既有视图菜单，B保持六项，临时接管复用R6。CadViewportNavigation、CadIcon |
| 模型树与历史 | 分类共用立方体；普通对象重复Icon、无子项错位；历史在滚动区末尾 | 一级显式参考/设计/几何/草图映射，普通对象删重复立方体，20px固定箭头槽与二级缩进；44px固定历史行、真实计数与时间、原Dialog及所属对象定位。CadWorkspace、CadIcon、cad.css |
| 标尺 | 只有动态比例尺 | 保留比例尺，新增实际正交/轴对齐工作面的顶部与左侧连续坐标标尺。独立显示开关；实际相机射线求交，原点和轴向不随便假定；平移/缩放/窗口与侧栏resize同步。CadScene、cadRulerGeometry、CadCoordinateRulers、CadToolbarTools、CadWorkspace、cad.css |
| 专业按钮 | 重建#65727a及Dark secondary；标题按钮30/28px混用 | 共享ProfessionalPanelAction 30px组件，标题20px/信息与箭头16px，primary/disabled Token及既有Hover/Active/Focus。两处搜索使用同一个TD资产。SeriesPanel、ProfessionalPanelAction、professionalPanelAction.css、index.css、cad.css |
| 10个专项Icon | 指定的穿线、拥挤与造型问题 | 按方案实际主工具序号重绘10个资产；24画板/1.5px round，保持工具映射、ID、参数、准入及处理器。CadIcon；前后20px/64px对照及84项菜单引用审计见下 |

正式执行规则已写入[六项规范](../../design-system/cad-r6-six-ui.md)，同步AGENTS、DESIGN、组件/Icon规则、cad-round6与CAD表面记录；历史验收存档不改写。

## 验证

- **构建通过：** `pnpm run build`（TypeScript及Vite）。保留项目原有大chunk提示，未为本轮扩大构建/拆包范围。
- **Node自动测试41/41通过：** 本轮7项坐标/Scene测试，以及R6、R5、本地工具、几何及走查回归。见`node-tests.log`。
- **浏览器70/70检查通过：** 主验收42项（`browser-evidence.json`）、共享动作/实际选区17项（`panel-actions-evidence.json`）、404px窄视口及完整Popup11项（`ruler-panel-evidence.json`）。三轮顺序复用既有隔离QA和浏览器环境，无运行库复制。
- **真实功能：** 载入用户手臂STL → 真实表面涂选 → 生成支具壳体Worker预览 → 确认与自动保存 → 模型树及历史定位；数据来源与正式成果隔离。保存真实几何，不以仅展示参数算作生成成功。
- **相机与保护：** 实际左键DOLLY拖动改变缩放；平移改变坐标原点投影；适配/框选从菜单执行；真实非空选区在三种相机拖动后保持面数及参数，未保存选区离开仍触发原确认。
- **主题/尺寸：** Light/Dark × 1366/1440/1920px；工具栏58px、状态栏32px、标题动作30px/20px，模型树历史固定。额外将两侧面板加宽到480px，在404px真实视口检查坐标尺、参数面板、底部按钮与原ViewCube无越界/遮挡。
- **颜色/光学尺寸：** 实际读取按钮primary Token、30px点击框、20px标题/16px信息尺寸及SVG getBBox；搜索两处使用同一图形，Folder与删除等维持各自自然比例及居中，无强行拉伸。Hover、真实Tab键Focus和患者信息原Popup在两主题通过。数值记录见panel-actions-evidence。
- **本地前端：** 复用 `http://127.0.0.1:5278/`，未重启正式运行库或修改登录会话。

复现入口：`tests/cad-six-ui-20261210.test.mjs`、`tests/browser/cad-six-ui-20261210.mjs`、`cad-six-panel-actions.mjs`、`cad-six-ruler-panels.mjs`。浏览器测试依赖已有私有隔离QA harness，可通过CLINIVOL_QA_HARNESS指定；不会对正式运行库执行测试。

## 连续坐标标尺的计算边界

- 实际OrthographicCamera、工程轴与屏幕轴对齐才显示连续刻度；轴可交换或反向。透视、斜向及非直角roll不伪装成坐标平面，继续显示原目标深度参考比例尺和说明。
- Scene复用真实sketchPosition：XY原点(0,0,45)、XZ/YZ原点(0,0,0)。非草图标准面用工程原点，不把相机target或屏幕角当原点。导入后的工程工作坐标与既有编辑保持一致。
- Node验证六标准视图、三草图平面、真实Scene入口及平面退出刷新、90°roll、反向轴、极端缩放、平移和尺寸变化；浏览器验证前/上/右、透视/轴测排除、实际平移/缩放、侧栏与窗口resize及独立显示开关。
- 没有新增或改造草图入口；三种草图平面的验证覆盖实际Scene转换和计算方法，本轮未通过浏览器逐一绘制三种平面草图。

## 截图与Diff

- 十个入口前后对照HTML（`ICONS.html`）：按实际方案/序号/名称标注，20px为主、64px检查路径；Light（`icons-light.png`）、Dark（`icons-dark.png`）。共享引用清单（`ICON-USAGE.json`）核对全部84项实际菜单使用。
- 侧栏组合：均收起（`panels-false-false.png`）、仅左展开（`panels-true-false.png`）、均展开（`panels-true-true.png`）、仅右展开（`panels-false-true.png`）。
- 模型树及固定历史（`tree-history.png`）；Light1366（`layout-light-1366.png`）、Dark1366（`layout-dark-1366.png`）、Light1440（`layout-light-1440.png`）、Dark1440（`layout-dark-1440.png`）、Light1920（`layout-light-1920.png`）、Dark1920（`layout-dark-1920.png`）。
- 前视图标尺（`rulers-前视图.png`）、上视图（`rulers-上视图.png`）、右视图（`rulers-右视图.png`）、窄视口Light（`narrow-ruler-panel-light.png`）、Dark（`narrow-ruler-panel-dark.png`）。
- 重建标题与患者信息：Light（`reconstruction-light.png`）、Dark（`reconstruction-dark.png`）。该隔离样本缺少原始DICOM，截图中的影像来源提示为既有真实状态；本轮据此验证共享按钮及Popup，不据此宣称完整重建影像流程通过。
- [本轮文件清单与哈希](FILES.md)、仅本轮Diff（`six-ui.diff`）。

## 未验证部分

本轮未重跑49项专项工具的完整几何矩阵、五角色完整业务链及线上环境；没有修改这些业务处理器或服务端。本次实际执行的生成、持久化、来源保护、相机、模型树、历史及共享面板回归以上述证据为准。
