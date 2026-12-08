# 本地验收结果

验收日期：2026-12-02。只使用隔离合成资料。本机运行入口为 http://127.0.0.1:5278/，不是公开分享地址。

| 验证范围 | 结果 | 证据 |
| --- | --- | --- |
| 医生授权、精确版本审核、认证/会话、分配状态兼容、四阶段 HTTP 业务链 | 44项通过 | [final-tests.tap](evidence/final-tests.tap) |
| 原影像索引/平面流、重建源数据、组长整单分配及统一通知 | 17项通过 | [imaging-regressions.tap](evidence/imaging-regressions.tap) |
| 医生数据准备、旧账号及业务保留、不同哈希重提、重复初始化及重启 | 1项通过 | [demo-seed.tap](evidence/demo-seed.tap) |
| TypeScript | `node node_modules/typescript/bin/tsc -b` 通过 | 编译退出码0 |
| Vite生产构建（本地） | `node node_modules/vite/bin/vite.js build` 通过 | [build.log](evidence/build.log)；保留大于500kB chunk提示 |
| 首页/列表/详情/真实资料/意见/账号切换 | 浏览器断言通过，无页面脚本错误 | [browser-verification-final.json](evidence/browser-verification-final.json) |
| V02锁定、CAD启动引用、现场协助本人确认、只读医生及原四端页面 | 浏览器断言通过，无页面脚本错误 | [browser-flow-verification.json](evidence/browser-flow-verification.json) |
| 报告及销售协助 Dialog 的桌面/平板边界 | 1440×1000、1180×1000及1024×800实测通过 | [capture-corrections.json](evidence/capture-corrections.json) |
| 当前5278真实预览账号切换 | 原销售密码仍有效，可点击切换林知远/13800000005，显示6病例、3待审 | [main-browser-verification.json](evidence/main-browser-verification.json) |
| 现有数据保留 | 原27账号/67订单/88任务/20成果及原凭证不改，8未过期会话保留 | [main-preservation.json](evidence/main-preservation.json) |
| 独立完整视觉复核 | **ship：本地医生端原型**，打开38张有效截图 | [finish-review.md](finish-review.md) |

四阶段 HTTP 测试从真实会话、销售上传/提交、组长受理/整单分配开始，经设计师提交、管理员指定、医生退回重提、审核通过、正式锁定与下游门禁至完结，重启后文件哈希及关系保持。浏览器另确认普通文字意见进入设计师工作区，不将无空间批注误算为0条。

截图替换记录：06等待筛选重置渲染稳定；11明确选择模型空状态；21等待实际V02模型加载；22打开已锁定V02详情；23修复新协助Dialog的整体边界并补平板截图。未通过的中间截图不在交付索引内。

权限异常覆盖无资质、未被指定、无病例权限、自己提交、关联失效、原文件丢失/变化、旧版本/并发、重复决定、空意见、失效/过期/变更协助、报告未关联或无权读取。网络失败在浏览器确认保留退回输入，不生成成功记录。

这些结果证明本地原型交互及服务链路，不代表临床验证、生产身份核验、正式电子签署或生产数据迁移。
