# 七项目工具菜单与能力矩阵｜最终版

A区为每套5个高频工具与一个平面次级菜单。B固定：撤销、重做、选区、测量、视图、显示、网格信息。选区仅在B提供，不在A重复。参数预览不代表生成可执行。

## 体外支具 · `PN-external-brace`

|A区高频名称|Tool ID|Icon语义|能力|
|---|---|---|---|
|支具成型|fit-body|贴合体|待接入，参数预览|
|厚度调整|thickness|加厚|待接入，参数预览|
|边缘修整|trim|边缘修整|待接入，参数预览|
|透气镂空|hollow|镂空|待接入，参数预览|
|固定结构|strap|固定带|待接入，参数预览|

次级：偏移、轮廓调整、图案标签、局部调整、贴合检查、壁厚检查。

## 手术导板 · `PN-surgical-guide`

|A区高频名称|Tool ID|Icon语义|能力|
|---|---|---|---|
|导板基体|fit-body|贴合体|待接入，参数预览|
|定位标记|marker|定位标记|待接入，参数预览|
|导向轴线|guide-axis|导向轴线|待接入，参数预览|
|导向孔|guide-hole|导向孔|待接入，参数预览|
|固定结构|guide-fixation|固定带|待接入，参数预览|

次级：边缘修整、方向参考、导向套、固定孔、孔位编辑、贴合检查、孔位检查、干涉检查。

## 颅颌面修补 · `PN-craniofacial-repair`

|A区高频名称|Tool ID|Icon语义|能力|
|---|---|---|---|
|缺损界定|defect-boundary|缺损边界|待接入，参数预览|
|镜像参考|mirror-reference|镜像|待接入，参数预览|
|曲面补全|surface-repair|曲面补全|待接入，参数预览|
|修补体生成|repair-body|贴合体|待接入，参数预览|
|固定孔|fixation-hole|固定孔|待接入，参数预览|

次级：轮廓调整、形态调整、厚度、边缘修整、轮廓吻合、干涉检查、壁厚检查。

## 接骨板设计 · `PN-bone-plate`

|A区高频名称|Tool ID|Icon语义|能力|
|---|---|---|---|
|板体路径|plate-path|板体路径|待接入，参数预览|
|板体生成|plate-body|板体成型|待接入，参数预览|
|骨面贴合|bone-fit|贴合检查|待接入，参数预览|
|螺钉孔|fixation-hole|固定孔|待接入，参数预览|
|孔轴调整|hole-axis|导向轴线|待接入，参数预览|

次级：轮廓调整、厚度、局部调整、孔位编辑、孔距检查、干涉检查、几何质量。

## 脊椎侧弯矫形 · `PN-scoliosis-correction`

|A区高频名称|Tool ID|Icon语义|能力|
|---|---|---|---|
|躯干分区|trunk-zone|躯干分区|待接入，参数预览|
|矫形区域|zone|定位标记|待接入，参数预览|
|矫形壳体|fit-body|贴合体|待接入，参数预览|
|开口镂空|opening|开口|待接入，参数预览|
|固定结构|strap|固定带|待接入，参数预览|

次级：轮廓调整、厚度、避让区域、镂空、边缘修整、贴合检查、壁厚检查、结构检查。

## 牙科正畸 · `PN-orthodontics`

|A区高频名称|Tool ID|Icon语义|能力|
|---|---|---|---|
|牙列分区|dental-zone|牙列分区|待接入，参数预览|
|边缘线|dental-edge|闭合轮廓|待接入，参数预览|
|矫治器成型|fit-body|贴合体|待接入，参数预览|
|边缘修整|trim|边缘修整|待接入，参数预览|
|附件区域|attachment|图案标签|待接入，参数预览|

次级：厚度、局部调整、避让区域、贴合检查、边缘检查、干涉检查。

## 鞋垫矫形 · `PN-orthotic-insole`

|A区高频名称|Tool ID|Icon语义|能力|
|---|---|---|---|
|足底轮廓|foot-outline|足底轮廓|待接入，参数预览|
|鞋垫成型|insole|鞋垫成型|待接入，参数预览|
|足弓支撑|arch|足弓|待接入，参数预览|
|后跟杯|heel|后跟|待接入，参数预览|
|局部调整|local-adjust|形态调整|待接入，参数预览|

次级：厚度、偏移、局部抬高、局部减薄、壁厚检查、表面质量、边缘检查。

## 共用能力明细

