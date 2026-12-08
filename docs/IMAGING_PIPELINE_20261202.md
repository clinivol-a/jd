# CliniVol A V3.8 医学影像链路交付

日期：2026-12-02。工作目录：`clinivol-a-v38-sales-designer`。以本目录已有 12 月 1 日跨角色修订为基准，参考 leader-r2 交付资料，没有用旧目录覆盖当前代码。本轮仅本地开发与验收，没有部署、Push 或修改线上项目。

## 本次结果

销售第三步真实分片上传 → 私有服务端落盘 → 异步影像解析/序列索引 → 组长查看解析详情并受理 → 一次性分配所有任务 → 设计师在原三维重建工作区自动加载，已完整接通。原始文件、正式业务编号、附件及内部 Order/Project/Task/ImagingAsset 引用贯通。原 Header、Sidebar、平台 Token、任务 Tabs、保存及专业审核/下游正式版本门槛保留。

## 文件与实现范围

| 范围 | 主要文件与变化 |
| --- | --- |
| 限额、真实进度和续传 | `src/imaging/limits.mjs`、`upload.ts`、`hashWorker.ts`；`src/sales/files.ts`、`SalesAttachments.tsx`、`OrderPages.tsx`、`model.ts` |
| 私有上传和内容校验 | `server/imaging/storage.mjs`；按账号/订单/校验值绑定会话，分片及整文件 SHA-256、流式合并、原子落盘、断点恢复 |
| 后台解析和受控读取 | `server/imaging/worker.py`、`service.mjs`、`http.mjs`、`requirements.txt`；安全 ZIP、真实 Study/Series、空间排序、mmap 体索引、按需切面及缩小源体预览 |
| 原有业务接入 | `server/unified/service.mjs`、`files.mjs`，`server/leader/service.mjs`、`demo.mjs`，`server/admin/http.mjs`、`server/auth/http.mjs`；同源投影、受理服务端限制、版本固定、既有合成历史隔离初始化、关闭与重启恢复 |
| 解析 Drawer 和只读预览 | `src/imaging/ImagingDetailsDrawer.tsx`、`IndexedImagingPreview.tsx`、`model.ts`；`src/leader/LeaderOrderDetail.tsx`、`src/admin/OrderAttachmentPreview.tsx` |
| 原专业工作区 | `src/App.tsx`、`src/reconstruction/useSourceImaging.ts`、`SourceImagingViews.tsx`、`SourceVolumePreview.tsx`、`sourceImaging.d.mts`、`sourceImaging.css`；真实三切面、源体显示、多序列、加载失败重试和既有视图状态恢复 |
| 可复现安装/测试 | `scripts/setup-imaging.mjs`、`verify-imaging-large.mjs`、`tests/imaging-pipeline-20261202.test.mjs`、`tests/helpers/imaging-fixtures.py`、`parsedImaging.mjs`，现有跨角色及组长回归按新受理门槛更新 |
| 契约与规范 | `docs/DATA_AND_API_HANDOFF.md`、`docs/product/field-dictionary.md`、`design-system/component-rules.md`、本文件 |

## 限额和状态

- 第三步医学影像及其他附件：单文件 **2,000,000,000 字节**；订单总量 **8,000,000,000 字节**，最多 **12000 文件**；8,000,000 字节分片，浏览器最多同时上传 2 个文件。当前每账号保留的上传会话累计 20 GB，历史版本也占用配额，尚无自动归档清理功能。
- 其他附件沿用 PDF、PNG、JPG/JPEG、UTF-8 TXT；实际内容损坏或类型不符拒绝。PDF 不支持加密，最多 10000 页；图片最多 3200 万像素。富文本图片/视频和医生证明材料的原限制没有扩大。
- 上传状态、后台解析状态、当前工作区视图加载状态独立。前端进度最多 99%，直到服务端确认完整合并回执才显示 100%。原始字节不编码进订单 JSON，不由销售 IndexedDB 跨角色读取。
- 上传成功即排队解析。销售可以在待解析/解析中提交；组长只能在解析完成且存在完整可用序列时受理，HTTP 执行同样限制；待解析、失败都可按原规则退回并保留原因。
- 原始文件、旧版本和必要审计保留；原编号和操作历史不因补件变化。当前订单已开始设计时不能静默替换源影像。受理固定 ImagingAsset 引用到订单/任务，过期或错单引用被拒绝。

