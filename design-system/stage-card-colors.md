# 全角色设计阶段卡片配色（已确认）

2026-12-08：用户确认组长端配色后，授权同步全部角色。运行规则统一在 `src/design-system/stageCards.css`，仅对具有 `data-design-stage` 的 `.project-stage` 生效。

| 专业 | 浅底 | 标题与既有专业Icon |
|---|---|---|
| 三维重建 | `--cv-stage-cyan-light` | `--cv-stage-cyan` |
| CAD设计 | `--cv-stage-purple-light` | `--cv-stage-purple` |
| 有限元分析 | `--cv-stage-yellow-light` | `--cv-stage-yellow` |
| 3D打印 | `--cv-stage-pink-light` | `--cv-stage-pink` |

卡片1px描边使用 `color-mix(in srgb, 专业文字Token 16%, 专业浅底Token)`。Light/Dark读取相同Token名称的各主题定义；不复制HEX、不新增固定颜色、阴影或渐变。

## 右上状态Tag

- 中性状态背景、文字、描边分别使用 `--cv-bg-color-component`、`--cv-text-color-primary`、`--cv-component-border`。
- 进行中沿用独立Info语义，待审核用Warning，审核退回用Danger，已完成/审核通过用Success；沿用现有业务文案及状态映射。
- 非中性Tag描边使用自身TDesign语义文字色16%与自身语义浅底混合；状态色独立于专业色。
- 规则支持医生端的Tag外包容器，只作用于阶段标题区，不改变成果明细中的其他状态组件。

## 覆盖范围与边界

销售订单详情、设计师项目详情、医生病例阶段、组长订单详情、管理员/超级管理员订单详情与数据资产专业成果卡共用同一配色。管理员授权身份继续复用同一页面，不维护单独色表。

本轮只同步颜色。各端已有编号标题、专业Icon、负责人、说明、真实按钮、禁用状态和权限不变；不为配色把其他角色的编号标题替换成Icon，不把多字段成果卡改成三行卡。

颜色样式禁止包含高度、内外边距、gap、display、行高、字号或布局属性。尺寸执行[三行/四行卡片规范](stage-card-dimensions.md)，本轮不得借配色修复或重排各角色既有布局。
