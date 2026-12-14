# CAD整改截图索引｜2026-12-09

> 历史验收记录。文中以文件名标注的原始附件仅留存于本地。当前规则见[设计规范总目录](../../design-system/README.md)。

截图来自隔离QA；19张完整工作区截图已按最终源码重新采集。真实完整工作区与共享组件夹具分别列出；文件名、测试参数与选区数量不是固定产品数据。执行结论以[报告](REPORT.md)和JSON记录为准，截图不能单独证明算法精度或49项实模流程均通过。

## 真实完整工作区

对应`browser-evidence.json`的52项通过记录，使用手臂与头部STL、真实Three.js画布及WASM处理器。

| 截图 | 内容 |
|---|---|
| `shell-preview.png` / `shell-saved.png` | 手臂选区生成的实际壳体预览及确认后保存；取消、撤销/重做与源不变由JSON断言核验。 |
| `hole-preview.png` | 表面取点和法向填入后，圆柱布尔孔的实际预览。 |
| `label-preview.png` | 壳体上的真实图案布尔预览；厚度重算保孔与特征记录见JSON。 |
| `wall-check.png` | 实际壳体局部法向壁厚采样报告。 |
| `plate-path-preview.png` / `plate-body-preview.png` | 源表面取点路径与引用该路径生成的实际板体。 |
| `head-mirror-preview.png` | 头部全网格镜像预览；取消不写工程由JSON核验。 |
| `distance.png` / `angle.png` / `metrics.png` | 实际两点距离、三点角度及尺寸/面积/体积短面板，无重复折叠组。 |
| `analysis.png` | 当前实际网格拓扑检查。 |
| `display-menu.png` | 互斥着色与独立格网/标尺分组、纯文字菜单。 |

| 主题 | 1366×720 | 1440×1000 | 1920×1000 |
|---|---|---|---|
| Light | `distance-light-1366.png` | `distance-light-1440.png` | `distance-light-1920.png` |
| Dark | `distance-dark-1366.png` | `distance-dark-1440.png` | `distance-dark-1920.png` |

这些尺寸检查工具面板与固定底部的可访问性，不能扩大为移动端、所有GPU或全部工具的实模验收。

## 共享组件夹具

对应`panel-matrix-evidence.json`的107项通过：52种共享表单×两主题、两项图片错误反馈和无捕获错误。它们是真实共享React表单的隔离夹具，不会执行49项真实模型流程。

| 表单 | Light | Dark |
|---|---|---|
| 导向孔 | `panel-guide-hole-light.png` | `panel-guide-hole-dark.png` |
| 固定孔 | `panel-fixation-hole-light.png` | `panel-fixation-hole-dark.png` |
| 导向轴线 | `panel-guide-axis-light.png` | `panel-guide-axis-dark.png` |
| 躯干分区 | `panel-trunk-zone-light.png` | `panel-trunk-zone-dark.png` |
| 足弓区域 | `panel-arch-light.png` | `panel-arch-dark.png` |
| 偏移 | `panel-offset-light.png` | `panel-offset-dark.png` |
| 牙列分区 | `panel-dental-zone-light.png` | `panel-dental-zone-dark.png` |
| 曲面补全 | `panel-surface-repair-light.png` | `panel-surface-repair-dark.png` |
| 长面板图片校验错误 | `long-panel-error-light.png` | `long-panel-error-dark.png` |

## 执行记录与排错留档

`full-failure.png`与`full-failure.txt`是执行过程排错留档，不是最终通过截图。最终52项完整工作区记录已包含名称/材料/显隐使旧预览失效、延迟Worker竞争取消旧结果、骨面贴合保孔/标签后再厚度重算及撤销/重做。局部特征重放与不可变缓存另有几何单元测试。另有9项保护补测（`protection-evidence.json`）通过，覆盖清空确认、写失败/重试/移除保护、非法导入、正式工程字节隔离与原审核意见访问；不能用静态截图代替这些断言。历史目录中的被否决版面、报告及截图保持原日期和原结论。
