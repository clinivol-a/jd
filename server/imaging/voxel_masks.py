"""Private working-grid masks. Coordinates refer to the indexed volume, never a screen."""
import hashlib
import math
import os
from pathlib import Path

import numpy as np
from scipy import ndimage


def store_mask(directory, mask):
    data = np.packbits(mask.ravel(), bitorder='little').tobytes()
    path = directory / 'mask.bin'
    temp = path.with_suffix('.tmp')
    temp.write_bytes(data)
    os.replace(temp, path)
    return {'shape': list(mask.shape[::-1]), 'bytes': len(data),
            'voxels': int(mask.sum()), 'sha256': hashlib.sha256(data).hexdigest()}


def read_mask(path, meta, shape):
    count = math.prod(shape)
    if meta['shape'] != list(shape[::-1]) or Path(path).stat().st_size != (count + 7) // 8:
        raise ValueError('蒙版尺寸与当前序列不一致。')
    data = Path(path).read_bytes()
    if hashlib.sha256(data).hexdigest() != meta['sha256']:
        raise ValueError('蒙版校验失败，请恢复保存的工程。')
    return np.unpackbits(np.frombuffer(data, np.uint8), count=count, bitorder='little').reshape(shape).astype(bool)


def location(point, step, shape):
    return tuple(min(int((p + step / 2) // step), n - 1) for p, n in zip(point[::-1], shape))


def fill_hole(sampled, mask, step, point):
    z, y, x = location(point, step, sampled.shape)
    if mask[z, y, x]:
        raise ValueError('该处已有蒙版，请点击蒙版内部的空洞。')
    # The entire component must be enclosed on this slice. A diagonal opening
    # to the image boundary counts as a leak. Missing data is never filled.
    labels, _ = ndimage.label(~mask[z], structure=np.ones((3, 3)))
    region = labels == labels[y, x]
    if region[[0, -1]].any() or region[:, [0, -1]].any() or not np.isfinite(sampled[z][region]).all():
        raise ValueError('该区域未封闭或包含无效体素，请选择当前切片内的完整空洞。')
    mask[z] |= region
    return mask, {'algorithm': 'enclosed-axial-8-connected-v1', 'added': int(region.sum()), 'slice': int(z * step)}


def filter_mask(sampled, mask, step, operation):
    """Filter the editable binary grid without resampling the source or changing its affine."""
    mode = operation['filter']
    if mode == 'median':
        # For a binary mask the middle of 27 sorted samples is the majority.
        counts = ndimage.convolve(mask.astype(np.uint8), np.ones((3, 3, 3), np.uint8), mode='nearest')
        result = (counts >= 14) & np.isfinite(sampled)
        algorithm = 'binary-median-3x3x3-v1'
    elif mode in ('largest', 'minimum'):
        # Match the face-connected regions used during surface extraction.
        labels, _ = ndimage.label(mask)
        sizes = np.bincount(labels.ravel())
        sizes[0] = 0
        if mode == 'largest':
            result = labels == sizes.argmax()
        else:
            result = (sizes >= operation['minVoxels'])[labels]
        algorithm = 'component-6-' + mode + '-v1'
    else:
        raise ValueError('请选择有效的蒙版过滤方式。')
    if result.sum() < 4 or result.all():
        raise ValueError('过滤后无法生成有效表面，请调整过滤方式或最小体素数。')
    changed = np.count_nonzero(mask != result, axis=(1, 2))
    if not changed.any():
        return result, {'unchanged': True}
    return result, {'algorithm': algorithm, 'slice': int(changed.argmax()) * step,
                    'added': int((result & ~mask).sum()), 'removed': int((mask & ~result).sum())}


def features(sampled):
    valid = np.isfinite(sampled)
    if not valid.all() or sampled.size < 32 or min(sampled.shape) < 2:
        raise ValueError('分割需要至少 32 个连续有效的三维体素。')
    # Normalize per volume so that HU and other scalar intensities can both
    # be used. Train on density, local context and edge strength.
    values = sampled.astype(np.float32)
    scale = float(values.std())
    if not math.isfinite(scale) or scale < 1e-6:
        raise ValueError('序列缺少可分辨的灰度差异，请选择其他序列。')
    values = (values - values.mean()) / scale
    local = ndimage.gaussian_filter(values, sigma=1)
    edge = ndimage.gaussian_gradient_magnitude(values, sigma=1)
    return np.stack((values, local, edge), axis=-1)


def log_likelihood(batch, means, variances, prior):
    # Diagonal-covariance multivariate Gaussian log likelihood, up to the
    # shared normalization constant. Bounded batches avoid n*K full volumes.
    return np.stack([np.log(weight) - .5 * (np.log(var).sum() + (((batch - mean)**2) / var).sum(axis=1))
                     for mean, var, weight in zip(means, variances, prior)], axis=1)


def fit_mixture(samples):
    # Deterministic, stratified grid sample. Two intensity groups and one
    # intermediate group when the observed data has sufficient diversity.
    train = samples[::max(1, math.ceil(len(samples) / 50000))].astype(np.float64)
    groups = min(3, len(np.unique(train[:, 0])))
    if groups < 2:
        raise ValueError('有效样本不足，无法区分灰度区域。')
    centers = np.linspace(train[:, 0].min(), train[:, 0].max(), groups)
    means = np.array([train[np.abs(train[:, 0] - center).argmin()] for center in centers])
    variances = np.tile(train.var(axis=0) + .005, (groups, 1))
    prior = np.full(groups, 1 / groups)
    for iteration in range(32):
        scores = log_likelihood(train, means, variances, prior)
        responsibility = np.exp(scores - scores.max(axis=1, keepdims=True))
        responsibility /= responsibility.sum(axis=1, keepdims=True)
        mass = responsibility.sum(axis=0)
        if mass.min() < 1:
            raise ValueError('区域样本不足，请改用点选辅助分割。')
        previous = means
        prior = mass / len(train)
        means = responsibility.T @ train / mass[:, None]
        variances = np.maximum(.005, responsibility.T @ (train**2) / mass[:, None] - means**2)
        if iteration > 1 and abs(previous - means).max() < 1e-5:
            break
    return means, variances, prior, {'algorithm': 'gaussian-mixture-em-v1', 'samples': len(train),
                                    'iterations': iteration + 1, 'groups': groups}


def segment(sampled, step, operation):
    grid = features(sampled)
    samples = grid.reshape(-1, 3)
    assisted = operation['tool'] == 'assist'
    if assisted:
        seeds = [[location(p, step, sampled.shape) for p in operation[key]] for key in ['foreground', 'background']]
        if set(seeds[0]) & set(seeds[1]):
            raise ValueError('前景与背景点在同一个蒙版体素内，请重新标记。')
        train = [np.array([grid[p] for p in points], dtype=np.float64) for points in seeds]
        means = np.array([v.mean(axis=0) for v in train])
        if np.linalg.norm(means[0] - means[1]) < 1e-4:
            raise ValueError('前景与背景样本过于接近，请在不同区域重新标记。')
        variances = np.array([v.var(axis=0) for v in train]) + .05
        prior = [.5, .5]
        target = 0
        info = {'algorithm': 'seeded-gaussian-classifier-v1', 'samples': sum(map(len, train))}
    else:
        means, variances, prior, info = fit_mixture(samples)
        target = int(np.argmax(means[:, 0]) if operation['target'] == 'bright' else np.argmin(means[:, 0]))
    result = np.empty(samples.shape[0], dtype=bool)
    for start in range(0, len(samples), 100000):
        batch = slice(start, start + 100000)
        result[batch] = log_likelihood(samples[batch], means, variances, prior).argmax(axis=1) == target
    result = result.reshape(sampled.shape)
    if assisted:
        for p in seeds[0]:
            result[p] = True
        for p in seeds[1]:
            result[p] = False
    labels, _ = ndimage.label(result)
    if assisted:
        result = np.isin(labels, [labels[p] for p in seeds[0]])
    else:
        sizes = np.bincount(labels.ravel())
        sizes[0] = 0
        if not sizes.max():
            raise ValueError('模型未得到有效区域，请更换目标。')
        result = labels == sizes.argmax()
    if result.sum() < 4 or result.all():
        raise ValueError('未得到有效三维分割，请调整输入或目标后重试。')
    info.update({'means': means.tolist(), 'variances': variances.tolist(), 'weights': list(prior), 'group': target})
    return result, info


def edit_volume_mask(sampled, mask, spacing, step, operation, request, series):
    """Edit on the saved grid. UI voxel indices refer to the original X/Y/Z series."""
    tool = operation['tool']
    if tool == 'split' and operation.get('marks'):
        from mask_selection import seed_partition
        part = seed_partition(mask, step, spacing, operation)
        result = mask & (~part if operation.get('upper') else part)
    elif operation.get('marks'):
        from mask_selection import edit_selection
        result = edit_selection(sampled, mask, step, operation, series)
        if tool != 'isolate' and np.array_equal(result, mask):
            raise ValueError('选区内没有可更改的体素，请重新绘制。')
    elif tool == 'maskBoolean':
        other = read_mask(request['otherPath'], request['otherMask'], sampled.shape)
        method = operation['method']
        result = {'union': np.logical_or, 'intersection': np.logical_and,
                  'subtract': lambda a, b: a & ~b}[method](mask, other)
    elif tool == 'split':
        direction = 2 - operation['axis']
        plane = np.arange(mask.shape[direction]) * step < operation['cut']
        if operation.get('upper'):
            plane = ~plane
        dims = [1, 1, 1]
        dims[direction] = -1
        result = mask & plane.reshape(dims)
    elif tool == 'isolate':
        labels, count = ndimage.label(mask)
        picked = labels[location(operation['point'], step, mask.shape)]
        if not picked:
            raise ValueError('请在需要分离的蒙版区域内选点。')
        if count < 2:
            raise ValueError('当前蒙版只有一个连通区。若要按层切开，请使用拆分蒙版。')
        result = labels == picked
    elif tool in ('eraseSphere', 'sliceBrush'):
        x, y, z = operation['point']
        zz, yy, xx = np.ogrid[tuple(slice(0, n * step, step) for n in mask.shape)]
        distance2 = ((xx - x) * spacing[0]) ** 2 + ((yy - y) * spacing[1]) ** 2
        r2 = operation['radius'] ** 2
        if tool == 'eraseSphere':
            area = distance2 + ((zz - z) * spacing[2]) ** 2 <= r2
        else:
            area = ((distance2 <= r2) & (zz >= operation['first']) & (zz <= operation['last']))
        result = (mask | (area & np.isfinite(sampled))) if operation.get('paint') else mask & ~area
        if np.array_equal(mask, result):
            raise ValueError('选区内没有可更改的体素，请调整位置、层范围或半径。')
    else:
        raise ValueError('不支持此蒙版操作。')
    if result.sum() < 4 or result.all():
        if tool == 'split':
            raise ValueError('切面两侧均需保留有效区域，请将切面移到蒙版内部。')
        raise ValueError('结果为空或无法生成有效表面，请调整选区或参数。')
    return result, {'algorithm': 'voxel-' + tool + '-v1',
                    'added': int((result & ~mask).sum()), 'removed': int((mask & ~result).sum())}
