# 组长设计阶段卡片 Token 修订

2026-12-08；仅本地A方案。

## 完成结果

- 四种专业浅底与标题/Icon继续直接引用既有`--cv-stage-*-light`及`--cv-stage-*`，Light/Dark使用相同名称自动读取主题定义。
- 描边改为`color-mix(in srgb, var(--leader-stage-ink) 16%, var(--leader-stage-bg))`。保留既有1px宽度及`--cv-card-radius`，没有新增颜色常量、阴影或渐变。
- 中性状态Tag背景、文字、描边分别引用`--cv-bg-color-component`、`--cv-text-color-primary`、`--cv-component-border`，灰色清晰可见；原状态文案、进行中、Warning、Danger、Success语义不改。
- 专业Icon与字体、间距、卡片结构、负责人、第三行说明、按需第四行按钮均保留。没有修改业务逻辑或共享组件。

## 四阶段完整效果（1440px窗口）

Light：

![四阶段Light](screens/four-light-1440.png)

Dark：

![四阶段Dark](screens/four-dark-1440.png)

## 两阶段、业务状态与操作

| 实际场景 | Light | Dark |
|---|---|---|
| 两阶段布局 | [截图](screens/two-light-1440.png) | [截图](screens/two-dark-1440.png) |
| 待受理 | [截图](screens/unaccepted-light-1440.png) | [截图](screens/unaccepted-dark-1440.png) |
| 待审核 | [截图](screens/reviewing-light-1440.png) | [截图](screens/reviewing-dark-1440.png) |
| 进行中及未开始、第四行调整分配 | [截图](screens/four-light-1440.png) | [截图](screens/four-dark-1440.png) |
| 已完成 | [截图](screens/completed-light-1440.png) | [截图](screens/completed-dark-1440.png) |
| 审核退回 | [截图](screens/returned-light-1440.png) | [截图](screens/returned-dark-1440.png) |

以上截图读取隔离副本的实际订单/任务状态，没有为截图改造状态或新增按钮。

## Token与范围验证

- 浏览器逐卡校验正式Token解析结果：专业底色、标题与Icon同色、16%混合描边、1px宽度、中性Tag三项语义色全部吻合。
- CSS新增/修改均限定在`.leader-stage-trial .leader-trial-stage`；没有全局覆盖Tag或其他角色阶段卡。
- 对比修改前后销售、设计师、管理员、医生四端阶段卡的Light/Dark计算样式和文案，8组逐项完全一致。验证属性包含背景、文字、描边、圆角、字体和内边距。
- 源文件哈希检查确认：业务代码仅`src/leader/leader.css`改变；`LeaderOrderDetail.tsx`、共享DesignStageIcon、状态组件、tokens.css与其他角色文件均未修改。另将`design-system/component-rules.md`的组长卡片旧条款直接修订为当前规则。
- 本轮共75项浏览器检查通过，无未捕获浏览器错误；[构建通过](build.log)，保留项目已有的大包体积提示。未运行无关业务回归测试。

[浏览器检查记录](verification.log) · [实际Token计算结果](computed-tokens.json) · [其他角色修改前样式](other-roles-before.json) · [CSS差异](leader-css.patch)

本地预览：http://127.0.0.1:5278/ 。未执行线上部署，卡片样式未扩展到其他角色。
