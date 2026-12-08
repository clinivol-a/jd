# 组长阶段卡片高度修正

2026-12-08。按用户提供的五张三行/四行参考，以及当前管理员、销售、设计师和医生标准卡片实测恢复。

## 更正此前结论

此前“高度未变”的检查仅比较上一版，它本身已经包含额外间距，因此不能证明与原有标准一致。本轮改用现有标准卡片作为基准，并保留修改前CSS快照重新测量。

## 根因与修正

初次专业配色实现给flex卡片增加12px gap，和原有段落12px margin叠加；同时将按钮区公共16px padding覆盖成0。这两项令三行和四行卡片都偏高。

本次移除颜色规则中的height/min-height/gap/display/flex-direction覆盖，以及动作区的padding-top:0等覆盖，直接继承原有project-stage与project-stage-actions规则。不修改全局组件、字体、按钮、内边距、水平布局和已通过的颜色/标签，也不写固定卡片高度。

| 内容（说明单行） | 偏高版本 | 修正后 | 现有标准 |
|---|---:|---:|---:|
| 三行，无操作 | 158px | 134px | 管理员/销售：134px |
| 四行，有32px按钮 | 202px | 182px | 设计师/医生：182px |
| 标题到负责人 | 24px | 12px | 12px |
| 负责人到说明 | 24px | 12px | 12px |
| 说明到按钮 | 12px | 16px | 16px |

卡片内边距继续20px、卡片之间16px，原字体行高与圆角不改。同排有按钮时继续等高；说明自然换行时允许内容撑高，不裁切正文、不增加空按钮占位。

## 三行效果（1366px窗口）

![三行修正后](screens/after-three-light-1366.png)

## 四行效果（1366px窗口）

![四行修正后](screens/after-four-two-light-1366.png)

## 同一订单前后对比

| 场景 | 修改前 | 修正后 |
|---|---|---|
| 三行Light | [截图](screens/before-three-light-1366.png) | [截图](screens/after-three-light-1366.png) |
| 四行Light | [截图](screens/before-four-two-light-1366.png) | [截图](screens/after-four-two-light-1366.png) |
| 三行Dark | [截图](screens/before-three-dark-1366.png) | [截图](screens/after-three-dark-1366.png) |
| 四行Dark | [截图](screens/before-four-two-dark-1366.png) | [截图](screens/after-four-two-dark-1366.png) |
| 四阶段同排Light | [截图](screens/before-four-light-1440.png) | [截图](screens/after-four-light-1440.png) |
| 四阶段同排Dark | [截图](screens/before-four-dark-1440.png) | [截图](screens/after-four-dark-1440.png) |

## 验证

28项浏览器检查通过：1366/1440、Light/Dark、两/四阶段，以及待受理、退回、进行中、完成、取消真实订单。逐卡核对134/182px、12/12/16px、20px内边距及32px按钮，已通过的背景、文字、描边、标签、原文与按钮均保留。其他四端计算样式、高度和文案完全一致。检查前等待TDesign主题过渡结束，避免采样中间动画色值。

构建通过；保留项目已有Vite体积提示。本轮业务源码仅修改src/leader/leader.css，规范同步到design-system/component-rules.md；没有修改业务接口或当前运行库的订单/任务。

[前后Diff](changes.patch) · [修正前实测](before.json) · [修正后实测](after.json) · [浏览器检查](after.log) · [构建](build.log)

本机预览：http://127.0.0.1:5278/ 。没有线上部署。
