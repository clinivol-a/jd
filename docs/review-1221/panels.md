# 四个专业工作区的右侧属性栏

2026 年 12 月 21 日，场景 8.10 在本地 Chromium 的浅色和深色模式下共通过 8 组测试。采用 1600 × 980 视口，浏览器连接隔离的本地业务服务，使用测试角色的真实会话。测试订单同时上传指定的序列 AB 和序列 C 两个合成 CT 压缩包，组长确认 A、C。

| 工作区 | 切换对象及内容检查 | 清空选择后的内容 | 浅色 | 深色 |
|---|---|---|---|---|
| 三维重建 | 影像序列、A 与 C 的重建模型。分别核对三维视图的模型文件 ID 和属性栏三角面数 | 当前影像序列信息 | 通过 | 通过 |
| CAD 设计 | 中心孔拉伸试件与上游参考网格。核对设计实体及参考网格类型 | 请选择对象查看属性 | 通过 | 通过 |
| 有限元分析 | CAD 正式成果与材料。核对实体信息及杨氏模量 | 默认分析信息，移除当前实体详情 | 通过 | 通过 |
| 3D 打印 | 打印实例与上游 CAD 模型。分别检查打印数量和添加到打印方案入口 | 方案信息 | 通过 | 通过 |

## 交互规则与验证方式

- 点击模型树有效对象、直接点中模型、收起后重复点击同一对象均展开属性栏。左右展开按钮可独立操作。另一个对象的属性会替换此前的内容。
- 分别在收起和展开时点击视图空白处，开合状态保持不变。按住鼠标移出再拖回模型后松开，不会触发误选。
- 进入两点测量，手动收起和展开右栏，工具仍处于测量状态。按 Esc 后退出测量，属性栏保持展开。
- 滚轮缩放后，比较收起前和重新展开后视图中心 200 × 148 像素的截图。八组截图均逐字节一致，任务业务状态保持不变。
- 折叠后左右两侧按钮均为 23 × 44 px，箭头 16 px。逐一比较左右按钮的默认、悬停和按下样式。

## 复验

在项目目录复用本地 Vite 服务。将 `CLINIVOL_CT_PACKAGES` 设为两个原始压缩包所在目录。如果 Playwright 安装在项目以外，将 `CLINIVOL_QA_PLAYWRIGHT` 设为其模块入口路径。运行 `node tests/browser/panels-1221.mjs`。

测试通过业务接口完成订单准备、重建成果退回重提、CAD 镜像、有限元求解与相应审核，再在各阶段以浏览器实际操作面板。重建在首版提交前测试，CAD 与有限元在成果锁定后测试，打印在任务开始后测试。测试未连接实体打印设备。

## 修改位置

- 布局和控件涉及 `src/cad/useCadPanels.ts`、`src/index.css`、`src/cad/cad.css`。按账号和工作区分别保存布局，选中对象的 ID 仅用于业务选择。手动折叠不清空对象，也不阻止下一次点击展开。
- 重建涉及 `src/App.tsx`、`src/reconstruction/ReconstructionProperties.tsx`、`src/reconstruction/engineeringAnnotations.ts`、`src/reconstruction/useEngineeringAnnotations.ts` 和 `src/sales/business/ReadOnlyModel.tsx`。三维模型使用可见网格射线命中，保留标注、测量和审核取点。
- CAD 涉及 `src/cad/CadWorkspace.tsx`。有限元涉及 `src/fea/FeaWorkspace.tsx`、`src/fea/FeaViewScene.ts` 和 `src/fea/types.ts`。打印涉及 `src/print/PrintWorkspace.tsx`、`src/print/PrintTree.tsx`、`src/print/PrintScene.ts` 和 `src/print/usePrintEditor.ts`。
- 规范与回归脚本涉及 `design-system/component-rules.md`、`design-system/cad-workflow-20261211.md`、`tests/browser/cad-workflow-20261211.mjs`、`tests/browser/panels-1221.mjs` 和 `tests/helpers/printFlow.mjs`。
