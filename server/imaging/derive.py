"""Build a derived series from indexed float32 voxels, preserving world coordinates."""
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sys

import numpy as np


class InvalidSeries(ValueError):
    pass


def require(condition, message):
    if not condition:
        raise InvalidSeries(message)


def selection(shape, operation):
    """XYZ source indices, with inclusive UI bounds converted to Python ranges."""
    require(isinstance(operation, dict), '影像处理参数无效。')
    tool = operation.get('tool')
    axes = [range(n) for n in shape]
    if tool == 'denoise':
        require(all(type(operation.get(key)) is bool for key in ('median', 'diffusion'))
                and (operation['median'] or operation['diffusion']), '请先启用去噪。')
        for key, low, high in [('radius', 1, 2), ('iterations', 1, 10), ('edge', 1, 512),
                               ('rate', .01, .24), ('post', 0, 2)]:
            value = operation.get(key)
            require(type(value) in (int, float) and low <= value <= high
                    and (key not in ('iterations', 'radius') or type(value) is int), '去噪参数超出范围。')
        return axes
    if tool == 'orient':
        flip = operation.get('flip')
        require(isinstance(flip, list) and len(flip) == 3 and all(type(v) is bool for v in flip),
                '影像方向参数无效。')
        axes = [axis[::-1] if reverse else axis for axis, reverse in zip(axes, flip)]
    elif tool == 'organize':
        start, end, stride, reverse = (operation.get(k) for k in ('start', 'end', 'stride', 'reverse'))
        require(all(type(v) is int for v in (start, end, stride)) and type(reverse) is bool
                and 0 <= start <= end < shape[2] and stride > 0, '切片范围、步长或层序无效。')
        selected = range(start, end + 1, stride)
        axes[2] = selected[::-1] if reverse else selected
    elif tool == 'crop':
        lo, hi = operation.get('min'), operation.get('max')
        require(all(isinstance(v, list) and len(v) == 3 for v in (lo, hi))
                and all(type(a) is int and type(b) is int and 0 <= a <= b < n
                        for a, b, n in zip(lo, hi, shape)), '裁剪范围超出当前影像或起止位置错误。')
        axes = [range(a, b + 1) for a, b in zip(lo, hi)]
    else:
        raise InvalidSeries('不支持的影像操作。')
    require(all(len(axis) >= 2 for axis in axes), '每个方向至少需要保留 2 个体素。')
    require(any(axis != range(n) for axis, n in zip(axes, shape)), '请先调整参数，当前设置不会改变影像。')
    return axes


def denoise(plane, op, spacing):
    # Process each acquired slice separately. Keep the source and affine intact.
    from scipy.ndimage import gaussian_filter, median_filter
    require(np.isfinite(plane).all(), '影像存在无效灰度，无法去噪。')
    if op['median']:
        plane = median_filter(plane, size=1+2*op['radius'], mode='nearest')
    if op['diffusion']:
        for _ in range(op['iterations']):
            update = np.zeros_like(plane)
            for axis in (0, 1):
                delta = np.diff(plane, axis=axis)
                flux = delta / (1 + (delta / op['edge']) ** 2)
                if axis == 0:
                    update[:-1] += flux
                    update[1:] -= flux
                else:
                    update[:, :-1] += flux
                    update[:, 1:] -= flux
            plane = plane + op['rate'] * update
        if op['post']:
            plane = gaussian_filter(plane, [min(64, op['post']/s) for s in spacing[1::-1]], mode='nearest')
    return np.ascontiguousarray(plane, dtype='<f4')


def derive(request, directory):
    series, target_id = request['series'], request['id']
    require(re.fullmatch(r'IS-[a-f0-9]{32}', target_id) and target_id != series['id']
            and re.fullmatch(r'[A-Za-z0-9_-]+\.f32', series['file'])
            and series['file'] == series['id'] + '.f32', '影像索引文件无效。')
    source = Path(request['sourceDirectory']) / series['file']
    shape = [series[k] for k in ('x', 'y', 'z')]
    require(series.get('usable') and all(type(n) is int and 2 <= n <= 32768 for n in shape)
            and shape[0] * shape[1] <= 16_777_216, '当前序列不支持三维影像处理。')
    require(not source.is_symlink() and source.is_file()
            and source.stat().st_size == math.prod(shape) * 4, '源影像体数据不完整，请重新解析。')
    axes = selection(shape, request['operation'])
    x, y, z = map(len, axes)

    # A derived index j maps to source index start + step*j. Reversing a
    # strided selection starts at the last sampled slice, not necessarily end.
    affine = np.asarray(series['affine'], dtype=np.float64)
    require(affine.shape == (4, 4) and np.isfinite(affine).all()
            and abs(np.linalg.det(affine[:3, :3])) > 1e-9, '源影像空间信息无效。')
    transform = np.diag([axis.step for axis in axes] + [1])
    transform[:3, 3] = [axis.start for axis in axes]
    affine = affine @ transform
    spacing = np.linalg.norm(affine[:3, :3], axis=0).tolist()

    volume = np.memmap(source, mode='r', dtype='<f4', shape=tuple(reversed(shape)))
    xs, ys = [slice(axis.start, axis.stop if axis.stop >= 0 else None, axis.step) for axis in axes[:2]]
    sx, sy, sz = [math.ceil(n / 96) for n in (x, y, z)]
    minimum, maximum = math.inf, -math.inf
    full_hash, preview_hash = hashlib.sha256(), hashlib.sha256()
    # The caller publishes this private directory only after a successful result.
    with (directory / (target_id + '.f32')).open('xb') as full, \
            (directory / (target_id + '.preview')).open('xb') as preview:
        for i, k in enumerate(axes[2]):
            plane = np.ascontiguousarray(volume[k, ys, xs])
            if request['operation']['tool'] == 'denoise':
                plane = denoise(plane, request['operation'], spacing)
            finite = np.isfinite(plane)
            minimum = min(minimum, float(plane.min(where=finite, initial=math.inf)))
            maximum = max(maximum, float(plane.max(where=finite, initial=-math.inf)))
            full_hash.update(plane)
            plane.tofile(full)
            if i % sz == 0:
                pixels = np.ascontiguousarray(plane[::sy, ::sx])
                preview_hash.update(pixels)
                pixels.tofile(preview)
    require(math.isfinite(minimum), '所选区域未包含有效灰度像素。')
    return {
        **series, 'id': target_id, 'file': target_id + '.f32',
        'x': x, 'y': y, 'z': z, 'slices': z, 'instanceCount': z, 'byteLength': x * y * z * 4,
        'affine': affine.tolist(), 'spacing': spacing, 'min': minimum, 'max': maximum,
        'volumeHash': full_hash.hexdigest(), 'previewHash': preview_hash.hexdigest(),
        'previewShape': [math.ceil(x / sx), math.ceil(y / sy), math.ceil(z / sz)],
    }


if __name__ == '__main__':
    os.umask(0o077)
    path = Path(sys.argv[1])
    try:
        data = derive(json.loads(path.read_text(encoding='utf-8')), path.parent)
        result = {'ok': True, 'series': data}
    except InvalidSeries as error:
        result = {'ok': False, 'error': str(error)}
    except Exception:
        result = {'ok': False, 'error': '影像处理失败，请检查源影像、参数及剩余空间。'}
    temp = path.with_name('result.json.tmp')
    temp.write_text(json.dumps(result, ensure_ascii=False, allow_nan=False), encoding='utf-8')
    temp.replace(path.with_name('result.json'))
    sys.exit(0 if result['ok'] else 2)
