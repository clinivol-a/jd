# 业务组长订单与CT资料修订（leader-r4）

> 2026-12-01：本文为历史 R4 验收记录。初始附件数据约定现以 [DICOM 初始附件修订](DICOM_INITIAL_DATA_20261201.md) 为准；下文旧补传事件、更新时间/版本变更及 CT 缺失退回样例已替代。

2026-11-30，基于当前leader-r3工作目录。仅本地修改、构建与浏览器验收，未Git Push、未线上部署。

## 本次六项修改

1. 首页待审核和二级订单管理共用同一份12列表头；首页待分配和任务调度共用同一份10列表头。二级调度仅额外包含行首展开箭头；顺序不再分叉。最近更新时间位于创建时间前。
2. 删除列表上方的待审核数量、任务/涉及订单数量、“查看全部范围”等范围说明，不新增替代说明行。待审核、未分配等范围由原有实际筛选值呈现，重置仍可恢复完整列表。
3. 受理/退回/分配弹窗均显示订单编号、手术项目名称、医院、医生、患者、设计阶段六项定位信息；不复制整个概览。
4. 订单概览最后一行依次为最近更新时间、预计交付时间、创建时间，保持三列布局。
5. 当前63笔本地准备订单均有DICOM CT附件，覆盖全部状态。销售包含草稿及另外五态；组长不越权读取销售草稿，其余五态均有可筛选记录。补充明确的DICOM连续层面/检查日期退回意见，以及独立的已完成、已取消、草稿完整场景。缺少DICOM CT文件或序列包时，服务端拒绝受理，不创建项目。
6. 弹窗实际测量：Label到Value8px，摘要行间24px，表单块间24px、Label到控件8px，普通文本与阶段Tag的值起点一致。720/1000高度固定Footer仍可见；样式只作用于组长组件。

预计交付时间是**组长本次受理时确认的承诺日期**，销售提交的是期望完成时间，二者不是重复录入同一个字段。弹窗六项只读信息用于核对当前操作的订单；该日期是本次需要确认的新值，后续各阶段计划不得晚于它。

## 文件与数据真实性

- CT附件是可解析的DICOM二进制，不是改名的NIfTI或空文件。文件Meta通过独立pydicom解析，Modality=CT、Explicit VR Little Endian、128×128、16位有符号像素；像素范围和字节数已验证。无真实患者身份，是本地合成格式样本，不代表完整临床CT检查或医学审核依据。
- 保留NIfTI预览，新增未压缩DICOM CT只读预览；两端读取同一订单、同一附件，销售的文件归属使用真实Account ID，新初始化与存量补齐均校验。格式栏统一显示DICOM。压缩序列和其他不支持的编码明确反馈，不显示空白iframe。单层文件不显示无效的层号滑块。
- 原55笔订单的编号、状态、责任人及其他业务字段保持；只追加CT、更新updated和version。原30项目、69任务、18成果、273事件逐条保留。新加8笔明确隔离准备订单；已完成场景拥有自己的提交、审核、正式成果锁定链路，没有改写原有医疗记录。影像来源、合成标记和维护事件保留在内部数据，不在业务名称追加演示后缀。
- 当前仍是本地认证和存储原型；真实跨设备影像归档、压缩影像服务、PACS及生产医学审核仍属原接入边界。新单三种来源继续共用既有医学影像必传校验，受理时进一步检查DICOM CT存在性；存在文件与格式正确不等于医学完整性。

格式依据：[DICOM PS3.10文件格式](https://dicom.nema.org/medical/dicom/current/output/chtml/part10/chapter_7.html)、[PS3.5 Explicit VR Little Endian](https://dicom.nema.org/medical/dicom/current/output/chtml/part05/sect_A.2.html)。[独立解析结果](r4-evidence/dicom-validation.json)不冒称完整IOD或医学有效性认证。

## 验证与证据

| 项目 | 证据 |
|---|---|
| 同序12列订单表 | [截图](r4-evidence/orders-columns.png)；首页与二级表头逐项比较一致 |
| 同序10列任务调度 | [截图](r4-evidence/tasks-columns.png)；保留原生展开箭头 |
| 六项身份和统一间距 | [弹窗](r4-evidence/accept-dialog-aligned.png)、[720高度](r4-evidence/accept-dialog-height-720.png)、[测量坐标](r4-evidence/browser-results.json) |
| 概览时间字段顺序 | [截图](r4-evidence/order-overview-time-order.png) |
| 各订单状态 | 证据目录含待审核、审核退回、处理中、已完成、已取消逐项筛选截图 |
| 明确的CT补正意见 | [退回订单](r4-evidence/ct-correction-reason.png) |
| 同一份CT两端可预览 | [业务组长](r4-evidence/leader-ct-preview.png)、[销售](r4-evidence/sales-ct-preview.png)；实际canvas尺寸128×128且读取到非零像素 |
| Light/Dark与1440/1920 | 证据目录含两主题两尺寸的订单列表与受理弹窗；Header不位移、页面无额外横向溢出 |
| 数据保护 | [原编号、状态和医疗历史保留](r4-evidence/main-data-preservation.json) |
| 非本轮页面保护 | [冻结校验](r4-evidence/frozen-verification.json)，只允许组长及明确附件适配改动 |

TypeScript与Vite构建通过；相关20项测试通过，浏览器7组通过，均无pageerror。完整套件351项、339通过、12项历史失败，失败名称与上一轮完全一致，无新增失败；见[测试说明](r4-evidence/test-summary.json)。旧链路测试使用标准CT测试附件更新，不放宽本轮受理条件，不修改无关历史失败。

## 本轮文件与规范

[修改清单](CHANGE_FILES_R4.json)与[本轮Diff](source-changes-r4.patch)。现行一致性规范、组件规则、字段字典、组长交接均已修改冲突条款；R3验收明确标记为历史记录并指向本轮。

[本地预览](http://127.0.0.1:5278/#leader/home)，仅本机可访问，原头像和登录入口保持。
