# CliniVol 足骨 CT 分割模型

在项目根目录安装，建议使用 Python 3.12 和 `uv`，另需 `curl`。已有 `.local/imaging-python` 时可跳过第一条命令。

```sh
CV_IMAGING_BASE_PYTHON=python3.12 pnpm run imaging:setup
pnpm run imaging:feet
```

足骨模型可单独安装，无需运行 `imaging:organs`。首次安装需下载 Python 依赖、约 26 MB 的源码和 72 MB 的权重。脚本复用 `.local/organ-ai/venv`，对源码包和 `weights/limbs28` 中的文件做 SHA-256 校验，并在本机加载成功后写入 `.local/organ-ai/feet.json`。重复执行可离线复核。若校验失败，先移走报错的文件再重试，保留其他权重。

加载 CT 后，进入「重建 → AI 分割」，刷新服务并选择「预训练 · 骨骼」。可选足骨整体、跗骨、跖骨或趾骨。每组包含左右两侧，足骨整体合并这三组。模型按 1.5 mm 网格推理，Mac 使用 CPU。请逐层核对预览后再应用蒙版。若服务设置了 `CV_ORGAN_AI=off`，这些入口不会出现。

使用 PYCAD 的 [FennecSeg 0.4.0](https://github.com/pycadd/FennecSeg/tree/d3c768e0c668255ffd679d6c375ed9cdc76c8a03) 与 [limbs28 0.1.0 权重](https://huggingface.co/amine0110/fennecseg/tree/8efcf18822493fe0550ff4db1a23b9ff94848044/limbs28)，遵循 [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)。训练数据来源包括 [TotalSegmentator](https://doi.org/10.1148/ryai.230024) 和 [ENHANCE.PET 1.6k](https://doi.org/10.57760/sciencedb.34150)。模型仅供研究与功能评审，不可用于诊断或治疗决策。
