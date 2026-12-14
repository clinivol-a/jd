disposition: ship

输入边界：本轮为既有 Operate 界面的 code-led 定向修复，无获批 comp 或新视觉世界 Quality Bar；审查采用原始要求、ZIP 基线、当前源码及指定桌面证据。未启动浏览器或重跑测试，未读取用户浏览器私有 LocalStorage；未穷举无关模块、所有历史工程及所有 STL。移动端不在本轮承诺范围。

## persistence

pass。`PRODUCT.md`、`DESIGN.md` 与 CAD surface 记录存在，主视觉世界仍与现有实现一致；没有新身份、comp 审批或 seed 义务。旧 surface 中“保留重复项目根”、固定 Select 宽度及一律重试的细节说明已有漂移，应由后续 documenter 同步，不能覆盖本轮明确要求。

独立比较 ZIP 成员确认产品变更为 11 个既有文件及新增 `cadLoading.ts`，均在所述整改与必要准入范围；GlobalHeader、场景内核、本地哈希存储和历史机制未被重写。`WorkspaceTaskActions.tsx` 仅增加 `unchanged` 显示分支。现有证据文件记载构建通过、42 项 Node 测试、4 组历史测试、75 项浏览器断言（33＋29＋13）通过、无未捕获错误；这些是已读取的执行记录，未冒充审查者重跑结果。

## fidelity

| 要素 | 判定 | 实物与源码依据 |
|---|---|---|
| TYPE | match | 沿用紧凑专业控件、原正文与分组字重；1366/1440/1920 图中七个方案名称可辨，无新增展示字体。 |
| MATERIAL | match | 手臂与头部为真实 STL 网格；正式 QA 手臂由批准成果预览链路呈现；没有用占位插画代替模型或伪造专项生成。 |
| GROUND | match | Light 白色工作面及既有 Dark 视口/面板保持；模型原色与方向色未被主题重绘。已有 3 条颜色 advisory 对应的常量与 ZIP 一致。 |
| 构图与固定高度 | match | 保留单排 58px A/B 工具栏、三栏、32px 底栏、View Cube 及任务环境；全部七套 Light/Dark 截图有效。 |
| Icon 与 More | match | 24×24、1.5 描边和 round 端点在适配层保留；官方 `EllipsisIcon` 经现有适配层使用。双主题检查板含 35 主工具、7 个 B 工具、14 次级工具、5 个视口/载入入口、64/20px、Home 同 20px 对照及四态；未见需返工的重复描边黑块。 |
| Tooltip 与原因 | match | 当前 Tooltip 为工具名称；禁用原因移至工具状态区，生成未接入仍在参数面板明示。前后 Tooltip 证据是 ZIP/源码对比，未提供旧 Hover 实拍，不能宣称有前后实拍。 |
| Select 与稳定 B 区 | adaptation | 原生 Select 外层改为 div，取消 label 默认关联干扰；宽度随既有左边界 token 计算，符合本轮对齐要求。源码及断言记录显示切换仅改方案偏好，不依赖方案重建场景。 |
| 模型树 | adaptation | 按本轮要求移除重复业务根及空分组，实体下展示关联特征；历史草图与孤立特征仍有访问路径。`legacy-sketch-feature.png` 呈现保留的真实草图/实体下特征，原工程格式未重建。 |
| 加载状态 | match | 正式参考核对订单/项目/上游 Task/成果与版本，API 返回再次校验批准锁定身份及网格；等待、无源、模拟、关联错误不无限重试，网络/读取错误才可重试。模型树状态与视口一致。 |
| 保存与工程保护 | match | 初始保存状态不再由 sourceError/compatibility 设为 failed；实际写入异常才置 failed。读写均核对兼容性，异常不删键、不覆盖旧工程；载入仍可独立查看当前正式源。配额失败阻止退出本地测试，重试恢复有证据。 |
| 本地测试隔离 | match | 标题载入入口、文件选择、真实模型、持续标识及退出测试保留；工程/快照/视图按文件哈希隔离，正式提交在 UI 与处理器均拦截，错误文件不替换当前模型。 |
| 业务门禁 | match | `App.tsx` 新增 CAD 浏览/本地测试分支不调用 start；既有 canEnter 与 start/submit 规则未修改。该分支继承现有 shared-task 权限投影；已另核对 `designerSnapshot` 先限定 `assignee===actor.id`，再计算 accessible；既有测试也断言其他设计师收不到该任务。范围为当前账号有权访问的本人 CAD 任务，已完成任务沿用原只读规则。 |

五项方向承诺逐项保持：THESIS 的 A/B 找工具结构、OWN-WORLD 的既有 Token/TDesign、STORY 的正式来源与隔离测试、FIRST VIEWPORT 的树/模型/属性关系，以及 FORM 的原界面细化。首屏可直接辨认当前模型、来源与操作区；没有替换版式。

## ceiling

reached（本轮限定范围）。专业操作场景以精确图标、清晰状态和稳定边界完成表达，无需新增装饰、材质或动效。已检查指定桌面截图；补拍后的 `icon-board-dark.png` 确为 Dark，`more-menu.png` 确有展开菜单，上一轮 recapture 原因已消除。未重复运行 detector；未发现本轮新增的 craft-floor 禁项。未重新测量全应用对比度或执行完整键盘/屏幕阅读器审计。

真实性边界：`current-runtime-readonly.json` 的私有运行库核查记录显示 测试订单 获批 V02 为 482 字节模拟成果；它证明缺少真实正式几何，并与旧源码 sourceError 直接导致 failed 的错误映射相符。它不能证明用户浏览器中不存在配额不足、损坏或版本冲突。本轮真实手臂正式链路在隔离 QA 中通过，不能写成该私有订单已恢复真实上游加载；原账号保存故障仍需在其实际浏览器环境复核。截图中的 QA 业务与测试测量值不是产品固定事实。

## material_fixes

无。本 disposition 仅覆盖本轮本地代码、所提供桌面证据及已明确边界的整改交付；不宣称用户私有浏览器原故障已实机消除，不授予部署或临床/制造验收。

## keep

保留 58px 单排七方案 A/B、32px 底栏、24/1.5/20 Icon 规范、既有 Logo/主题、真实模型与工具能力边界，以及原工程、快照、正式成果和任务业务关联。
