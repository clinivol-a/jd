# CliniVol 3D 打印计算与报告 · 2026-12-17

本次使用非临床中心孔试件验证 FDM 切片。设备、材料、喷头与温度均为开发预设。尚未连接或验证实机，G-code 只供工程复核，禁止直接用于生产。预计用时、耗材和费用均为估算。

## 环境与启动

在方案 A 根目录完成常规依赖与上游影像、有限元环境安装后，运行 `pnpm print:setup`。重启本地业务服务，以便读入环境变量。仅运行静态前端无法执行切片。

- 计算服务使用 Python 3.12 及以上。可用 `CV_PRINT_BASE_PYTHON` 指定创建环境的解释器。安装脚本在 `.local/print-python` 建立独立虚拟环境，不会变更有限元或影像的依赖。
- [锁定依赖](../server/print/requirements.txt)包括 NumPy、Manifold3D、ReportLab、Pillow、charset-normalizer 与 macOS 字体处理库 fontTools。PDF 复用有限元的字体选择器与现有 Logo。服务器可用 `CV_FEA_CJK_FONT` 指向允许嵌入的中文 TrueType 字体。
- 已在 macOS arm64 运行 [PrusaSlicer 2.9.8](https://github.com/prusa3d/PrusaSlicer/releases/tag/version_2.9.8)。可用 `CV_PRUSA_SLICER` 指向兼容的 CLI 绝对路径。macOS 无本地安装时，[安装脚本](../scripts/setup-print.mjs)从官方发布页下载指定 DMG，核验固定 SHA-256 与签名后安装到 `.local/print-tools`。Linux 和 Windows 需另行安装 CLI 并设置该变量。操作系统与二进制版本变更后请重新跑验收。
- 可用 `CV_PRINT_PYTHON` 为服务指定替代解释器。依赖缺失时服务会说明环境错误。排查本地启动问题可临时设置 `CV_PRINT_DEBUG=1`。

选用 [PrusaSlicer](https://github.com/prusa3d/PrusaSlicer) 的依据是本机可验证的命令行导出、3MF 支撑修改区域、分层路径分类及耗材和时长元数据。对照过 [CuraEngine](https://github.com/Ultimaker/CuraEngine)、[Slic3r](https://github.com/slic3r/Slic3r) 和 [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer)，本轮只验证上述 PrusaSlicer 路线。引擎为独立进程，源码包不含应用程序二进制。引擎项目使用 [AGPL-3.0](https://github.com/prusa3d/PrusaSlicer/blob/master/LICENSE)，对外部署或再分发前需结合实际集成和修改方式复核许可及源码提供要求。

## 输入、检查与计算

1. 业务服务校验任务、订单、上游正式成果与文件哈希。打印实例引用 CAD 的实际三角网格，有限元材料与结果用于工程参考。打印实例的显示与锁定状态均不改变打印件数。
2. [位置与检查](../server/print/plate.py)使用毫米、右手系、Z 向上。按 XYZ 欧拉角旋转后，以包围盒 XY 中心和 Z 底面定位。每个 FDM 实例须贴底。检查开放边、退化、非流形、连通壳、正体积、平台范围、实体相交和喷嘴间距。只合并完全相同的点，不补洞、缩放或改写正式模型。每个源对象当前支持一个连续封闭外壳，多个对象或副本分别放置。
3. 悬空检查依据下表面与平台的夹角，排除首层范围。浅倒角可能进入候选面，不能据此断定需要支撑。支撑柱来自实体竖向射线检测，仅表示候选位置。手动强制区和禁止区会写入 3MF，作用范围为以点为中心、半宽取 2 mm 与半个支撑间距中较大者的立方体。引擎依据真实接触面与间隙决定是否产生路径，未生成支撑时切片结果不显示候选柱。
4. [切片程序](../server/print/slicer.py)按实例写出 3MF 和白名单工艺配置，不接受用户指令模板。禁用引擎自动排版和自动贴底，保留工程中的位置。验证平台为 220 × 220 × 250 mm 和 300 × 300 × 300 mm。首层与常规层等厚，层厚取 0.1、0.2、0.3、0.4 mm 且小于喷嘴直径，喷嘴取 0.4、0.6、0.8 mm。预设使用双壁、三层顶底和直线填充。速度会按首层、外壁和桥接分别调整。
5. 路径从导出的 ASCII G-code 回读。使用绝对 XYZ、相对 E、直线插补。外壁、内壁、填充、顶底面、支撑与空移动分别形成物理坐标折线。校验层序、成型范围、轨迹有效性和挤出总量。实际层数计入支撑层，可能不同于几何高度除以公称层厚。
6. 材料长度按实际挤出核对引擎统计，质量按长度、1.75 mm 丝材截面积与密度计算。PLA 预设 1.24 g/cm³、喷嘴 210 ℃、热床 60 ℃。PETG 预设 1.27 g/cm³、喷嘴 240 ℃、热床 80 ℃。预计材料费为质量乘以方案单价，不含人工、能耗与后处理。时长取引擎估算。
7. [报告](../server/print/print_report.py)按实际模型和打印路径绘制平台、对象及有外壁的中间层，附送审来源、方向、参数、检查、支撑路径层数、说明和估算。常规两页，长说明或多实例自动续页。历史报告按所提交的文件回看。

[进程管理](../server/print/compute.mjs)限制同时运行 2 项、每项 120 秒。类 Unix 主机每秒检查进程组常驻内存，超过 2 GiB 尝试终止。当前限制为每源 30 万面、20 万点，每版 50 万面、4,000 层、150 万移动段、48 MiB G-code 及 64 MiB JSON。大作业可分为多个方案。取消和超时会终止子进程组并清理临时目录。真实生产前仍需确认目标设备、固件方言、启停指令、温控、耗材、实际打印与质检流程。

## 复验

指定已授权的原始测试 ZIP，执行以下命令。单项引擎测试也可通过 `CV_PRINT_TEST_MODEL` 指向同一流水线导出的 CAD 对象 JSON。未指定任何测试数据时该测试文件会明确跳过。

```sh
export CLINIVOL_QA_CT_ZIP="/path/to/CliniVol-中心孔拉伸试件-合成CT.zip"
node --test tests/print-engine-20261217.test.mjs
node tests/print-flow-20261217.mjs
```

[引擎测试](../tests/print-engine-20261217.test.mjs)复核通孔、破损、干涉、间距、越界、位置变换、复制、支撑区域、取消重启和 PDF。中心孔试件的 96 × 32 × 8 mm 正式网格包含 6,144 个三角面。双实例偏移测试逐层对每段实际挤出线计算其与两个孔轴的最近距离，平放时不得穿入半径 4.5 mm 的孔内。平放时 0.1、0.2、0.4 mm 分别得到 80、40、20 层。在 0.2 mm、30% 填充的归档工况下，40 层均保留通孔，最近挤出路径距孔轴 4.837 mm。原始运行记录、试验 G-code 和报告留在隔离环境，复测时按[业务流程](print-20261217/business.md)重新生成。
