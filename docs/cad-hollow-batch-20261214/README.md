# CliniVol A V3.8 · CAD 批量镂空与 ViewCube 验收

> 历史验收记录。文中以文件名标注的原始附件仅留存于本地。当前规则见[设计规范总目录](../../design-system/README.md)。

2026 年 12 月 14 日 · A 方案本地验证

## 手臂模型实测

在现有体外支具任务中载入手臂 STL，涂选表面并生成厚度为 2 mm 的支具壳体。以下是 Chromium 中的 CAD 实际画面。原始 STL 和录屏均未复制进工程。

| 操作 | 验证结果 |
| --- | --- |
| 打开参数面板（`01-panel.png`） | 矩形以 8 × 8 mm 起步，长宽默认锁定比例。解锁后可独立更改，重新锁定以当前长宽比为准。 |
| 星形跟随指针（`00-hover.png`） | 点击前按实际尺寸投影至目标曲面，移动时清除上一处图案。未点击时位置为空，不写入列表。 |
| 小图案定位（`tiny-pattern.png`） | 将星形长度调到 0.3 mm，指针旁出现额外的缩略图。中心圆点标记落点，缩略图不改变实际尺寸。 |
| 连续放置同一图案（`same-pattern.png`） | 三次使用圆形，只改中间一项，再删除它，另外两项保留。清空可撤销。 |
| 选择第二项（`02-list.png`） | 圆形、心形、星形有独立参数。左键取点自动填写法向。选中心形后对应轮廓高亮，旋转、平移、滚轮缩放都不改放置数据。 |
| 重叠保护（`error-overlap.png`） | 在心形上再放矩形，错误提示指出第 4 项与第 2 项重叠。提示固定在标题下，滚动列表时仍可见，原壳体保持不变。 |
| 真实网格预览（`03-preview.png`） | 取消勾选只临时停用。再次勾选会使之前的预览失效。重新计算三个孔后，待确认的网格与已保存网格隔离。 |
| 确认生成和模型树（`04-final.png`） | 支具壳体下一个“透气镂空”分组，包含三个无编号的“透气孔”，各用 16 px 特征图标。一次撤销恢复整批前网格，重做恢复网格和三个 ID。 |
| 单孔修改（`05-edited.png`） | 从树中打开第二个透气孔，将长度由 6.5 mm 改为 5 mm。其余两孔的参数和 ID 不变。再次预览并取消未改动工程。刷新且载入同一 STL 后，网格与配方均恢复。 |

## 视角

初始前视图（`cube-front.png`） · 左弧逆时针 90°（`cube-roll-left-90.png`） · 右弧顺时针 90°（`cube-roll-right-90.png`）

正交前视和透视等轴测分别验证两侧弧箭头、反向恢复、连续四次 90°、上下左右三角及六个标准面。方向以屏幕上的投影点为准。鼠标回归覆盖中键平移、滚轮缩放、右键旋转和 B 区视图菜单。CAD、三维重建及只读查看器另用真实 Three.js 相机、OrbitControls 和中间帧投影测试。

## 正式成果

浏览器中的手臂壳体在批量确认及修改后均通过正式交付网格检查。另用隔离的非临床样件，在内存服务中执行 CAD 正式提交和医生审核。矩形、圆形、心形启用，星形停用。仅交付一个壳体，射线检查验证孔位及保留区域。审核前后用医生读取接口和 CadScene 重建场景，还原坐标后的 STL 均与正式文件逐字节相同。审核通过后，有限元环节读取同一成果。未向实际订单提交文件。

## 源码与回归

- 统一的顶部提示见 [CadToolAlert.tsx](../../src/cad/CadToolAlert.tsx)。投影、原图比例与联动逻辑见 [HollowCursor.ts](../../src/cad/HollowCursor.ts)、[hollowAspect.ts](../../src/cad/hollowAspect.ts) 与 [useHollowSizing.tsx](../../src/cad/useHollowSizing.tsx)。
- 面板及列表见 [HollowBatchPanel.tsx](../../src/cad/HollowBatchPanel.tsx)、[MedicalToolPanel.tsx](../../src/cad/MedicalToolPanel.tsx)、[MedicalPatternInput.tsx](../../src/cad/MedicalPatternInput.tsx) 与 [cad.css](../../src/cad/cad.css)。
- 几何、特征及工程回写见 [medicalGeometry.ts](../../src/cad/medicalGeometry.ts)、[hollowBatch.ts](../../src/cad/hollowBatch.ts)、[useMedicalGeometry.ts](../../src/cad/useMedicalGeometry.ts)、[CadWorkspace.tsx](../../src/cad/CadWorkspace.tsx) 与 [cadTree.ts](../../src/cad/cadTree.ts)。沿用既有 Worker，整批通过后才允许一次确认。旧孔保留历史配方的切削方式。
- 轮廓、遮罩与相机见 [CadScene.ts](../../src/cad/CadScene.ts)、[medicalSelection.ts](../../src/cad/medicalSelection.ts)、[viewCubeMotion.ts](../../src/professional/viewCubeMotion.ts) 与 [orbitViewCubeAdapter.ts](../../src/professional/orbitViewCubeAdapter.ts)。
- [批量内核测试](../../tests/cad-hollow-batch-20261214.test.mjs)涵盖重叠、越界、无交集、孤立碎片、复用图案、图片轮廓、单孔重算与无效结果回滚。[成果交付测试](../../tests/cad-batch-delivery-20261214.test.mjs)验证正式文件与审核场景。[方向测试](../../tests/view-cube-motion-20261214.test.mjs)验证三种查看器。
- [浏览器流程](../../tests/browser/cad-hollow-batch-20261214.mjs)和[方向操作](../../tests/browser/cad-cube-check-20261214.mjs)需要本地隔离 QA 环境。实测记录（`proof.json`）列出逐项结果。

## 本地验证结果

- 生产构建通过。Vite 保留 Manifold 的 Node 模块外置提示和部分包体偏大警告。
- CAD 和 ViewCube 共 121 项自动化测试通过。12 月 10 日的旧测试曾要求进入草图后禁用旋转。已按 12 月 11 日确定的三键规范更新测试，检查三个草图平面切换、标尺刷新与右键旋转，不修改草图产品逻辑。
- 手臂模型与 ViewCube 共 92 项浏览器检查通过。另通过 16 项回归检查（`alert-checks.json`），覆盖保存失败时的顶部提示与重试、单孔属性、不同窗口宽度、提交失败提示顺序及长名称。使用隔离浏览器模拟存储空间不足和提交服务失败。
- 相机切换时同步 OrbitControls 缓存的竖直方向。依赖版本升级后应复测从下视图切投影，回到前视图，再右键拖动的场景。

## 使用边界

- 未确认的列表仅在本次操作中保留。确认后只保存启用项。手动载入的本地参考模型在整页刷新后需要重新选择相同文件。
- 悬停时图案投影在壳体表面，单击后轮廓标示切削体在取点切平面的位置。实际孔口以布尔预览为准。深度不足可能只形成凹槽。上传图片沿用 64 × 64 的轮廓采样，细节受分辨率限制。会产生孤立碎片的图案需先调整轮廓。
- 现有 Worker 计算超时为 60 秒。超时会中止本次计算，可以减少启用项或简化轮廓后重试。
- 医生审核核验覆盖接口、场景网格和正式文件。未执行真实医生账号的线上操作或临床验证。
