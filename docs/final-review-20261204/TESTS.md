# 本轮回归与浏览器验证

|项目|结果|证据|
|---|---|---|
|TypeScript + Vite|通过，仅既有大分块体积提示|[build-current.log](evidence/build-current.log)|
|全部单元/服务端/HTTP/文件/影像测试|488/488通过，0失败、0跳过|[完整日志](evidence/full-tests-current.log)|
|新单完整流转|通过|[27步记录](WORKFLOW.md)、[原始证据](evidence/workflow-proof.json)|
|重建真实三点/定位/聊天/标记/重提/复核|通过，主库语义未改变，无未捕获脚本错误|[证据](evidence/spatial-proof.json)|
|CAD零空间文字及真实空间反馈|通过，关闭快照恢复原工程；503失败输入与状态保留|[证据](evidence/cad-review-proof.json)|
|五端Light/Dark×三宽度×三页面|90页通过|[矩阵](evidence/visual-matrix.json)|
|CAD专业定位Light/Dark×三宽度|6种组合通过|[专业截图](cad-review/screenshots)|
|新增5份待审核访问与指派|合格医生真实HTTP读到正确文件，均可审核；没有创建审核决定|[证据](evidence/pending-reviewers-verified.json)|
|独立演示地址|五端真实访问验证通过；主库账号及业务不变|[证据](evidence/isolated-preview-checks.json)|

执行命令：`pnpm run build`；`node --test tests/*.test.mjs`。Node24运行，医学影像使用当前项目Python虚拟环境。浏览器使用Playwright Chromium，复用主前端并路由到隔离API，不访问线上。

基线474项中的34个失败已逐一处理。两项TS模块加载失败原来未执行其内部用例，修复加载后完整统计为488项。旧全仓源码冻结用例保留当前未授权变更的品牌Tokens/基础组件约束，不再把本轮明确授权的专业审核修复判成越界。旧管理员接管批量Seed测试改为验证此路径被拒绝、原数据与文件不变；真实跨角色流程由当前HTTP用例覆盖。

必填专项覆盖：空文字/空定位、空文字/3定位、空格换行、有效文字/0定位、有效文字/多定位、设计师读取、重提保留历史、通过备注可空。权限、重复/过期审核、幂等、并发冲突、缺失/损坏文件、无权文件、会话锁定/退出、解析失败由对应测试保留实际拒绝断言。没有为过测试放宽现行门禁。
