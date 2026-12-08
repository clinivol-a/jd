# 12月8日审核界面三项修正

仅修改A方案的审核身份图标、消息气泡和MPR意见标记。此前确认的阶段卡片颜色、高度、间距没有改动；未部署线上。

## 医生图标

移除自绘人物与听诊器组合，沿用Lucide官方Stethoscope轮廓，经现有CliniVolIcon适配。保持16px、1.5px描边及次级文字色，仍仅对具有真实医生审核身份的记录显示。

后续叠笔修正：原图标的独立路径在半透明描边下产生接头叠深，现将相同轮廓合为单Path一次描边。Light/Dark放大像素检查确认四处接头透明度均与普通笔画一致；尺寸、颜色、位置保持不变，TypeScript检查通过。本次仅针对图标作补充验证，下述67项浏览器记录为此前三项修正时的验收。

[叠笔修正前后对照](doctor-stroke-comparison.png) · [Light/Dark像素检查](doctor-stroke-proof.json)

[图标效果](doctor-identity.png)

## 对话气泡

气泡按正文宽度收缩，短句不再铺满整行；长中文、连续英文和链接正常换行。姓名、角色、时间不拉宽气泡，真实账号头像和自己右侧、对方左侧的规则保留。

[医生端Light](doctor-light-1440.png) · [医生端Dark](doctor-dark-1366.png) · [设计师端Light](designer-light-1440.png)

## A/B标记联动

同一资源、序列、成果版本的标记全部保留。右侧选择意见高亮左侧对应标记，点击左侧标记选中右侧同ID意见。

切片层数只更新被选意见对应的轴，其他轴保留原层数。不同层标记显示虚线边缘和实际层数提示，点击恢复原始切片；投影重叠的标签错开并用引线连接原投影，保存的坐标不变。切片加载期间标记继续显示，旧层像素隐藏，等待所请求层的实际数据。

[A/B同时可见](designer-all-markers.png)

## 验证

- 本地生产构建通过；仅有既有的大包体积提示。
- 15项针对性测试通过：空间投影、不同切片保留标记、资源/序列隔离、重叠标签、审核协作及源影像平面。
- 67项浏览器检查通过，未捕获运行异常：医生/设计师、1366/1440宽度、Light/Dark、短句收缩、长内容换行、A/B双向选择与实际层数、修改其他轴后保留该轴层数、延迟加载期间标记保留和旧层像素隐藏。
- 浏览器验证使用隔离运行副本中的现有合成CT演示源及真实索引接口。测试聊天只写入隔离副本，未改写主运行订单和审核记录。

[浏览器检查记录](browser-evidence.json)

## 修改文件

| 范围 | 文件 |
|---|---|
| 标准身份图标 | `src/review/DoctorIdentityIcon.tsx`、`src/design-system/lucide.tsx` |
| 消息气泡、标记样式 | `src/review/review.css` |
| 切片标记与定位 | `src/reconstruction/SourceImagingViews.tsx`、`src/review/sliceMarkers.ts` |
| 针对性回归 | `tests/review-spatial-markers-20261208.test.mjs` |
| 规范同步 | `design-system/icons.md`、`design-system/component-rules.md` |