|Tool ID|名称|能力状态|目标|参数|
|---|---|---|---|---|
|view|视图|已接入|any|-|
|measure|基础测量|已接入|any|-|
|mesh-info|网格检查|已接入|any|-|
|brush|涂选|网格选区原型|source|笔刷直径 / mm|
|lasso|套索|网格选区原型|source|-|
|contour|闭合轮廓|网格选区原型|source|-|
|clear-region|清空选区|网格选区原型|region|-|
|fit-body|生成贴合体|待接入|region|名称、偏移 / mm、厚度 / mm|
|offset|偏移|待接入|design|偏移 / mm|
|thickness|厚度|待接入|design|厚度 / mm|
|adjust-contour|轮廓调整|待接入|region|目标轮廓|
|hollow|镂空|待接入|design|图案资产、长度 / mm、宽度 / mm、旋转 / °|
|label|图案标签|待接入|design|名称、图案资产、长度 / mm、宽度 / mm、旋转 / °、浮雕高度 / mm、浮雕方向|
|strap|固定带位置|待接入|design|位置与设计要求、固定带宽度 / mm|
|trim|边缘修整|待接入|design|目标边界、修整半径 / mm|
|fit-check|贴合检查|待接入|design|设计要求中的允许偏差 / mm|
|wall-check|壁厚检查|待接入|design|设计要求中的最小壁厚 / mm|
|marker|定位标记|待接入|source|标记名称、表面位置|
|direction|方向参考|待接入|source|方向依据|
|guide-axis|导向轴线|待接入|source|轴线起点、轴线方向|
|guide-hole|导向孔|待接入|design|孔径 / mm、深度 / mm、导向轴线|
|guide-sleeve|导向套|待接入|design|外径 / mm、内径 / mm、高度 / mm、导向轴线|
|fixation-hole|固定孔|待接入|design|孔径 / mm、固定孔位置、孔轴方向|
|hole-check|孔位检查|待接入|design|定位依据|
|interference|干涉检查|待接入|design|对照对象、设计要求中的间隙 / mm|
|defect-boundary|缺损边界|待接入|source|缺损边界|
|mirror-reference|镜像参考|待接入|source|经确认的对称参考面|
|surface-repair|曲面补全|待接入|source|缺损边界、形态参考|
|shape-adjust|形态调整|待接入|design|调整区域、形态要求|
|repair-body|生成修补体|待接入|region|名称、厚度 / mm、补全曲面|
|outline-check|轮廓吻合|待接入|design|对照轮廓、设计要求中的允许偏差 / mm|
|plate-path|板体路径|待接入|source|骨面路径|
|plate-body|生成板体|待接入|region|名称、板宽 / mm、厚度 / mm、板体路径|
|bone-fit|骨面贴合|待接入|design|骨骼参考对象、贴合偏移 / mm|
|local-adjust|局部调整|待接入|design|调整区域、调整量 / mm|
|hole-edit|孔位编辑|待接入|design|目标孔、目标位置|
|hole-axis|孔轴方向|待接入|design|目标孔、孔轴方向|
|hole-spacing|孔距检查|待接入|design|设计要求中的最小孔距 / mm|
|quality|几何质量|待接入|design|几何质量要求|
|zone|分区标记|待接入|source|分区名称、设计要求表达|
|avoidance|避让区域|待接入|design|避让区域、避让量 / mm|
|opening|开口|待接入|design|开口边界、开口宽度 / mm|
|structure-check|结构检查|待接入|design|结构要求|
|dental-edge|边缘线|待接入|source|牙套边缘线|
|attachment|附件位置|待接入|design|附件名称、附件位置、附件设计要求|
|edge-check|边缘检查|待接入|design|边缘要求|
|insole|生成鞋垫|待接入|region|名称、厚度 / mm、贴合偏移 / mm|
|arch|足弓区域|待接入|design|足弓区域、设计要求中的调整高度 / mm|
|heel|后跟支撑|待接入|design|后跟区域、设计要求中的支撑高度 / mm|
|raise|局部抬高|待接入|design|局部区域、抬高量 / mm|
|thin|局部减薄|待接入|design|局部区域、减薄量 / mm|
|surface-quality|表面质量|待接入|design|表面要求|
|guide-fixation|固定结构|待接入|design|固位孔、固定点或连接结构、固定位置|
|trunk-zone|躯干分区|待接入|source|分区名称、躯干区域|
|dental-zone|牙列分区|待接入|source|分区名称、牙列区域|
|foot-outline|足底轮廓|待接入|region|轮廓名称、足底选区|

共同图标24×24画板、1.5px线宽，实际20px。普通Hover中性灰、持续Active品牌色、Disabled正式语义Token。未接入的工具无虚假Loading或成功状态；真正执行时的异步协议见GEOMETRY_INTEGRATION.md。测量仅现有尺寸/面积/体积；距离与角度、格网禁用且标注待接入。
