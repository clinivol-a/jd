# 全角色设计阶段卡片配色同步

组长确认的四专业浅底、标题/Icon色、柔和描边及右上状态Tag样式已同步到全部角色。共用 `src/design-system/stageCards.css`，各角色通过 `data-design-stage` 指定实际专业；组长也使用同一规则，已确认的视觉效果保持一致。

## 各角色效果

| 卡片入口 | Light | Dark |
|---|---|---|
| 组长订单详情 | [截图](screens/after-leader-completed-light.png) | [截图](screens/after-leader-completed-dark.png) |
| 销售订单详情 | [截图](screens/after-sales-completed-light.png) | [截图](screens/after-sales-completed-dark.png) |
| 设计师：三维重建/CAD | [截图](screens/after-designer-2-stages-light.png) | [截图](screens/after-designer-2-stages-dark.png) |
| 设计师：有限元/3D打印 | [截图](screens/designer-fea-print-light.png) | [截图](screens/designer-fea-print-dark.png) |
| 医生病例阶段 | [截图](screens/after-doctor-4-stages-light.png) | [截图](screens/after-doctor-4-stages-dark.png) |
| 管理员/超级管理员订单详情 | [截图](screens/after-admin-completed-light.png) | [截图](screens/after-admin-completed-dark.png) |
| 管理员数据资产专业成果 | [截图](screens/after-admin-results-completed-light.png) | [截图](screens/after-admin-results-completed-dark.png) |

管理员和超级管理员复用同一订单/成果组件及样式；浏览器使用具备权限的超级管理员账号验证这些入口。

## 配色检查

- 四专业直接引用现有 `--cv-stage-*-light` / `--cv-stage-*`，描边按专业文字色16%与专业浅底混合。
- 中性Tag背景、文字、描边使用正式CV语义Token；进行中、待审核、审核退回、已完成继续使用原Info/Warning/Danger/Success语义及各自柔和描边。保留所有状态文案。
- 覆盖待审核、审核退回、处理中、已完成、已取消五类订单；额外验证实际待审核任务的Warning Tag：[Light](screens/pending-review-light.png)、[Dark](screens/pending-review-dark.png)。
- 共享CSS只有Token别名及颜色声明，没有新增HEX/RGB常量、尺寸、布局、字号、阴影或渐变。

## 高度与间距检查

修改前保存基线，修改后逐项对比卡片及子元素的矩形、内外边距、gap、字号/行高、按钮尺寸与禁用状态，以及原始文案。全部相同，组长原有颜色也与基线一致。

| 当前实测样本 | 修改前 | 修改后 |
|---|---|---|
| 组长三行/四行 | 134 / 182px | 134 / 182px |
| 销售与管理员订单三行 | 134px | 134px |
| 设计师带操作 | 182px | 182px |
| 医生现有阶段卡 | 150 / 182px | 150 / 182px |
| 管理员多字段成果卡 | 370 / 411.375px | 370 / 411.375px |

医生150px样本含原有空动作容器，本轮纯配色没有改变其结构，也不把150px新增为尺寸标准。数据资产成果卡包含多个成果字段，不能按三行/四行说明卡强行压缩。

## 验证与范围

- 构建通过，只有既有的大包体积提示。
- 26个实际页面场景，1366/1440宽度、Light/Dark共104组前后实测；108项浏览器检查通过，无未捕获异常。
- 两阶段、四专业、真实按钮、只读与禁用状态均保留；测试在隔离运行副本进行，未修改主运行订单/账号数据，未部署线上。
- 本轮未改变原有编号标题或新增专业Icon；已有Icon随标题继承对应专业色。

[浏览器实测记录](evidence.json) · [正式配色规范](../../design-system/stage-card-colors.md) · [锁定尺寸规范](../../design-system/stage-card-dimensions.md)

运行修改涉及 `main.tsx`、共享 `stageCards.css`、六处阶段卡渲染及组长旧配色规则；其余变化仅为规范同步。
