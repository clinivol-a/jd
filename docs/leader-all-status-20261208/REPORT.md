# 组长端全部订单状态的阶段卡片

2026-12-08；仅本地 A 方案组长端。

已统一待审核、审核退回、处理中、已完成、已取消五种订单状态下的设计阶段卡片。所有订单入口复用同一LeaderOrderDetail组件，因此专业底色、标题及Icon、16%混色细描边使用已确认的同一套Token。

## 当时检查基线的更正

当时逐卡检查仅比较了上一版；该版本已包含叠加的flex gap，因此“未变”不能证明与原有三行/四行标准一致。用户提供例图后已修正：三行158px恢复134px，四行202px恢复182px。以[卡片高度修正及实测](../leader-height-20261208/REPORT.md)为准；本报告的旧截图和日志保留为当时记录。

唯一显示修正：已取消订单的右上角标签由错误的“待受理”改为“已取消”，说明改为“订单已取消”；不写回订单/任务状态，也不改分配、受理和审核逻辑。

## 各状态效果

| 订单状态 | Light | Dark |
|---|---|---|
| 待审核（阶段待受理） | [截图](screens/pending-light.png) | [截图](screens/pending-dark.png) |
| 审核退回 | [截图](screens/returned-light.png) | [截图](screens/returned-dark.png) |
| 处理中（四阶段及实际操作） | [截图](screens/processing-light.png) | [截图](screens/processing-dark.png) |
| 已完成 | [截图](screens/completed-light.png) | [截图](screens/completed-dark.png) |
| 已取消 | [截图](screens/cancelled-light.png) | [截图](screens/cancelled-dark.png) |
| 处理中（两阶段布局） | [截图](screens/processing-two-light.png) | [截图](screens/processing-two-dark.png) |
| 专业成果待审核标签 | [截图](screens/task-reviewing-light.png) | [截图](screens/task-reviewing-dark.png) |

### 待审核

![待审核](screens/pending-light.png)

### 审核退回

![审核退回](screens/returned-light.png)

### 处理中

![处理中](screens/processing-light.png)

### 已完成

![已完成](screens/completed-light.png)

### 已取消

![已取消](screens/cancelled-light.png)

## 右上角标签

- 中性状态继续用cv-bg-color-component / cv-text-color-primary / cv-component-border，保留原文案。
- 进行中保留既有Info蓝；待审核Warning、审核退回Danger、已完成Success的原文字色及浅底不变。
- 新增的仅是上述四种语义标签的描边颜色：以对应TDesign语义文字色16%与自身语义浅底混合；仍为原1px边框，不改变标签尺寸。
- 标签配色独立于专业卡片的青/紫/黄/粉色；没有新增固定HEX、灰阶常量、阴影或渐变。

## 验证与范围

- 29项核心浏览器检查通过，覆盖五种真实订单状态、两/四阶段、Light/Dark、Token颜色和描边、完整内容与实际按钮、修改前后尺寸和间距。
- 补充实际“待审核”专业标签检查，以及销售/设计师/管理员/医生四端Light/Dark卡片计算样式和文案对比均通过，其他角色视觉未变。[标签与范围检查](tag-check.log)
- 构建通过，无未捕获浏览器错误；保留原有Vite大包体积提示。没有执行无关的全量业务测试。
- 业务源码仅修改`src/leader/leader.css`与`src/leader/LeaderOrderDetail.tsx`；同步修订`design-system/component-rules.md`中的相应规则，未改全局Token或共享状态组件。
- 截图来自隔离运行副本的已有订单，未为截图修改业务状态。未线上部署。

[CSS/组件差异](changes.patch) · [检查记录](after.log) · [前后尺寸](layout-before.json) · [检查后结果](evidence.json) · [构建记录](build.log)

本机预览：http://127.0.0.1:5278/ 。
