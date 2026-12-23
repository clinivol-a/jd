"""Local, pinned FennecSeg limbs28 CT inference on the worker's original grid."""
import hashlib
import os
from pathlib import Path

import nibabel as nib
import numpy as np


def _cpu_conv(layer, x, budget=128 << 20):
    """Bound the im2col buffer on CPU builds without a native 3D kernel.

    Split only the depth of one convolution, including its halo. Stitch before
    normalization so all instance statistics and the model window stay intact.
    """
    import torch
    from torch.nn import functional as F

    k, s, p = layer.kernel_size[0], layer.stride[0], layer.padding[0]
    depth = (x.shape[2] + 2*p - k) // s + 1
    plane_bytes = x[0, :, 0].numel() * int(np.prod(layer.kernel_size)) * x.element_size()
    rows = max(1, budget // plane_bytes)
    if rows >= depth:
        return F.conv3d(x, layer.weight, layer.bias, layer.stride, layer.padding)
    out = None
    for start in range(0, depth, rows):
        end = min(start + rows, depth)
        lo, hi = start*s - p, (end-1)*s - p + k
        slab = x[:, :, max(0, lo):hi]
        if lo < 0 or hi > x.shape[2]:
            slab = F.pad(slab, (0, 0, 0, 0, max(0, -lo), max(0, hi-x.shape[2])))
        part = F.conv3d(slab, layer.weight, layer.bias, layer.stride, (0, *layer.padding[1:]))
        if out is None:
            out = part.new_empty((x.shape[0], layer.out_channels, depth, *part.shape[3:]))
        out[:, :, start:end] = part
    return out


def _limit_cpu_scratch(net):
    from functools import partial
    from torch.nn import Conv3d
    for layer in net.modules():
        if (isinstance(layer, Conv3d) and layer.kernel_size == (3, 3, 3)
                and layer.padding_mode == 'zeros' and layer.dilation == (1, 1, 1) and layer.groups == 1):
            layer.forward = partial(_cpu_conv, layer)


def predict_foot(xyz, affine, labels):
    import torch
    import fennecseg

    if labels not in ([23, 24], [25, 26], [27, 28], list(range(23, 29))):
        raise ValueError('无效的足骨分割目标。')
    folder = Path(os.environ['TOTALSEG_WEIGHTS_PATH']) / 'limbs28'
    expected = {
        'model.json': '5ebb901045602d1eb6f007894b68f17b27b7eabb87241f3de9df0a428d88ee0b',
        'weights.safetensors': 'b289767cbf9ea9b40dc6465b2c85696e5cfba50520dc9f53e02d85595490be4e',
    }
    for name, checksum in expected.items():
        path = folder / name
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != checksum:
            raise ValueError('足骨模型校验失败，请重新安装足骨模型。')

    # torch.from_numpy requires non-negative strides after LPS/RAS flips.
    original = nib.Nifti1Image(xyz, affine)
    can = nib.as_closest_canonical(original)
    image = nib.Nifti1Image(np.array(can.dataobj, dtype=np.float32, order='C', copy=True), can.affine)
    device = 'cuda' if os.environ.get('CV_ORGAN_DEVICE') != 'cpu' and torch.cuda.is_available() else 'cpu'
    if device == 'cpu':
        torch.set_num_threads(min(6, os.cpu_count() or 1))
    try:
        model = fennecseg.load(str(folder), device=device)
        if device == 'cpu' and os.uname().sysname == 'Darwin':
            _limit_cpu_scratch(model.net)
        result = fennecseg.predict(model, image)
    except (RuntimeError, MemoryError) as error:
        raise ValueError('足骨推理未完成，请检查本地模型或可用内存。') from error
    transform = nib.orientations.ornt_transform(nib.io_orientation(can.affine), nib.io_orientation(affine))
    result = result.as_reoriented(transform)
    if result.shape != xyz.shape or not np.allclose(result.affine, affine, atol=1e-3):
        raise ValueError('足骨模型输出空间不一致，已停止生成。')
    data = np.asarray(result.dataobj)
    selected = np.isin(data, labels)
    if not selected.any() or selected.all():
        raise ValueError('当前序列未检出有效足骨目标，请核对扫描范围。')
    return selected.transpose(2, 1, 0), {
        'algorithm': 'fennecseg-limbs28', 'device': device.upper(),
        'modelVersion': model.manifest['version'], 'labelIds': labels,
        'labelVoxels': {str(i): int(np.count_nonzero(data == i)) for i in labels}}
