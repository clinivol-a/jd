# 设计师Tab及悬停提示项目编号修正

顶部任务Tab正文和Hover提示现在统一显示“项目编号 · 项目名称”。共享业务使用实际 `businessNo`，历史演示使用原 `orderNo`，不再把内部TASK UUID当作显示编号。

缺少正式编号的共享业务显示缺省符号；Tab主键、切换及关闭仍使用原任务ID。关闭按钮的可访问名称使用同一可读标签，Header样式和布局未修改。

![项目编号悬停提示](project-number-hover.png)

通过实际项目卡片打开两项任务验证：Tab正文与Tooltip均使用对应项目编号和名称，切换仍进入原任务ID，关闭非当前任务仅移除该标签。构建及12项浏览器检查通过，其中包含共享阶段卡的实际待审核Tag检查。测试在隔离副本进行，未部署线上。

[浏览器检查记录](evidence.json)

修改文件：`src/App.tsx` 的 `GlobalHeader` 标签文案及关闭按钮可访问名称；规则同步到 `design-system/component-rules.md`。
