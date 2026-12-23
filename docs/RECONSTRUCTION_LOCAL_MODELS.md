# 三维重建的本地分割模型

## 预训练 CT 分割

足骨可以单独安装。执行 `pnpm run imaging:setup`、`pnpm run imaging:feet` 后，在「重建 → 骨骼重建 → 自动分割」选择足骨、跗骨、跖骨或趾骨。详见[足骨模型安装和验证](reconstruction-foot-ai.md)。同时安装两个模型包时共有 144 个可选条目。

### 其他部位

在方案 A 项目根目录依次执行以下命令。第一步安装基础影像依赖，第二步单独安装 [TotalSegmentator](https://github.com/wasserth/TotalSegmentator#subtasks) 2.18.0 与 8 组 CT 权重。器官环境要求 Python 3.11 及以上，本机验证使用 macOS、Python 3.12。

```sh
pnpm run imaging:setup
pnpm run imaging:organs
```

- 首次安装需要联网。本机独立目录 `.local/organ-ai` 占用约 3.4 GB。脚本逐组核对权重 SHA-256，全部通过后才写入安装清单。源码包不含运行环境和权重。缺少权重时可重新执行安装命令。
- 按原流程启动本地服务，打开三维重建中的 CT 序列。在「重建 → AI 分割」按类别筛选或搜索目标，选分辨率并点击「推理」。预览跳到目标面积最大的切片，逐层核对后点击「应用蒙版」。也可从部位重建入口选择「自动分割」，完成推理后点击「确认重建」，生成蒙版和三维模型。取消预览不会写入新成果。
- 推理在本地工作进程运行，禁用统计上报与权重下载。自动选择 CUDA、Apple MPS 或 CPU。启动后端时可用 `CV_ORGAN_DEVICE=cpu` 强制使用 CPU，或用 `CV_ORGAN_AI=off` 隐藏内置预训练模型。单次推理限制为原始序列 2.56 亿体素、推理网格 6400 万体素、单边 1536 个采样点，超出时需裁剪或选择快速模式。
- 仅支持带有效空间信息的 CT。TotalSegmentator 提供 10 类、140 个可选条目，含组合及跨类别复用的目标。具体映射见 `server/imaging/organModels.mjs`。预训练模型由开源项目提供，未取得参考文档所用的专有权重，未做等效性或临床精度验证。

| 重建入口 | 模型任务 | 可选范围 |
| --- | --- | --- |
| 器官、腹部器官、肺叶 | total | 肝脏、心脏、左右肾、各肺叶等单项和组合 |
| 骨骼、脊柱与肋骨 | total | 颅骨、各椎骨、各肋骨及组合 |
| 骨骼 | limbs28（单独安装） | 足骨整体、跗骨、跖骨、趾骨 |
| 血管、腹部大血管 | total | 主要血管、下腔静脉、门脾及髂血管等。主动脉选项覆盖扫描全段 |
| 肺血管、支气管 | lung_vessels | 肺动脉、肺静脉、气道树及气道壁 |
| 皮肤 | body | 体表外轮廓，未区分皮肤组织层次 |

`total` 提供快速 3 mm 和精细 1.5 mm 两种模式，其余专用任务仅提供精细模式。未检出目标时会提示检查范围。合成试件可直接使用已有蒙版、灰度阈值或种子生长。

## 使用当前序列训练

1. 在三维重建中创建并核对用于训练的标注蒙版。
2. 打开「重建 → AI 分割」，在「训练标注」中选中该蒙版，点击「训练」。前景与背景各需至少四个采样体素。
3. 训练使用蒙版内外的灰度、局部灰度和梯度特征拟合二元逻辑回归模型。参数保存在任务的对应蒙版版本目录中。再次训练会更新该版本的参数。切换账号、序列或标注版本后，服务会重新检查权限及版本。
4. 选择快速（3 mm）或精细（1.5 mm）推理，逐层检查预览，点击「应用蒙版」生成新蒙版。部位重建的「本地模型」也可使用该分类器。它只在本序列有效，不包含预训练解剖知识。

## 接入离线 ONNX 权重

仅由服务管理员在受信任的本地目录中放置已核验来源的 ONNX 权重。将后端环境变量 `CV_SEGMENTATION_MODELS` 指向该目录的绝对路径。服务启动后，修改目录文件可在「AI 分割」里点击「刷新服务」读取。

目录包含 `models.json` 和对应的权重。以下为配置格式示例，示例数值不代表实际医学模型参数。实际参数必须匹配权重的训练契约。

```json
[
  {
    "id": "example",
    "name": "示例分类器",
    "target": "骨骼",
    "offset": 0,
    "scale": 1,
    "channel": 1
  }
]
```

- `id` 使用英文字母、数字、下划线和短横线，最长 60 字符。快速模型文件为 `example-3.onnx`，精细模型为 `example-1.5.onnx`。只显示存在对应文件的模式。部位重建按 `target` 与按钮名称去除「重建」后的文字匹配。
- 适配对象为已由本地影像流程索引的 CT。模型需接受一个动态尺寸的 float32 输入，形状为 `[1, 1, Z, Y, X]`。按源序列网格方向进行各向同性重采样，输入变换为 `(gray - offset) / scale`，其中 `scale` 必须大于 0。
- 首个输出需为与输入空间形状相同的 `[1, C, Z, Y, X]`。单通道按 logit 大于零提取，多通道按最大分数对应的零基 `channel` 提取。结果按最近邻重采样回工作网格。其他输入、输出和固定补边约定需先适配。
- ONNX Runtime 优先使用可用的 CUDA 执行提供程序，基础安装使用 CPU。为限制内存，单次输入网格最多 1,200 万体素，单边最多 1,536 个采样点。工作蒙版和输出面数仍遵循工程现有限制。

## 本地验证范围

- `node --experimental-strip-types tests/reconstruction-local-classifiers.mjs` 使用合成 CT 验证训练、模型目录、临时 ONNX 图、套索选区和填充。
- `node --experimental-strip-types tests/browser/reconstruction-organ-ct.mjs` 使用 [TotalSegmentator 公开样例](https://github.com/wasserth/TotalSegmentator/tree/master/tests/reference_files) 验证浏览器推理、叠加预览、保存、重复提交保护和生成网格。需启动本地前端并配置 Playwright。
- 同一脚本追加 `--weights` 单独检查肝脏快速、精细和体表推理，追加 `--chest` 使用 [3D Slicer 胸部样例](https://github.com/Slicer/Slicer/blob/main/Modules/Scripted/SampleData/SampleData.py) 的中部裁剪检查肺血管与气道。公开样例仅用于验证处理流程，下载后先核对文件摘要。
