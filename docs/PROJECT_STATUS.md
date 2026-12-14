# CliniVol A · 项目进度与交付边界

**2026 年 12 月 14 日 · V3.8 R3 · `dev-handoff-v3.8-20261214-r3`**

销售创建订单到医生审核通过 CAD 设计成果的主流程已在本地原型中跑通。**当前做到 CAD 成果锁定、交给有限元查看。接下来要设计有限元分析和 3D 打印两个专业工作区。**

[12 月 8 日以来的完整差异](https://github.com/clinivol-a/jd/compare/dev-handoff-v3.8-20261208...dev-handoff-v3.8-20261214-r3) · [本版已改页面与历史对比](HANDOFF_20261214_CHANGES.md) · [全部设计规范](../design-system/README.md) · [新同事启动指南](../START_HERE.md)

**相对 R2**　业务终点保持不变。三维重建可以把选中的工程标注随模型送审。医生通过后，CAD 读取同一正式版本，支持只读定位和显隐。旧版成果没有交付标注时隐藏相关入口。详见[操作、接口与复测](reconstruction-annotations-20261214.md)。

## 从销售建单看完整流程

| 顺序 | 角色与操作 | 本版进度 | 下一步收到什么 |
| --- | --- | --- | --- |
| 1 | 销售创建订单，关联医生，填写项目需求并上传资料 | 已跑通 | 组长收到待受理订单和对应资料 |
| 2 | 业务组长受理，确认交期，整单分配专业任务 | 已跑通 | 设计师看到本人任务和上游等待状态 |
| 3 | 设计师读取影像，生成工作模型，选择要交付的模型及工程标注 | 已跑通 | 医生收到对应版本的模型和标注 |
| 4 | 医生审核重建，必要时退回，设计师修改重提 | 已跑通 | 审核通过后锁定重建版本，作为 CAD 参考模型，随附的工程标注只读 |
| 5 | 设计师在 CAD 查看上游标注，建模、保存、选取交付对象并提交 | 已跑通 | 医生看到本次提交的对象与只读快照 |
| 6 | 医生审核 CAD，定位并添加意见，设计师处理后重提，医生复核通过 | **本次主流程终点** | 锁定 CAD 成果版本和对象文件，保留审核记录 |
| 7 | 有限元任务接收已通过的 CAD 成果 | **已接入只读预览** | 可查看来源、版本和对象，调整显隐和视角。有限元分析专业界面待设计 |
| 8 | 3D 打印任务 | **专业界面待设计** | 已有任务流转框架，打印准备与执行界面尚未交付 |

有退回意见时，设计师在原工程修改，提交新版本，医生再复核。已审核版本与正在编辑的工程分开。工程、审核意见、版本与下游成果按订单和任务对应。以上进度指原型和本地业务联调，生产接入、临床验证和制造验收另行确认。

## 已经验证到哪里

- **R3 浏览器实测**　用获准测试的 185 层影像验证工作模型生成、取点和测量、V01 退回、修改并重提 V02、医生通过，以及 CAD 读取同版模型和标注。检查单项与全部显隐、定位、刷新恢复及无标注时的入口。工程标注和医生审核意见分别保存。[浏览器场景](../tests/browser/reconstruction-annotations-20261214.mjs)
- **R3 接口验证**　销售上传、组长分配、CAD 成果提交、审核锁定及有限元只读接收使用隔离订单和业务接口复核。核对成果版本和文件一致性，测试跨订单访问限制。分段验证覆盖到有限元输入，未在浏览器逐屏重跑所有角色。[接口场景](../tests/browser/reconstruction-ct-20261214.mjs)

- **跨角色流程**　[隔离订单测试](../tests/cross-role-flow-20261201.test.mjs)从合成影像实际生成两版重建 STL，拒绝把独立上传的 STL 当作该订单的重建成果。验证建单、上传、组长受理和分配、提交、退回、重提、审批锁定、上下游交接及状态同步。后两阶段用测试文件检查业务流转，不能据此认定有限元分析或打印操作已经实现。
- **CAD 实体交付**　[批量镂空交付](../tests/cad-batch-delivery-20261214.test.mjs)与[多对象交接](../tests/professional-handoff-20261211.test.mjs)覆盖医生审核、版本锁定和有限元读取同一成果，检查提前读取及越权访问被拒绝。
- **三维重建审核**　使用隔离测试数据，在浏览器中核对了[初审](../tests/browser/professional-handoff/04-reconstruction-review.mjs)、[复审](../tests/browser/professional-handoff/05-reconstruction-v02.mjs)和历史只读页面。验证了浮窗开关、发送建议后自动打开、旧意见定位后关闭返回当前版本，中央视图尺寸和对象栏展开状态均保持不变。
- **CAD 双端审核操作**　可按[医生添加意见](../tests/browser/professional-handoff/07-cad-review.mjs)、[设计师修改重提](../tests/browser/professional-handoff/08-cad-v02.mjs)、[医生复核与下游接收](../tests/browser/professional-handoff/09-approve-fea.mjs)核对界面。脚本运行条件见[浏览器验收说明](../tests/browser/README.md)。本次 CAD 审核复核使用接口和专项测试。

## 已解决问题与上线限制

1. **下游任务激活已修复。** R2 的[两项边界测试](../tests/downstream-activation-20261204.test.mjs)已通过。整单分配未齐或任务已有工作记录时，[激活逻辑](../server/unified/taskActivation.mjs)不再提前写入或替换 `inputArtifact`。
2. **仅限本地测试。** CAD 的「移除模型」（删除模型）和「载入模型」、三维重建的「载入影像」不进入正式版。两处标题栏只保留「搜索」「收起」。生产构建已核对按钮和提示。[验收要求](tree-interactions-20261211/DEVELOPER_HANDOFF.md)
3. **设计检查。** 规范文件与交接链接使用 `node scripts/check-design-docs.mjs` 核验。原有 [UI 规则检查](../scripts/check-design-system.mjs)仍在[登录页](../src/auth/AuthPages.tsx)的图标适配规则处停止。

## 本版验证结果

生产构建通过。29 个相关测试文件共 188 项，全部通过，无跳过。设计规范目录与仓库链接检查通过。构建仍提示部分产物体积较大及 Manifold 的浏览器模块兼容性。登录页图标规则检查单独记录在上方。真实影像浏览器脚本需要本地授权样本，不计入这 188 项。运行前按[启动指南](../START_HERE.md)配置依赖和影像环境。

```sh
pnpm run build
node scripts/check-design-docs.mjs
node --test --test-concurrency=2 \
  tests/doctor-workflow-20261202.test.mjs \
  tests/review-collaboration-20261204.test.mjs \
  tests/designer-permissions-20261207.test.mjs \
  tests/reconstruction-submit-20261207.test.mjs \
  tests/professional-handoff-20261211.test.mjs \
  tests/professional-simulation-20261207.test.mjs \
  tests/downstream-activation-20261204.test.mjs \
  tests/cad-batch-delivery-20261214.test.mjs \
  tests/medical-cad-20261209.test.mjs \
  tests/unified-business.test.mjs \
  tests/imaging-pipeline-20261202.test.mjs \
  tests/imaging-planes-20261202.test.mjs \
  tests/automatic-doctor-reviewer-20261204.test.mjs \
  tests/reconstruction-annotations-20261214.test.mjs \
  tests/cad-upstream-annotations.test.mjs \
  tests/cad-walkthrough-20261209.test.mjs \
  tests/reconstruction-draft-20261207.test.mjs \
  tests/reconstruction-source-20261201.test.mjs \
  tests/review-spatial-markers-20261208.test.mjs \
  tests/cross-role-flow-20261201.test.mjs \
  tests/leader-order-assignment.test.mjs \
  tests/doctor-case-list-20261203.test.mjs \
  tests/delivery-eligibility-20261211.test.mjs \
  tests/layer-names-20261211.test.mjs \
  tests/doctor-current-review-20261204.test.mjs \
  tests/doctor-case-history-20261203.test.mjs \
  tests/cad-hollow-aspect-20261214.test.mjs \
  tests/view-cube-motion-20261214.test.mjs \
  tests/cad-hollow-batch-20261214.test.mjs
```
