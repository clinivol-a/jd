# CliniVol A V3.8 · 12 月 23 日 R2 交付

本轮修复销售新建订单和设计师已有项目入口。分支沿用 `codex/developer-handoff-20261223`，固定版本为 `dev-handoff-v3.8-20261223-r2`。同日首版 `dev-handoff-v3.8-20261223` 保留在 `39100cb`。

[首版到 R2 的代码对比](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261223...dev-handoff-v3.8-20261223-r2) · [首版和 12 月 16 日差异](HANDOFF_20261223_CHANGES.md) · [完整启动](../START_HERE.md) · [流程进度](PROJECT_STATUS.md) · [设计规范](../design-system/README.md)

## 开发先验这两条路径

在自己的工作副本中拉取标签，按启动指南安装依赖，运行 `pnpm imaging:setup` 和 `pnpm admin:dev`。升级后重启前端与 API。单独启动 Vite 或打开静态文件缺少账号、订单和计算服务。请用集成服务生成的本机账号和合成数据，保留开发人员自己已有的库和文件。

### 销售 · 订单管理 → 新建订单

首次联调推荐本机预置账号程叙白，账号键为 `DEMO-R3-sales-central`。可从零订单开始。

| 入口 | 最短复测步骤 |
| --- | --- |
| 手动录入 | 填入示例资料 → 确认医院、科室和医生 → 服务需求 → 资料上传 → 载入合成 CT |
| 报告识别导入 | 载入示例图片 → 开始识别 → 核对信息和序列 → 下一步。也支持上传两张合成图片，WebP 随单转存为 PNG |
| PACS 导入 | 查询条件留空 → 查询检查 → 选择检查 → 导入数据 → 勾选所需序列 → 下一步 |

三条路径均需确认客户与患者、填写项目名称、设计需求与交期，等待影像解析，确认提交后在订单管理按业务编号回查「待审核」。若提示无授权医院或没有可下单医生，需核对人员授权和医生审批。录单后按原受理、任务分配和审核流程继续。

本机识别和 PACS 适配器提供合成结果，不连接医院或外部 OCR。影像解析、订单提交与保存使用本地业务服务。只使用合成资料，禁止把真实患者资料放进演示环境。

### 设计师 · 工作台 → 我的项目

1. 使用陈屿，找到 `CV261102-0301`，点「体验重建」。也可以从「查看详情 → 三维重建」或任务视角进入。若有其他专业订单已打开，先「保存并切换」。日期筛选至少包含 2026 年 11 月 2 日。
2. 首次打开自动生成 128 × 128 × 48 合成 DICOM，右侧「对象管理」已有演示蒙版和模型。打开「分割 → 新建蒙版」，更名后确认。阈值分割可预览，区域生长需要在切面内选种子点。
3. 打开「重建 → Mesh 编辑 → 光滑操作」，预览并确认。保存后从同项目重新进入，确认新增蒙版和模型仍在。不同账号和项目分开保存。
4. 8 个目录示例及 5 个早期示例均进入独立工程。演示工程禁止提交审核，原阶段、订单、任务与成果不变。正式分配任务继续使用已确认的订单影像，纯关联任务模式不补录这些示例。

## 代码位置与回归重点

| 角色和页面 | 变更 | 核查位置 |
| --- | --- | --- |
| 销售 · 医院和医生 | 给已有院区权限却无医生的 5 位本地示例销售补独立医生，保留用户编辑。只展示能下单的医院和科室，服务端复核授权 | [本地目录](../server/admin/demoCatalog.mjs)、[下单目录](../src/sales/business/orderDirectory.ts)、[导入权限](../server/business/plugin.mjs) |
| 销售 · 建单和附件 | 取消固定医院编号限制。生成带空间信息的合成影像，使用分片上传。适配缺少浏览器 UUID 或摘要接口的环境。启动时预打包校验依赖，避免首次上传触发整页重载 | [订单编辑](../src/sales/OrderPages.tsx)、[报告与 PACS](../src/sales/business/OrderImport.tsx)、[合成影像](../server/business/syntheticVolume.mjs)、[上传](../src/imaging/upload.ts)、[Vite 配置](../vite.config.ts) |
| 设计师 · 项目、任务、重建 | 示例按白名单进入可计算的本机工作区。并发首次进入只建一份，失败可重试。工程历史、保存和模型编辑复用现有服务 | [入口](../src/projects/ProjectPages.tsx)、[工作区](../src/App.tsx)、[任务范围](../src/reconstruction/demoTasks.mjs)、[工程服务](../server/unified/reconstructionProjects.mjs) |
| 影像与 Mesh | 统一查找本机影像 Python 环境。针对 Windows 处理解释器路径、索引与重建文件锁、UTF-8 清单 | [路径](../server/imaging/python.mjs)、[文件锁](../server/imaging/worker.py)、[包裹](../server/unified/benchGeometry.mjs) |

## 验证记录

- 从 Git 暂存源码导出独立目录，使用锁文件安装依赖，新建本地账号和业务库，复用已安装的影像解释器。实测首页打开新建蒙版预览，销售三种方式分别提交并刷新回查。TypeScript 和 Vite 构建通过，仍有大分块和依赖外部化提示。
- [销售浏览器回归](../tests/browser/sales-order-entry.mjs)覆盖 4 个账号，提交和回读 5 单。单序列 48 张，双序列 72 张，无授权请求被拒绝。[演示重建回归](../tests/browser/reconstruction-demo-projects.mjs)逐个验证 13 个演示项目，另测区域生长、AI 辅助选点、Mesh 光滑、保存恢复和业务隔离。
- 下列 Node 专项共 163 项通过。浏览器用例按[浏览器验收说明](../tests/browser/README.md)准备 Playwright，使用本机 5278 前端和隔离临时服务。

```sh
node --experimental-strip-types --test --test-concurrency=2 tests/reconstruction-*.test.mjs tests/designer-permissions-20261207.test.mjs tests/unified-business*.test.mjs tests/print-role-entry-20261217.test.mjs tests/imaging-pipeline-20261202.test.mjs tests/sales*.test.mjs tests/business-v*.test.mjs tests/doctor-account*.test.mjs
node --experimental-strip-types tests/browser/reconstruction-demo-projects.mjs
node --experimental-strip-types tests/browser/sales-order-entry.mjs
```

历史检查另计。`tests/v38-sales-designer.test.mjs` 和 `tests/linked-demo-freeze.test.mjs` 的全局样式快照与首版已有差异，`scripts/check-design-system.mjs` 仍按旧工具栏清单检查。以上三项未通过，本轮未改全局样式或旧断言。

本轮使用 macOS 和 Chromium，未在 Windows 真机复测。自动 AI 分割和骨骼重建验证了打开与取消，预训练模型按[说明](RECONSTRUCTION_LOCAL_MODELS.md)另装。上线前移除合成填充和演示入口，按[启动指南](../START_HERE.md)复核树工具栏、权限、外部服务和正式提交。CAD、有限元、打印和设备的验证范围沿用[首版记录](HANDOFF_20261223_CHANGES.md)。