## 安装和复现

需 Node 及 Python 3.10+。当前索引进程使用 macOS/Linux 文件锁，部署到其他系统需提供相应受控执行环境。

```sh
pnpm install
CV_IMAGING_BASE_PYTHON=/path/to/python3.12 pnpm imaging:setup
pnpm test:imaging
```

默认解释器为 `.local/imaging-python/bin/python3`，可通过 `CV_IMAGING_PYTHON` 指定服务运行解释器。锁定依赖为 pydicom 3.0.1、NiBabel 5.3.2、NumPy 2.2.6、SimpleITK 2.5.3、pylibjpeg 2.1.0、pylibjpeg-libjpeg 2.3.0、Pillow 12.0.0、pypdf 6.4.2。

生成无患者真实数据、空间信息有效的两检查/两序列验收包：

```sh
.local/imaging-python/bin/python3 tests/helpers/imaging-fixtures.py .local/imaging-acceptance --acceptance-37mb
```

输出 `multi-series-37.1MB.zip` 精确 37,100,000 字节；主序列 512×512×64，另一检查序列 512×512×4，文件名逆序。额外文本仅用于精确传输大小，由解析器识别并忽略；不冒充临床样本。

显式运行近 2 GB 实传验收（建议至少 6 GB 可用磁盘）：

```sh
pnpm test:imaging:large
```

独立创建临时账号/业务目录，流式生成合法 TXT 文件并真实 HTTP 上传；第 5 片后重启测试服务并续传，验证错误 SHA、超限、合并字节和范围读取。结果写入 `.local/imaging-large-acceptance/large-upload-verification.json`，默认删除大文件；加 `--keep` 可保留测试目录。不会读取或更改现有真实业务数据。

## 实际验收证据

| 项目 | 实际结果 |
| --- | --- |
| 37.1 MB ZIP 浏览器上传 | 37,100,000 字节，5 个实际分片；上传完成、待解析时销售提交成功 |
| 后台结果 | 2 个 Study，2 个独立 Series，68 个实例，空间顺序和尺寸正确，服务端保存真实索引 |
| 组长 | 待解析禁用受理；解析 Drawer 显示真实状态、维度和计数；解析成功后原弹窗受理及一次性任务分配成功 |
| 设计师 | 原三维重建工作区显示真实轴状/冠状/矢状及源体预览；切换第二序列变为 4 层，窗位修改后重新打开保持；无重复上传 |
| 跨角色 | 销售、组长、管理员同一业务编号、Attachment ID、ImagingAsset ID，任务固定同一资产；CAD 在上游正式成果通过并锁定前保持不可执行 |
| 近 2 GB 文件 | **1,999,999,999 字节**实际落盘；整文件 SHA-256 `734150784775e4137a651d0c08ddf8838f66b8a94cc871ba5f36b2d6874b946c`；交付脚本重跑通过，Node 采样峰值 RSS 393,625,600 字节 |
| 中断、错误和权限 | 服务重启保留前 5 片、正确续传；错误分片校验拒绝，超过 2 GB 拒绝；损坏 ZIP、路径穿越、错误附件内容、错单、非负责人、过期资产引用拒绝 |
| 补件 | 失败 → 审核退回含原因 → 移除旧引用 → 重新上传解析 → 同编号重新提交，旧文件/资产和原操作历史保留 |
| 自动化 | 新管线及完整专业成果流转 **7/7**；原组长、分配、责任、专业读取和交付时间回归 **36/36** |
| 浏览器 | 1920px 专业界面和解析 Drawer；1440px 四角色及 Light/Dark 集中回归，无页面/控制台错误、无页面横向溢出 |
| 构建 | TypeScript、Vite build、语法检查及 diff 空白检查通过；现有 bundle 体积提示保留，没有借机重构 |
| 主预览重启 | 复用 5278/5279。现有订单/项目/任务/事件及账号、密码资料校验保持一致，3 个未过期登录均保留；匿名影像接口仍返回 401 |

