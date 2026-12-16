"""Threshold the indexed source voxels and extract a physical LPS-mm surface.

Marching Cubes: https://scikit-image.org/docs/stable/api/skimage.measure.html
This is a basic workflow reconstruction, not a clinically validated segmentation.
"""
import json, math, os, struct
from pathlib import Path
import numpy as np
from scipy import ndimage
from skimage.measure import marching_cubes
from voxel_masks import fill_hole, filter_mask, read_mask, segment, store_mask


def generate_surface(request, directory):
    source = Path(request['sourceDirectory'])
    index = json.loads((source / 'manifest.json').read_text())
    series = request.get('sourceSeries') or next(s for s in index['series'] if s['id'] == request['seriesId'])
    if not series['usable'] or min(series[k] for k in ['x', 'y', 'z']) < 2:
        raise ValueError('当前序列不是有效三维数据。')
    volume = np.memmap(source / series['file'], dtype='<f4', mode='r', shape=(series['z'], series['y'], series['x']))
    method = request.get('method', 'auto')
    threshold = request.get('threshold')
    if threshold is not None and (not math.isfinite(threshold) or abs(threshold) > 1e7):
        raise ValueError('重建阈值无效。')
    kind = 'bone' if method == 'bone' or method == 'auto' and series.get('modality') == 'CT' else 'outer'
    initial = 300.0 if kind == 'bone' else float(series['min']) + (float(series['max']) - float(series['min'])) * .2
    level = float(threshold) if threshold is not None else initial
    operation = request.get('operation')
    step = request.get('samplingStep') or max(1, math.ceil(max(volume.shape) / 192))
    details = {'algorithm': 'threshold-largest-component-marching-cubes-v1'}
    for attempt in range(8):
        sampled = np.asarray(volume[::step, ::step, ::step])
        if operation:
            kind = operation['tool']
            level = None
            if kind in ('fill', 'maskFilter'):
                mask = read_mask(request['basePath'], request['baseMask'], sampled.shape)
                if kind == 'maskFilter':
                    mask, details = filter_mask(sampled, mask, step, operation)
                    if details.get('unchanged'):
                        return details
                else:
                    mask, details = fill_hole(sampled, mask, step, operation['point'])
            else:
                mask, details = segment(sampled, step, operation)
        else:
            mask = np.isfinite(sampled) & (sampled >= level)
            labels, count = ndimage.label(mask)
            sizes = np.bincount(labels.ravel()); sizes[0] = 0
            largest = int(sizes.max()) if count else 0
            if largest < 32 and method == 'auto' and threshold is None and kind == 'bone':
                kind = 'outer'; level = max(float(series['min']) + .15 * (float(series['max']) - float(series['min'])), -250.0)
                continue
            if largest < 4 or largest == sampled.size:
                raise ValueError('当前阈值未得到有效非空表面，请调整阈值后重新生成。')
            mask = labels == int(sizes.argmax())
        vertices, faces, _, _ = marching_cubes(np.pad(mask.astype(np.float32), 1), level=.5, allow_degenerate=False)
        if not len(faces):
            raise ValueError('表面提取结果为空。')
        if len(faces) <= 300000:
            break
        if operation and kind == 'fill':
            raise ValueError('填充后超过三维表面复杂度上限，请选择其他区域。')
        if operation and kind == 'maskFilter':
            raise ValueError('过滤后超过三维表面复杂度上限，请调整过滤参数。')
        step += max(1, math.ceil(step / 3))
    else:
        raise ValueError('模型复杂度超过当前预览上限，请调整分割参数。')
    xyz = (vertices[:, ::-1].astype(np.float64) - 1) * step
    # The volume is traversed in L/P/S voxel order, but its NiBabel affine
    # maps those indices into RAS world space. Convert the origin as well.
    affine = np.diag([-1., -1., 1., 1.]) @ np.asarray(series['affine'], dtype=np.float64)
    xyz = xyz @ affine[:3, :3].T + affine[:3, 3]
    triangles = xyz[faces]
    signed_volume = np.einsum('ij,ij->i', triangles[:, 0], np.cross(triangles[:, 1], triangles[:, 2])).sum() / 6
    if signed_volume < 0:
        faces = faces[:, [0, 2, 1]]; triangles = xyz[faces]
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    lengths = np.linalg.norm(normals, axis=1)
    good = np.isfinite(triangles).all(axis=(1, 2)) & (lengths > 1e-10)
    triangles, normals, lengths = triangles[good], normals[good], lengths[good]
    if not len(triangles):
        raise ValueError('表面不包含有效三角面。')
    normals /= lengths[:, None]
    records = np.zeros(len(triangles), dtype=[('normal', '<f4', (3,)), ('vertices', '<f4', (3, 3)), ('attribute', '<u2')])
    records['normal'] = normals; records['vertices'] = triangles
    target = directory / 'surface.stl'; temp = directory / 'surface.stl.tmp'
    with open(temp, 'wb') as stream:
        stream.write(b'CliniVol basic voxel surface / LPS mm'.ljust(80, b'\0'))
        stream.write(struct.pack('<I', len(records))); stream.write(records.tobytes()); stream.flush(); os.fsync(stream.fileno())
    os.replace(temp, target)
    return {**details, 'mask': store_mask(directory, mask), 'method': kind, 'threshold': level,
            'samplingStep': step, 'triangles': len(records), 'units': 'mm', 'coordinateSystem': 'LPS',
            'affine': affine.tolist(), 'sourceShape': [series['x'], series['y'], series['z']],
            'bounds': [triangles.min(axis=(0, 1)).tolist(), triangles.max(axis=(0, 1)).tolist()]}
