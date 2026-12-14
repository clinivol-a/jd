# 当前CAD工具能力表

最新用户规则：A214px、B278px、相邻16px，共用20px高分隔线。手动STL为本地测试，不修改正式业务。

## B区通用能力

|入口|当前能力|
|---|---|
|撤销/重做|选区、测量取点、已有工程历史按上下文执行|
|选区|真实涂选、质心套索、折线轮廓闭合/调整/Delete、清空|
|测量|真实两点空间距离、三点角度、包围盒/面积/体积|
|视图|适配、重置、标准视角、正交/透视|
|显示|平滑、实际三角网、真实格网、标尺、半透明及显隐|
|网格信息|实际面数/尺寸等，非制造验收|

## 体外支具

A区主入口：支具成型、厚度调整、边缘修整、透气镂空、固定结构。专项生成仍待真实算法；只在合适上下文开放参数预览。

## 手术导板

A区主入口：导板基体、定位标记、导向轴线、导向孔、固定结构。专项生成仍待真实算法；只在合适上下文开放参数预览。

## 颅颌面修补

A区主入口：缺损界定、镜像参考、曲面补全、修补体生成、固定孔。专项生成仍待真实算法；只在合适上下文开放参数预览。

## 接骨板设计

A区主入口：板体路径、板体生成、骨面贴合、螺钉孔、孔轴调整。专项生成仍待真实算法；只在合适上下文开放参数预览。

## 脊椎侧弯矫形

A区主入口：躯干分区、矫形区域、矫形壳体、开口镂空、固定结构。专项生成仍待真实算法；只在合适上下文开放参数预览。

## 牙科正畸

A区主入口：牙列分区、边缘线、矫治器成型、边缘修整、附件区域。专项生成仍待真实算法；只在合适上下文开放参数预览。

## 鞋垫矫形

A区主入口：足底轮廓、鞋垫成型、足弓支撑、后跟杯、局部调整。专项生成仍待真实算法；只在合适上下文开放参数预览。

## 配置明细

|Tool ID|名称|能力|上下文|
|---|---|---|---|
|view|视图|已接入|any|
|distance|两点距离|已接入|any|
|angle|三点角度|已接入|any|
|measure|基础测量|已接入|any|
|mesh-info|网格检查|已接入|any|
|brush|涂选|选区原型|source|
|lasso|套索|选区原型|source|
|contour|闭合轮廓|选区原型|source|
|clear-region|清空选区|选区原型|region|
|fit-body|生成贴合体|待接入|region|
|offset|偏移|待接入|design|
|thickness|厚度|待接入|design|
|adjust-contour|轮廓调整|待接入|region|
|hollow|镂空|待接入|design|
|label|图案标签|待接入|design|
|strap|固定带位置|待接入|design|
|trim|边缘修整|待接入|design|
|fit-check|贴合检查|待接入|design|
|wall-check|壁厚检查|待接入|design|
|marker|定位标记|待接入|source|
|direction|方向参考|待接入|source|
|guide-axis|导向轴线|待接入|source|
|guide-hole|导向孔|待接入|design|
|guide-sleeve|导向套|待接入|design|
|fixation-hole|固定孔|待接入|design|
|hole-check|孔位检查|待接入|design|
|interference|干涉检查|待接入|design|
|defect-boundary|缺损边界|待接入|source|
|mirror-reference|镜像参考|待接入|source|
|surface-repair|曲面补全|待接入|source|
|shape-adjust|形态调整|待接入|design|
|repair-body|生成修补体|待接入|region|
|outline-check|轮廓吻合|待接入|design|
|plate-path|板体路径|待接入|source|
|plate-body|生成板体|待接入|region|
|bone-fit|骨面贴合|待接入|design|
|local-adjust|局部调整|待接入|design|
|hole-edit|孔位编辑|待接入|design|
|hole-axis|孔轴方向|待接入|design|
|hole-spacing|孔距检查|待接入|design|
|quality|几何质量|待接入|design|
|zone|分区标记|待接入|source|
|avoidance|避让区域|待接入|design|
|opening|开口|待接入|design|
|structure-check|结构检查|待接入|design|
|dental-edge|边缘线|待接入|source|
|attachment|附件位置|待接入|design|
|edge-check|边缘检查|待接入|design|
|insole|生成鞋垫|待接入|region|
|arch|足弓区域|待接入|design|
|heel|后跟支撑|待接入|design|
|raise|局部抬高|待接入|design|
|thin|局部减薄|待接入|design|
|surface-quality|表面质量|待接入|design|
|guide-fixation|固定结构|待接入|design|
|trunk-zone|躯干分区|待接入|source|
|dental-zone|牙列分区|待接入|source|
|foot-outline|足底轮廓|待接入|region|