详细本地证据：`.local/imaging-v38-20261202/imaging-browser-verification.json`、`imaging-theme-verification.json`、`restart-verification.json` 及对应截图。测试新增的订单仅在隔离副本中，未写进主预览业务目录。

## 当前格式及服务边界

支持完整空间信息的轴对齐单帧灰度 DICOM 序列、完整文件夹/多文件/ZIP，以及有有效 qform/sform 的 3D `.nii`/`.nii.gz`。依赖 GDCM 按空间定位排序并保留不同检查/序列；多患者混包、几何冲突、缺层和重复实例明确失败。单帧 DICOM 可以预览，不能冒充完整三维输入。

当前不进行斜位正交重采样，不处理增强多帧功能组或当前解码器不支持的压缩编码；这些资料会明确报告失败。ZIP 解压总量与解析输出各最多 8 GB，最多 12000 文件，压缩比最多 300；单切面最多 16,777,216 像素，源体预览最多 96³。解析单进程，索引切面读取最多 4 个并发并使用有界等待队列。

现有 **CV-2026-0062** 原资料经只读检查：DICOM 512×512、1 帧；360 字节 NIfTI 为 2×2×2 且 qform/sform 均未设置。不能据此得到完整临床体数据。本轮没有替换、伪造或补写该订单源资料；补齐完整序列应走现有订单资料变更限制。

这是已运行的本地私有存储、解析和授权读取能力，未接生产对象存储、分布式队列、PACS、备份或正式保留策略；原生产业务 API 开关不变。解析和源体预览不等于临床有效性审核、自动分割或最终 STL 成果，没有增加新的专业计算能力或成果发布步骤。

本地预览：<http://127.0.0.1:5278/>。该地址仅供本机访问，不是公开分享地址。

## CV-2026-0063 实际资料复验与修订

本次使用该订单已归档的38,854,630字节ZIP及实际512×512×185序列，在隔离业务副本中验证销售、业务组长、管理员预览，以及设计师原工作区三个切面和源体显示；不是替换为测试CT。主业务文件验前验后保持一致。

- 销售详情原来仍调用旧的单文件预览；现统一以订单与附件ID读取授权索引。
- 原切面请求逐次启动Python，快速切片和多视图容易挤满队列；新增`server/imaging/planes.mjs`直接有界读取已规范化的float32索引，保持原轴向与冠状/矢状反序，不重新解码或改变医学几何。Python继续负责后台解析、空间校验和建立索引。文件大小和完整读取校验、取消与队列释放保留。
- 解析Drawer、分配列对齐、首次分配日期、任务激活状态及上传区间距按最新组件规范修订。源文件的`Pre Contrast`是DICOM SeriesDescription，保留原始名称；重复技术折叠块及新增底部名称/窗参数条已移除。
- 本轮针对性自动化40/40通过；真实185层资料跨角色浏览器验收无控制台/页面错误，快速切片未出现忙碌错误，Light/Dark及1440/1920宽度无页面横向溢出。原近2GB传输逻辑未改变，本轮未重复该大文件测试。
- TypeScript、Vite构建、相关服务语法及diff空白检查通过。本地5278/5279服务已加载修复；重启前后12份业务/账号/凭据文件校验一致，4个未过期登录会话全部保留。预览返回200，匿名影像接口401，私有数据路径403。

详细本地证据：`.local/0063-fixes/verification.json`、同目录浏览器截图，以及`tests/imaging-planes-20261202.test.mjs`。本轮不改写已发生的审核、分配或开始历史，不部署。
