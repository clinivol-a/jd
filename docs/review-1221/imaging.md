# 销售影像上传与业务组长受理

覆盖 12 月 21 日评审第 3.1 至 3.8 节和第 8.2、8.3 节。设计师开始任务后的序列隔离、标注和模型恢复见[三维重建说明](reconstruction.md)。

## 操作与界面

1. 销售在「医学影像」一次选择多个原包。系统按订单自动解析并汇总序列及影像张数。普通资料放在「其他附件」，不会进入重建数据。
2. 组长打开待审核订单。依次查看订单概况、医学影像、其他附件、设计阶段和操作记录。没有其他附件时整张卡片隐藏。普通附件沿用预览和下载功能。
3. 「医学影像」优先展示序列、类型、张数、层间距、来源和状态。展开「原始文件」可核对文件格式、大小、上传时间及关联序列数，也可以查看解析详情和下载原件。
4. 点击「预览」读取该序列真实切片。滚轮或滑块切层，拖动平移，可缩放、调窗和复位。「上一组」「下一组」连续切换。在预览窗口或表格勾选「用于三维重建」，关闭预览后保留选择。无需逐一预览。
5. 含三维重建的订单只有一组可用序列时默认勾选，有多组时默认都不选。点击「审核通过并受理」时至少选一组。受理前的选择只保留在当前页面，受理后可在订单详情查看已确认的序列和确认时间。无三维重建阶段时无需选择。

## 解析与异常

| 情况 | 处理方式 |
|---|---|
| 同一序列分散在多个文件 | 按患者标识摘要、检查、序列及空间参考归组。保留所有来源附件 ID。 |
| 同组 DICOM 实例重复 | SOP Instance UID 一致且文件内容相同的实例只计一次。相同标识对应不同内容时标记该组异常。 |
| 有文件或序列损坏 | 记录原因及来源。其他解析成功且满足重建条件的序列可以选择。 |
| 检测到不同患者 | 阻止混用，提示核对后重新上传。识别依据为可读的 DICOM 患者信息，不能据此核实缺失或匿名化的身份。 |
| 解析中、不可用或缺失 | 解析中暂停受理。无法重建的序列禁止选择。无可用序列时引导退回销售。切片加载失败可重试。 |

## 接口与历史数据

以下接口均沿用 `/api/admin/business/` 前缀和原有角色、订单权限。

| 请求 | 数据与校验 |
|---|---|
| `GET imaging?orderId=…` | 返回当前影像资产的 `id`、状态、原始文件、序列、张数、去重计数 `duplicates` 和异常 `issues`。每组序列通过 `attachmentIds` 关联一个或多个文件。已提交订单不读取未随单提交的上传文件。 |
| `GET imaging-plane` | 轻量预览以 `orderId`、`assetId`、`seriesId`、`axis=0` 和从零开始的 `index` 读取一层浮点像素。切层时取消上一次未完成的读取。 |
| `POST leader-command` | `action=review-order`、`result=approved`。保留订单 ID、版本及确认交期。重建订单传入 `imagingAssetId` 与 `selectedSeriesIds`。服务端检查资产版本、序列归属、可用性、原始文件及体数据大小，拒绝空选、重复 ID 和过期数据。 |

受理成功后，订单在同一次业务写入中保存 `imagingSelection`。其中 `orderId`、`assetId` 和 `seriesIds` 确定本次范围，`series[].id` 与 `series[].attachmentIds` 建立来源关联，`confirmedBy` 和 `confirmedAt` 由服务端记录。受理事件保留变更记录。重复提交相同受理请求沿用原结果，拒绝覆盖已确认的选择。未选序列和原始文件继续保留。

旧客户端省略序列字段时，仅在恰好一组可用的情况下沿用该组。明确传空数组仍然拒绝。历史订单没有选择记录时保留既有来源，不回填、不重新生成模型。

## 本地验收

使用用户指定的 `CliniVol-合成CT-分包1-序列AB.zip` 和 `CliniVol-合成CT-分包2-序列C.zip`。Chromium 在独立临时数据目录登录销售和组长，调用真实上传、解析、切片和受理接口。两个原包均逐一核对 SHA-256。

| 场景 | 实测结果 |
|---|---|
| 销售新建两笔四阶段订单 | 每单 2 个原包，解析 A、B、C 各 15 张，共 45 张。第一单另附 TXT，第二单无其他附件。 |
| 组长订单详情 | 两单卡片顺序正确，第二单隐藏其他附件。第一单可展开两个原包、查看解析详情、预览 TXT 并下载，下载内容与上传内容一致。 |
| 预览及选择 | 三组切片像素不同。滚轮切至第 9 层，放大至 125%，拖动平移，调窗后渲染变化，复位后像素恢复。可前后切换。空选被阻止。 |
| 确认及恢复 | 从预览中勾选 A、C，受理后刷新仍为 A、C，B 未选，三项只读。重新读取持久化数据核对订单、资产、来源、确认人及时间。 |
| 接口回归 | 覆盖重复实例及多来源、坏包与正常包并存、混入其他患者、未提交文件、错误版本、非法选择、审核退回与替换。 |

### 复测

需已配置影像 Python 环境、Playwright 和 Chromium，并在本机 5278 端口提供本工程 Vite 静态资源。可用 `CLINIVOL_QA_PLAYWRIGHT` 指定 Playwright 模块入口。测试使用临时后端，结果和两张截图由本地测试产物管理器保留在 `.local/qa-evidence/review-imaging-1221/` 对应运行目录。原始 CT 包和运行数据库不随源码分发。

```sh
export CLINIVOL_CT_PACKAGES="$HOME/Desktop"
node tests/browser/review-imaging-1221.mjs
node --test tests/imaging-pipeline-20261202.test.mjs tests/imaging-planes-20261202.test.mjs tests/leader-imaging-examples-20261203.test.mjs tests/admin-order-preview.test.mjs tests/admin-orders-20261124.test.mjs
```

## 修改文件

| 范围 | 文件 |
|---|---|
| 影像解析、来源与受理 | `server/imaging/worker.py`、`server/imaging/service.mjs`、`server/unified/service.mjs` |
| 销售与管理员 | `src/sales/OrderPages.tsx`、`src/sales/SalesAttachments.tsx`、`src/sales/orderRules.mjs`、`src/admin/AdminWorkspace.tsx`、`src/admin/orderRules.mjs`、`src/admin/OrderAttachmentPreview.tsx` |
| 订单详情与受理 | `src/leader/LeaderOrderDetail.tsx`、`src/leader/OrderImaging.tsx`、`src/leader/LeaderCommandDialog.tsx`、`src/leader/model.ts`、`src/leader/leader.css` |
| 序列及预览 | `src/imaging/ImagingDetailsDrawer.tsx`、`src/imaging/IndexedImagingPreview.tsx`、`src/imaging/model.ts`、`src/imaging/imaging.css` |
| 回归与验收 | `tests/imaging-pipeline-20261202.test.mjs`、`tests/browser/review-imaging-1221.mjs` |
