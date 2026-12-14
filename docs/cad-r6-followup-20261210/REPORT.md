# CAD R6 本轮截图反馈整改 · 2026-12-10

> 历史验收记录。文中以文件名标注的原始附件仅留存于本地。当前规则见[设计规范总目录](../../design-system/README.md)。

按本轮五张截图修正六项反馈，保留此前已确认的其他专项Icon、参数、处理器、A/B排列与工作区结构。本轮仅本地更新，没有Push或部署。

## 六项结果

| 反馈 | 修改结果 |
|---|---|
| Cube粘住坐标尺 | 坐标尺20px，Cube在其下保留12px净空（top32px）。窄视口有工具参数面板时保留既有bottom64px避让，不由新增top覆盖。Cube本体和相机规则不变。 |
| 二级缩进过大，参考Icon不合适 | 去除重复的容器/节点缩进，箭头槽每层按TD24px步进，保留20px固定槽；选区和特征继续逐层缩进。参考模型按本轮要求恢复旧立方体。 |
| 旋转入口 | 使用项目已安装TDesign官方RotateIcon，经CliniVolIcon适配，不另画近似图形；实际OrbitControls轨道旋转处理器保留。 |
| 视图入口 | 使用官方GridViewIcon，仍打开既有完整视图菜单，适配/框选/标准/命名/投影等入口保留。 |
| 父子两行同时铺绿 | 源模型仍是几何操作所需的关联对象，但树仅当前选区/特征显示选中背景；选择父模型则清除子项高亮。父子和子项之间保留4px空隙，Hover继续中性灰。 |
| 专项Icon | 重绘支具1、接骨板1/2/5及颌面5。颌面5使用修补片固定孔轮廓，与保留的接骨板4螺钉孔不同；其余已确认专项资产保持。 |

源文件：`src/cad/CadWorkspace.tsx`、`cad.css`、`CadViewportNavigation.tsx`、`CadIcon.tsx`、`medicalIcons.ts`、`src/design-system/tdesign.tsx`。

## 关于TDesign规范

此前大空隙是我们自定义专业树的padding叠加结果，不是TDesign要求。当前安装的tdesign-react1.18.4：

- `es/tree/style/index.css:43`以`--td-comp-margin-xxl × level`计算层级，当前Token为24px。
- `es/tree/defaultProps.js`的`activeMultiple`默认false。此前CAD把几何关联和树当前项两个状态同时铺为绿色，属于自身实现问题。

CAD仍是现有专业树，没有替换成TDesign Tree或改变数据模型；仅按对应的层级节奏和单激活规则修正。实测一级箭头槽x12、二级x36、对象名称x64、选区名称x88；每层槽/同类子项均按24px递进。固定槽保留有子项/无子项名称对齐。

## Icon规范

- 24×24画板，实际20px，1.5px round，现有currentColor/Active/Disabled Token不变。
- 官方Rotate/GridView通过既有适配层，实际DOM的描边宽、圆头/圆角已检查；GridView原生mask是防重色结构，不将其当作重复可见描边，也没有重画官方资产。
- 五个专项重绘减少密集结构：支具外壳+独立开口；板体路径与端点留空；弯曲板体与孔轮廓留白；孔轴与孔口分离；颌面片形固定孔区别于板孔。
- 前后对照HTML（`ICONS.html`）、Light（`icons-light.png`）、Dark（`icons-dark.png`）。20px为主要依据，64px检查笔画净空。包括接骨板4的保留对照和导航/参考Icon，共9行。
- 全部84项菜单引用（`ICON-USAGE.json`）。只有颌面fixation-hole增加方案专用映射，工具ID、参数、准入、几何处理器未变。

## 实际验证

- 构建：TypeScript + Vite通过；保留已有大chunk提示，未扩大本轮构建修改范围。
- Node测试41/41通过（`node-tests.log`）：R6、R5、几何、本地工具、走查及坐标/Scene回归。
- 浏览器27/27检查通过（`browser-evidence.json`），无未捕获错误。串行复用原隔离QA，未复制正式运行库、修改用户登录或重启现有预览。
- 手臂STL → 三次真实涂选及保存 → 切换选区 → 选择父模型 → 关闭工具 → 切换视图/主题/屏宽 → 真实支具生成、预览确认及自动保存。三条已保存选区保持，源只读、显隐与生成对象锁定功能正常。
- 单当前项：选择选区时源对象仍关联、树仅一项高亮；切换选区和返回对象后高亮正确移动。
- 两主题 × 1366/1440/1920px：Cube距尺带实测均12px。404px窄视口同时有工具面板时，Cube继续位于底部，未与参数面板重叠。
- 普通源模型与生成对象名称对齐；锁定后生成对象仍在设计分类；原历史底栏及32px状态栏保持。

截图：单选区Light（`region-selected-light.png`）、Dark（`region-selected-dark.png`）、模型名称对齐（`tree-body-alignment.png`）、窄视口（`narrow-ruler-panel.png`）。

Cube/标尺：Light1366（`ruler-cube-light-1366.png`）、Light1440（`ruler-cube-light-1440.png`）、Light1920（`ruler-cube-light-1920.png`）、Dark1366（`ruler-cube-dark-1366.png`）、Dark1440（`ruler-cube-dark-1440.png`）、Dark1920（`ruler-cube-dark-1920.png`）。

复现脚本：`tests/browser/cad-r6-followup-20261210.mjs`；图标对照生成器：`tests/browser/generate-cad-followup-icons.mjs`。浏览器脚本依赖既有私有隔离QA harness，可用CLINIVOL_QA_HARNESS指定。

## 文件及边界

[本轮文件清单](FILES.md)、仅本轮Diff（`followup.diff`）。基线为本轮开始时的当前R6工作区源文件快照，保留此前未提交修改。

正式规范已同步至AGENTS、Design System及CAD表面记录，覆盖本轮冲突项；历史验收报告不改写。

未重跑全部49项专项工具及五角色完整业务链，也未执行线上验证。实际检查以上述27项浏览器及41项Node记录为准。
